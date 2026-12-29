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
  let db; let app; let stores; let tenant; let other; let projectId; const u = {}; const tok = {};
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });
  const q = (sql, replacements) => db.query(sql, { replacements });
  const course = (ref, { source = 'elitementor', title = `Course ${ref}`, active = true, t = tenant.id } = {}) => q(
    `INSERT INTO lna_catalog_items (tenant_id, source, external_ref, title, active) VALUES (:t, :source, :ref, :title, :active)`, { t, source, ref, title, active },
  );
  /** Rencana belajar Ani dengan kode course yang tersimpan apa adanya; `null` = rencana tanpa course. */
  const plan = async (ref, { status = 'new', source = 'elitementor', title = 'Judul rencana', assignment = null, findingId = null, t = tenant.id, userId = u.ani } = {}) => {
    const [[row]] = await q(`INSERT INTO lna_training_plan_items (tenant_id, user_id, finding_id, origin, status, catalog_source, catalog_item_ref, catalog_item_title, assignment_status)
      VALUES (:t, :userId, :findingId, 'hr', :status, :source, :ref, :title, :assignment) RETURNING id`, { t, userId, findingId, status, source, ref, title, assignment });
    return row.id;
  };
  const assign = (id) => request(app).post(`/api/tna/plan-items/${id}/assign`).set(as('hr'));
  const hrPlan = async (id, who = 'hr') => (await request(app).get('/api/tna/plan-items').set(as(who))).body.data.find((p) => p.id === id);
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
    stores = createStores(db);
    app = createApp({ config, stores, mailer: memoryMailer() });
    const tokens = sessionSigner(config, stores.authSessions);
    const stamp = Date.now();
    [[tenant]] = await q(`INSERT INTO tenants (slug, name) VALUES (:slug, 'RV-1.20 uji') RETURNING id`, { slug: `rv120-${stamp}` });
    [[other]] = await q(`INSERT INTO tenants (slug, name) VALUES (:slug, 'RV-1.20 lain') RETURNING id`, { slug: `rv120x-${stamp}` });
    for (const [key, role, t] of [['hr', 'hr_admin', tenant.id], ['ani', 'learner', tenant.id], ['hrLain', 'hr_admin', other.id], ['cici', 'learner', other.id]]) {
      const email = `${key.toLowerCase()}-${stamp}@rv120.test`;
      const [[row]] = await q(`INSERT INTO users (tenant_id, email, name, role, status) VALUES (:t, :email, :key, :role, 'active') RETURNING id`, { t, email, key, role });
      u[key] = row.id;
      tok[key] = await tokens.sign({ id: row.id, tenantId: t, role, email });
    }
    for (const t of [tenant.id, other.id]) {
      await q(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')`, { t });
      // RV-1.14 bagian 14: rencana ikut module.li
      for (const key of ['module.tna', 'module.li', 'module.ld', 'learner.home', 'em.lti', 'em.webhook_sync', 'tna.review_workspace']) {
        await q(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, :key, true)`, { t, key });
      }
    }
    await q(`INSERT INTO lti_tools (tenant_id, name, client_id, deployment_id, login_url, launch_url, redirect_uris, jwks_url)
      VALUES (:t, 'EliteMentor (simulasi)', :cid, 'dep-1', '/em-sim/lti/login', '/em-sim/lti/launch', ARRAY['/em-sim/lti/launch'], 'http://em-sim.internal/lti/keys')`, { t: tenant.id, cid: `em-rv120-${stamp}` });
    await course('SD-BASIC', { title: 'Service Delivery - Basic' });
    [[{ id: projectId }]] = await q(`INSERT INTO lna_projects (tenant_id, name) VALUES (:t, 'RV-1.20') RETURNING id`, { t: tenant.id });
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
      ['hanya ada di katalog tenant lain', 'SD-LAIN', { t: 'other' }],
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

    it('pilihan di layar hanya course EliteMentor yang aktif di tenant ini, urut judul', async () => {
      await course('PIL-B', { title: 'Zona pilihan' });
      await course('PIL-A', { title: 'Awal pilihan' });
      await course('PIL-MATI', { active: false });
      await course('PIL-MOODLE', { source: 'moodle' });
      await course('PIL-LAIN', { t: other.id });
      const { emCourses } = (await ld('get', '/options')).body.data;
      expect(emCourses.filter((c) => c.ref.startsWith('PIL-'))).toEqual([{ ref: 'PIL-A', title: 'Awal pilihan' }, { ref: 'PIL-B', title: 'Zona pilihan' }]);
    });
  });

  describe('Impor Katalog course', () => {
    const batches = '/api/tna/imports/batches';
    /** Baris: kode, judul, kompetensi, LMS, status. */
    const upload = async (rows) => {
      const res = await request(app).post('/api/tna/imports/catalog_courses?filename=katalog.csv').set(as('hr')).set('Content-Type', 'application/octet-stream')
        .send(Buffer.from(['Kode Course,Judul Course,Kompetensi,LMS,Status', ...rows].join('\n')));
      expect(res.status).toBe(201);
      return res.body.data.id;
    };
    const preview = async (...rows) => (await request(app).post(`${batches}/${await upload(rows)}/preview`).set(as('hr')).send({})).body.data;
    const commit = (batchId) => request(app).post(`${batches}/${batchId}/commit`).set(as('hr')).send({});
    const importCourses = async (...rows) => {
      const batchId = await upload(rows);
      const res = await commit(batchId);
      expect(res.status).toBe(200);
      return { ...res.body.data.result, batchId };
    };

    it.each(['aktif', 'nonaktif'])('baris %s yang kodenya hanya beda huruf besar/kecil dari course aktif ditolak dengan menyebut kode yang ada', async (status) => {
      const { valid, rejected } = await preview(`sd-basic,Service Delivery,,elitementor,${status}`);
      expect({ valid, rows: rejected.map((r) => r.row) }).toEqual({ valid: 0, rows: [2] });
      expect(rejected[0].reason).toContain('"sd-basic" sudah ada di katalog sebagai "SD-BASIC"');
    });

    it('kode yang sama persis memperbarui course, juga bila dua tulisan sudah terlanjur aktif; LMS lain tidak ikut dibandingkan', async () => {
      await course('KEMBAR');
      await course('kembar');
      const result = await importCourses('KEMBAR,Judul baru,,elitementor,aktif', 'sd-basic,Course Moodle,,moodle,aktif');
      expect(result).toMatchObject({ rejectedCount: 0, updated: 1, created: 1 });
    });

    it('setelah kode yang salah dinonaktifkan, tulisan yang benar diterima', async () => {
      await course('Rca-01');
      expect((await preview('RCA-01,Root Cause Analysis,,elitementor,aktif')).valid).toBe(0);
      expect(await importCourses('Rca-01,Root Cause Analysis,,elitementor,nonaktif')).toMatchObject({ updated: 1 });
      expect(await importCourses('RCA-01,Root Cause Analysis,,elitementor,aktif')).toMatchObject({ created: 1, rejectedCount: 0 });
    });

    it('kode salah yang dinonaktifkan dilepas dari rencana dan tidak diganti course lain; kode yang benar lalu mengisinya dan bisa ditugaskan', async () => {
      const [[{ id: competencyId }]] = await q(`INSERT INTO lna_competencies (tenant_id, kind, name) VALUES (:t, 'job', 'Kontrak layanan') RETURNING id`, { t: tenant.id });
      await importCourses('SLA-O1,Kontrak layanan,Kontrak layanan,elitementor,aktif');
      const f = await stores.tna.insertFinding(tenant.id, { projectId, userId: u.ani, competencyId, category: 'training', title: 'Belum paham SLA', reviewStatus: 'approved' });
      const { id, catalogItemRef } = (await request(app).post(`/api/tna/findings/${f.id}/plan`).set(as('hr')).send({})).body.data;
      expect(catalogItemRef).toBe('SLA-O1');

      const off = await importCourses('SLA-O1,Kontrak layanan,Kontrak layanan,elitementor,nonaktif', 'SLA-LAIN,Zona layanan,Kontrak layanan,elitementor,aktif');
      expect(off).toMatchObject({ plansReleased: 1, plansMatched: 0 });
      expect(await hrPlan(id)).toMatchObject({ needsModule: true, catalogSource: null, catalogItemRef: null, catalogItemTitle: null });
      expect((await planAudits(id)).at(-1)).toMatchObject({
        employeeIds: [u.ani], from: { catalogSource: 'elitementor', catalogItemRef: 'SLA-O1' }, changed: { catalogItemRef: null }, via: 'import', batchId: off.batchId,
      });

      expect(await importCourses('SLA-01,Kontrak layanan,Kontrak layanan,elitementor,aktif')).toMatchObject({ plansReleased: 0, plansMatched: 1 });
      expect(await hrPlan(id)).toMatchObject({ needsModule: false, catalogItemRef: 'SLA-01', catalogItemTitle: 'Kontrak layanan' });
      expect((await assign(id)).body.data).toMatchObject({ assignmentStatus: 'sent' });
    });

    it('kode salah yang sudah nonaktif tetap bisa dilepas dari rencana walau tulisan yang benar sudah aktif', async () => {
      await course('Tkt-07', { active: false });
      await course('TKT-07');
      const id = await plan('Tkt-07');
      expect((await preview('Tkt-07,Siklus tiket,,elitementor,aktif')).valid).toBe(0);
      expect(await importCourses('Tkt-07,Siklus tiket,,elitementor,nonaktif')).toMatchObject({ rejectedCount: 0, plansReleased: 1 });
      expect((await hrPlan(id)).needsModule).toBe(true);
    });

    it('course yang kompetensinya sudah pensiun tetap bisa dinonaktifkan, dan rencananya dilepas (RV-3.17)', async () => {
      const [[{ id: competencyId }]] = await q(`INSERT INTO lna_competencies (tenant_id, kind, name) VALUES (:t, 'job', 'Topik usang') RETURNING id`, { t: tenant.id });
      await importCourses('USANG-1,Topik usang,Topik usang,elitementor,aktif');
      const id = await plan('USANG-1');
      await q('UPDATE lna_competencies SET retired_at = now() WHERE id = :competencyId', { competencyId });
      expect(await importCourses('USANG-1,Topik usang,Topik usang,elitementor,nonaktif', 'SD-BASIC,Service Delivery - Basic,,elitementor,aktif')).toMatchObject({ rejectedCount: 0, plansReleased: 1 });
      expect((await hrPlan(id)).needsModule).toBe(true);
    });

    it('audit gagal: rencana tidak jadi dilepas, dan impor yang diulang melepasnya dengan jejak audit', async () => {
      await course('GAGAL-1');
      const id = await plan('GAGAL-1');
      const batchId = await upload(['GAGAL-1,Kode salah,,elitementor,nonaktif']);
      const insert = stores.audit.insert.bind(stores.audit);
      const down = jest.spyOn(stores.audit, 'insert').mockImplementation(async (row, opts) => {
        if (row.resource === 'tna.plan_item') throw new Error('audit tidak bisa ditulis');
        return insert(row, opts);
      });
      try { expect((await commit(batchId)).status).toBe(500); } finally { down.mockRestore(); }
      expect((await hrPlan(id)).catalogItemRef).toBe('GAGAL-1');
      expect((await commit(batchId)).body.data.result).toMatchObject({ plansReleased: 1 });
      expect((await planAudits(id)).map((m) => m.batchId)).toEqual([batchId]);
    });

    it('hanya rencana EliteMentor yang belum terkirim yang dilepas; yang lain tidak berubah', async () => {
      for (const over of [{}, { source: 'moodle' }, { t: other.id, active: false }]) await course('LEPAS-1', over);
      const session = await stores.interviews.create(tenant.id, { projectId, submodule: 'tna', intervieweeId: u.ani });
      await q(`UPDATE lna_interview_sessions SET status = 'completed', consent_withdrawn_at = now() WHERE id = :id`, { id: session.id });
      const frozen = await stores.tna.insertFinding(tenant.id, { projectId, userId: u.ani, sessionId: session.id, category: 'training', title: 'Temuan beku', reviewStatus: 'approved' });
      const released = [await plan('LEPAS-1'), await plan('LEPAS-1', { status: 'in_progress' }), await plan('LEPAS-1', { assignment: 'failed' })];
      const kept = {
        terkirim: await plan('LEPAS-1', { status: 'in_progress', assignment: 'sent' }),
        'sedang dikirim': await plan('LEPAS-1', { assignment: 'sending' }),
        selesai: await plan('LEPAS-1', { status: 'completed' }),
        ditolak: await plan('LEPAS-1', { status: 'rejected' }),
        dibekukan: await plan('LEPAS-1', { findingId: frozen.id }),
        Moodle: await plan('LEPAS-1', { source: 'moodle' }),
        'kode lain': await plan('SD-BASIC'),
      };
      const elsewhere = await plan('LEPAS-1', { t: other.id, userId: u.cici });

      // course Moodle yang dinonaktifkan tidak melepas rencana: bisa sudah berjalan di luar ELGOS lewat ekspor
      expect((await importCourses('LEPAS-1,Kode salah,,moodle,nonaktif')).plansReleased).toBe(0);
      expect((await importCourses('LEPAS-1,Kode salah,,elitementor,nonaktif')).plansReleased).toBe(3);
      for (const id of released) expect((await hrPlan(id)).needsModule).toBe(true);
      for (const [name, id] of Object.entries(kept)) expect([name, (await hrPlan(id)).needsModule]).toEqual([name, false]);
      expect((await hrPlan(elsewhere, 'hrLain')).catalogItemRef).toBe('LEPAS-1');
    });
  });

  it('layar Tinjauan HR diberi tahu course rencana mana yang ada di katalog', async () => {
    const planned = async (ref) => {
      const f = await stores.tna.insertFinding(tenant.id, { projectId, userId: u.ani, category: 'training', title: `Temuan ${ref}`, reviewStatus: 'approved' });
      await plan(ref, { findingId: f.id });
      return f.id;
    };
    const known = await planned('SD-BASIC');
    const unknown = await planned('SD-BASlC');
    await course('MATI-1', { active: false });
    const inactive = await planned('MATI-1');
    const { training } = (await request(app).get('/api/tna/review/solutions').set(as('hr'))).body.data;
    const courseInCatalog = (findingId) => training.find((x) => x.findingId === findingId).planItem.courseInCatalog;
    expect([courseInCatalog(known), courseInCatalog(unknown), courseInCatalog(inactive)]).toEqual([true, false, false]);
  });
});
