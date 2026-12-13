const request = require('supertest');
const jwt = require('jsonwebtoken');
const { makeApp, SECRET, TEST_PASSWORD } = require('../helpers');

describe('auth', () => {
  const app = makeApp();

  it('login berhasil mengembalikan token', async () => {
    const res = await request(app).post('/api/auth/login').send({ tenant: 'elgos', email: 'HR@elgos.test', password: TEST_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ role: 'hr_admin', tenantId: 't-1' });
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it('password salah ditolak', async () => {
    const res = await request(app).post('/api/auth/login').send({ tenant: 'elgos', email: 'hr@elgos.test', password: 'salah' });
    expect(res.status).toBe(401);
  });

  it('user tenant lain tidak bisa login lewat slug tenant ini', async () => {
    const res = await request(app).post('/api/auth/login').send({ tenant: 'elgos', email: 'hr@other.test', password: TEST_PASSWORD });
    expect(res.status).toBe(401);
  });

  it('endpoint terlindungi menolak tanpa token', async () => {
    expect((await request(app).get('/api/me/access')).status).toBe(401);
  });

  it('token dengan audience lain (mis. token LTI EliteMentor) ditolak', async () => {
    const t = jwt.sign({ tid: 't-1', role: 'hr_admin' }, SECRET, { subject: 'u-hr', audience: 'lti', issuer: 'ewi-api' });
    expect((await request(app).get('/api/me/access').set('Authorization', `Bearer ${t}`)).status).toBe(401);
  });
});

describe('GET /api/auth/tenants (pilihan organisasi di login)', () => {
  const request = require('supertest');
  const { makeApp } = require('../helpers');

  it('mati secara default (daftar klien tidak terbuka publik)', async () => {
    const res = await request(makeApp()).get('/api/auth/tenants');
    expect(res.status).toBe(404);
  });

  it('menyala dengan LOGIN_TENANT_PICKER=true, hanya slug dan nama', async () => {
    const res = await request(makeApp({}, { LOGIN_TENANT_PICKER: 'true' })).get('/api/auth/tenants');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([{ slug: 'elgos', name: 'ELGOS' }, { slug: 'other', name: 'Lain' }]);
  });

  it('C10 demo 25 Nov: /methods memberi tahu web apakah daftar organisasi ada, supaya /login tidak memanggil endpoint yang 404', async () => {
    expect((await request(makeApp()).get('/api/auth/methods')).body.tenantPicker).toBe(false);
    expect((await request(makeApp({}, { LOGIN_TENANT_PICKER: 'true' })).get('/api/auth/methods')).body.tenantPicker).toBe(true);
  });

  it('masukan demo 2 Des: LOGIN_DEFAULT_TENANT dikirim sebagai defaultTenant supaya layar masuk cukup meminta email', async () => {
    expect((await request(makeApp()).get('/api/auth/methods')).body).not.toHaveProperty('defaultTenant');
    expect((await request(makeApp({}, { LOGIN_DEFAULT_TENANT: ' elgos ' })).get('/api/auth/methods')).body.defaultTenant).toBe('elgos');
  });
});
