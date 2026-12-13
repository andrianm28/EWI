// Keputusan user 24 Nov (kartu "Block Super Admin from reading employee content in every module?" → ya):
// Super Admin (eta_admin) tidak membaca isi data karyawan di modul mana pun. Satu aturan inti
// (core/rbac denyEmployeeContent) dipasang di app.js pada setiap router data karyawan. Konsol platform,
// flag, dan sesi tetap terbuka. Jalan hanya bila DATABASE_URL di-set.
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { makeConfig, TEST_PASSWORD, sessionSigner } = require('../helpers');

const run = process.env.DATABASE_URL ? describe : describe.skip;
const ID = '00000000-0000-4000-8000-000000000001';

run('Super Admin tidak membaca isi data karyawan (Postgres)', () => {
  let db; let app; let tenant;
  const u = {}; const tok = {};
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });

  beforeAll(async () => {
    const config = makeConfig();
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    const stores = createStores(db);
    app = createApp({ config, stores });
    const tokens = sessionSigner(config, stores.authSessions);
    const slug = `superisi-${Date.now()}`;
    [[tenant]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Super isi') RETURNING id`, { replacements: { slug } });
    const hash = bcrypt.hashSync(TEST_PASSWORD, 4);
    for (const [key, role] of [['hr', 'hr_admin'], ['eta', 'eta_admin'], ['ani', 'learner']]) {
      const [[row]] = await db.query(
        `INSERT INTO users (tenant_id, email, name, employee_id, role, status, password_hash)
         VALUES (:t, :email, :key, :emp, :role, 'active', :hash) RETURNING id`,
        { replacements: { t: tenant.id, email: `${key}@superisi.test`, key, emp: `E-${key}`, role, hash } },
      );
      u[key] = row.id;
      tok[key] = await tokens.sign({ id: row.id, tenantId: tenant.id, role, email: `${key}@superisi.test` });
    }
    await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')`, { replacements: { t: tenant.id } });
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id = :id', { replacements: { id: tenant.id }, transaction });
    });
    await db.close();
  });

  // Satu contoh baca isi per router data karyawan; penolakan terjadi sebelum flag/entitlement dan rute dicek.
  const READS = [
    ['ringkasan wawancara CCA', () => `/api/cca/assignments/${ID}/summary`],
    ['sintesis CCA', () => '/api/cca/synthesis'],
    ['temuan TNA', () => '/api/tna/findings'],
    ['sesi wawancara TNA', () => '/api/tna/sessions'],
    ['DNA', () => '/api/dna/career/decisions'],
    ['aksi INA', () => '/api/ina/actions'],
    ['Learning Intervention', () => '/api/li/drafts'],
    ['Learning Delivery', () => '/api/ld/trainings'],
    ['Learning Impact', () => '/api/lim/plans'],
    ['ekspor data karyawan', () => `/api/employees/${u.ani}/export`],
    ['dashboard', () => '/api/dashboard'],
    ['asisten', () => '/api/assistant'],
  ];

  it.each(READS)('%s: Super Admin 403 EMPLOYEE_CONTENT_PRIVATE', async (_label, path) => {
    const res = await request(app).get(path()).set(as('eta'));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('EMPLOYEE_CONTENT_PRIVATE');
  });

  it('tulis atas nama karyawan juga ditolak', async () => {
    const res = await request(app).delete(`/api/employees/${u.ani}`).set(as('eta'));
    expect(res.body.error.code).toBe('EMPLOYEE_CONTENT_PRIVATE');
  });

  it('PK-U4: impor data karyawan lewat layar Admin Tenant ditolak per jenis (fail closed); impor konfigurasi tidak kena', async () => {
    await db.query(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, 'admin.tenant', true)`, { replacements: { t: tenant.id } });
    const eta = (path) => request(app).get(`/api/tenant-admin${path}`).set(as('eta'));
    const up = (sm, kind) => request(app).post(`/api/tenant-admin/imports/${sm}/${kind}?filename=x.csv`).set(as('eta'))
      .set('Content-Type', 'application/octet-stream').send(Buffer.from('ID Karyawan,Nama,Email\nE-9,N,n@superisi.test\n'));
    // daftar jenis hanya konfigurasi
    expect((await eta('/imports/tna/templates')).body.data.map((k) => k.key)).toEqual(['catalog_courses']);
    expect((await eta('/imports/dna/templates')).body.data.map((k) => k.key)).not.toEqual(expect.arrayContaining(['employees']));
    expect((await eta('/imports/dna/templates')).body.data.map((k) => k.key)).toEqual(expect.arrayContaining(['dna_job_levels', 'dna_competencies', 'catalog_courses']));
    // jenis data karyawan: templat, unggah, dan batch ditolak
    for (const res of [await eta('/imports/tna/templates/tna_performance.csv'), await up('tna', 'employees'), await up('dna', 'dna_results'), await up('lim', 'lim_measurements')]) {
      expect(res.body.error?.code).toBe('EMPLOYEE_CONTENT_PRIVATE');
    }
    const [[b]] = await db.query(
      `INSERT INTO import_batches (id, tenant_id, submodule, kind, filename, row_count, headers, rows, mapping, created_by, status)
       VALUES (gen_random_uuid(), :t, 'tna', 'tna_performance', 'okr.csv', 0, '[]', '[]', '{}', :by, 'committed') RETURNING id`,
      { replacements: { t: tenant.id, by: u.eta } });
    expect((await eta(`/imports/tna/batches/${b.id}`)).body.error?.code).toBe('EMPLOYEE_CONTENT_PRIVATE');
    expect((await eta('/imports/tna/batches')).body.data.map((x) => x.id)).not.toContain(b.id);
    // konfigurasi tetap bisa diunggah
    expect((await up('dna', 'dna_job_levels')).status).toBe(201);
    // ringkasan langkah tanpa langkah data karyawan; undangan massal ditolak
    const keys = (await eta('/imports/summary')).body.data.steps.map((x) => x.key);
    expect(keys).toEqual(expect.arrayContaining(['dna_job_levels', 'catalog_courses']));
    expect(keys).not.toEqual(expect.arrayContaining(['employees']));
    expect(keys).not.toContain('tna_performance');
    expect((await request(app).post('/api/tenant-admin/invitations/pending').set(as('eta')).send({})).body.error?.code).toBe('EMPLOYEE_CONTENT_PRIVATE');
  });

  it('peran lain tidak kena aturan ini', async () => {
    for (const who of ['hr', 'ani']) {
      const res = await request(app).get(`/api/employees/${u.ani}/export`).set(as(who));
      expect(res.body.error?.code).not.toBe('EMPLOYEE_CONTENT_PRIVATE');
    }
  });

  it('jalur konfigurasi Super Admin tetap terbuka', async () => {
    expect((await request(app).get('/api/me/access').set(as('eta'))).status).toBe(200);
    expect((await request(app).get('/api/admin/flags').set(as('eta'))).status).toBe(200);
    expect((await request(app).get('/api/sessions/mine').set(as('eta'))).status).toBe(200);
    expect((await request(app).get('/api/projects').set(as('eta'))).status).toBe(200);
    // layar Admin Tenant (flag admin.tenant dinyalakan di test impor di atas): daftar akun bukan isi data karyawan
    expect((await request(app).get('/api/tenant-admin/users').set(as('eta'))).status).toBe(200);
  });
});
