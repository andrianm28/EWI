// PK-U5 (keputusan D3, 11 Des): saran AI -> persetujuan HR + tenggat -> diteruskan ke atasan langsung (in-app + email)
// -> atasan Mulai kerjakan / Tandai selesai dengan catatan + tautan bukti -> HR melihat penyelesaian.
// Spek: docs/designs/pk-u5-alur-improvement-needs.md bagian 11.
const request = require('supertest');
const { AI_ERRORS } = require('../../src/ai/errors');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { memoryMailer } = require('../../src/integrations/mailer');
const { makeConfig, sessionSigner } = require('../helpers');
const { todayWib } = require('../../src/modules/ina/domain');

const run = process.env.DATABASE_URL ? describe : describe.skip;
const BASE = '/api/ina';
const plusDays = (n) => new Date(Date.parse(`${todayWib()}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

run('PK-U5 alur Improvement Needs (Postgres)', () => {
  let db; let app; let tokens; let stores; let A; let B; let mailer; let projectA;
  const tok = {}; const id = {}; const f = {};
  const aiCalls = [];
  let failNext = null; // RV-1.12: galat yang dilempar penyedia pada panggilan berikutnya
  // penyedia AI palsu: hanya suggestImprovement; penyedia lain tidak dipanggil di test ini
  const ai = {
    name: 'uji',
    async suggestImprovement(args) {
      aiCalls.push(args);
      if (failNext) { const e = failNext; failNext = null; throw e; }
      return { category: 'budaya', subLabel: null, action: 'Adakan sesi kesepakatan cara kerja tim.', reason: 'Masalah kerja sama tim.', usage: [{ operation: 'suggest_improvement', provider: 'uji', model: 'm', inputTokens: 10, outputTokens: 5, latencyMs: 1 }] };
    },
  };
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });
  const get = (path, who = 'hr') => request(app).get(`${BASE}${path}`).set(as(who));
  const post = (path, body, who = 'hr') => request(app).post(`${BASE}${path}`).set(as(who)).send(body);
  const patch = (path, body, who = 'hr') => request(app).patch(`${BASE}${path}`).set(as(who)).send(body);
  const handoff = (ids) => request(app).post('/api/tna/review/improvement-handoff').set(as('hr')).send({ findingIds: ids });
  const sql = (q, replacements = {}) => db.query(q, { replacements, type: 'SELECT' });
  const flag = (tenantId, key, enabled = true) => db.query(
    `INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, :key, :enabled)
     ON CONFLICT (tenant_id, key) DO UPDATE SET enabled = EXCLUDED.enabled`, { replacements: { t: tenantId, key, enabled } });
  const audits = (event) => sql(`SELECT meta FROM audit_logs WHERE tenant_id = :t AND resource = 'ina.action' AND meta->>'event' = :event ORDER BY id`, { t: A.id, event });
  const actionOf = async (findingId) => (await sql('SELECT id FROM ina_actions WHERE tenant_id = :t AND finding_id = :f', { t: A.id, f: findingId }))[0].id;
  const find = async (actionId, who = 'hr') => (await get('/actions', who)).body.data.find((a) => a.id === actionId);

  async function addUser(tenantId, key, role, extra = {}) {
    const [[row]] = await db.query(
      `INSERT INTO users (tenant_id, email, name, role, status, supervisor_id) VALUES (:t, :email, :name, :role, 'active', :sup) RETURNING id`,
      { replacements: { t: tenantId, email: `${key}@u5.test`, name: `Nama ${key}`, role, sup: extra.sup || null } });
    id[key] = row.id;
    tok[key] = await tokens.sign({ id: row.id, tenantId, role, email: `${key}@u5.test` });
  }
  async function addFinding(key, userId, title) {
    f[key] = (await stores.tna.insertFinding(A.id, { projectId: projectA, userId, category: 'non_training', title, reviewStatus: 'approved' })).id;
  }

  beforeAll(async () => {
    const config = makeConfig({ APP_BASE_URL: 'https://elgos.test' });
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    stores = createStores(db);
    mailer = memoryMailer();
    app = createApp({ config, stores, mailer, ai });
    tokens = sessionSigner(config, stores.authSessions);
    const slug = `u5-${Date.now()}`;
    [[A]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Tenant A') RETURNING id`, { replacements: { slug } });
    [[B]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Tenant B') RETURNING id`, { replacements: { slug: `${slug}-b` } });
    await addUser(A.id, 'hr', 'hr_admin');
    await addUser(A.id, 'spv', 'supervisor');
    await addUser(A.id, 'spv2', 'supervisor');
    await addUser(A.id, 'staf', 'learner', { sup: id.spv });
    await addUser(A.id, 'lain', 'learner', { sup: id.spv2 });
    await addUser(A.id, 'learnerSpv', 'learner');
    await addUser(A.id, 'bawah', 'learner', { sup: id.learnerSpv }); // atasan langsungnya bukan akun berperan Atasan
    await addUser(A.id, 'eta', 'eta_admin');
    await addUser(B.id, 'hrB', 'hr_admin');
    const [[p]] = await db.query(`INSERT INTO lna_projects (tenant_id, name) VALUES (:a, 'U5') RETURNING id`, { replacements: { a: A.id } });
    projectA = p.id;
    for (const t of [A.id, B.id]) {
      await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')`, { replacements: { t } });
      for (const key of ['module.tna', 'tna.review_workspace', 'module.ina', 'ina.dashboard', 'ina.ai_verification']) await flag(t, key);
    }
    await addFinding('lama', id.staf, 'SOP eskalasi belum diperbarui');
    await addFinding('budaya', id.staf, 'Kerja sama antar shift kurang');
    await addFinding('lain', id.lain, 'Akses sistem tiket lambat');
    await addFinding('tanpaAtasan', id.bawah, 'Alat kerja rusak');
    await addFinding('ganda', id.staf, 'Perangkat headset sering rusak');
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id IN (:ids)', { replacements: { ids: [A.id, B.id] }, transaction });
    });
    await db.close();
  });

  it('flag mati: serah tetap B9 (approved), rute alur baru 403', async () => {
    expect((await handoff([f.lama])).status).toBe(200);
    id.aLama = await actionOf(f.lama);
    const a = await find(id.aLama);
    expect(a.approvalStatus).toBe('approved');
    expect((await post(`/actions/${id.aLama}/owner-status`, { status: 'in_progress' }, 'spv')).body.error.code).toBe('FEATURE_DISABLED');
    expect((await post(`/actions/${id.aLama}/approve`, {})).body.error.code).toBe('FEATURE_DISABLED');
    expect((await get('/access/me', 'spv')).body.data).toEqual({ level: null, pendingVerifications: 0 });
    // tindakan B9 lama tetap approved; pemiliknya dikosongkan supaya hitungan berikut hanya memuat alur baru
    expect((await patch(`/actions/${id.aLama}`, { ownerUserId: null })).status).toBe(200);
  });

  it('flag menyala: serah membuat pending + saran aturan + pemilik atasan langsung; atasan tidak melihat pending', async () => {
    await flag(A.id, 'ina.workflow');
    const res = await handoff([f.budaya, f.lain, f.tanpaAtasan, f.ganda]);
    expect(res.body.data.actionsCreated).toBe(4);
    expect(aiCalls).toHaveLength(0); // serah tidak memanggil AI (triase egm)
    id.aBudaya = await actionOf(f.budaya); id.aLain = await actionOf(f.lain); id.aTanpa = await actionOf(f.tanpaAtasan); id.aGanda = await actionOf(f.ganda);
    const list = await get('/actions');
    expect(list.body.meta.pending).toBe(4);
    const a = list.body.data.find((x) => x.id === id.aBudaya);
    expect(a).toMatchObject({ approvalStatus: 'pending', ownerUserId: id.spv, category: 'budaya', actionText: expect.any(String), ownerEligible: true });
    expect(a.suggestion).toMatchObject({ category: 'budaya', source: 'aturan', action: a.actionText });
    // U-15: tanpa kata kunci tidak pernah kosong
    const tanpa = list.body.data.find((x) => x.id === id.aTanpa);
    expect(tanpa).toMatchObject({ ownerUserId: id.learnerSpv, ownerEligible: false });
    // atasan berizin pun tidak melihat pending; Super Admin juga tidak
    await stores.tna.grantNonTraining(A.id, id.spv2, id.hr);
    expect((await get('/actions', 'spv2')).body.data.map((x) => x.id)).not.toContain(id.aLain);
    expect((await get(`/actions/${id.aLain}`, 'spv2')).status).toBe(404);
    expect((await get('/actions', 'spv')).body.data).toEqual([]);
    expect((await get('/access/me', 'spv')).body.data).toMatchObject({ level: 'owner', assignedActions: 0 });
    // verifikasi AI hanya untuk tindakan yang sudah disetujui
    expect((await post(`/actions/${id.aBudaya}/verifications`, {})).status).toBe(409);
  });

  it('RV-1.12: AI gagal saat menyarankan -> saran aturan, satu baris ai_failure tanpa judul tindakan', async () => {
    failNext = AI_ERRORS.accessDenied('model-uji-ina', 'ap-southeast-1');
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const res = await post(`/actions/${id.aBudaya}/suggestion`, {});
      expect(res.status).toBe(200);
      expect(res.body.data.suggestion).toMatchObject({ source: 'aturan' });
      const lines = spy.mock.calls.map((c) => c.join(' ')).filter((l) => l.includes('ai_failure'));
      expect(lines).toHaveLength(1);
      expect(JSON.parse(lines[0])).toMatchObject({ code: 'AI_ACCESS_DENIED', route: '/api/ina/actions/:id/suggestion', requestId: res.headers['x-request-id'] });
      expect(lines[0]).not.toContain('Kerja sama antar shift');
    } finally {
      spy.mockRestore();
    }
  });

  it('saran AI saat HR membuka baris pending; menimpa kategori dan tindakan', async () => {
    const res = await post(`/actions/${id.aBudaya}/suggestion`, {});
    expect(res.status).toBe(200);
    expect(aiCalls.pop()).toEqual({ title: 'Kerja sama antar shift kurang', competencyName: null });
    expect(res.body.data).toMatchObject({ category: 'budaya', actionText: 'Adakan sesi kesepakatan cara kerja tim.' });
    expect(res.body.data.suggestion).toMatchObject({ source: 'ai', reason: 'Masalah kerja sama tim.' });
    expect((await sql(`SELECT count(*)::int AS n FROM ai_usage_logs WHERE tenant_id = :t AND operation = 'suggest_improvement'`, { t: A.id }))[0].n).toBe(1);
    expect((await post(`/actions/${id.aBudaya}/suggestion`, {}, 'spv')).status).toBe(403);
  });

  it('HR PATCH status pada pending ditolak kecuali Ditolak', async () => {
    expect((await patch(`/actions/${id.aGanda}`, { status: 'in_progress' })).body.error.code).toBe('NOT_APPROVED');
    expect((await patch(`/actions/${id.aGanda}`, { status: 'rejected' })).status).toBe(200);
  });

  it('setujui: validasi tenggat, isi, dan pemilik', async () => {
    const ok = { category: 'budaya', actionText: 'Adakan sesi kesepakatan cara kerja tim.', dueDate: plusDays(7) };
    for (const [body, code] of [
      [{ ...ok, dueDate: undefined }, 'BAD_REQUEST'],
      [{ ...ok, dueDate: plusDays(-1) }, 'BAD_REQUEST'],
      [{ ...ok, actionText: 'ab' }, 'BAD_REQUEST'],
      [{ ...ok, category: 'lainnya' }, 'BAD_REQUEST'],
      [{ ...ok, ownerUserId: id.staf }, 'OWNER_ROLE'],
    ]) {
      const r = await post(`/actions/${id.aBudaya}/approve`, body);
      expect([r.status, r.body.error.code]).toEqual([400, code]);
    }
    expect((await post(`/actions/${id.aTanpa}/approve`, { ...ok, category: 'alat' })).body.error.code).toBe('OWNER_ROLE');
    expect((await post(`/actions/${id.aBudaya}/approve`, ok, 'spv')).status).toBe(403);
    await flag(B.id, 'ina.workflow');
    expect((await request(app).post(`${BASE}/actions/${id.aBudaya}/approve`).set(as('hrB')).send(ok)).status).toBe(404);
    expect((await request(app).post(`${BASE}/actions/${id.aBudaya}/suggestion`).set(as('hrB')).send({})).status).toBe(404);
  });

  it('setujui: tersimpan, email ke atasan tanpa judul, pengingat in-app, audit; setujui kedua 409', async () => {
    mailer.sent.length = 0;
    const res = await post(`/actions/${id.aBudaya}/approve`, { category: 'budaya', actionText: 'Adakan sesi kesepakatan cara kerja tim.', dueDate: plusDays(7) });
    expect(res.status).toBe(200);
    expect(res.body.notified).toBe(true);
    expect(res.body.data).toMatchObject({ approvalStatus: 'approved', status: 'new', dueDate: plusDays(7), notifiedAt: expect.any(String) });
    expect(mailer.sent).toHaveLength(1);
    const mail = mailer.sent[0];
    expect(mail.to).toBe('spv@u5.test');
    expect(`${mail.subject}\n${mail.text}`).not.toMatch(/Kerja sama antar shift|kesepakatan cara kerja/);
    expect(mail.text).toContain('https://elgos.test/ina');
    expect((await get('/access/me', 'spv')).body.data).toMatchObject({ level: 'owner', assignedActions: 1 });
    expect((await audits('approved'))[0].meta).toMatchObject({ notified: true, objectIds: [id.aBudaya] });
    expect((await post(`/actions/${id.aBudaya}/approve`, { category: 'budaya', actionText: 'Lagi lagi', dueDate: plusDays(7) })).body.error.code).toBe('ALREADY_APPROVED');
    expect((await post(`/actions/${id.aBudaya}/suggestion`, {})).body.error.code).toBe('ALREADY_APPROVED');
  });

  it('email gagal: persetujuan tetap, notified false, kirim ulang', async () => {
    const failing = { name: 'gagal', async send() { throw new Error('SES mati'); } };
    const app2 = createApp({ config: makeConfig({ APP_BASE_URL: 'https://elgos.test' }), stores, mailer: failing, ai });
    const r = await request(app2).post(`${BASE}/actions/${id.aLain}/approve`).set(as('hr'))
      .send({ category: 'sistem', actionText: 'Laporkan kendala ke tim TI.', dueDate: plusDays(3) });
    expect([r.status, r.body.notified, r.body.data.notifiedAt]).toEqual([200, false, null]);
    mailer.sent.length = 0;
    const again = await post(`/actions/${id.aLain}/notify`, {});
    expect([again.status, again.body.notified]).toEqual([200, true]);
    expect(mailer.sent.map((m) => m.to)).toEqual(['spv2@u5.test']);
    expect((await post(`/actions/${id.aGanda}/notify`, {})).status).toBe(409); // belum disetujui
  });

  it('atasan tanpa izin (owner) melihat tindakan miliknya saja (U-14)', async () => {
    const mine = await get('/actions', 'spv');
    expect(mine.body.meta.level).toBe('owner');
    expect(mine.body.data.map((a) => a.id)).toEqual([id.aBudaya]);
    expect(mine.body.data[0]).toMatchObject({ isMine: true, actionText: 'Adakan sesi kesepakatan cara kerja tim.', completion: null });
    expect(mine.body.data[0].suggestion).toBeUndefined();
    expect((await get(`/actions/${id.aLain}`, 'spv')).status).toBe(404);
    expect((await get(`/actions/${id.aBudaya}`, 'spv')).status).toBe(200);
    expect((await get('/actions', 'staf')).status).toBe(403);
  });

  it('pemilik: Mulai kerjakan, lalu Selesai wajib catatan + tautan bukti (U-16)', async () => {
    const os = (body, who = 'spv', aid = id.aBudaya) => post(`/actions/${aid}/owner-status`, body, who);
    expect((await os({ status: 'rejected' })).body.error.code).toBe('INVALID_TRANSITION');
    expect((await os({ status: 'in_progress' })).body.data).toMatchObject({ status: 'in_progress' });
    expect((await get('/access/me', 'spv')).body.data.assignedActions).toBe(0);
    for (const body of [
      { status: 'done' }, { status: 'done', note: 'pendek', evidenceUrl: 'https://x.id/a' },
      { status: 'done', note: 'Sesi tim sudah dilakukan.', evidenceUrl: 'javascript:alert(1)' },
      { status: 'done', note: 'Sesi tim sudah dilakukan.' },
    ]) expect((await os(body)).status).toBe(400);
    // bukan pemilik: atasan lain (berizin), HR, karyawan
    expect((await os({ status: 'done', note: 'Sesi tim sudah dilakukan.', evidenceUrl: 'https://x.id/a' }, 'spv2')).status).toBe(404);
    expect((await os({ status: 'done', note: 'Sesi tim sudah dilakukan.', evidenceUrl: 'https://x.id/a' }, 'hr')).status).toBe(404);
    const done = await os({ status: 'done', note: 'Sesi tim sudah dilakukan 12 Des.', evidenceUrl: 'https://drive.google.com/notulen' });
    expect(done.status).toBe(200);
    expect(done.body.data.completion).toMatchObject({ note: 'Sesi tim sudah dilakukan 12 Des.', evidenceUrl: 'https://drive.google.com/notulen', completedByName: 'Nama spv' });
    expect((await os({ status: 'in_progress' })).body.error.code).toBe('INVALID_TRANSITION');
    // HR melihat penyelesaian; temuan asal resolved
    expect((await find(id.aBudaya)).completion).toMatchObject({ evidenceUrl: 'https://drive.google.com/notulen', completedAt: expect.any(String) });
    expect((await sql('SELECT status FROM lna_findings WHERE id = :f', { f: f.budaya }))[0].status).toBe('resolved');
    const log = await audits('owner_status');
    expect(log.map((x) => x.meta.status)).toEqual([{ from: 'new', to: 'in_progress' }, { from: 'in_progress', to: 'done' }]);
    expect(JSON.stringify(log)).not.toContain('Sesi tim');
    // HR membuka ulang: penyelesaian dikosongkan
    expect((await patch(`/actions/${id.aBudaya}`, { status: 'in_progress' })).body.data.completion).toBeNull();
  });

  it('HR mengganti pemilik tindakan approved: syarat peran, email ulang; tenggat tak bisa dikosongkan', async () => {
    expect((await patch(`/actions/${id.aLain}`, { ownerUserId: id.staf })).body.error.code).toBe('OWNER_ROLE');
    expect((await patch(`/actions/${id.aLain}`, { dueDate: null })).status).toBe(400);
    mailer.sent.length = 0;
    const r = await patch(`/actions/${id.aLain}`, { ownerUserId: id.spv });
    expect(r.status).toBe(200);
    expect(mailer.sent.map((m) => m.to)).toEqual(['spv@u5.test']);
    expect((await audits('owner_changed')).length).toBe(1);
  });

  it('tindakan menyangkut individu tidak terlihat pemiliknya dan tidak dihitung', async () => {
    await patch(`/actions/${id.aLain}`, { involvesIndividual: true });
    expect((await get('/actions', 'spv')).body.data.map((a) => a.id)).not.toContain(id.aLain);
    expect((await post(`/actions/${id.aLain}/owner-status`, { status: 'in_progress' }, 'spv')).status).toBe(404);
    expect((await get('/access/me', 'spv')).body.data.assignedActions).toBe(0);
  });

  it('POST manual saat flag menyala dibuat pending dengan saran aturan', async () => {
    const r = await post('/actions', { title: 'Jadwal rapat mingguan sering bentrok' });
    expect(r.status).toBe(201);
    expect(r.body.data).toMatchObject({ approvalStatus: 'pending', category: 'lainnya', subLabel: 'Belum dikelompokkan' });
  });

  // ----- temuan code review (egm-codebase-details + mattpocock code-review), spek bagian 16 -----
  it('pending yang ditolak bisa dibuka lagi; saran tidak menyentuh pending yang ditolak', async () => {
    expect((await post(`/actions/${id.aGanda}/suggestion`, {})).body.error.code).toBe('REJECTED');
    expect((await patch(`/actions/${id.aGanda}`, { status: 'new' })).status).toBe(200);
    expect((await post(`/actions/${id.aGanda}/suggestion`, {})).status).toBe(200);
  });

  it('saran tidak menimpa kategori dan tindakan yang sudah HR ubah', async () => {
    const r = await post('/actions', { title: 'Headset tim sering rusak', category: 'sistem' });
    expect(r.body.data).toMatchObject({ category: 'sistem', actionText: 'Laporkan kendala sistem ke tim TI dan pantau sampai akses atau kinerjanya normal.' });
    const s = await post(`/actions/${r.body.data.id}/suggestion`, {});
    expect(s.status).toBe(200);
    expect(s.body.data).toMatchObject({ category: 'sistem', actionText: r.body.data.actionText });
    expect(s.body.data.suggestion).toMatchObject({ category: 'budaya', source: 'ai' });
  });

  it('tindakan menyangkut individu atau sudah ditutup: tanpa email saat disetujui atau ganti pemilik', async () => {
    expect((await patch(`/actions/${id.aGanda}`, { involvesIndividual: true })).status).toBe(200);
    mailer.sent.length = 0;
    const r = await post(`/actions/${id.aGanda}/approve`, { category: 'alat', actionText: 'Ganti headset yang rusak.', dueDate: plusDays(5) });
    expect([r.status, r.body.notified]).toEqual([200, false]);
    const ch = await patch(`/actions/${id.aGanda}`, { ownerUserId: id.spv2 });
    expect([ch.status, ch.body.notified]).toEqual([200, false]);
    expect((await post(`/actions/${id.aGanda}/notify`, {})).body.error.code).toBe('NOT_NOTIFIABLE');
    expect((await patch(`/actions/${id.aBudaya}`, { status: 'done' })).status).toBe(200);
    const ch2 = await patch(`/actions/${id.aBudaya}`, { ownerUserId: id.spv2 });
    expect([ch2.status, ch2.body.notified]).toEqual([200, false]);
    expect(mailer.sent).toEqual([]);
  });

  it('HR menandai Selesai: penyelesaian tanpa catatan, HR tercatat sebagai penyelesai', async () => {
    const a = await find(id.aBudaya);
    expect(a.completion).toMatchObject({ note: null, evidenceUrl: null, completedByName: 'Nama hr' });
  });

  it('tenant lain: semua rute alur 404', async () => {
    const asB = (m, path, body) => request(app)[m](`${BASE}${path}`).set(as('hrB')).send(body);
    expect((await asB('get', `/actions/${id.aLain}`)).status).toBe(404);
    expect((await asB('patch', `/actions/${id.aLain}`, { title: 'Ubah judul' })).status).toBe(404);
    expect((await asB('post', `/actions/${id.aLain}/notify`, {})).status).toBe(404);
    expect((await asB('post', `/actions/${id.aLain}/owner-status`, { status: 'in_progress' })).status).toBe(404);
  });

  it('setujui temuan yang persetujuan wawancaranya ditarik: 409 CONSENT_WITHDRAWN', async () => {
    const ws = await stores.interviews.create(A.id, { projectId: projectA, submodule: 'tna', intervieweeId: id.staf });
    f.beku = (await stores.tna.insertFinding(A.id, { projectId: projectA, userId: id.staf, sessionId: ws.id, category: 'non_training', title: 'Tim sering lembur', reviewStatus: 'approved' })).id;
    expect((await handoff([f.beku])).status).toBe(200);
    const aid = await actionOf(f.beku);
    await db.query('UPDATE lna_interview_sessions SET consent_withdrawn_at = now() WHERE id = :id', { replacements: { id: ws.id } });
    const r = await post(`/actions/${aid}/approve`, { category: 'budaya', actionText: 'Atur ulang beban kerja tim.', dueDate: plusDays(5) });
    expect(r.body.error.code).toBe('CONSENT_WITHDRAWN');
  });

  it('flag dimatikan: pending tetap tidak bocor ke atasan berizin', async () => {
    await flag(A.id, 'ina.workflow', false);
    const ids = (await get('/actions', 'spv2')).body.data.map((a) => a.id);
    expect(ids).not.toContain(id.aGanda);
    await flag(A.id, 'ina.workflow');
  });
});
