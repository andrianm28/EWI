// RV-1.4: dokumen teks persetujuan (validasi, hash, kode, kalimat lokasi AI, peringatan).
// Spek: docs/designs/rv-1-4-persetujuan.md bagian 3.2, 3.6, dan 6.1.
const { prepare, textsOf, parseCode, versionOf, locationWarnings } = require('../../src/core/consent-texts/document');
const { CONSENT_VERSIONS, VOICE_CONSENT_VERSIONS } = require('../../src/core/consent');
const UJI = require('../fixtures/consent-texts/uji-v1.json');
const SUARA = require('../fixtures/consent-texts/uji-suara-v1.json');

// Dihitung di luar kode ini: jq -cjS '{kind, text}' <berkas> | sha256sum
const HASH_UJI = '58d4ce19df366811107153d21bd8c30f347553a6f6214794e0fc7fe56b2957fe';
const HASH_SUARA = 'ea4535a7ca0e42a99d0f4886a630f09803460e4916b8e9e52f832e571210207b';
// jq -cjS '{kind, statement, blocks}' atas teks yang kalimat lokasinya sudah terisi | sha256sum
const HASH_TEKS = {
  'uji-v1.1': 'e50de73b31a98f1f25348721b4359e19d4d784d1bb1a1d399ca12d5f424381f8',
  'uji-v1.2': 'a1609ba6608c1a02b751a1afb326fad573555fd55b6c60434d0c007b4106af38',
  'uji-suara-v1.1': 'c63186dc785572ad5e3c2cf1d9bff9b36009521f449488098ba7874a9092b747',
  'uji-suara-v1.2': '10e8dfe832fa4d83a662ccd975249a13c0b7cc289e9dc5e1f18910514ed7db8b',
};

/** Salinan dokumen uji yang bagian text-nya diubah. */
const dengan = (ubah, dasar = UJI) => { const d = structuredClone(dasar); ubah(d.text, d); return d; };

/** Masalah yang dilaporkan untuk sebuah dokumen; kosong bila dokumennya sah. */
function masalah(doc) {
  try { prepare(doc); return []; } catch (e) {
    if (!e.details) throw e;
    expect(e).toMatchObject({ status: 400, code: 'BAD_REQUEST', message: `Dokumen teks persetujuan belum sah (${e.details.length} masalah)` });
    return e.details;
  }
}
const ulang = (n, isi) => Array.from({ length: n }, (_x, i) => (typeof isi === 'function' ? isi(i) : isi));

describe('RV-1.4 dokumen teks persetujuan', () => {
  describe('hash dokumen', () => {
    it.each([['uji', UJI, HASH_UJI], ['uji-suara', SUARA, HASH_SUARA]])('%s: sama dengan hitungan jq atas berkasnya', (_nama, doc, hash) => {
      expect(prepare(doc)).toMatchObject({ kind: doc.kind, sequence: 1, legalStatus: 'draft', legalReference: null, hash });
    });

    it('tidak berubah oleh urutan kunci, nomor urut, atau pengesahan legal', () => {
      const { text, ...lain } = UJI;
      const acak = { text: { statement: text.statement, aiLocations: text.aiLocations.map(({ scopes, text: t }) => ({ text: t, scopes })), blocks: text.blocks }, ...lain };
      expect(prepare(acak).hash).toBe(HASH_UJI);
      expect(prepare({ ...UJI, sequence: 7 }).hash).toBe(HASH_UJI);
      expect(prepare({ ...UJI, legalStatus: 'final', legalReference: 'LEGAL-2026-12' })).toMatchObject({ hash: HASH_UJI, legalStatus: 'final', legalReference: 'LEGAL-2026-12' });
    });

    it('berubah bila satu karakter isinya berubah', () => {
      expect(prepare(dengan((t) => { t.statement = t.statement.replace('.', '!'); })).hash).not.toBe(HASH_UJI);
      expect(prepare(dengan((t) => { t.blocks.reverse(); })).hash).not.toBe(HASH_UJI);
    });
  });

  describe('masalah yang dilaporkan', () => {
    const PARAGRAF = { type: 'paragraph', text: 'Isi' };
    const paragraf = (text) => dengan((t) => { t.blocks[1].text = text; });

    it.each([
      ['bukan objek', [UJI], 'dokumen: harus objek JSON'],
      ['kosong', null, 'dokumen: harus objek JSON'],
      ['kunci asing di dokumen', { ...UJI, code: 'uji-v1' }, 'code: kunci tidak dikenal'],
      ['kunci asing di text', dengan((t) => { t.judul = 'x'; }), 'text.judul: kunci tidak dikenal'],
      ['kunci asing di blok', dengan((t) => { t.blocks[0].teks = 'x'; }), 'text.blocks[0].teks: kunci tidak dikenal'],
      ['kunci asing di blok lokasi', dengan((t) => { t.blocks[4].text = 'di Singapura'; }), 'text.blocks[4].text: kunci tidak dikenal'],
      ['kunci asing di kalimat lokasi', dengan((t) => { t.aiLocations[1].region = 'x'; }), 'text.aiLocations[1].region: kunci tidak dikenal'],
      ['jenis tidak dikenal', { ...UJI, kind: 'tna' }, 'kind: harus salah satu dari uji, uji-suara'],
      ['jenis bernama milik Object', { ...UJI, kind: 'toString' }, 'kind: harus salah satu dari uji, uji-suara'],
      ['jenis berupa larik', { ...UJI, kind: ['uji'] }, 'kind: harus salah satu dari uji, uji-suara'],
      ...[0, 1000000, 1.5, '1', undefined].map((sequence) => [`nomor urut ${JSON.stringify(sequence)}`, { ...UJI, sequence }, 'sequence: harus bilangan bulat 1 sampai 999999']),
      ['status legal lain', { ...UJI, legalStatus: 'sah' }, 'legalStatus: harus draft atau final'],
      ['final tanpa rujukan', { ...UJI, legalStatus: 'final' }, 'legalReference: harus teks 1 sampai 200 karakter dan tidak hanya spasi'],
      ['rujukan terlalu panjang', { ...UJI, legalStatus: 'final', legalReference: 'x'.repeat(201) }, 'legalReference: harus teks 1 sampai 200 karakter dan tidak hanya spasi'],
      ['draf dengan rujukan', { ...UJI, legalReference: 'LEGAL-1' }, 'legalReference: hanya diisi bila legalStatus final'],
      ['draf dengan rujukan null', { ...UJI, legalReference: null }, 'legalReference: hanya diisi bila legalStatus final'],
      ['text bukan objek', { ...UJI, text: 'Persetujuan' }, 'text: harus objek'],
      ['blok bukan objek', dengan((t) => { t.blocks[2] = 'Judul'; }), 'text.blocks[2]: harus objek'],
      ['kalimat lokasi bukan objek', dengan((t) => { t.aiLocations[1] = null; }), 'text.aiLocations[1]: harus objek'],
      ['tanpa blok', dengan((t) => { t.blocks = []; }), 'text.blocks: harus larik berisi 1 sampai 60'],
      ['61 blok', dengan((t) => { t.blocks = [{ type: 'ai_location' }, ...ulang(60, PARAGRAF)]; }), 'text.blocks: harus larik berisi 1 sampai 60'],
      ['daftar bukan larik', dengan((t) => { t.blocks[3].items = 'x'; }), 'text.blocks[3].items: harus larik berisi 1 sampai 20'],
      ['21 butir', dengan((t) => { t.blocks[3].items = ulang(21, 'x'); }), 'text.blocks[3].items: harus larik berisi 1 sampai 20'],
      ['tanpa kalimat lokasi', dengan((t) => { delete t.aiLocations; }), 'text.aiLocations: harus larik berisi 1 sampai 8'],
      ['9 kalimat lokasi', dengan((t) => { t.aiLocations = ulang(9, (i) => ({ scopes: [`in-region:r-${i}`], text: 'x' })); }), 'text.aiLocations: harus larik berisi 1 sampai 8'],
      ['kalimat lokasi tanpa cakupan', dengan((t) => { t.aiLocations[0].scopes = []; }), 'text.aiLocations[0].scopes: harus larik berisi 1 sampai 8'],
      ['9 cakupan', dengan((t) => { t.aiLocations[0].scopes = ulang(9, (i) => `in-region:r-${i}`); }), 'text.aiLocations[0].scopes: harus larik berisi 1 sampai 8'],
      ['jenis blok tidak dikenal', dengan((t) => { t.blocks[1] = { type: 'html', html: '<b>' }; }), 'text.blocks[1].type: harus salah satu dari heading, subheading, paragraph, list, ai_location'],
      ['jenis blok berupa larik', dengan((t) => { t.blocks[1].type = ['paragraph']; }), 'text.blocks[1].type: harus salah satu dari heading, subheading, paragraph, list, ai_location'],
      ['tanpa blok lokasi', dengan((t) => { t.blocks.pop(); }), 'text.blocks: harus memuat tepat satu blok ai_location'],
      ['dua blok lokasi', dengan((t) => { t.blocks.push({ type: 'ai_location' }); }), 'text.blocks: harus memuat tepat satu blok ai_location'],
      ['cakupan ketik berbentuk suara', dengan((t) => { t.aiLocations[0].scopes = ['asia-south1']; }), 'text.aiLocations[0].scopes[0]: harus berbentuk in-region:<region> atau cross-region:<profil>'],
      ['cakupan suara berbentuk ketik', dengan((t) => { t.aiLocations[1].scopes = ['in-region:ap-southeast-1']; }, SUARA), 'text.aiLocations[1].scopes[0]: harus berbentuk isi VOICE_LOCATION, misalnya asia-south1,us-central1'],
      ['tiga lokasi suara', dengan((t) => { t.aiLocations[1].scopes = ['asia-south1,us-central1,us-east4']; }, SUARA), 'text.aiLocations[1].scopes[0]: harus berbentuk isi VOICE_LOCATION, misalnya asia-south1,us-central1'],
      ['cakupan bukan teks', dengan((t) => { t.aiLocations[0].scopes = [1]; }), 'text.aiLocations[0].scopes[0]: harus berbentuk in-region:<region> atau cross-region:<profil>'],
      ['cakupan di dua kalimat', dengan((t) => { t.aiLocations[1].scopes.push('in-region:ap-southeast-1'); }), 'text.aiLocations: cakupan in-region:ap-southeast-1 ditulis lebih dari sekali'],
      ['pernyataan hilang', dengan((t) => { delete t.statement; }), 'text.statement: harus teks 1 sampai 500 karakter dan tidak hanya spasi'],
      ['pernyataan 501 karakter', dengan((t) => { t.statement = 'x'.repeat(501); }), 'text.statement: harus teks 1 sampai 500 karakter dan tidak hanya spasi'],
      ['paragraf 2001 karakter', paragraf('x'.repeat(2001)), 'text.blocks[1].text: harus teks 1 sampai 2000 karakter dan tidak hanya spasi'],
      ['paragraf hanya spasi', paragraf('   '), 'text.blocks[1].text: harus teks 1 sampai 2000 karakter dan tidak hanya spasi'],
      ['butir bukan teks', dengan((t) => { t.blocks[3].items[1] = 5; }), 'text.blocks[3].items[1]: harus teks 1 sampai 2000 karakter dan tidak hanya spasi'],
      ['kalimat lokasi kosong', dengan((t) => { t.aiLocations[0].text = ''; }), 'text.aiLocations[0].text: harus teks 1 sampai 2000 karakter dan tidak hanya spasi'],
      ['spasi tak putus', paragraf('Wawancara\u00a0ini'), 'text.blocks[1].text: ada karakter tak terlihat (U+00A0)'],
      ['spasi selebar nol', paragraf('Wawancara\u200bini'), 'text.blocks[1].text: ada karakter tak terlihat (U+200B)'],
      ['pembalik arah tulisan', paragraf('Wawancara\u202eini'), 'text.blocks[1].text: ada karakter tak terlihat (U+202E)'],
      ['tab', paragraf('Wawancara\tini'), 'text.blocks[1].text: ada karakter tak terlihat (U+0009)'],
      ['baris baru', paragraf('Wawancara\nini'), 'text.blocks[1].text: ada karakter tak terlihat (U+000A)'],
      ['separuh emoji', paragraf('Wawancara \ud83d ini'), 'text.blocks[1].text: ada karakter tak terlihat (U+D83D)'],
      ['karakter tak terlihat di rujukan', { ...UJI, legalStatus: 'final', legalReference: 'LEGAL\u00a01' }, 'legalReference: ada karakter tak terlihat (U+00A0)'],
      ['tebal tidak ditutup', paragraf('Ini **bukan penilaian'), 'text.blocks[1].text: tanda tebal ** tidak berpasangan atau isinya kosong'],
      ['tebal kosong', paragraf('Ini **** bukan'), 'text.blocks[1].text: tanda tebal ** tidak berpasangan atau isinya kosong'],
      ['tebal hanya spasi', paragraf('Ini ** ** bukan'), 'text.blocks[1].text: tanda tebal ** tidak berpasangan atau isinya kosong'],
      ['isian', paragraf('Halo {nama}'), 'text.blocks[1].text: kurung kurawal belum didukung'],
      ['lebih dari 32768 byte', dengan((t) => { t.blocks = [{ type: 'ai_location' }, ...ulang(20, { type: 'paragraph', text: 'x'.repeat(1700) })]; }), 'dokumen: lebih besar dari 32768 byte'],
    ])('%s', (_nama, doc, pesan) => {
      expect(masalah(doc)).toEqual([pesan]);
    });

    it.each([
      ['60 blok', dengan((t) => { t.blocks = [{ type: 'ai_location' }, ...ulang(59, PARAGRAF)]; })],
      ['20 butir', dengan((t) => { t.blocks[3].items = ulang(20, 'x'); })],
      ['8 kalimat lokasi', dengan((t) => { t.aiLocations = ulang(8, (i) => ({ scopes: [`in-region:r-${i}`], text: 'x' })); })],
      ['8 cakupan', dengan((t) => { t.aiLocations[0].scopes = ulang(8, (i) => `in-region:r-${i}`); })],
      ['paragraf 2000 karakter', paragraf('x'.repeat(2000))],
      ['pernyataan 500 karakter', dengan((t) => { t.statement = 'x'.repeat(500); })],
      ['rujukan 200 karakter', { ...UJI, legalStatus: 'final', legalReference: 'x'.repeat(200) }],
      ['nomor urut 999999', { ...UJI, sequence: 999999 }],
      ['huruf beraksen, tanda pisah, dan emoji', paragraf('Café – **déjà vu** 😀')],
    ])('%s masih sah', (_nama, doc) => {
      expect(masalah(doc)).toEqual([]);
    });

    it('semua masalah dilaporkan sekaligus, dan bentuk cakupan dilewati bila jenisnya tidak dikenal', () => {
      expect(masalah({ kind: 'lain', sequence: 0, legalStatus: 'draft', text: { blocks: [{ type: 'ai_location' }], aiLocations: [{ scopes: ['bebas'], text: 'Di {tempat} **x' }] } })).toEqual([
        'kind: harus salah satu dari uji, uji-suara',
        'sequence: harus bilangan bulat 1 sampai 999999',
        'text.aiLocations[0].text: tanda tebal ** tidak berpasangan atau isinya kosong',
        'text.aiLocations[0].text: kurung kurawal belum didukung',
        'text.statement: harus teks 1 sampai 500 karakter dan tidak hanya spasi',
      ]);
    });
  });

  describe('teks yang dibaca karyawan', () => {
    it('satu teks per kalimat lokasi AI, dengan kode dan hash sendiri', () => {
      const texts = [...textsOf(prepare(UJI)), ...textsOf(prepare(SUARA))];
      expect(Object.fromEntries(texts.map((t) => [t.code, t.textHash]))).toEqual(HASH_TEKS);
      expect(texts.map((t) => t.scopes)).toEqual([['in-region:ap-southeast-1'], ['cross-region:global'], ['asia-south1'], ['asia-south1,us-central1']]);
    });

    it('kalimat lokasi mengisi blok ai_location, blok lain tetap', () => {
      const [, global] = textsOf(prepare(UJI));
      const kalimat = UJI.text.aiLocations[1].text;
      expect(global).toMatchObject({ kind: 'uji', aiLocation: kalimat, statement: UJI.text.statement });
      expect(global.blocks).toEqual([...UJI.text.blocks.slice(0, 4), { type: 'ai_location', text: kalimat }]);
    });
  });

  describe('kode', () => {
    it('versi ditulis <jenis>-v<nomor>, dan kode teks terbaca kembali', () => {
      expect(versionOf({ kind: 'uji-suara', sequence: 12 })).toBe('uji-suara-v12');
      expect(parseCode('uji-suara-v12.3')).toEqual({ kind: 'uji-suara', sequence: 12, n: 3 });
      for (const { code } of textsOf(prepare({ ...SUARA, sequence: 999999 }))) expect(parseCode(code)).toMatchObject({ kind: 'uji-suara', sequence: 999999 });
    });

    it.each(['uji-v1', 'uji-v0.1', 'uji-v01.1', 'uji-v1.0', 'uji-v1.9', 'uji-v1.10', 'uji-v99999999999.1', 'lain-v1.1', 'toString-v1.1', 'UJI-v1.1', ' uji-v1.1', '', undefined])(
      '%s bukan kode teks', (code) => { expect(parseCode(code)).toBeNull(); });

    it('kode persetujuan lama tidak pernah terbaca sebagai kode teks', () => {
      const lama = [...Object.values(CONSENT_VERSIONS), ...Object.values(VOICE_CONSENT_VERSIONS)].flat();
      expect(lama).toContain('tna-consent-id-v1.1');
      // tiga yang terakhir pernah dipakai lalu dicabut
      for (const code of [...lama, 'tna-consent-id-v1.0', 'tna-voice-consent-id-v0.1', 'tna-voice-consent-id-v0.2']) expect(parseCode(code)).toBeNull();
    });
  });

  describe('peringatan lokasi (tidak memblokir)', () => {
    const peringatan = (doc) => { prepare(doc); return locationWarnings(doc.text); };

    it.each([
      ['dokumen contoh', UJI],
      ['dokumen contoh suara', SUARA],
      ['huruf besar, tanda tebal, dan dua cakupan dalam satu kalimat', dengan((t) => {
        t.aiLocations = [{ scopes: ['cross-region:apac', 'cross-region:global'], text: 'Diproses di NEGARA **lain**, termasuk Singapura.' }];
      })],
      ['wilayah Amerika Serikat di AWS', dengan((t) => { t.aiLocations = [{ scopes: ['in-region:us-east-1'], text: 'Diproses di Amerika Serikat.' }]; })],
    ])('%s: tanpa peringatan', (_nama, doc) => {
      expect(peringatan(doc)).toEqual([]);
    });

    it.each([
      ['kalimat tidak menyebut tempat cakupannya', dengan((t) => { t.aiLocations[1].text = 'Diproses di Singapura.'; }),
        ['text.aiLocations[1]: tidak menyebut negara lain (cakupan cross-region:global)']],
      ['kalimat terlalu luas untuk satu lokasi suara', dengan((t) => { t.aiLocations[0].text = 'Diproses di Mumbai, atau Amerika Serikat.'; }, SUARA),
        ['text.aiLocations[0]: menyebut Amerika Serikat, di luar cakupan asia-south1']],
      ['kalimat tanpa lokasi cadangan', dengan((t) => { t.aiLocations[1].text = 'Diproses di India.'; }, SUARA),
        ['text.aiLocations[1]: tidak menyebut Amerika Serikat (cakupan asia-south1,us-central1)']],
      ['tempat yang salah', dengan((t) => { t.aiLocations[0].text = 'Diproses di Jakarta.'; }),
        ['text.aiLocations[0]: tidak menyebut Singapura (cakupan in-region:ap-southeast-1)', 'text.aiLocations[0]: menyebut Jakarta, di luar cakupan in-region:ap-southeast-1']],
      ['cakupan yang belum ada di daftar', dengan((t) => { t.aiLocations[0] = { scopes: ['in-region:eu-west-1'], text: 'Diproses di Irlandia.' }; }),
        ['text.aiLocations[0]: cakupan in-region:eu-west-1 belum ada di daftar tempat; periksa sendiri']],
      ['lokasi ditulis di luar kalimat lokasi', dengan((t) => {
        t.blocks[2].text = 'Bukan oleh Claude di Singapura seperti wawancara ketik';
        t.blocks[3].items[1] = 'Tim HR di Jakarta meninjau hasilnya.';
        t.statement = 'Saya setuju diproses di luar negeri.';
      }), [
        'text.blocks[2]: menyebut Singapura; lokasi AI hanya ditulis di aiLocations',
        'text.blocks[3]: menyebut Jakarta; lokasi AI hanya ditulis di aiLocations',
        'text.statement: menyebut negara lain; lokasi AI hanya ditulis di aiLocations',
      ]],
    ])('%s', (_nama, doc, pesan) => {
      expect(peringatan(doc)).toEqual(pesan);
    });
  });
});
