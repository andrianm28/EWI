// Kompetensi Pareto (spek docs/designs/pareto-wawancara-kompetensi.md): daftar Pareto per jabatan, wawancara tier
// pareto, penugasan modul Pareto, temuan di luar Pareto, promosi. Jalan hanya bila DATABASE_URL di-set.
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { createStubProvider } = require('../../src/ai/stub-provider');
const { makeConfig, sessionSigner } = require('../helpers');

const run = process.env.DATABASE_URL ? describe : describe.skip;

run('Kompetensi Pareto (Postgres)', () => {
  let db; let app; let tenant; let other; const u = {}; const tok = {};
  const stub = createStubProvider();
  const calls = [];
  const ai = {
    ...stub,
    async dnaQuestion(args) { calls.push({ op: 'question', args }); return stub.dnaQuestion(args); },
    async summarizeDna(args) { calls.push({ op: 'summary', args }); return stub.summarizeDna(args); },
  };
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });
  const get = (path, who) => request(app).get(`/api/dna${path}`).set(as(who));
  const send = (method, path, body, who) => request(app)[method](`/api/dna${path}`).set(as(who)).send(body);
  const flag = async (key, enabled = true, t = tenant.id) => db.query(
    `INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, :key, :enabled)
     ON CONFLICT (tenant_id, key) DO UPDATE SET enabled = EXCLUDED.enabled`, { replacements: { t, key, enabled } });
  let role; let role2; const c = {};

  beforeAll(async () => {
    const config = makeConfig();
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    const stores = createStores(db);
    app = createApp({ config, stores, ai });
    const tokens = sessionSigner(config, stores.authSessions);
    const slug = `pareto-${Date.now()}`;
    [[tenant]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Pareto') RETURNING id`, { replacements: { slug } });
    [[other]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Lain') RETURNING id`, { replacements: { slug: `${slug}-x` } });
    const add = async (key, r, { t = tenant.id, sup = null } = {}) => {
      const [[row]] = await db.query(
        `INSERT INTO users (tenant_id, email, name, employee_id, role, status, supervisor_id)
         VALUES (:t, :email, :name, :emp, :role, 'active', :sup) RETURNING id`,
        { replacements: { t, email: `${key}@pareto.test`, name: `Nama ${key}`, emp: `E-${key}`, role: r, sup } });
      u[key] = row.id;
      tok[key] = await tokens.sign({ id: row.id, tenantId: t, role: r, email: `${key}@pareto.test` });
    };
    await add('hr', 'hr_admin');
    await add('spv', 'supervisor');
    await add('spv2', 'supervisor');
    await add('ani', 'learner', { sup: u.spv });
    await add('budi', 'learner', { sup: u.spv });
    await add('dedi', 'learner', { sup: u.spv2 });
    await add('luar', 'hr_admin', { t: other.id });
    for (const t of [tenant.id, other.id]) {
      await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'dna')`, { replacements: { t } });
      for (const key of ['module.dna', 'dna.development']) await flag(key, true, t);
    }
    role = (await send('post', '/job-roles', { name: 'Service Desk L1' }, 'hr')).body.data;
    role2 = (await send('post', '/job-roles', { name: 'Network Engineer' }, 'hr')).body.data;
    const bulk = await send('post', '/competencies/bulk', { items: [
      { kind: 'job', jobRoleId: role.id, name: 'Fondasi layanan', code: 'ST-B1', programTier: 'basic', requiredScore: 3 },
      { kind: 'job', jobRoleId: role.id, name: 'Penanganan insiden', code: 'ST-B2', programTier: 'basic', requiredScore: 3 },
      { kind: 'job', jobRoleId: role.id, name: 'Root cause analysis', code: 'ST-A1', programTier: 'advanced', requiredScore: 3 },
      { kind: 'job', jobRoleId: role.id, name: 'Dokumentasi tiket', code: 'ST-X1' },
      { kind: 'job', jobRoleId: role2.id, name: 'Routing', code: 'NE-01', programTier: 'basic' },
    ] }, 'hr');
    expect(bulk.status).toBe(201);
    for (const row of bulk.body.data) c[row.code] = row;
    for (const key of ['ani', 'budi', 'dedi']) await send('put', `/employees/${u[key]}/position`, { jobRoleId: role.id }, 'hr');
    await send('post', `/job-roles/${role.id}/dictionary/approve`, {}, 'hr');
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id IN (:ids)', { replacements: { ids: [tenant.id, other.id] }, transaction });
    });
    await db.close();
  });

  const paretoPath = (id = role.id) => `/job-roles/${id}/pareto`;

  describe('daftar Pareto (§6.1)', () => {
    it('flag dna.pareto mati: 403 FEATURE_DISABLED', async () => {
      const r = await get(paretoPath(), 'hr');
      expect(r.status).toBe(403);
      expect(r.body.error.code).toBe('FEATURE_DISABLED');
      expect((await send('put', paretoPath(), { competencyIds: [] }, 'hr')).status).toBe(403);
      await flag('dna.pareto');
      await flag('dna.pareto', true, other.id);
    });

    it('belum diatur: daftar kosong', async () => {
      const r = await get(paretoPath(), 'hr');
      expect(r.status).toBe(200);
      expect(r.body.data).toEqual([]);
    });

    it('HR menyimpan daftar; urutan body = peringkat', async () => {
      const r = await send('put', paretoPath(), { competencyIds: [c['ST-B2'].id, c['ST-B1'].id] }, 'hr');
      expect(r.status).toBe(200);
      expect(r.body.data).toEqual([
        { competencyId: c['ST-B2'].id, code: 'ST-B2', name: 'Penanganan insiden', programTier: 'basic', requiredScore: 3, rank: 1 },
        { competencyId: c['ST-B1'].id, code: 'ST-B1', name: 'Fondasi layanan', programTier: 'basic', requiredScore: 3, rank: 2 },
      ]);
      const back = await get(paretoPath(), 'spv');
      expect(back.status).toBe(200);
      expect(back.body.data.map((x) => x.code)).toEqual(['ST-B2', 'ST-B1']);
    });

    it('menyimpan ulang menggantikan seluruh daftar', async () => {
      const r = await send('put', paretoPath(), { competencyIds: [c['ST-B1'].id, c['ST-A1'].id, c['ST-B2'].id] }, 'hr');
      expect(r.status).toBe(200);
      expect(r.body.data.map((x) => [x.code, x.rank])).toEqual([['ST-B1', 1], ['ST-A1', 2], ['ST-B2', 3]]);
    });

    it('hanya HR yang boleh mengubah; karyawan tidak boleh membaca', async () => {
      const put = await send('put', paretoPath(), { competencyIds: [] }, 'spv');
      expect(put.status).toBe(403);
      expect(put.body.error.code).toBe('ROLE_FORBIDDEN');
      expect((await get(paretoPath(), 'ani')).status).toBe(403);
    });

    it.each([
      ['kompetensi jabatan lain', () => [c['NE-01'].id]],
      ['tanpa Level Program', () => [c['ST-X1'].id]],
      ['duplikat', () => [c['ST-B1'].id, c['ST-B1'].id]],
      ['lebih dari sepuluh', () => Array(11).fill(c['ST-B1'].id)],
      ['bukan daftar', () => 'x'],
      ['bukan id', () => ['bukan-uuid']],
    ])('400 untuk %s', async (_label, ids) => {
      const r = await send('put', paretoPath(), { competencyIds: ids() }, 'hr');
      expect(r.status).toBe(400);
    });

    it('jabatan tenant lain atau bukan UUID: 404', async () => {
      expect((await get(paretoPath(role.id), 'luar')).status).toBe(404);
      expect((await get(paretoPath('x'), 'hr')).status).toBe(404);
    });

    it('mengosongkan daftar', async () => {
      const r = await send('put', paretoPath(), { competencyIds: [] }, 'hr');
      expect(r.status).toBe(200);
      expect(r.body.data).toEqual([]);
      await send('put', paretoPath(), { competencyIds: [c['ST-B1'].id, c['ST-B2'].id] }, 'hr');
    });
  });
});
