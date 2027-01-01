// MoM UAT final, butir 3.4 / action item 4 (putaran 2): pemilik tindakan perbaikan melampirkan berkas bukti
// (mis. SOP baru, PDF atau gambar) saat Selesai. Spek: docs/designs/mom-uat-final-15des.md bagian 11.1.
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { memoryStorage } = require('../../src/integrations/storage');
const { makeConfig, sessionSigner } = require('../helpers');
const { todayWib } = require('../../src/modules/ina/domain');

const run = process.env.DATABASE_URL ? describe : describe.skip;
const BASE = '/api/ina';
const PDF = Buffer.from('%PDF-1.4\n% SOP eskalasi baru\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), Buffer.alloc(12)]);
const NOTE = 'SOP eskalasi baru sudah dibagikan ke tim.';

run('Berkas bukti tindakan perbaikan (Postgres)', () => {
  let db; let app; let appTanpa; let tokens; let stores; let A;
  const storage = memoryStorage();
  const tok = {}; const id = {};
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });
  const post = (path, body, who = 'hr', target = app) => request(target).post(`${BASE}${path}`).set(as(who)).send(body);
  const patch = (path, body, who = 'hr') => request(app).patch(`${BASE}${path}`).set(as(who)).send(body);
  const unggah = (aid, buf, who = 'spv', filename = 'SOP eskalasi.pdf', target = app) => request(target)
    .post(`${BASE}/actions/${aid}/evidence-file?filename=${encodeURIComponent(filename)}`).set(as(who))
    .set('Content-Type', 'application/octet-stream').send(buf);
  const unduh = (aid, who = 'hr', target = app) => request(target).get(`${BASE}/actions/${aid}/evidence-file`).set(as(who))
    .buffer(true).parse((res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
  const sql = (q, replacements = {}) => db.query(q, { replacements, type: 'SELECT' });
  const flag = (key, enabled = true) => db.query(
    `INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, :key, :enabled)
     ON CONFLICT (tenant_id, key) DO UPDATE SET enabled = EXCLUDED.enabled`, { replacements: { t: A.id, key, enabled } });
  const kode = (res) => res.body && res.body.error && res.body.error.code;

  async function addUser(key, role, extra = {}) {
    const [[row]] = await db.query(
      `INSERT INTO users (tenant_id, email, name, role, status, supervisor_id) VALUES (:t, :email, :name, :role, 'active', :sup) RETURNING id`,
      { replacements: { t: A.id, email: `${key}@bukti.test`, name: `Nama ${key}`, role, sup: extra.sup || null } });
    id[key] = row.id;
    tok[key] = await tokens.sign({ id: row.id, tenantId: A.id, role, email: `${key}@bukti.test` });
  }
  /** Tindakan disetujui HR untuk `owner`, sudah Sedang berjalan. */
  async function berjalan(title, owner = id.spv, ownerKey = 'spv') {
    const f = await stores.tna.insertFinding(A.id, { projectId: id.project, userId: id.staf, category: 'non_training', title, reviewStatus: 'approved' });
    expect((await request(app).post('/api/tna/review/improvement-handoff').set(as('hr')).send({ findingIds: [f.id] })).status).toBe(200);
    const [{ id: aid }] = await sql('SELECT id FROM ina_actions WHERE tenant_id = :t AND finding_id = :f', { t: A.id, f: f.id });
    expect((await post(`/actions/${aid}/approve`, { category: 'sop', actionText: 'Perbarui SOP eskalasi tiket.', dueDate: todayWib(), ownerUserId: owner })).status).toBe(200);
    expect((await post(`/actions/${aid}/owner-status`, { status: 'in_progress' }, ownerKey)).status).toBe(200);
    return aid;
  }

  beforeAll(async () => {
    const config = makeConfig({ APP_BASE_URL: 'https://elgos.test' });
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    stores = createStores(db);
    app = createApp({ config, stores, storage, mailer: { name: 'uji', async send() {} } });
    appTanpa = createApp({ config, stores, storage: null, mailer: { name: 'uji', async send() {} } });
    tokens = sessionSigner(config, stores.authSessions);
    [[A]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Tenant Bukti') RETURNING id`, { replacements: { slug: `bukti-${Date.now()}` } });
    await addUser('hr', 'hr_admin');
    await addUser('spv', 'supervisor');
    await addUser('spv2', 'supervisor');
    await addUser('staf', 'learner', { sup: id.spv });
    const [[p]] = await db.query(`INSERT INTO lna_projects (tenant_id, name) VALUES (:a, 'Bukti') RETURNING id`, { replacements: { a: A.id } });
    id.project = p.id;
    await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')`, { replacements: { t: A.id } });
    for (const key of ['module.tna', 'tna.review_workspace', 'module.ina', 'ina.dashboard', 'ina.workflow', 'ina.evidence_file']) await flag(key);
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id = :id', { replacements: { id: A.id }, transaction });
    });
    await db.close();
  });

  it('access/me memberi tahu layar: berkas bisa dilampirkan (dan batas ukurannya) hanya bila flag dan penyimpanan ada', async () => {
    const me = (await request(app).get(`${BASE}/access/me`).set(as('spv'))).body.data;
    expect(me).toMatchObject({ evidenceFile: true });
    expect(me.evidenceMaxBytes).toBeGreaterThan(0);
    expect((await request(appTanpa).get(`${BASE}/access/me`).set(as('spv'))).body.data.evidenceFile).toBe(false);
  });

  it('pemilik mengunggah PDF lalu Selesai tanpa tautan: berkas tampil di ringkasan, HR dan pemilik bisa mengunduh, atasan lain 404', async () => {
    id.a1 = await berjalan('SOP eskalasi belum diperbarui');
    const up = await unggah(id.a1, PDF);
    expect(up.status).toBe(201);
    expect(up.body.data.evidenceFile).toMatchObject({ name: 'SOP eskalasi.pdf', mime: 'application/pdf', size: PDF.length });
    expect(storage.files.size).toBe(1);

    const done = await post(`/actions/${id.a1}/owner-status`, { status: 'done', note: NOTE }, 'spv');
    expect(done.status).toBe(200);
    expect(done.body.data.completion).toMatchObject({ evidenceUrl: null, evidenceFile: { name: 'SOP eskalasi.pdf', mime: 'application/pdf', size: PDF.length } });

    for (const who of ['hr', 'spv']) {
      const res = await unduh(id.a1, who);
      expect(res.status).toBe(200);
      expect(res.body.equals(PDF)).toBe(true);
      expect(res.headers).toMatchObject({
        'content-type': 'application/pdf', 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store',
        'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent('SOP eskalasi.pdf')}`,
      });
    }
    expect((await unduh(id.a1, 'spv2')).status).toBe(404);
    expect((await unduh(id.a1, 'staf')).status).toBe(403);
    const audits = await sql(`SELECT action FROM audit_logs WHERE tenant_id = :t AND resource = 'ina.action_evidence' ORDER BY id`, { t: A.id });
    expect(audits.map((x) => x.action)).toEqual(['create', 'read', 'read']);
  });

  it('Selesai tanpa tautan dan tanpa berkas: 400; tautan saja tetap boleh', async () => {
    id.a2 = await berjalan('Formulir serah terima shift belum ada');
    const res = await post(`/actions/${id.a2}/owner-status`, { status: 'done', note: NOTE }, 'spv');
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('Lampirkan berkas bukti atau isi tautan bukti');
    expect((await post(`/actions/${id.a2}/owner-status`, { status: 'done', note: NOTE, evidenceUrl: 'https://docs.example.test/form' }, 'spv')).status).toBe(200);
  });

  it('unggah: tipe selain PDF/JPEG/PNG/WebP 400, bukan pemilik 404, status bukan Sedang berjalan 409, terlalu besar 413', async () => {
    const aid = await berjalan('Daftar periksa perangkat belum ada');
    const mp4 = await unggah(aid, MP4);
    expect(mp4.status).toBe(400);
    expect(kode(mp4)).toBe('FILE_TYPE');
    expect((await unggah(aid, Buffer.from('bukan berkas apa-apa'))).status).toBe(400);
    expect((await unggah(aid, PDF, 'spv2')).status).toBe(404);
    expect((await unggah(aid, PDF, 'hr')).status).toBe(404);
    const selesai = await unggah(id.a1, PDF);
    expect(selesai.status).toBe(409);
    expect(kode(selesai)).toBe('INVALID_STATE');
    const besar = await request(app).post(`${BASE}/actions/${aid}/evidence-file?filename=x.pdf`).set(as('spv'))
      .set('Content-Type', 'application/octet-stream').send(Buffer.concat([PDF, Buffer.alloc(26 * 1024 * 1024)]));
    expect(besar.status).toBe(413);
    expect(storage.files.size).toBe(1);
  });

  it('mengganti berkas menghapus berkas lama; nama berkas dibersihkan', async () => {
    const aid = await berjalan('Panduan eskalasi pelanggan VIP');
    expect((await unggah(aid, PDF)).status).toBe(201);
    const before = new Set(storage.files.keys());
    const up = await unggah(aid, PNG, 'spv', '../../etc/"foto".png');
    expect(up.status).toBe(201);
    expect(up.body.data.evidenceFile).toMatchObject({ name: 'foto.png', mime: 'image/png' });
    const after = new Set(storage.files.keys());
    expect(after.size).toBe(before.size);
    const [{ key }] = await sql('SELECT evidence_file_key AS key FROM ina_actions WHERE id = :id', { id: aid });
    expect(before.has(key)).toBe(false);
    expect(after.has(key)).toBe(true);
  });

  it('HR membuka ulang tindakan Selesai: berkas dihapus dari penyimpanan dan dari tindakan', async () => {
    const [{ key }] = await sql('SELECT evidence_file_key AS key FROM ina_actions WHERE id = :id', { id: id.a1 });
    expect(storage.files.has(key)).toBe(true);
    const res = await patch(`/actions/${id.a1}`, { status: 'in_progress' });
    expect(res.status).toBe(200);
    expect(res.body.data.evidenceFile).toBeNull();
    expect(storage.files.has(key)).toBe(false);
    expect((await unduh(id.a1, 'hr')).status).toBe(404);
  });

  it('HR menandai Selesai sendiri: berkas pemilik tetap; ganti pemilik atau tandai individu: berkas dilepas dan dihapus', async () => {
    const aid = await berjalan('Prosedur cadangan data belum ada');
    expect((await unggah(aid, PDF)).status).toBe(201);
    const keyOf = async (x) => (await sql('SELECT evidence_file_key AS key FROM ina_actions WHERE id = :id', { id: x }))[0].key;
    const k1 = await keyOf(aid);
    expect((await patch(`/actions/${aid}`, { status: 'done' })).status).toBe(200);
    expect(storage.files.has(k1)).toBe(true);
    expect((await unduh(aid, 'hr')).status).toBe(200);

    const b = await berjalan('Daftar kontak darurat belum ada');
    expect((await unggah(b, PDF)).status).toBe(201);
    const k2 = await keyOf(b);
    expect((await patch(`/actions/${b}`, { ownerUserId: id.spv2 })).status).toBe(200);
    expect(storage.files.has(k2)).toBe(false);
    expect(await keyOf(b)).toBeNull();

    const c = await berjalan('Pembagian jadwal piket belum adil');
    expect((await unggah(c, PDF)).status).toBe(201);
    const k3 = await keyOf(c);
    expect((await patch(`/actions/${c}`, { involvesIndividual: true })).status).toBe(200);
    expect(storage.files.has(k3)).toBe(false);
    expect((await unduh(c, 'hr')).status).toBe(404);
    const audits = await sql(`SELECT count(*)::int AS n FROM audit_logs WHERE tenant_id = :t AND resource = 'ina.action_evidence' AND action = 'delete'`, { t: A.id });
    expect(audits[0].n).toBeGreaterThanOrEqual(2);
  });

  it('atasan dengan izin baca tim tidak menerima nama berkas pada penyelesaian', async () => {
    const aid = await berjalan('Kanal eskalasi malam belum jelas');
    expect((await unggah(aid, PDF)).status).toBe(201);
    expect((await post(`/actions/${aid}/owner-status`, { status: 'done', note: NOTE }, 'spv')).status).toBe(200);
    // spv2 atasan dari spv dan diberi izin melihat tindakan timnya (level read)
    await db.query('UPDATE users SET supervisor_id = :s2 WHERE id = :s', { replacements: { s2: id.spv2, s: id.spv } });
    expect((await request(app).put(`${BASE}/access/${id.spv2}`).set(as('hr'))).status).toBe(200);
    const res = await request(app).get(`${BASE}/actions`).set(as('spv2'));
    const a2 = res.body.data.find((x) => x.id === aid);
    expect(a2.completion).toBeTruthy();
    expect(a2.completion.evidenceFile).toBeUndefined();
    expect(a2.evidenceFile).toBeUndefined();
  });

  it('flag mati: unggah dan unduh 403, Selesai kembali wajib tautan, jawaban tanpa evidenceFile', async () => {
    await flag('ina.evidence_file', false);
    try {
      const aid = await berjalan('Jadwal pelatihan ulang belum dibuat');
      expect((await unggah(aid, PDF)).status).toBe(403);
      expect((await unduh(aid, 'hr')).status).toBe(403);
      const res = await post(`/actions/${aid}/owner-status`, { status: 'done', note: NOTE }, 'spv');
      expect(res.status).toBe(400);
      expect(res.body.error.message).toContain('Tautan bukti wajib');
      expect((await request(app).get(`${BASE}/actions/${aid}`).set(as('hr'))).body.data.evidenceFile).toBeUndefined();
    } finally { await flag('ina.evidence_file', true); }
  });

  it('server tanpa penyimpanan: unggah dan unduh 501', async () => {
    const aid = await berjalan('Akses sistem tiket untuk staf baru');
    const up = await unggah(aid, PDF, 'spv', 'x.pdf', appTanpa);
    expect(up.status).toBe(501);
    expect(kode(up)).toBe('STORAGE_NOT_CONFIGURED');
    expect((await unduh(aid, 'hr', appTanpa)).status).toBe(501);
  });
});
