// RV-1.20 kode course dicek ke katalog. Spek: docs/designs/rv-1-20-kode-course.md.
// EliteMentor membuat program dari kode yang dibawa tombol belajar karyawan. Jadi "tidak ada program kosong" diperiksa
// dari sisi karyawan: kode yang ditolak tidak pernah menghasilkan tombol yang bisa dibuka.
const crypto = require('crypto');
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { memoryMailer } = require('../../src/integrations/mailer');
const { makeConfig, sessionSigner } = require('../helpers');

const run = process.env.DATABASE_URL ? describe : describe.skip;
const platformPem = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' });

run('RV-1.20 kode course dicek ke katalog (Postgres)', () => {
  let db; let app; let tenant; let other; const u = {}; const tok = {};
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });
  const q = (sql, replacements) => db.query(sql, { replacements });
  const course = (ref, { source = 'elitementor', title = `Course ${ref}`, active = true, t = tenant.id } = {}) => q(
    `INSERT INTO lna_catalog_items (tenant_id, source, external_ref, title, active) VALUES (:t, :source, :ref, :title, :active)`, { t, source, ref, title, active },
  );
  /** Rencana belajar Ani dengan kode course yang tersimpan apa adanya; `null` = rencana tanpa course. */
  const plan = async (ref, { status = 'new', source = 'elitementor', title = 'Judul rencana' } = {}) => {
    const [[row]] = await q(`INSERT INTO lna_training_plan_items (tenant_id, user_id, origin, status, catalog_source, catalog_item_ref, catalog_item_title)
      VALUES (:t, :u, 'hr', :status, :source, :ref, :title) RETURNING id`, { t: tenant.id, u: u.ani, status, source, ref, title });
    return row.id;
  };
  const assign = (id) => request(app).post(`/api/tna/plan-items/${id}/assign`).set(as('hr'));
  const hrPlan = async (id) => (await request(app).get('/api/tna/plan-items').set(as('hr'))).body.data.find((p) => p.id === id);
  /** Jejak audit satu rencana. Tidak ada endpoint untuk membacanya, jadi dibaca dari tabelnya seperti test lain. */
  const planAudits = async (id) => {
    const [rows] = await q(`SELECT meta FROM audit_logs WHERE tenant_id = :t AND resource = 'tna.plan_item' AND meta->'objectIds' @> to_jsonb(CAST(:id AS text)) ORDER BY id`, { t: tenant.id, id });
    return rows.map((r) => r.meta);
  };
  /** Tombol EliteMentor di rencana belajar Ani; null = tidak ada yang bisa dibuka, jadi tidak ada program yang terbuat. */
  const launchButton = async (id) => (await request(app).get('/api/my/learning-plan').set(as('ani'))).body.data.find((p) => p.id === id).lti;

  beforeAll(async () => {
    const config = makeConfig({ APP_BASE_URL: 'https://elgos.test', LTI_ISSUER: 'https://elgos-uji.local', ELGOS_LTI_PRIVATE_KEY: platformPem });
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    const stores = createStores(db);
    app = createApp({ config, stores, mailer: memoryMailer() });
    const tokens = sessionSigner(config, stores.authSessions);
    const stamp = Date.now();
    [[tenant]] = await q(`INSERT INTO tenants (slug, name) VALUES (:slug, 'RV-1.20 uji') RETURNING id`, { slug: `rv120-${stamp}` });
    [[other]] = await q(`INSERT INTO tenants (slug, name) VALUES (:slug, 'RV-1.20 lain') RETURNING id`, { slug: `rv120x-${stamp}` });
    for (const [key, role] of [['hr', 'hr_admin'], ['ani', 'learner']]) {
      const email = `${key}-${stamp}@rv120.test`;
      const [[row]] = await q(`INSERT INTO users (tenant_id, email, name, role, status) VALUES (:t, :email, :key, :role, 'active') RETURNING id`, { t: tenant.id, email, key, role });
      u[key] = row.id;
      tok[key] = await tokens.sign({ id: row.id, tenantId: tenant.id, role, email });
    }
    await q(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')`, { t: tenant.id });
    for (const key of ['module.tna', 'module.ld', 'learner.home', 'em.lti', 'em.webhook_sync', 'tna.review_workspace']) {
      await q(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, :key, true)`, { t: tenant.id, key });
    }
    await q(`INSERT INTO lti_tools (tenant_id, name, client_id, deployment_id, login_url, launch_url, redirect_uris, jwks_url)
      VALUES (:t, 'EliteMentor (simulasi)', :cid, 'dep-1', '/em-sim/lti/login', '/em-sim/lti/launch', ARRAY['/em-sim/lti/launch'], 'http://em-sim.internal/lti/keys')`, { t: tenant.id, cid: `em-rv120-${stamp}` });
    await course('SD-BASIC', { title: 'Service Delivery - Basic' });
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id IN (:ids)', { replacements: { ids: [tenant.id, other.id] }, transaction });
    });
    await db.close();
  });

  describe('Tugaskan di EliteMentor', () => {
    it('kode yang tidak ada di katalog ditolak dengan pesan, dan karyawan tidak mendapat tombol yang membuat program kosong', async () => {
      const id = await plan('SD-BASlC');
      const res = await assign(id);
      expect(res.status).toBe(409);
      expect(res.body.error).toMatchObject({ code: 'COURSE_NOT_IN_CATALOG', message: expect.stringContaining('"SD-BASlC"') });
      expect(await hrPlan(id)).toMatchObject({ assignmentStatus: null, assignedAt: null });
      expect(await launchButton(id)).toBeNull();
    });

    it('kode yang ada di katalog tetap bisa ditugaskan', async () => {
      const id = await plan('SD-BASIC');
      const res = await assign(id);
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ assignmentStatus: 'sent' });
      expect(await launchButton(id)).toMatchObject({ label: 'Belajar dengan EliteMentor' });
    });

    it.each([
      ['sudah dinonaktifkan', 'SD-NONAKTIF', { active: false }],
      ['hanya beda huruf besar/kecil', 'sd-basic', null],
      ['hanya ada di katalog Moodle', 'SD-MOODLE', { source: 'moodle' }],
      ['hanya ada di katalog organisasi lain', 'SD-LAIN', { t: 'other' }],
    ])('kode yang %s ditolak', async (_, ref, row) => {
      if (row) await course(ref, { ...row, t: row.t ? other.id : tenant.id });
      const id = await plan(ref);
      const res = await assign(id);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('COURSE_NOT_IN_CATALOG');
      expect(await launchButton(id)).toBeNull();
    });
  });

  describe('Memasang course ke rencana', () => {
    const patch = (id, body) => request(app).patch(`/api/tna/plan-items/${id}`).set(as('hr')).send(body);

    it('kode yang tidak ada di katalog ditolak dan rencana tidak berubah', async () => {
      const id = await plan(null, { source: null, title: null });
      const res = await patch(id, { catalogSource: 'elitementor', catalogItemRef: 'SD-BASlC', catalogItemTitle: 'Service Delivery - Basic' });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatchObject({ code: 'COURSE_NOT_FOUND', message: expect.stringContaining('"SD-BASlC"') });
      expect(await hrPlan(id)).toMatchObject({ needsModule: true, catalogSource: null, catalogItemRef: null, catalogItemTitle: null });
    });

    it('kode yang dikenal tersimpan dan diaudit dengan judul dari katalog, bukan judul dari klien', async () => {
      const id = await plan(null, { source: null, title: null });
      const res = await patch(id, { catalogSource: 'elitementor', catalogItemRef: ' SD-BASIC ', catalogItemTitle: 'Judul karangan' });
      expect(res.status).toBe(200);
      const saved = { catalogSource: 'elitementor', catalogItemRef: 'SD-BASIC', catalogItemTitle: 'Service Delivery - Basic' };
      expect(await hrPlan(id)).toMatchObject({ needsModule: false, ...saved });
      expect((await planAudits(id)).at(-1).changed).toEqual(saved);
    });

    it('hanya kode yang dikirim: sumbernya memakai sumber course di rencana', async () => {
      await course('SD-LANJUT');
      const id = await plan('SD-BASIC');
      expect((await patch(id, { catalogItemRef: 'SD-LANJUT' })).status).toBe(200);
      expect(await hrPlan(id)).toMatchObject({ catalogSource: 'elitementor', catalogItemRef: 'SD-LANJUT', catalogItemTitle: 'Course SD-LANJUT' });
    });

    it.each([
      ['tanpa sumber', { catalogItemRef: 'SD-BASIC' }],
      ['tanpa kode', { catalogSource: 'elitementor', catalogItemTitle: 'Service Delivery - Basic' }],
      ['kode kosong', { catalogSource: 'elitementor', catalogItemRef: '  ' }],
    ])('rencana tanpa course, isian %s: 400', async (_, body) => {
      const id = await plan(null, { source: null, title: null });
      const res = await patch(id, body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('BAD_REQUEST');
      expect(await hrPlan(id)).toMatchObject({ needsModule: true, catalogSource: null, catalogItemTitle: null });
    });

    it('rencana dengan kode salah tetap bisa diubah statusnya, dan setelah terkirim jawabannya "sudah ditugaskan"', async () => {
      const id = await plan('SD-BASlC');
      expect((await patch(id, { status: 'in_progress' })).status).toBe(200);
      expect(await hrPlan(id)).toMatchObject({ status: 'in_progress', catalogItemRef: 'SD-BASlC' });
      await q(`UPDATE lna_training_plan_items SET assignment_status = 'sent' WHERE id = :id`, { id });
      const res = await patch(id, { catalogItemRef: 'JUGA-SALAH' });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('ALREADY_ASSIGNED');
    });
  });

  describe('Asesmen pelatihan offline', () => {
    const ld = (method, path) => request(app)[method](`/api/ld${path}`).set(as('hr'));
    const setAssessment = (id, assessmentRef) => ld('put', `/trainings/${id}/assessment`).send({ mode: 'elitementor', assessmentRef });

    it('kode yang tidak ada di katalog ditolak dan pilihan lama tetap; kode yang dikenal tersimpan', async () => {
      const { id } = (await ld('post', '/trainings').send({ title: 'Workshop SLA', startsOn: '2030-01-15' })).body.data;
      expect((await setAssessment(id, 'SD-BASIC')).body.data).toMatchObject({ assessmentMode: 'elitementor', assessmentRef: 'SD-BASIC' });
      const res = await setAssessment(id, 'SD-BASlC');
      expect(res.status).toBe(400);
      expect(res.body.error).toMatchObject({ code: 'COURSE_NOT_FOUND', message: expect.stringContaining('"SD-BASlC"') });
      expect((await ld('get', `/trainings/${id}`)).body.data).toMatchObject({ assessmentMode: 'elitementor', assessmentRef: 'SD-BASIC' });
    });

    it('pilihan di layar hanya course EliteMentor yang aktif di organisasi ini, urut judul', async () => {
      await course('PIL-B', { title: 'Zona pilihan' });
      await course('PIL-A', { title: 'Awal pilihan' });
      await course('PIL-MATI', { active: false });
      await course('PIL-MOODLE', { source: 'moodle' });
      await course('PIL-LAIN', { t: other.id });
      const { emCourses } = (await ld('get', '/options')).body.data;
      expect(emCourses.filter((c) => c.ref.startsWith('PIL-'))).toEqual([{ ref: 'PIL-A', title: 'Awal pilihan' }, { ref: 'PIL-B', title: 'Zona pilihan' }]);
    });
  });
});
