const request = require('supertest');
const { createApp } = require('../../src/app');
const { makeConfig, makeStores } = require('../helpers');
const { sign, verify } = require('../../src/integrations/elitementor/webhook');
const { createElitementorClient } = require('../../src/integrations/elitementor/client');

describe('webhook EliteMentor', () => {
  const secret = 'whsec-test';
  const events = [];
  const app = createApp({
    config: makeConfig({ ELITEMENTOR_WEBHOOK_SECRET: secret }),
    stores: { ...makeStores(), elitementorEvents: { handle: async (e) => events.push(e) } },
  });

  it('menerima event dengan tanda tangan valid', async () => {
    const body = JSON.stringify({ type: 'program.completed', organizationId: 7, userEmail: 'a@b.test' });
    const ts = String(Math.floor(Date.now() / 1000));
    const res = await request(app).post('/api/integrations/elitementor/webhook')
      .set('Content-Type', 'application/json').set('X-EM-Timestamp', ts).set('X-EM-Signature', sign(secret, ts, body)).send(body);
    expect(res.status).toBe(202);
    expect(events[0].type).toBe('program.completed');
  });

  it('menolak tanda tangan salah', async () => {
    const ts = String(Math.floor(Date.now() / 1000));
    const res = await request(app).post('/api/integrations/elitementor/webhook')
      .set('Content-Type', 'application/json').set('X-EM-Timestamp', ts).set('X-EM-Signature', 'ab'.repeat(32)).send('{"x":1}');
    expect(res.status).toBe(401);
  });

  it('menolak timestamp kedaluwarsa (replay)', () => {
    const ts = '1000';
    expect(verify(secret, ts, '{}', sign(secret, ts, '{}'), 1000 + 301)).toBe(false);
  });
});

describe('klien OAuth2 EliteMentor', () => {
  it('meminta token sekali lalu memakai cache', async () => {
    const calls = [];
    const fakeFetch = async (url, init) => {
      calls.push(url);
      if (url.endsWith('/token')) return { ok: true, json: async () => ({ access_token: 'tok', expires_in: 3600 }) };
      expect(init.headers.Authorization).toBe('Bearer tok');
      expect(init.headers['X-Organization-Id']).toBe('7');
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    };
    const c = createElitementorClient({ baseUrl: 'https://em.test/api', tokenUrl: 'https://em.test/oauth/token', clientId: 'c', clientSecret: 's' }, fakeFetch);
    await c.request('GET', '/programs', { organizationId: 7 });
    await c.request('GET', '/programs', { organizationId: 7 });
    expect(calls.filter((u) => u.endsWith('/token'))).toHaveLength(1);
  });
});

describe('port penugasan EliteMentor (B7)', () => {
  const { createAssignmentService } = require('../../src/integrations/elitementor/assignments');
  it('mengirim kunci idempotensi, organisasi, dan batas waktu', async () => {
    const calls = [];
    const client = { async request(method, path, opts) { calls.push({ method, path, opts }); return { id: 42 }; } };
    const out = await createAssignmentService({ client, timeoutMs: 500 }).assign({
      organizationId: 'org-1', employee: { employeeId: 'E-1', email: 'a@x.test' }, course: { ref: 'C-1', title: 'Judul' }, planItemId: 'plan-1',
    });
    expect(out).toEqual({ ref: '42' });
    expect(calls[0]).toMatchObject({
      method: 'POST', path: '/api/ewi/assignments',
      opts: { organizationId: 'org-1', headers: { 'Idempotency-Key': 'plan-1' }, body: { idempotencyKey: 'plan-1', employeeId: 'E-1', email: 'a@x.test', courseRef: 'C-1', courseTitle: 'Judul' } },
    });
    expect(calls[0].opts.signal).toBeInstanceOf(AbortSignal);
  });
});

describe('klien OAuth2 EliteMentor: kontrak API eksternal (spek em-api-moodle-lti §5.1)', () => {
  const ORG = '8e63189a-88a2-4155-9d0f-52d9dfed2305';
  const tokenBody = (url, init) => (url.endsWith('/token') ? Object.fromEntries(new URLSearchParams(init.body)) : null);

  it('scope bawaan elgos.read; bisa diganti', async () => {
    const seen = [];
    const fakeFetch = async (url, init) => {
      const b = tokenBody(url, init);
      if (b) { seen.push(b.scope); return { ok: true, json: async () => ({ access_token: 't', expires_in: 3600 }) }; }
      return { ok: true, status: 200, json: async () => ({}) };
    };
    await createElitementorClient({ baseUrl: 'https://em.test', tokenUrl: 'https://em.test/api/ext/oauth/token', clientId: 'c', clientSecret: 's' }, fakeFetch).accessToken();
    await createElitementorClient({ baseUrl: 'https://em.test', tokenUrl: 'https://em.test/api/ext/oauth/token', clientId: 'c', clientSecret: 's', scope: 'ewi' }, fakeFetch).accessToken();
    expect(seen).toEqual(['elgos.read', 'ewi']);
  });

  it('ELITEMENTOR_SCOPE dibaca dari env', () => {
    const { loadConfig } = require('../../src/config/env');
    expect(makeConfig().elitementor.scope).toBe('elgos.read');
    expect(loadConfig({ NODE_ENV: 'test', EWI_JWT_SECRET: 'x'.repeat(32), ELITEMENTOR_SCOPE: 'lain' }).elitementor.scope).toBe('lain');
  });

  it('401 membuang token cache lalu mengulang sekali; galat membawa status HTTP', async () => {
    let tokens = 0; let calls = 0;
    const fakeFetch = async (url) => {
      if (url.endsWith('/token')) { tokens += 1; return { ok: true, json: async () => ({ access_token: `t${tokens}`, expires_in: 3600 }) }; }
      calls += 1;
      if (calls === 1) return { ok: false, status: 401, json: async () => ({}) };
      if (calls === 2) return { ok: true, status: 200, json: async () => ({ ok: 1 }) };
      if (calls === 3) return { ok: false, status: 429, json: async () => ({}) };
      return { ok: false, status: 403, json: async () => ({ status: 'error', error_code: 'ORG_NOT_ALLOWED' }) };
    };
    const c = createElitementorClient({ baseUrl: 'https://em.test', tokenUrl: 'https://em.test/api/ext/oauth/token', clientId: 'c', clientSecret: 's' }, fakeFetch);
    expect(await c.request('GET', '/x', { organizationId: ORG })).toEqual({ ok: 1 });
    expect(tokens).toBe(2);
    await expect(c.request('GET', '/x', { organizationId: ORG })).rejects.toMatchObject({ status: 429 });
    await expect(c.request('GET', '/x', { organizationId: ORG })).rejects.toThrow(/403 ORG_NOT_ALLOWED/);
  });

  it('createExtApi: courses dari data.courses, progress/changes dari data, organisasi di header', async () => {
    const { createExtApi } = require('../../src/integrations/elitementor/ext-api');
    const calls = [];
    const client = {
      async request(method, path, opts) {
        calls.push({ method, path, opts });
        if (path === '/api/ext/v1/courses') return { status: 'success', data: { courses: [{ ref: '23', title: 'Service Delivery - Basic', lmsUrl: 'https://m/course/view.php?id=23', visibleModules: 10 }] } };
        return { status: 'success', data: { items: [{ courseRef: '23', email: 'a@b.c', status: 'in_progress' }], nextCursor: null } };
      },
    };
    const api = createExtApi(client, { timeoutMs: 1000 });
    expect(await api.listCourses(ORG)).toEqual([{ ref: '23', title: 'Service Delivery - Basic', lmsUrl: 'https://m/course/view.php?id=23', visibleModules: 10 }]);
    expect(await api.progressChanges(ORG, { since: 'abc', limit: 200 })).toEqual({ items: [{ courseRef: '23', email: 'a@b.c', status: 'in_progress' }], nextCursor: null });
    expect(calls[1].path).toBe('/api/ext/v1/progress/changes?since=abc&limit=200');
    expect(calls[0].opts.organizationId).toBe(ORG);
    expect(calls[0].opts.signal).toBeDefined();
    expect((await (async () => { await api.progressChanges(ORG, { limit: 5 }); return calls[2].path; })())).toBe('/api/ext/v1/progress/changes?limit=5');
  });

  it('createExtApi: amplop error atau bentuk salah dilempar', async () => {
    const { createExtApi } = require('../../src/integrations/elitementor/ext-api');
    const api = createExtApi({ request: async () => ({ status: 'error', error_code: 'NO_LMS_PLATFORM', error_message: 'x' }) });
    await expect(api.listCourses(ORG)).rejects.toThrow(/NO_LMS_PLATFORM/);
    const bad = createExtApi({ request: async () => ({ status: 'success', data: [] }) });
    await expect(bad.listCourses(ORG)).rejects.toThrow(/courses/);
  });
});
