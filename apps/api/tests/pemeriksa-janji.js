// RV-1.4: pemeriksa tabel janji (docs/ewi/janji-persetujuan.md). Spek: docs/designs/rv-1-4-pr3-setuju-ulang.md 3.8.
const KEPALA = {
  kalimat: ['Kalimat', 'Jenis', 'Penjaga'],
  test: ['Nomor', 'Berkas', 'Judul'],
  fakta: ['Kalimat', 'Berkas e2e', 'Penjaga'],
};

const sel = (baris) => baris.trim().replace(/^\||\|$/g, '').split('|').map((s) => s.trim());

/** Isi tabel markdown yang judul kolomnya persis `kepala`. */
function barisTabel(markdown, kepala) {
  const baris = markdown.split('\n');
  const awal = baris.findIndex((b) => b.startsWith('|') && sel(b).join('|') === kepala.join('|'));
  if (awal < 0) return [];
  const isi = baris.slice(awal + 2);
  const akhir = isi.findIndex((b) => !b.startsWith('|'));
  return isi.slice(0, akhir < 0 ? undefined : akhir).map(sel);
}

/** Kalimat sebuah teks persetujuan: tanda tebal dibuang, judul dan subjudul tidak dihitung. */
function kalimatTeks({ blocks, aiLocations, statement }) {
  const isi = blocks.flatMap((b) => (b.type === 'paragraph' ? [b.text] : b.items || []));
  return [...isi, ...aiLocations.map((l) => l.text), statement].flatMap((s) => s.replaceAll('**', '').split(/(?<=[.?])\s+(?=[A-Z])/));
}

/** Penjaga di satu sel sebagai [jenis, nomor]; kosong untuk "Bukan janji: alasannya", null bila tulisannya tidak dikenal. */
function penjagaSel(isi) {
  if (/^Bukan janji: \S/.test(isi)) return [];
  const penjaga = isi.split(', ').map((s) => s.match(/^(Test |Prosedur |Menunggu PR #)(\d+)$/));
  return penjaga.every(Boolean) ? penjaga.map(([, jenis, nomor]) => [jenis.trim(), nomor]) : null;
}

const pola = (teks) => teks.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Isi di antara `it` dan judulnya pada bentuk it.each(…)('…', …). Berhenti di `.each(` milik test berikutnya. */
const CONTOH = '(?:\\.each\\((?:(?!\\.each\\()[\\s\\S])*?\\))?';
const KOMENTAR = /^\s*(?:\/\/.*|\/\*[\s\S]*?\*\/)/gm;
const KELOMPOK_DILEWATI = /describe\.(?:skip|fixme)\(/;
/**
 * Test dengan judul itu dijalankan di sumbernya: it('…', …), test('…', …), atau it.each(…)('…', …). Komentar dan `.skip`
 * tidak dihitung, dan berkas yang memuat kelompok test yang dilewati dianggap tidak menjalankan apa pun.
 */
const adaTest = (sumber, judul) => !KELOMPOK_DILEWATI.test(sumber)
  && new RegExp(`(?<![\\w.])(?:it|test)${CONTOH}\\((['"\`])${pola(judul)}\\1,`).test(sumber.replace(KOMENTAR, ''));
/** Kalimat yang ditulis di test layar. `…` di tabel cocok dengan tulisan apa pun di baris yang sama. */
const adaKalimat = (sumber, kalimat) => new RegExp(kalimat.split('…').map(pola).join('.+?')).test(sumber);

/** Semua temuan di tabel janji; kosong bila tiap kalimat punya penjaganya. */
function periksaJanji({ teks, tabel, prosedur, baca, prSudahAda }) {
  const temuan = [];
  const pemakai = new Map(); // kalimat → jenis persetujuan yang memuatnya
  for (const t of teks) for (const k of kalimatTeks(t.text)) pemakai.set(k, (pemakai.get(k) || new Set()).add(t.kind));
  const janji = barisTabel(tabel, KEPALA.kalimat);
  for (const [kalimat, jenis] of pemakai) {
    const baris = janji.filter(([isi]) => isi === kalimat);
    const seharusnya = [...jenis].sort();
    if (!baris.length) temuan.push(`Belum ada barisnya: "${kalimat}"`);
    else if (baris.length > 1) temuan.push(`Barisnya lebih dari satu: "${kalimat}"`);
    else if (baris[0][1] !== seharusnya.map((k) => `\`${k}\``).join(', ')) temuan.push(`Jenisnya seharusnya ${seharusnya.join(', ')}: "${kalimat}"`);
  }
  for (const [kalimat] of janji) if (!pemakai.has(kalimat)) temuan.push(`Tidak ada di teks mana pun: "${kalimat}"`);

  const test = barisTabel(tabel, KEPALA.test);
  const fakta = barisTabel(tabel, KEPALA.fakta);
  const isiBerkas = (berkas) => baca(berkas.replaceAll('`', '')) || '';
  for (const [n, berkas, judul] of test) if (!adaTest(isiBerkas(berkas), judul)) temuan.push(`Test ${n} tidak ada di ${berkas.replaceAll('`', '')}: "${judul}"`);
  for (const [kalimat, berkas] of fakta) if (!adaKalimat(isiBerkas(berkas), kalimat)) temuan.push(`Tidak ditemukan di ${berkas.replaceAll('`', '')}: "${kalimat}"`);

  const nomor = {
    Test: test.map(([n]) => n),
    Prosedur: [...prosedur.matchAll(/^## Prosedur (\d+): /gm)].map(([, n]) => n),
  };
  const dipakai = { Test: new Set(), Prosedur: new Set() };
  for (const [kalimat, , isi] of [...janji, ...fakta]) {
    const penjaga = penjagaSel(isi);
    if (!penjaga) temuan.push(`Penjaganya tidak dikenal ("${isi}"): "${kalimat}"`);
    for (const [jenis, n] of penjaga || []) {
      if (jenis === 'Menunggu PR #') {
        if (!(n in prSudahAda)) temuan.push(`PR #${n} belum punya pemicu di test ini: "${kalimat}"`);
        else if (prSudahAda[n]) temuan.push(`PR #${n} sudah masuk, ganti penjaganya: "${kalimat}"`);
        continue;
      }
      dipakai[jenis].add(n);
      if (!nomor[jenis].includes(n)) temuan.push(`${jenis} ${n} tidak ada: "${kalimat}"`);
    }
  }
  for (const jenis of ['Test', 'Prosedur']) {
    for (const n of new Set(nomor[jenis])) {
      if (nomor[jenis].filter((x) => x === n).length > 1) temuan.push(`Nomor ${jenis} ${n} dipakai lebih dari sekali`);
      if (!dipakai[jenis].has(n)) temuan.push(`${jenis} ${n} tidak menjaga kalimat mana pun`);
    }
  }
  return temuan;
}

module.exports = { periksaJanji };
