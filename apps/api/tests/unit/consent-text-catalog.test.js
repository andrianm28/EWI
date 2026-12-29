// RV-1.4 PR 3: apakah persetujuan lama masih berlaku, dan apakah lokasi AI yang disetujui masih lokasi AI server ini.
// Spek: docs/designs/rv-1-4-pr3-setuju-ulang.md bagian 3.1 dan 6.1. Store-nya di memori, karena versi 2 dari jenis yang dibaca
// karyawan tidak bisa dipasang di basis data uji: katalognya hanya bisa ditambah, dan suite lain membacanya.
const { createConsentTextCatalog, serverScopesOf } = require('../../src/core/consent-texts');
const { prepare } = require('../../src/core/consent-texts/document');
const { createVoiceEligibility } = require('../../src/modules/voice/eligibility');
const { makeConfig } = require('../helpers');

const versi1 = (kind) => require(`../../migrations/20261225010410-consent-text-drafts/${kind}-v1.json`);
/** Versi berikutnya dari teks awal satu jenis; `ubah` mengubah salinan isinya. */
function versi(sequence, kind, ubah = () => {}) {
  const doc = structuredClone({ ...versi1(kind), sequence });
  ubah(doc.text);
  return doc;
}
const isiBaru = (text) => { text.statement = `${text.statement} Isi ini baru.`; };
/** Kalimat lokasi yang sudah ada (n) sekarang juga benar untuk lokasi AI ini. */
const tambahCakupan = (n, cakupan) => (text) => { text.aiLocations[n - 1].scopes.push(cakupan); };
const APAC = { BEDROCK_MODEL_ID: 'apac.anthropic.claude-uji' };
const SYDNEY = { BEDROCK_REGION: 'ap-southeast-2' };

/** Katalog berisi versi-versi itu, seperti yang terlihat di server dengan pengaturan AI ini. */
function katalog(dokumen, env = {}) {
  const terbaruDulu = dokumen.map((doc) => prepare(doc)).sort((a, b) => b.sequence - a.sequence);
  return createConsentTextCatalog({
    store: {
      list: async () => terbaruDulu,
      newest: async (kind) => terbaruDulu.find((d) => d.kind === kind) || null,
      find: async (kind, sequence) => terbaruDulu.find((d) => d.kind === kind && d.sequence === sequence) || null,
    },
    serverScopes: serverScopesOf(makeConfig(env)),
  });
}

describe('RV-1.4 teks yang disetujui masih berlaku', () => {
  it('versi yang disetujui adalah versi terbaru', async () => {
    expect(await katalog([versi1('tna')]).stillAgreed('tna-v1.1')).toBe(true);
  });

  it('versi baru dengan isi yang sama persis: karyawan tidak ditanya lagi', async () => {
    expect(await katalog([versi1('tna'), versi(2, 'tna')]).stillAgreed('tna-v1.1')).toBe(true);
  });

  it('versi baru dengan isi lain: persetujuan versi sebelumnya tidak berlaku lagi', async () => {
    const isi = katalog([versi1('tna'), versi(2, 'tna', isiBaru)]);
    expect([await isi.stillAgreed('tna-v1.1'), await isi.stillAgreed('tna-v2.1')]).toEqual([false, true]);
  });

  it('tidak ada kalimat lokasi untuk server ini: tidak ada persetujuan yang berlaku', async () => {
    const isi = katalog([versi1('tna')], SYDNEY);
    expect([await isi.stillAgreed('tna-v1.1'), await isi.stillAgreed('tna-v1.4')]).toEqual([false, false]);
  });

  it.each(['tna-consent-id-v1.0', 'tna-consent-id-v1.1', 'dna-posisi-consent-id-v1.0', 'tna-v9.1', '', null, undefined])(
    'kode %j, dari sebelum ada katalog atau tidak dikenal: tidak berlaku', async (kode) => {
      expect(await katalog([versi1('tna'), versi1('dna-posisi')]).stillAgreed(kode)).toBe(false);
    });
});

describe('RV-1.4 persetujuan menjawab dengan suara masih berlaku', () => {
  const setujuSuara = { voiceConsentAt: new Date(), voiceConsentVersion: 'tna-suara-v1.1' };
  const bolehBersuara = (dokumen, sesi = setujuSuara) => createVoiceEligibility({ consentTexts: katalog(dokumen, { VOICE_PROVIDER: 'fake' }) }).hasVoiceConsent(sesi);

  it('versi baru dengan isi yang sama persis: suara tetap bisa disambungkan; dengan isi lain: tidak', async () => {
    expect(await bolehBersuara([versi1('tna-suara')])).toBe(true);
    expect(await bolehBersuara([versi1('tna-suara'), versi(2, 'tna-suara')])).toBe(true);
    expect(await bolehBersuara([versi1('tna-suara'), versi(2, 'tna-suara', isiBaru)])).toBe(false);
  });

  it('karyawan yang belum pernah menyetujui suara tidak bisa menyambungkannya', async () => {
    expect(await bolehBersuara([versi1('tna-suara')], { voiceConsentAt: null, voiceConsentVersion: null })).toBe(false);
  });
});

describe('RV-1.4 lokasi AI yang disetujui masih lokasi AI server ini', () => {
  it('hanya kalimat untuk pengaturan server ini yang cocok', async () => {
    const [singapura, apac, sydney] = [{}, APAC, SYDNEY].map((env) => katalog([versi1('tna')], env));
    const kode = ['tna-v1.1', 'tna-v1.2', 'tna-v1.3', 'tna-v1.4'];
    expect(await Promise.all(kode.map(singapura.locationAgreed))).toEqual([true, false, false, false]);
    expect(await Promise.all(kode.map(apac.locationAgreed))).toEqual([false, false, true, false]);
    expect(await Promise.all(kode.map(sydney.locationAgreed))).toEqual([false, false, false, false]);
  });

  it('versi baru dengan isi lain tidak mengubah lokasi yang sudah disetujui', async () => {
    expect(await katalog([versi1('tna'), versi(2, 'tna', isiBaru)]).locationAgreed('tna-v1.1')).toBe(true);
  });

  it('kalimat yang sama belakangan mencakup server ini: persetujuan lama ikut cocok, juga setelah versi sesudahnya terpasang', async () => {
    const meluas = versi(2, 'tna', tambahCakupan(3, 'in-region:ap-southeast-2'));
    const dua = katalog([versi1('tna'), meluas], SYDNEY);
    expect([await dua.stillAgreed('tna-v1.3'), await dua.locationAgreed('tna-v1.3')]).toEqual([true, true]);
    const tiga = katalog([versi1('tna'), meluas, versi(3, 'tna', isiBaru)], SYDNEY);
    expect([await tiga.stillAgreed('tna-v1.3'), await tiga.locationAgreed('tna-v1.3')]).toEqual([false, true]);
    expect(await tiga.locationAgreed('tna-v1.1')).toBe(false); // yang ini menyetujui Singapura
  });

  it.each(['tna-consent-id-v1.0', 'tna-consent-id-v1.1', 'dna-posisi-consent-id-v1.0'])('kode lama %s menyebut Singapura', async (kode) => {
    const isi = [versi1('tna'), versi1('dna-posisi')];
    expect([await katalog(isi).locationAgreed(kode), await katalog(isi, APAC).locationAgreed(kode)]).toEqual([true, false]);
  });

  it.each(['cca-consent-id-v1.0', 'tna-v9.1', 'uji', '', null, undefined])('kode %j tidak pernah cocok', async (kode) => {
    expect(await katalog([versi1('tna')]).locationAgreed(kode)).toBe(false);
  });
});
