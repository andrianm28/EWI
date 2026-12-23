// Regresi UAT 11 Des (docs/designs/uat-11des-temuan.md bagian 3): tenant kosong seperti staging sebelum UAT.
const { Client } = require('pg');
const { seedUatKosong, FLAGS, cekDb } = require('../../scripts/seed-uat-kosong');

const run = process.env.DATABASE_URL ? describe : describe.skip;

test('pengaman nama DB dan daftar flag', () => {
  expect(() => cekDb('postgres://u:p@h:5432/elgos_regresi')).not.toThrow();
  expect(() => cekDb('postgres://u:p@h:5432/elgos_test?sslmode=disable')).not.toThrow();
  expect(() => cekDb('postgres://u:p@h:5432/elgos_staging')).toThrow(/_regresi atau _test/);
  expect(FLAGS).toContain('em.lti');
  expect(FLAGS).not.toContain('platform.console');
  // MoM UAT final (d): uji ulang memakai tinjauan HR per karyawan (#86) dan jalan keluar tanpa modul (#87)
  expect(FLAGS).toEqual(expect.arrayContaining(['tna.review_per_employee', 'tna.catalog_fallback', 'ina.evidence_file', 'ina.impact_interview']));
});

run('seed-uat-kosong (Postgres)', () => {
  let c; let tenantId; const slug = `uatseed${Date.now()}`;
  const env = { NODE_ENV: 'development', EM_SIM_UAT_CLIENT_ID: `sim-${slug}` };
  beforeAll(async () => {
    c = new Client({ connectionString: process.env.DATABASE_URL });
    await c.connect();
    await c.query(`SET search_path TO "${process.env.DB_SCHEMA || 'ewi'}"`);
  });
  afterAll(async () => {
    if (tenantId) {
      await c.query('BEGIN'); await c.query("SET LOCAL ewi.audit_maintenance = 'on'");
      await c.query('DELETE FROM tenants WHERE id = $1', [tenantId]); await c.query('COMMIT');
    }
    await c.end();
  });

  test('dua kali jalan = 4 akun aktif, satu entitlement, flag menyala, satu proyek draf, satu tool LTI', async () => {
    const a = await seedUatKosong(c, { slug, env });
    const b = await seedUatKosong(c, { slug, env });
    tenantId = a.tenantId;
    expect(b).toEqual(a);
    const q = async (sql) => (await c.query(sql, [tenantId])).rows;
    expect(await q("SELECT email, role, status FROM users WHERE tenant_id = $1 ORDER BY email")).toEqual([
      { email: 'atasan@uat.test', role: 'supervisor', status: 'active' }, { email: 'hr@uat.test', role: 'hr_admin', status: 'active' },
      { email: 'k1@uat.test', role: 'learner', status: 'active' }, { email: 'k2@uat.test', role: 'learner', status: 'active' }]);
    expect(await q("SELECT u.email, r.role FROM user_roles r JOIN users u ON u.id = r.user_id WHERE r.tenant_id = $1 AND r.role = 'tenant_admin'"))
      .toEqual([{ email: 'hr@uat.test', role: 'tenant_admin' }]);
    expect(await q("SELECT count(*)::int AS n FROM entitlements WHERE tenant_id = $1 AND product = 'full_suite'")).toEqual([{ n: 1 }]);
    expect(await q('SELECT count(*)::int AS n FROM feature_flags WHERE tenant_id = $1 AND enabled')).toEqual([{ n: FLAGS.length }]);
    expect(await q("SELECT name, status FROM lna_projects WHERE tenant_id = $1")).toEqual([{ name: 'UAT L1', status: 'draft' }]);
    expect(await q('SELECT client_id FROM lti_tools WHERE tenant_id = $1')).toEqual([{ client_id: `sim-${slug}` }]);
    expect(await q('SELECT count(*)::int AS n FROM lna_job_roles WHERE tenant_id = $1')).toEqual([{ n: 0 }]);
  });

  test('menolak produksi dan tenant yang sudah berisi data', async () => {
    await expect(seedUatKosong(c, { slug, env: { NODE_ENV: 'production' } })).rejects.toThrow(/produksi/);
    await c.query(`INSERT INTO lna_job_roles (tenant_id, name) VALUES ($1, 'Jabatan lama')`, [tenantId]);
    await expect(seedUatKosong(c, { slug, env })).rejects.toThrow(/DB kosong/);
  });
});
