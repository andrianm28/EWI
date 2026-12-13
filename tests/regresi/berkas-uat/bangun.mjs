// Berkas impor sintetis untuk kasus UAT-xx (tests/regresi/kasus-uat-11des.mjs): sama bentuknya dengan berkas fasilitator
// UAT 11 Des (jenjang, kamus DACUM per jabatan, katalog modul Pareto, data karyawan, hasil DNA, kinerja, status lulus),
// tetapi untuk tenant uat dari apps/api/scripts/seed-uat-kosong.js. Data contoh, bukan data karyawan sungguhan.
// Kamus sengaja memuat jebakan yang ditemukan di staging 10 Des (docs/designs/uat-11des-temuan.md): kompetensi inti
// berjabatan (T2), satu kompetensi per jenjang (T4), Level Program (T1), dan katalog berkolom LMS elitementor (T5).
// Pakai: node bangun.mjs <folder>  atau  import { bangunBerkas } from './berkas-uat/bangun.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const ExcelJS = require('exceljs')

export const JABATAN = 'Service Delivery L1'
export const KOMP = {
  fondasi: 'Fondasi Layanan Managed Service: Kontrak/SOW, SLA & Form Standar',
  tiket: 'Ticket Life Cycle, Konfirmasi Formal & Ekspektasi Customer',
  insiden: 'Incident Intake, Severity & Escalation Path',
  rca: 'Root Cause Analysis & Post-Incident Report',
  provisioning: 'Provisioning & Infrastructure Foundations',
  analitis: 'Foundational Analytical Thinking',
  etika: 'Etika Kerja & Fondasi Profesional',
  orientasi: 'Orientasi Customer & Kolaborasi Tim',
}
export const KARYAWAN = [
  // [ID, nama, email, peran, ID atasan, jenjang]
  ['UAT-A1', 'Atasan UAT', 'atasan@uat.test', 'atasan', '', 'Senior'],
  ['UAT-K01', 'Karyawan Satu', 'k1@uat.test', 'karyawan', 'UAT-A1', 'Junior'],
  ['UAT-K02', 'Karyawan Dua', 'k2@uat.test', 'karyawan', 'UAT-A1', 'Junior'],
]
export const KURSUS = [
  // [kode, judul, kompetensi, program, LMS]
  ['SDL1-INC', 'Incident Intake & Escalation', KOMP.insiden, 'intermediate', 'elitementor'],
  ['SDL1-RCA', 'Root Cause Analysis Dasar', KOMP.rca, 'advanced', 'elitementor'],
  ['SDL1-SLA', 'Membaca SLA dan Kontrak Layanan', KOMP.fondasi, 'basic', 'moodle'],
]
/** Periode kinerja = bulan berjalan WIB, supaya selalu periode terbaru di papan Gap OKR. */
export function periodeWib(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit' }).format(now)
}

async function tulis(file, header, rows) {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Data')
  ws.addRow(header)
  for (const r of rows) ws.addRow(r)
  await wb.xlsx.writeFile(file)
  return file
}

export async function bangunBerkas(dir, { now = new Date() } = {}) {
  fs.mkdirSync(dir, { recursive: true })
  const f = (n) => path.join(dir, n)
  const periode = periodeWib(now)
  const tanggal = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(now)
  const berkas = {}
  berkas.jenjang = await tulis(f('1-jenjang-program.xlsx'), ['Job Role', 'Divisi', 'Jenjang', 'Urutan', 'Program Wajib'], [
    [JABATAN, 'Service Delivery', 'Junior', 1, 'basic'],
    [JABATAN, 'Service Delivery', 'Senior', 2, 'intermediate'],
  ])
  // Kamus per jabatan (Admin > Impor data & integrasi > 1. Model kompetensi): Kode + Level Program (T1), satu
  // kompetensi dengan baris per jenjang (T4), dan kompetensi inti berjabatan (T2).
  berkas.kamus = await tulis(f('3-kamus-per-jabatan.xlsx'),
    ['Job Role', 'Jenjang', 'Jenis', 'Kode', 'Kompetensi', 'Level Program', 'Definisi', 'Indikator', 'Skor Minimal', 'Kepentingan', 'Sumber'], [
      [JABATAN, '', 'jabatan', 'ST-B1', KOMP.fondasi, 'basic', 'Memahami kontrak layanan', 'Menjelaskan SLA', 3, 4, 'dacum'],
      [JABATAN, '', 'jabatan', 'ST-B2', KOMP.tiket, 'basic', 'Mengelola siklus tiket', 'Menutup tiket dengan konfirmasi', 3, 4, 'dacum'],
      [JABATAN, '', 'jabatan', 'ST-I3', KOMP.insiden, 'intermediate', 'Menerima dan mengeskalasi insiden', 'Menentukan severity', 3, 5, 'dacum'],
      [JABATAN, 'Junior', 'jabatan', 'ST-A2J', KOMP.rca, 'advanced', 'Analisis akar masalah (Junior)', 'Menyusun kronologi', 3, 5, 'dacum'],
      [JABATAN, 'Senior', 'jabatan', 'ST-A2S', KOMP.rca, 'advanced', 'Analisis akar masalah (Senior)', 'Menulis laporan pasca-insiden', 4, 5, 'dacum'],
      [JABATAN, '', 'jabatan', 'ST-B4', KOMP.provisioning, 'basic', 'Dasar provisioning', 'Menyiapkan VM', 3, 3, 'dacum'],
      [JABATAN, '', 'jabatan', 'ST-I5', KOMP.analitis, 'intermediate', 'Berpikir analitis', 'Memecah masalah', 3, 3, 'dacum'],
      [JABATAN, '', 'inti', '', KOMP.etika, '', 'Etika kerja', 'Tepat waktu', 3, 4, 'dacum'],
      [JABATAN, '', 'inti', '', KOMP.orientasi, '', 'Orientasi customer', 'Kolaborasi tim', 3, 4, 'dacum'],
    ])
  berkas.katalog = await tulis(f('4-katalog-modul-pareto.xlsx'), ['Kode Course', 'Judul Course', 'Kompetensi', 'Program', 'LMS'], KURSUS)
  berkas.karyawan = await tulis(f('2-karyawan.xlsx'), ['ID Karyawan', 'Nama', 'Email', 'Peran', 'ID Atasan', 'Job Role', 'Jenjang'],
    KARYAWAN.map(([id, nama, email, peran, atasan, jenjang]) => [id, nama, email, peran, atasan, JABATAN, jenjang]))
  const skor = {
    'k1@uat.test': { fondasi: 3, tiket: 3, insiden: 2, rca: 1, provisioning: 4, analitis: 4, etika: 3, orientasi: 2 },
    'k2@uat.test': { fondasi: 3, tiket: 4, insiden: 2, rca: 1, provisioning: 3, analitis: 3, etika: 3, orientasi: 3 },
  }
  berkas.dna = await tulis(f('5-hasil-dna.xlsx'), ['Email', 'Kompetensi', 'Skor', 'Bukti', 'Pewawancara', 'Tanggal Wawancara'],
    Object.entries(skor).flatMap(([email, s]) => Object.entries(s).map(([k, v]) => [email, KOMP[k], v, 'Data contoh regresi UAT', 'Fasilitator UAT', tanggal])))
  // Kinerja (T6, keputusan user 10 Des): OKR k1 sendiri di bawah 80% (70/90 = 77,78), tetapi rata-rata OKR + KPI + SLA
  // = 92,59, jadi k1 hanya memenuhi syarat bila KPI dan SLA ikut dihitung. k2 di bawah 80% dengan aturan mana pun.
  berkas.kinerja = await tulis(f('6-kinerja.xlsx'), ['Email', 'Jenis Metrik', 'Nama Metrik', 'Tipe Nilai', 'Target', 'Realisasi', 'Arah', 'Satuan', 'Periode'], [
    ['k1@uat.test', 'okr', 'Laporan pasca-insiden tepat waktu', 'persen', '90%', '70%', 'lebih tinggi lebih baik', '%', periode],
    ['k1@uat.test', 'kpi', 'Waktu penyelesaian insiden P2', 'angka', 4, 3.5, 'lebih rendah lebih baik', 'jam', periode],
    ['k1@uat.test', 'sla', 'Tiket P2 selesai dalam SLA', 'persen', '95%', '96%', 'lebih tinggi lebih baik', '%', periode],
    ['k2@uat.test', 'okr', 'Laporan pasca-insiden tepat waktu', 'persen', '90%', '60%', 'lebih tinggi lebih baik', '%', periode],
    ['k2@uat.test', 'kpi', 'Waktu penyelesaian insiden P2', 'angka', 4, 7, 'lebih rendah lebih baik', 'jam', periode],
    ['k2@uat.test', 'sla', 'Tiket P2 selesai dalam SLA', 'persen', '95%', '80%', 'lebih tinggi lebih baik', '%', periode],
  ])
  berkas.lulus = await tulis(f('7-status-lulus-program.xlsx'), ['Email', 'Program', 'Status', 'Tanggal Lulus'], [
    ['k1@uat.test', 'basic', 'lulus', tanggal],
    ['k1@uat.test', 'intermediate', 'lulus', tanggal],
  ])
  return { ...berkas, periode }
}

if (process.argv[1] && import.meta.url === new URL(`file://${path.resolve(process.argv[1])}`).href) {
  const dir = process.argv[2] || 'berkas-uat-keluaran'
  const r = await bangunBerkas(dir)
  console.log(`berkas UAT: ${Object.keys(r).length - 1} berkas di ${dir} (periode ${r.periode})`)
}
