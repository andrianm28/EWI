// Sertifikat (spek docs/designs/sertifikat-kompetensi.md). PR A: impor 5.4, ekspor data karyawan, hapus karyawan
// menghapus berkas sertifikat.
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { memoryStorage } = require('../../src/integrations/storage');
const { makeConfig, sessionSigner } = require('../helpers');

const run = process.env.DATABASE_URL ? describe : describe.skip;
const BASE = '/api/tenant-admin';

run('Sertifikat: impor 5.4 (Postgres)', () => {
  let db; let app; let stores; let tokens; let A; let B;
  const storage = memoryStorage();
  const tok = {}; const id = {};
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });
  const get = (path, who = 'admin') => request(app).get(`${BASE}${path}`).set(as(who));
  const upload = (lines, who = 'admin') => request(app)
    .post(`${BASE}/imports/dna/dna_certifications?filename=sertifikat.csv`)
    .set(as(who)).set('Content-Type', 'application/octet-stream').send(Buffer.from(`${lines.join('\n')}\n`));
  const commit = (bid, who = 'admin') => request(app).post(`${BASE}/imports/dna/batches/${bid}/commit`).set(as(who)).send({});
  const flag = (t, key, enabled = true) => db.query(
    `INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, :key, :enabled)
     ON CONFLICT (tenant_id, key) DO UPDATE SET enabled = EXCLUDED.enabled`, { replacements: { t, key, enabled } });
  const rows = (t) => db.query(
    `SELECT u.employee_id AS emp, c.title, c.issuer, to_char(c.passed_at, 'YYYY-MM-DD') AS passed, to_char(c.expires_at, 'YYYY-MM-DD') AS expires, c.source
       FROM lna_certifications c JOIN users u ON u.id = c.user_id WHERE c.tenant_id = :t ORDER BY u.employee_id, c.title`,
    { replacements: { t }, type: 'SELECT' });

  async function addUser(t, key, role, emp = null) {
    const [[row]] = await db.query(
      `INSERT INTO users (tenant_id, email, name, employee_id, role, status) VALUES (:t, :email, :name, :emp, :role, 'active') RETURNING id`,
      { replacements: { t, email: `${key}@sertif.test`, name: `Nama ${key}`, emp, role } });
    id[key] = row.id;
    tok[key] = await tokens.sign({ id: row.id, tenantId: t, role, email: `${key}@sertif.test` });
  }

  beforeAll(async () => {
    const config = makeConfig();
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    stores = createStores(db);
    app = createApp({ config, stores, storage });
    tokens = sessionSigner(config, stores.authSessions);
    const slug = `sertif-${Date.now()}`;
    [[A]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Tenant A') RETURNING id`, { replacements: { slug } });
    [[B]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Tenant B') RETURNING id`, { replacements: { slug: `${slug}-b` } });
    await addUser(A.id, 'admin', 'tenant_admin');
    await addUser(A.id, 'hr', 'hr_admin');
    await addUser(A.id, 'aji', 'learner', 'E-1');
    await addUser(A.id, 'robby', 'learner', 'E-2');
    await addUser(B.id, 'adminB', 'tenant_admin');
    await addUser(B.id, 'lainB', 'learner', 'E-1');
    for (const t of [A.id, B.id]) {
      await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')`, { replacements: { t } });
      for (const k of ['module.dna', 'admin.tenant']) await flag(t, k);
    }
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id IN (:ids)', { replacements: { ids: [A.id, B.id] }, transaction });
    });
    await db.close();
  });

  it('flag mati: langkah 5.4 tidak tampil dan jenis impor tidak dikenal', async () => {
    const steps = (await get('/imports/summary')).body.data.steps.map((s) => s.no);
    expect(steps).not.toContain('5.4');
    expect((await upload(['ID Karyawan,Judul Sertifikasi,Penyelenggara,Tanggal Lulus', 'E-1,PMP,PMI,2026-01-10'])).status).toBe(404);
  });

  it('flag menyala: langkah 5.4 tampil, impor menyimpan dan upsert tanpa beda huruf besar/kecil', async () => {
    await flag(A.id, 'dna.certifications');
    const step = (await get('/imports/summary')).body.data.steps.find((s) => s.no === '5.4');
    expect(step).toMatchObject({ key: 'dna_certifications', label: 'Sertifikat karyawan', area: 'dna' });

    let up = await upload([
      'NIK,Nama Sertifikasi,Penyelenggara,Tgl Lulus,Berlaku Sampai',
      'E-1,AWS Certified Cloud Practitioner,Amazon Web Services,2026-06-01,2029-06-01',
      'E-2,Project Management Professional,PMI,10/01/2025,',
      'E-9,PMP,PMI,2025-01-10,',
    ]);
    expect(up.status).toBe(201);
    let prev = await request(app).post(`${BASE}/imports/dna/batches/${up.body.data.id}/preview`).set(as('admin')).send({});
    expect(prev.body.data).toMatchObject({ valid: 2, rejectedCount: 1, rejected: [{ row: 4, reason: expect.stringMatching(/tidak ditemukan/) }] });
    let done = await commit(up.body.data.id);
    expect(done.status).toBe(200);
    expect(done.body.data.result).toMatchObject({ imported: 2, created: 2, updated: 0 });
    expect(await rows(A.id)).toEqual([
      { emp: 'E-1', title: 'AWS Certified Cloud Practitioner', issuer: 'Amazon Web Services', passed: '2026-06-01', expires: '2029-06-01', source: 'import' },
      { emp: 'E-2', title: 'Project Management Professional', issuer: 'PMI', passed: '2025-01-10', expires: null, source: 'import' },
    ]);

    up = await upload(['ID Karyawan,Judul Sertifikasi,Penyelenggara,Tanggal Lulus,Tanggal Kedaluwarsa', 'E-2,project management professional,pmi,2025-01-10,2028-01-10']);
    await request(app).post(`${BASE}/imports/dna/batches/${up.body.data.id}/preview`).set(as('admin')).send({});
    done = await commit(up.body.data.id);
    expect(done.body.data.result).toMatchObject({ created: 0, updated: 1 });
    expect((await rows(A.id))[1]).toMatchObject({ title: 'Project Management Professional', expires: '2028-01-10' });
    expect(await rows(B.id)).toEqual([]);
  });

  it('sertifikat unggahan karyawan tidak ditimpa impor', async () => {
    await db.query(`INSERT INTO lna_certifications (tenant_id, user_id, title, issuer, passed_at, source) VALUES (:t, :u, 'Google Data Analytics', 'Google', '2026-03-01', 'upload')`,
      { replacements: { t: A.id, u: id.aji } });
    const up = await upload(['ID Karyawan,Judul Sertifikasi,Penyelenggara,Tanggal Lulus', 'E-1,Google Data Analytics,Google,2026-04-01']);
    const prev = await request(app).post(`${BASE}/imports/dna/batches/${up.body.data.id}/preview`).set(as('admin')).send({});
    expect(prev.body.data).toMatchObject({ valid: 0, rejectedCount: 1 });
    expect(JSON.stringify(prev.body.data)).toMatch(/diunggah karyawan/);
  });

  it('ekspor data karyawan memuat sertifikat; hapus karyawan menghapus berkas sertifikatnya', async () => {
    const key = `${A.id}/${'1'.repeat(8)}-1111-4111-8111-${'1'.repeat(12)}`;
    await storage.put(key, Buffer.from('%PDF-1.4 sertifikat'));
    await db.query(`UPDATE lna_certifications SET file_key = :key, file_name = 'gda.pdf', file_mime = 'application/pdf', file_size = 19
                      WHERE tenant_id = :t AND user_id = :u AND source = 'upload'`, { replacements: { key, t: A.id, u: id.aji } });
    const ex = await request(app).get(`/api/employees/${id.aji}/export`).set(as('hr'));
    expect(ex.status).toBe(200);
    const certs = ex.body.data.dna.certifications;
    expect(certs.map((c) => c.title).sort()).toEqual(['AWS Certified Cloud Practitioner', 'Google Data Analytics']);
    expect(certs.find((c) => c.source === 'upload')).toMatchObject({ issuer: 'Google', passedAt: '2026-03-01', expiresAt: null, fileName: 'gda.pdf', claims: [] });
    expect(JSON.stringify(certs)).not.toMatch(/fileKey|file_key/);

    const del = await request(app).delete(`/api/employees/${id.aji}`).set(as('hr')).send({ reason: 'uji' });
    expect(del.status).toBe(200);
    expect(await storage.get(key)).toBeNull();
    expect((await rows(A.id)).map((r) => r.emp)).toEqual(['E-2']);
  });
});
