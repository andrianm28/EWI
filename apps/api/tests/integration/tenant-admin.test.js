// B11: Admin Tenant (pengguna & peran, jabatan & kamus, impor & integrasi) di Postgres.
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { memoryMailer } = require('../../src/integrations/mailer');
const { makeConfig, sessionSigner } = require('../helpers');

const run = process.env.DATABASE_URL ? describe : describe.skip;
const BASE = '/api/tenant-admin';

run('Admin Tenant B11 (Postgres)', () => {
  let db; let app; let tokens; let mailer; let stores; let A; let B; let slugA;
  const tok = {}; const id = {}; const extraTenants = [];
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });
  const get = (path, who = 'admin') => request(app).get(`${BASE}${path}`).set(as(who));
  const post = (path, body, who = 'admin') => request(app).post(`${BASE}${path}`).set(as(who)).send(body);
  const patch = (path, body, who = 'admin') => request(app).patch(`${BASE}${path}`).set(as(who)).send(body);
  const upload = (sm, kind, filename, lines, who = 'admin') => request(app)
    .post(`${BASE}/imports/${sm}/${kind}?filename=${encodeURIComponent(filename)}`)
    .set(as(who)).set('Content-Type', 'application/octet-stream').send(Buffer.from(`${lines.join('\n')}\n`));
  const audits = (tenantId, resource) => db.query(
    'SELECT action, resource, meta FROM audit_logs WHERE tenant_id = :t AND resource = :resource ORDER BY id',
    { replacements: { t: tenantId, resource }, type: 'SELECT' });

  async function addUser(tenantId, key, role, extra = {}) {
    const [[row]] = await db.query(
      `INSERT INTO users (tenant_id, email, name, employee_id, role, status) VALUES (:t, :email, :name, :emp, :role, :status) RETURNING id`,
      { replacements: { t: tenantId, email: `${key}@b11.test`, name: key, emp: extra.emp || null, role, status: extra.status || 'active' } });
    id[key] = row.id;
    tok[key] = await tokens.sign({ id: row.id, tenantId, role, email: `${key}@b11.test` });
    return row.id;
  }

  beforeAll(async () => {
    const config = makeConfig({
      APP_BASE_URL: 'https://elgos.test', ELITEMENTOR_API_URL: 'https://em.test/api', ELITEMENTOR_TOKEN_URL: 'https://em.test/token',
      ELITEMENTOR_CLIENT_ID: 'elgos', ELITEMENTOR_CLIENT_SECRET: 'rahasia-klien-jangan-bocor',
    });
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    mailer = memoryMailer();
    stores = createStores(db);
    app = createApp({ config, stores, mailer });
    tokens = sessionSigner(config, stores.authSessions);
    slugA = `b11-${Date.now()}`;
    [[A]] = await db.query(`INSERT INTO tenants (slug, name, elitementor_organization_id) VALUES (:slug, 'Tenant A', 77) RETURNING id`, { replacements: { slug: slugA } });
    [[B]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Tenant B') RETURNING id`, { replacements: { slug: `${slugA}-b` } });
    await addUser(A.id, 'admin', 'tenant_admin');
    await addUser(A.id, 'hrA', 'hr_admin');
    await addUser(A.id, 'eta', 'eta_admin');
    await addUser(A.id, 'spv', 'supervisor', { emp: 'E-1' });
    await addUser(A.id, 'staf', 'learner', { emp: 'E-2' });
    await addUser(A.id, 'pim', 'pimpinan');
    await addUser(B.id, 'adminB', 'tenant_admin');
    await addUser(B.id, 'stafB', 'learner');
    // token yang mengaku tenant_admin padahal di DB masih karyawan: gerbang membaca peran dari DB
    tok.fakeAdmin = await tokens.sign({ id: id.staf, tenantId: A.id, role: 'tenant_admin', email: 'staf@b11.test' });
    await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:a, 'dna'), (:b, 'full_suite')`, { replacements: { a: A.id, b: B.id } });
    await db.query(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:b, 'admin.tenant', true)`, { replacements: { b: B.id } });
    const [[jr]] = await db.query(`INSERT INTO lna_job_roles (tenant_id, name) VALUES (:b, 'Jabatan B') RETURNING id`, { replacements: { b: B.id } });
    id.jobB = jr.id;
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id IN (:ids)', { replacements: { ids: [A.id, B.id, ...extraTenants] }, transaction });
    });
    await db.close();
  });

  it('flag admin.tenant mati: semua rute ditolak', async () => {
    for (const res of [await get('/users'), await get('/job-roles'), await get('/imports/summary'), await post('/users', {}), await get('/imports/dna/templates')]) {
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FEATURE_DISABLED');
    }
    await db.query(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:a, 'admin.tenant', true)`, { replacements: { a: A.id } });
    expect((await get('/users')).status).toBe(200);
  });

  it('hanya admin tenant: karyawan, atasan, pimpinan, HR ditolak; tenant_admin dan eta_admin lolos; peran dibaca dari DB', async () => {
    // masa interim hr_admin dicabut (keputusan user 24 Nov, review PR #8)
    for (const who of ['staf', 'spv', 'pim', 'hrA']) {
      const res = await get('/users', who);
      expect([who, res.status, res.body.error.code]).toEqual([who, 403, 'ROLE_FORBIDDEN']);
    }
    for (const who of ['admin', 'eta']) expect([who, (await get('/users', who)).status]).toEqual([who, 200]);
    // B2: sesi yang memakai peran di luar peran akunnya ditolak sejak autentikasi (401), bukan baru di gerbang peran
    expect((await get('/users', 'fakeAdmin')).body.error.code).toBe('UNAUTHORIZED');
    // admin yang diturunkan atau dinonaktifkan kehilangan akses walau tokennya masih berlaku
    await addUser(A.id, 'eks', 'tenant_admin');
    expect((await get('/users', 'eks')).status).toBe(200);
    await db.query(`UPDATE users SET status = 'disabled' WHERE id = :id`, { replacements: { id: id.eks } });
    // PK-16/B2: sesi akun nonaktif atau yang kehilangan perannya ditutup sejak autentikasi (401)
    expect((await get('/users', 'eks')).status).toBe(401);
    await db.query(`UPDATE users SET status = 'active', role = 'learner' WHERE id = :id`, { replacements: { id: id.eks } });
    expect((await post('/users', { email: 'x@b11.test', name: 'X', role: 'hr_admin' }, 'eks')).status).toBe(401);
    await db.query('DELETE FROM users WHERE id = :id', { replacements: { id: id.eks } });
    expect((await request(app).get(`${BASE}/users`)).status).toBe(401);
  });

  it('daftar pengguna dan peran yang boleh diberikan', async () => {
    const res = await get('/users');
    expect(res.body.meta).toEqual({ total: 6, sso: false });
    expect(res.body.data.map((u) => u.email).sort()).toEqual(['admin@b11.test', 'eta@b11.test', 'hrA@b11.test', 'pim@b11.test', 'spv@b11.test', 'staf@b11.test']);
    expect(res.body.data.find((u) => u.email === 'spv@b11.test')).toMatchObject({ role: 'supervisor', status: 'active', employeeId: 'E-1', jobRoleName: null });
    expect(JSON.stringify(res.body)).not.toMatch(/password/i);
    expect((await get('/users?q=STAF')).body.data.map((u) => u.email)).toEqual(['staf@b11.test']);
    const roles = (await get('/roles')).body.data;
    expect(roles.map((r) => r.key)).not.toContain('eta_admin');
    expect(roles.find((r) => r.key === 'supervisor')).toEqual({ key: 'supervisor', label: 'Atasan' });
  });

  it('jabatan: buat, nama kembar ditolak, ubah, hitungan kamus dan pegawai', async () => {
    const made = await post('/job-roles', { name: 'Engineer Service Delivery', division: 'Service Delivery', levels: [{ name: 'Junior', programTier: 'basic' }, { name: 'Senior' }] });
    expect(made.status).toBe(201);
    id.job = made.body.data.id; id.level = made.body.data.levels[0].id;
    expect((await post('/job-roles', { name: 'engineer service delivery' })).body.error.code).toBe('DUPLICATE');
    expect((await post('/job-roles', { name: ' ' })).status).toBe(400);
    expect((await post('/job-roles', { name: 'X', levels: [{ name: 'L', programTier: 'expert' }] })).status).toBe(400);
    const other = await post('/job-roles', { name: 'Account Manager' });
    expect((await patch(`/job-roles/${other.body.data.id}`, { name: 'Engineer Service Delivery' })).body.error.code).toBe('DUPLICATE');
    expect((await patch(`/job-roles/${other.body.data.id}`, { division: 'Sales' })).body.data).toMatchObject({ name: 'Account Manager', division: 'Sales' });
    expect((await patch(`/job-roles/${id.jobB}`, { division: 'X' })).status).toBe(404);

    await db.query(`INSERT INTO lna_competencies (tenant_id, job_role_id, kind, name, source) VALUES (:a, :j, 'job', 'Triase tiket', 'dacum')`, { replacements: { a: A.id, j: id.job } });
    await db.query('UPDATE users SET job_role_id = :j WHERE id IN (:ids)', { replacements: { j: id.job, ids: [id.staf, id.spv] } });
    const rows = (await get('/job-roles')).body.data;
    expect(rows.find((r) => r.id === id.job)).toMatchObject({ dictionary: 'tersedia', competencyCount: 1, employeeCount: 2, sources: ['dacum'], lastImport: null });
    expect(rows.find((r) => r.name === 'Account Manager')).toMatchObject({ dictionary: 'belum_tersedia', competencyCount: 0, employeeCount: 0, sources: [] });
    expect(rows.some((r) => r.id === id.jobB)).toBe(false);
    expect((await get(`/job-roles/${id.job}/competencies`)).body.data.map((c) => c.name)).toEqual(['Triase tiket']);
    expect((await get(`/job-roles/${id.jobB}/competencies`)).status).toBe(404);
    expect((await audits(A.id, 'tenant_admin.job_role')).map((a) => a.action)).toEqual(['create', 'create', 'update']);
  });

  it('undang pengguna: akun invited, email undangan, audit; kembar ditolak', async () => {
    const res = await post('/users', { email: ' Baru@B11.test ', name: 'Baru', role: 'supervisor', employeeId: 'E-9', jobRoleId: id.job, careerLevelId: id.level, supervisorId: id.spv });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ invited: true, data: { email: 'baru@b11.test', role: 'supervisor', status: 'invited', jobRoleName: 'Engineer Service Delivery', supervisorId: id.spv } });
    id.baru = res.body.data.id;
    const mail = mailer.sent[mailer.sent.length - 1];
    expect(mail.to).toBe('baru@b11.test');
    expect(mail.subject).toMatch(/Undangan ELGOS dari Tenant A/);
    const token = mail.text.match(/\/masuk#token=([A-Za-z0-9_-]+)/)[1];
    expect((await audits(A.id, 'tenant_admin.user')).pop()).toMatchObject({ action: 'create', meta: { employeeIds: [id.baru], role: 'tenant_admin' } });
    expect((await audits(A.id, 'tenant_admin.invitation')).length).toBe(1);

    expect((await post('/users', { email: 'baru@b11.test', name: 'Lagi', role: 'learner' })).body.error.code).toBe('DUPLICATE');
    expect((await post('/users', { email: 'lain@b11.test', name: 'Lagi', role: 'learner', employeeId: 'E-9' })).body.error.code).toBe('DUPLICATE');
    // email yang sama boleh ada di tenant lain
    expect((await post('/users', { email: 'baru@b11.test', name: 'Baru B', role: 'learner' }, 'adminB')).status).toBe(201);

    // link undangan mengaktifkan akun
    const login = await request(app).post('/api/auth/email-link/verify').send({ token });
    expect(login.body.user).toMatchObject({ id: id.baru, role: 'supervisor' });
    expect((await get('/users?status=invited')).body.data).toEqual([]);
  });

  it('validasi undangan dan batas peran', async () => {
    const bad = async (body) => { const r = await post('/users', body); return [r.status, r.body.error && r.body.error.code]; };
    expect(await bad({ name: 'X', role: 'learner' })).toEqual([400, 'BAD_REQUEST']);
    expect(await bad({ email: 'bukan-email', name: 'X', role: 'learner' })).toEqual([400, 'BAD_REQUEST']);
    expect(await bad({ email: 'x@b11.test', role: 'learner' })).toEqual([400, 'BAD_REQUEST']);
    expect(await bad({ email: 'x@b11.test', name: 'X', role: 'raja' })).toEqual([400, 'BAD_REQUEST']);
    expect(await bad({ email: 'x@b11.test', name: 'X', role: 'eta_admin' })).toEqual([403, 'ROLE_FORBIDDEN']);
    expect(await bad({ email: 'x@b11.test', name: 'X', role: 'learner', jobRoleId: id.jobB })).toEqual([400, 'BAD_REQUEST']);
    expect(await bad({ email: 'x@b11.test', name: 'X', role: 'learner', careerLevelId: id.level })).toEqual([400, 'BAD_REQUEST']);
    expect(await bad({ email: 'x@b11.test', name: 'X', role: 'learner', supervisorId: id.stafB })).toEqual([400, 'BAD_REQUEST']);
    expect(await bad({ email: 'x@b11.test', name: 'X', role: 'learner', jobRoleId: 'bukan-uuid' })).toEqual([400, 'BAD_REQUEST']);
    const [{ n }] = await db.query(`SELECT count(*)::int AS n FROM users WHERE tenant_id = :a AND email = 'x@b11.test'`, { replacements: { a: A.id }, type: 'SELECT' });
    expect(n).toBe(0);
  });

  it('kirim ulang undangan: hanya akun invited, dibatasi 3 per 15 menit', async () => {
    const made = await post('/users', { email: 'tunggu@b11.test', name: 'Tunggu', role: 'learner' });
    const uid = made.body.data.id;
    const before = mailer.sent.length;
    expect((await post(`/users/${uid}/invite`)).status).toBe(201);
    expect((await post(`/users/${uid}/invite`)).status).toBe(201);
    expect(mailer.sent.length).toBe(before + 2);
    const limited = await post(`/users/${uid}/invite`);
    expect([limited.status, limited.body.error.code]).toEqual([429, 'RATE_LIMITED']);
    // akun hasil impor (active, belum pernah masuk) juga boleh diundang ulang; yang sudah pernah masuk tidak
    expect((await get('/users')).body.data.find((u) => u.id === id.staf)).toMatchObject({ status: 'active', pendingLogin: true });
    expect((await post(`/users/${id.staf}/invite`)).status).toBe(201);
    expect((await post(`/users/${id.baru}/invite`)).body.error.code).toBe('INVALID_STATE');
    expect((await post(`/users/${id.stafB}/invite`)).status).toBe(404);
  });

  it('ubah peran, jabatan, atasan, status; perubahan tercatat audit', async () => {
    const res = await patch(`/users/${id.staf}`, { role: 'supervisor', jobRoleId: id.job, careerLevelId: id.level, supervisorId: id.spv, name: 'Staf Baru' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ role: 'supervisor', careerLevelId: id.level, supervisorId: id.spv, name: 'Staf Baru' });
    const last = (await audits(A.id, 'tenant_admin.user')).pop();
    expect(last).toMatchObject({ action: 'update', meta: { employeeIds: [id.staf], changes: { role: { from: 'learner', to: 'supervisor' } } } });
    expect(Object.keys(last.meta.changes).sort()).toEqual(['careerLevelId', 'name', 'role', 'supervisorId']);

    expect((await patch(`/users/${id.staf}`, { jobRoleId: null })).body.data).toMatchObject({ jobRoleId: null, careerLevelId: null });
    expect((await patch(`/users/${id.staf}`, { supervisorId: id.staf })).status).toBe(400);
    expect((await patch(`/users/${id.staf}`, { status: 'invited' })).status).toBe(400);
    expect((await patch(`/users/${id.staf}`, {})).status).toBe(400);
    expect((await patch(`/users/${id.staf}`, { employeeId: 'E-1' })).body.error.code).toBe('DUPLICATE');
    expect((await patch('/users/bukan-uuid', { name: 'X' })).status).toBe(404);
  });

  it('batas: tidak bisa mengubah diri sendiri, akun eta_admin, atau memberi eta_admin', async () => {
    expect((await patch(`/users/${id.admin}`, { role: 'learner' })).body.error.code).toBe('SELF_CHANGE');
    expect((await patch(`/users/${id.admin}`, { status: 'disabled' })).body.error.code).toBe('SELF_CHANGE');
    expect((await patch(`/users/${id.admin}`, { name: 'Admin A' })).status).toBe(200);
    expect((await patch(`/users/${id.eta}`, { name: 'X' })).body.error.code).toBe('ROLE_FORBIDDEN');
    expect((await patch(`/users/${id.staf}`, { role: 'eta_admin' })).body.error.code).toBe('ROLE_FORBIDDEN');
    // Admin ETA sendiri juga tidak memberi eta_admin lewat layar tenant
    expect((await patch(`/users/${id.staf}`, { role: 'eta_admin' }, 'eta')).body.error.code).toBe('ROLE_FORBIDDEN');
  });

  it('menonaktifkan akun: tidak bisa minta link masuk; bisa diaktifkan lagi', async () => {
    expect((await patch(`/users/${id.spv}`, { status: 'disabled' })).body.data.status).toBe('disabled');
    const before = mailer.sent.length;
    await request(app).post('/api/auth/email-link').send({ tenant: slugA, email: 'spv@b11.test' });
    await app.locals.emailLinks.drain();
    expect(mailer.sent.length).toBe(before);
    // belum pernah masuk -> kembali "diundang"; sudah pernah masuk -> aktif
    expect((await patch(`/users/${id.spv}`, { status: 'active' })).body.data.status).toBe('invited');
    expect((await patch(`/users/${id.spv}`, { status: 'active' })).status).toBe(400);
    // akun aktif hasil impor yang belum pernah masuk tidak berubah bila form mengirim status yang sama
    expect((await patch(`/users/${id.staf}`, { status: 'active', name: 'staf' })).body.data.status).toBe('active');
    await patch(`/users/${id.baru}`, { status: 'disabled' });
    expect((await patch(`/users/${id.baru}`, { status: 'active' })).body.data).toMatchObject({ status: 'active', pendingLogin: false });
  });

  it('isolasi tenant: user, jabatan, dan batch tenant lain tidak terlihat dan tidak bisa diubah', async () => {
    expect((await patch(`/users/${id.stafB}`, { name: 'Dibajak' })).status).toBe(404);
    expect((await get('/users', 'adminB')).body.data.some((u) => u.email.endsWith('@b11.test') && u.id === id.staf)).toBe(false);
    expect((await get('/job-roles', 'adminB')).body.data.map((r) => r.name)).toEqual(['Jabatan B']);
    const [[row]] = await db.query('SELECT name FROM users WHERE id = :id', { replacements: { id: id.stafB } });
    expect(row.name).toBe('stafB');
  });

  it('impor kamus per jabatan dan KPI per periode, dengan sumber dan waktu unggah di ringkasan', async () => {
    // Tenant A hanya berlangganan dna: impor tna ditolak, dna terbuka walau flag module.dna mati
    expect((await get('/imports/tna/templates')).body.error.code).toBe('NOT_ENTITLED');
    // PK-U4 (D4): semua jenis impor submodul terbuka di layar admin, termasuk karyawan dan hasil DNA individu
    expect((await get('/imports/dna/templates')).body.data.map((k) => k.key)).toEqual(expect.arrayContaining(['dna_job_levels', 'employees', 'dna_competencies', 'dna_completions', 'dna_results', 'catalog_courses', 'catalog_completions']));
    expect((await upload('dna', 'employees', 'k.csv', ['ID Karyawan,Nama,Email', 'E-77,Nn,nn@b11.test'])).status).toBe(201);
    expect((await upload('dna', 'dna_results', 'h.csv', ['ID Karyawan,Kompetensi,Skor', 'E-2,X,3'])).status).toBe(201);
    // B2: perubahan peran (learner -> supervisor di test sebelumnya) menutup sesi lama; staf masuk lagi sebagai supervisor
    tok.staf = await tokens.sign({ id: id.staf, tenantId: A.id, role: 'supervisor', email: 'staf@b11.test' });
    expect((await get('/imports/dna/templates', 'staf')).status).toBe(403);

    const up = await upload('dna', 'dna_competencies', 'DACUM_Service Delivery_v2.1.csv', [
      'Job Role,Jenis,Kompetensi,Skor Minimal', ',,Ticket Life Cycle,3', 'Engineer Service Delivery,,RCA & Post-Incident Report,3',
      'Account Manager,,Salah jabatan,3', ',inti,Kompetensi inti,3']);
    expect(up.status).toBe(201);
    const bid = up.body.data.id;
    expect((await request(app).post(`${BASE}/imports/dna/batches/${bid}/commit`).set(as('admin')).send({ options: { jobRoleId: id.jobB, source: 'dacum' } })).status).toBe(400);
    expect((await request(app).post(`${BASE}/imports/dna/batches/${bid}/commit`).set(as('admin')).send({ options: { jobRoleId: id.job, source: 'ngawur' } })).status).toBe(400);
    const done = await request(app).post(`${BASE}/imports/dna/batches/${bid}/commit`).set(as('admin')).send({ options: { jobRoleId: id.job, source: 'dacum' } });
    expect(done.status).toBe(200);
    expect(done.body.data.result).toMatchObject({ imported: 2, competencies: 2, rejectedCount: 2 });
    expect(done.body.data.result.rejected.map((x) => x.reason)).toEqual([expect.stringMatching(/Account Manager/), expect.stringMatching(/inti/)]);
    const comps = (await get(`/job-roles/${id.job}/competencies`)).body.data;
    expect(comps.find((c) => c.name === 'Ticket Life Cycle')).toMatchObject({ kind: 'job', source: 'dacum', jobRoleId: id.job });
    expect((await request(app).get(`${BASE}/imports/dna/batches/${bid}`).set(as('adminB'))).status).toBe(404);

    let sum = (await get('/imports/summary')).body.data;
    const row = sum.competencyModel.find((r) => r.jobRoleId === id.job);
    expect(row).toMatchObject({ jobRoleName: 'Engineer Service Delivery', competencyCount: 3, status: 'terimpor', lastImport: { batchId: bid, filename: 'DACUM_Service Delivery_v2.1.csv', source: 'dacum', uploadedByName: 'Admin A', imported: 2 } });
    expect(Date.parse(row.lastImport.uploadedAt)).toBeGreaterThan(Date.now() - 60000);
    expect(sum.competencyModel.find((r) => r.jobRoleName === 'Account Manager')).toMatchObject({ status: 'belum', lastImport: null });
    expect(sum.performance).toEqual([]);
    expect((await get('/job-roles')).body.data.find((r) => r.id === id.job).lastImport).toMatchObject({ filename: 'DACUM_Service Delivery_v2.1.csv' });

    // KPI/OKR per periode (butuh entitlement tna)
    await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:a, 'tna')`, { replacements: { a: A.id } });
    const perf = await upload('tna', 'tna_performance', 'okr_q4_2026.csv', ['ID Karyawan,Jenis Metrik,Nama Metrik,Target,Realisasi', 'E-2,okr,MTTR insiden P1,90,72', 'E-2,okr,Kepatuhan SLA,95,97']);
    expect((await upload('tna', 'employees', 'k.csv', ['ID Karyawan,Nama,Email', 'E-77,Nn,nn@b11.test'])).status).toBe(201);
    const pdone = await request(app).post(`${BASE}/imports/tna/batches/${perf.body.data.id}/commit`).set(as('admin')).send({ options: { period: '2026-Q4', source: 'HRIS' } });
    expect(pdone.body.data.result).toMatchObject({ imported: 2, red: 1 });
    sum = (await get('/imports/summary')).body.data;
    expect(sum.performance).toEqual([expect.objectContaining({ period: '2026-Q4', records: 2, missed: 1, lastImport: expect.objectContaining({ filename: 'okr_q4_2026.csv', source: 'HRIS', uploadedByName: 'Admin A' }) })]);
    expect(JSON.stringify(sum.performance)).not.toMatch(/staf|\bE-2\b/i);
    expect((await get('/imports/summary', 'adminB')).body.data.performance).toEqual([]);
  });

  it('status integrasi: boolean saja, tanpa secret, URL, atau id organisasi', async () => {
    const a = (await get('/imports/summary')).body;
    expect(a.data.integrations).toEqual({
      elitementor: { status: 'terkonfigurasi', organizationMapped: true, lti: false, sso: false, webhookSync: false },
      lms: { targets: ['elitementor', 'moodle'], gapExport: true },
    });
    expect(JSON.stringify(a)).not.toMatch(/rahasia-klien|em\.test|organizationId|clientId/);
    const b = (await get('/imports/summary', 'adminB')).body.data.integrations;
    expect(b.elitementor).toMatchObject({ status: 'belum_dikonfigurasi', organizationMapped: false });
  });

  it('riwayat batch: unggahan orang lain yang belum disimpan tidak terlihat (PK-U4: semua jenis terbuka)', async () => {
    const mk = async (kind, submodule, by) => {
      const [[row]] = await db.query(
        `INSERT INTO import_batches (id, tenant_id, submodule, kind, filename, row_count, headers, rows, mapping, created_by)
         VALUES (gen_random_uuid(), :t, :submodule, :kind, 'x.csv', 0, '[]', '[]', '{}', :by) RETURNING id`,
        { replacements: { t: A.id, submodule, kind, by } });
      return row.id;
    };
    const hasil = await mk('dna_results', 'dna', id.admin);
    const milikEta = await mk('dna_competencies', 'dna', id.eta);
    const milikSendiri = await mk('dna_competencies', 'dna', id.admin);
    const ids = (await get('/imports/dna/batches')).body.data.map((b) => b.id);
    expect(ids).toContain(milikSendiri);
    expect(ids).toContain(hasil);
    expect(ids).not.toContain(milikEta);
    expect((await get(`/imports/dna/batches/${hasil}`)).status).toBe(200);
    expect((await get(`/imports/dna/batches/${milikEta}`)).status).toBe(404);
    expect((await post(`/imports/dna/batches/${milikEta}/commit`, {})).status).toBe(404);
    expect((await get(`/imports/dna/batches/${milikSendiri}`)).status).toBe(200);
    // rute HR lama tetap melihat semuanya (perilaku lama)
    await db.query(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:a, 'module.dna', true)`, { replacements: { a: A.id } });
    expect((await request(app).get(`/api/dna/imports/batches/${milikEta}`).set(as('hrA'))).status).toBe(200);
  });

  it('atasan: dua akun tidak boleh saling menjadi atasan; kirim ulang undangan ke Super Admin ditolak', async () => {
    expect((await patch(`/users/${id.staf}`, { supervisorId: id.pim })).status).toBe(200);
    const res = await patch(`/users/${id.pim}`, { supervisorId: id.staf });
    expect(res.status).toBe(400);
    expect((await patch(`/users/${id.staf}`, { supervisorId: id.stafB })).status).toBe(400);
    expect((await post(`/users/${id.eta}/invite`, {})).status).toBe(403);
  });

  it('regresi: rute impor lama tetap hanya untuk HR dan tetap lewat gerbang submodul', async () => {
    // tenant B: full_suite tetapi module.dna mati -> rute lama tertutup, rute admin terbuka
    await addUser(B.id, 'hrB', 'hr_admin');
    expect((await request(app).get('/api/dna/imports/templates').set(as('hrB'))).body.error.code).toBe('FEATURE_DISABLED');
    expect((await get('/imports/dna/templates', 'adminB')).status).toBe(200);
    await db.query(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:b, 'module.dna', true)`, { replacements: { b: B.id } });
    expect((await request(app).get('/api/dna/imports/templates').set(as('hrB'))).status).toBe(200);
    // Admin Tenant memakai layar impornya sendiri, bukan rute HR lama
    expect((await request(app).get('/api/dna/imports/templates').set(as('adminB'))).status).toBe(403);
    expect((await request(app).get('/api/dna/imports/templates').set(as('stafB'))).status).toBe(403);
  });

  describe('PK-U4: semua impor di Admin (urutan langkah, pilihan, undangan)', () => {
    it('ringkasan membawa langkah impor berurutan dengan area submodul yang terbuka', async () => {
      const steps = (await get('/imports/summary', 'adminB')).body.data.steps;
      // full_suite, flag dna.development mati: Job function tidak tampil
      expect(steps.map((x) => [x.no, x.key, x.area])).toEqual([
        ['1.1', 'dna_job_levels', 'dna'], ['1.3', 'dna_competencies', 'dna'], ['1.4', 'li_modules', 'li'],
        ['2.1', 'catalog_courses', 'tna'], ['3.1', 'employees', 'tna'], ['4.1', 'tna_performance', 'tna'],
        ['5.1', 'dna_results', 'dna'], ['5.2', 'dna_completions', 'dna'], ['5.3', 'catalog_completions', 'tna'],
        ['6.1', 'cca_program_results', 'cca'], ['6.2', 'lim_measurements', 'lim'],
      ]);
      expect(steps[0]).toMatchObject({ label: 'Jenjang & program', description: expect.any(String), lastImport: null });
      await db.query(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:b, 'dna.development', true)`, { replacements: { b: B.id } });
      expect((await get('/imports/summary', 'adminB')).body.data.steps.map((x) => x.no)).toContain('1.2');
      // impor yang disimpan tampil sebagai berkas terakhir langkahnya
      const up = await upload('dna', 'dna_job_levels', 'jenjang.csv', ['Job Role,Jenjang,Urutan', 'Jabatan C,Junior,1'], 'adminB');
      expect(up.status).toBe(201);
      expect((await post(`/imports/dna/batches/${up.body.data.id}/commit`, {}, 'adminB')).status).toBe(200);
      const s11 = (await get('/imports/summary', 'adminB')).body.data.steps.find((x) => x.key === 'dna_job_levels');
      expect(s11.lastImport).toMatchObject({ batchId: up.body.data.id, filename: 'jenjang.csv', imported: 1, uploadedByName: 'adminB' });
      // tenant A (dna + tna saja): tanpa Library modul, Hasil program
      const keysA = (await get('/imports/summary')).body.data.steps.map((x) => x.key);
      expect(keysA).not.toContain('li_modules');
      expect(keysA).not.toContain('cca_program_results');
      expect(keysA).toContain('employees');
    });

    it('semua area impor terbuka bagi admin: li, cca, lim; HR tanpa peran admin ditolak', async () => {
      for (const sm of ['li', 'cca', 'lim', 'tna', 'dna']) expect((await get(`/imports/${sm}/templates`, 'adminB')).status).toBe(200);
      expect((await get('/imports/cca/templates', 'adminB')).body.data.map((k) => k.key)).toEqual(expect.arrayContaining(['cca_program_results', 'employees', 'dna_job_levels']));
      expect((await get('/imports/li/templates', 'hrB')).status).toBe(403);
    });

    it('pilihan program, rencana, dan proyek untuk isian impor (nama dan id saja)', async () => {
      await db.query(`INSERT INTO lna_projects (tenant_id, name, status) VALUES (:b, 'Pilot L1', 'active')`, { replacements: { b: B.id } });
      await db.query(`INSERT INTO lim_plans (tenant_id, title) VALUES (:b, 'Rencana RCA')`, { replacements: { b: B.id } });
      const c = (await get('/imports/choices', 'adminB')).body.data;
      expect(c.projects).toEqual([{ id: expect.any(String), name: 'Pilot L1' }]);
      expect(c.plans).toEqual([{ id: expect.any(String), name: 'Rencana RCA' }]);
      expect(c.programs).toEqual([]);
      // tenant A tanpa lim/cca: bagian itu kosong, proyek tenant B tidak bocor
      const a = (await get('/imports/choices')).body.data;
      expect(a).toMatchObject({ plans: [], programs: [] });
      expect(a.projects.map((p) => p.name)).not.toContain('Pilot L1');
    });

    it('kirim undangan ke karyawan yang belum pernah masuk dari layar admin', async () => {
      const before = mailer.sent.length;
      const res = await post('/invitations/pending', {}, 'adminB');
      expect(res.status).toBe(201);
      expect(res.body.data.sent).toBeGreaterThanOrEqual(1);
      expect(mailer.sent.length - before).toBe(res.body.data.sent);
      expect(mailer.sent.slice(before).map((m) => m.to)).not.toContain('adminB@b11.test');
      const log = await audits(B.id, 'invitation');
      expect(log.at(-1).meta).toMatchObject({ count: res.body.data.sent, via: 'tenant-admin' });
      expect((await post('/invitations/pending', {}, 'hrB')).status).toBe(403);
    });
  });

  describe('triase review egm 19 Nov', () => {
    it('CD-8/IR-2: atasan yang perannya diganti kehilangan izin temuan di luar pelatihan, dan pencabutannya tercatat', async () => {
      await addUser(A.id, 'spvLama', 'supervisor');
      await stores.tna.grantNonTraining(A.id, id.spvLama, id.admin);
      expect(await stores.tna.hasNonTrainingGrant(A.id, id.spvLama)).toBe(true);
      expect((await patch(`/users/${id.spvLama}`, { role: 'learner' })).status).toBe(200);
      expect(await stores.tna.hasNonTrainingGrant(A.id, id.spvLama)).toBe(false);
      const row = (await audits(A.id, 'tna.non_training_access')).pop();
      expect(row).toMatchObject({ action: 'delete' });
      expect(row.meta).toMatchObject({ supervisorId: id.spvLama, via: 'tenant-admin', reason: 'role_changed' });
      // dijadikan atasan lagi: izin tidak kembali diam-diam
      await patch(`/users/${id.spvLama}`, { role: 'supervisor' });
      expect(await stores.tna.hasNonTrainingGrant(A.id, id.spvLama)).toBe(false);
    });

    // PK-U4: semua jenis terbuka di admin, jadi batas 100 dijaga dengan menyaring draf orang lain di SQL
    it('CD-10: riwayat batch admin tidak tertutup oleh lebih dari 100 draf HR yang lebih baru', async () => {
      const [[own]] = await db.query(
        `INSERT INTO import_batches (id, tenant_id, submodule, kind, filename, row_count, headers, rows, mapping, created_by, created_at)
         VALUES (gen_random_uuid(), :t, 'dna', 'dna_competencies', 'lama.xlsx', 0, '[]', '[]', '{}', :by, now() - interval '1 day') RETURNING id`,
        { replacements: { t: A.id, by: id.admin } });
      await db.query(
        `INSERT INTO import_batches (id, tenant_id, submodule, kind, filename, row_count, headers, rows, mapping, created_by)
         SELECT gen_random_uuid(), :t, 'dna', 'employees', 'k.csv', 0, '[]', '[]', '{}', :by FROM generate_series(1, 105)`,
        { replacements: { t: A.id, by: id.hrA } });
      expect((await get('/imports/dna/batches')).body.data.map((b) => b.id)).toContain(own.id);
    });

    it('CB9-4: email gagal: undangan baru tetap dibuat dengan invited=false; kirim ulang menjawab 502 MAIL_FAILED', async () => {
      const send = mailer.send;
      mailer.send = async () => { throw new Error('SES mati'); };
      try {
        const res = await post('/users', { email: 'gagal-kirim@b11.test', name: 'Gagal Kirim', role: 'learner' });
        expect(res.status).toBe(201);
        expect(res.body.data.status).toBe('invited');
        expect(res.body.invited).toBe(false);
        const again = await post(`/users/${res.body.data.id}/invite`, {});
        expect([again.status, again.body.error.code]).toEqual([502, 'MAIL_FAILED']);
        expect((await audits(A.id, 'tenant_admin.invitation')).filter((x) => (x.meta.employeeIds || []).includes(res.body.data.id))).toEqual([]);
      } finally { mailer.send = send; }
    });
  });
  describe('masa interim dicabut 24 Nov: hanya Admin Tenant yang mengelola tenant, termasuk akun Admin Tenant', () => {
    it('hr_admin ditolak di semua layar Admin Tenant, termasuk impor dan daftar peran', async () => {
      for (const res of [await get('/users', 'hrA'), await get('/roles', 'hrA'), await get('/imports/dna/templates', 'hrA'),
        await post('/users', { email: `hr-coba-${Date.now()}@b11.test`, name: 'Coba', role: 'learner' }, 'hrA'),
        await patch(`/users/${id.staf}`, { role: 'supervisor' }, 'hrA')]) {
        expect([res.status, res.body.error.code]).toEqual([403, 'ROLE_FORBIDDEN']);
      }
    });

    it('tenant yang hanya punya hr_admin tidak terkunci: Super Admin menaikkan HR menjadi Admin Tenant', async () => {
      const [[C]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Tenant C') RETURNING id`, { replacements: { slug: `${slugA}-c` } });
      extraTenants.push(C.id);
      await db.query(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:c, 'admin.tenant', true)`, { replacements: { c: C.id } });
      await addUser(C.id, 'etaC', 'eta_admin');
      await addUser(C.id, 'hrNaik', 'hr_admin');
      expect((await get('/users', 'hrNaik')).status).toBe(403);
      const up = await patch(`/users/${id.hrNaik}`, { role: 'tenant_admin' }, 'etaC');
      expect([up.status, up.body.data.role]).toEqual([200, 'tenant_admin']);
      tok.hrNaik = await tokens.sign({ id: id.hrNaik, tenantId: C.id, role: 'tenant_admin', email: 'hrNaik@b11.test' });
      expect((await get('/users', 'hrNaik')).status).toBe(200);
      // setelah ada Admin Tenant aktif, Super Admin tidak lagi menambah Admin Tenant (R8-1, keputusan 24 Nov malam)
      const lagi = await post('/users', { email: `admin-c-${Date.now()}@b11.test`, name: 'Admin Kedua', role: 'tenant_admin' }, 'etaC');
      expect([lagi.status, lagi.body.error && lagi.body.error.code]).toEqual([409, 'TENANT_HAS_ADMIN']);
    });

    it('Super Admin hanya boleh memberi peran Admin Tenant: tidak bisa membuat akun HR atau peran lain yang membaca isi karyawan (review 24 Nov malam, R8-1)', async () => {
      expect((await get('/roles', 'eta')).body.data.map((r) => r.key)).toEqual(['tenant_admin']);
      await addUser(A.id, 'sasaranEta', 'learner');
      for (const role of ['hr_admin', 'supervisor', 'learner', 'pimpinan']) {
        const made = await post('/users', { email: `eta-${role}-${Date.now()}@b11.test`, name: 'Lewat Super Admin', role }, 'eta');
        expect([role, made.status, made.body.error && made.body.error.code]).toEqual([role, 403, 'ROLE_FORBIDDEN']);
        if (role === 'learner') continue; // sasaran sudah learner: bukan perubahan peran
        const naik = await patch(`/users/${id.sasaranEta}`, { role }, 'eta');
        expect([role, naik.status, naik.body.error && naik.body.error.code]).toEqual([role, 403, 'ROLE_FORBIDDEN']);
      }
      // mengubah data lain sambil mengirim peran yang sama (bentuk kiriman layar B11) tetap boleh
      const ubahNama = await patch(`/users/${id.hrA}`, { name: 'HR A', role: 'hr_admin' }, 'eta');
      expect([ubahNama.status, ubahNama.body.data && ubahNama.body.data.role]).toEqual([200, 'hr_admin']);
      // tenant A sudah punya Admin Tenant aktif: jalan dua langkah (buat Admin Tenant, lalu lewat akun itu buat HR) tertutup
      const tadmin = await post('/users', { email: `eta-tadmin-${Date.now()}@b11.test`, name: 'Admin Pemulihan', role: 'tenant_admin' }, 'eta');
      expect([tadmin.status, tadmin.body.error && tadmin.body.error.code]).toEqual([409, 'TENANT_HAS_ADMIN']);
      const naikAdmin = await patch(`/users/${id.sasaranEta}`, { role: 'tenant_admin' }, 'eta');
      expect([naikAdmin.status, naikAdmin.body.error && naikAdmin.body.error.code]).toEqual([409, 'TENANT_HAS_ADMIN']);
    });

    it('Admin Tenant boleh memberi peran Admin Tenant dan mengubah akun Admin Tenant lain', async () => {
      expect((await get('/roles', 'adminB')).body.data.map((r) => r.key)).toEqual(expect.arrayContaining(['tenant_admin', 'hr_admin']));
      const made = await post('/users', { email: `admin-kedua-${Date.now()}@b11.test`, name: 'Admin Kedua', role: 'tenant_admin' }, 'adminB');
      expect(made.status).toBe(201);
      expect((await patch(`/users/${made.body.data.id}`, { role: 'learner' }, 'adminB')).status).toBe(200);
    });

    it('Admin Tenant dari daftar peran (user_roles), bukan peran utama, tetap lolos gerbang', async () => {
      await addUser(B.id, 'multiB', 'learner');
      await db.query('INSERT INTO user_roles (tenant_id, user_id, role) VALUES (:t, :u, \'tenant_admin\')', { replacements: { t: B.id, u: id.multiB } });
      await db.query(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, 'auth.multi_role', true)
        ON CONFLICT (tenant_id, key) DO UPDATE SET enabled = true`, { replacements: { t: B.id } });
      tok.multiB = await tokens.sign({ id: id.multiB, tenantId: B.id, role: 'tenant_admin', email: 'multiB@b11.test' });
      expect((await get('/users', 'multiB')).status).toBe(200);
    });
  });

  // docs/designs/rv-1-19-butir-kecil-impor-admin.md
  describe('RV-1.19: ringkasan impor di organisasi baru', () => {
    let D;
    const steps = async () => (await get('/imports/summary', 'adminD')).body.data.steps;
    const step = async (key) => (await steps()).find((s) => s.key === key);
    /** Hanya langkah yang membawa dataReady (langkah prasyarat). */
    const ready = async () => Object.fromEntries((await steps()).filter((s) => 'dataReady' in s).map((s) => [s.key, s.dataReady]));
    const q = (sql, extra = {}) => db.query(sql, { replacements: { t: D.id, ...extra } });

    beforeAll(async () => {
      [[D]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Tenant D') RETURNING id`, { replacements: { slug: `${slugA}-d` } });
      extraTenants.push(D.id);
      await q(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')`);
      await q(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, 'admin.tenant', true)`);
      await addUser(D.id, 'adminD', 'tenant_admin');
    });

    it('organisasi baru: data keempat langkah prasyarat belum ada, walau organisasi lain sudah punya', async () => {
      // organisasi A sudah punya jenjang dan kamus dari test impor di atas; katalognya diisi di sini
      await db.query(`INSERT INTO lna_catalog_items (tenant_id, source, external_ref, title, active) VALUES (:a, 'elitementor', 'C-A', 'Course A', true)`, { replacements: { a: A.id } });
      expect(await ready()).toEqual({ dna_job_levels: false, dna_competencies: false, catalog_courses: false, employees: false });
    });

    it('akun undangan tanpa jabatan: kinerja diterima, tetapi data karyawan belum siap sampai semua karyawan punya jabatan', async () => {
      const staf = await post('/users', { email: 'staf-d@b11.test', name: 'Staf D', employeeId: 'D-1', role: 'learner' }, 'adminD');
      expect(staf.status).toBe(201);
      const up = await upload('tna', 'tna_performance', 'okr.csv', ['ID Karyawan,Jenis Metrik,Nama Metrik,Target,Realisasi', 'D-1,okr,MTTR,90,72'], 'adminD');
      const done = await post(`/imports/tna/batches/${up.body.data.id}/commit`, { options: { period: '2026-Q4', source: 'hris' } }, 'adminD');
      expect(done.body.data.result).toMatchObject({ imported: 1 });
      expect((await step('tna_performance')).lastImport).toMatchObject({ filename: 'okr.csv' });
      expect(await step('employees')).toMatchObject({ lastImport: null, dataReady: false });

      // jabatan diisi lewat Pengguna & peran, tanpa impor
      const job = (await post('/job-roles', { name: 'Engineer D' }, 'adminD')).body.data;
      expect((await patch(`/users/${staf.body.data.id}`, { jobRoleId: job.id }, 'adminD')).status).toBe(200);
      expect(await step('employees')).toMatchObject({ lastImport: null, dataReady: true });

      // satu karyawan lain masih tanpa jabatan; akun nonaktif tidak dihitung
      const kedua = await post('/users', { email: 'staf-d2@b11.test', name: 'Staf D2', role: 'learner' }, 'adminD');
      expect((await step('employees')).dataReady).toBe(false);
      expect((await patch(`/users/${kedua.body.data.id}`, { status: 'disabled' }, 'adminD')).status).toBe(200);
      expect((await step('employees')).dataReady).toBe(true);
    });

    it('jenjang, kamus, dan katalog siap begitu datanya ada; kompetensi yang ditarik dan course nonaktif tidak dihitung', async () => {
      expect(await ready()).toMatchObject({ dna_job_levels: false, dna_competencies: false, catalog_courses: false });
      const up = await upload('dna', 'dna_job_levels', 'jenjang.csv', ['Job Role,Jenjang,Urutan', 'Engineer D,Junior,1'], 'adminD');
      expect((await post(`/imports/dna/batches/${up.body.data.id}/commit`, {}, 'adminD')).status).toBe(200);
      expect(await ready()).toMatchObject({ dna_job_levels: true, dna_competencies: false, catalog_courses: false });

      const [[c]] = await q(`INSERT INTO lna_competencies (tenant_id, kind, name, retired_at) VALUES (:t, 'core', 'Integritas', now()) RETURNING id`);
      await q(`INSERT INTO lna_catalog_items (tenant_id, source, external_ref, title, active) VALUES (:t, 'elitementor', 'C-1', 'Course satu', false)`);
      expect(await ready()).toMatchObject({ dna_competencies: false, catalog_courses: false });
      await q('UPDATE lna_competencies SET retired_at = NULL WHERE tenant_id = :t AND id = :c', { c: c.id });
      await q('UPDATE lna_catalog_items SET active = true WHERE tenant_id = :t');
      expect(await ready()).toMatchObject({ dna_competencies: true, catalog_courses: true });
    });

    describe('status EliteMentor', () => {
      const setFlags = async (tenantId, values) => {
        for (const [key, enabled] of Object.entries(values)) {
          await db.query(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, :key, :enabled)
            ON CONFLICT (tenant_id, key) DO UPDATE SET enabled = :enabled`, { replacements: { t: tenantId, key, enabled } });
        }
      };
      const status = async (who, target = app) => (await request(target).get(`${BASE}/imports/summary`).set(as(who))).body.data.integrations.elitementor;

      it('peluncuran lewat LTI saja sudah terkonfigurasi, tanpa mengaku SSO atau sync-back', async () => {
        const belum = { status: 'belum_dikonfigurasi', organizationMapped: false, lti: false, sso: false, webhookSync: false };
        await setFlags(D.id, { 'em.lti': true, 'em.sso': true, 'em.webhook_sync': true });
        expect(await status('adminD')).toEqual(belum);
        await q(`INSERT INTO lti_tools (tenant_id, name, client_id, deployment_id, login_url, launch_url, redirect_uris, jwks_url)
          VALUES (:t, 'EliteMentor (simulasi)', :cid, 'dep-1', '/em-sim/lti/login', '/em-sim/lti/launch', ARRAY['/em-sim/lti/launch'], 'https://elgos.test/em-sim/jwks')`, { cid: `cid-${slugA}` });
        expect(await status('adminD')).toEqual({ ...belum, status: 'terkonfigurasi', lti: true });
        expect(JSON.stringify((await get('/imports/summary', 'adminD')).body)).not.toMatch(/em-sim|cid-|dep-1/);
        await setFlags(D.id, { 'em.lti': false });
        expect(await status('adminD')).toEqual(belum);
      });

      it('SSO butuh jalur API; sync-back butuh organisasi yang dipetakan, rahasia webhook di server, dan Learning Delivery yang terbuka', async () => {
        await setFlags(A.id, { 'em.sso': true, 'em.webhook_sync': true });
        expect(await status('admin')).toEqual({ status: 'terkonfigurasi', organizationMapped: true, lti: false, sso: true, webhookSync: false });

        const hanyaWebhook = createApp({ config: makeConfig({ APP_BASE_URL: 'https://elgos.test', ELITEMENTOR_WEBHOOK_SECRET: `rahasia-${slugA}` }), stores, mailer });
        const tertutup = { status: 'belum_dikonfigurasi', organizationMapped: true, lti: false, sso: false, webhookSync: false };
        // organisasi A tidak berlangganan Learning Delivery, jadi event-nya diabaikan (ld/sync.js)
        await setFlags(A.id, { 'module.ld': true });
        expect(await status('admin', hanyaWebhook)).toEqual(tertutup);
        await setFlags(A.id, { 'em.sso': false, 'em.webhook_sync': false, 'module.ld': false });

        await setFlags(D.id, { 'em.sso': true, 'em.webhook_sync': true, 'module.ld': true });
        expect(await status('adminD', hanyaWebhook)).toEqual({ ...tertutup, organizationMapped: false });
        await q('UPDATE tenants SET elitementor_organization_id = 78 WHERE id = :t');
        expect(await status('adminD', hanyaWebhook)).toEqual({ ...tertutup, webhookSync: true });
        await setFlags(D.id, { 'module.ld': false });
        expect(await status('adminD', hanyaWebhook)).toEqual(tertutup);
      });
    });
  });
});
