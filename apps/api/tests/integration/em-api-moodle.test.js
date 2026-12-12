// Spek docs/designs/em-api-moodle-lti.md §7 (ADR 0005): API EliteMentor (organisasi UUID, sinkron tarik, progres ke
// rencana belajar) dan peluncuran course Moodle lewat LTI 1.3. API EliteMentor dan tool Moodle palsu.
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { memoryMailer } = require('../../src/integrations/mailer');
const { sign } = require('../../src/integrations/elitementor/webhook');
const { createEmSync } = require('../../src/modules/ld/em-sync');
const { createEmProgress } = require('../../src/modules/ld/sync');
const { createFlagService } = require('../../src/core/flags');
const { makeConfig, sessionSigner } = require('../helpers');
const { AGS_SCOPES, CLAIM } = require('../../src/modules/lti/domain');

const run = process.env.DATABASE_URL ? describe : describe.skip;
const SECRET = 'rahasia-webhook-em-api';
const ISSUER = 'https://elgos-uji.local';
const BASE = 'https://elgos.test';
const MOODLE = 'https://moodle.uji';
const RES_ID = '5f0c2a1e-1111-4a2b-9c3d-000000000023';
const platformPem = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' });
const toolPair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const toolJwk = { ...toolPair.publicKey.export({ format: 'jwk' }), kid: 'moodle-k1', alg: 'RS256', use: 'sig' };
const MOODLE_JWKS = `${MOODLE}/enrol/lti/jwks.php`;

run('API EliteMentor + course Moodle via LTI (Postgres)', () => {
  let db; let app; let stores; let tenant; let other; let twin; const u = {}; const tok = {}; let org; let planId; let planOther; let emToolId; let moodleClient;
  const fakeApi = { courses: [], pages: [] };
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });
  const flag = (key, enabled, t = tenant.id) => db.query(
    `INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, :key, :enabled) ON CONFLICT (tenant_id, key) DO UPDATE SET enabled = EXCLUDED.enabled`, { replacements: { t, key, enabled } });
  const q = async (sql, r = {}) => (await db.query(sql, { replacements: { t: tenant.id, ...r } }))[0];
  let seq = 0;
  const hook = (event) => {
    const body = JSON.stringify({ id: `em-quiz-${Date.now()}-${seq += 1}`, type: 'learning.progress', organizationId: org.toUpperCase(), occurredAt: new Date(Date.now() - 1000 + seq).toISOString(), ...event });
    const ts = String(Math.floor(Date.now() / 1000));
    return request(app).post('/api/integrations/elitementor/webhook').set('Content-Type', 'application/json').set('X-EM-Timestamp', ts).set('X-EM-Signature', sign(SECRET, ts, body)).send(body);
  };
  const plan = async (id = planId) => (await q('SELECT status FROM lna_training_plan_items WHERE id = :id', { id }))[0].status;
  const completion = async (userId) => (await q(`SELECT cc.status, cc.score::float AS score FROM lna_catalog_completions cc JOIN lna_catalog_items ci ON ci.id = cc.catalog_item_id
                                                   WHERE cc.tenant_id = :t AND cc.user_id = :userId AND ci.external_ref = '23'`, { userId }))[0] || null;
  const fetchImpl = async (url) => {
    if (url !== MOODLE_JWKS) throw new Error(`fetch tak terduga: ${url}`);
    return { ok: true, status: 200, text: async () => JSON.stringify({ keys: [toolJwk] }) };
  };
  const emApi = {
    async listCourses() { return fakeApi.courses; },
    async progressChanges() { return fakeApi.pages.shift() || { items: [], nextCursor: null }; },
  };
  const cookieOf = (res) => (res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');

  beforeAll(async () => {
    const config = makeConfig({ ELITEMENTOR_WEBHOOK_SECRET: SECRET, APP_BASE_URL: BASE, LTI_ISSUER: ISSUER, ELGOS_LTI_PRIVATE_KEY: platformPem });
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    stores = createStores(db);
    app = createApp({ config, stores, mailer: memoryMailer(), ltiFetch: fetchImpl, emApi });
    const tokens = sessionSigner(config, stores.authSessions);
    const slug = `emapi-${Date.now()}`;
    org = crypto.randomUUID();
    [[tenant]] = await db.query(`INSERT INTO tenants (slug, name, elitementor_organization_id) VALUES (:slug, 'EM API uji', :org) RETURNING id`, { replacements: { slug, org } });
    [[other]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Lain') RETURNING id`, { replacements: { slug: `${slug}-x` } });
    for (const [key, role, t] of [['hr', 'hr_admin', tenant.id], ['adm', 'tenant_admin', tenant.id], ['ani', 'learner', tenant.id], ['beni', 'learner', tenant.id], ['xl', 'learner', other.id]]) {
      const [[row]] = await db.query(`INSERT INTO users (tenant_id, email, name, role, status) VALUES (:t, :email, :name, :role, 'active') RETURNING id`,
        { replacements: { t, email: `${key}@emapi.test`, name: `Nama ${key}`, role } });
      u[key] = row.id;
      tok[key] = await tokens.sign({ id: row.id, tenantId: t, role, email: `${key}@emapi.test` });
    }
    for (const t of [tenant.id, other.id]) {
      await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')`, { replacements: { t } });
      for (const k of ['module.tna', 'module.ld', 'learner.home', 'admin.tenant']) await flag(k, true, t);
    }
    // katalog: satu baris impor berkas lama (moodle) dengan ref yang sama, satu course yang nanti hilang dari LMS
    await q(`INSERT INTO lna_catalog_items (tenant_id, source, external_ref, title) VALUES (:t, 'moodle', '23', 'SD Basic (impor)'), (:t, 'moodle', 'IMP-1', 'Impor saja')`);
    [[{ id: planId }]] = await db.query(`INSERT INTO lna_training_plan_items (tenant_id, user_id, origin, status, program_tier, catalog_source, catalog_item_ref, catalog_item_title)
      VALUES (:t, :u, 'hr', 'new', 'basic', 'elitementor', '23', 'Service Delivery - Basic') RETURNING id`, { replacements: { t: tenant.id, u: u.ani } });
    [[{ id: planOther }]] = await db.query(`INSERT INTO lna_training_plan_items (tenant_id, user_id, origin, status, program_tier, catalog_source, catalog_item_ref, catalog_item_title)
      VALUES (:t, :u, 'hr', 'new', 'basic', 'elitementor', '23', 'Service Delivery - Basic') RETURNING id`, { replacements: { t: tenant.id, u: u.beni } });
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id IN (:ids)', { replacements: { ids: [tenant.id, other.id, twin && twin.id].filter(Boolean) }, transaction });
    });
    await db.close();
  });

  describe('sinkron tarik dan webhook', () => {
    const sync = () => createEmSync({ stores, flags: createFlagService(stores.flags), entitlements: { has: async () => true }, api: emApi,
      progress: createEmProgress({ stores, flags: createFlagService(stores.flags), entitlements: { has: async () => true } }) }).syncTenant(tenant.id);

    test('flag em.api_sync mati = dilewati', async () => {
      expect(await sync()).toEqual({ skipped: 'disabled' });
    });

    test('katalog: course LMS masuk sebagai sumber elitementor; impor berkas tidak disentuh; hilang = lms_missing_since, active milik HR', async () => {
      await flag('em.api_sync', true);
      fakeApi.courses = [{ ref: '23', title: 'Service Delivery - Basic', lmsUrl: `${MOODLE}/course/view.php?id=23`, visibleModules: 10 }, { ref: '24', title: 'Lama', lmsUrl: null }];
      expect((await sync()).catalog).toEqual({ upserted: 2, missing: 0 });
      await q("UPDATE lna_catalog_items SET active = false WHERE tenant_id = :t AND source = 'elitementor' AND external_ref = '24'");
      fakeApi.courses = [{ ref: '23', title: 'Service Delivery - Basic v2', lmsUrl: `${MOODLE}/course/view.php?id=23` }];
      expect((await sync()).catalog).toEqual({ upserted: 1, missing: 1 });
      const rows = await q("SELECT source, external_ref AS ref, title, active, lms_missing_since IS NOT NULL AS missing FROM lna_catalog_items WHERE tenant_id = :t ORDER BY source, external_ref");
      expect(rows).toEqual([
        { source: 'elitementor', ref: '23', title: 'Service Delivery - Basic v2', active: true, missing: false },
        { source: 'elitementor', ref: '24', title: 'Lama', active: false, missing: true },
        { source: 'moodle', ref: '23', title: 'SD Basic (impor)', active: true, missing: false },
        { source: 'moodle', ref: 'IMP-1', title: 'Impor saja', active: true, missing: false },
      ]);
      // daftar kosong dianggap galat LMS: tidak ada yang ditandai hilang
      fakeApi.courses = [];
      expect((await sync()).catalog).toEqual({ upserted: 0, missing: 0 });
      expect((await q("SELECT count(*)::int AS n FROM lna_catalog_items WHERE tenant_id = :t AND lms_missing_since IS NOT NULL"))[0].n).toBe(1);
    });

    test('webhook dengan organisasi UUID (huruf besar) memajukan rencana belajar dan hasil course', async () => {
      await flag('em.webhook_sync', true);
      const res = await hook({ course: { ref: '23', title: 'Service Delivery - Basic' }, user: { email: 'ANI@emapi.test', elitementorUserId: null, lmsUserId: '9' }, progressPct: 50, status: 'in_progress', score: null, passed: null });
      expect(res.status).toBe(202);
      expect(await plan()).toBe('in_progress');
      expect(await completion(u.ani)).toEqual({ status: 'in_progress', score: null });
      // gagal (< 70): rencana tetap berjalan
      await hook({ course: { ref: '23' }, user: { email: 'ani@emapi.test', elitementorUserId: null }, progressPct: 100, status: 'failed', score: 60 });
      expect(await plan()).toBe('in_progress');
      expect(await completion(u.ani)).toEqual({ status: 'failed', score: 60 });
      await hook({ course: { ref: '23' }, user: { email: 'ani@emapi.test', elitementorUserId: null }, progressPct: 100, status: 'completed', score: 82 });
      expect(await plan()).toBe('completed');
      expect(await completion(u.ani)).toEqual({ status: 'passed', score: 82 });
      // lulus tidak turun, rencana tidak mundur
      await hook({ course: { ref: '23' }, user: { email: 'ani@emapi.test', elitementorUserId: null }, progressPct: 40, status: 'in_progress' });
      expect(await plan()).toBe('completed');
      expect((await completion(u.ani)).status).toBe('passed');
      // judul pelatihan LD tidak menjadi id course
      expect((await q("SELECT title FROM ld_trainings WHERE tenant_id = :t AND external_ref = '23'"))[0].title).toBe('Service Delivery - Basic');
    });

    test('hanya tna aktif: rencana tetap maju tanpa Learning Delivery', async () => {
      await flag('module.ld', false);
      await hook({ course: { ref: '23' }, user: { email: 'beni@emapi.test', elitementorUserId: null }, progressPct: 30, status: 'in_progress' });
      expect(await plan(planOther)).toBe('in_progress');
      await flag('module.ld', true);
    });

    test('tarik progres: kursor disimpan, null tidak ditulis, duplikat dibuang, email tak dikenal dihitung', async () => {
      const at = new Date(Date.now() - 500).toISOString();
      const items = [{ courseRef: '23', email: 'beni@emapi.test', progressPct: 100, status: 'completed', passed: true, score: 90, lastActivityAt: at },
        { courseRef: '23', email: 'asing@lain.test', progressPct: 10, status: 'in_progress', lastActivityAt: at },
        { courseRef: '23', email: 'ani@emapi.test', status: 'not_started', lastActivityAt: null }];
      fakeApi.pages = [{ items, nextCursor: 'k1' }, { items: [], nextCursor: null }];
      const out = await sync();
      expect(out.progress).toMatchObject({ applied: 2, skipped: 1, userNotFound: 1 });
      expect(await plan(planOther)).toBe('completed');
      expect((await q('SELECT progress_cursor AS c, locked_until FROM em_sync_state WHERE tenant_id = :t'))[0]).toEqual({ c: 'k1', locked_until: null });
      fakeApi.pages = [{ items, nextCursor: null }];
      expect((await sync()).progress).toMatchObject({ applied: 0, duplicate: 2 });
      expect((await q('SELECT progress_cursor AS c FROM em_sync_state WHERE tenant_id = :t'))[0].c).toBe('k1');
      const [ev] = await q("SELECT event_id FROM ld_sync_events WHERE tenant_id = :t AND event_id LIKE 'em-pull:%' LIMIT 1");
      expect(ev.event_id).not.toMatch(/@/);
    });

    test('sedang berjalan = dilewati; organisasi ambigu = dilewati (webhook juga menolak)', async () => {
      await q("UPDATE em_sync_state SET locked_until = now() + interval '5 minutes' WHERE tenant_id = :t");
      expect(await sync()).toEqual({ skipped: 'running' });
      await q('UPDATE em_sync_state SET locked_until = NULL WHERE tenant_id = :t');
      [[twin]] = await db.query(`INSERT INTO tenants (slug, name, elitementor_organization_id) VALUES (:slug, 'Kembar', :org) RETURNING id`, { replacements: { slug: `twin-${Date.now()}`, org } });
      expect(await sync()).toEqual({ skipped: 'tenant_ambiguous' });
      await db.query("UPDATE tenants SET status = 'suspended' WHERE id = :id", { replacements: { id: twin.id } });
    });

    test('Sinkron sekarang: admin tenant, tenant sendiri; 409 saat berjalan', async () => {
      const path = '/api/tenant-admin/integrations/elitementor/sync';
      expect((await request(app).post(path).set(as('ani'))).status).toBe(403);
      fakeApi.courses = [{ ref: '23', title: 'Service Delivery - Basic' }];
      const ok = await request(app).post(path).set(as('adm'));
      expect(ok.status).toBe(200);
      expect(ok.body.data).toMatchObject({ catalog: { upserted: 1 }, progress: { applied: 0 } });
      await q("UPDATE em_sync_state SET locked_until = now() + interval '5 minutes' WHERE tenant_id = :t");
      expect((await request(app).post(path).set(as('adm'))).status).toBe(409);
      await q('UPDATE em_sync_state SET locked_until = NULL WHERE tenant_id = :t');
    });
  });

  describe('peluncuran course Moodle (lms.lti)', () => {
    async function launch(who, planItemId, { cookie } = {}) {
      const start = await request(app).post('/api/my/lms/launch').set(as(who)).send({ planItemId });
      if (start.status !== 200) return { start };
      const login = new URL(start.body.data.url);
      const params = {
        scope: 'openid', response_type: 'id_token', response_mode: 'form_post', prompt: 'none',
        client_id: login.searchParams.get('client_id'), redirect_uri: `${MOODLE}/enrol/lti/launch.php`,
        login_hint: login.searchParams.get('login_hint'), lti_message_hint: login.searchParams.get('lti_message_hint'), state: 'st', nonce: `n-${Math.random()}`,
      };
      const res = await request(app).get('/api/lti/authorize').query(params).set('Cookie', cookie ?? cookieOf(start));
      const m = /name="id_token" value="([^"]+)"/.exec(res.text || '');
      return { start, login, res, idToken: m && m[1] };
    }

    beforeAll(async () => {
      moodleClient = `moodle-${Date.now()}`;
      await q(`INSERT INTO lti_tools (tenant_id, name, client_id, deployment_id, login_url, launch_url, redirect_uris, jwks_url, target)
        VALUES (:t, 'Moodle', :cid, '1', :login, :launch, ARRAY[:launch], :jwks, 'moodle')`,
      { cid: moodleClient, login: `${MOODLE}/enrol/lti/login.php`, launch: `${MOODLE}/enrol/lti/launch.php`, jwks: MOODLE_JWKS });
      [{ id: emToolId }] = await q(`INSERT INTO lti_tools (tenant_id, name, client_id, deployment_id, login_url, launch_url, redirect_uris, jwks_url)
        VALUES (:t, 'EliteMentor', :cid, 'd', '/em-sim/lti/login', '/em-sim/lti/launch', ARRAY['/em-sim/lti/launch'], '/em-sim/keys') RETURNING id`, { cid: `em-${Date.now()}` });
      await q("UPDATE lna_training_plan_items SET status = 'new' WHERE id = :id", { id: planId });
    });

    test('flag lms.lti mati: tidak ada tombol, launch 403', async () => {
      const res = await request(app).get('/api/my/learning-plan').set(as('ani'));
      expect(res.status).toBe(200);
      expect(res.body.data.find((c) => c.id === planId).lms).toBeNull();
      expect((await request(app).post('/api/my/lms/launch').set(as('ani')).send({ planItemId: planId })).status).toBe(403);
    });

    test('tanpa UUID resource Moodle: tidak ada tombol, launch 404', async () => {
      await flag('lms.lti', true);
      expect((await request(app).get('/api/my/learning-plan').set(as('ani'))).body.data.find((c) => c.id === planId).lms).toBeNull();
      expect((await request(app).post('/api/my/lms/launch').set(as('ani')).send({ planItemId: planId })).status).toBe(404);
    });

    test('tombol Moodle; tombol EliteMentor rencana disembunyikan selama lms.lti menyala', async () => {
      await q("UPDATE lna_catalog_items SET lti_resource_id = :r WHERE tenant_id = :t AND source = 'elitementor' AND external_ref = '23'", { r: RES_ID });
      await flag('em.lti', true);
      await stores.lti.ensurePlanItemLink(tenant.id, { toolId: emToolId, planItemId: planId, userId: u.ani, courseRef: '23', title: 'SD' });
      const card = (await request(app).get('/api/my/learning-plan').set(as('ani'))).body.data.find((c) => c.id === planId);
      expect(card.lms).toEqual({ planItemId: planId, label: 'Buka course di Moodle' });
      expect(card.lti).toBeNull();
    });

    test('rotasi tool EliteMentor: kartu memakai link tool aktif, bukan link tool lama (review diff D1)', async () => {
      await flag('lms.lti', false);
      const [{ id: newEm }] = await q(`INSERT INTO lti_tools (tenant_id, name, client_id, deployment_id, login_url, launch_url, redirect_uris, jwks_url)
        VALUES (:t, 'EliteMentor 2', :cid, 'd', '/em-sim/lti/login', '/em-sim/lti/launch', ARRAY['/em-sim/lti/launch'], '/em-sim/keys') RETURNING id`, { cid: `em2-${Date.now()}` });
      const fresh = await stores.lti.ensurePlanItemLink(tenant.id, { toolId: newEm, planItemId: planId, userId: u.ani, courseRef: '23', title: 'SD' });
      await q("UPDATE lti_tools SET status = 'disabled' WHERE id = :id", { id: emToolId });
      await q("UPDATE lti_resource_links SET created_at = now() + interval '1 hour' WHERE tool_id = :id AND plan_item_id = :p", { id: emToolId, p: planId });
      const card = (await request(app).get('/api/my/learning-plan').set(as('ani'))).body.data.find((c) => c.id === planId);
      expect(card.lti && card.lti.linkId).toBe(fresh.id);
      await q("DELETE FROM lti_resource_links WHERE tool_id = :id", { id: newEm });
      await q("DELETE FROM lti_tools WHERE id = :id", { id: newEm });
      await q("UPDATE lti_tools SET status = 'active' WHERE id = :id", { id: emToolId });
      await flag('lms.lti', true);
    });

    test('launch → authorize → id_token dengan custom.id resource Moodle; link EliteMentor lama tetap terpisah', async () => {
      const { start, login, res, idToken } = await launch('ani', planId);
      expect(start.status).toBe(200);
      expect(login.origin + login.pathname).toBe(`${MOODLE}/enrol/lti/login.php`);
      expect(login.searchParams.get('target_link_uri')).toBe(`${MOODLE}/enrol/lti/launch.php`);
      expect(res.status).toBe(200);
      expect(res.text).toMatch(/Membuka Moodle/);
      expect(res.headers['content-security-policy']).toMatch(`form-action ${MOODLE}`);
      const claims = jwt.decode(idToken);
      expect(claims[CLAIM.custom]).toEqual({ id: RES_ID });
      expect(claims).toMatchObject({ aud: moodleClient, email: 'ani@emapi.test', name: 'Nama ani' });
      const links = await q('SELECT t.target, l.resource_id FROM lti_resource_links l JOIN lti_tools t ON t.id = l.tool_id WHERE l.plan_item_id = :p ORDER BY t.target', { p: planId });
      expect(links).toEqual([{ target: 'elitementor', resource_id: null }, { target: 'moodle', resource_id: RES_ID }]);
      // rute EliteMentor menolak link Moodle
      const moodleLink = (await q("SELECT l.id FROM lti_resource_links l JOIN lti_tools t ON t.id = l.tool_id AND t.target = 'moodle' WHERE l.plan_item_id = :p", { p: planId }))[0].id;
      expect((await request(app).post('/api/my/elitementor/launch').set(as('ani')).send({ linkId: moodleLink })).status).toBe(404);
    });

    test('rencana orang lain atau id asal: 404/400; tenant lain tidak bisa', async () => {
      expect((await request(app).post('/api/my/lms/launch').set(as('beni')).send({ planItemId: planId })).status).toBe(404);
      expect((await request(app).post('/api/my/lms/launch').set(as('ani')).send({ planItemId: 'bukan-uuid' })).status).toBe(400);
      expect((await request(app).post('/api/my/lms/launch').set(as('xl')).send({ planItemId: planId })).status).toBe(403);
    });

    test('flag lms.lti dimatikan di tengah: authorize gagal', async () => {
      const start = await request(app).post('/api/my/lms/launch').set(as('ani')).send({ planItemId: planId });
      await flag('lms.lti', false);
      const login = new URL(start.body.data.url);
      const res = await request(app).get('/api/lti/authorize').query({
        scope: 'openid', response_type: 'id_token', response_mode: 'form_post', client_id: login.searchParams.get('client_id'), redirect_uri: `${MOODLE}/enrol/lti/launch.php`,
        login_hint: login.searchParams.get('login_hint'), lti_message_hint: login.searchParams.get('lti_message_hint'), state: 's', nonce: 'n',
      }).set('Cookie', cookieOf(start));
      expect(res.status).toBe(400);
      expect(res.text).toMatch(/Moodle/);
      await flag('lms.lti', true);
    });

    test('nilai Moodle lewat AGS hanya dicatat: rencana dan Learning Delivery tidak berubah', async () => {
      await q("UPDATE lna_training_plan_items SET status = 'new' WHERE id = :id", { id: planId });
      const { idToken } = await launch('ani', planId);
      const claims = jwt.decode(idToken);
      const assertion = jwt.sign({ iss: moodleClient, sub: moodleClient, aud: ISSUER, jti: crypto.randomUUID() }, toolPair.privateKey, { algorithm: 'RS256', keyid: 'moodle-k1', expiresIn: 300 });
      const tokRes = await request(app).post('/api/lti/token').type('form').send({
        grant_type: 'client_credentials', client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer', client_assertion: assertion, scope: AGS_SCOPES.score,
      });
      expect(tokRes.status).toBe(200);
      const lineitem = claims[CLAIM.agsEndpoint].lineitem.replace(BASE, '');
      const res = await request(app).post(`${lineitem}/scores`).set('Authorization', `Bearer ${tokRes.body.access_token}`)
        .set('Content-Type', 'application/vnd.ims.lis.v1.score+json')
        .send(JSON.stringify({ userId: claims.sub, scoreGiven: 9, scoreMaximum: 10, activityProgress: 'Completed', gradingProgress: 'FullyGraded', timestamp: new Date().toISOString() }));
      expect(res.status).toBe(204);
      expect(await plan()).toBe('new');
      const [a] = await q("SELECT meta FROM audit_logs WHERE tenant_id = :t AND resource = 'lti.score' ORDER BY id DESC LIMIT 1");
      expect(a.meta).toMatchObject({ kind: 'moodle_grade', score: 90 });
    });
  });
});
