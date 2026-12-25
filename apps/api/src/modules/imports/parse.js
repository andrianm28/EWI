'use strict';
// Membaca file unggahan HR (XLSX atau CSV) menjadi { headers, rows } dengan rows = objek per judul kolom.
const ExcelJS = require('exceljs');
const JSZip = require('jszip');
const { HttpError, badRequest } = require('../../core/errors');
const { suggestMapping, checkMapping } = require('./mapping');

const MAX_ROWS = 5000;

/** Nilai sel Excel -> primitif (string/number/boolean/Date). */
function cellValue(v) {
  if (v === null || v === undefined) return null;
  if (v instanceof Date || typeof v !== 'object') return v;
  if ('result' in v) return cellValue(v.result);
  if (Array.isArray(v.richText)) return v.richText.map((t) => t.text).join('');
  if ('text' in v) return v.text;
  if ('error' in v) return null;
  // rumus tanpa hasil tersimpan (file dibuat program lain, belum dihitung Excel): dulu jadi "[object Object]"
  if ('formula' in v || 'sharedFormula' in v) return null;
  return String(v);
}

// UAT 23 Des (I-1): sel berformat persen menyimpan pecahan (72% = 0,72). Tanpa ini Realisasi 72% terbaca 0,72 dan
// dinilai meleset dari Target 100 tanpa pesan apa pun. Nilai dikembalikan sebagai angka persen (72), bukan teks "72%":
// teks seperti "12.345%" akan dibaca values.number sebagai ribuan. "%" di dalam tanda kutip format hanyalah teks.
const isPercentFormat = (fmt) => typeof fmt === 'string' && fmt.replace(/"[^"]*"/g, '').replace(/\\./g, '').includes('%');
const percentValue = (n) => Math.round(n * 100 * 1e9) / 1e9;

/** Isi sel dianggap kosong bila null/undefined atau hanya spasi. */
const isBlank = (v) => v === null || v === undefined || String(v).trim() === '';

/** Pembaca CSV dengan koma atau titik koma (Excel Indonesia), tanda kutip ganda, dan BOM; onRow(fields, n) per baris. */
function readCsv(content, onRow) {
  const s = content.replace(/^\uFEFF/, '');
  const firstLine = s.split(/\r?\n/, 1)[0] || '';
  const delim = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
  let row = []; let field = ''; let quoted = false; let n = 0;
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { field += '"'; i += 1; } else if (ch === '"') quoted = false; else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === delim) { row.push(field); field = ''; } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i += 1;
      row.push(field); n += 1; onRow(row, n); row = []; field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); n += 1; onRow(row, n); }
}

/** CSV -> grid lengkap (termasuk baris kosong). */
function parseCsv(content) {
  const rows = [];
  readCsv(content, (r) => rows.push(r));
  return rows;
}

// Audit 24 Nov (8-9): file kecil bisa memaksa parser membuat jutaan sel kosong (satu sel di baris 1.048.576 atau
// kolom XFD, jutaan baris kosong di CSV, atau XLSX "bom zip" yang membengkak saat dibuka). Karena itu:
// - XLSX: ukuran setelah dibuka dicek dari direktori zip sebelum exceljs membaca isinya;
// - hanya baris yang punya isi yang disimpan (nomor barisnya tetap dibawa), sel kosong di ujung kanan diabaikan;
// - lebar isi dibatasi MAX_COLS, dan pembacaan berhenti bila baris berisi jauh melewati MAX_ROWS.
const MAX_COLS = 200;
const MAX_UNZIPPED_BYTES = 50 * 1024 * 1024;
const ROW_SLACK = 20; // baris judul laporan/catatan di atas tabel
const tooWide = () => badRequest(`Maksimal ${MAX_COLS} kolom. Hapus isi sel di kanan tabel lalu unggah ulang.`);
const tooManyRows = () => new HttpError(413, 'TOO_MANY_ROWS', `Maksimal ${MAX_ROWS} baris per file`);

/** Pengumpul baris berisi: { add(vals, n), rows } dengan batas lebar dan batas baris kasar. */
function filledRows() {
  const rows = [];
  return {
    rows,
    add(vals, n) {
      let end = vals.length;
      while (end > 0 && isBlank(vals[end - 1])) end -= 1;
      if (end === 0) return;
      if (end > MAX_COLS) throw tooWide();
      rows.push({ n, vals: Array.from({ length: end }, (_, c) => (vals[c] === undefined ? null : vals[c])) });
      if (rows.length > MAX_ROWS + ROW_SLACK) throw tooManyRows();
    },
  };
}

async function assertUnzippedSize(buffer) {
  let zip;
  try { zip = await JSZip.loadAsync(buffer); } catch { throw badRequest('File Excel tidak bisa dibaca. Simpan ulang sebagai .xlsx atau .csv'); }
  // R8-2 (review 24 Nov malam): ukuran di header zip ditulis pembuat file dan bisa dipalsukan, jadi yang dihitung
  // adalah byte yang benar-benar keluar saat entri dibuka (bertahap, berhenti begitu melewati batas).
  const tooBig = () => new HttpError(413, 'FILE_TOO_LARGE', 'Isi file Excel terlalu besar. Simpan ulang tanpa gambar atau lembar lain, atau pakai .csv');
  const entries = [];
  zip.forEach((_path, entry) => { if (!entry.dir) entries.push(entry); });
  let total = 0;
  for (const entry of entries) {
    await new Promise((resolve, reject) => {
      const stream = entry.internalStream('uint8array');
      stream
        .on('data', (chunk) => {
          total += chunk.length;
          if (total > MAX_UNZIPPED_BYTES) { stream.pause(); reject(tooBig()); }
        })
        .on('error', () => reject(total > MAX_UNZIPPED_BYTES ? tooBig() : badRequest('File Excel tidak bisa dibaca. Simpan ulang sebagai .xlsx atau .csv')))
        .on('end', resolve)
        .resume();
    });
  }
}

/** Buffer XLSX -> workbook exceljs, setelah ukuran isi zip dicek (dipakai juga Paket DACUM, PK-U3). */
async function loadWorkbook(buffer) {
  await assertUnzippedSize(buffer);
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buffer); } catch { throw badRequest('File Excel tidak bisa dibaca. Simpan ulang sebagai .xlsx atau .csv'); }
  return wb;
}

/**
 * Lembar -> [{ n: nomor baris, vals }] hanya untuk baris yang punya isi. Sel gabungan membawa nilai sel induknya.
 * percentAsNumber (I-1): hanya alur impor; Paket DACUM menulis ulang sel apa adanya, jadi tidak diubah.
 */
function sheetRows(ws, { percentAsNumber = false } = {}) {
  const out = filledRows();
  ws.eachRow((r, n) => { // tanpa includeEmpty: baris tanpa sel bernilai dilewati
    const vals = [];
    r.eachCell((cell, c) => { // tanpa includeEmpty: sel tanpa nilai dilewati
      let v = cellValue(cell.value);
      if (percentAsNumber && typeof v === 'number' && isPercentFormat(cell.numFmt)) v = percentValue(v);
      if (c > MAX_COLS) { if (!isBlank(v)) throw tooWide(); return; }
      vals[c - 1] = v;
    });
    out.add(vals, n);
  });
  return out.rows;
}

async function parseXlsx(buffer) {
  const wb = await loadWorkbook(buffer);
  // Lembar pertama yang bukan "Petunjuk" (template ELGOS punya lembar petunjuk)
  const ws = wb.worksheets.find((w) => !/^petunjuk/i.test(w.name)) || wb.worksheets[0];
  if (!ws) return [];
  return sheetRows(ws, { percentAsNumber: true });
}

function parseCsvFilled(content) {
  const out = filledRows();
  readCsv(content, (fields, n) => out.add(fields, n));
  return out.rows;
}

/**
 * UAT 23 Des (I-5): ekspor HRIS sering diawali baris judul laporan ("Laporan Data Karyawan", tanggal cetak). Baris
 * judul kolom = baris pertama (di antara ROW_SLACK+1 baris berisi pertama) yang memetakan semua kolom wajib jenis impor,
 * bila baris pertama berkas tidak memetakannya. Syarat kolom wajib mencegah baris data ("Supervisor", "OKR") terpilih.
 * Tanpa daftar kolom, atau tidak ada baris yang lengkap, baris pertama seperti dulu.
 */
function headerIndex(grid, fields) {
  if (!fields || !fields.length) return 0;
  const complete = (vals) => {
    const hs = vals.filter((x) => !isBlank(x)).map((x) => String(x).trim());
    return checkMapping(suggestMapping(hs, fields), hs, fields) === null;
  };
  if (complete(grid[0].vals)) return 0;
  for (let i = 1; i < Math.min(grid.length, ROW_SLACK + 1); i += 1) if (complete(grid[i].vals)) return i;
  return 0;
}

/** buffer + nama file -> { headers, rows } (baris kosong dibuang). fields (opsional) = kolom jenis impor untuk I-5. */
async function parseUpload(buffer, filename, { fields } = {}) {
  if (!buffer || !buffer.length) throw badRequest('File kosong');
  const ext = String(filename || '').toLowerCase().split('.').pop();
  let grid; // [{ n: nomor baris di spreadsheet (1 = pertama), vals }] hanya baris berisi
  if (ext === 'xlsx') grid = await parseXlsx(buffer);
  else if (ext === 'csv' || ext === 'txt') grid = parseCsvFilled(buffer.toString('utf8'));
  else throw badRequest('Format file harus .xlsx atau .csv');
  if (!grid.length) throw badRequest('File tidak berisi data');
  grid = grid.slice(headerIndex(grid, fields));

  // lebar tabel = isi paling kanan di seluruh lembar (kolom berisi tanpa judul jadi "Kolom N")
  const width = grid.reduce((w, r) => Math.max(w, r.vals.length), 0);
  const header = grid[0].vals;
  const headers = Array.from({ length: width }, (_, i) => (isBlank(header[i]) ? `Kolom ${i + 1}` : String(header[i]).trim()));
  const twins = [...new Set(headers.filter((h, i) => headers.indexOf(h) !== i))];
  if (twins.length) throw badRequest(`Judul kolom kembar: ${twins.join(', ')}. Ubah atau hapus salah satu kolom, lalu unggah ulang.`);
  const rows = grid.slice(1).map(({ n, vals }) => {
    const obj = { __row: n };
    headers.forEach((h, c) => { obj[h] = vals[c] === undefined ? null : vals[c]; });
    return obj;
  });
  if (!rows.length) throw badRequest('File tidak berisi baris data di bawah judul kolom');
  if (rows.length > MAX_ROWS) throw tooManyRows();
  return { headers, rows };
}

module.exports = { parseUpload, parseCsv, cellValue, loadWorkbook, sheetRows, MAX_ROWS, MAX_COLS, MAX_UNZIPPED_BYTES };
