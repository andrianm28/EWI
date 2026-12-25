// RV-1.4: katalog teks persetujuan lewat API (Postgres). Spek: docs/designs/rv-1-4-persetujuan.md bagian 6.2.
// Semua versi di sini berjenis latihan (uji, uji-suara), yang tidak dipakai alur mana pun dan tidak dipakai suite lain.
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { makeConfig, sessionSigner } = require('../helpers');
const UJI = require('../fixtures/consent-texts/uji-v1.json');
const SUARA = require('../fixtures/consent-texts/uji-suara-v1.json');

const run = process.env.DATABASE_URL ? describe : describe.skip;
const PLATFORM = '/api/platform/consent-texts';

run('RV-1.4 katalog teks persetujuan (Postgres)', () => {
  const stamp = Date.now();
  const tok = {}; const id = {}; const tenants = []; const awal = {};
  let db; let stores;
  // Server dengan pengaturan AI berbeda di atas katalog yang sama. app: Singapura, dan suara di Mumbai dengan cadangan AS.
  let app; let global; let suaraMumbai; let tanpaSuara;

  const sel = (sql, replacements = {}) => db.query(sql, { replacements, type: 'SELECT' });
  const cfg = (env = {}) => makeConfig({
    APP_BASE_URL: 'https://elgos.test', DATABASE_URL: process.env.DATABASE_URL, DB_SCHEMA: process.env.DB_SCHEMA || 'ewi', ...env,
  });
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });

  const periksa = (doc, { server = app, who = 'super' } = {}) => request(server).post(PLATFORM).query({ dryRun: '1' }).set(as(who)).send(doc);
  const pasang = (doc, confirm, { server = app, who = 'super' } = {}) => request(server).post(PLATFORM).query({ confirm }).set(as(who)).send(doc);
  const baca = (code, { server = app, who = 'karyawan' } = {}) => request(server).get(`/api/consent-texts/${code}`).set(as(who));

  const nomorTerbesar = async (kind) => (await sel('SELECT coalesce(max(sequence), 0)::int AS n FROM consent_texts WHERE kind = :kind', { kind }))[0].n;
  /** Dokumen uji bernomor satu di atas versi terbaru jenisnya. */
  const dokumen = async (over = {}, dasar = UJI) => ({ ...dasar, sequence: (await nomorTerbesar(dasar.kind)) + 1, ...over });
  /** Prosedur lengkap: periksa, lalu pasang dengan kode konfirmasinya. */
  const terbitkan = async (doc, opsi) => pasang(doc, (await periksa(doc, opsi)).body.data?.confirm, opsi);
  const ringkasan = async (server = app) => (await request(server).get(PLATFORM).set(as('super'))).body.data;
  const jenis = async (kind, server) => (await ringkasan(server)).kinds.find((k) => k.kind === kind);

  async function orang(tenantKey, key, role) {
    if (!id[tenantKey]) {
      const [t] = await sel('INSERT INTO tenants (slug, name) VALUES (:s, :s) RETURNING id', { s: `rv14-${tenantKey}-${stamp}` });
      id[tenantKey] = t.id; tenants.push(t.id);
    }
    const email = `${key}-${stamp}@rv14.test`;
    const [u] = await sel('INSERT INTO users (tenant_id, email, name, role) VALUES (:t, :email, :key, :role) RETURNING id', { t: id[tenantKey], email, key, role });
    id[key] = u.id;
    tok[key] = await sessionSigner(cfg(), stores.authSessions).sign({ id: u.id, tenantId: id[tenantKey], role, email });
  }

  beforeAll(async () => {
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    stores = createStores(db, { encryption: cfg().encryption });
    await orang('eta', 'super', 'eta_admin');
    await orang('klien', 'karyawan', 'learner');
    await sel(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, 'platform.console', true) RETURNING key`, { t: id.eta });
    for (const kind of ['uji', 'uji-suara']) awal[kind] = await nomorTerbesar(kind);
    app = createApp({ config: cfg(), stores });
    global = createApp({ config: cfg({ BEDROCK_MODEL_ID: 'global.anthropic.claude-uji', AI_ALLOW_GLOBAL_PROFILE: 'true' }), stores });
    suaraMumbai = createApp({ config: cfg({ VOICE_LOCATION: 'asia-south1' }), stores });
    tanpaSuara = createApp({ config: cfg({ VOICE_PROVIDER: 'none' }), stores });
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      const hapus = (sql, replacements) => db.query(sql, { replacements, transaction });
      await hapus("SET LOCAL ewi.audit_maintenance = 'on'");
      for (const [kind, nomor] of Object.entries(awal)) await hapus('DELETE FROM consent_texts WHERE kind = :kind AND sequence > :nomor', { kind, nomor });
      await hapus('DELETE FROM platform_audit_logs WHERE actor_user_id = :id', { id: id.super });
      await hapus('DELETE FROM tenants WHERE id IN (:tenants)', { tenants });
    });
    await db.close();
  });

  it('teks baru terpasang lewat API tanpa ubah kode, lalu dibaca karyawan organisasi lain lewat kodenya', async () => {
    const doc = await dokumen();
    const version = `uji-v${doc.sequence}`;

    const cek = await periksa(doc);
    expect([cek.status, cek.body.data]).toEqual([200, expect.objectContaining({ version, created: false, dryRun: true, publishedAt: null })]);
    expect((await baca(`${version}.1`)).status).toBe(404);

    const res = await pasang(doc, cek.body.data.confirm);
    expect([res.status, res.body.data]).toEqual([201, expect.objectContaining({ version, created: true, currentCode: `${version}.1` })]);

    const teks = await baca(`${version}.1`);
    expect([teks.status, teks.body.data]).toEqual([200, {
      code: `${version}.1`, kind: 'uji', statement: UJI.text.statement,
      blocks: [...UJI.text.blocks.slice(0, 4), { type: 'ai_location', text: UJI.text.aiLocations[0].text }],
      // jq -cjS '{kind, statement, blocks}' atas teks yang sama (spek 3.2), bukan hitungan kode ini
      textHash: 'e50de73b31a98f1f25348721b4359e19d4d784d1bb1a1d399ca12d5f424381f8',
    }]);
  });

  describe('kalimat lokasi AI mengikuti pengaturan server', () => {
    it('wawancara ketik: versi yang sama memberi kalimat berbeda di server Singapura dan server profil global', async () => {
      const doc = await dokumen();
      const version = `uji-v${doc.sequence}`;
      expect((await terbitkan(doc)).status).toBe(201);
      expect(await jenis('uji')).toEqual({ kind: 'uji', channel: 'text', status: 'active', currentCode: `${version}.1` });
      expect(await jenis('uji', global)).toEqual({ kind: 'uji', channel: 'text', status: 'active', currentCode: `${version}.2` });
      expect([(await ringkasan()).serverScopes.text, (await ringkasan(global)).serverScopes.text]).toEqual(['in-region:ap-southeast-1', 'cross-region:global']);
    });

    it('suara: satu lokasi, utama dengan cadangan, dan suara mati dibedakan', async () => {
      const doc = await dokumen({}, SUARA);
      const version = `uji-suara-v${doc.sequence}`;
      expect((await terbitkan(doc)).status).toBe(201);
      expect(await jenis('uji-suara', suaraMumbai)).toEqual({ kind: 'uji-suara', channel: 'voice', status: 'active', currentCode: `${version}.1` });
      expect(await jenis('uji-suara')).toEqual({ kind: 'uji-suara', channel: 'voice', status: 'active', currentCode: `${version}.2` });
      expect(await jenis('uji-suara', tanpaSuara)).toEqual({ kind: 'uji-suara', channel: 'voice', status: 'channel_off', currentCode: null });
      expect([(await ringkasan(suaraMumbai)).serverScopes.voice, (await ringkasan()).serverScopes.voice, (await ringkasan(tanpaSuara)).serverScopes.voice])
        .toEqual(['asia-south1', 'asia-south1,us-central1', null]);
    });
  });
});
