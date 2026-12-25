'use strict';
// PK-U3 Paket DACUM (docs/designs/pk-u3-paket-dacum.md bagian 4 dan 6): baca semua lembar workbook dan tulis paket
// ke workbook. Pengaman ukuran sama dengan impor biasa (imports/parse.js).
const ExcelJS = require('exceljs');
const { badRequest } = require('../../core/errors');
const { loadWorkbook, sheetRows } = require('../imports/parse');

/** Buffer XLSX -> [{ name, grid: [{ n, vals }] }] untuk semua lembar (baris kosong dibuang). */
async function readSheets(buffer) {
  if (!buffer || !buffer.length) throw badRequest('File kosong');
  const wb = await loadWorkbook(buffer);
  return wb.worksheets.map((ws) => ({ name: ws.name, grid: sheetRows(ws) }));
}

const TIER = { basic: 'basic', intermediate: 'intermediate', advanced: 'advanced' };
const KIND = { job: 'jabatan', core: 'inti' };
// Teks yang diawali = + - @ tetap teks: sel diberi format Teks supaya Excel tidak menganggapnya rumus saat disunting.
const RISKY = /^[=+\-@]/;

function addSheet(wb, name, headers, rows) {
  const ws = wb.addWorksheet(name);
  ws.addRow(headers).font = { bold: true };
  for (const vals of rows) {
    const row = ws.addRow(vals.map((x) => (x === undefined ? null : x)));
    row.eachCell((cell) => { if (typeof cell.value === 'string' && RISKY.test(cell.value)) cell.numFmt = '@'; });
  }
  ws.columns.forEach((c, i) => { c.width = Math.min(60, Math.max(10, String(headers[i] || '').length + 4)); });
  return ws;
}

const PETUNJUK = [
  ['Paket DACUM ELGOS: satu berkas mengisi jabatan, jenjang, job function, kamus kompetensi, dan library modul.'],
  ['Jabatan: tepat satu baris. Jenjang: urut dari terendah, Program Wajib basic/intermediate/advanced.'],
  ['Job Function: No dan nama. Kamus: satu baris per kompetensi, Kode wajib, Jenis jabatan atau inti,'],
  ['  Indikator dipisah titik koma, Job Function berisi nomor dipisah titik koma.'],
  ['Skor Minimal (0-4) dan Kepentingan (1-5, 5 paling penting) diisi SME. Kosong berarti belum diisi: kompetensi baru sementara memakai 3, angka kompetensi yang sudah ada tidak berubah.'],
  ['Modul (opsional): satu baris per butir K/S/A; Nama Modul, Level, Rumpun, dan Tujuan dibaca dari baris pertama tiap modul.'],
  ['Paket tidak menghapus data. Kompetensi baru atau berubah menunggu Sahkan HR di layar kamus.'],
];

/** Paket -> buffer XLSX dengan lembar Petunjuk, Jabatan, Jenjang, Job Function, Kamus, Modul. Tidak pernah menulis rumus. */
async function writePackage(pkg) {
  const wb = new ExcelJS.Workbook();
  const petunjuk = wb.addWorksheet('Petunjuk');
  for (const r of PETUNJUK) petunjuk.addRow(r);
  petunjuk.getColumn(1).width = 110;
  const jr = pkg.jobRole || {};
  addSheet(wb, 'Jabatan', ['Job Role', 'Divisi', 'Deskripsi'], [[jr.name || null, jr.division || null, jr.description || null]]);
  addSheet(wb, 'Jenjang', ['Jenjang', 'Urutan', 'Program Wajib'], (pkg.levels || []).map((l, i) => [l.name, i + 1, TIER[l.programTier] || null]));
  addSheet(wb, 'Job Function', ['No', 'Job Function'], (pkg.jobFunctions || []).map((f) => [f.order, f.name]));
  const comps = pkg.competencies || [];
  const withStage = comps.some((c) => c.stage);
  addSheet(wb, 'Kamus',
    ['Kode', 'Kompetensi', 'Jenis', 'Rumpun', 'Level Program', 'Jenjang', 'Definisi', 'Indikator', 'Skor Minimal', 'Kepentingan', ...(withStage ? ['Tahap'] : []), 'Job Function'],
    comps.map((c) => [c.code, c.name, KIND[c.kind] || KIND.job, c.stream || null, TIER[c.programTier] || null, c.careerLevel || null,
      c.definition || null, (c.indicators || []).join('\n') || null, c.requiredScore ?? null, c.importance ?? null,
      ...(withStage ? [c.stage || null] : []), c.jobFunctions && c.jobFunctions.length ? c.jobFunctions.join('; ') : null]));
  const items = [];
  for (const m of pkg.modules || []) {
    for (const it of m.items || []) items.push([m.code, m.name || null, TIER[m.level] || null, m.stream || null, m.objective || null, it.kind, it.text]);
  }
  addSheet(wb, 'Modul', ['Kode Modul', 'Nama Modul', 'Level', 'Rumpun', 'Tujuan', 'Tipe Butir', 'Butir'], items);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Lembar terurai (hasil readSheets) -> buffer XLSX apa adanya, tanpa validasi; tidak pernah menulis rumus. */
async function writeSheets(sheets) {
  const wb = new ExcelJS.Workbook();
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name);
    for (const { n, vals } of s.grid) {
      const row = ws.getRow(n);
      vals.forEach((x, i) => { if (x !== null && x !== undefined) row.getCell(i + 1).value = (typeof x === 'object' && !(x instanceof Date)) ? String(x) : x; });
      row.eachCell((cell) => { if (typeof cell.value === 'string' && RISKY.test(cell.value)) cell.numFmt = '@'; });
    }
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Template unduhan: contoh sintetis kecil (bukan DACUM asli). */
function templatePackage() {
  return writePackage({
    jobRole: { name: 'Contoh Engineer Layanan', division: 'Contoh Divisi', description: null },
    levels: [{ name: 'Junior', programTier: 'basic' }, { name: 'Senior', programTier: 'intermediate' }, { name: 'Lead', programTier: 'advanced' }],
    jobFunctions: [{ order: 1, name: 'Menyiapkan layanan' }, { order: 2, name: 'Menangani insiden' }],
    competencies: [
      { code: 'ST-B1', name: 'Memahami kontrak layanan', kind: 'job', stream: 'Specific Technical', programTier: 'basic', definition: 'Memahami isi kontrak dan cakupan layanan',
        indicators: ['Menjelaskan SOW', 'Menjelaskan SLA'], requiredScore: 3, importance: 3, jobFunctions: [1] },
      { code: 'ST-I1', name: 'Menangani eskalasi insiden', kind: 'job', stream: 'Specific Technical', programTier: 'intermediate', definition: 'Mengelola insiden sampai selesai',
        indicators: ['Mengikuti matriks eskalasi'], requiredScore: 3, importance: 4, jobFunctions: [2] },
      { code: 'NT-B1', name: 'Komunikasi dengan pelanggan', kind: 'job', stream: 'Non Technical', programTier: 'basic', definition: 'Berkomunikasi jelas dengan pelanggan',
        indicators: [], requiredScore: 3, importance: 3, jobFunctions: [1, 2] },
    ],
    modules: [
      { code: 'ST-B1', name: 'Memahami kontrak layanan', level: 'basic', stream: 'Specific Technical', objective: 'Memahami isi kontrak dan cakupan layanan',
        items: [{ kind: 'K', text: 'Isi dokumen SOW' }, { kind: 'S', text: 'Membaca target SLA' }, { kind: 'A', text: 'Teliti terhadap komitmen layanan' }] },
      { code: 'ST-I1', name: 'Menangani eskalasi insiden', level: 'intermediate', stream: 'Specific Technical', objective: 'Mengelola insiden sampai selesai',
        items: [{ kind: 'K', text: 'Matriks eskalasi' }, { kind: 'S', text: 'Menulis laporan insiden' }] },
    ],
  });
}

module.exports = { readSheets, writePackage, writeSheets, templatePackage };
