// PK-23: aturan bisnis wajib saat live, diuji di Postgres (PM-8 ★ B+C+D+E, PM-6 ★ B, PD-15 ★ A).
// Jalan hanya bila DATABASE_URL di-set dan migrasi sudah dijalankan (CI menyiapkannya).
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { createCatalogService, memoryAdapter } = require('../../src/integrations/catalog');
const { memoryMailer } = require('../../src/integrations/mailer');
const { runInterviewReminders } = require('../../src/jobs/interview-reminders');
const { main: runJob } = require('../../scripts/run-job');
const { makeConfig, sessionSigner } = require('../helpers');

const run = process.env.DATABASE_URL ? describe : describe.skip;
const DAY = 24 * 60 * 60 * 1000;

run('Aturan bisnis wajib live (Postgres)', () => {
  let db; let app; let stores; let tokens; let tenant; let projectId; let sessionId; let findingId;
  const u = {}; const tok = {};
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });
  const flag = (key, enabled) => db.query(
    `INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, :key, :enabled)
     ON CONFLICT (tenant_id, key) DO UPDATE SET enabled = EXCLUDED.enabled`, { replacements: { t: tenant.id, key, enabled } },
  );
  const session = async () => (await db.query(
    `SELECT invite_expires_at AS "inviteExpiresAt", invite_extended_count AS n, reminder_h3_at AS h3, reminder_h1_at AS h1
       FROM lna_interview_sessions WHERE id = :id`, { replacements: { id: sessionId }, type: 'SELECT' }))[0];

  beforeAll(async () => {
    const config = makeConfig();
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    stores = createStores(db);
    const catalog = createCatalogService({ elitementor: memoryAdapter('elitementor', []) });
    app = createApp({ config, stores, catalog });
    tokens = sessionSigner(config, stores.authSessions);
    [[tenant]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'ELGOS aturan') RETURNING id`, { replacements: { slug: `rules-${Date.now()}` } });
    const add = async (key, role, sup = null) => {
      const [[row]] = await db.query(
        `INSERT INTO users (tenant_id, email, name, employee_id, role, status, supervisor_id)
         VALUES (:t, :email, :name, :emp, :role, 'active', :sup) RETURNING id`,
        { replacements: { t: tenant.id, email: `${key}@rules.test`, name: key, emp: `R-${key}`, role, sup } },
      );
      u[key] = row.id;
      tok[key] = await tokens.sign({ id: row.id, tenantId: tenant.id, role, email: `${key}@rules.test` });
    };
    await add('hr', 'hr_admin');
    await add('spv', 'supervisor');
    await add('dimas', 'learner', u.spv);
    await add('eta', 'eta_admin');
    await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')`, { replacements: { t: tenant.id } });
    await flag('module.tna', true);
    await flag('module.li', true); // RV-1.14 bagian 14
    [[{ id: projectId }]] = await db.query(`INSERT INTO lna_projects (tenant_id, name) VALUES (:t, 'L1') RETURNING id`, { replacements: { t: tenant.id } });
    await request(app).post('/api/tna/performance/import').set(as('hr')).send({
      period: '2026-11', projectId, rows: [{ employeeId: 'R-dimas', metricType: 'sla', name: 'Waktu respons', target: 15, actual: 30, direction: 'lower' }],
    }).expect(201);
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id = :id', { replacements: { id: tenant.id }, transaction });
    });
    await db.close();
  });

  it('Q38: undangan wawancara berlaku 7 hari sejak dijadwalkan', async () => {
    const before = Date.now();
    const res = await request(app).post(`/api/tna/projects/${projectId}/interviews`).set(as('hr')).send({ period: '2026-11' });
    expect(res.status).toBe(201);
    const s = res.body.data.sessions[0];
    sessionId = s.id;
    const ms = new Date(s.inviteExpiresAt).getTime() - before;
    expect(ms).toBeGreaterThan(7 * DAY - 60000);
    expect(ms).toBeLessThan(7 * DAY + 60000);
    const listed = (await request(app).get('/api/tna/sessions').set(as('dimas'))).body.data[0];
    expect(listed).toMatchObject({ id: sessionId, inviteExtendedCount: 0 });
  });

  it('Q38: undangan lewat tidak bisa dimulai; HR (bukan atasan/karyawan) memperpanjang', async () => {
    await db.query(`UPDATE lna_interview_sessions SET invite_expires_at = now() - interval '1 hour', reminder_h1_at = now() WHERE id = :id`, { replacements: { id: sessionId } });
    const blocked = await request(app).post(`/api/tna/sessions/${sessionId}/consent`).set(as('dimas'));
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('INVITATION_EXPIRED');

    expect((await request(app).post(`/api/tna/sessions/${sessionId}/extend`).set(as('spv')).send({})).status).toBe(403);
    expect((await request(app).post(`/api/tna/sessions/${sessionId}/extend`).set(as('dimas')).send({})).status).toBe(403);
    expect((await request(app).post(`/api/tna/sessions/${sessionId}/extend`).set(as('hr')).send({ days: 45 })).status).toBe(400);

    const ext = await request(app).post(`/api/tna/sessions/${sessionId}/extend`).set(as('hr')).send({ days: 3 });
    expect(ext.status).toBe(200);
    const s = await session();
    expect(Number(s.n)).toBe(1);
    expect(s.h1).toBeNull(); // pengingat dikirim lagi untuk batas baru
    expect(new Date(s.inviteExpiresAt).getTime() - Date.now()).toBeGreaterThan(3 * DAY - 60000);
    const [[audit]] = await db.query(`SELECT meta FROM audit_logs WHERE tenant_id = :t AND resource = 'tna.interview_invitation'`, { replacements: { t: tenant.id } });
    expect(audit.meta).toMatchObject({ days: 3, employeeIds: [u.dimas] });
  });

  it('PRJ-6 + PD-15: job mengirim pengingat H-3 sekali saja, lewat scripts/run-job.js', async () => {
    // Batas = tiga tanggal WIB dari "sekarang" job
    const now = new Date();
    await db.query(`UPDATE lna_interview_sessions SET invite_expires_at = :at, reminder_h3_at = NULL, reminder_h1_at = NULL WHERE id = :id`,
      { replacements: { id: sessionId, at: new Date(now.getTime() + 3 * DAY) } });
    const mailer = memoryMailer();
    const first = await runInterviewReminders({ stores, mailer, appBaseUrl: 'https://app.test', now });
    const mine = mailer.sent.filter((m) => m.to === 'dimas@rules.test');
    expect(mine).toHaveLength(1);
    expect(mine[0].subject).toMatch(/3 hari/);
    expect(first.failed).toBe(0);
    expect((await session()).h3).not.toBeNull();
    await runInterviewReminders({ stores, mailer, appBaseUrl: 'https://app.test', now });
    expect(mailer.sent.filter((m) => m.to === 'dimas@rules.test')).toHaveLength(1);
    // perintah sekali jalan untuk timer systemd: nama tak dikenal = kode keluar 2
    const err = jest.spyOn(console, 'error').mockImplementation(() => {});
    expect(await runJob(['tidak-ada'])).toBe(2);
    err.mockRestore();
  });

  it('PM-6: temuan non-training untuk HR; atasan hanya dengan akses dari HR (bisa dicabut, diaudit)', async () => {
    await request(app).post(`/api/tna/sessions/${sessionId}/consent`).set(as('dimas')).send({ consentVersion: 'tna-v1.1' }).expect(200);
    await request(app).post(`/api/tna/sessions/${sessionId}/turns`).set(as('dimas')).send({ text: 'Saya belum paham kontrak; SOP juga belum diperbarui dan tools lambat.' }).expect(200);
    await request(app).post(`/api/tna/sessions/${sessionId}/complete`).set(as('dimas')).expect(202);
    await app.locals.analysis.drain();
    const queue = await request(app).get('/api/tna/review').set(as('hr'));
    for (const f of queue.body.data) await request(app).post(`/api/tna/findings/${f.id}/review`).set(as('hr')).send({ decision: 'approve' }).expect(200);
    const nt = (who) => request(app).get('/api/tna/findings/non-training').set(as(who));

    expect((await nt('hr')).status).toBe(403); // flag mati = disembunyikan
    await flag('tna.non_training_hr', true);
    const hr = await nt('hr');
    expect(hr.status).toBe(200);
    expect(hr.body.data.length).toBeGreaterThan(0);
    expect(hr.body.data[0]).toMatchObject({ userName: 'dimas' });
    expect(hr.body.data[0]).not.toHaveProperty('detail');
    expect((await nt('dimas')).status).toBe(403);

    // Atasan tanpa akses: ditolak
    const denied = await nt('spv');
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('NO_NON_TRAINING_ACCESS');
    expect((await request(app).get('/api/tna/non-training-access/me').set(as('spv'))).body.data.granted).toBe(false);

    // Hanya HR yang memberi akses; target harus atasan
    expect((await request(app).put(`/api/tna/non-training-access/${u.spv}`).set(as('spv'))).status).toBe(403);
    // Keputusan user 23 Nov (spek B9 §15): Admin ETA tidak mengelola akses atasan
    expect((await request(app).put(`/api/tna/non-training-access/${u.spv}`).set(as('eta'))).status).toBe(403);
    expect((await request(app).delete(`/api/tna/non-training-access/${u.spv}`).set(as('eta'))).status).toBe(403);
    expect((await request(app).put(`/api/tna/non-training-access/${u.dimas}`).set(as('hr'))).status).toBe(404);
    const grant = await request(app).put(`/api/tna/non-training-access/${u.spv}`).set(as('hr'));
    expect(grant.body.data).toMatchObject({ granted: true, changed: true });
    expect((await request(app).put(`/api/tna/non-training-access/${u.spv}`).set(as('hr'))).body.data.changed).toBe(false);
    const list = await request(app).get('/api/tna/non-training-access').set(as('hr'));
    expect(list.body.data.map((g) => g.supervisorId)).toEqual([u.spv]);
    expect(list.body.supervisors.map((x) => x.id)).toContain(u.spv);

    const spv = await nt('spv');
    expect(spv.status).toBe(200);
    expect(spv.body.data.every((f) => f.userId === u.dimas)).toBe(true); // hanya timnya
    expect(spv.body.data.length).toBe(hr.body.data.length);
    expect((await request(app).get('/api/tna/non-training-access/me').set(as('spv'))).body.data.granted).toBe(true);

    // Dicabut: atasan ditolak lagi
    expect((await request(app).delete(`/api/tna/non-training-access/${u.spv}`).set(as('hr'))).body.data).toMatchObject({ granted: false, changed: true });
    expect((await nt('spv')).status).toBe(403);
    const audits = await db.query(`SELECT action FROM audit_logs WHERE tenant_id = :t AND resource = 'tna.non_training_access' ORDER BY at, id`, { replacements: { t: tenant.id }, type: 'SELECT' });
    expect(audits.map((a) => a.action)).toEqual(['create', 'delete']);

    // tanpa rencana aksi: temuan non-training tidak bisa dibuatkan rencana
    expect((await request(app).post(`/api/tna/findings/${hr.body.data[0].id}/plan`).set(as('hr')).send({})).status).toBe(404);
    const spvFindings = (await request(app).get('/api/tna/findings').set(as('spv'))).body.data;
    expect(spvFindings.every((f) => f.category === 'training')).toBe(true);

    // Audit 23 Nov (P1): saat Improvement Needs menyala, GET /findings tidak boleh membocorkan temuan non-training
    // ke atasan (tanpa izin HR) atau ke karyawan; kategori itu hanya untuk HR/Super Admin dan lewat /findings/non-training.
    await flag('module.ina', true);
    await flag('ina.dashboard', true);
    try {
      for (const who of ['spv', 'dimas']) {
        const rows = (await request(app).get('/api/tna/findings').set(as(who))).body.data;
        expect(rows.length).toBeGreaterThan(0);
        expect(rows.every((f) => f.category === 'training')).toBe(true);
      }
      const hrAll = (await request(app).get('/api/tna/findings').set(as('hr'))).body.data;
      expect(hrAll.some((f) => f.category === 'non_training')).toBe(true);
    } finally {
      await flag('module.ina', false);
      await flag('ina.dashboard', false);
    }
    findingId = spvFindings[0].id;
  });

  // RV-1.4: teks persetujuan menulis bahwa atasan melihat temuan yang sudah ditinjau HR
  it('PM-5 dan PM-6: judul temuan pelatihan yang terkait ikut tampil hanya bila HR sudah meninjaunya', async () => {
    const add = (f) => stores.tna.insertFinding(tenant.id, { projectId, userId: u.dimas, ...f });
    for (const reviewStatus of ['draft', 'rejected', 'approved', 'edited']) {
      const training = await add({ category: 'training', title: `Pelatihan ${reviewStatus}`, reviewStatus });
      await add({ category: 'non_training', title: `Terkait ${reviewStatus}`, reviewStatus: 'approved', linkedFindingId: training.id });
    }
    await flag('tna.non_training_hr', true);
    await request(app).put(`/api/tna/non-training-access/${u.spv}`).set(as('hr')).expect(200);
    for (const who of ['spv', 'hr']) {
      const rows = (await request(app).get('/api/tna/findings/non-training').set(as(who)).expect(200)).body.data;
      const linked = rows.filter((f) => f.title.startsWith('Terkait ')).map((f) => [f.title, f.linkedTrainingTitle]);
      expect(Object.fromEntries(linked)).toEqual({
        'Terkait draft': null, 'Terkait rejected': null, 'Terkait approved': 'Pelatihan approved', 'Terkait edited': 'Pelatihan edited',
      });
    }
  });

  it('PM-8 B: permintaan training dari karyawan ditolak selama BT-31 ditunda', async () => {
    const res = await request(app).post('/api/tna/training-requests').set(as('dimas')).send({ findingId });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FEATURE_DISABLED');
  });

  it('K-3: rencana mulai Baru dan hanya berpindah status yang sah', async () => {
    const plan = await request(app).post(`/api/tna/findings/${findingId}/plan`).set(as('hr')).send({});
    expect(plan.body.data).toMatchObject({ status: 'new', needsModule: true });
    const id = plan.body.data.id;
    const patch = (status, who = 'hr') => request(app).patch(`/api/tna/plan-items/${id}`).set(as(who)).send({ status });
    const skip = await patch('completed');
    expect(skip.status).toBe(409);
    expect(skip.body.error.code).toBe('INVALID_TRANSITION');
    expect((await patch('proposed')).status).toBe(400); // status lama tidak berlaku lagi
    expect((await patch('in_progress', 'spv')).status).toBe(200);
    expect((await patch('completed')).status).toBe(200);
    expect((await patch('rejected')).status).toBe(409);
    const list = await request(app).get('/api/tna/plan-items').set(as('hr'));
    expect(list.body.statusLabels).toMatchObject({ requested: 'Diminta', new: 'Baru', in_progress: 'Berjalan', completed: 'Selesai', rejected: 'Ditolak' });
    expect(list.body.data.find((p) => p.id === id).status).toBe('completed');
  });
});
