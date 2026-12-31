// DN-1 wawancara AI Developmental Needs (spek docs/designs/dn1-wawancara-ai-dna.md): penugasan berjenjang, sesi atasan
// (validasi kamus) dan karyawan (posisi BIA), usulan kamus dan usulan skor yang ditinjau HR, pensiun kompetensi.
// Jalan hanya bila DATABASE_URL di-set.
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { createStubProvider } = require('../../src/ai/stub-provider');
const { AI_ERRORS } = require('../../src/ai/errors');
const { makeConfig, sessionSigner } = require('../helpers');
const { getKind } = require('../../src/modules/imports/kinds');
const { validateRows, commitRows } = require('../../src/modules/imports/engine');

const run = process.env.DATABASE_URL ? describe : describe.skip;
const LEADER_CONSENT = 'dna-validasi-v1.1';
const EMPLOYEE_CONSENT = 'dna-posisi-v1.1';

run('DN-1 wawancara AI Developmental Needs (Postgres)', () => {
  let db; let app; let stores; let tenant; let other; const u = {}; const tok = {};
  const stub = createStubProvider();
  const calls = []; const fail = { assess: false };
  const ai = {
    ...stub,
    async dnaQuestion(args) { calls.push({ op: 'question', args }); return stub.dnaQuestion(args); },
    async summarizeDna(args) { calls.push({ op: 'summary', args }); return stub.summarizeDna(args); },
    async assessCompetencies(args) {
      calls.push({ op: 'assess', args });
      if (fail.assess) throw AI_ERRORS.unavailable();
      return stub.assessCompetencies(args);
    },
  };
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });
  const get = (path, who) => request(app).get(`/api/dna${path}`).set(as(who));
  const send = (method, path, body, who) => request(app)[method](`/api/dna${path}`).set(as(who)).send(body);
  const iv = (path) => `/interview${path}`;
  const future = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  const drain = () => app.locals.dnaInterview.drain();
  let role; let role2; const c = {};

  beforeAll(async () => {
    const config = makeConfig();
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    stores = createStores(db);
    app = createApp({ config, stores, ai });
    const tokens = sessionSigner(config, stores.authSessions);
    const slug = `dn1-${Date.now()}`;
    [[tenant]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'DN-1') RETURNING id`, { replacements: { slug } });
    [[other]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Lain') RETURNING id`, { replacements: { slug: `${slug}-x` } });
    const add = async (key, r, { t = tenant.id, sup = null } = {}) => {
      const [[row]] = await db.query(
        `INSERT INTO users (tenant_id, email, name, employee_id, role, status, supervisor_id)
         VALUES (:t, :email, :name, :emp, :role, 'active', :sup) RETURNING id`,
        { replacements: { t, email: `${key}@dn1.test`, name: `Nama ${key}`, emp: `E-${key}`, role: r, sup } });
      u[key] = row.id;
      tok[key] = await tokens.sign({ id: row.id, tenantId: t, role: r, email: `${key}@dn1.test` });
    };
    await add('hr', 'hr_admin');
    await add('eta', 'eta_admin');
    await add('spv', 'supervisor');
    await add('spv2', 'supervisor');
    await add('pim', 'pimpinan');
    await add('ani', 'learner', { sup: u.spv });
    await add('budi', 'learner', { sup: u.spv });
    await add('cici', 'learner', { sup: u.spv }); // jabatan lain
    await add('dedi', 'learner', { sup: u.spv2 });
    await add('luar', 'hr_admin', { t: other.id });
    for (const t of [tenant.id, other.id]) {
      await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'dna')`, { replacements: { t } });
      for (const key of ['module.dna', 'dna.development']) {
        await db.query('INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, :key, true)', { replacements: { t, key } });
      }
    }
    role = (await send('post', '/job-roles', { name: 'Service Desk L1' }, 'hr')).body.data;
    role2 = (await send('post', '/job-roles', { name: 'Network Engineer' }, 'hr')).body.data;
    const bulk = await send('post', '/competencies/bulk', { items: [
      { kind: 'job', jobRoleId: role.id, name: 'Analisis log', code: 'SD-01', programTier: 'basic', requiredScore: 2 },
      { kind: 'job', jobRoleId: role.id, name: 'Penanganan insiden', code: 'SD-02', programTier: 'intermediate', requiredScore: 3 },
      { kind: 'job', jobRoleId: role.id, name: 'Root cause analysis', code: 'SD-03', programTier: 'advanced', requiredScore: 4 },
      { kind: 'job', jobRoleId: role.id, name: 'Dokumentasi tiket', code: 'SD-04' },
      { kind: 'job', jobRoleId: role2.id, name: 'Routing', code: 'NE-01', programTier: 'basic' },
    ] }, 'hr');
    expect(bulk.status).toBe(201);
    for (const row of bulk.body.data) c[row.code] = row;
    for (const key of ['ani', 'budi', 'dedi']) await send('put', `/employees/${u[key]}/position`, { jobRoleId: role.id }, 'hr');
    await send('put', `/employees/${u.cici}/position`, { jobRoleId: role2.id }, 'hr');
    await send('post', `/job-roles/${role.id}/dictionary/approve`, {}, 'hr');
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id IN (:ids)', { replacements: { ids: [tenant.id, other.id] }, transaction });
    });
    await db.close();
  });

  /** Jalankan wawancara penuh: persetujuan, empat jawaban, ringkasan. Konfirmasi bila confirm. */
  async function wawancara(who, id, consent, answers, { confirm = true } = {}) {
    expect((await send('post', iv(`/assignments/${id}/consent`), { consentVersion: consent }, who)).status).toBe(200);
    for (let i = 0; i < 4; i += 1) {
      const r = await send('post', iv(`/assignments/${id}/turns`), { text: answers[i] || `jawaban ${i + 1}` }, who);
      expect(r.status).toBe(200);
    }
    const s = await send('post', iv(`/assignments/${id}/summary`), {}, who);
    expect(s.status).toBe(201);
    if (confirm) expect((await send('post', iv(`/assignments/${id}/summary/confirm`), {}, who)).status).toBe(200);
    return s.body.data;
  }
  const assignLeader = async (who, ids, jobRoleId = role.id) => send('post', iv('/assignments'), { tier: 'leader', jobRoleId, assigneeIds: ids, dueDate: future }, who);
  const assignTeam = async (who, ids, jobRoleId = role.id) => send('post', iv('/assignments'), { tier: 'employee', jobRoleId, assigneeIds: ids, dueDate: future }, who);

  let leaderA; let leaderB;

  it('flag dna.interview mati: 403 FEATURE_DISABLED', async () => {
    const r = await get(iv(`/assignments?jobRoleId=${role.id}`), 'hr');
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('FEATURE_DISABLED');
    for (const t of [tenant.id, other.id]) {
      await db.query(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, 'dna.interview', true)`, { replacements: { t } });
    }
  });

  it('HR melihat atasan pemilik jabatan dan menugaskan tier leader (A1, A2)', async () => {
    const list = await get(iv(`/assignments?jobRoleId=${role.id}`), 'hr');
    expect(list.status).toBe(200);
    expect(list.body.data.leaders.map((l) => l.userId).sort()).toEqual([u.spv, u.spv2].sort());
    expect(list.body.data.leaders.find((l) => l.userId === u.spv)).toMatchObject({ teamTotal: 2, assignment: null });
    expect((await get(iv('/assignments'), 'hr')).status).toBe(400);

    const r = await assignLeader('hr', [u.spv, u.spv2, u.pim, u.ani, 'bukan-uuid']);
    expect(r.status).toBe(201);
    expect(r.body.data.assigned.map((a) => a.assigneeId).sort()).toEqual([u.spv, u.spv2].sort());
    expect(r.body.data.rejected.sort()).toEqual([u.pim, u.ani, 'bukan-uuid'].sort());
    leaderA = r.body.data.assigned.find((a) => a.assigneeId === u.spv).id;
    leaderB = r.body.data.assigned.find((a) => a.assigneeId === u.spv2).id;
    const again = await assignLeader('hr', [u.spv]);
    expect(again.body.data.skipped).toEqual([{ userId: u.spv, reason: expect.any(String) }]);

    expect((await send('post', iv('/assignments'), { tier: 'leader', jobRoleId: role.id, assigneeIds: [u.spv], dueDate: '2020-01-01' }, 'hr')).status).toBe(400);
    const empty = (await send('post', '/job-roles', { name: 'Jabatan tanpa kamus' }, 'hr')).body.data;
    const noDict = await assignLeader('hr', [u.spv], empty.id);
    expect(noDict.status).toBe(409);
    expect(noDict.body.error.code).toBe('DICTIONARY_EMPTY');
    expect((await assignLeader('luar', [u.spv], role.id)).status).toBe(404);
    expect((await assignLeader('spv', [u.spv2])).status).toBe(403);
  });

  it('atasan belum selesai: tugaskan tim 409 LEADER_INTERVIEW_REQUIRED', async () => {
    const r = await assignTeam('spv', [u.ani]);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('LEADER_INTERVIEW_REQUIRED');
    const mine = await get(iv('/assignments'), 'spv');
    // spv juga atasan pemilik Network Engineer (cici)
    const job = mine.body.data.jobs.find((j) => j.jobRoleId === role.id);
    expect(mine.body.data.jobs.map((j) => j.jobRoleId).sort()).toEqual([role.id, role2.id].sort());
    expect(job).toMatchObject({ canAssign: false, blockedBy: 'LEADER_INTERVIEW_REQUIRED' });
    expect(job.team.map((m) => m.userId).sort()).toEqual([u.ani, u.budi].sort());
  });

  it('sesi atasan: persetujuan, empat pertanyaan, ringkasan dengan usulan, konfirmasi menyalin usulan', async () => {
    const awal = (await get(iv(`/assignments/${leaderA}/session`), 'spv')).body.data;
    expect(awal).toMatchObject({ step: 'consent', consentText: { kind: 'dna-validasi', code: LEADER_CONSENT } });
    expect(awal).not.toHaveProperty('consentVersionRequired');
    for (const consentVersion of [EMPLOYEE_CONSENT, 'dna-validasi-consent-id-v1.0']) {
      const bad = await send('post', iv(`/assignments/${leaderA}/consent`), { consentVersion }, 'spv');
      expect([bad.status, bad.body.error.code]).toEqual([409, 'CONSENT_VERSION_OUTDATED']);
    }
    expect((await get(iv(`/assignments/${leaderA}/session`), 'hr')).status).toBe(404);
    expect((await get(iv(`/assignments/${leaderA}/session`), 'eta')).status).toBe(403);

    const summary = await wawancara('spv', leaderA, LEADER_CONSENT,
      ['Analisis log perlu target lebih tinggi. Tambah Troubleshooting jaringan.', 'Penanganan insiden sudah tepat', 'oke', 'RCA paling kritis'], { confirm: false });
    expect(summary.themes.map((t) => t.theme)).toEqual(['competencies', 'levels', 'targets', 'priorities']);
    expect(summary.proposals).toEqual([
      expect.objectContaining({ kind: 'change', competencyName: 'Analisis log', current: { programTier: 'basic', requiredScore: 2 }, proposed: expect.objectContaining({ requiredScore: 3 }) }),
      expect.objectContaining({ kind: 'add', competencyName: 'Troubleshooting jaringan', current: null }),
    ]);
    // muat ulang: usulan tetap ada
    const session = await get(iv(`/assignments/${leaderA}/session`), 'spv');
    expect(session.body.data.step).toBe('summary');
    expect(session.body.data).not.toHaveProperty('consentText');
    const [[bukti]] = await db.query(`SELECT meta FROM audit_logs WHERE tenant_id = :t AND resource = 'dna.interview_consent' AND meta->>'assignmentId' = :id`,
      { replacements: { t: tenant.id, id: leaderA } });
    expect(bukti.meta).toMatchObject({ consentVersion: LEADER_CONSENT, textHash: awal.consentText.textHash });
    expect(session.body.data.summary.proposals).toHaveLength(2);
    // konteks AI tanpa data orang
    const q = calls.find((x) => x.op === 'question');
    expect(JSON.stringify(q.args)).not.toMatch(/Nama spv|dn1\.test/);
    expect(q.args.jobRole).toEqual({ name: 'Service Desk L1' });
    expect(q.args.competencies.map((x) => x.name)).toContain('Analisis log');

    const ok = await send('post', iv(`/assignments/${leaderA}/summary/confirm`), {}, 'spv');
    expect(ok.status).toBe(200);
    expect(ok.body.data).toEqual({ status: 'completed', proposals: 2 });
  });

  it('usulan menunggu: atasan selesai tetap 409 DICTIONARY_REVIEW_PENDING (K6)', async () => {
    const r = await assignTeam('spv', [u.ani]);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('DICTIONARY_REVIEW_PENDING');
    const kpi = (await get(iv(`/assignments?jobRoleId=${role.id}`), 'hr')).body.data.kpis;
    expect(kpi).toMatchObject({ leadersEligible: 2, leadersAssigned: 2, leadersCompleted: 1, dictionaryProposalsPending: 2 });
  });

  let proposals;
  it('HR membaca usulan kamus (audit), Super Admin 403', async () => {
    expect((await get(iv(`/dictionary-proposals?jobRoleId=${role.id}`), 'eta')).status).toBe(403);
    const r = await get(iv(`/dictionary-proposals?jobRoleId=${role.id}`), 'hr');
    expect(r.status).toBe(200);
    proposals = r.body.data;
    expect(proposals.map((p) => p.kind).sort()).toEqual(['add', 'change']);
    expect(proposals[0].proposer).toEqual({ userId: u.spv, name: 'Nama spv' });
    // RV-1.4: alasan singkatnya ikut, percakapannya tidak
    expect(proposals.every((p) => p.reason)).toBe(true);
    expect(JSON.stringify(r.body)).not.toMatch(/perlu target lebih tinggi|RCA paling kritis/);
    const [rows] = await db.query("SELECT meta FROM audit_logs WHERE tenant_id = :t AND resource = 'dna.dictionary_proposals'", { replacements: { t: tenant.id } });
    expect(rows.length).toBeGreaterThan(0);
  });

  it('keputusan usulan: terima mengubah kamus dan mereset pengesahan; keputusan ganda 409', async () => {
    const change = proposals.find((p) => p.kind === 'change');
    const add = proposals.find((p) => p.kind === 'add');
    expect((await send('post', iv(`/dictionary-proposals/${change.id}/decision`), { decision: 'accept' }, 'eta')).status).toBe(403);
    const [a1, a2] = await Promise.all([
      send('post', iv(`/dictionary-proposals/${change.id}/decision`), { decision: 'accept' }, 'hr'),
      send('post', iv(`/dictionary-proposals/${change.id}/decision`), { decision: 'accept' }, 'hr'),
    ]);
    expect([a1.status, a2.status].sort()).toEqual([200, 409]);
    expect((await stores.dna.getCompetency(tenant.id, c['SD-01'].id)).requiredScore).toBe(3);
    const dict = await get(`/job-roles/${role.id}/dictionary`, 'hr');
    expect(dict.body.data.dictionary.approved).toBe(false);

    const added = await send('post', iv(`/dictionary-proposals/${add.id}/decision`), { decision: 'accept' }, 'hr');
    expect(added.status).toBe(200);
    expect(added.body.data.status).toBe('accepted');
    const fresh = await stores.dna.getCompetency(tenant.id, added.body.data.competencyId);
    expect(fresh).toMatchObject({ name: 'Troubleshooting jaringan', kind: 'job', jobRoleId: role.id, requiredScore: 3 });
    expect((await send('post', iv(`/dictionary-proposals/${add.id}/decision`), { decision: 'reject' }, 'hr')).status).toBe(409);
    await send('post', `/job-roles/${role.id}/dictionary/approve`, {}, 'hr');
  });

  it('atasan kedua mengusulkan pensiun: retire disahkan, kompetensi hilang dari kamus tetapi asesmen tetap (K7)', async () => {
    await stores.dna.addAssessment(tenant.id, { userId: u.dedi, competencyId: c['SD-04'].id, score: 2, source: 'manual_interview' });
    // stub tidak menghasilkan retire; usulan disisipkan lewat store seperti hasil konfirmasi
    await wawancara('spv2', leaderB, LEADER_CONSENT, ['oke', 'oke', 'oke', 'oke']);
    await stores.dnaInterview.insertDictionaryProposals(tenant.id, leaderB, role.id, [
      { kind: 'retire', competencyId: c['SD-04'].id, competencyName: 'Dokumentasi tiket', reason: 'Diganti otomatis.' },
    ]);
    const list = (await get(iv(`/dictionary-proposals?jobRoleId=${role.id}`), 'hr')).body.data;
    const retire = list.find((p) => p.kind === 'retire');
    const r = await send('post', iv(`/dictionary-proposals/${retire.id}/decision`), { decision: 'accept' }, 'hr');
    expect(r.status).toBe(200);
    const dict = (await get(`/job-roles/${role.id}/dictionary`, 'hr')).body.data;
    expect(dict.competencies.map((x) => x.name)).not.toContain('Dokumentasi tiket');
    expect(dict.dictionary.approved).toBe(false);
    const cur = (await get(`/job-roles/${role.id}/curriculum`, 'hr')).body.data;
    expect(JSON.stringify(cur)).not.toContain('Dokumentasi tiket');
    // modul lain tetap melihat kompetensi lama apa adanya (A10)
    expect((await stores.dna.listCompetencies(tenant.id, { jobRoleId: role.id })).map((x) => x.name)).toContain('Dokumentasi tiket');
    const [[kept]] = await db.query('SELECT count(*)::int AS n FROM lna_assessments WHERE tenant_id = :t AND competency_id = :c', { replacements: { t: tenant.id, c: c['SD-04'].id } });
    expect(kept.n).toBe(1);
    const gap = (await get(`/employees/${u.dedi}`, 'hr')).body.data;
    expect(gap.gap.items.map((x) => x.name)).not.toContain('Dokumentasi tiket');
  });

  it('dua usulan untuk kompetensi yang sama diterima bersamaan: satu diterima, saudaranya stale, tanpa deadlock (A5)', async () => {
    const tmp = (await send('post', '/competencies', { kind: 'job', jobRoleId: role.id, name: 'Kompetensi kembar' }, 'hr')).body.data;
    await stores.dnaInterview.insertDictionaryProposals(tenant.id, leaderB, role.id, [
      { kind: 'change', competencyId: tmp.id, competencyName: 'Kompetensi kembar', requiredScore: 2, reason: 'a' },
      { kind: 'retire', competencyId: tmp.id, competencyName: 'Kompetensi kembar', reason: 'b' },
    ]);
    const twins = (await get(iv(`/dictionary-proposals?jobRoleId=${role.id}`), 'hr')).body.data.filter((p) => p.competencyName === 'Kompetensi kembar');
    expect(twins).toHaveLength(2);
    const rs = await Promise.all(twins.map((p) => send('post', iv(`/dictionary-proposals/${p.id}/decision`), { decision: 'accept' }, 'hr')));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(rs.find((r) => r.status === 409).body.error.code).toBe('PROPOSAL_STALE');
    const [rows] = await db.query('SELECT status FROM dna_dictionary_proposals WHERE tenant_id = :t AND competency_id = :c ORDER BY status',
      { replacements: { t: tenant.id, c: tmp.id } });
    expect(rows.map((x) => x.status)).toEqual(['accepted', 'stale']);
    await send('post', `/job-roles/${role.id}/dictionary/approve`, {}, 'hr');
  });

  it('usulan atas kompetensi yang sudah dihapus: 409 PROPOSAL_STALE; impor ulang nama pensiun mengaktifkannya (A5, A10)', async () => {
    const tmp = (await send('post', '/competencies', { kind: 'job', jobRoleId: role.id, name: 'Sementara' }, 'hr')).body.data;
    await stores.dnaInterview.insertDictionaryProposals(tenant.id, leaderB, role.id, [
      { kind: 'change', competencyId: tmp.id, programTier: 'basic', requiredScore: 2, reason: 'x' },
      { kind: 'add', name: 'analisis LOG', reason: 'nama sudah ada' },
    ]);
    await db.query('DELETE FROM lna_competencies WHERE id = :id', { replacements: { id: tmp.id } });
    const list = (await get(iv(`/dictionary-proposals?jobRoleId=${role.id}`), 'hr')).body.data;
    expect(list).toHaveLength(2);
    for (const p of list) {
      const r = await send('post', iv(`/dictionary-proposals/${p.id}/decision`), { decision: 'accept' }, 'hr');
      expect(r.status).toBe(409);
      expect(r.body.error.code).toBe('PROPOSAL_STALE');
    }
    expect((await get(iv(`/dictionary-proposals?jobRoleId=${role.id}&status=stale`), 'hr')).body.data.filter((p) => p.competencyName !== 'Kompetensi kembar')).toHaveLength(2);

    const kind = getKind('dna_competencies');
    const ctx = { stores, tenantId: tenant.id, options: { jobRoleId: role.id } };
    const { accepted, rejected } = await validateRows(kind, [{ jobRole: 'Service Desk L1', name: 'Dokumentasi tiket' }], ctx);
    expect(rejected).toEqual([]);
    await commitRows(kind, accepted, { ...ctx, batchId: null, user: { id: u.hr } });
    const dict = (await get(`/job-roles/${role.id}/dictionary`, 'hr')).body.data;
    expect(dict.competencies.map((x) => x.name)).toContain('Dokumentasi tiket');
    // pensiunkan lagi supaya langkah berikutnya memakai kamus yang sama
    await db.query('UPDATE lna_competencies SET retired_at = now() WHERE id = :id', { replacements: { id: c['SD-04'].id } });
  });

  let empAni;
  it('atasan menugaskan tim setelah HR memutus semua usulan; bawahan jabatan lain ditolak', async () => {
    const mine = await get(iv('/assignments'), 'spv');
    expect(mine.body.data.jobs.find((j) => j.jobRoleId === role.id)).toMatchObject({ canAssign: true, blockedBy: null });
    const r = await assignTeam('spv', [u.ani, u.budi, u.cici, u.dedi]);
    expect(r.status).toBe(201);
    expect(r.body.data.assigned.map((a) => a.assigneeId).sort()).toEqual([u.ani, u.budi].sort());
    expect(r.body.data.rejected.sort()).toEqual([u.cici, u.dedi].sort());
    empAni = r.body.data.assigned.find((a) => a.assigneeId === u.ani).id;
    const budi = r.body.data.assigned.find((a) => a.assigneeId === u.budi).id;
    expect((await send('patch', iv(`/assignments/${budi}`), { status: 'cancelled' }, 'hr')).status).toBe(404);
    const cancelled = await send('patch', iv(`/assignments/${budi}`), { status: 'cancelled' }, 'spv');
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.status).toBe('cancelled');
  });

  it('sesi karyawan: ringkasan tanpa usulan dan skor; konfirmasi menilai di latar menjadi usulan skor, belum asesmen', async () => {
    const before = (await db.query('SELECT count(*)::int AS n FROM lna_assessments WHERE tenant_id = :t AND user_id = :u', { replacements: { t: tenant.id, u: u.ani } }))[0][0].n;
    const awal = (await get(iv(`/assignments/${empAni}/session`), 'ani')).body.data;
    expect(awal).toMatchObject({ step: 'consent', consentText: { kind: 'dna-posisi', code: EMPLOYEE_CONSENT } });
    const s = await wawancara('ani', empAni, EMPLOYEE_CONSENT, ['Analisis log sudah rutin', 'Penanganan insiden kadang', 'belum', 'pendampingan'], { confirm: false });
    expect(s.proposals).toBeUndefined();
    const ok = await send('post', iv(`/assignments/${empAni}/summary/confirm`), {}, 'ani');
    expect(ok.body.data).toEqual({ status: 'completed' });
    await drain();
    const assess = calls.filter((x) => x.op === 'assess');
    expect(assess).toHaveLength(2);
    expect(assess[0].args.transcript.some((t) => t.speaker === 'human' && t.text === 'Analisis log sudah rutin')).toBe(true);
    expect(assess[0].args.transcript.some((t) => t.speaker === 'ai')).toBe(true);
    expect(assess[0].args.competencies.every((x) => x.requiredScore === undefined)).toBe(true);
    // hanya kompetensi bertingkat yang masih aktif: Analisis log, Penanganan insiden, RCA, Troubleshooting (tanpa tingkat -> tidak)
    expect(assess[0].args.competencies.map((x) => x.name).sort()).toEqual(['Analisis log', 'Penanganan insiden', 'Root cause analysis']);
    const after = (await db.query('SELECT count(*)::int AS n FROM lna_assessments WHERE tenant_id = :t AND user_id = :u', { replacements: { t: tenant.id, u: u.ani } }))[0][0].n;
    expect(after).toBe(before);
  });

  it('percakapan dan ringkasan tersimpan terenkripsi', async () => {
    const kolom = await db.query(`SELECT text AS isi FROM dna_interview_turns WHERE assignment_id = :id
      UNION ALL SELECT options FROM dna_interview_turns WHERE assignment_id = :id AND options IS NOT NULL
      UNION ALL SELECT summary FROM dna_assignments WHERE id = :id`, { replacements: { id: empAni }, type: 'SELECT' });
    expect(kolom).toHaveLength(8 + 4 + 1);
    expect(kolom.map((k) => k.isi).join('\n')).not.toMatch(/analisis log|insiden|pendampingan/i);
    expect((await stores.dnaInterview.listTurns(tenant.id, empAni))[1].text).toBe('Analisis log sudah rutin');
  });

  it('atasan langsung hanya melihat status wawancara timnya yang sudah selesai', async () => {
    const { jobs } = (await get(iv('/assignments'), 'spv')).body.data;
    const { team } = jobs.find((j) => j.jobRoleId === role.id);
    expect(team.find((m) => m.userId === u.ani)).toEqual({ userId: u.ani, name: 'Nama ani', assignment: { id: empAni, status: 'completed' } });
    expect((await get(iv(`/assignments/${empAni}/session`), 'spv')).status).toBe(404);
    expect((await get(iv(`/score-proposals?jobRoleId=${role.id}`), 'spv')).status).toBe(403);
  });

  let scoreList;
  it('HR melihat usulan skor dengan skor sekarang; menyetujui menjadi asesmen bertanggal selesai wawancara', async () => {
    expect((await get(iv(`/score-proposals?jobRoleId=${role.id}`), 'eta')).status).toBe(403);
    expect((await get(iv(`/score-proposals?jobRoleId=${role.id}`), 'spv')).status).toBe(403);
    const r = await get(iv(`/score-proposals?jobRoleId=${role.id}`), 'hr');
    expect(r.status).toBe(200);
    scoreList = r.body.data;
    expect(scoreList).toHaveLength(3);
    expect(scoreList[0]).toMatchObject({ user: { id: u.ani, name: 'Nama ani' }, agreement: true, current: null });
    // RV-1.4: alasan singkatnya ikut, percakapannya tidak
    expect(scoreList.every((x) => x.evidence)).toBe(true);
    expect(JSON.stringify(r.body)).not.toMatch(/Analisis log sudah rutin|Penanganan insiden kadang/);
    const ids = scoreList.map((x) => x.id);
    const [p1, p2] = await Promise.all([
      send('post', iv('/score-proposals/decision'), { ids: ids.slice(0, 2), decision: 'approve' }, 'hr'),
      send('post', iv('/score-proposals/decision'), { ids: ids.slice(0, 2), decision: 'approve' }, 'hr'),
    ]);
    expect(p1.body.data.approved.length + p2.body.data.approved.length).toBe(2);
    // karyawan pindah jabatan: dilewati, usulan tetap menunggu
    await send('put', `/employees/${u.ani}/position`, { jobRoleId: role2.id }, 'hr');
    const moved = await send('post', iv('/score-proposals/decision'), { ids: [ids[2]], decision: 'approve' }, 'hr');
    expect(moved.body.data).toEqual({ approved: [], skipped: [{ id: ids[2], reason: expect.stringMatching(/jabatan/) }] });
    await send('put', `/employees/${u.ani}/position`, { jobRoleId: role.id }, 'hr');
    const rej = await send('post', iv('/score-proposals/decision'), { ids: [ids[2]], decision: 'reject' }, 'hr');
    expect(rej.body.data.rejected).toEqual([ids[2]]);
    const [rows] = await db.query(
      `SELECT a.source, a.assessed_at, d.completed_at FROM lna_assessments a JOIN dna_score_proposals p ON p.assessment_id = a.id
         JOIN dna_assignments d ON d.id = p.assignment_id WHERE a.tenant_id = :t AND a.user_id = :u`, { replacements: { t: tenant.id, u: u.ani } });
    expect(rows).toHaveLength(2);
    expect(rows.every((x) => x.source === 'ai_interview' && +x.assessed_at === +x.completed_at)).toBe(true);
    const plan = await get(`/employees/${u.ani}/development-plan`, 'hr');
    expect(plan.status).toBe(200);
    expect(plan.body.data.assessed).toBeGreaterThan(0);
  });

  it('AI gagal saat penilaian: masuk daftar belum dinilai, HR menilai ulang', async () => {
    await send('put', `/employees/${u.budi}/position`, { jobRoleId: role.id }, 'hr');
    const r = await assignTeam('spv', [u.budi]);
    const id = r.body.data.assigned[0].id;
    fail.assess = true;
    await wawancara('budi', id, EMPLOYEE_CONSENT, ['a', 'b', 'c', 'd']);
    await drain();
    const unscored = await get(iv(`/assignments/unscored?jobRoleId=${role.id}`), 'hr');
    expect(unscored.body.data).toEqual([expect.objectContaining({ id, user: { id: u.budi, name: 'Nama budi' }, scoringError: 'AI_UNAVAILABLE' })]);
    fail.assess = false;
    // klaim di rute: dua "Nilai ulang" bersamaan = satu 202, satu 409
    const both = await Promise.all([0, 1].map(() => send('post', iv(`/assignments/${id}/score`), {}, 'hr')));
    expect(both.map((r) => r.status).sort()).toEqual([202, 409]);
    // sedang dinilai (klaim segar) tidak tampil sebagai "belum dinilai"
    expect((await get(iv(`/assignments/unscored?jobRoleId=${role.id}`), 'hr')).body.data).toEqual([]);
    await drain();
    expect((await get(iv(`/assignments/unscored?jobRoleId=${role.id}`), 'hr')).body.data).toEqual([]);
    expect((await send('post', iv(`/assignments/${id}/score`), {}, 'hr')).status).toBe(409);
    expect((await send('post', iv(`/assignments/${leaderA}/score`), {}, 'hr')).status).toBe(409);
  });

  it('ulangi hanya sekali; transkrip hanya untuk peserta; tenant lain 404', async () => {
    const r = await assignLeader('hr', [u.spv], role2.id);
    expect(r.status).toBe(201);
    const id = r.body.data.assigned[0].id;
    expect((await send('post', iv(`/assignments/${id}/consent`), { consentVersion: LEADER_CONSENT }, 'spv')).status).toBe(200);
    expect((await send('post', iv(`/assignments/${id}/restart`), {}, 'spv')).status).toBe(200);
    const twice = await send('post', iv(`/assignments/${id}/restart`), {}, 'spv');
    expect(twice.status).toBe(409);
    expect(twice.body.error.code).toBe('RESTART_LIMIT');
    expect((await get(iv(`/assignments/${id}/session`), 'spv2')).status).toBe(404);
    expect((await get(iv(`/assignments/${id}/session`), 'luar')).status).toBe(404);
    expect((await get(iv(`/dictionary-proposals?jobRoleId=${role.id}`), 'luar')).status).toBe(404);
  });

  it('kamus yang melebihi batas: sesi menyebut berapa modul yang dibahas, dan AI menerima sebanyak itu', async () => {
    const besar = (await send('post', '/job-roles', { name: 'Kamus besar' }, 'hr')).body.data;
    const items = Array.from({ length: 62 }, (_, i) => ({ kind: 'job', jobRoleId: besar.id, name: `Modul ${i + 1}`, programTier: 'basic' }));
    expect((await send('post', '/competencies/bulk', { items }, 'hr')).status).toBe(201);
    await send('put', `/employees/${u.cici}/position`, { jobRoleId: besar.id }, 'hr');
    const { id } = (await assignLeader('hr', [u.spv], besar.id)).body.data.assigned[0];
    const dibahas = async () => (await get(iv(`/assignments/${id}/session`), 'spv')).body.data.competencies;
    expect(await dibahas()).toEqual({ covered: 60, total: 62 });
    expect((await send('post', iv(`/assignments/${id}/consent`), { consentVersion: LEADER_CONSENT }, 'spv')).status).toBe(200);
    expect(await dibahas()).toEqual({ covered: 60, total: 62 });
    expect(calls.filter((x) => x.op === 'question').at(-1).args.competencies).toHaveLength(60);
  });

  it('hapus karyawan menghapus penugasan dan usulannya (A9)', async () => {
    const r = await request(app).delete(`/api/employees/${u.budi}`).set(as('hr')).send({ reason: 'uji' });
    expect(r.status).toBe(200);
    const [[n]] = await db.query('SELECT (SELECT count(*) FROM dna_assignments WHERE assignee_id = :u)::int AS a, (SELECT count(*) FROM dna_score_proposals WHERE user_id = :u)::int AS s', { replacements: { u: u.budi } });
    expect(n).toEqual({ a: 0, s: 0 });
  });

  it('ekspor karyawan memuat penugasan DNA beserta ringkasan', async () => {
    const r = await request(app).get(`/api/employees/${u.ani}/export`).set(as('ani'));
    expect(r.status).toBe(200);
    expect(r.body.data.dna.interviewAssignments).toEqual([expect.objectContaining({ tier: 'employee', status: 'completed', summary: expect.objectContaining({ themes: expect.any(Array) }) })]);
  });
});
