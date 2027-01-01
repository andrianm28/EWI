// Sertifikat butir 2 dan 3 (spek docs/designs/sertifikat-kompetensi.md bagian 8): unggah, saran AI, persetujuan atasan/HR,
// dan efeknya ke gap kompetensi.
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { memoryStorage } = require('../../src/integrations/storage');
const { AI_ERRORS } = require('../../src/ai/errors');
const { createStubProvider } = require('../../src/ai/stub-provider');
const { makeConfig, sessionSigner } = require('../helpers');

const run = process.env.DATABASE_URL ? describe : describe.skip;
const BASE = '/api/dna/certifications';
const PDF = Buffer.from('%PDF-1.4\n% sertifikat\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), Buffer.alloc(12)]);

run('Sertifikat: unggah, saran AI, persetujuan (Postgres)', () => {
  let db; let app; let stores; let tokens; let A; let B;
  const storage = memoryStorage();
  const aiCalls = [];
  let aiGagal = null;
  const stub = createStubProvider();
  const ai = { ...stub, async suggestCertificationCompetencies(args) { aiCalls.push(args); if (aiGagal) throw aiGagal; return stub.suggestCertificationCompetencies(args); } };
  const tok = {}; const id = {};
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });
  const get = (path, who) => request(app).get(`${BASE}${path}`).set(as(who));
  const post = (path, body, who) => request(app).post(`${BASE}${path}`).set(as(who)).send(body);
  const put = (path, body, who) => request(app).put(`${BASE}${path}`).set(as(who)).send(body);
  const putFile = (cid, buf, who, filename = 'sertifikat AWS.pdf') => request(app)
    .put(`${BASE}/${cid}/file?filename=${encodeURIComponent(filename)}`).set(as(who)).set('Content-Type', 'application/octet-stream').send(buf);
  const flag = (t, key, enabled = true) => db.query(
    `INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, :key, :enabled)
     ON CONFLICT (tenant_id, key) DO UPDATE SET enabled = EXCLUDED.enabled`, { replacements: { t, key, enabled } });
  const kode = (res) => res.body && res.body.error && res.body.error.code;
  const gapOf = async (who, uid, compId) => {
    const res = await request(app).get(`/api/dna/employees/${uid}`).set(as(who));
    return res.body.data.gap.items.find((i) => i.competencyId === compId);
  };
  const audits = (resource) => db.query('SELECT action, meta FROM audit_logs WHERE tenant_id = :t AND resource = :resource ORDER BY id',
    { replacements: { t: A.id, resource }, type: 'SELECT' });

  async function addUser(t, key, role, extra = {}) {
    const [[row]] = await db.query(
      `INSERT INTO users (tenant_id, email, name, employee_id, role, status, supervisor_id, job_role_id)
       VALUES (:t, :email, :name, :emp, :role, 'active', :sup, :jr) RETURNING id`,
      { replacements: { t, email: `${key}@sp.test`, name: `Nama ${key}`, emp: extra.emp || null, role, sup: extra.sup || null, jr: extra.jr || null } });
    id[key] = row.id;
    tok[key] = await tokens.sign({ id: row.id, tenantId: t, role, email: `${key}@sp.test` });
  }
  async function addComp(t, jr, name, definition, extra = {}) {
    const [[row]] = await db.query(
      `INSERT INTO lna_competencies (tenant_id, job_role_id, kind, name, definition, required_score, approved_at)
       VALUES (:t, :jr, 'job', :name, :definition, :req, ${extra.unapproved ? 'NULL' : 'now()'}) RETURNING id`,
      { replacements: { t, jr, name, definition, req: extra.required ?? 3 } });
    return row.id;
  }

  beforeAll(async () => {
    const config = makeConfig();
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    stores = createStores(db);
    app = createApp({ config, stores, storage, ai });
    tokens = sessionSigner(config, stores.authSessions);
    const slug = `sp-${Date.now()}`;
    [[A]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Tenant A') RETURNING id`, { replacements: { slug } });
    [[B]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Tenant B') RETURNING id`, { replacements: { slug: `${slug}-b` } });
    const [[jr]] = await db.query(`INSERT INTO lna_job_roles (tenant_id, name) VALUES (:t, 'Service Delivery L1') RETURNING id`, { replacements: { t: A.id } });
    id.jr = jr.id;
    id.cloud = await addComp(A.id, jr.id, 'Mengoperasikan layanan cloud AWS', 'Menjalankan layanan Amazon Web Services', { required: 3 });
    id.pm = await addComp(A.id, jr.id, 'Mengelola proyek layanan', 'Project management layanan pelanggan', { required: 2 });
    id.draft = await addComp(A.id, jr.id, 'Cloud draf belum disahkan', 'cloud', { unapproved: true });
    await addUser(A.id, 'hr', 'hr_admin');
    await addUser(A.id, 'hr2', 'hr_admin');
    await addUser(A.id, 'spv', 'supervisor', { jr: jr.id });
    await addUser(A.id, 'spv2', 'supervisor');
    await addUser(A.id, 'aji', 'learner', { emp: 'E-1', sup: id.spv, jr: jr.id });
    await addUser(A.id, 'robby', 'learner', { emp: 'E-2', sup: id.spv, jr: jr.id });
    await addUser(A.id, 'yatim', 'learner', { emp: 'E-3', jr: jr.id });
    await addUser(A.id, 'lain', 'learner', { emp: 'E-4', sup: id.spv2, jr: jr.id });
    await addUser(B.id, 'hrB', 'hr_admin');
    for (const t of [A.id, B.id]) {
      await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')`, { replacements: { t } });
      await flag(t, 'module.dna');
    }
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id IN (:ids)', { replacements: { ids: [A.id, B.id] }, transaction });
    });
    await db.close();
  });

  it('flag mati: 403 FEATURE_DISABLED', async () => {
    const res = await get('', 'aji');
    expect(res.status).toBe(403);
    expect(kode(res)).toBe('FEATURE_DISABLED');
    await flag(A.id, 'dna.certifications');
  });

  it('karyawan menambah sertifikat, mengunggah berkas, lalu meminta saran AI (judul + penyelenggara saja)', async () => {
    const bad = await post('', { title: '', issuer: 'AWS', passedAt: '2026-06-01' }, 'aji');
    expect(bad.status).toBe(400);
    const res = await post('', { title: 'AWS Certified Cloud Practitioner', issuer: 'Amazon Web Services', passedAt: '2026-06-01', expiresAt: '2029-06-01' }, 'aji');
    expect(res.status).toBe(201);
    id.cert = res.body.data.id;
    expect(res.body.data).toMatchObject({ userId: id.aji, source: 'upload', fileName: null, claims: [] });
    expect(kode(await post('', { title: 'aws certified cloud practitioner', issuer: 'AMAZON WEB SERVICES', passedAt: '2026-06-01' }, 'aji'))).toBe('DUPLICATE');

    expect(kode(await post(`/${id.cert}/suggest`, {}, 'aji'))).toBe('FILE_REQUIRED');
    expect((await putFile(id.cert, MP4, 'aji')).status).toBe(400);
    expect((await putFile(id.cert, PDF, 'robby')).status).toBe(404);
    const up = await putFile(id.cert, PDF, 'aji', '../KTP "Aji".pdf');
    expect(up.status).toBe(200);
    expect(up.body.data).toMatchObject({ fileName: 'KTP Aji.pdf', fileMime: 'application/pdf' });

    const sug = await post(`/${id.cert}/suggest`, {}, 'aji');
    expect(sug.status).toBe(200);
    expect(sug.body.data.claims.map((k) => [k.competencyName, k.status])).toEqual([['Mengoperasikan layanan cloud AWS', 'suggested']]);
    expect(aiCalls).toHaveLength(1);
    expect(Object.keys(aiCalls[0]).sort()).toEqual(['competencies', 'issuer', 'title']);
    expect(aiCalls[0].competencies.map((c) => c.id)).not.toContain(id.draft);
    expect(JSON.stringify(aiCalls[0])).not.toMatch(/Nama aji|aji@sp\.test|2026-06-01|PDF/);
    const usage = await db.query("SELECT submodule FROM ai_usage_logs WHERE tenant_id = :t AND operation = 'suggest_certification'", { replacements: { t: A.id }, type: 'SELECT' });
    expect(usage).toEqual([{ submodule: 'dna' }]);
  });

  it('cakupan: karyawan dirinya, atasan timnya, HR semua, tenant lain tidak; berkas hanya pemilik, atasannya, HR', async () => {
    expect((await get('', 'aji')).body.data.map((c) => c.id)).toEqual([id.cert]);
    expect((await get('', 'robby')).body.data).toEqual([]);
    expect((await get('', 'spv')).body.data.map((c) => c.id)).toEqual([id.cert]);
    expect((await get('', 'spv2')).body.data).toEqual([]);
    expect((await get(`?userId=${id.aji}`, 'hr')).body.data.map((c) => c.id)).toEqual([id.cert]);
    await flag(B.id, 'dna.certifications');
    expect((await get('', 'hrB')).body.data).toEqual([]);
    for (const who of ['aji', 'spv', 'hr']) expect((await get(`/${id.cert}/file`, who)).status).toBe(200);
    for (const who of ['robby', 'spv2', 'hrB']) expect((await get(`/${id.cert}/file`, who)).status).toBe(404);
    expect((await audits('dna.certification_file')).filter((a) => a.action === 'read')).toHaveLength(3);
  });

  it('aturan bawaan atasan dan HR: atasan saja belum cukup; HR lalu menyetujui; gap menjadi terpenuhi', async () => {
    expect((await get('/settings', 'spv')).body.data).toEqual({ approval: 'supervisor_and_hr', options: ['supervisor_and_hr', 'supervisor_or_hr'] });
    const claim = (await get('', 'aji')).body.data[0].claims[0];
    id.claim = claim.id;
    expect((await gapOf('hr', id.aji, id.cloud)).status).toBe('not_assessed');
    expect(kode(await post(`/claims/${id.claim}/decision`, { decision: 'approve' }, 'aji'))).toBe('SELF_DECISION');
    expect(kode(await post(`/claims/${id.claim}/decision`, { decision: 'approve' }, 'robby'))).toBe('ROLE_FORBIDDEN');
    expect((await post(`/claims/${id.claim}/decision`, { decision: 'approve' }, 'spv2')).status).toBe(404);

    const q = await get('/queue', 'spv');
    expect(q.body.data.pending.map((k) => k.id)).toEqual([id.claim]);
    expect(q.body.data.pending[0]).toMatchObject({ employeeName: 'Nama aji', certificationTitle: 'AWS Certified Cloud Practitioner', hasFile: true });

    let d = await post(`/claims/${id.claim}/decision`, { decision: 'approve' }, 'spv');
    expect(d.status).toBe(200);
    expect(d.body.data).toMatchObject({ status: 'suggested', supervisorDecision: 'approve' });
    expect((await get('/queue', 'spv')).body.data.pending).toEqual([]);
    expect((await get('/queue', 'hr')).body.data.pending.map((k) => k.id)).toEqual([id.claim]);
    expect(kode(await putFile(id.cert, PDF, 'aji'))).toBe('DECIDED');

    d = await post(`/claims/${id.claim}/decision`, { decision: 'approve' }, 'hr');
    expect(d.body.data.status).toBe('approved');
    expect(await gapOf('hr', id.aji, id.cloud)).toMatchObject({ status: 'met', score: 3, source: 'certification' });
    expect(await gapOf('aji', id.aji, id.cloud)).toMatchObject({ status: 'met' });
    const [a] = await db.query("SELECT evidence FROM lna_assessments WHERE tenant_id = :t AND user_id = :u AND source = 'certification'", { replacements: { t: A.id, u: id.aji }, type: 'SELECT' });
    expect(a.evidence).toMatch(/^enc:|^Sertifikat: /);
    expect((await audits('dna.certification_claim')).map((x) => x.meta.decision)).toEqual(['approve', 'approve']);
    expect(JSON.stringify(await audits('dna.certification_claim'))).not.toMatch(/note/);
  });

  it('HR menolak sesudah disetujui (alasan wajib): skor sertifikat dihapus, gap kembali; HR bisa membuka lagi', async () => {
    expect((await post(`/claims/${id.claim}/decision`, { decision: 'reject', note: 'pendek' }, 'hr')).status).toBe(400);
    const d = await post(`/claims/${id.claim}/decision`, { decision: 'reject', note: 'Perlu dibuktikan lewat wawancara kompetensi.' }, 'hr2');
    expect(d.body.data).toMatchObject({ status: 'rejected', rejectNote: 'Perlu dibuktikan lewat wawancara kompetensi.' });
    expect((await gapOf('hr', id.aji, id.cloud)).status).toBe('not_assessed');
    const mine = (await get('', 'aji')).body.data[0].claims[0];
    expect(mine).toMatchObject({ status: 'rejected', rejectNote: 'Perlu dibuktikan lewat wawancara kompetensi.' });
    expect(kode(await post(`/claims/${id.claim}/decision`, { decision: 'approve' }, 'hr'))).toBe('ALREADY_REJECTED');
    expect((await post(`/claims/${id.claim}/reopen`, {}, 'spv')).status).toBe(403);
    const r = await post(`/claims/${id.claim}/reopen`, {}, 'hr');
    expect(r.body.data).toMatchObject({ status: 'suggested', supervisorDecision: null, hrDecision: null, rejectNote: null });
  });

  it('skor yang lebih tinggi tidak diturunkan; persetujuan sesudah wawancara di hari yang sama tetap menang', async () => {
    await db.query(`INSERT INTO lna_assessments (tenant_id, user_id, competency_id, score, source, confidence) VALUES (:t, :u, :c, 1, 'ai_interview', 0.8)`,
      { replacements: { t: A.id, u: id.aji, c: id.cloud } });
    expect((await gapOf('hr', id.aji, id.cloud)).status).toBe('gap');
    expect((await post(`/claims/${id.claim}/decision`, { decision: 'approve' }, 'spv')).body.data.status).toBe('suggested');
    expect((await post(`/claims/${id.claim}/decision`, { decision: 'approve' }, 'hr')).body).toMatchObject({ data: { status: 'approved' } });
    expect(await gapOf('hr', id.aji, id.cloud)).toMatchObject({ status: 'met', source: 'certification' });

    const c2 = (await post('', { title: 'Project Management Professional', issuer: 'PMI', passedAt: '2025-01-10', userId: id.robby }, 'hr')).body.data;
    await db.query(`INSERT INTO lna_assessments (tenant_id, user_id, competency_id, score, source, confidence) VALUES (:t, :u, :c, 4, 'manual_interview', 1)`,
      { replacements: { t: A.id, u: id.robby, c: id.pm } });
    await putFile(c2.id, PDF, 'hr');
    const s = (await post(`/${c2.id}/suggest`, {}, 'hr')).body.data.claims[0];
    expect(kode(await post(`/claims/${s.id}/decision`, { decision: 'approve' }, 'hr'))).toBeUndefined();
    const ok = await post(`/claims/${s.id}/decision`, { decision: 'approve' }, 'spv');
    expect(ok.body.data).toMatchObject({ status: 'approved', assessmentId: null });
    expect(await gapOf('hr', id.robby, id.pm)).toMatchObject({ status: 'met', score: 4, source: 'manual_interview' });
  });

  it('satu orang tidak mengisi dua keputusan; karyawan tanpa atasan cukup HR; HR tidak memutus sertifikatnya sendiri', async () => {
    await db.query('UPDATE users SET supervisor_id = :hr WHERE id = :u', { replacements: { hr: id.hr, u: id.lain } });
    const c = (await post('', { title: 'Google Cloud Digital Leader', issuer: 'Google', passedAt: '2026-02-01', userId: id.lain }, 'hr')).body.data;
    await putFile(c.id, PDF, 'hr');
    const k = (await post(`/${c.id}/suggest`, {}, 'hr')).body.data.claims[0];
    // token HR dipakai sebagai atasan: peran aktif token supervisor, user yang sama
    await flag(A.id, 'auth.multi_role');
    await db.query("INSERT INTO user_roles (tenant_id, user_id, role) VALUES (:t, :u, 'supervisor') ON CONFLICT DO NOTHING", { replacements: { t: A.id, u: id.hr } });
    tok.hrAsSpv = await tokens.sign({ id: id.hr, tenantId: A.id, role: 'supervisor', email: 'hr@sp.test' });
    expect((await post(`/claims/${k.id}/decision`, { decision: 'approve' }, 'hrAsSpv')).status).toBe(200);
    expect(kode(await post(`/claims/${k.id}/decision`, { decision: 'approve' }, 'hr'))).toBe('SAME_PERSON');

    const y = (await post('', { title: 'AWS Cloud Architect Associate', issuer: 'Amazon Web Services', passedAt: '2026-01-01' }, 'yatim')).body.data;
    await putFile(y.id, PDF, 'yatim');
    const ky = (await post(`/${y.id}/suggest`, {}, 'yatim')).body.data.claims[0];
    expect((await post(`/claims/${ky.id}/decision`, { decision: 'approve' }, 'hr')).body.data.status).toBe('approved');

    await db.query('UPDATE users SET supervisor_id = NULL WHERE id = :u', { replacements: { u: id.hr } });
    const own = (await post('', { title: 'AWS Cloud Developer Associate', issuer: 'Amazon Web Services', passedAt: '2026-01-01', userId: id.hr }, 'hr')).body.data;
    await db.query('UPDATE users SET job_role_id = :jr WHERE id = :u', { replacements: { jr: id.jr, u: id.hr } });
    await putFile(own.id, PDF, 'hr');
    const ko = (await post(`/${own.id}/suggest`, {}, 'hr')).body.data.claims[0];
    expect(kode(await post(`/claims/${ko.id}/decision`, { decision: 'approve' }, 'hr2'))).toBeUndefined();
    expect(kode(await post(`/claims/${ko.id}/decision`, { decision: 'approve' }, 'hr'))).toBe('SELF_DECISION');
  });

  it('ganti aturan ke "atasan atau HR" (hanya HR) menyetujui saran yang sudah punya satu persetujuan sah', async () => {
    const c = (await post('', { title: 'Cloud Ops Bootcamp', issuer: 'Dicoding', passedAt: '2026-04-01' }, 'robby')).body.data;
    await putFile(c.id, PDF, 'robby');
    const k = (await post(`/${c.id}/suggest`, {}, 'robby')).body.data.claims[0];
    await post(`/claims/${k.id}/decision`, { decision: 'approve' }, 'spv');
    expect((await put('/settings', { approval: 'supervisor_or_hr' }, 'spv')).status).toBe(403);
    expect((await put('/settings', { approval: 'hr_only' }, 'hr')).status).toBe(400);
    const s = await put('/settings', { approval: 'supervisor_or_hr' }, 'hr');
    expect(s.body.data).toMatchObject({ approval: 'supervisor_or_hr', reevaluated: 2 }); // juga saran Google Cloud yang disetujui atasannya (HR)
    const mine = (await get('', 'robby')).body.data.find((x) => x.id === c.id);
    expect(mine.claims[0].status).toBe('approved');
    const [t] = await db.query('SELECT settings FROM tenants WHERE id = :t', { replacements: { t: A.id }, type: 'SELECT' });
    expect(t.settings.dna).toEqual({ certificationApproval: 'supervisor_or_hr' });
    await put('/settings', { approval: 'supervisor_and_hr' }, 'hr');
  });

  it('sertifikat kedaluwarsa tidak bisa dimintakan saran; impor tanpa saran bisa dimintakan sekaligus oleh HR', async () => {
    const old = (await post('', { title: 'ITIL Foundation cloud', issuer: 'Axelos', passedAt: '2020-01-01', expiresAt: '2023-01-01' }, 'robby')).body.data;
    await putFile(old.id, PDF, 'robby');
    expect(kode(await post(`/${old.id}/suggest`, {}, 'robby'))).toBe('EXPIRED');
    await db.query(`INSERT INTO lna_certifications (tenant_id, user_id, title, issuer, passed_at, source) VALUES
      (:t, :u, 'AWS Cloud Quest', 'Amazon Web Services', '2026-05-01', 'import'), (:t, :u, 'Kursus Masak', 'Lain', '2026-05-01', 'import')`,
    { replacements: { t: A.id, u: id.robby } });
    expect((await post('/suggest-pending', {}, 'spv')).status).toBe(403);
    const r = await post('/suggest-pending', {}, 'hr');
    expect(r.body.data).toMatchObject({ processed: 2, remaining: 0 });
    const list = (await get(`?userId=${id.robby}`, 'hr')).body.data;
    expect(list.find((c) => c.title === 'AWS Cloud Quest').claims.map((k) => k.competencyName)).toEqual(['Mengoperasikan layanan cloud AWS']);
    expect((await post('/suggest-pending', {}, 'hr')).body.data).toMatchObject({ processed: 0, remaining: 0 });
  });

  it('review: kedaluwarsa tidak bisa disetujui (tolak tetap bisa); klaim yang macet karena atasan dihapus kembali ke antrean HR', async () => {
    const c = (await post('', { title: 'Cloud Engineer Bootcamp', issuer: 'Dicoding', passedAt: '2026-01-01' }, 'robby')).body.data;
    await putFile(c.id, PDF, 'robby');
    const k = (await post(`/${c.id}/suggest`, {}, 'robby')).body.data.claims[0];
    await db.query("UPDATE lna_certifications SET expires_at = '2026-02-01' WHERE id = :c", { replacements: { c: c.id } });
    expect(kode(await post(`/claims/${k.id}/decision`, { decision: 'approve' }, 'hr'))).toBe('EXPIRED');
    expect((await post(`/claims/${k.id}/decision`, { decision: 'reject', note: 'Sertifikat sudah tidak berlaku.' }, 'hr')).body.data.status).toBe('rejected');

    const c2 = (await post('', { title: 'Cloud Fundamentals', issuer: 'Coursera', passedAt: '2026-03-01' }, 'robby')).body.data;
    await putFile(c2.id, PDF, 'robby');
    const k2 = (await post(`/${c2.id}/suggest`, {}, 'robby')).body.data.claims[0];
    expect((await post(`/claims/${k2.id}/decision`, { decision: 'approve' }, 'hr')).body.data.status).toBe('suggested');
    expect((await get('/queue', 'hr')).body.data.pending.map((x) => x.id)).not.toContain(k2.id);
    await db.query('UPDATE users SET supervisor_id = NULL WHERE id = :u', { replacements: { u: id.robby } });
    const q = (await get('/queue', 'hr')).body.data.pending;
    expect(q.map((x) => x.id)).toContain(k2.id);
    expect(q.find((x) => x.id === k2.id).fileName).toBe('sertifikat AWS.pdf');
    expect((await post(`/claims/${k2.id}/decision`, { decision: 'approve' }, 'hr')).body.data.status).toBe('approved');
    await db.query('UPDATE users SET supervisor_id = :s WHERE id = :u', { replacements: { s: id.spv, u: id.robby } });
  });

  it('review: dua sertifikat untuk kompetensi yang sama; satu ditolak, skor tetap dari yang lain. Karyawan tidak bisa menghapus sertifikat yang sudah diputus', async () => {
    await db.query("DELETE FROM lna_assessments WHERE tenant_id = :t AND user_id = :u", { replacements: { t: A.id, u: id.yatim } });
    const mk = async (title) => {
      const c = (await post('', { title, issuer: 'Amazon Web Services', passedAt: '2026-02-01' }, 'yatim')).body.data;
      await putFile(c.id, PDF, 'yatim');
      const k = (await post(`/${c.id}/suggest`, {}, 'yatim')).body.data.claims.find((x) => x.competencyId === id.cloud);
      expect((await post(`/claims/${k.id}/decision`, { decision: 'approve' }, 'hr')).body.data.status).toBe('approved');
      return { c, k };
    };
    const first = await mk('AWS Cloud Practitioner Essentials');
    const second = await mk('AWS Cloud Technical Essentials');
    expect(await gapOf('hr', id.yatim, id.cloud)).toMatchObject({ status: 'met', source: 'certification' });
    await post(`/claims/${first.k.id}/decision`, { decision: 'reject', note: 'Sertifikat pertama tidak sah.' }, 'hr');
    expect(await gapOf('hr', id.yatim, id.cloud)).toMatchObject({ status: 'met', source: 'certification' });
    expect(kode(await request(app).delete(`${BASE}/${first.c.id}`).set(as('yatim')))).toBe('DECIDED');
    expect((await request(app).delete(`${BASE}/${second.c.id}`).set(as('hr'))).status).toBe(200);
    // sertifikat AWS Cloud Architect yang disetujui di test sebelumnya kini memberi skornya
    expect(await gapOf('hr', id.yatim, id.cloud)).toMatchObject({ status: 'met', source: 'certification' });
  });

  it('review: berkas lebih dari 10 MB ditolak 413 sebelum disimpan', async () => {
    const c = (await post('', { title: 'Cloud Besar', issuer: 'X', passedAt: '2026-02-01' }, 'robby')).body.data;
    const big = Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)]);
    const res = await putFile(c.id, big, 'robby');
    expect(res.status).toBe(413);
    expect((await get('', 'robby')).body.data.find((x) => x.id === c.id).hasFile).toBe(false);
  });

  it('karyawan hanya menghapus sertifikat tanpa saran yang disetujui; HR menghapus beserta skor dan berkasnya', async () => {
    expect(kode(await request(app).delete(`${BASE}/${id.cert}`).set(as('aji')))).toBe('DECIDED');
    const key = (await db.query('SELECT file_key AS k FROM lna_certifications WHERE id = :c', { replacements: { c: id.cert }, type: 'SELECT' }))[0].k;
    expect(await storage.get(key)).not.toBeNull();
    expect((await request(app).delete(`${BASE}/${id.cert}`).set(as('hr'))).status).toBe(200);
    expect(await storage.get(key)).toBeNull();
    expect((await gapOf('hr', id.aji, id.cloud)).source).toBe('ai_interview');
  });

  it('saran kompetensi sertifikat gagal: 502 AI_FAILED dan satu baris ai_failure tanpa pesan penyedia (RV-1.12)', async () => {
    const judul = 'Sertifikat untuk uji galat AI';
    const cid = (await post('', { title: judul, issuer: 'Penyelenggara Uji', passedAt: '2026-06-01' }, 'robby')).body.data.id;
    expect((await putFile(cid, PDF, 'robby')).status).toBe(200);
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      for (const [galat, code] of [[AI_ERRORS.throttled(), 'AI_THROTTLED'], [new Error(`galat penyedia yang mengulang "${judul}"`), 'AI_UNEXPECTED']]) {
        aiGagal = galat;
        spy.mockClear();
        const res = await post(`/${cid}/suggest`, {}, 'robby');
        expect([res.status, kode(res)]).toEqual([502, 'AI_FAILED']);
        const lines = spy.mock.calls.map((c) => c.join(' '));
        expect(lines).toHaveLength(1);
        expect(lines[0]).not.toContain(judul);
        expect(JSON.parse(lines[0])).toMatchObject({ event: 'ai_failure', requestId: res.headers['x-request-id'], code, route: '/api/dna/certifications/:id/suggest' });
      }
    } finally { spy.mockRestore(); aiGagal = null; }
  });
});
