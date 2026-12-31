// RV-1.4: katalog teks persetujuan lewat API (Postgres). Spek: docs/designs/rv-1-4-persetujuan.md bagian 6.2.
// Semua versi di sini berjenis latihan (uji, uji-suara), yang tidak dipakai alur mana pun dan tidak dipakai suite lain.
const crypto = require('crypto');
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { makeConfig, sessionSigner } = require('../helpers');
const UJI = require('../fixtures/consent-texts/uji-v1.json');
const SUARA = require('../fixtures/consent-texts/uji-suara-v1.json');

const run = process.env.DATABASE_URL ? describe : describe.skip;
// Hash dihitung dengan jq atas berkas contoh (spek 3.2), bukan dengan kode yang diuji
const HASH_UJI = '58d4ce19df366811107153d21bd8c30f347553a6f6214794e0fc7fe56b2957fe';
const TEKS_UJI = ['e50de73b31a98f1f25348721b4359e19d4d784d1bb1a1d399ca12d5f424381f8', 'a1609ba6608c1a02b751a1afb326fad573555fd55b6c60434d0c007b4106af38'];
const PLATFORM = '/api/platform/consent-texts';

run('RV-1.4 katalog teks persetujuan (Postgres)', () => {
  // Bukan Date.now(): pembersihan suite lain menghapus organisasi yang slug-nya berakhir stempel waktunya, dan dua suite bisa mulai bersamaan
  const stamp = crypto.randomUUID().slice(0, 8);
  const JENIS_LAMA = `uji-lama-${stamp}`;
  const tok = {}; const id = {}; const tenants = []; const awal = {};
  let db; let stores;
  // Server dengan pengaturan AI berbeda di atas katalog yang sama. app: Singapura, dan suara di Mumbai dengan cadangan AS.
  let app; let global; let suaraMumbai; let tanpaSuara; let lingkunganLain;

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
  const galat = (res) => [res.status, res.body.error?.code, res.body.error?.message];
  const ringkasan = async (server = app) => (await request(server).get(PLATFORM).set(as('super'))).body.data;
  /** Baris log audit platform untuk pemasangan oleh Admin Platform uji ini. Suite lain ikut menulis log yang sama. */
  const jejak = async (version) => (await request(app).get('/api/platform/log').query({ limit: 200 }).set(as('super'))).body.data
    .filter((r) => r.actorEmail === `super-${stamp}@rv14.test` && r.meta.version === version);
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
    await orang('eta', 'adminOrg', 'tenant_admin');
    await orang('eta', 'hr', 'hr_admin');
    await orang('eta', 'staf', 'learner');
    await orang('klien', 'karyawan', 'learner');
    await sel(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, 'platform.console', true) RETURNING key`, { t: id.eta });
    for (const kind of ['uji', 'uji-suara']) awal[kind] = await nomorTerbesar(kind);
    app = createApp({ config: cfg(), stores });
    global = createApp({ config: cfg({ BEDROCK_MODEL_ID: 'global.anthropic.claude-uji', AI_ALLOW_GLOBAL_PROFILE: 'true' }), stores });
    suaraMumbai = createApp({ config: cfg({ VOICE_LOCATION: 'asia-south1' }), stores });
    tanpaSuara = createApp({ config: cfg({ VOICE_PROVIDER: 'none' }), stores });
    lingkunganLain = createApp({ config: cfg({ APP_BASE_URL: 'https://staging.elgos.test' }), stores });
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      const hapus = (sql, replacements) => db.query(sql, { replacements, transaction });
      await hapus("SET LOCAL ewi.audit_maintenance = 'on'");
      for (const [kind, nomor] of Object.entries({ ...awal, [JENIS_LAMA]: 0 })) await hapus('DELETE FROM consent_texts WHERE kind = :kind AND sequence > :nomor', { kind, nomor });
      await hapus('DELETE FROM platform_audit_logs WHERE actor_user_id = :id', { id: id.super });
      await hapus('DELETE FROM tenants WHERE id IN (:tenants)', { tenants });
    });
    await db.close();
  });

  it('teks baru terpasang lewat API tanpa ubah kode, lalu dibaca karyawan organisasi lain lewat kodenya', async () => {
    const doc = await dokumen();
    const version = `uji-v${doc.sequence}`;
    const sebelumnya = (await jenis('uji')).currentCode;
    const versi = {
      version, kind: 'uji', sequence: doc.sequence, legalStatus: 'draft', legalReference: null, hash: HASH_UJI,
      texts: UJI.text.aiLocations.map(({ scopes }, i) => ({ code: `${version}.${i + 1}`, scopes, textHash: TEKS_UJI[i] })),
      server: 'https://elgos.test', serverScope: 'in-region:ap-southeast-1', aiLocation: UJI.text.aiLocations[0].text,
      currentCode: `${version}.1`, replaces: sebelumnya,
      warnings: expect.any(Array), // isinya bergantung pada versi yang sudah ada di basis data uji; lihat "jejak pemasangan"
    };

    const cek = await periksa(doc);
    expect([cek.status, cek.body.data]).toEqual([200, { ...versi, publishedAt: null, created: false, dryRun: true, confirm: expect.stringMatching(/^[0-9a-f]{12}$/) }]);
    expect((await baca(`${version}.1`)).status).toBe(404);

    const res = await pasang(doc, cek.body.data.confirm);
    expect([res.status, res.body.data]).toEqual([201, { ...versi, publishedAt: expect.any(String), created: true }]);

    const teks = await baca(`${version}.1`);
    expect([teks.status, teks.body.data]).toEqual([200, {
      code: `${version}.1`, kind: 'uji', statement: UJI.text.statement,
      blocks: [...UJI.text.blocks.slice(0, 4), { type: 'ai_location', text: UJI.text.aiLocations[0].text }],
      textHash: TEKS_UJI[0],
    }]);
  });

  it('semua versi dan semua kalimat lokasinya tetap terbaca lewat kodenya masing-masing', async () => {
    const lama = await dokumen();
    const baru = { ...lama, sequence: lama.sequence + 1, text: { ...UJI.text, statement: 'Saya setuju.' } };
    for (const doc of [lama, baru]) expect((await terbitkan(doc)).status).toBe(201);
    const dibaca = async (code) => (await baca(code)).body.data;
    expect(await dibaca(`uji-v${lama.sequence}.1`)).toMatchObject({ statement: UJI.text.statement, textHash: TEKS_UJI[0] });
    const keDua = await dibaca(`uji-v${baru.sequence}.2`);
    expect(keDua).toMatchObject({ code: `uji-v${baru.sequence}.2`, statement: 'Saya setuju.' });
    expect(keDua.blocks.at(-1)).toEqual({ type: 'ai_location', text: UJI.text.aiLocations[1].text });
  });

  describe('kalimat lokasi AI mengikuti pengaturan server', () => {
    it('satu kalimat untuk beberapa pengaturan: cakupan server boleh di urutan mana pun', async () => {
      const [singapura, luar] = UJI.text.aiLocations;
      const doc = await dokumen({ text: { ...UJI.text, aiLocations: [{ scopes: ['cross-region:apac'], text: luar.text }, { scopes: ['cross-region:global', 'in-region:ap-southeast-1'], text: singapura.text }] } });
      expect((await terbitkan(doc)).body.data).toMatchObject({ currentCode: `uji-v${doc.sequence}.2`, aiLocation: singapura.text });
    });

    it('belum ada versi sama sekali: tiap jenis no_version', async () => {
      const kosong = createApp({ config: cfg(), stores: { ...stores, consentTexts: { ...stores.consentTexts, list: async () => [] } } });
      const JENIS = ['tna', 'tna-dampak', 'tna-suara', 'cca-pimpinan', 'cca-karyawan', 'dna-validasi', 'dna-posisi', 'dna-pareto', 'lim', 'uji', 'uji-suara'];
      expect(await ringkasan(kosong)).toMatchObject({ versions: [], kinds: JENIS.map((kind) => ({ kind, status: 'no_version', currentCode: null })) });
    });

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

  describe('versi mana yang boleh dipasang', () => {
    it('tanpa kalimat untuk server ini: ditolak saat memeriksa dan memasang', async () => {
      const doc = await dokumen({ text: { ...UJI.text, aiLocations: [UJI.text.aiLocations[1]] } });
      const tolak = [409, 'CONSENT_TEXT_SCOPE_MISSING', 'Dokumen ini tidak punya kalimat lokasi untuk pengaturan AI server ini (in-region:ap-southeast-1). Bila dipasang, tidak ada teks yang berlaku untuk jenis uji.'];
      expect(galat(await periksa(doc))).toEqual(tolak);
      expect(galat(await pasang(doc))).toEqual(tolak);
    });

    it('versi lama tidak berlaku lagi, walau kalimatnya cocok dan versi terbaru tidak', async () => {
      expect((await terbitkan(await dokumen())).status).toBe(201);
      const hanyaGlobal = await dokumen({ text: { ...UJI.text, aiLocations: [UJI.text.aiLocations[1]] } });
      expect((await terbitkan(hanyaGlobal, { server: global })).status).toBe(201);
      expect(await jenis('uji')).toMatchObject({ status: 'no_matching_location', currentCode: null });
      expect(await jenis('uji', global)).toMatchObject({ status: 'active', currentCode: `uji-v${hanyaGlobal.sequence}.1` });
    });

    it('saluran suara mati: teksnya tetap bisa disiapkan, tanpa ada yang berlaku', async () => {
      const res = await terbitkan(await dokumen({}, SUARA), { server: tanpaSuara });
      expect([res.status, res.body.data]).toEqual([201, expect.objectContaining({ created: true, serverScope: null, aiLocation: null, currentCode: null, replaces: null })]);
    });

    it('dokumen yang sama persis dijawab dengan versi yang sudah terbit', async () => {
      const doc = await dokumen();
      const { body: { data: terbit } } = await terbitkan(doc);
      const ulang = await pasang(doc);
      expect([ulang.status, ulang.body.data]).toEqual([200, { ...terbit, created: false, replaces: null }]);
      const cek = await periksa(doc);
      expect([cek.status, cek.body.data]).toEqual([200, { ...terbit, created: false, replaces: null, dryRun: true }]);
    });

    describe('nomor urut', () => {
      let terbaru;
      beforeAll(async () => {
        terbaru = await dokumen();
        terbaru.sequence += 1; // satu nomor dilewati
        expect((await terbitkan(terbaru)).status).toBe(201);
      });
      it.each([
        ['yang sama untuk isi yang berbeda', (d) => ({ ...d, text: { ...d.text, statement: 'Saya setuju.' } })],
        ['yang sama untuk status legal yang berbeda', (d) => ({ ...d, legalStatus: 'final', legalReference: 'LEGAL-1' })],
        ['yang sudah terlewati', (d) => ({ ...d, sequence: d.sequence - 1 })],
      ])('%s ditolak, versi yang terbit tetap', async (_nama, ubah) => {
        const doc = ubah(terbaru);
        const tolak = [409, 'CONSENT_TEXT_NOT_NEWER', `Nomor urut ${doc.sequence} sudah dipakai atau terlewati. Versi terbaru jenis uji adalah uji-v${terbaru.sequence}; pakai nomor yang lebih besar.`];
        expect(galat(await periksa(doc))).toEqual(tolak);
        expect(galat(await pasang(doc))).toEqual(tolak);
        expect((await ringkasan()).versions.find((v) => v.version === `uji-v${terbaru.sequence}`)).toMatchObject({ legalStatus: 'draft', hash: HASH_UJI });
        expect((await baca(`uji-v${terbaru.sequence - 1}.1`)).status).toBe(404);
      });
    });
  });

  describe('pasang dua langkah', () => {
    const kode = async (doc, opsi) => (await periksa(doc, opsi)).body.data.confirm;
    const BELUM_DIPERIKSA = [409, 'CONSENT_TEXT_NOT_CHECKED', 'Periksa dokumen ini dulu dengan ?dryRun=1, lalu pasang dengan ?confirm= dari hasil periksa. Bila sudah diperiksa: dokumen, versi terbaru, atau pengaturan server berubah sejak itu, jadi periksa ulang.'];

    it.each([
      ['tanpa kode konfirmasi', () => undefined],
      ['dengan kode untuk isi lain', (doc) => kode({ ...doc, text: { ...doc.text, statement: 'Saya setuju.' } })],
      ['dengan kode untuk nomor lain', (doc) => kode({ ...doc, sequence: doc.sequence + 1 })],
      ['dengan kode untuk status legal lain', (doc) => kode({ ...doc, legalStatus: 'final', legalReference: 'LEGAL-1' })],
      ['dengan kode dari server yang pengaturan AI-nya lain', (doc) => kode(doc, { server: global })],
      ['dengan kode dari lingkungan lain', (doc) => kode(doc, { server: lingkunganLain })],
    ])('%s ditolak, tidak ada yang tersimpan', async (_nama, ambil) => {
      const doc = await dokumen();
      expect(galat(await pasang(doc, await ambil(doc)))).toEqual(BELUM_DIPERIKSA);
      expect((await baca(`uji-v${doc.sequence}.1`)).status).toBe(404);
    });

    it('rujukan legal ikut dijaga: diganti setelah diperiksa atau setelah terbit, ditolak', async () => {
      const doc = await dokumen({ legalStatus: 'final', legalReference: 'LEGAL-1' });
      const lain = { ...doc, legalReference: 'LEGAL-2' };
      expect(galat(await pasang(lain, await kode(doc)))).toEqual(BELUM_DIPERIKSA);
      expect((await terbitkan(doc)).status).toBe(201);
      expect(galat(await pasang(lain, await kode(doc))).slice(0, 2)).toEqual([409, 'CONSENT_TEXT_NOT_NEWER']);
    });

    it('kode tidak berlaku lagi setelah versi lain terbit; periksa ulang membukanya', async () => {
      const lain = await dokumen();
      const doc = { ...lain, sequence: lain.sequence + 1 };
      const confirm = await kode(doc);
      expect((await terbitkan(lain)).status).toBe(201);
      expect(galat(await pasang(doc, confirm))).toEqual(BELUM_DIPERIKSA);
      expect((await terbitkan(doc)).status).toBe(201);
    });

    it('dokumen yang sama dipasang dua kali bersamaan: satu tersimpan, satu dijawab dengan versi itu', async () => {
      const doc = await dokumen();
      const confirm = await kode(doc);
      const hasil = await Promise.all([pasang(doc, confirm), pasang(doc, confirm)]);
      expect(hasil.map((r) => [r.status, r.body.data?.created]).sort()).toEqual([[200, false], [201, true]]);
      expect(await jejak(`uji-v${doc.sequence}`)).toHaveLength(1);
    });

    it('dua versi dipasang bersamaan: hanya satu yang lolos, yang lain harus diperiksa ulang', async () => {
      const a = await dokumen();
      const b = { ...a, sequence: a.sequence + 1 };
      const [kodeA, kodeB] = [await kode(a), await kode(b)];
      const hasil = await Promise.all([pasang(a, kodeA), pasang(b, kodeB)]);
      expect(hasil.map((r) => r.status).sort()).toEqual([201, 409]);
    });

    it('dryRun selain 1 atau true ditolak, supaya salah ketik tidak dianggap memasang', async () => {
      const coba = (dryRun) => request(app).post(PLATFORM).query({ dryRun }).set(as('super')).send({});
      expect(galat(await coba('yes'))).toEqual([400, 'BAD_REQUEST', 'dryRun harus 1 atau true']);
      expect(galat(await coba(''))).toEqual([400, 'BAD_REQUEST', 'dryRun harus 1 atau true']);
      expect((await request(app).post(PLATFORM).query({ dryRun: 'true' }).set(as('super')).send(await dokumen())).body.data).toMatchObject({ dryRun: true, created: false });
    });
  });

  describe('jejak pemasangan', () => {
    it('tercatat sekali, dengan yang digantikan dan peringatan yang dilihat pemasang', async () => {
      const final = await dokumen({ legalStatus: 'final', legalReference: 'LEGAL-1' });
      expect((await terbitkan(final)).status).toBe(201);
      const draf = { ...await dokumen(), sequence: final.sequence + 3, text: { ...UJI.text, statement: 'Saya setuju diproses di Jakarta.' } };
      const version = `uji-v${draf.sequence}`;

      const res = await terbitkan(draf);
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({
        replaces: `uji-v${final.sequence}.1`,
        warnings: [
          'text.statement: menyebut Jakarta; lokasi AI hanya ditulis di aiLocations',
          `legalStatus: uji-v${final.sequence} sudah final, sedangkan dokumen ini masih draf`,
          `sequence: melompat dari ${final.sequence} ke ${draf.sequence}`,
        ],
      });

      expect((await pasang(draf)).status).toBe(200);
      const { hash, currentCode, replaces, warnings } = res.body.data;
      expect(await jejak(version)).toEqual([expect.objectContaining({
        action: 'create', resource: 'consent.text', targetTenantName: null,
        meta: { version, hash, legalStatus: 'draft', legalReference: null, currentCode, replaces, warnings },
      })]);
      expect((await jejak(`uji-v${final.sequence}`))[0].meta).toMatchObject({ legalStatus: 'final', legalReference: 'LEGAL-1', warnings: [] });
    });

    it('gagal saat mencatat: teks dan jejaknya sama-sama tidak tersimpan', async () => {
      const insert = async (...args) => { await stores.platformLog.insert(...args); throw new Error('log mati'); };
      const logMati = createApp({ config: cfg(), stores: { ...stores, platformLog: { ...stores.platformLog, insert } } });
      const doc = await dokumen();
      const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const res = await terbitkan(doc, { server: logMati });
      spy.mockRestore();
      expect(res.status).toBe(500);
      expect((await baca(`uji-v${doc.sequence}.1`)).status).toBe(404);
      expect(await jejak(`uji-v${doc.sequence}`)).toEqual([]);
    });
  });

  it('dokumen tidak sah ditolak beserta semua masalahnya, saat memeriksa dan memasang', async () => {
    const doc = await dokumen({ legalStatus: 'final', text: { ...UJI.text, statement: 'Setuju {nama}' } });
    for (const res of [await periksa(doc), await pasang(doc)]) {
      expect([res.status, res.body.error]).toEqual([400, {
        code: 'BAD_REQUEST', message: 'Dokumen teks persetujuan belum sah (2 masalah)',
        details: ['legalReference: harus teks 1 sampai 200 karakter dan tidak hanya spasi', 'text.statement: kurung kurawal tidak boleh dipakai'],
      }]);
    }
    const tanpaJenisIsi = await request(app).post(PLATFORM).query({ dryRun: '1' }).set(as('super')).type('text/plain').send(JSON.stringify(doc));
    expect([tanpaJenisIsi.status, tanpaJenisIsi.body.error.details]).toEqual([400, [
      expect.stringMatching(/^kind: harus salah satu dari /), 'sequence: harus bilangan bulat 1 sampai 999999', 'legalStatus: harus draft atau final', 'text: harus objek',
    ]]);
  });

  describe('hak akses', () => {
    it.each(['adminOrg', 'hr', 'staf'])('%s tidak bisa melihat katalog atau memasang teks', async (who) => {
      const doc = await dokumen();
      expect(galat(await request(app).get(PLATFORM).set(as(who))).slice(0, 2)).toEqual([403, 'ROLE_FORBIDDEN']);
      expect(galat(await periksa(doc, { who })).slice(0, 2)).toEqual([403, 'ROLE_FORBIDDEN']);
      expect(galat(await pasang(doc, (await periksa(doc)).body.data.confirm, { who })).slice(0, 2)).toEqual([403, 'ROLE_FORBIDDEN']);
      expect((await baca(`uji-v${doc.sequence}.1`)).status).toBe(404);
    });

    it('membaca teks butuh login; kode yang tidak ada atau salah bentuk dijawab 404', async () => {
      const doc = await dokumen();
      expect((await terbitkan(doc)).status).toBe(201);
      const version = `uji-v${doc.sequence}`;
      expect((await request(app).get(`/api/consent-texts/${version}.1`)).status).toBe(401);
      for (const code of [`${version}.3`, `uji-v${doc.sequence + 1}.1`, version, 'tna-consent-id-v1.1', '%00']) {
        expect(galat(await baca(code))).toEqual([404, 'NOT_FOUND', 'Teks persetujuan tidak ditemukan']);
      }
    });
  });

  it('ringkasan tetap terbaca bila ada versi berjenis yang tidak dikenal kode ini, misalnya setelah aplikasi dikembalikan ke rilis lama', async () => {
    const document = JSON.stringify({ kind: JENIS_LAMA, text: { aiLocations: [{ scopes: ['asia-south1'], text: 'Lokasi.' }], blocks: [{ type: 'ai_location' }], statement: 'Setuju.' } });
    await sel(`INSERT INTO consent_texts (kind, sequence, document, hash, legal_status)
      VALUES (:kind, 1, :document, encode(sha256(convert_to(:document, 'UTF8')), 'hex'), 'draft') RETURNING kind`, { kind: JENIS_LAMA, document });
    const { kinds, versions } = await ringkasan();
    expect(versions.find((v) => v.kind === JENIS_LAMA)).toMatchObject({ version: `${JENIS_LAMA}-v1`, texts: [{ code: `${JENIS_LAMA}-v1.1`, scopes: ['asia-south1'] }] });
    expect(kinds.map((k) => k.kind)).not.toContain(JENIS_LAMA);
  });
});
