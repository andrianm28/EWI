// Regresi 8 Des T-03 (keputusan user: UAT 11 Des dan pilot memakai integrasi EliteMentor): daftarkan EliteMentor
// sungguhan sebagai tool LTI satu tenant, termasuk di produksi (seed-lti-demo menolak produksi dan memakai simulator).
const { Client } = require('pg');
const { registerLtiTool, bacaArgumen } = require('../../scripts/register-lti-tool');

const run = process.env.DATABASE_URL ? describe : describe.skip;

const BASE = Object.freeze({
  clientId: 'elgos-prod-client', deploymentId: 'elgos-elitery',
  loginUrl: 'https://elitementor.example.test/lti/login', launchUrl: 'https://elitementor.example.test/lti/launch',
  jwksUrl: 'https://elitementor.example.test/lti/jwks',
});

run('register-lti-tool (Postgres)', () => {
  let c; let tenantId; let otherId; const slug = `ltireg${Date.now()}`;
  const q = async (sql, p = [tenantId]) => (await c.query(sql, p)).rows;
  beforeAll(async () => {
    c = new Client({ connectionString: process.env.DATABASE_URL });
    await c.connect();
    await c.query(`SET search_path TO "${process.env.DB_SCHEMA || 'ewi'}"`);
    ({ rows: [{ id: tenantId }] } = await c.query(`INSERT INTO tenants (slug, name) VALUES ($1, 'Reg LTI') RETURNING id`, [slug]));
    ({ rows: [{ id: otherId }] } = await c.query(`INSERT INTO tenants (slug, name) VALUES ($1, 'Reg LTI lain') RETURNING id`, [`${slug}b`]));
  });
  afterAll(async () => {
    await c.query('BEGIN'); await c.query("SET LOCAL ewi.audit_maintenance = 'on'");
    await c.query('DELETE FROM tenants WHERE id = ANY($1)', [[tenantId, otherId]]); await c.query('COMMIT');
    await c.end();
  });

  test('produksi boleh; dua kali jalan = satu tool aktif, flag em.lti menyala bila diminta', async () => {
    const env = { NODE_ENV: 'production' };
    const a = await registerLtiTool(c, { slug, ...BASE, enableFlag: true }, { env });
    const b = await registerLtiTool(c, { slug, ...BASE, launchUrl: 'https://elitementor.example.test/lti/launch2', enableFlag: true }, { env });
    expect(b.toolId).toBe(a.toolId);
    expect(await q('SELECT name, client_id, deployment_id, launch_url, redirect_uris, status FROM lti_tools WHERE tenant_id = $1')).toEqual([{
      name: 'EliteMentor', client_id: 'elgos-prod-client', deployment_id: 'elgos-elitery', launch_url: 'https://elitementor.example.test/lti/launch2',
      redirect_uris: ['https://elitementor.example.test/lti/launch2'], status: 'active' }]);
    expect(await q("SELECT enabled FROM feature_flags WHERE tenant_id = $1 AND key = 'em.lti'")).toEqual([{ enabled: true }]);
  });

  test('tanpa enableFlag: flag tidak disentuh', async () => {
    await c.query("DELETE FROM feature_flags WHERE tenant_id = $1 AND key = 'em.lti'", [tenantId]);
    await registerLtiTool(c, { slug, ...BASE }, { env: { NODE_ENV: 'production' } });
    expect(await q("SELECT enabled FROM feature_flags WHERE tenant_id = $1 AND key = 'em.lti'")).toEqual([]);
  });

  test('menolak URL non-https di luar development/test, skema selain http(s), isian kosong, tenant tak ada, dan client_id milik tenant lain', async () => {
    const env = { NODE_ENV: 'production' };
    await registerLtiTool(c, { slug, ...BASE }, { env });
    await expect(registerLtiTool(c, { slug, ...BASE, jwksUrl: 'http://em/lti/jwks' }, { env })).rejects.toThrow(/https/);
    // review egm 8 Des: staging etavm2 tidak selalu NODE_ENV=production; https wajib kecuali development/test
    await expect(registerLtiTool(c, { slug, ...BASE, jwksUrl: 'http://em/lti/jwks' }, { env: { NODE_ENV: 'staging' } })).rejects.toThrow(/https/);
    await expect(registerLtiTool(c, { slug, ...BASE, loginUrl: 'javascript:alert(1)' }, { env: { NODE_ENV: 'development' } })).rejects.toThrow(/http/);
    await expect(registerLtiTool(c, { slug, ...BASE, clientId: '' }, { env })).rejects.toThrow(/client-id/);
    await expect(registerLtiTool(c, { slug: 'tidak-ada-x', ...BASE }, { env })).rejects.toThrow(/belum ada/);
    await expect(registerLtiTool(c, { slug: `${slug}b`, ...BASE }, { env })).rejects.toThrow(/tenant lain/);
  });

  test('review egm 8 Des: tool simulasi yang lebih dulu aktif dinonaktifkan supaya peluncuran memakai EliteMentor sungguhan', async () => {
    const s2 = `${slug}s`;
    const { rows: [{ id: t2 }] } = await c.query(`INSERT INTO tenants (slug, name) VALUES ($1, 'Reg LTI sim') RETURNING id`, [s2]);
    try {
      await c.query(`INSERT INTO lti_tools (tenant_id, name, client_id, deployment_id, login_url, launch_url, redirect_uris, jwks_url, status)
        VALUES ($1, 'EliteMentor (simulasi)', $2, 'd', 'http://sim/login', 'http://sim/launch', ARRAY['http://sim/launch'], 'http://sim/jwks', 'active')`, [t2, `sim-${s2}`]);
      const out = await registerLtiTool(c, { slug: s2, ...BASE, clientId: `real-${s2}` }, { env: { NODE_ENV: 'production' } });
      expect(out.disabled).toBe(1);
      expect(await q('SELECT name, status FROM lti_tools WHERE tenant_id = $1 ORDER BY name', [t2])).toEqual([
        { name: 'EliteMentor', status: 'active' }, { name: 'EliteMentor (simulasi)', status: 'disabled' }]);
    } finally {
      await c.query('BEGIN'); await c.query("SET LOCAL ewi.audit_maintenance = 'on'");
      await c.query('DELETE FROM tenants WHERE id = $1', [t2]); await c.query('COMMIT');
    }
  });

  test('review egm 8 Des: client_id baru untuk nama yang sama memperbarui tool itu (rotasi), bukan galat Postgres mentah', async () => {
    const env = { NODE_ENV: 'production' };
    const a = await registerLtiTool(c, { slug, ...BASE }, { env });
    const b = await registerLtiTool(c, { slug, ...BASE, clientId: 'elgos-prod-client-2' }, { env });
    expect(b.toolId).toBe(a.toolId);
    expect(await q('SELECT client_id FROM lti_tools WHERE tenant_id = $1')).toEqual([{ client_id: 'elgos-prod-client-2' }]);
    await registerLtiTool(c, { slug, ...BASE }, { env });
  });

  test('review egm 8 Des: URL dipangkas; flag em.lti dicatat dengan updated_at dan jejak audit', async () => {
    await registerLtiTool(c, { slug, ...BASE, launchUrl: '  https://elitementor.example.test/lti/launch  ', enableFlag: true }, { env: { NODE_ENV: 'production' } });
    expect(await q('SELECT launch_url, redirect_uris FROM lti_tools WHERE tenant_id = $1')).toEqual([{
      launch_url: 'https://elitementor.example.test/lti/launch', redirect_uris: ['https://elitementor.example.test/lti/launch'] }]);
    const [audit] = await q("SELECT action, resource, meta FROM audit_logs WHERE tenant_id = $1 AND resource = 'lti_tool' ORDER BY id DESC LIMIT 1");
    expect(audit).toMatchObject({ action: 'update', resource: 'lti_tool', meta: { via: 'scripts/register-lti-tool.js', clientId: 'elgos-prod-client', flag: 'em.lti' } });
    // code review 8 Des: tampilan audit Admin Tenant membaca baris feature_flag (pola modules/platform/service.js)
    const [flag] = await q("SELECT action, meta FROM audit_logs WHERE tenant_id = $1 AND resource = 'feature_flag' ORDER BY id DESC LIMIT 1");
    expect(flag).toMatchObject({ action: 'update', meta: { via: 'scripts/register-lti-tool.js', key: 'em.lti', to: true } });
  });

  test('bacaArgumen menolak nilai yang kosong atau berupa flag lain', () => {
    expect(() => bacaArgumen(['--tenant', '--client-id', 'x'])).toThrow(/--tenant/);
    expect(() => bacaArgumen(['--tenant'])).toThrow(/--tenant/);
    expect(bacaArgumen(['--tenant', 'demo', '--aktifkan-flag'])).toEqual({ slug: 'demo', enableFlag: true });
  });
});
