// EM-LTI (Postgres): ELGOS sebagai LTI 1.3 Platform. Spek docs/designs/em-lti-platform.md §9.
// Tool palsu di test: kunci RSA sendiri, JWKS lewat fetch palsu. Alur: launch -> authorize -> id_token -> token AGS -> skor.
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { memoryMailer } = require('../../src/integrations/mailer');
const { makeConfig, sessionSigner } = require('../helpers');
const { AGS_SCOPES, CLAIM } = require('../../src/modules/lti/domain');

const run = process.env.DATABASE_URL ? describe : describe.skip;
const ISSUER = 'https://elgos-uji.local';
const BASE = 'https://elgos.test';
const platformPem = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' });
const toolPair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const toolJwk = { ...toolPair.publicKey.export({ format: 'jwk' }), kid: 'tool-k1', alg: 'RS256', use: 'sig' };
const TOOL_JWKS = 'http://em-sim.internal/lti/keys';

run('LTI 1.3 Platform (Postgres)', () => {
  let db; let app; let stores; let tenant; let other; const u = {}; const tok = {}; let clientId; let otherClientId; let planId; let trainingId;
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });
  const flag = (key, enabled, t = tenant.id) => db.query(
    `INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, :key, :enabled) ON CONFLICT (tenant_id, key) DO UPDATE SET enabled = EXCLUDED.enabled`, { replacements: { t, key, enabled } });
  const fetchImpl = async (url) => {
    if (url !== TOOL_JWKS) throw new Error(`fetch tak terduga: ${url}`);
    return { ok: true, status: 200, text: async () => JSON.stringify({ keys: [toolJwk] }) };
  };
  const cookieOf = (res) => (res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');

  /** Jalankan launch + authorize; return { res, params, cookie, idToken }. */
  async function launch(who, linkId, { mutate = (p) => p, cookie } = {}) {
    const start = await request(app).post('/api/my/elitementor/launch').set(as(who)).send({ linkId });
    if (start.status !== 200) return { start };
    const login = new URL(start.body.data.url);
    const params = mutate({
      scope: 'openid', response_type: 'id_token', response_mode: 'form_post', prompt: 'none',
      client_id: login.searchParams.get('client_id'), redirect_uri: `${BASE}/em-sim/lti/launch`,
      login_hint: login.searchParams.get('login_hint'), lti_message_hint: login.searchParams.get('lti_message_hint'), state: 'st-1', nonce: `n-${Math.random()}`,
    });
    const res = await request(app).get('/api/lti/authorize').query(params).set('Cookie', cookie ? cookie(cookieOf(start)) : cookieOf(start));
    const m = /name="id_token" value="([^"]+)"/.exec(res.text || '');
    return { start, login, params, res, cookie: cookieOf(start), idToken: m && m[1] };
  }
  async function agsToken({ scope = `${AGS_SCOPES.score} ${AGS_SCOPES.lineitemRead}`, jti = crypto.randomUUID(), cid = clientId, aud = ISSUER, expiresIn = 300 } = {}) {
    const assertion = jwt.sign({ iss: cid, sub: cid, aud, jti }, toolPair.privateKey, { algorithm: 'RS256', keyid: 'tool-k1', expiresIn });
    return request(app).post('/api/lti/token').type('form').send({
      grant_type: 'client_credentials', client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer', client_assertion: assertion, scope,
    });
  }
  const score = (linkId, token, body) => request(app).post(`/api/lti/ags/links/${linkId}/lineitem/scores`).set('Authorization', `Bearer ${token}`)
    .set('Content-Type', 'application/vnd.ims.lis.v1.score+json').send(JSON.stringify({ timestamp: new Date().toISOString(), ...body }));

  beforeAll(async () => {
    const config = makeConfig({ APP_BASE_URL: BASE, LTI_ISSUER: ISSUER, ELGOS_LTI_PRIVATE_KEY: platformPem });
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    stores = createStores(db);
    app = createApp({ config, stores, mailer: memoryMailer(), ltiFetch: fetchImpl });
    const tokens = sessionSigner(config, stores.authSessions);
    const slug = `lti-${Date.now()}`;
    [[tenant]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'LTI uji') RETURNING id`, { replacements: { slug } });
    [[other]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Lain') RETURNING id`, { replacements: { slug: `${slug}-x` } });
    for (const [key, role, t] of [['hr', 'hr_admin', tenant.id], ['ani', 'learner', tenant.id], ['beni', 'learner', tenant.id], ['xl', 'learner', other.id]]) {
      const [[row]] = await db.query(`INSERT INTO users (tenant_id, email, name, role, status) VALUES (:t, :email, :name, :role, 'active') RETURNING id`,
        { replacements: { t, email: `${key}@lti.test`, name: `Nama ${key}`, role } });
      u[key] = row.id;
      tok[key] = await tokens.sign({ id: row.id, tenantId: t, role, email: `${key}@lti.test` });
    }
    for (const t of [tenant.id, other.id]) {
      await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')`, { replacements: { t } });
      for (const k of ['module.tna', 'module.li', 'module.ld', 'learner.home', 'em.lti', 'tna.review_workspace']) await flag(k, true, t);
    }
    clientId = `em-${slug}`; otherClientId = `em-${slug}-x`;
    for (const [t, cid] of [[tenant.id, clientId], [other.id, otherClientId]]) {
      await db.query(`INSERT INTO lti_tools (tenant_id, name, client_id, deployment_id, login_url, launch_url, redirect_uris, jwks_url)
        VALUES (:t, 'EliteMentor (simulasi)', :cid, 'dep-1', '/em-sim/lti/login', '/em-sim/lti/launch', ARRAY['/em-sim/lti/launch'], :jwks)`, { replacements: { t, cid, jwks: TOOL_JWKS } });
    }
    [[{ id: planId }]] = await db.query(`INSERT INTO lna_training_plan_items (tenant_id, user_id, origin, status, program_tier, catalog_source, catalog_item_ref, catalog_item_title)
      VALUES (:t, :u, 'hr', 'new', 'basic', 'elitementor', 'SD-B1', 'Root Cause Analysis') RETURNING id`, { replacements: { t: tenant.id, u: u.ani } });
    [[{ id: trainingId }]] = await db.query(`INSERT INTO ld_trainings (tenant_id, title, mode, source, status, starts_on, ends_on, assessment_mode, assessment_ref, session_count)
      VALUES (:t, 'Workshop IaC', 'offline', 'manual', 'scheduled', current_date, current_date, 'elitementor', 'IAC-1512', 1) RETURNING id`, { replacements: { t: tenant.id } });
    await db.query(`INSERT INTO ld_participants (tenant_id, training_id, user_id) VALUES (:t, :tr, :u)`, { replacements: { t: tenant.id, tr: trainingId, u: u.ani } });
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id IN (:ids)', { replacements: { ids: [tenant.id, other.id] }, transaction });
    });
    await db.close();
  });

  const s = {};

  test('JWKS publik platform', async () => {
    const res = await request(app).get('/api/lti/jwks');
    expect(res.status).toBe(200);
    expect(res.body.keys[0]).toMatchObject({ kty: 'RSA', alg: 'RS256', use: 'sig' });
    expect(res.body.keys[0].d).toBeUndefined();
    s.jwk = res.body.keys[0];
  });

  test('HR menugaskan di EliteMentor (mode LTI): link dibuat, idempoten, tanpa adapter REST', async () => {
    const res = await request(app).post(`/api/tna/plan-items/${planId}/assign`).set(as('hr'));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ assignmentStatus: 'sent' });
    const [links] = await db.query('SELECT id, kind, user_id, course_ref FROM lti_resource_links WHERE tenant_id = :t AND plan_item_id = :p', { replacements: { t: tenant.id, p: planId } });
    expect(links).toEqual([expect.objectContaining({ kind: 'plan_item', user_id: u.ani, course_ref: 'SD-B1' })]);
    expect(res.body.data.assignmentRef).toBe(links[0].id);
    s.link = links[0].id;
    expect((await request(app).post(`/api/tna/plan-items/${planId}/assign`).set(as('hr'))).status).toBe(200);
    const [again] = await db.query('SELECT count(*)::int AS n FROM lti_resource_links WHERE plan_item_id = :p', { replacements: { p: planId } });
    expect(again[0].n).toBe(1);
  });

  test('link offline dibuat lewat store; rencana belajar memuat tombol EliteMentor dan kartu offline', async () => {
    s.offline = (await stores.lti.ensureTrainingLink(tenant.id, { trainingId, createdBy: u.hr })).id;
    expect((await stores.lti.ensureTrainingLink(tenant.id, { trainingId, createdBy: u.hr })).id).toBe(s.offline);
    const res = await request(app).get('/api/my/learning-plan').set(as('ani'));
    expect(res.status).toBe(200);
    const online = res.body.data.find((c) => c.id === planId);
    expect(online.lti).toEqual({ linkId: s.link, label: 'Belajar dengan EliteMentor' });
    const off = res.body.data.find((c) => c.lti && c.lti.linkId === s.offline);
    expect(off).toMatchObject({ title: 'Workshop IaC', mode: 'Offline', code: 'IAC-1512', lti: { label: 'Ujian di EliteMentor' } });
    const beni = await request(app).get('/api/my/learning-plan').set(as('beni'));
    expect(beni.body.data).toEqual([]);
  });

  test('peluncuran online: URL login tool, authorize mem-POST id_token yang valid', async () => {
    const { start, login, res, idToken, params } = await launch('ani', s.link);
    expect(start.status).toBe(200);
    expect(login.origin + login.pathname).toBe(`${BASE}/em-sim/lti/login`);
    expect(login.searchParams.get('iss')).toBe(ISSUER);
    expect(start.headers['set-cookie'][0]).toMatch(/^elgos_lti_[0-9a-f]{16}=.+HttpOnly.+SameSite=Lax/i);
    expect(res.status).toBe(200);
    expect(res.headers['content-security-policy']).toBe(`default-src 'none'; script-src 'nonce-${/nonce="([^"]+)"/.exec(res.text)[1]}'; style-src 'unsafe-inline'; form-action ${BASE}; base-uri 'none'; frame-ancestors 'none'`);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.text).toContain(`action="${BASE}/em-sim/lti/launch"`);
    expect(res.text).toContain('name="state" value="st-1"');
    const claims = jwt.verify(idToken, crypto.createPublicKey({ key: s.jwk, format: 'jwk' }), { algorithms: ['RS256'], audience: clientId, issuer: ISSUER });
    expect(claims).toMatchObject({ nonce: params.nonce, sub: login.searchParams.get('login_hint'), name: 'Nama ani', email: 'ani@lti.test' });
    expect(claims[CLAIM.resourceLink].id).toBe(s.link);
    expect(claims[CLAIM.deploymentId]).toBe('dep-1');
    expect(JSON.stringify(claims)).not.toContain(tenant.id);
    expect(claims[CLAIM.agsEndpoint].lineitem).toBe(`${BASE}/api/lti/ags/links/${s.link}/lineitem`);
    s.sub = claims.sub;
  });

  test('em.module_start: hanya bila flag menyala, id_token meminta EliteMentor mendarat di modul (em-mulai-modul.md)', async () => {
    const claimsOf = (r) => jwt.verify(r.idToken, crypto.createPublicKey({ key: s.jwk, format: 'jwk' }), { algorithms: ['RS256'], audience: clientId, issuer: ISSUER });
    const off = await launch('ani', s.link);
    expect(claimsOf(off)[CLAIM.custom].em_start).toBeUndefined();
    await flag('em.module_start', true);
    try {
      const on = await launch('ani', s.link);
      expect(claimsOf(on)[CLAIM.custom]).toMatchObject({ mode: 'online', em_start: 'next_module' });
    } finally {
      await flag('em.module_start', false);
    }
  });

  test('tiket hanya sekali pakai, butuh cookie pengikat, dan redirect_uri persis', async () => {
    const first = await launch('ani', s.link);
    const replay = await request(app).get('/api/lti/authorize').query(first.params).set('Cookie', first.cookie);
    expect(replay.status).toBe(400);
    expect(replay.text).toContain('Kembali ke ELGOS');
    expect(replay.text).not.toContain('id_token');
    // nama cookie benar, isinya bukan pengikat tiket itu
    expect((await launch('ani', s.link, { cookie: (asli) => `${asli.split('=')[0]}=palsu` })).res.status).toBe(400);
    expect((await launch('ani', s.link, { mutate: (p) => ({ ...p, redirect_uri: `${BASE}/em-sim/lti/launch/` }) })).res.status).toBe(400);
    expect((await launch('ani', s.link, { mutate: (p) => ({ ...p, redirect_uri: 'https://jahat.test/ambil' }) })).res.status).toBe(400);
    expect((await launch('ani', s.link, { mutate: (p) => ({ ...p, client_id: otherClientId }) })).res.status).toBe(400);
    expect((await launch('ani', s.link, { mutate: (p) => ({ ...p, login_hint: 'orang-lain' }) })).res.status).toBe(400);
  });

  // Review 25 Des PR88-1: klik ulang saat EliteMentor lambat; browser menyimpan kedua cookie
  test('dua peluncuran berdekatan: tab pertama dan kedua sama-sama terbuka; cookie satu tiket tidak berlaku untuk tiket lain', async () => {
    const mulai = () => request(app).post('/api/my/elitementor/launch').set(as('ani')).send({ linkId: s.link });
    const buka = (start, jar) => {
      const login = new URL(start.body.data.url);
      return request(app).get('/api/lti/authorize').set('Cookie', jar).query({
        scope: 'openid', response_type: 'id_token', response_mode: 'form_post', client_id: clientId, redirect_uri: `${BASE}/em-sim/lti/launch`,
        login_hint: login.searchParams.get('login_hint'), lti_message_hint: login.searchParams.get('lti_message_hint'), state: 's', nonce: 'n',
      });
    };
    const [a, b] = [await mulai(), await mulai()];
    // seperti browser: cookie bernama sama ditimpa yang terakhir
    const jar = [...new Map([a, b].map((x) => cookieOf(x)).map((c) => [c.split('=')[0], c])).values()].join('; ');
    const tabA = await buka(a, jar);
    expect(tabA.status).toBe(200);
    // authorize tab A hanya menghapus cookie tab A
    const dihapus = tabA.headers['set-cookie'].map((c) => c.split('=')[0]);
    expect(dihapus).toEqual([cookieOf(a).split('=')[0]]);
    expect((await buka(b, jar.split('; ').filter((c) => !dihapus.includes(c.split('=')[0])).join('; '))).status).toBe(200);

    const [x, y] = [await mulai(), await mulai()];
    expect((await buka(y, cookieOf(x))).status).toBe(400);
    expect((await request(app).get('/api/lti/authorize').set('Cookie', cookieOf(x))).status).toBe(400);
  });

  test('tiket kedaluwarsa ditolak; POST form authorize diterima', async () => {
    const { start } = await launch('ani', s.link, { mutate: (p) => ({ ...p, nonce: '' }) });
    const hint = new URL(start.body.data.url).searchParams.get('lti_message_hint');
    await db.query("UPDATE lti_launch_tickets SET expires_at = now() - interval '1 minute' WHERE ticket_hash = encode(sha256(convert_to(:h, 'UTF8')), 'hex')", { replacements: { h: hint } });
    const login = new URL(start.body.data.url);
    const params = { scope: 'openid', response_type: 'id_token', response_mode: 'form_post', client_id: clientId, redirect_uri: `${BASE}/em-sim/lti/launch`,
      login_hint: login.searchParams.get('login_hint'), lti_message_hint: hint, state: 's', nonce: 'n' };
    expect((await request(app).post('/api/lti/authorize').type('form').send(params).set('Cookie', cookieOf(start))).status).toBe(400);
    const fresh = await request(app).post('/api/my/elitementor/launch').set(as('ani')).send({ linkId: s.link });
    const l2 = new URL(fresh.body.data.url);
    const ok = await request(app).post('/api/lti/authorize').type('form').set('Cookie', cookieOf(fresh))
      .send({ ...params, lti_message_hint: l2.searchParams.get('lti_message_hint') });
    expect(ok.status).toBe(200);
    expect(ok.text).toContain('id_token');
  });

  test('launch ditolak untuk link milik orang lain, tenant lain, atau flag mati', async () => {
    expect((await request(app).post('/api/my/elitementor/launch').set(as('beni')).send({ linkId: s.link })).status).toBe(404);
    expect((await request(app).post('/api/my/elitementor/launch').set(as('xl')).send({ linkId: s.link })).status).toBe(404);
    expect((await request(app).post('/api/my/elitementor/launch').set(as('ani')).send({ linkId: 'bukan-uuid' })).status).toBe(400);
    await flag('em.lti', false);
    expect((await request(app).post('/api/my/elitementor/launch').set(as('ani')).send({ linkId: s.link })).status).toBe(403);
    const res = await request(app).get('/api/my/learning-plan').set(as('ani'));
    expect(res.body.data.find((c) => c.id === planId).lti).toBeNull();
    await flag('em.lti', true);
    await flag('module.tna', false); // rencana belajar milik TNA (aturan 3)
    expect((await request(app).post('/api/my/elitementor/launch').set(as('ani')).send({ linkId: s.link })).status).toBe(403);
    await flag('module.tna', true);
  });

  test('token AGS: assertion tool valid, jti sekali pakai, scope disaring', async () => {
    const res = await agsToken();
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ token_type: 'Bearer', expires_in: 3600, scope: `${AGS_SCOPES.score} ${AGS_SCOPES.lineitemRead}` });
    s.token = res.body.access_token;
    const jti = crypto.randomUUID();
    expect((await agsToken({ jti })).status).toBe(200);
    expect((await agsToken({ jti })).status).toBe(401);
    expect((await agsToken({ aud: 'https://lain.test' })).status).toBe(401);
    expect((await agsToken({ expiresIn: 600 })).status).toBe(401); // exp maksimal 5 menit (spek §3.3)
    expect((await agsToken({ scope: 'openid' })).status).toBe(400);
    const forged = jwt.sign({ iss: clientId, sub: clientId, aud: ISSUER, jti: 'x' }, crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey, { algorithm: 'RS256', keyid: 'tool-k1', expiresIn: 300 });
    expect((await request(app).post('/api/lti/token').type('form').send({ grant_type: 'client_credentials', client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer', client_assertion: forged, scope: AGS_SCOPES.score })).status).toBe(401);
  });

  test('skor online: progres lalu selesai lulus -> rencana belajar + Learning Delivery', async () => {
    expect((await score(s.link, s.token, { userId: s.sub, activityProgress: 'InProgress', gradingProgress: 'NotReady', progressPct: 40 })).status).toBe(204);
    let [[p]] = await db.query('SELECT status FROM lna_training_plan_items WHERE id = :id', { replacements: { id: planId } });
    expect(p.status).toBe('in_progress');
    expect((await score(s.link, s.token, { userId: s.sub, activityProgress: 'Completed', gradingProgress: 'FullyGraded', scoreGiven: 3, scoreMaximum: 3 })).status).toBe(204);
    [[p]] = await db.query('SELECT status FROM lna_training_plan_items WHERE id = :id', { replacements: { id: planId } });
    expect(p.status).toBe('completed');
    const [[part]] = await db.query(`SELECT lp.status, lp.score::float AS score, lp.progress_pct::float AS pct FROM ld_participants lp JOIN ld_trainings t ON t.id = lp.training_id
      WHERE t.tenant_id = :t AND t.source = 'elitementor' AND t.external_ref = 'SD-B1' AND lp.user_id = :u`, { replacements: { t: tenant.id, u: u.ani } });
    expect(part).toEqual({ status: 'completed', score: 100, pct: 100 });
    // hasil lama yang datang terlambat tidak menurunkan lulus menjadi gagal
    const old = new Date(Date.now() - 60 * 1000).toISOString();
    expect((await score(s.link, s.token, { userId: s.sub, timestamp: old, activityProgress: 'Completed', gradingProgress: 'FullyGraded', scoreGiven: 1, scoreMaximum: 3 })).status).toBe(204);
    const [comp] = await db.query(`SELECT c.status FROM lna_catalog_completions c JOIN lna_catalog_items ci ON ci.id = c.catalog_item_id
      WHERE c.tenant_id = :t AND c.user_id = :u AND ci.external_ref = 'SD-B1'`, { replacements: { t: tenant.id, u: u.ani } });
    if (comp.length) expect(comp[0].status).toBe('passed');
    [[p]] = await db.query('SELECT status FROM lna_training_plan_items WHERE id = :id', { replacements: { id: planId } });
    expect(p.status).toBe('completed');
  });

  test('skor offline: check-in = hadir, kuis selesai = skor asesmen', async () => {
    const off = await launch('ani', s.offline);
    expect(off.res.status).toBe(200);
    const claims = jwt.decode(off.idToken);
    expect(claims[CLAIM.custom]).toMatchObject({ mode: 'offline', session_code: 'IAC-1512' });
    expect((await score(s.offline, s.token, { userId: claims.sub, activityProgress: 'Started', gradingProgress: 'NotReady' })).status).toBe(204);
    let [[row]] = await db.query('SELECT attendance, score::float AS score FROM ld_participants WHERE training_id = :tr AND user_id = :u', { replacements: { tr: trainingId, u: u.ani } });
    expect(row).toEqual({ attendance: true, score: null });
    expect((await score(s.offline, s.token, { userId: claims.sub, activityProgress: 'Completed', gradingProgress: 'FullyGraded', scoreGiven: 2, scoreMaximum: 3 })).status).toBe(204);
    [[row]] = await db.query('SELECT attendance, score::float AS score, score_source FROM ld_participants WHERE training_id = :tr AND user_id = :u', { replacements: { tr: trainingId, u: u.ani } });
    expect(row).toEqual({ attendance: true, score: 67, score_source: 'elitementor' });
    // pelatihan diambil dari link, jadi kode asesmen yang diubah HR tidak membuang skor
    await db.query("UPDATE ld_trainings SET assessment_ref = 'IAC-BARU' WHERE id = :tr", { replacements: { tr: trainingId } });
    expect((await score(s.offline, s.token, { userId: claims.sub, activityProgress: 'Completed', gradingProgress: 'FullyGraded', scoreGiven: 3, scoreMaximum: 3 })).status).toBe(204);
    [[row]] = await db.query('SELECT score::float AS score FROM ld_participants WHERE training_id = :tr AND user_id = :u', { replacements: { tr: trainingId, u: u.ani } });
    expect(row.score).toBe(100);
    await db.query("UPDATE ld_trainings SET assessment_ref = 'IAC-1512' WHERE id = :tr", { replacements: { tr: trainingId } });
  });

  test('AGS menolak: token sesi ELGOS, userId asing, link tenant lain, scope kurang, skor tidak valid', async () => {
    expect((await score(s.link, tok.ani, { userId: s.sub, activityProgress: 'Started' })).status).toBe(401);
    expect((await score(s.link, s.token, { userId: 'asing', activityProgress: 'Started' })).status).toBe(403);
    const otherTok = (await agsToken({ cid: otherClientId })).body.access_token;
    expect((await score(s.link, otherTok, { userId: s.sub, activityProgress: 'Started' })).status).toBe(404);
    const readOnly = (await agsToken({ scope: AGS_SCOPES.lineitemRead })).body.access_token;
    expect((await score(s.link, readOnly, { userId: s.sub, activityProgress: 'Started' })).status).toBe(403);
    expect((await score(s.link, s.token, { userId: s.sub, activityProgress: 'Completed', gradingProgress: 'FullyGraded', scoreGiven: 9, scoreMaximum: 3 })).status).toBe(400);
    await db.query("UPDATE lti_tools SET status = 'disabled' WHERE client_id = :c", { replacements: { c: clientId } });
    expect((await score(s.link, s.token, { userId: s.sub, activityProgress: 'Started' })).status).toBe(401);
    await db.query("UPDATE lti_tools SET status = 'active' WHERE client_id = :c", { replacements: { c: clientId } });
  });
  // em-gap-pretest.md E2–E8: gap ke EliteMentor, skor pretest/posttest, temuan TNA tertutup saat lulus
  test('em.gap_mentor: klaim gap + pretest, skor sebelum/sesudah, kompetensi terpenuhi', async () => {
    const [[comp]] = await db.query(`INSERT INTO lna_competencies (tenant_id, kind, name, required_score) VALUES (:t, 'job', 'Analisis Akar Masalah', 4) RETURNING id`, { replacements: { t: tenant.id } });
    const [[proj]] = await db.query(`INSERT INTO lna_projects (tenant_id, name) VALUES (:t, 'Gap') RETURNING id`, { replacements: { t: tenant.id } });
    const [[finding]] = await db.query(`INSERT INTO lna_findings (tenant_id, project_id, user_id, competency_id, category, title, status) VALUES (:t, :p, :u, :c, 'training', 'RCA', 'planned') RETURNING id`,
      { replacements: { t: tenant.id, p: proj.id, u: u.beni, c: comp.id } });
    await db.query(`INSERT INTO lna_assessments (tenant_id, user_id, competency_id, score, created_at) VALUES (:t, :u, :c, 1, now() - interval '1 day'), (:t, :u, :c, 2, now())`,
      { replacements: { t: tenant.id, u: u.beni, c: comp.id } });
    const [[plan]] = await db.query(`INSERT INTO lna_training_plan_items (tenant_id, user_id, finding_id, origin, status, program_tier, catalog_source, catalog_item_ref, catalog_item_title)
      VALUES (:t, :u, :f, 'hr', 'new', 'basic', 'elitementor', 'SD-B2', 'Analisis Akar Masalah') RETURNING id`, { replacements: { t: tenant.id, u: u.beni, f: finding.id } });
    expect((await request(app).post(`/api/tna/plan-items/${plan.id}/assign`).set(as('hr'))).status).toBe(200);
    const [[link]] = await db.query('SELECT id FROM lti_resource_links WHERE plan_item_id = :p', { replacements: { p: plan.id } });
    const claimsOf = (r) => jwt.verify(r.idToken, crypto.createPublicKey({ key: s.jwk, format: 'jwk' }), { algorithms: ['RS256'], audience: clientId, issuer: ISSUER });
    const row = async () => (await db.query(`SELECT p.status, p.score_before::float AS before, p.score_after::float AS after, f.status AS finding
      FROM lna_training_plan_items p JOIN lna_findings f ON f.id = p.finding_id WHERE p.id = :p`, { replacements: { p: plan.id } }))[0][0];
    const phase = (sub, ph, given, max) => score(link.id, s.token, { userId: sub, activityProgress: 'InProgress', gradingProgress: 'FullyGraded', scoreGiven: given, scoreMaximum: max, 'https://elgos.eliteacademy.id/lti/score_phase': ph });

    // flag mati: klaim lama, skor fase tidak berefek
    const off = claimsOf(await launch('beni', link.id));
    expect(off[CLAIM.custom].em_pretest).toBeUndefined();
    expect((await phase(off.sub, 'pretest', 2, 5)).status).toBe(204);
    expect(await row()).toMatchObject({ status: 'new', before: null });

    await flag('em.module_start', true); await flag('em.gap_mentor', true);
    try {
      const on = claimsOf(await launch('beni', link.id));
      // skor asesmen terbaru 2 dari target 4 -> gap 50%
      expect(on[CLAIM.custom]).toMatchObject({ em_start: 'next_module', em_pretest: '1', em_gap_competency: 'Analisis Akar Masalah', em_gap_pct: '50' });
      expect((await phase(on.sub, 'pretest', 2, 5)).status).toBe(204);
      expect(await row()).toMatchObject({ status: 'in_progress', before: 40, after: null });
      expect((await phase(on.sub, 'pretest', 5, 5)).status).toBe(204);
      expect((await row()).before).toBe(40);
      expect((await phase(on.sub, 'posttest', 85, 100)).status).toBe(204);
      expect((await phase(on.sub, 'posttest', 60, 100)).status).toBe(204);
      expect(await row()).toMatchObject({ after: 85, finding: 'planned' });
      expect((await phase(on.sub, 'midtest', 1, 5)).status).toBe(400);
      // course tidak lulus: temuan tetap terbuka
      expect((await score(link.id, s.token, { userId: on.sub, activityProgress: 'Completed', gradingProgress: 'FullyGraded', scoreGiven: 50, scoreMaximum: 100, timestamp: new Date(Date.now() - 1000).toISOString() })).status).toBe(204);
      expect((await row()).finding).toBe('planned');
      // kelulusan course: rencana selesai, temuan TNA tertutup
      expect((await score(link.id, s.token, { userId: on.sub, activityProgress: 'Completed', gradingProgress: 'FullyGraded', scoreGiven: 85, scoreMaximum: 100 })).status).toBe(204);
      expect(await row()).toEqual({ status: 'completed', before: 40, after: 85, finding: 'resolved' });
      const card = (await request(app).get('/api/my/learning-plan').set(as('beni'))).body.data.find((c) => c.id === plan.id);
      expect(card).toMatchObject({ scoreBefore: 40, scoreAfter: 85, findingResolved: true });
      const ani = (await request(app).get('/api/my/learning-plan').set(as('ani'))).body.data.find((c) => c.id === planId);
      expect(ani).toMatchObject({ scoreBefore: null, scoreAfter: null, findingResolved: false });
    } finally {
      await flag('em.gap_mentor', false); await flag('em.module_start', false);
    }
  });
});
