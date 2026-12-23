// MoM final UAT 11 Des, action item 4: atasan menandai tindakan perbaikan Selesai -> laporan ke HR (email + item di
// aplikasi), HR membuka ringkasan baca-saja yang menandai laporan sudah dilihat. Spek: docs/designs/mom-uat-final-15des.md bagian 1.
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { makeConfig, sessionSigner } = require('../helpers');
const { todayWib } = require('../../src/modules/ina/domain');

const run = process.env.DATABASE_URL ? describe : describe.skip;
const BASE = '/api/ina';

run('Laporan penyelesaian Improvement Needs ke HR (Postgres)', () => {
  let db; let app; let tokens; let stores; let A; let B; let projectA;
  const sent = [];
  let mailFails = false;
  const mailer = { name: 'uji', async send(msg) { if (mailFails) throw new Error('SES mati'); sent.push(msg); } };
  const tok = {}; const id = {};
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });
  const get = (path, who = 'hr') => request(app).get(`${BASE}${path}`).set(as(who));
  const post = (path, body, who = 'hr') => request(app).post(`${BASE}${path}`).set(as(who)).send(body);
  const patch = (path, body, who = 'hr') => request(app).patch(`${BASE}${path}`).set(as(who)).send(body);
  const sql = (q, replacements = {}) => db.query(q, { replacements, type: 'SELECT' });
  const flag = (tenantId, key, enabled = true) => db.query(
    `INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, :key, :enabled)
     ON CONFLICT (tenant_id, key) DO UPDATE SET enabled = EXCLUDED.enabled`, { replacements: { t: tenantId, key, enabled } });
  const find = async (actionId, who = 'hr') => (await get('/actions', who)).body.data.find((a) => a.id === actionId);
  const completedForHr = async (who = 'hr') => (await get('/access/me', who)).body.data.completedForHr;
  const DONE = { status: 'done', note: 'SOP eskalasi baru sudah dibagikan ke tim.', evidenceUrl: 'https://docs.example.test/sop-baru' };

  async function addUser(tenantId, key, role, extra = {}) {
    const [[row]] = await db.query(
      `INSERT INTO users (tenant_id, email, name, role, status, supervisor_id) VALUES (:t, :email, :name, :role, :status, :sup) RETURNING id`,
      { replacements: { t: tenantId, email: `${key}@lap.test`, name: `Nama ${key}`, role, status: extra.status || 'active', sup: extra.sup || null } });
    id[key] = row.id;
    tok[key] = await tokens.sign({ id: row.id, tenantId, role, email: `${key}@lap.test` });
  }
  /** Temuan non-pelatihan -> serah -> HR menyetujui untuk `owner`. Return id tindakan. */
  async function approvedAction(title, owner = id.spv) {
    const f = await stores.tna.insertFinding(A.id, { projectId: projectA, userId: id.staf, category: 'non_training', title, reviewStatus: 'approved' });
    expect((await request(app).post('/api/tna/review/improvement-handoff').set(as('hr')).send({ findingIds: [f.id] })).status).toBe(200);
    const [{ id: aid }] = await sql('SELECT id FROM ina_actions WHERE tenant_id = :t AND finding_id = :f', { t: A.id, f: f.id });
    const res = await post(`/actions/${aid}/approve`, { category: 'sop', actionText: 'Perbarui SOP eskalasi tiket.', dueDate: todayWib(), ownerUserId: owner });
    expect(res.status).toBe(200);
    return aid;
  }

  beforeAll(async () => {
    const config = makeConfig({ APP_BASE_URL: 'https://elgos.test' });
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    stores = createStores(db);
    app = createApp({ config, stores, mailer });
    tokens = sessionSigner(config, stores.authSessions);
    const slug = `lap-${Date.now()}`;
    [[A]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Tenant A') RETURNING id`, { replacements: { slug } });
    [[B]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Tenant B') RETURNING id`, { replacements: { slug: `${slug}-b` } });
    await addUser(A.id, 'hr', 'hr_admin');
    await addUser(A.id, 'hr2', 'hr_admin');
    await addUser(A.id, 'hrMati', 'hr_admin', { status: 'disabled' });
    await addUser(A.id, 'spv', 'supervisor');
    await addUser(A.id, 'staf', 'learner', { sup: id.spv });
    await addUser(B.id, 'hrB', 'hr_admin');
    const [[p]] = await db.query(`INSERT INTO lna_projects (tenant_id, name) VALUES (:a, 'Lap') RETURNING id`, { replacements: { a: A.id } });
    projectA = p.id;
    for (const t of [A.id, B.id]) {
      await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')`, { replacements: { t } });
      for (const key of ['module.tna', 'tna.review_workspace', 'module.ina', 'ina.dashboard', 'ina.workflow']) await flag(t, key);
    }
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id IN (:ids)', { replacements: { ids: [A.id, B.id] }, transaction });
    });
    await db.close();
  });

  it('atasan Selesai: email ke semua HR aktif tanpa isi temuan/catatan/bukti, laporan belum dilihat', async () => {
    id.a1 = await approvedAction('SOP eskalasi belum diperbarui');
    expect(await completedForHr()).toBe(0);
    sent.length = 0;
    expect((await post(`/actions/${id.a1}/owner-status`, { status: 'in_progress' }, 'spv')).status).toBe(200);
    expect(sent).toHaveLength(0); // hanya Selesai yang dilaporkan
    const res = await post(`/actions/${id.a1}/owner-status`, DONE, 'spv');
    expect(res.status).toBe(200);
    expect(res.body.hrNotified).toBe(true);
    expect(sent.map((m) => m.to).sort()).toEqual(['hr2@lap.test', 'hr@lap.test']);
    for (const m of sent) {
      expect(m.subject).toBe('Tindakan perbaikan selesai dilaporkan');
      expect(m.text).toContain('https://elgos.test/ina?selesai=1');
      expect(m.text).not.toMatch(/SOP eskalasi belum|SOP eskalasi baru|docs\.example\.test|Nama spv/);
    }
    expect(await completedForHr()).toBe(1);
    expect(await find(id.a1)).toMatchObject({ status: 'done', completionSeen: false });
    const [audit] = await sql(`SELECT meta FROM audit_logs WHERE tenant_id = :t AND resource = 'ina.action' AND meta->>'event' = 'owner_status'
                                AND meta->'status'->>'to' = 'done' ORDER BY id DESC LIMIT 1`, { t: A.id });
    expect(audit.meta.hrNotified).toBe(true);
  });

  it('access/me: hitungan hanya untuk HR', async () => {
    expect((await get('/access/me', 'spv')).body.data.completedForHr).toBeUndefined();
  });

  it('completion-seen: HR menandai sudah dilihat (idempoten); atasan 403; tenant lain 404', async () => {
    expect((await post(`/actions/${id.a1}/completion-seen`, {}, 'spv')).status).toBe(403);
    expect((await post(`/actions/${id.a1}/completion-seen`, {}, 'hrB')).status).toBe(404);
    const res = await post(`/actions/${id.a1}/completion-seen`, {});
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: id.a1, completionSeen: true, completion: { evidenceUrl: DONE.evidenceUrl } });
    expect(await completedForHr()).toBe(0);
    expect((await post(`/actions/${id.a1}/completion-seen`, {})).status).toBe(200);
  });

  it('completion-seen pada tindakan yang belum Selesai: 409 NOT_DONE', async () => {
    id.a2 = await approvedAction('Kerja sama antar shift kurang');
    const res = await post(`/actions/${id.a2}/completion-seen`, {});
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NOT_DONE');
  });

  it('HR menandai Selesai sendiri: tanpa email, langsung dianggap dilihat; buka ulang mengosongkan penanda', async () => {
    sent.length = 0;
    expect((await patch(`/actions/${id.a2}`, { status: 'done' })).status).toBe(200);
    expect(sent).toHaveLength(0);
    expect(await find(id.a2)).toMatchObject({ completionSeen: true });
    expect(await completedForHr()).toBe(0);
    // laporan atasan yang dibuka ulang lalu diselesaikan lagi oleh atasan muncul lagi sebagai laporan baru
    expect((await patch(`/actions/${id.a1}`, { status: 'in_progress' })).status).toBe(200);
    expect(await find(id.a1)).toMatchObject({ status: 'in_progress', completion: null }); // belum Selesai: tidak ada laporan
    expect((await post(`/actions/${id.a1}/owner-status`, DONE, 'spv')).status).toBe(200);
    expect(await completedForHr()).toBe(1);
    // PATCH tanpa status (mis. tenggat) tidak menghapus laporan
    expect((await patch(`/actions/${id.a1}`, { dueDate: todayWib() })).status).toBe(200);
    expect(await find(id.a1)).toMatchObject({ status: 'done', completionSeen: false, completion: { note: DONE.note } });
    await post(`/actions/${id.a1}/completion-seen`, {});
  });

  it('HR sebagai pemilik: tidak menerima email laporannya sendiri', async () => {
    const aid = await approvedAction('Perangkat headset sering rusak', id.hr2);
    sent.length = 0;
    expect((await post(`/actions/${aid}/owner-status`, { status: 'in_progress' }, 'hr2')).status).toBe(200);
    const res = await post(`/actions/${aid}/owner-status`, DONE, 'hr2');
    expect(res.status).toBe(200);
    expect(sent.map((m) => m.to)).toEqual(['hr@lap.test']);
    await post(`/actions/${aid}/completion-seen`, {});
  });

  it('email gagal: penyelesaian tetap tersimpan, hrNotified false', async () => {
    const aid = await approvedAction('Akses sistem tiket lambat');
    await post(`/actions/${aid}/owner-status`, { status: 'in_progress' }, 'spv');
    mailFails = true;
    try {
      const res = await post(`/actions/${aid}/owner-status`, DONE, 'spv');
      expect(res.status).toBe(200);
      expect(res.body.hrNotified).toBe(false);
      expect(res.body.data.status).toBe('done');
    } finally { mailFails = false; }
    expect(await completedForHr()).toBe(1);
  });

  it('daftar penerima gagal dibaca: penyelesaian tetap 200 dan teraudit, hrNotified false', async () => {
    const aid = await approvedAction('Shift malam kekurangan orang');
    await post(`/actions/${aid}/owner-status`, { status: 'in_progress' }, 'spv');
    const spy = jest.spyOn(stores.ina, 'hrRecipients').mockRejectedValueOnce(new Error('db putus'));
    const err = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const res = await post(`/actions/${aid}/owner-status`, DONE, 'spv');
      expect(res.status).toBe(200);
      expect(res.body.hrNotified).toBe(false);
    } finally { spy.mockRestore(); err.mockRestore(); }
    const audit = await sql(`SELECT meta FROM audit_logs WHERE tenant_id = :t AND meta->>'event' = 'owner_status' AND meta::text LIKE :aid ORDER BY id DESC LIMIT 1`, { t: A.id, aid: `%${aid}%` });
    expect(audit[0].meta).toMatchObject({ event: 'owner_status', hrNotified: false });
  });

  it('tindakan yang menyangkut individu tidak dihitung di pengingat laporan', async () => {
    const before = await completedForHr();
    const aid = await approvedAction('Konflik dua anggota tim');
    await post(`/actions/${aid}/owner-status`, { status: 'in_progress' }, 'spv');
    expect((await post(`/actions/${aid}/owner-status`, DONE, 'spv')).status).toBe(200);
    expect(await completedForHr()).toBe(before + 1);
    await db.query('UPDATE ina_actions SET involves_individual = true WHERE tenant_id = :t AND id = :aid', { replacements: { t: A.id, aid } });
    expect(await completedForHr()).toBe(before);
  });
});
