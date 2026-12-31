// RV-1.4 PR 2: teks yang disetujui karyawan datang dari katalog, dengan lokasi AI milik server yang membuka sesinya (Postgres).
// Spek: docs/designs/rv-1-4-pr2-layar-persetujuan.md bagian 6.2. Hanya memakai teks awal dari migrasi: suite lain memakai
// basis data yang sama, jadi tidak ada versi jenis sungguhan yang dipasang di sini.
const crypto = require('crypto');
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { checkConsentTexts } = require('../../src/server');
const { makeConfig, sessionSigner } = require('../helpers');

const run = process.env.DATABASE_URL ? describe : describe.skip;
/** Semua nama tempat yang muncul di teks yang dibaca karyawan, tanpa pengulangan. */
const tempat = (teks) => [...new Set(JSON.stringify(teks).match(/Singapura|Jakarta|Indonesia|Asia Pasifik|Amerika Serikat|Eropa|negara lain|Mumbai|India\b/g))];

run('RV-1.4 persetujuan dari katalog (Postgres)', () => {
  const stamp = crypto.randomUUID().slice(0, 8);
  const cfg = (env = {}) => makeConfig({
    APP_BASE_URL: 'https://elgos.test', DATABASE_URL: process.env.DATABASE_URL, DB_SCHEMA: process.env.DB_SCHEMA || 'ewi', ...env,
  });
  /** Server dengan pengaturan AI sendiri-sendiri di atas basis data yang sama. */
  const PENGATURAN = {
    singapura: {},
    jakarta: { BEDROCK_REGION: 'ap-southeast-3' },
    apac: { BEDROCK_MODEL_ID: 'apac.anthropic.claude-uji' },
    global: { BEDROCK_MODEL_ID: 'global.anthropic.claude-uji', AI_ALLOW_GLOBAL_PROFILE: 'true' },
    tanpaKalimat: { BEDROCK_REGION: 'eu-west-1' }, // tidak ada di teks awal
    suaraMumbai: { VOICE_LOCATION: 'asia-south1' },
    suaraAS: { VOICE_LOCATION: 'us-central1' },
    suaraASMumbai: { VOICE_LOCATION: 'us-central1,asia-south1' },
    suaraTanpaKalimat: { VOICE_LOCATION: 'europe-west1' },
    tanpaSuara: { VOICE_PROVIDER: 'none' },
  };
  const server = {};
  let db; let stores; let tenantId; let projectId; let karyawan;
  const tok = {};

  const sel = (sql, replacements = {}) => db.query(sql, { replacements, type: 'SELECT' });
  /** Undangan Training Needs baru. label: gap yang dibahas; akhiran "(ukur dampak)" dipasang modul Improvement Needs. */
  async function sesiTna(label = 'Analisis insiden') {
    const { id } = await stores.interviews.create(tenantId, { projectId, submodule: 'tna', intervieweeId: karyawan, triggerRecordIds: [] });
    await sel(`UPDATE lna_interview_sessions SET focus_kind = 'competency', focus_label = :label WHERE id = :id RETURNING id`, { id, label });
    return id;
  }
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });
  const buka = async (app, sid) => (await request(app).get(`/api/tna/sessions/${sid}`).set(as('karyawan'))).body.data;
  const setuju = (app, sid, body) => request(app).post(`/api/tna/sessions/${sid}/consent`).set(as('karyawan')).send(body);
  const galat = (res) => [res.status, res.body.error?.code, res.body.error?.message];
  /** Catatan persetujuan sebuah sesi di log audit organisasi. */
  const jejak = async (sid) => (await sel(
    `SELECT resource, meta FROM audit_logs WHERE tenant_id = :tenantId AND resource LIKE 'tna.interview%consent' AND meta->'objectIds' ? :sid ORDER BY id`, { tenantId, sid },
  )).map(({ resource, meta }) => ({ resource, consentVersion: meta.consentVersion, voiceConsentVersion: meta.voiceConsentVersion, textHash: meta.textHash }));
  /** Teks yang berlaku di server itu untuk satu saluran, menurut jenisnya. Jenis latihan tidak ikut. */
  async function teksBerlaku(app, channel) {
    const { kinds } = (await request(app).get('/api/platform/consent-texts').set(as('super'))).body.data;
    const teks = {};
    for (const k of kinds.filter((x) => x.channel === channel && !x.kind.startsWith('uji'))) {
      teks[k.kind] = (await request(app).get(`/api/consent-texts/${k.currentCode}`).set(as('karyawan'))).body.data;
    }
    return teks;
  }
  async function orang(key, role) {
    const email = `${key}-${stamp}@rv14.test`;
    const [{ id }] = await sel(`INSERT INTO users (tenant_id, email, name, role) VALUES (:tenantId, :email, :key, :role) RETURNING id`, { tenantId, email, key, role });
    tok[key] = await sessionSigner(cfg(), stores.authSessions).sign({ id, tenantId, role, email });
    return id;
  }

  beforeAll(async () => {
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    stores = createStores(db, { encryption: cfg().encryption });
    [{ id: tenantId }] = await sel('INSERT INTO tenants (slug, name) VALUES (:s, :s) RETURNING id', { s: `rv14b-${stamp}` });
    await sel(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite') RETURNING id`, { t: tenantId });
    for (const key of ['module.tna', 'voice.realtime', 'platform.console']) {
      await sel(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, :key, true) RETURNING key`, { t: tenantId, key });
    }
    karyawan = await orang('karyawan', 'learner');
    await orang('super', 'eta_admin');
    [{ id: projectId }] = await sel(`INSERT INTO lna_projects (tenant_id, name) VALUES (:t, 'RV-1.4') RETURNING id`, { t: tenantId });
    for (const [nama, env] of Object.entries(PENGATURAN)) server[nama] = createApp({ config: cfg(env), stores });
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id = :tenantId', { replacements: { tenantId }, transaction });
    });
    await db.close();
  });

  describe('lokasi AI di teks mengikuti pengaturan server', () => {
    const KETIK = [
      ['singapura', ['Singapura']],
      ['jakarta', ['Jakarta', 'Indonesia']],
      ['apac', ['negara lain', 'Asia Pasifik']],
      ['global', ['negara lain', 'Amerika Serikat', 'Eropa']],
    ];
    it('sesi Training Needs yang sama menyebut lokasi server tempat sesi itu dibuka', async () => {
      const sid = await sesiTna();
      for (const [nama, lokasi] of KETIK) {
        const sesi = await buka(server[nama], sid);
        expect(sesi).toMatchObject({ step: 'consent', consentText: { kind: 'tna' } });
        expect([nama, tempat(sesi.consentText)]).toEqual([nama, lokasi]);
      }
    });

    it.each(KETIK)('semua jenis wawancara ketik berlaku di server %s dan menyebut tepat %j', async (nama, lokasi) => {
      const teks = await teksBerlaku(server[nama], 'text');
      const JENIS = ['tna', 'tna-dampak', 'cca-pimpinan', 'cca-karyawan', 'dna-validasi', 'dna-posisi', 'dna-pareto', 'lim'];
      expect(Object.entries(teks).map(([kind, t]) => [kind, tempat(t)])).toEqual(JENIS.map((kind) => [kind, lokasi]));
    });

    it.each([
      ['singapura', ['Mumbai', 'India', 'Amerika Serikat']],
      ['suaraMumbai', ['Mumbai', 'India']],
      ['suaraAS', ['Amerika Serikat']],
      ['suaraASMumbai', ['Amerika Serikat', 'Mumbai', 'India']],
    ])('suara di server %s menyebut lokasi utama lalu cadangannya: %j', async (nama, lokasi) => {
      const teks = await teksBerlaku(server[nama], 'voice');
      expect(Object.entries(teks).map(([kind, t]) => [kind, tempat(t)])).toEqual([['tna-suara', lokasi]]);
    });
  });

  describe('hanya teks yang berlaku yang bisa disetujui', () => {
    it('kode dan hash teks yang ditampilkan masuk log audit, lalu teksnya tidak dikirim lagi', async () => {
      const sid = await sesiTna();
      const { consentText } = await buka(server.global, sid);
      expect(consentText.code).toBe('tna-v1.4');
      const res = await setuju(server.global, sid, { consentVersion: consentText.code });
      expect([res.status, res.body.data]).toEqual([200, { status: 'in_progress', consentVersion: 'tna-v1.4', question: expect.objectContaining({ speaker: 'ai' }) }]);

      expect(await jejak(sid)).toEqual([{ resource: 'tna.interview_consent', consentVersion: 'tna-v1.4', textHash: consentText.textHash }]);
      const dibacaLagi = await request(server.global).get('/api/consent-texts/tna-v1.4').set(as('karyawan'));
      expect(dibacaLagi.body.data).toEqual(consentText);
      const sesi = await buka(server.global, sid);
      expect(sesi).toMatchObject({ step: 'chat', consentVersion: 'tna-v1.4' });
      expect(sesi).not.toHaveProperty('consentText');
    });

    const BERUBAH = 'Teks persetujuan sudah berubah. Baca dan setujui teks tna-v1.1. Bila teksnya belum berganti, muat ulang halaman.';
    it.each([
      ['tanpa kode', undefined, [400, 'BAD_REQUEST', 'consentVersion wajib diisi (kode teks yang berlaku: tna-v1.1)']],
      ['kode sebelum ada katalog', 'tna-consent-id-v1.1', [409, 'CONSENT_VERSION_OUTDATED', BERUBAH]],
      ['kode teks jenis lain', 'tna-dampak-v1.1', [409, 'CONSENT_VERSION_OUTDATED', BERUBAH]],
      ['kode teks untuk pengaturan server lain', 'tna-v1.4', [409, 'CONSENT_VERSION_OUTDATED', BERUBAH]],
    ])('%s ditolak, dan wawancaranya belum dimulai', async (_nama, consentVersion, tolak) => {
      const sid = await sesiTna();
      expect(galat(await setuju(server.singapura, sid, { consentVersion }))).toEqual(tolak);
      expect(await buka(server.singapura, sid)).toMatchObject({ step: 'consent', consentAt: null });
      expect(await jejak(sid)).toEqual([]);
    });
  });

  it('pengaturan AI yang tidak punya kalimat lokasi: langkah persetujuannya tertutup', async () => {
    const sid = await sesiTna();
    expect(await buka(server.tanpaKalimat, sid)).toMatchObject({ step: 'consent', consentText: null });
    expect(galat(await setuju(server.tanpaKalimat, sid, { consentVersion: 'tna-v1.1' }))).toEqual([409, 'CONSENT_TEXT_PENDING', 'Teks persetujuan untuk wawancara ini belum terbit']);
    expect(await buka(server.tanpaKalimat, sid)).toMatchObject({ step: 'consent', consentAt: null });
  });

  it('penugasan wawancara yang sudah berakhir tidak membawa teks persetujuan', async () => {
    const sid = await sesiTna();
    await sel(`UPDATE lna_interview_sessions SET invite_expires_at = now() - interval '1 day' WHERE id = :sid RETURNING id`, { sid });
    const sesi = await buka(server.singapura, sid);
    expect(sesi.step).toBe('expired');
    expect(sesi).not.toHaveProperty('consentText');
  });

  it('halaman versi lama mengirim ulang kode dari consentVersionRequired, jadi jawaban sesi tidak lagi memuatnya', async () => {
    const sesi = await buka(server.singapura, await sesiTna());
    expect(Object.keys(sesi).filter((k) => /VersionRequired$/.test(k))).toEqual([]);
  });

  describe('menjawab dengan suara', () => {
    it('teks suara ikut di jawaban sesi, dan disetujui di samping teks utamanya', async () => {
      const sid = await sesiTna();
      const { voiceAvailable, hasVoiceConsent, consentText, voiceConsentText } = await buka(server.singapura, sid);
      expect([voiceAvailable, hasVoiceConsent, voiceConsentText?.code]).toEqual([true, false, 'tna-suara-v1.1']);
      const res = await setuju(server.singapura, sid, { consentVersion: consentText.code, mode: 'voice', voiceConsentVersion: voiceConsentText.code });
      expect([res.status, res.body.data]).toEqual([200, { status: 'in_progress', consentVersion: 'tna-v1.1', mode: 'voice', question: null }]);

      expect(await jejak(sid)).toEqual([
        { resource: 'tna.interview_consent', consentVersion: 'tna-v1.1', textHash: consentText.textHash },
        { resource: 'tna.interview_voice_consent', voiceConsentVersion: 'tna-suara-v1.1', textHash: voiceConsentText.textHash },
      ]);
      const sesi = await buka(server.singapura, sid);
      expect(sesi).toMatchObject({ step: 'chat', hasVoiceConsent: true });
      expect(sesi).not.toHaveProperty('voiceConsentText');
    });

    const BERUBAH = 'Teks persetujuan suara sudah berubah. Baca dan setujui teks tna-suara-v1.1. Bila teksnya belum berganti, muat ulang halaman.';
    it.each([
      ['tanpa kode suara', undefined, [400, 'BAD_REQUEST', 'voiceConsentVersion wajib diisi (kode teks yang berlaku: tna-suara-v1.1)']],
      ['kode suara sebelum ada katalog', 'tna-voice-consent-id-v0.3', [409, 'CONSENT_VERSION_OUTDATED', BERUBAH]],
      ['kode suara untuk lokasi lain', 'tna-suara-v1.3', [409, 'CONSENT_VERSION_OUTDATED', BERUBAH]],
    ])('%s ditolak, dan persetujuan utamanya ikut tidak tersimpan', async (_nama, voiceConsentVersion, tolak) => {
      const sid = await sesiTna();
      expect(galat(await setuju(server.singapura, sid, { consentVersion: 'tna-v1.1', mode: 'voice', voiceConsentVersion }))).toEqual(tolak);
      expect(await buka(server.singapura, sid)).toMatchObject({ step: 'consent', consentAt: null });
      expect(await jejak(sid)).toEqual([]);
    });

    it('lokasi suara yang tidak punya kalimat: hanya mengetik yang ditawarkan', async () => {
      const sid = await sesiTna();
      expect(await buka(server.suaraTanpaKalimat, sid)).toMatchObject({ voiceAvailable: false, voiceConsentText: null, consentText: { code: 'tna-v1.1' } });
      const suara = await setuju(server.suaraTanpaKalimat, sid, { consentVersion: 'tna-v1.1', mode: 'voice', voiceConsentVersion: 'tna-suara-v1.1' });
      expect(galat(suara)).toEqual([409, 'CONSENT_TEXT_PENDING', 'Teks persetujuan suara untuk wawancara ini belum terbit']);
      expect((await setuju(server.suaraTanpaKalimat, sid, { consentVersion: 'tna-v1.1' })).status).toBe(200);
    });
  });

  it('wawancara ukur dampak mendapat teksnya sendiri', async () => {
    const biasa = (await buka(server.singapura, await sesiTna('Analisis insiden'))).consentText;
    const dampak = (await buka(server.singapura, await sesiTna('Analisis insiden (ukur dampak)'))).consentText;
    expect([biasa.kind, biasa.code, dampak.kind, dampak.code]).toEqual(['tna', 'tna-v1.1', 'tna-dampak', 'tna-dampak-v1.1']);
    expect(dampak.blocks[1].text).toMatch(/^Wawancara ulang ini membantu perusahaan menilai apakah tindakan perbaikan/);
  });

  describe('saat server menyala, jenis yang tertutup tercatat di log', () => {
    const catatan = async (app) => {
      const log = jest.spyOn(console, 'error').mockImplementation(() => {});
      try {
        await checkConsentTexts(app.locals.consentTexts);
        return log.mock.calls.map(([baris]) => baris);
      } finally { log.mockRestore(); }
    };
    const denganIsi = (list) => createApp({ config: cfg(), stores: { ...stores, consentTexts: { ...stores.consentTexts, list } } });
    const PASANG = 'sampai teksnya dipasang (docs/ewi/teks-persetujuan.md).';

    it('tidak ada catatan bila semua teksnya berlaku, juga bila suara sengaja dimatikan', async () => {
      expect([await catatan(server.singapura), await catatan(server.tanpaSuara)]).toEqual([[], []]);
    });

    it('pengaturan AI tanpa kalimat lokasi: satu baris untuk tiap jenis, tanpa jenis latihan', async () => {
      expect(await catatan(server.tanpaKalimat)).toEqual(['tna', 'tna-dampak', 'cca-pimpinan', 'cca-karyawan', 'dna-validasi', 'dna-posisi', 'dna-pareto', 'lim'].map((kind) => (
        `Teks persetujuan ${kind}: tidak ada kalimat lokasi untuk pengaturan AI server ini (in-region:eu-west-1). Wawancaranya tertutup ${PASANG}`)));
      expect(await catatan(server.suaraTanpaKalimat)).toEqual([
        `Teks persetujuan tna-suara: tidak ada kalimat lokasi untuk pengaturan AI server ini (europe-west1). Pilihan Suara tidak ditawarkan ${PASANG}`]);
    });

    it('katalog kosong', async () => {
      const baris = await catatan(denganIsi(async () => []));
      expect(baris).toHaveLength(8);
      expect(baris).toEqual(expect.arrayContaining([
        `Teks persetujuan tna: belum ada versi. Wawancaranya tertutup ${PASANG}`,
        `Teks persetujuan tna-suara: belum ada versi. Pilihan Suara tidak ditawarkan ${PASANG}`,
      ]));
    });

    it('katalog yang gagal dibaca tidak menghentikan server', async () => {
      expect(await catatan(denganIsi(async () => { throw new Error('koneksi putus'); }))).toEqual(['Pemeriksaan teks persetujuan gagal: koneksi putus']);
    });
  });
});
