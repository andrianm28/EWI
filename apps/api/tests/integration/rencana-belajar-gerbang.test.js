// RV-1.14 PR96-1: Rencana belajar ikut flag module.li (flag saja, tanpa entitlement LI). Data lama tidak dihapus.
// Spek: docs/designs/rv-1-14-profil-flag.md bagian 14
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { makeConfig, sessionSigner } = require('../helpers');

const run = process.env.DATABASE_URL ? describe : describe.skip;

run('Rencana belajar di balik module.li (Postgres)', () => {
  let db; let stores; let config; let tenant; let projectId; let planId; let findingId;
  const u = {}; const tok = {};
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });
  const app = () => createApp({ config, stores });
  const setFlag = (key, enabled) => db.query(
    `INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, :key, :enabled)
     ON CONFLICT (tenant_id, key) DO UPDATE SET enabled = EXCLUDED.enabled`, { replacements: { t: tenant.id, key, enabled } });

  beforeAll(async () => {
    config = makeConfig();
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    stores = createStores(db);
    const tokens = sessionSigner(config, stores.authSessions);
    [[tenant]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Gerbang LI') RETURNING id`, { replacements: { slug: `li-gate-${Date.now()}` } });
    for (const [key, role] of [['hr', 'hr_admin'], ['ani', 'learner']]) {
      const [[row]] = await db.query(
        `INSERT INTO users (tenant_id, email, name, employee_id, role, status) VALUES (:t, :email, :key, :emp, :role, 'active') RETURNING id`,
        { replacements: { t: tenant.id, email: `${key}@li-gate.test`, key, emp: `E-${key}`, role } },
      );
      u[key] = row.id;
      tok[key] = await tokens.sign({ id: row.id, tenantId: tenant.id, role, email: `${key}@li-gate.test` });
    }
    // TNA dijual terpisah: entitlement tna saja, tanpa learning intervention
    await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'tna')`, { replacements: { t: tenant.id } });
    // em.lti dan tna.training_request menyala supaya 403 berasal dari gerbang module.li, bukan flag lain
    for (const key of ['module.tna', 'learner.home', 'em.lti', 'tna.training_request']) await setFlag(key, true);
    await setFlag('module.li', false);
    [[{ id: projectId }]] = await db.query(`INSERT INTO lna_projects (tenant_id, name) VALUES (:t, 'P') RETURNING id`, { replacements: { t: tenant.id } });
    ({ id: planId } = await stores.tna.insertPlanItem(tenant.id, { userId: u.ani, origin: 'hr', status: 'new' }));
    ({ id: findingId } = await stores.tna.insertFinding(tenant.id, { projectId, userId: u.ani, category: 'training', title: 'Temuan ani', reviewStatus: 'approved' }));
  });
  afterAll(async () => { await db.close(); });

  describe('module.li mati', () => {
    it.each([
      ['get', '/api/my/learning-plan', 'ani'],
      ['post', '/api/my/elitementor/launch', 'ani'],
      ['get', '/api/tna/plan-items', 'hr'],
      ['post', '/api/tna/training-requests', 'ani'],
    ])('%s %s menjawab 403 FEATURE_DISABLED', async (method, path, who) => {
      const res = await request(app())[method](path).set(as(who)).send({ note: 'x', linkId: 'x' });
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FEATURE_DISABLED');
      expect(res.body.error.message).toBe('Rencana belajar belum diaktifkan untuk organisasi Anda');
    });

    it('HR tidak bisa membuat rencana dari temuan', async () => {
      const res = await request(app()).post(`/api/tna/findings/${findingId}/plan`).set(as('hr')).send({});
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FEATURE_DISABLED');
      expect((await stores.tna.getFinding(tenant.id, findingId)).status).not.toBe('planned');
    });

    it('Hasil saya tetap terbuka tanpa ringkasan rencana', async () => {
      const res = await request(app()).get('/api/my/results').set(as('ani'));
      expect(res.status).toBe(200);
      expect(res.body.data.plan).toBeNull();
      expect(res.body.data.invitations).toEqual([]);
    });

    it('menu karyawan menandai Rencana belajar nonaktif', async () => {
      const { buildMenu } = require('../../src/core/rbac/menu');
      const li = buildMenu('karyawan', { flags: { 'learner.home': true, 'module.tna': true, 'module.li': false }, submodules: ['tna'] }).find((m) => m.key === 'li');
      expect(li.enabled).toBe(false);
    });
  });

  it('data lama tetap ada dan tampil lagi saat module.li menyala', async () => {
    expect(await stores.tna.getPlanItem(tenant.id, planId)).toBeTruthy();
    await setFlag('module.li', true);
    const plan = await request(app()).get('/api/my/learning-plan').set(as('ani'));
    expect(plan.status).toBe(200);
    expect(plan.body.data.map((p) => p.id)).toContain(planId);
    expect((await request(app()).get('/api/my/results').set(as('ani'))).body.data.plan).toEqual({ total: 1, byStatus: { new: 1 } });
  });
});
