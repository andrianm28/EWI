'use strict';
// Pengurai nilai sel dari file HR (Excel/CSV Indonesia): angka berkoma, persen, ya/tidak, tanggal.

const text = (v) => (v === null || v === undefined ? '' : String(v).trim());
const blank = (v) => text(v) === '';

/** Angka: 85 | "85,5" | "1.234,5" | "1,234.5" | "85%" -> number; selain itu NaN. */
function number(v) {
  if (typeof v === 'number') return v;
  let s = text(v).replace(/\s/g, '').replace(/%$/, '');
  if (!s) return NaN;
  const lastDot = s.lastIndexOf('.'); const lastComma = s.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) {
    s = lastComma > lastDot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (lastComma >= 0) {
    s = /^-?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  }
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

function integer(v) {
  const n = number(v);
  return Number.isInteger(n) ? n : NaN;
}

const YES = ['ya', 'y', 'yes', 'true', '1', 'tercapai', 'selesai', 'lulus', 'tepat waktu', 'sudah'];
const NO = ['tidak', 't', 'no', 'n', 'false', '0', 'tidak tercapai', 'belum', 'belum selesai', 'terlambat'];
/** Biner: 1/0 atau null bila tidak dikenali. */
function binary(v) {
  if (typeof v === 'boolean') return v ? 1 : 0;
  const s = text(v).toLowerCase();
  if (YES.includes(s)) return 1;
  if (NO.includes(s)) return 0;
  return null;
}

/** Tanggal: Date | "2026-11-13" | "13/11/2026" | "13-11-2026" | serial Excel -> Date (UTC) atau null. */
function date(v) {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 86400000));
  const s = text(v);
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return validDate(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return validDate(+m[3], +m[2], +m[1]);
  return null;
}
function validDate(y, mo, d) {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? dt : null;
}
const isoDate = (d) => d.toISOString().slice(0, 10);

/** Pilihan dengan sinonim: choice(v, { okr: ['okr'], kpi: ['kpi'] }) -> kunci atau null. */
function choice(v, map) {
  const s = text(v).toLowerCase();
  if (!s) return null;
  for (const [key, synonyms] of Object.entries(map)) {
    if (key === s || synonyms.includes(s)) return key;
  }
  return null;
}

const email = (v) => { const s = text(v).toLowerCase(); return s || null; };
const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

// PK-U7 F5: periode kuartal (mis. ekspor HappyFive per kuartal) dinormalkan ke YYYY-Qn supaya urutan teks = urutan
// waktu (promosi T6 memilih periode terbaru per jenis metrik dengan perbandingan teks). Format lain disimpan apa adanya.
const QUARTER_NUM = { 1: 1, 2: 2, 3: 3, 4: 4, i: 1, ii: 2, iii: 3, iv: 4 };
const QUARTER_MARK = '(?:q|tw|triwulan|kuartal|quarter)';
const QUARTER_N = '(iv|iii|ii|i|[1-4])';
const Q_THEN_YEAR = new RegExp(`^${QUARTER_MARK}\\s*${QUARTER_N}\\s*[-/ ]?\\s*(\\d{4})$`);
const YEAR_THEN_Q = new RegExp(`^(\\d{4})\\s*[-/ ]?\\s*${QUARTER_MARK}\\s*${QUARTER_N}$`);
const Q_ONLY = new RegExp(`^${QUARTER_MARK}\\s*${QUARTER_N}$`);
// Tampak seperti kuartal (penanda + nomor, atau tahun + penanda) tetapi tidak cocok pola: ditolak, bukan disimpan mentah
const Q_LIKE = new RegExp(`^(?:${QUARTER_MARK}\\s*[-/ ]?\\s*[0-9iv]|\\d{4}\\s*[-/ ]?\\s*${QUARTER_MARK}\\s*[0-9iv])`);

// UAT 23 Des (I-2): sel tanggal di kolom Periode (mis. "Nov-26") dulu tersimpan sebagai cap waktu
// "2026-11-01T00:00:00.000Z" sehingga tidak pernah sama dengan periode lain. Tanggal = bulannya (YYYY-MM, UTC seperti
// exceljs membaca tanggal). Baris batch tersimpan sebagai JSON, jadi bentuk teks ISO juga dikenali.
const ISO_TIMESTAMP = /^(\d{4})-(\d{2})-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

/** Teks periode -> { value } (null bila kosong) atau { error }. */
function period(v) {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? { error: 'Periode berupa tanggal yang tidak valid' } : { value: v.toISOString().slice(0, 7) };
  const s = text(v);
  const iso = s.match(ISO_TIMESTAMP);
  if (iso) return { value: `${iso[1]}-${iso[2]}` };
  if (!s) return { value: null };
  const low = s.toLowerCase().replace(/\s+/g, ' ');
  let m = low.match(Q_THEN_YEAR);
  if (m) return { value: `${m[2]}-Q${QUARTER_NUM[m[1]]}` };
  m = low.match(YEAR_THEN_Q);
  if (m) return { value: `${m[1]}-Q${QUARTER_NUM[m[2]]}` };
  if (Q_ONLY.test(low)) return { error: `Periode kuartal harus menyertakan tahun, mis. Q1 2026 (tertulis "${s}")` };
  if (Q_LIKE.test(low)) return { error: `Periode kuartal tidak dikenali, tulis mis. Q1 2026 (tertulis "${s}")` };
  return { value: s };
}

module.exports = { text, blank, number, integer, binary, date, isoDate, choice, email, isEmail, period };
