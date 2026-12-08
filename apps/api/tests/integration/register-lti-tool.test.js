// Regresi 8 Des T-03 (keputusan user: UAT 11 Des dan pilot memakai integrasi EliteMentor): daftarkan EliteMentor
// sungguhan sebagai tool LTI satu tenant, termasuk di produksi (seed-lti-demo menolak produksi dan memakai simulator).
const { Client } = require('pg');
const { registerLtiTool } = require('../../scripts/register-lti-tool');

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

  test('menolak URL non-https di produksi, isian kosong, tenant tak ada, dan client_id milik tenant lain', async () => {
    const env = { NODE_ENV: 'production' };
    await expect(registerLtiTool(c, { slug, ...BASE, jwksUrl: 'http://em/lti/jwks' }, { env })).rejects.toThrow(/https/);
    await expect(registerLtiTool(c, { slug, ...BASE, clientId: '' }, { env })).rejects.toThrow(/client-id/);
    await expect(registerLtiTool(c, { slug: 'tidak-ada-x', ...BASE }, { env })).rejects.toThrow(/belum ada/);
    await expect(registerLtiTool(c, { slug: `${slug}b`, ...BASE }, { env })).rejects.toThrow(/tenant lain/);
  });
});
