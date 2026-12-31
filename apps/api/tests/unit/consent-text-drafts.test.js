// RV-1.4 PR 2: teks persetujuan awal yang dipasang migrasi 20261225010410 untuk semua jenis wawancara.
// Spek: docs/designs/rv-1-4-pr2-layar-persetujuan.md bagian 3.6, 3.7, dan 6.1.
const fs = require('fs');
const path = require('path');
const { KINDS, prepare, textsOf, locationWarnings } = require('../../src/core/consent-texts/document');
const { DRAFT_HASHES } = require('../../migrations/20261225010410-consent-text-drafts.js');
const { DRAFT_HASH } = require('../../migrations/20261231000400-teks-persetujuan-dna-pareto.js');

const FOLDER = path.join(__dirname, '../../migrations/20261225010410-consent-text-drafts');
// Teks awal jenis yang datang belakangan punya migrasinya sendiri
const FOLDER_PARETO = path.join(__dirname, '../../migrations/20261231000400-teks-persetujuan-dna-pareto');
const HASH_AWAL = { ...DRAFT_HASHES, 'dna-pareto': DRAFT_HASH };
const teksAwal = [FOLDER, FOLDER_PARETO].flatMap((folder) => fs.readdirSync(folder).map((nama) => [nama, JSON.parse(fs.readFileSync(path.join(folder, nama), 'utf8'))]));
// Pengaturan AI yang punya kalimat lokasi sejak rilis ini (spek 3.7)
const CAKUPAN = {
  text: ['in-region:ap-southeast-1', 'in-region:ap-southeast-3', 'cross-region:apac', 'cross-region:global'],
  voice: ['asia-south1,us-central1', 'asia-south1', 'us-central1', 'us-central1,asia-south1'],
};

describe('RV-1.4 teks persetujuan awal', () => {
  it('tiap jenis yang dipakai layar punya tepat satu teks awal, dan jenis latihan tidak', () => {
    expect(teksAwal.map(([nama]) => nama).sort()).toEqual([
      'cca-karyawan-v1.json', 'cca-pimpinan-v1.json', 'dna-pareto-v1.json', 'dna-posisi-v1.json', 'dna-validasi-v1.json',
      'lim-v1.json', 'tna-dampak-v1.json', 'tna-suara-v1.json', 'tna-v1.json',
    ]);
    const jenis = teksAwal.map(([, doc]) => doc.kind).sort();
    expect(Object.keys(KINDS).filter((kind) => !KINDS[kind].practice).sort()).toEqual(jenis);
    expect(Object.keys(HASH_AWAL).sort()).toEqual(jenis);
  });

  it.each(teksAwal)('%s sah, berstatus draf, dan isinya sama dengan hash yang dikunci migrasi', (nama, doc) => {
    expect(prepare(doc)).toMatchObject({ kind: doc.kind, sequence: 1, legalStatus: 'draft', legalReference: null, hash: HASH_AWAL[doc.kind] });
    expect(nama).toBe(`${doc.kind}-v1.json`);
  });

  it.each(teksAwal)('%s menyebut lokasi AI hanya di kalimat lokasinya, satu untuk tiap pengaturan server', (_nama, doc) => {
    expect(textsOf(prepare(doc)).map((t) => t.scopes)).toEqual(CAKUPAN[KINDS[doc.kind].channel].map((scope) => [scope]));
    expect(locationWarnings(doc.text)).toEqual([]);
  });

  // docs/designs/pareto-wawancara-kompetensi.md bagian 5: skornya menjadi syarat promosi, jadi teksnya tidak boleh menyangkalnya
  it('dna-pareto menyebut pemakaian untuk promosi dan tidak menulis "bukan penilaian kinerja"', () => {
    const isi = JSON.stringify(teksAwal.find(([, doc]) => doc.kind === 'dna-pareto')[1].text);
    expect(isi).toContain('Skor yang disetujui HR dapat menjadi salah satu dasar rekomendasi promosi. Keputusannya tetap di tangan atasan dan HR.');
    expect(isi).not.toMatch(/bukan penilaian kinerja/);
  });

  // HR bisa mengundang semua karyawan di satu jabatan, termasuk yang skornya sudah memenuhi target atau belum dinilai
  it.each([
    ['tna', 'Asisten AI memakai topik wawancara ini, daftar kompetensi jabatan Anda, dan, bila ada, target kerja Anda yang belum tercapai beserta angkanya.'],
    ['tna-dampak', 'Asisten AI memakai topik wawancara ini dan daftar kompetensi jabatan Anda.'],
    ['tna-suara', 'Google Gemini Live juga menerima topik wawancara ini, daftar kompetensi jabatan Anda, dan, bila ada, target kerja Anda yang belum tercapai beserta angkanya.'],
  ])('%s menyebut yang diterima AI tanpa menilai skor karyawan', (jenis, kalimat) => {
    const isi = JSON.stringify(teksAwal.find(([, doc]) => doc.kind === jenis)[1].text);
    expect(isi).toContain(kalimat);
    expect(isi).not.toContain('skor');
  });
});
