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
// PK-U3: Paket DACUM ditulis dengan penulis workbook API yang sama (satu format, tidak disalin)
const { writePackage } = require('../../../apps/api/src/modules/dacum/workbook.js')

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
  // PK-U3 (UAT-1a): Paket DACUM = jenjang + kamus di atas dalam satu berkas, ditambah job function dan lembar Modul.
  // Kode wajib di paket, jadi kompetensi inti berjabatan diberi kode NT-*.
  const k = (code, name, tier, definition, indicator, score, importance, extra = {}) => ({
    code, name, kind: 'job', stream: null, programTier: tier, careerLevel: null, definition, indicators: [indicator], requiredScore: score, importance, stage: null, jobFunctions: null, ...extra,
  })
  berkas.paket = path.join(dir, '1-paket-dacum.xlsx')
  fs.writeFileSync(berkas.paket, await writePackage({
    jobRole: { name: JABATAN, division: 'Service Delivery', description: null },
    levels: [{ name: 'Junior', programTier: 'basic' }, { name: 'Senior', programTier: 'intermediate' }],
    jobFunctions: [{ order: 1, name: 'Menangani tiket dan insiden pelanggan' }, { order: 2, name: 'Menyiapkan infrastruktur layanan' }],
    competencies: [
      k('ST-B1', KOMP.fondasi, 'basic', 'Memahami kontrak layanan', 'Menjelaskan SLA', 3, 4, { jobFunctions: [1] }),
      k('ST-B2', KOMP.tiket, 'basic', 'Mengelola siklus tiket', 'Menutup tiket dengan konfirmasi', 3, 4, { jobFunctions: [1] }),
      k('ST-I3', KOMP.insiden, 'intermediate', 'Menerima dan mengeskalasi insiden', 'Menentukan severity', 3, 5, { jobFunctions: [1] }),
      k('ST-A2J', KOMP.rca, 'advanced', 'Analisis akar masalah (Junior)', 'Menyusun kronologi', 3, 5, { careerLevel: 'Junior' }),
      k('ST-A2S', KOMP.rca, 'advanced', 'Analisis akar masalah (Senior)', 'Menulis laporan pasca-insiden', 4, 5, { careerLevel: 'Senior' }),
      k('ST-B4', KOMP.provisioning, 'basic', 'Dasar provisioning', 'Menyiapkan VM', 3, 3, { jobFunctions: [2] }),
      k('ST-I5', KOMP.analitis, 'intermediate', 'Berpikir analitis', 'Memecah masalah', 3, 3),
      k('NT-ETIKA', KOMP.etika, null, 'Etika kerja', 'Tepat waktu', 3, 4, { kind: 'core' }),
      k('NT-ORIENTASI', KOMP.orientasi, null, 'Orientasi customer', 'Kolaborasi tim', 3, 4, { kind: 'core' }),
    ],
    modules: [
      { code: 'ST-B1', name: KOMP.fondasi, level: 'basic', stream: 'Specific Technical', objective: 'Memahami kontrak layanan',
        items: [{ kind: 'K', text: 'Isi kontrak SOW' }, { kind: 'S', text: 'Membaca target SLA' }] },
      { code: 'ST-I3', name: KOMP.insiden, level: 'intermediate', stream: 'Specific Technical', objective: 'Menerima dan mengeskalasi insiden',
        items: [{ kind: 'K', text: 'Matriks severity' }, { kind: 'A', text: 'Tenang saat eskalasi' }] },
    ],
  }))
  // PK-U3 (UAT-1a-ubah): form DACUM layout ETA sintetis untuk Ubah DACUM mentah (jalur tanpa AI)
  const eta = new ExcelJS.Workbook()
  const jcm = eta.addWorksheet('Tool 1 - JCM')
  ;[['JOB ROLE', 'JOB FUNCTIONS'], ['Engineer', 1, 'Menyiapkan layanan pelanggan'], ['Engineer', 2, 'Menangani insiden']].forEach((r) => jcm.addRow(r))
  const ksa = eta.addWorksheet('Tool 2 - LC KSA Consolidation')
  ;[['LEVEL', 'COURSE', 'SUB STREAMING', 'KSA', 'CONTEXT', 'CODING', 'LEARNING TOPIC', 'LEARNING OBJECTIVE'],
    ['Basic', 'UB-B1', 'Technical', 'K', 'Isi kontrak SOW', '1.1.a', 'Fondasi Layanan Uji', 'Memahami kontrak'],
    ['Basic', 'UB-B1', 'Technical', 'S', 'Membaca SLA', '1.2.a//2.1.a', null, null],
    ['Intermediate', 'UB-I1', 'Technical', 'S', 'Eskalasi insiden', '2.1.b', 'Eskalasi Insiden Uji', 'Mengelola eskalasi'],
  ].forEach((r) => ksa.addRow(r))
  berkas.dacumEta = path.join(dir, '1-dacum-form-eta.xlsx')
  await eta.xlsx.writeFile(berkas.dacumEta)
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
