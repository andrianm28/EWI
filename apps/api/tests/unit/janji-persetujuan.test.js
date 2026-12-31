// RV-1.4: tiap kalimat yang dibaca karyawan sebelum menyetujui wawancara dipasangkan dengan penjaganya di
// docs/ewi/janji-persetujuan.md. Aturannya diuji di sini dengan contoh kecil, lalu dijalankan atas tabel yang sebenarnya.
// Spek: docs/designs/rv-1-4-pr3-setuju-ulang.md 3.8.
const fs = require('node:fs');
const path = require('node:path');
const { periksaJanji } = require('../pemeriksa-janji');
const { KINDS } = require('../../src/core/consent-texts/document');

const teks = (kind, paragraf, item, lokasi) => ({
  kind,
  text: {
    blocks: [{ type: 'heading', text: 'Sebelum mulai: tentang wawancara ini' }, { type: 'paragraph', text: paragraf }, { type: 'list', items: [item] }, { type: 'ai_location' }],
    aiLocations: [{ scopes: ['di-sini'], text: lokasi }],
    statement: 'Saya setuju.',
  },
});
const TABEL = `
| Kalimat | Jenis | Penjaga |
| --- | --- | --- |
| Anda bisa berhenti kapan saja. | \`satu\` | Test 1, Prosedur 1 |
| Apa yang dilihat HR? | \`satu\` | Bukan janji: pertanyaan |
| HR hanya melihat skornya. | \`satu\` | Test 2 |
| Percakapan disimpan terenkripsi. | \`dua\`, \`satu\` | Test 2 |
| Diproses di Singapura. | \`satu\` | Test 1 |
| Diproses di Jakarta. | \`dua\` | Test 1 |
| Saya setuju. | \`dua\`, \`satu\` | Bukan janji: pernyataan karyawan |
| Tidak untuk promosi. | \`dua\` | Menunggu PR #96, Prosedur 1 |

| Nomor | Berkas | Judul |
| --- | --- | --- |
| 1 | \`berhenti.test.js\` | karyawan berhenti lalu melanjutkan |
| 2 | \`hr.test.js\` | HR melihat %s, bukan percakapannya |

| Kalimat | Berkas e2e | Penjaga |
| --- | --- | --- |
| Asisten AI mengajukan … pertanyaan tentang …. | \`layar.spec.ts\` | Test 1 |
`;
const BERKAS = {
  'berhenti.test.js': "  it('karyawan berhenti lalu melanjutkan', async () => {",
  'hr.test.js': "  it.each(['skor'])('HR melihat %s, bukan percakapannya', async (x) => {",
  'layar.spec.ts': "    fakta: 'Asisten AI mengajukan 3 pertanyaan tentang Eskalasi Insiden.',",
};
/** Contoh yang lengkap; tiap kasus mengubah satu bagiannya. */
const periksa = ({ tabel = (t) => t, berkas = {}, teksLain = [], prosedur = '## Prosedur 1: Sukarela', prSudahAda = { 96: false } } = {}) => periksaJanji({
  teks: [
    teks('satu', '**Anda** bisa berhenti kapan saja. Apa yang dilihat HR? HR hanya melihat skornya.', 'Percakapan disimpan **terenkripsi**.', 'Diproses di Singapura.'),
    teks('dua', 'Tidak untuk promosi.', 'Percakapan disimpan terenkripsi.', 'Diproses di Jakarta.'),
    ...teksLain,
  ],
  tabel: tabel(TABEL),
  prosedur,
  baca: (nama) => ({ ...BERKAS, ...berkas })[nama] ?? null,
  prSudahAda,
});
const baris = (awal) => new RegExp(`^\\| ${awal}.*\\n`, 'm');
const hapus = (awal) => (t) => t.replace(baris(awal), '');
const ganda = (awal) => (t) => t.replace(baris(awal), '$&$&');
const ganti = (dari, ke) => (t) => t.replace(dari, ke);

describe('aturan pemeriksa tabel janji', () => {
  it('contoh yang lengkap tidak punya temuan', () => {
    expect(periksa()).toEqual([]);
  });

  it('dokumen yang tabelnya hilang tidak lolos', () => {
    expect(periksa({ tabel: () => '# Janji persetujuan' })).toHaveLength(9); // delapan kalimat, dan prosedur yang tidak terpakai
  });

  it.each([
    ['kalimat paragraf tanpa baris', { tabel: hapus('HR hanya') }, ['Belum ada barisnya: "HR hanya melihat skornya."']],
    ['kalimat lokasi AI tanpa baris', { tabel: hapus('Diproses di Jakarta') }, ['Belum ada barisnya: "Diproses di Jakarta."']],
    ['kalimat dengan dua baris', { tabel: ganda('Percakapan disimpan') }, ['Barisnya lebih dari satu: "Percakapan disimpan terenkripsi."']],
    ['baris yang kalimatnya tidak ada di teks mana pun', { tabel: ganti('HR hanya melihat skornya', 'HR melihat skornya') },
      ['Belum ada barisnya: "HR hanya melihat skornya."', 'Tidak ada di teks mana pun: "HR melihat skornya."']],
    ['jenis yang kurang', { tabel: ganti('`dua`, `satu` | Test 2', '`satu` | Test 2') }, ['Jenisnya seharusnya dua, satu: "Percakapan disimpan terenkripsi."']],
    ['jenis yang berlebih', { tabel: ganti('`satu` | Test 1, Prosedur 1', '`dua`, `satu` | Test 1, Prosedur 1') }, ['Jenisnya seharusnya satu: "Anda bisa berhenti kapan saja."']],
    ['jenis lain mulai memakai kalimat yang sudah ada', { teksLain: [teks('tiga', 'Anda bisa berhenti kapan saja.', 'Tidak untuk promosi.', 'Diproses di Jakarta.')] }, [
      'Jenisnya seharusnya satu, tiga: "Anda bisa berhenti kapan saja."', 'Jenisnya seharusnya dua, satu, tiga: "Saya setuju."',
      'Jenisnya seharusnya dua, tiga: "Tidak untuk promosi."', 'Jenisnya seharusnya dua, tiga: "Diproses di Jakarta."']],
    ['baris tanpa penjaga', { tabel: ganti('`satu` | Test 2 |', '`satu` |  |') }, ['Penjaganya tidak dikenal (""): "HR hanya melihat skornya."']],
    ['penjaga yang salah tulis', { tabel: ganti('`satu` | Test 2 |', '`satu` | Test 2 dan Prosedur 1 |') }, ['Penjaganya tidak dikenal ("Test 2 dan Prosedur 1"): "HR hanya melihat skornya."']],
    ['"Bukan janji" tanpa alasan', { tabel: ganti('Bukan janji: pertanyaan', 'Bukan janji') }, ['Penjaganya tidak dikenal ("Bukan janji"): "Apa yang dilihat HR?"']],
    ['test yang nomornya tidak ada', { tabel: ganti('| Test 1, Prosedur 1 |', '| Test 7, Prosedur 1 |') }, ['Test 7 tidak ada: "Anda bisa berhenti kapan saja."']],
    ['prosedur yang nomornya tidak ada', { tabel: ganti('| Test 1, Prosedur 1 |', '| Test 1, Prosedur 4 |') }, ['Prosedur 4 tidak ada: "Anda bisa berhenti kapan saja."']],
    ['test yang tidak menjaga kalimat mana pun', { tabel: ganti('| 2 | `hr.test.js`', '| 3 | `berhenti.test.js` | karyawan berhenti lalu melanjutkan |\n| 2 | `hr.test.js`') }, ['Test 3 tidak menjaga kalimat mana pun']],
    ['prosedur yang tidak menjaga kalimat mana pun', { prosedur: '## Prosedur 1: Sukarela\n\n## Prosedur 2: Promosi' }, ['Prosedur 2 tidak menjaga kalimat mana pun']],
    ['nomor test yang dipakai dua kali', { tabel: ganti('| 2 | `hr.test.js`', '| 2 | `berhenti.test.js` | karyawan berhenti lalu melanjutkan |\n| 2 | `hr.test.js`') }, ['Nomor Test 2 dipakai lebih dari sekali']],
    ['judul test yang berganti', { berkas: { 'berhenti.test.js': "  it('karyawan berhenti sebentar', async () => {" } }, ['Test 1 tidak ada di berhenti.test.js: "karyawan berhenti lalu melanjutkan"']],
    ['judul yang hanya ada di komentar', { berkas: { 'berhenti.test.js': "  // it: 'karyawan berhenti lalu melanjutkan'," } }, ['Test 1 tidak ada di berhenti.test.js: "karyawan berhenti lalu melanjutkan"']],
    ['test yang dilewati', { berkas: { 'berhenti.test.js': "  it.skip('karyawan berhenti lalu melanjutkan', async () => {" } }, ['Test 1 tidak ada di berhenti.test.js: "karyawan berhenti lalu melanjutkan"']],
    ['test dengan beberapa contoh yang dilewati', { berkas: { 'hr.test.js': "  it.each([1])('HR melihat namanya', () => {});\n  it.skip.each([\n    ['skor'],\n  ])('HR melihat %s, bukan percakapannya', async (x) => {" } }, ['Test 2 tidak ada di hr.test.js: "HR melihat %s, bukan percakapannya"']],
    ['test yang dijadikan komentar', { berkas: { 'berhenti.test.js': "  // it('karyawan berhenti lalu melanjutkan', async () => {" } }, ['Test 1 tidak ada di berhenti.test.js: "karyawan berhenti lalu melanjutkan"']],
    ['test di dalam komentar blok', { berkas: { 'berhenti.test.js': "  /*\n  it('karyawan berhenti lalu melanjutkan', async () => {});\n  */" } }, ['Test 1 tidak ada di berhenti.test.js: "karyawan berhenti lalu melanjutkan"']],
    ['test di dalam kelompok yang dilewati', { berkas: { 'berhenti.test.js': "describe.skip('wawancara', () => {\n  it('karyawan berhenti lalu melanjutkan', async () => {});\n});" } }, ['Test 1 tidak ada di berhenti.test.js: "karyawan berhenti lalu melanjutkan"']],
    ['berkas test yang dipindah', { berkas: { 'hr.test.js': null } }, ['Test 2 tidak ada di hr.test.js: "HR melihat %s, bukan percakapannya"']],
    ['kalimat fakta sesi yang berganti di layar', { berkas: { 'layar.spec.ts': "    fakta: 'Asisten AI mengajukan 3 pertanyaan.'," } }, ['Tidak ditemukan di layar.spec.ts: "Asisten AI mengajukan … pertanyaan tentang …."']],
    ['penjaga kalimat fakta sesi yang tidak ada', { tabel: ganti('`layar.spec.ts` | Test 1 |', '`layar.spec.ts` | Test 9 |') }, ['Test 9 tidak ada: "Asisten AI mengajukan … pertanyaan tentang …."']],
    ['PR yang ditunggu sudah masuk', { prSudahAda: { 96: true } }, ['PR #96 sudah masuk, ganti penjaganya: "Tidak untuk promosi."']],
    ['PR yang ditunggu belum punya pemicu', { prSudahAda: {} }, ['PR #96 belum punya pemicu di test ini: "Tidak untuk promosi."']],
  ])('%s', (_nama, ubah, temuan) => {
    expect(periksa(ubah)).toEqual(temuan);
  });
});

describe('janji di teks persetujuan', () => {
  const ROOT = path.resolve(__dirname, '../../../..');
  const baca = (nama) => { try { return fs.readFileSync(path.join(ROOT, nama), 'utf8'); } catch { return null; } };
  /** Versi 1 ikut migrasi, tiap migrasi teks punya foldernya; versi berikutnya disimpan di folder dokumentasi sebelum dipasang lewat API. */
  const MIGRASI = 'apps/api/migrations';
  const folderMigrasi = fs.readdirSync(path.join(ROOT, MIGRASI), { withFileTypes: true }).filter((f) => f.isDirectory()).map((f) => `${MIGRASI}/${f.name}`);
  const semuaTeks = [...folderMigrasi, 'docs/ewi/teks-persetujuan']
    .flatMap((folder) => fs.readdirSync(path.join(ROOT, folder)).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(baca(`${folder}/${f}`))));

  it('tiap kalimat yang dibaca karyawan punya penjaga yang ada', () => {
    // jenis baru yang teksnya belum terbaca di sini tidak boleh lolos diam-diam
    expect([...new Set(semuaTeks.map((t) => t.kind))].sort()).toEqual(Object.keys(KINDS).filter((k) => !KINDS[k].practice).sort());
    expect(periksaJanji({
      teks: semuaTeks,
      tabel: baca('docs/ewi/janji-persetujuan.md'),
      prosedur: baca('docs/ewi/prosedur-janji-persetujuan.md'),
      baca,
      // Pemicu tiap "Menunggu PR #N": kode yang hanya ada setelah PR itu masuk
      prSudahAda: {},
    })).toEqual([]);
  });
});
