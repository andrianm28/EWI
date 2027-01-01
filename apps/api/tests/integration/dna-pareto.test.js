// Kompetensi Pareto (spek docs/designs/pareto-wawancara-kompetensi.md): daftar Pareto per jabatan, wawancara tier
// pareto, penugasan modul Pareto, temuan di luar Pareto, promosi. Jalan hanya bila DATABASE_URL di-set.
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { createStubProvider } = require('../../src/ai/stub-provider');
const { makeConfig, sessionSigner } = require('../helpers');

const run = process.env.DATABASE_URL ? describe : describe.skip;

run('Kompetensi Pareto (Postgres)', () => {
  let db; let app; let tenant; let other; const u = {}; const tok = {};
  const stub = createStubProvider();
  const calls = [];
  const ai = {
    ...stub,
    async dnaQuestion(args) { calls.push({ op: 'question', args }); return stub.dnaQuestion(args); },
    async summarizeDna(args) { calls.push({ op: 'summary', args }); return stub.summarizeDna(args); },
    async assessCompetencies(args) { calls.push({ op: 'assess', args }); return stub.assessCompetencies(args); },
  };
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });
  const get = (path, who) => request(app).get(`/api/dna${path}`).set(as(who));
  const send = (method, path, body, who) => request(app)[method](`/api/dna${path}`).set(as(who)).send(body);
  const flag = async (key, enabled = true, t = tenant.id) => db.query(
    `INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, :key, :enabled)
     ON CONFLICT (tenant_id, key) DO UPDATE SET enabled = EXCLUDED.enabled`, { replacements: { t, key, enabled } });
  let role; let role2; const c = {};

  beforeAll(async () => {
    const config = makeConfig();
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    const stores = createStores(db);
    app = createApp({ config, stores, ai });
    const tokens = sessionSigner(config, stores.authSessions);
    const slug = `pareto-${Date.now()}`;
    [[tenant]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Pareto') RETURNING id`, { replacements: { slug } });
    [[other]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Lain') RETURNING id`, { replacements: { slug: `${slug}-x` } });
    const add = async (key, r, { t = tenant.id, sup = null } = {}) => {
      const [[row]] = await db.query(
        `INSERT INTO users (tenant_id, email, name, employee_id, role, status, supervisor_id)
         VALUES (:t, :email, :name, :emp, :role, 'active', :sup) RETURNING id`,
        { replacements: { t, email: `${key}@pareto.test`, name: `Nama ${key}`, emp: `E-${key}`, role: r, sup } });
      u[key] = row.id;
      tok[key] = await tokens.sign({ id: row.id, tenantId: t, role: r, email: `${key}@pareto.test` });
    };
    await add('hr', 'hr_admin');
    await add('spv', 'supervisor');
    await add('spv2', 'supervisor');
    await add('pim', 'pimpinan');
    await add('ani', 'learner', { sup: u.spv });
    await add('budi', 'learner', { sup: u.spv });
    await add('dedi', 'learner', { sup: u.spv2 });
    await add('luar', 'hr_admin', { t: other.id });
    for (const t of [tenant.id, other.id]) {
      await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'dna')`, { replacements: { t } });
      for (const key of ['module.dna', 'dna.development']) await flag(key, true, t);
    }
    role = (await send('post', '/job-roles', { name: 'Service Desk L1' }, 'hr')).body.data;
    role2 = (await send('post', '/job-roles', { name: 'Network Engineer' }, 'hr')).body.data;
    const bulk = await send('post', '/competencies/bulk', { items: [
      { kind: 'job', jobRoleId: role.id, name: 'Fondasi layanan', code: 'ST-B1', programTier: 'basic', requiredScore: 3 },
      { kind: 'job', jobRoleId: role.id, name: 'Penanganan insiden', code: 'ST-B2', programTier: 'basic', requiredScore: 3 },
      { kind: 'job', jobRoleId: role.id, name: 'Root cause analysis', code: 'ST-A1', programTier: 'advanced', requiredScore: 3 },
      { kind: 'job', jobRoleId: role.id, name: 'Dokumentasi tiket', code: 'ST-X1' },
      { kind: 'job', jobRoleId: role2.id, name: 'Routing', code: 'NE-01', programTier: 'basic' },
    ] }, 'hr');
    expect(bulk.status).toBe(201);
    for (const row of bulk.body.data) c[row.code] = row;
    for (const key of ['ani', 'budi', 'dedi']) await send('put', `/employees/${u[key]}/position`, { jobRoleId: role.id }, 'hr');
    await send('post', `/job-roles/${role.id}/dictionary/approve`, {}, 'hr');
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id IN (:ids)', { replacements: { ids: [tenant.id, other.id] }, transaction });
    });
    await db.close();
  });

  const paretoPath = (id = role.id) => `/job-roles/${id}/pareto`;

  describe('daftar Pareto (§6.1)', () => {
    it('flag dna.pareto mati: 403 FEATURE_DISABLED', async () => {
      const r = await get(paretoPath(), 'hr');
      expect(r.status).toBe(403);
      expect(r.body.error.code).toBe('FEATURE_DISABLED');
      expect((await send('put', paretoPath(), { competencyIds: [] }, 'hr')).status).toBe(403);
      await flag('dna.pareto');
      await flag('dna.pareto', true, other.id);
    });

    it('belum diatur: daftar kosong', async () => {
      const r = await get(paretoPath(), 'hr');
      expect(r.status).toBe(200);
      expect(r.body.data).toEqual([]);
    });

    it('HR menyimpan daftar; urutan body = peringkat', async () => {
      const r = await send('put', paretoPath(), { competencyIds: [c['ST-B2'].id, c['ST-B1'].id] }, 'hr');
      expect(r.status).toBe(200);
      expect(r.body.data).toEqual([
        { competencyId: c['ST-B2'].id, code: 'ST-B2', name: 'Penanganan insiden', programTier: 'basic', requiredScore: 3, rank: 1 },
        { competencyId: c['ST-B1'].id, code: 'ST-B1', name: 'Fondasi layanan', programTier: 'basic', requiredScore: 3, rank: 2 },
      ]);
      const back = await get(paretoPath(), 'spv');
      expect(back.status).toBe(200);
      expect(back.body.data.map((x) => x.code)).toEqual(['ST-B2', 'ST-B1']);
    });

    it('menyimpan ulang menggantikan seluruh daftar', async () => {
      const r = await send('put', paretoPath(), { competencyIds: [c['ST-B1'].id, c['ST-A1'].id, c['ST-B2'].id] }, 'hr');
      expect(r.status).toBe(200);
      expect(r.body.data.map((x) => [x.code, x.rank])).toEqual([['ST-B1', 1], ['ST-A1', 2], ['ST-B2', 3]]);
    });

    it('hanya HR yang boleh mengubah; karyawan tidak boleh membaca', async () => {
      const put = await send('put', paretoPath(), { competencyIds: [] }, 'spv');
      expect(put.status).toBe(403);
      expect(put.body.error.code).toBe('ROLE_FORBIDDEN');
      expect((await get(paretoPath(), 'ani')).status).toBe(403);
    });

    it.each([
      ['kompetensi jabatan lain', () => [c['NE-01'].id]],
      ['tanpa Level Program', () => [c['ST-X1'].id]],
      ['duplikat', () => [c['ST-B1'].id, c['ST-B1'].id]],
      ['lebih dari sepuluh', () => Array(11).fill(c['ST-B1'].id)],
      ['bukan daftar', () => 'x'],
      ['bukan id', () => ['bukan-uuid']],
    ])('400 untuk %s', async (_label, ids) => {
      const r = await send('put', paretoPath(), { competencyIds: ids() }, 'hr');
      expect(r.status).toBe(400);
    });

    it('jabatan tenant lain atau bukan UUID: 404', async () => {
      expect((await get(paretoPath(role.id), 'luar')).status).toBe(404);
      expect((await get(paretoPath('x'), 'hr')).status).toBe(404);
    });

    it('mengosongkan daftar', async () => {
      const r = await send('put', paretoPath(), { competencyIds: [] }, 'hr');
      expect(r.status).toBe(200);
      expect(r.body.data).toEqual([]);
      await send('put', paretoPath(), { competencyIds: [c['ST-B1'].id, c['ST-B2'].id] }, 'hr');
    });
  });

  describe('wawancara Pareto (§6.2)', () => {
    const iv = (path) => `/interview${path}`;
    const future = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    const assign = (who, ids, extra = {}) => send('post', iv('/assignments'), { tier: 'pareto', jobRoleId: role.id, assigneeIds: ids, dueDate: future, ...extra }, who);
    const drain = () => app.locals.dnaInterview.drain();
    let aniAssignment;

    it('dna.interview mati: tier employee 403, tier pareto jalan', async () => {
      const emp = await send('post', iv('/assignments'), { tier: 'employee', jobRoleId: role.id, assigneeIds: [u.ani], dueDate: future }, 'spv');
      expect(emp.status).toBe(403);
      expect(emp.body.error.code).toBe('FEATURE_DISABLED');
      expect((await get(iv('/dictionary-proposals?jobRoleId=' + role.id), 'hr')).status).toBe(403);
    });

    it('HR melihat daftar Pareto dan karyawan jabatan di GET /assignments', async () => {
      const r = await get(iv(`/assignments?jobRoleId=${role.id}`), 'hr');
      expect(r.status).toBe(200);
      expect(r.body.data.leaders).toBeUndefined(); // bagian DN-1 hanya bila dna.interview menyala
      expect(r.body.data.pareto).toMatchObject({
        enabled: true, assignBy: 'hr_or_leader', dictionaryApproved: true,
        list: [{ competencyId: c['ST-B1'].id, name: 'Fondasi layanan', rank: 1 }, { competencyId: c['ST-B2'].id, name: 'Penanganan insiden', rank: 2 }],
      });
      expect(r.body.data.pareto.employees.map((e) => e.userId).sort()).toEqual([u.ani, u.budi, u.dedi].sort());
    });

    it('HR menugaskan; bukan karyawan jabatan ini ditolak; durasi bawaan 15', async () => {
      const r = await assign('hr', [u.ani, u.spv]);
      expect(r.status).toBe(201);
      expect(r.body.data.assigned).toHaveLength(1);
      expect(r.body.data.assigned[0]).toMatchObject({ assigneeId: u.ani, tier: 'pareto', durationMinutes: 15 });
      expect(r.body.data.rejected).toEqual([u.spv]);
      aniAssignment = r.body.data.assigned[0].id;
      expect((await assign('hr', [u.ani])).body.data.skipped).toHaveLength(1);
    });

    it('atasan menugaskan bawahan langsungnya saja', async () => {
      const r = await assign('spv', [u.budi, u.dedi]);
      expect(r.status).toBe(201);
      expect(r.body.data.assigned.map((a) => a.assigneeId)).toEqual([u.budi]);
      expect(r.body.data.rejected).toEqual([u.dedi]);
      const list = await get(iv('/assignments'), 'spv');
      const job = list.body.data.jobs.find((j) => j.jobRoleId === role.id);
      expect(job.pareto).toMatchObject({ canAssign: true, blockedBy: null });
      expect(job.pareto.team.find((m) => m.userId === u.budi).assignment).toMatchObject({ status: 'assigned' });
    });

    it('HR membatalkan penugasan Pareto siapa pun penugasnya; karyawan tidak bisa menugaskan', async () => {
      const budi = (await get(iv(`/assignments?jobRoleId=${role.id}`), 'hr')).body.data.pareto.employees.find((e) => e.userId === u.budi);
      const r = await send('patch', iv(`/assignments/${budi.assignment.id}`), { status: 'cancelled' }, 'hr');
      expect(r.status).toBe(200);
      expect((await assign('ani', [u.budi])).status).toBe(403);
    });

    it('daftar kosong 409 PARETO_EMPTY; kamus belum sah 409 DICTIONARY_NOT_APPROVED', async () => {
      const empty = await send('post', iv('/assignments'), { tier: 'pareto', jobRoleId: role2.id, assigneeIds: [u.ani], dueDate: future }, 'hr');
      expect(empty.status).toBe(409);
      expect(empty.body.error.code).toBe('PARETO_EMPTY');
      await send('put', `/job-roles/${role2.id}/pareto`, { competencyIds: [c['NE-01'].id] }, 'hr');
      const notApproved = await send('post', iv('/assignments'), { tier: 'pareto', jobRoleId: role2.id, assigneeIds: [u.ani], dueDate: future }, 'hr');
      expect(notApproved.status).toBe(409);
      expect(notApproved.body.error.code).toBe('DICTIONARY_NOT_APPROVED');
    });

    it('alur penuh: persetujuan Pareto, satu pertanyaan terbuka per kompetensi, ringkasan, usulan skor', async () => {
      const wrong = await send('post', iv(`/assignments/${aniAssignment}/consent`), { consentVersion: 'dna-posisi-v1.1' }, 'ani');
      expect(wrong.status).toBe(409);
      const session0 = await get(iv(`/assignments/${aniAssignment}/session`), 'ani');
      expect(session0.body.data.consentText).toMatchObject({ kind: 'dna-pareto', code: 'dna-pareto-v1.1' });
      const consent = await send('post', iv(`/assignments/${aniAssignment}/consent`), { consentVersion: 'dna-pareto-v1.1' }, 'ani');
      expect(consent.status).toBe(200);
      expect(consent.body.data.question).toMatchObject({ position: 1, theme: 'p1', options: [] });
      expect(consent.body.data.question.text).toContain('Fondasi layanan');
      const q = calls.filter((x) => x.op === 'question').pop().args;
      expect(q).toMatchObject({ tier: 'pareto', theme: 'p1', position: 1, total: 2, competency: { name: 'Fondasi layanan' } });

      const t1 = await send('post', iv(`/assignments/${aniAssignment}/turns`), { text: 'Saya membuka tiket dan mencatat keluhan.' }, 'ani');
      expect(t1.body.data.question).toMatchObject({ theme: 'p2', options: [] });
      expect(t1.body.data.question.text).toContain('Penanganan insiden');
      const t2 = await send('post', iv(`/assignments/${aniAssignment}/turns`), { text: 'Saya eskalasi ke L2 bila lewat 30 menit.' }, 'ani');
      expect(t2.body.data).toEqual({ question: null, done: true });
      expect((await send('post', iv(`/assignments/${aniAssignment}/turns`), { text: 'lagi' }, 'ani')).status).toBe(409);

      const session = await get(iv(`/assignments/${aniAssignment}/session`), 'ani');
      expect(session.body.data).toMatchObject({ questionCount: 2, answerCount: 2,
        themes: [{ theme: 'p1', label: 'Fondasi layanan' }, { theme: 'p2', label: 'Penanganan insiden' }] });

      const s = await send('post', iv(`/assignments/${aniAssignment}/summary`), {}, 'ani');
      expect(s.status).toBe(201);
      expect(s.body.data.themes.map((t) => t.theme)).toEqual(['p1', 'p2']);
      expect(calls.filter((x) => x.op === 'summary').pop().args.themes).toEqual(session.body.data.themes);
      expect((await send('post', iv(`/assignments/${aniAssignment}/summary/confirm`), {}, 'ani')).status).toBe(200);
      await drain();
      const { transcript } = calls.filter((x) => x.op === 'assess').pop().args; // menilai percakapannya, bukan ringkasannya
      expect(transcript.filter((t) => t.speaker === 'human').map((t) => t.text)).toEqual(
        ['Saya membuka tiket dan mencatat keluhan.', 'Saya eskalasi ke L2 bila lewat 30 menit.']);
      expect(transcript.filter((t) => t.speaker === 'ai')).toHaveLength(2);

      const props = await get(iv(`/score-proposals?jobRoleId=${role.id}`), 'hr');
      expect(props.status).toBe(200);
      expect(props.body.data.filter((p) => p.user.id === u.ani).map((p) => p.competency.code).sort()).toEqual(['ST-B1', 'ST-B2']);
    });

    // Menjaga kalimat teks dna-pareto di docs/ewi/janji-persetujuan.md tentang siapa melihat apa
    it('percakapannya hanya untuk pesertanya dan tersimpan terenkripsi; HR menerima skor dan alasannya, atasan hanya statusnya', async () => {
      const percakapan = /membuka tiket dan mencatat keluhan|eskalasi ke L2 bila lewat/;
      for (const who of ['hr', 'spv', 'luar']) expect((await get(iv(`/assignments/${aniAssignment}/session`), who)).status).toBe(404);

      const usulan = await get(iv(`/score-proposals?jobRoleId=${role.id}`), 'hr');
      expect(usulan.body.data.filter((p) => p.user.id === u.ani).map((p) => typeof p.evidence)).toEqual(['string', 'string']);
      expect((await get(iv(`/score-proposals?jobRoleId=${role.id}`), 'spv')).status).toBe(403);
      const { jobs } = (await get(iv('/assignments'), 'spv')).body.data;
      expect(jobs.find((j) => j.jobRoleId === role.id).pareto.team.find((m) => m.userId === u.ani)).toEqual({
        userId: u.ani, name: 'Nama ani', assignment: { id: aniAssignment, status: 'completed', dueDate: future } });

      const [tersimpan] = await db.query(`SELECT text AS isi FROM dna_interview_turns WHERE assignment_id = :id
        UNION ALL SELECT summary FROM dna_assignments WHERE id = :id`, { replacements: { id: aniAssignment } });
      expect(tersimpan).toHaveLength(4 + 1);
      expect(tersimpan.map((x) => x.isi).join('\n')).not.toMatch(percakapan);
    });

    it('karyawan bisa mengulang wawancara Pareto satu kali', async () => {
      const { id } = (await assign('hr', [u.dedi])).body.data.assigned[0];
      expect((await send('post', iv(`/assignments/${id}/consent`), { consentVersion: 'dna-pareto-v1.1' }, 'dedi')).status).toBe(200);
      expect((await send('post', iv(`/assignments/${id}/restart`), {}, 'dedi')).body.data).toEqual({ restartsLeft: 0 });
      const lagi = await send('post', iv(`/assignments/${id}/restart`), {}, 'dedi');
      expect([lagi.status, lagi.body.error.code]).toEqual([409, 'RESTART_LIMIT']);
    });

    it('penugasan employee berjalan membuat penugasan Pareto dilewati', async () => {
      await flag('dna.interview');
      try {
        await db.query(`INSERT INTO dna_assignments (tenant_id, job_role_id, assignee_id, assigned_by, tier, due_date)
                        VALUES (:t, :j, :a, :b, 'employee', :d)`, { replacements: { t: tenant.id, j: role.id, a: u.budi, b: u.spv, d: future } });
        const r = await assign('hr', [u.budi]);
        expect(r.body.data.skipped.map((x) => x.userId)).toEqual([u.budi]);
      } finally { await flag('dna.interview', false); }
    });

    it('assignBy leader_after_validation: HR 403, atasan tanpa validasi 409', async () => {
      await db.query(`UPDATE tenants SET settings = jsonb_set(COALESCE(settings, '{}'::jsonb), '{dna}', COALESCE(settings->'dna', '{}'::jsonb) || '{"pareto":{"assignBy":"leader_after_validation"}}'::jsonb) WHERE id = :t`, { replacements: { t: tenant.id } });
      try {
        expect((await assign('hr', [u.dedi])).status).toBe(403);
        const r = await assign('spv2', [u.dedi]);
        expect(r.status).toBe(409);
        expect(r.body.error.code).toBe('LEADER_INTERVIEW_REQUIRED');
      } finally {
        await db.query(`UPDATE tenants SET settings = settings #- '{dna,pareto}' WHERE id = :t`, { replacements: { t: tenant.id } });
      }
    });
  });

  describe('gap % dan tanda Pareto (§6.3)', () => {
    const GAP = { 0: 100, 1: 67, 2: 33, 3: 0, 4: 0 }; // target 3 (§3)

    it('usulan skor membawa gapPercent perkiraan dan paretoRank', async () => {
      const r = await get(`/interview/score-proposals?jobRoleId=${role.id}`, 'hr');
      const mine = r.body.data.filter((p) => p.user.id === u.ani);
      expect(mine.length).toBe(2);
      for (const p of mine) {
        expect(p.gapPercent).toBe(GAP[p.score]);
        expect(p.paretoRank).toBe(p.competency.code === 'ST-B1' ? 1 : 2);
      }
      const ids = mine.map((p) => p.id);
      expect((await send('post', '/interview/score-proposals/decision', { decision: 'approve', ids }, 'hr')).status).toBe(200);
    });

    it('rencana B4 menandai modul Pareto dengan gapPercent dan ringkasan Pareto', async () => {
      const r = await get(`/employees/${u.ani}/development-plan`, 'spv');
      expect(r.status).toBe(200);
      const modules = r.body.data.tiers.flatMap((t) => t.modules);
      const b1 = modules.find((m) => m.code === 'ST-B1');
      expect(b1.paretoRank).toBe(1);
      expect(b1.gapPercent).toBe(GAP[b1.score]);
      expect(modules.find((m) => m.code === 'ST-A1')).toMatchObject({ paretoRank: null, gapPercent: null });
      const met = ['ST-B1', 'ST-B2'].filter((code) => modules.find((m) => m.code === code).score >= 3).length;
      expect(r.body.data.pareto).toEqual({ total: 2, met, assessed: 2 });
    });

    it('flag mati: bentuk rencana B4 lama', async () => {
      await flag('dna.pareto', false);
      try {
        const r = await get(`/employees/${u.ani}/development-plan`, 'hr');
        expect(r.body.data.pareto).toBeUndefined();
        expect(r.body.data.tiers[0].modules[0].paretoRank).toBeUndefined();
      } finally { await flag('dna.pareto'); }
    });
  });

  describe('penugasan modul Pareto (§6.4)', () => {
    const plan = (who, userId = u.ani) => get(`/employees/${userId}/pareto-plan`, who);
    const assignModule = (who, competencyId, userId = u.ani) => send('post', `/employees/${userId}/pareto-plan`, { competencyId }, who);
    let gapCode; let metCode;

    beforeAll(async () => {
      await flag('module.li');
      // skor ani: satu kompetensi Pareto di bawah target, satu memenuhi (asesmen HR manual, sumber hr)
      gapCode = 'ST-B2'; metCode = 'ST-B1';
      for (const [code, score] of [[gapCode, 1], [metCode, 3]]) {
        await db.query(`INSERT INTO lna_assessments (tenant_id, user_id, competency_id, score, source, assessor, assessed_at)
                        VALUES (:t, :u, :c, :s, 'manual_interview', 'HR', now() + interval '1 minute')`, { replacements: { t: tenant.id, u: u.ani, c: c[code].id, s: score } });
      }
    });

    it('atasan melihat kompetensi Pareto bawahan dengan status, gap %, dan modul belum tersedia', async () => {
      const r = await plan('spv');
      expect(r.status).toBe(200);
      expect(r.body.data.competencies.map((x) => [x.code, x.status, x.gapPercent, x.course])).toEqual([
        [metCode, 'met', 0, null], [gapCode, 'gap', 67, null],
      ]);
      expect((await plan('spv2')).status).toBe(404);
      expect((await plan('ani')).status).toBe(403);
    });

    it('§3: pimpinan juga atasan untuk bawahan langsungnya saja', async () => {
      expect((await plan('pim')).status).toBe(404);
      await db.query('UPDATE users SET supervisor_id = :p WHERE id = :u', { replacements: { p: u.pim, u: u.ani } });
      try {
        expect((await plan('pim')).status).toBe(200);
      } finally { await db.query('UPDATE users SET supervisor_id = :s WHERE id = :u', { replacements: { s: u.spv, u: u.ani } }); }
    });

    it('modul belum ada di EliteMentor: 409 MODULE_NOT_READY tanpa baris rencana', async () => {
      const r = await assignModule('spv', c[gapCode].id);
      expect(r.status).toBe(409);
      expect(r.body.error.code).toBe('MODULE_NOT_READY');
      const [[{ n }]] = await db.query(`SELECT count(*)::int AS n FROM lna_training_plan_items WHERE user_id = :u`, { replacements: { u: u.ani } });
      expect(n).toBe(0);
    });

    it('bukan Pareto, tanpa gap, belum dinilai: 409 dengan kode masing-masing', async () => {
      expect((await assignModule('hr', c['ST-A1'].id)).body.error.code).toBe('NOT_PARETO');
      expect((await assignModule('hr', c[metCode].id)).body.error.code).toBe('NO_GAP');
      expect((await assignModule('hr', c[gapCode].id, u.budi)).body.error.code).toBe('NOT_ASSESSED');
    });

    it('course Moodle saja tidak cukup; course EliteMentor membuat rencana Pareto (belum terkirim tanpa EliteMentor)', async () => {
      const course = async (source, ref) => {
        const [[row]] = await db.query(`INSERT INTO lna_catalog_items (tenant_id, source, external_ref, title, active) VALUES (:t, :s, :r, :title, true) RETURNING id`,
          { replacements: { t: tenant.id, s: source, r: ref, title: `Course ${ref}` } });
        await db.query('INSERT INTO lna_catalog_item_competencies (tenant_id, catalog_item_id, competency_id) VALUES (:t, :i, :c)', { replacements: { t: tenant.id, i: row.id, c: c[gapCode].id } });
      };
      await course('moodle', 'MD-1');
      expect((await assignModule('spv', c[gapCode].id)).body.error.code).toBe('MODULE_NOT_READY');
      await course('elitementor', 'EM-1');
      const r = await assignModule('spv', c[gapCode].id);
      expect(r.status).toBe(201);
      expect(r.body.data.plan).toMatchObject({ origin: 'pareto', status: 'new', competencyId: c[gapCode].id, catalogItemRef: 'EM-1' });
      expect(r.body.data.assignment).toMatchObject({ status: 'not_sent', code: 'ASSIGN_UNAVAILABLE' });
      const again = await assignModule('hr', c[gapCode].id);
      expect(again.status).toBe(409);
      expect(again.body.error.code).toBe('ALREADY_PLANNED');
      const view = await plan('hr');
      expect(view.body.data.competencies.find((x) => x.code === gapCode).plan).toMatchObject({ status: 'new', active: false });
      const resend = await send('post', `/employees/${u.ani}/pareto-plan/${r.body.data.plan.id}/send`, {}, 'hr');
      expect(resend.status).toBe(200);
      expect(resend.body.data.assignment.status).toBe('not_sent');
    });

    it('skor baru ≥ target disetujui HR menyelesaikan rencana Pareto', async () => {
      const [[a]] = await db.query(`SELECT id FROM dna_assignments WHERE assignee_id = :u AND tier = 'pareto' LIMIT 1`, { replacements: { u: u.ani } });
      await db.query(`UPDATE dna_assignments SET completed_at = now() + interval '2 minutes' WHERE id = :a`, { replacements: { a: a.id } });
      // usulan wawancara ulang: dibuka lagi dengan skor 3 (setara wawancara Pareto baru setelah belajar)
      await db.query(`UPDATE dna_score_proposals SET status = 'pending', score = 3, assessment_id = NULL, decided_by = NULL, decided_at = NULL
                       WHERE assignment_id = :a AND competency_id = :c`, { replacements: { a: a.id, c: c[gapCode].id } });
      const pending = (await get(`/interview/score-proposals?jobRoleId=${role.id}`, 'hr')).body.data.filter((p) => p.user.id === u.ani);
      expect((await send('post', '/interview/score-proposals/decision', { decision: 'approve', ids: pending.map((p) => p.id) }, 'hr')).status).toBe(200);
      const view = await plan('hr');
      const row = view.body.data.competencies.find((x) => x.code === gapCode);
      expect(row.status).toBe('met');
      expect(row.plan).toBeNull();
      const [[p]] = await db.query(`SELECT status FROM lna_training_plan_items WHERE user_id = :u AND origin = 'pareto'`, { replacements: { u: u.ani } });
      expect(p.status).toBe('completed');
      const [logs] = await db.query(`SELECT meta FROM audit_logs WHERE tenant_id = :t AND resource = 'tna.plan_item' AND meta->>'via' = 'dna_score'`, { replacements: { t: tenant.id } });
      expect(logs).toHaveLength(1);
      expect(logs[0].meta).toMatchObject({ origin: 'pareto', status: 'completed' });
    });

    // Menjaga kalimat teks dna-pareto: "Skor yang disetujui HR dapat menjadi salah satu dasar rekomendasi promosi."
    it('syarat promosi hanya menghitung skor yang sudah disetujui HR, bukan usulan yang masih menunggu', async () => {
      await flag('promotion.recommendation');
      const terpenuhi = async () => (await get('/career/map', 'hr')).body.data.employees.find((e) => e.id === u.ani).pareto;
      expect(await terpenuhi()).toEqual({ total: 2, met: 2 });
      const [[usulan]] = await db.query(`UPDATE dna_score_proposals SET status = 'pending', score = 1, assessment_id = NULL, decided_by = NULL, decided_at = NULL
                                         WHERE user_id = :u AND competency_id = :c RETURNING id`, { replacements: { u: u.ani, c: c[metCode].id } });
      expect(await terpenuhi()).toEqual({ total: 2, met: 2 });
      expect((await send('post', '/interview/score-proposals/decision', { decision: 'approve', ids: [usulan.id] }, 'hr')).status).toBe(200);
      expect(await terpenuhi()).toEqual({ total: 2, met: 1 });
    });
  });

  describe('temuan di luar Pareto (§6.5)', () => {
    const tna = (method, path, body, who) => request(app)[method](`/api/tna${path}`).set(as(who)).send(body);
    const f = {};
    beforeAll(async () => {
      await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'tna') ON CONFLICT DO NOTHING`, { replacements: { t: tenant.id } });
      for (const key of ['module.tna', 'tna.review_workspace']) await flag(key);
      const [[p]] = await db.query(`INSERT INTO lna_projects (tenant_id, name) VALUES (:t, 'TNA') RETURNING id`, { replacements: { t: tenant.id } });
      for (const [key, code] of [['luar', 'ST-A1'], ['tanpa', null], ['pareto', 'ST-B2']]) {
        const [[row]] = await db.query(
          `INSERT INTO lna_findings (tenant_id, project_id, user_id, category, title, review_status, competency_id)
           VALUES (:t, :p, :u, 'training', :title, 'approved', :c) RETURNING id`,
          { replacements: { t: tenant.id, p: p.id, u: u.budi, title: `temuan ${key}`, c: code ? c[code].id : null } });
        f[key] = row.id;
      }
    });

    it('rencana tidak dibuat untuk temuan di luar Pareto atau tanpa kompetensi', async () => {
      for (const key of ['luar', 'tanpa']) {
        const r = await tna('post', `/findings/${f[key]}/plan`, {}, 'hr');
        expect(r.status).toBe(409);
        expect(r.body.error.code).toBe('OUTSIDE_PARETO');
      }
      expect((await tna('post', `/findings/${f.pareto}/plan`, {}, 'hr')).status).toBe(201);
    });

    it('data Tinjauan HR menandai temuan di luar Pareto', async () => {
      const r = await tna('get', '/review/solutions', undefined, 'hr');
      expect(r.status).toBe(200);
      const byId = new Map(r.body.data.training.map((x) => [x.findingId, x.outsidePareto]));
      expect([byId.get(f.luar), byId.get(f.tanpa), byId.get(f.pareto)]).toEqual([true, true, false]);
    });

    it('rencana lama dari temuan di luar Pareto: course tidak bisa dipasang dan tidak bisa ditugaskan', async () => {
      const [[plan]] = await db.query(`INSERT INTO lna_training_plan_items (tenant_id, finding_id, user_id, origin, status) VALUES (:t, :f, :u, 'hr', 'new') RETURNING id`,
        { replacements: { t: tenant.id, f: f.luar, u: u.budi } });
      const patch = await tna('patch', `/plan-items/${plan.id}`, { catalogItemRef: 'EM-1', catalogItemTitle: 'Course', catalogSource: 'elitementor' }, 'hr');
      expect(patch.status).toBe(409);
      expect(patch.body.error.code).toBe('OUTSIDE_PARETO');
      await db.query(`UPDATE lna_training_plan_items SET catalog_item_ref = 'EM-1', catalog_source = 'elitementor', catalog_item_title = 'Course' WHERE id = :id`, { replacements: { id: plan.id } });
      const assign = await tna('post', `/plan-items/${plan.id}/assign`, {}, 'hr');
      expect(assign.status).toBe(409);
      expect(assign.body.error.code).toBe('OUTSIDE_PARETO');
      expect((await tna('patch', `/plan-items/${plan.id}`, { status: 'rejected' }, 'hr')).status).toBe(200); // status tetap boleh
    });

    it('jabatan tanpa daftar Pareto: temuan tidak diblokir (daftar belum diatur HR)', async () => {
      const [[fx]] = await db.query(`SELECT project_id FROM lna_findings WHERE id = :id`, { replacements: { id: f.luar } });
      const role3 = (await send('post', '/job-roles', { name: 'Jabatan tanpa daftar' }, 'hr')).body.data;
      await db.query('UPDATE users SET job_role_id = :r WHERE id = :u', { replacements: { r: role3.id, u: u.dedi } });
      const [[row]] = await db.query(
        `INSERT INTO lna_findings (tenant_id, project_id, user_id, category, title, review_status)
         VALUES (:t, :p, :u, 'training', 'temuan jabatan tanpa daftar', 'approved') RETURNING id`,
        { replacements: { t: tenant.id, p: fx.project_id, u: u.dedi } });
      const r = await tna('post', `/findings/${row.id}/plan`, {}, 'hr');
      expect([r.status, r.body.error && r.body.error.code]).toEqual([201, undefined]);
    });

    it('flag mati: perilaku lama', async () => {
      await flag('dna.pareto', false);
      try {
        expect((await tna('post', `/findings/${f.luar}/plan`, {}, 'hr')).status).toBe(201);
        const r = await tna('get', '/review/solutions', undefined, 'hr');
        expect(r.body.data.training.find((x) => x.findingId === f.luar).outsidePareto).toBeUndefined();
      } finally { await flag('dna.pareto'); }
    });
  });
});
