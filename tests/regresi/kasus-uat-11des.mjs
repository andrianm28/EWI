// Regresi 8 fungsi UAT 11 Des dari DB kosong (docs/designs/uat-11des-temuan.md bagian 3). Tenant uat dari
// apps/api/scripts/seed-uat-kosong.js: tanpa jabatan, kamus, karyawan, atau kinerja. Semua data masuk lewat layar
// impor dengan berkas dari berkas-uat/bangun.mjs, berurutan seperti panduan UAT (GDoc "Panduan UAT ELGOS 11 Des 2026").
// Kasus saling bergantung dan berurutan: UAT-1a harus jalan sebelum UAT-1b, dst. Satu kasus = satu akun; hanya hr@uat
// yang berganti tampilan (Admin untuk kamus, lalu kembali ke HR) sehingga tokennya diputar runner.
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { bangunBerkas, JABATAN, KOMP } from './berkas-uat/bangun.mjs'

const require = createRequire(import.meta.url)
const { moduleFor } = require('../../deploy/dev-worktree/em-sim/content.js')
const HR = 'HR / L&D', AT = 'Atasan', KY = 'Karyawan'
let berkasJanji = null
/** Berkas impor dibuat sekali per run, di folder sementara (bukan di repo). */
const berkas = () => (berkasJanji ||= bangunBerkas(path.join(os.tmpdir(), `elgos-berkas-uat-${process.pid}`)))
const dasar = { lapis: 'L1 Regression', prioritas: 'P0', jenis: 'Positif', verifikasi: 'Alur layar DB kosong', sumber: 'UAT 11 Des (email 4 Des), laporan validasi staging 10 Des' }

/** Pilih tampilan di top bar (Admin, HR / L&D, Atasan, Karyawan). Server memutar token (switch-role). */
async function tampilan(U, label) {
  const tombol = U.page.getByRole('group', { name: 'Tampilan' }).getByRole('button', { name: new RegExp(`^${label.replace(/[/()]/g, '\\$&')}`) })
  if (await tombol.getAttribute('aria-pressed').catch(() => null) === 'true') return
  await U.klik(tombol)
  await U.page.waitForTimeout(800)
}

/**
 * PK-U4 (D4): semua impor di Admin Organisasi › Impor data & integrasi, satu langkah per jenis (`langkah-<kind>`).
 * Buka langkah lewat alamat #impor-<kind> (lipatan terbuka otomatis), isi isian tambahan, pilih berkas, Periksa, Simpan.
 */
async function imporAdmin(U, kind, file, { baris, jabatan } = {}) {
  const p = U.page
  await U.ke(`/admin/impor#impor-${kind}`)
  const langkah = p.getByTestId(`langkah-${kind}`)
  if (!(await langkah.waitFor({ timeout: 8000 }).then(() => true, () => false))) { U.gagal(`langkah impor ${kind} tidak ada di Admin`); return false }
  const lipat = langkah.locator('details')
  if ((await lipat.getAttribute('open')) === null) await U.klik(lipat.locator('summary'))
  if (jabatan) await langkah.getByLabel('Impor kamus untuk jabatan').selectOption({ label: jabatan })
  await langkah.getByLabel('Berkas (.xlsx atau .csv)').setInputFiles(file)
  return periksaSimpan(U, kind, baris, langkah)
}

/** Jalankan langkah di tampilan Admin, lalu selalu kembali ke HR: runner menyimpan token terakhir untuk kasus uat-hr berikutnya. */
async function diAdmin(U, fn) {
  await U.ke('/dashboard') // pengalih Tampilan ada di top bar halaman yang sudah dimuat
  await tampilan(U, 'Admin Organisasi')
  try { await fn() } finally { await tampilan(U, 'HR / L&D') }
}

async function periksaSimpan(U, jenis, baris, wadah = U.page) {
  const p = U.page
  await U.klik(wadah.getByRole('button', { name: 'Periksa', exact: true }).filter({ visible: true }))
  const simpan = wadah.getByRole('button', { name: /^Simpan \d+ baris/ }).filter({ visible: true })
  const ada = await simpan.first().waitFor({ timeout: 8000 }).then(() => true, () => false)
  if (!ada) {
    const galat = await p.locator('[role=alert], .el-error-summary, table').filter({ visible: true }).allInnerTexts().catch(() => [])
    U.gagal(`impor ${jenis}: tombol Simpan tidak muncul — ${galat.join(' | ').replace(/\s+/g, ' ').slice(0, 300)}`)
    return false
  }
  const label = await simpan.first().innerText()
  if (baris !== undefined) U.harap(label.includes(`Simpan ${baris} baris`), `impor ${jenis}: "${label.trim()}" = Simpan ${baris} baris`)
  await U.klik(simpan)
  const ok = await wadah.getByText(/baris disimpan/).filter({ visible: true }).first().waitFor({ timeout: 10000 }).then(() => true, () => false)
  U.harap(ok, `impor ${jenis}: muncul "N baris disimpan"`)
  return ok
}

// PK-U3 (11 Des, keputusan D1): jenjang + kamus + job function + modul masuk lewat satu Paket DACUM di Admin.
const UAT_1A = { ...dasar, id: 'UAT-1a', peran: HR, akun: 'uat-hr', modul: 'Import data', layar: 'adm--paket-dacum',
  judul: 'Fungsi 1a: unggah Paket DACUM di Admin (jabatan, jenjang, job function, kamus, modul), sahkan kamus',
  prasyarat: 'DB kosong (seed-uat-kosong); login hr@uat.test (HR + Admin)',
  langkah: ['Ganti Tampilan ke Admin, Impor data & integrasi, kartu 1. Model kompetensi, Unggah Paket DACUM, periksa pratinjau, Simpan paket',
    'Ganti Tampilan ke HR / L&D, Developmental Needs, Buka kamus kompetensi, Sahkan kamus', 'Dashboard tidak lagi menulis "menunggu persetujuan HR"'],
  harapan: 'Jabatan + 2 jenjang + 2 job function + 9 kompetensi (termasuk 1 kompetensi per jenjang dan 2 inti berjabatan) + 2 modul tersimpan dari satu berkas; semua kompetensi disahkan (T2).',
  async jalan(U) {
    const b = await berkas()
    await U.ke('/dna') // pemilih Tampilan ada di top bar halaman yang sudah termuat
    await tampilan(U, 'Admin Organisasi')
    // Selalu kembali ke HR walau langkah Admin gagal: runner menyimpan token terakhir untuk kasus uat-hr berikutnya
    try {
      await U.ke('/admin/impor')
      const panel = U.page.getByTestId('dacum-paket')
      await panel.getByTestId('dacum-paket-berkas').setInputFiles(b.paket)
      const pratinjau = U.page.getByTestId('dacum-pratinjau')
      const ada = await pratinjau.waitFor({ timeout: 10000 }).then(() => true, () => false)
      U.harap(ada, 'Pratinjau Paket DACUM muncul')
      if (ada) {
        const teks = (await pratinjau.innerText()).replace(/\s+/g, ' ')
        U.harap(/9 kompetensi akan menunggu Sahkan HR/.test(teks), `pratinjau: 9 kompetensi menunggu Sahkan HR (${teks.slice(0, 200)})`)
        await U.klik(pratinjau.getByRole('button', { name: 'Simpan paket' }))
        await U.ada(/Paket DACUM tersimpan: 9 kompetensi, 2 modul/, 'Paket DACUM tersimpan: 9 kompetensi, 2 modul')
      }
    } finally {
      await tampilan(U, 'HR / L&D')
    }
    await U.ke('/dna')
    await U.klik('Buka kamus kompetensi')
    await U.klik('Sahkan kamus')
    await U.ada(/Kamus sudah disahkan HR/, 'Kamus sudah disahkan HR')
    await U.ada(/9 kompetensi disahkan/, '9 kompetensi disahkan (inti berjabatan ikut disahkan, T2)')
    await U.ke('/dashboard')
    U.harap(!(await U.page.getByText(/menunggu persetujuan HR/).filter({ visible: true }).count()), 'Dashboard tidak lagi menulis "Kamus kompetensi menunggu persetujuan HR" (T2)')
  } }

// PK-U3: Ubah DACUM mentah (form ETA sintetis, tanpa AI) ke jabatan lain; dijalankan terakhir supaya tidak mengubah data kasus lain.
const UAT_1A_UBAH = { ...dasar, id: 'UAT-1a-ubah', peran: HR, akun: 'uat-hr', modul: 'Import data', layar: 'adm--ubah-dacum', prioritas: 'P1',
  judul: 'Fungsi 1a: Ubah DACUM mentah (form ETA) di Admin, pratinjau, simpan',
  prasyarat: 'UAT-1a', langkah: ['Ganti Tampilan ke Admin, Impor data & integrasi, Ubah DACUM mentah, ketik jabatan tujuan, pilih berkas DACUM', 'Pratinjau "Dikenali sebagai form DACUM ETA", Simpan paket'],
  harapan: 'Form DACUM ETA dikenali tanpa AI; jabatan baru dengan 2 kompetensi dan 2 modul tersimpan.',
  async jalan(U) {
    const b = await berkas()
    await U.ke('/dna') // pemilih Tampilan ada di top bar halaman yang sudah termuat
    await tampilan(U, 'Admin Organisasi')
    try {
      await U.ke('/admin/impor')
      const panel = U.page.getByTestId('dacum-paket')
      await U.klik(panel.getByText('Ubah DACUM mentah'))
      await panel.getByLabel('Jabatan tujuan').fill('Service Delivery Uji Ubah DACUM')
      await panel.getByTestId('dacum-mentah-berkas').setInputFiles(b.dacumEta)
      const pratinjau = U.page.getByTestId('dacum-pratinjau')
      const ada = await pratinjau.waitFor({ timeout: 20000 }).then(() => true, () => false)
      U.harap(ada, 'Pratinjau hasil Ubah DACUM muncul')
      if (ada) {
        await U.ada(/Dikenali sebagai form DACUM ETA/, 'Dikenali sebagai form DACUM ETA (tanpa AI)')
        await U.klik(pratinjau.getByRole('button', { name: 'Simpan paket' }))
        await U.ada(/Paket DACUM tersimpan: 2 kompetensi, 2 modul/, 'Paket DACUM tersimpan: 2 kompetensi, 2 modul')
      }
    } finally {
      await tampilan(U, 'HR / L&D')
    }
  } }

const UAT_1B = { ...dasar, id: 'UAT-1b', peran: HR, akun: 'uat-hr', modul: 'Import data', layar: 'admin--impor-katalog',
  judul: 'Fungsi 1b: katalog modul Pareto dengan kolom LMS (EliteMentor + Moodle)',
  prasyarat: 'UAT-1a', langkah: ['Tampilan Admin, Impor data & integrasi, langkah 2.1 Katalog course, berkas katalog, Periksa, Simpan'],
  harapan: '3 course tersimpan, 2 di LMS elitementor (T5).',
  async jalan(U) {
    const b = await berkas()
    await diAdmin(U, () => imporAdmin(U, 'catalog_courses', b.katalog, { baris: 3 }))
  } }

const UAT_1C = { ...dasar, id: 'UAT-1c', peran: HR, akun: 'uat-hr', modul: 'Import data', layar: 'admin--impor-karyawan',
  judul: 'Fungsi 1c: data karyawan tim lalu skor kompetensi karyawan (kamus per jenjang)',
  prasyarat: 'UAT-1b', langkah: ['Tampilan Admin: langkah 3.1 Data karyawan & posisi', 'Langkah 5.1 Skor kompetensi karyawan'],
  harapan: '3 karyawan tersimpan (atasan + 2 karyawan); 16 skor kompetensi tersimpan walau satu kompetensi punya baris per jenjang (T4).',
  async jalan(U) {
    const b = await berkas()
    await diAdmin(U, async () => {
      await imporAdmin(U, 'employees', b.karyawan, { baris: 3 })
      await imporAdmin(U, 'dna_results', b.dna, { baris: 16 })
    })
  } }

const UAT_1D = { ...dasar, id: 'UAT-1d', peran: HR, akun: 'uat-hr', modul: 'Import data', layar: 'admin--impor-kinerja',
  judul: 'Fungsi 1d: kinerja OKR, KPI, SLA',
  prasyarat: 'UAT-1c', langkah: ['Tampilan Admin: langkah 4.1 Kinerja KPI/OKR/SLA, Periksa, Simpan', 'Langkah 5.2 Status lulus program (prasyarat fungsi 8)'],
  harapan: '6 baris kinerja dan 2 status lulus program tersimpan.',
  async jalan(U) {
    const b = await berkas()
    await diAdmin(U, async () => {
      await imporAdmin(U, 'tna_performance', b.kinerja, { baris: 6 })
      await imporAdmin(U, 'dna_completions', b.lulus, { baris: 2 })
    })
  } }


/** Tenggat paling cepat besok (WIB), format input date. */
function besokWib() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(Date.now() + 24 * 3600 * 1000))
}
const sel = (U, re) => U.page.getByRole('tabpanel').getByRole('link', { name: re }).first()

const UAT_2A = { ...dasar, id: 'UAT-2a', peran: HR, akun: 'uat-hr', modul: 'Dashboard', layar: 'hr--dash',
  judul: 'Fungsi 2 (HR): dashboard, gap kompetensi, gap OKR, kebutuhan pengembangan pegawai',
  prasyarat: 'UAT-1d', langkah: ['Dashboard utama', 'Training Needs: Gap kompetensi, Gap OKR', 'Developmental Needs: Kebutuhan pengembangan pegawai'],
  harapan: 'Gap Incident Intake dan RCA tampil; gap OKR berisi metrik k2; tahap pegawai dihitung (bukan semua "Belum dinilai", T1).',
  async jalan(U) {
    await U.ke('/dashboard')
    await U.ada(/Perlu tindakan/, 'bagian Perlu tindakan')
    await U.ke('/tna'); await U.tab('Gap kompetensi')
    await U.ada(sel(U, new RegExp(KOMP.insiden.slice(0, 20))), `gap ${KOMP.insiden}`)
    await U.ada(sel(U, /Root Cause Analysis/), 'gap Root Cause Analysis')
    await U.tab('Gap OKR')
    await U.ada(U.page.getByRole('tabpanel').getByText('Laporan pasca-insiden tepat waktu').first(), 'gap OKR k2')
    await U.ke('/dna'); await U.tab('Kebutuhan pengembangan pegawai')
    const panel = U.page.getByRole('tabpanel')
    U.harap(!(await U.page.getByTestId('dn-tanpa-level').count()), 'tidak ada catatan "kamus belum punya Level Program" (kamus berisi Level Program)')
    for (const nama of ['Karyawan Satu', 'Karyawan Dua']) {
      const baris = panel.getByRole('row').filter({ hasText: nama })
      await baris.first().waitFor({ timeout: 8000 }).catch(() => {})
      const teks = (await baris.first().innerText().catch(() => '')).replace(/\s+/g, ' ')
      U.harap(/Intermediate/.test(teks) && !/Belum dinilai/.test(teks), `tahap ${nama} dihitung dari Level Program, bukan "Belum dinilai" (T1): ${teks.slice(0, 120)}`)
    }
  } }

const UAT_2B = { ...dasar, id: 'UAT-2b', peran: AT, akun: 'uat-atasan', modul: 'Dashboard', layar: 'atasan--dash',
  judul: 'Fungsi 2 (atasan): dashboard tim dan gap tim sendiri',
  prasyarat: 'UAT-1d (atasan@ atasan k1 dan k2 dari impor karyawan)', langkah: ['Dashboard tim', 'Training Needs: Gap kompetensi, Gap OKR'],
  harapan: 'Anggota tim (Karyawan Satu, Karyawan Dua) dan gap tim tampil.',
  async jalan(U) {
    await U.ke('/dashboard')
    const kpi = (re) => U.page.locator('.el-kpi').filter({ has: U.page.locator('.el-kpi__label', { hasText: re }) })
    await U.ada(kpi(/Pegawai dianalisis/i).filter({ hasText: 'dari 2 pegawai' }), 'Pegawai dianalisis: hanya 2 anggota tim sendiri')
    await U.ada(kpi(/Gap kompetensi aktif/i).filter({ hasText: /[1-9]/ }), 'Gap kompetensi aktif tim terisi')
    await U.ke('/tna'); await U.tab('Gap kompetensi')
    await U.ada(sel(U, /Root Cause Analysis/), 'gap tim Root Cause Analysis')
    await U.tab('Gap OKR')
    await U.ada(U.page.getByRole('tabpanel').getByText('Laporan pasca-insiden tepat waktu').first(), 'gap OKR tim')
  } }

const UAT_3 = { ...dasar, id: 'UAT-3', peran: AT, akun: 'uat-atasan', modul: 'Training Needs', layar: 'atasan--gap',
  judul: 'Fungsi 3: atasan menugaskan wawancara akar masalah ke proyek draf',
  prasyarat: 'UAT-2b; proyek TNA draf "UAT L1"', langkah: ['Gap kompetensi: klik Root Cause Analysis', 'Mulai wawancara akar masalah', 'Proyek UAT L1, centang Karyawan Satu, tenggat besok', 'Tugaskan wawancara'],
  harapan: '"1 wawancara ditugaskan."',
  async jalan(U) {
    await U.ke('/tna'); await U.tab('Gap kompetensi')
    await U.klik(sel(U, /Root Cause Analysis/))
    await U.klik('Mulai wawancara akar masalah')
    const form = U.page.getByRole('form', { name: 'Tugaskan wawancara' })
    await form.getByLabel('Proyek').selectOption({ label: 'UAT L1' })
    await form.getByRole('checkbox', { name: 'Karyawan Satu' }).check()
    await form.getByLabel('Tenggat').fill(besokWib())
    await U.klik(form.getByRole('button', { name: 'Tugaskan wawancara' }))
    await U.ada(/1 wawancara ditugaskan/, '1 wawancara ditugaskan')
  } }

const UAT_4 = { ...dasar, id: 'UAT-4', peran: KY, akun: 'uat-k1', modul: 'Wawancara akar masalah', layar: 'karyawan--iv',
  judul: 'Fungsi 4: karyawan menjalankan wawancara (ketik) dan mengirim ringkasan ke HR',
  prasyarat: 'UAT-3', langkah: ['Hasil saya: Mulai wawancara', 'Centang persetujuan, Ketik, Lanjut ke wawancara', 'Jawab sampai AI berhenti bertanya', 'Lihat ringkasan temuan, Sesuai, kirim ke HR'],
  harapan: 'AI bertanya; ringkasan terkirim ("Terima kasih. Ringkasan sudah dikirim ke HR untuk ditinjau."). Bila AI menutup lebih cepat, layar memberi tahu (T10).',
  async jalan(U) {
    const p = U.page
    await U.ke('/my')
    await U.klik(p.getByTestId('my-invitations').getByRole('link', { name: 'Mulai wawancara' }))
    await p.getByRole('checkbox', { name: /setuju mengikuti wawancara/ }).check()
    const ketik = p.getByRole('radio', { name: 'Ketik' }); if (await ketik.count()) await ketik.check()
    await U.klik('Lanjut ke wawancara')
    await U.ada(p.getByRole('log', { name: 'Percakapan wawancara' }), 'percakapan wawancara')
    // Jawaban memuat tanda pelatihan dan tanda non-pelatihan (SOP/sistem) supaya fungsi 5 dan 6 punya temuan keduanya
    const jawaban = [
      'Saat insiden P2 minggu lalu saya belum tahu format laporan pasca-insiden dan belum pernah ikut pelatihan analisis akar masalah.',
      'SOP eskalasi di tim belum menjelaskan kapan laporan pasca-insiden wajib dibuat, dan templatenya tidak ada di sistem tiket.',
      'Kalau ada contoh laporan dan pelatihan 5 Whys, saya rasa saya bisa menulis laporan yang lengkap.',
      'Itu saja yang bisa saya ceritakan.',
    ]
    // RV-1.19: tombol ringkasan baru ada setelah AI selesai bertanya, jadi jawab terus sampai kotaknya hilang (paling banyak 8 pertanyaan)
    for (let i = 0; i <= 8; i++) {
      const kotak = p.getByPlaceholder('Ketik jawaban Anda').filter({ visible: true })
      if (!(await kotak.count())) {
        U.catat(`AI berhenti bertanya setelah ${i} jawaban`)
        // T10: kotak jawaban hilang harus disertai pesan, bukan layar diam
        await U.ada(p.getByTestId('iv-ai-selesai'), 'pesan "AI sudah selesai bertanya" saat kotak jawaban hilang (T10)')
        break
      }
      await kotak.fill(jawaban[i] ?? jawaban.at(-1))
      await U.S.klik(p.getByRole('button', { name: 'Kirim', exact: true }))
      await p.waitForTimeout(1200)
    }
    await U.klik('Lihat ringkasan temuan')
    await U.klik('Sesuai, kirim ke HR')
    // RV-1.17: kirim final minta konfirmasi di dialog
    await U.klik(p.getByRole('dialog').getByRole('button', { name: 'Kirim ke HR' }))
    await U.ada(/Ringkasan sudah dikirim ke HR/, 'ringkasan dikirim ke HR')
  } }

const UAT_5A = { ...dasar, id: 'UAT-5a', peran: HR, akun: 'uat-hr', modul: 'Training Needs', layar: 'hr--review',
  judul: 'Fungsi 5 (HR): review hasil AI, klasifikasi, Tugaskan di EliteMentor',
  prasyarat: 'UAT-4', langkah: ['Dashboard utama: Perlu tindakan, Tinjau', 'Setujui tiap temuan', 'Gap kompetensi, kompetensi tadi, Langsung ke tinjauan HR', 'Temuan pertama Training Needs, temuan lain Improvement Needs', 'Tugaskan di EliteMentor'],
  harapan: 'Temuan disetujui; klasifikasi tersimpan; "Penugasan terkirim ke EliteMentor" (katalog EliteMentor statis, T5).',
  async jalan(U) {
    const p = U.page
    await U.ke('/dashboard')
    await U.klik(p.getByRole('link', { name: 'Tinjau' }).first())
    await U.ada(p.getByRole('tab', { name: /Menunggu review \([1-9]/ }), 'tab Menunggu review berisi temuan')
    for (let i = 0; i < 6; i++) {
      const b = p.getByRole('button', { name: 'Setujui', exact: true }).filter({ visible: true })
      if (!(await b.count())) break
      await U.S.klik(b.first()); await p.waitForTimeout(600)
    }
    await U.ada(p.getByRole('tab', { name: /Menunggu review \(0\)/ }), 'semua temuan sudah direview')
    await U.ke('/tna'); await U.tab('Gap kompetensi')
    await U.klik(sel(U, /Root Cause Analysis/))
    await U.klik('Langsung ke tinjauan HR')
    const grup = p.getByRole('group', { name: /^Klasifikasi:/ })
    const n = await grup.count()
    U.harap(n >= 1, `ada ${n} temuan untuk diklasifikasi`)
    // Temuan non-pelatihan (SOP/sistem) ke Improvement Needs, sisanya ke Training Needs
    for (let i = 0; i < n; i++) {
      const nama = (await grup.nth(i).getAttribute('aria-label')) || ''
      await U.S.klik(grup.nth(i).getByRole('button', { name: /non-training|SOP/i.test(nama) ? 'Improvement Needs' : 'Training Needs' })); await p.waitForTimeout(500)
    }
    U.harap(n >= 2, `wawancara menghasilkan temuan pelatihan dan non-pelatihan (${n} temuan)`)
    const solusi = p.locator('.el-card').filter({ has: p.getByRole('heading', { name: 'Solusi pelatihan' }) })
    await U.klik(solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' }))
    await U.ada(/Penugasan terkirim ke EliteMentor/, 'Penugasan terkirim ke EliteMentor')
  } }

const UAT_5B = { ...dasar, id: 'UAT-5b', peran: KY, akun: 'uat-k1', modul: 'Rencana belajar', layar: 'karyawan--li',
  judul: 'Fungsi 5 (karyawan): rencana belajar berisi modul EliteMentor',
  prasyarat: 'UAT-5a', langkah: ['Rencana belajar'], harapan: 'Kartu modul berstatus Belum dimulai dengan tombol Belajar dengan EliteMentor (bukan "Tautan belum tersedia").',
  async jalan(U) {
    await U.ke('/li')
    await U.ada(/Belum dimulai/, 'status Belum dimulai')
    await U.ada('Belajar dengan EliteMentor')
    U.harap(!(await U.page.getByText('Tautan belum tersedia').count()), 'tidak ada "Tautan belum tersedia"')
  } }

// PK-U5 (keputusan D3, 11 Des): alur Improvement Needs baru. Tanpa "Beri akses" dan tanpa isi Pemilik manual:
// HR menyetujui saran + tenggat, atasan langsung menindaklanjuti sampai Selesai dengan catatan + tautan bukti.
const UAT_6A = { ...dasar, id: 'UAT-6a', peran: HR, akun: 'uat-hr', modul: 'Improvement Needs', layar: 'hr--ina',
  judul: 'Fungsi 6 (HR): buat tindakan, periksa saran, isi tenggat, setujui dan kirim ke atasan',
  prasyarat: 'UAT-5a dengan temuan Improvement Needs', langkah: ['Tinjauan HR: Buat tindakan di Improvement Needs', 'Improvement Needs: baris Perlu persetujuan dengan Pemilik = atasan karyawan', 'Klik baris: kategori + tindakan terisi saran, isi Tenggat, Setujui dan kirim ke pemilik'],
  harapan: '"1 tindakan perbaikan dibuat"; kategori dan tindakan terisi saran (U-15); Pemilik Atasan UAT otomatis (T7); "Tindakan disetujui dan dikirim ke Atasan UAT".',
  async jalan(U) {
    const p = U.page
    await U.ke('/tna'); await U.tab('Gap kompetensi')
    await U.klik(sel(U, /Root Cause Analysis/))
    await U.klik('Langsung ke tinjauan HR')
    await U.klik('Buat tindakan di Improvement Needs')
    await U.ada(/tindakan perbaikan dibuat dan muncul di Improvement Needs/, 'tindakan perbaikan dibuat')
    await U.ke('/ina')
    const tabel = p.getByRole('table', { name: 'Tindakan perbaikan' })
    const baris = tabel.getByRole('row').filter({ hasText: 'Atasan UAT' }).filter({ hasText: 'Perlu persetujuan' }).first()
    await U.ada(baris, 'baris Perlu persetujuan, Pemilik = Atasan UAT (otomatis, T7)')
    await U.klik(baris.getByRole('link').first())
    const form = p.getByTestId('ina-form')
    await U.ada(form.getByTestId('ina-saran'), 'saran kategori dan tindakan tampil (U-15)')
    U.harap(((await form.getByLabel('Tindakan', { exact: true }).inputValue()) || '').length > 10, 'isian Tindakan terisi saran')
    const besok = new Date(Date.now() + 7 * 3_600_000 + 7 * 86_400_000).toISOString().slice(0, 10)
    await form.getByLabel('Tenggat').fill(besok)
    await U.klik(form.getByRole('button', { name: 'Setujui dan kirim ke pemilik' }))
    await U.ada(/Tindakan disetujui( dan dikirim ke Atasan UAT|\. Email ke Atasan UAT)/, 'tindakan disetujui dan diteruskan ke Atasan UAT')
  } }

const UAT_6B = { ...dasar, id: 'UAT-6b', peran: AT, akun: 'uat-atasan', modul: 'Improvement Needs', layar: 'atasan--ina',
  judul: 'Fungsi 6 (atasan): menerima tindakan, Mulai kerjakan, Tandai selesai dengan catatan + berkas bukti (SOP baru)',
  prasyarat: 'UAT-6a', langkah: ['Pengingat "tindakan perbaikan baru untuk Anda": Buka tindakan', 'Klik tindakan: Mulai kerjakan', 'Klik lagi: Tandai selesai, isi catatan, lampirkan berkas bukti PDF (tautan dikosongkan), Simpan penyelesaian'],
  harapan: 'Tindakan tampil tanpa "Beri akses" (U-14) dan bisa diklik (U-16); isian "Berkas bukti (PDF atau gambar)" tampil (MoM 3.4); status menjadi Berjalan lalu Selesai.',
  async jalan(U) {
    const p = U.page
    await U.ke('/dashboard')
    await U.ada(p.getByTestId('ina-tugas'), 'pengingat tindakan perbaikan baru (in-app)')
    await U.klik(p.getByTestId('ina-tugas').getByRole('link', { name: 'Buka tindakan' }))
    const tabel = p.getByRole('table', { name: 'Tindakan perbaikan' })
    const tautan = () => tabel.getByRole('row').filter({ hasText: 'Atasan UAT' }).first().getByRole('link').first()
    await U.klik(tautan())
    const panel = p.getByTestId('ina-tindak')
    await U.klik(panel.getByRole('button', { name: 'Mulai kerjakan' }))
    await U.ada(/menjadi Berjalan/, 'status Berjalan')
    await U.klik(tautan())
    await U.klik(panel.getByRole('button', { name: 'Tandai selesai' }))
    await panel.getByLabel('Catatan penyelesaian').fill('Sesi kesepakatan tim sudah dilakukan; SOP baru terlampir.')
    const berkas = panel.getByLabel('Berkas bukti (PDF atau gambar)')
    await U.ada(berkas, 'isian berkas bukti (MoM 3.4)')
    await berkas.setInputFiles({ name: 'SOP serah terima shift.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% SOP serah terima shift (UAT)\n%%EOF\n') })
    await U.klik(panel.getByRole('button', { name: 'Simpan penyelesaian' }))
    await U.ada(/menjadi Selesai/, 'status Selesai')
  } }

// MoM UAT final (a): laporan Selesai ke HR. Pengingat "N tindakan perbaikan diselesaikan atasan." lalu ringkasan baca-saja.
const UAT_6C = { ...dasar, id: 'UAT-6c', peran: HR, akun: 'uat-hr', modul: 'Improvement Needs', layar: 'hr--ina--selesai',
  judul: 'Fungsi 6 (HR): menerima laporan penyelesaian dari atasan',
  prasyarat: 'UAT-6b', langkah: ['Pengingat "tindakan perbaikan diselesaikan atasan": Lihat', 'Klik tindakan berchip Baru selesai', 'Ringkasan penyelesaian: catatan, Atasan UAT, Unduh berkas bukti', 'Wawancara ulang untuk ukur dampak; Tutup'],
  harapan: 'Pengingat laporan tampil; ringkasan baca-saja (tanpa formulir Ubah tindakan) berisi catatan, nama Atasan UAT, dan berkas bukti yang bisa diunduh; wawancara ukur dampak dijadwalkan (MoM 3.4); setelah dibuka chip Baru selesai hilang.',
  async jalan(U) {
    const p = U.page
    await U.ke('/dashboard')
    const laporan = p.getByTestId('ina-laporan')
    await U.ada(laporan.getByText(/tindakan perbaikan diselesaikan atasan/), 'pengingat laporan penyelesaian (in-app)')
    await U.klik(laporan.getByRole('link', { name: 'Lihat' }))
    const baris = p.getByRole('table', { name: 'Tindakan perbaikan' }).getByRole('row').filter({ hasText: 'Baru selesai' }).first()
    await U.klik(baris.getByRole('link').first())
    const ringkasan = p.getByTestId('ina-ringkasan')
    await U.ada(ringkasan.getByRole('heading', { name: 'Ringkasan penyelesaian' }), 'ringkasan penyelesaian baca-saja')
    U.harap(!(await p.getByTestId('ina-form').count()), 'formulir Ubah tindakan tidak tampil')
    const blok = p.getByTestId('ina-penyelesaian')
    await U.ada(blok.getByText(/Sesi kesepakatan tim sudah dilakukan/), 'catatan penyelesaian')
    await U.ada(blok.getByText(/Atasan UAT/), 'penyelesai Atasan UAT')
    const unduh = p.waitForEvent('download')
    await U.klik(blok.getByRole('button', { name: 'Unduh berkas bukti (SOP serah terima shift.pdf)' }))
    U.harap((await unduh).suggestedFilename() === 'SOP serah terima shift.pdf', 'berkas bukti terunduh')
    // MoM 3.4: wawancara ulang karyawan untuk mengukur dampak tindakan
    await U.klik(ringkasan.getByRole('button', { name: 'Wawancara ulang untuk ukur dampak' }))
    await U.ada(ringkasan.getByTestId('ina-dampak').getByText('Wawancara ukur dampak: Dijadwalkan'), 'wawancara ukur dampak dijadwalkan')
    await U.klik(ringkasan.getByRole('button', { name: 'Tutup' }))
    await U.ada(p.getByRole('table', { name: 'Tindakan perbaikan' }).getByRole('row').filter({ hasText: 'Selesai' }).first(), 'kembali ke daftar')
    U.harap(!(await p.getByText('Baru selesai').count()), 'chip Baru selesai hilang setelah dilihat')
  } }

const UAT_7 = { ...dasar, id: 'UAT-7', peran: KY, akun: 'uat-k1', modul: 'EliteMentor (LTI)', layar: 'karyawan--em',
  judul: 'Fungsi 7: belajar 1 modul Pareto di EliteMentor (simulasi) sampai lulus',
  prasyarat: 'UAT-5b; em.lti + tool LTI tenant uat (client simulator kedua)', langkah: ['Rencana belajar: Belajar dengan EliteMentor', 'Video, bacaan, tanya jawab, kuis sampai lulus', 'Kembali ke ELGOS'],
  harapan: 'EliteMentor terbuka di tab baru; status kartu menjadi Selesai · skor.',
  async jalan(asal) {
    await asal.ke('/li')
    const U = await asal.klikTabBaru('Belajar dengan EliteMentor'); if (!U) return
    const p = U.page
    await p.waitForTimeout(2500)
    for (const t of ['Putar video interaktif', 'Buka bahan bacaan', 'Lanjut ke tanya jawab', 'Lanjut ke mini quiz']) await U.klik(p.getByRole('button', { name: t }))
    // Jawaban benar diambil dari konten simulator yang sama (modul generik untuk kode katalog SDL1-RCA)
    for (const [, opsi, benar] of moduleFor('SDL1-RCA').quiz) await U.klik(p.getByRole('button', { name: opsi[benar], exact: true }))
    await U.ada(p.getByRole('status').filter({ hasText: 'Lulus.' }), 'EliteMentor: Lulus. Skor 100 dari 100')
    await U.klik(p.getByRole('link', { name: 'Kembali ke Rencana belajar' }))
    await U.ada(p.getByText(/^Selesai/).first(), 'kartu Rencana belajar Selesai · skor')
  } }

const UAT_8A = { ...dasar, id: 'UAT-8a', peran: AT, akun: 'uat-atasan', modul: 'Career & Promotion', layar: 'atasan--cp--dec',
  judul: 'Fungsi 8 (atasan): rekomendasikan promosi (OKR + KPI + SLA dan lulus program)',
  prasyarat: 'UAT-1d (k1 OKR/KPI/SLA ≥ 80%, lulus basic + intermediate)', langkah: ['Career & Promotion, tab Keputusan promosi', 'Karyawan Satu: Rekomendasikan'],
  harapan: 'Karyawan Satu memenuhi syarat hanya karena KPI dan SLA ikut dihitung (OKR sendiri 77,78%, gabungan 92,59%; T6); "Rekomendasikan: Karyawan Satu tercatat."',
  async jalan(U) {
    const p = U.page
    await U.ke('/cp'); await U.tab('Keputusan promosi')
    const baris = p.getByRole('row').filter({ hasText: 'Karyawan Satu' })
    await U.ada(baris, 'Karyawan Satu memenuhi syarat')
    U.harap(!(await p.getByRole('row').filter({ hasText: 'Karyawan Dua' }).getByRole('button', { name: 'Rekomendasikan' }).count()), 'Karyawan Dua (kinerja < 80%) tidak bisa direkomendasikan')
    await U.klik(baris.getByRole('button', { name: 'Rekomendasikan' }))
    const d = p.getByRole('dialog'); if (await d.count()) await U.klik(d.getByRole('button', { name: /Rekomendasikan|Simpan|Ya/ }).last())
    await U.ada(/Rekomendasikan: Karyawan Satu tercatat/, 'Rekomendasikan: Karyawan Satu tercatat')
  } }

const UAT_8B = { ...dasar, id: 'UAT-8b', peran: HR, akun: 'uat-hr', modul: 'Career & Promotion', layar: 'hr--cp--dec',
  judul: 'Fungsi 8 (HR): setujui promosi, status tampil tanpa muat ulang',
  prasyarat: 'UAT-8a', langkah: ['Career & Promotion, tab Keputusan promosi', 'Karyawan Satu: Setujui'],
  harapan: '"Setujui: Karyawan Satu tercatat."; kolom HR berisi Disetujui tanpa memuat ulang halaman (T9).',
  async jalan(U) {
    const p = U.page
    await U.ke('/cp'); await U.tab('Keputusan promosi')
    const baris = p.getByRole('row').filter({ hasText: 'Karyawan Satu' })
    await U.klik(baris.getByRole('button', { name: 'Setujui' }))
    const d = p.getByRole('dialog'); if (await d.count()) await U.klik(d.getByRole('button', { name: /Setujui|Simpan|Ya/ }).last())
    await U.ada(/Setujui: Karyawan Satu tercatat/, 'Setujui: Karyawan Satu tercatat')
    await U.ada(baris.getByText(/Disetujui/), 'kolom HR Disetujui tanpa muat ulang (T9)')
  } }

export const KASUS_UAT = [UAT_1A, UAT_1B, UAT_1C, UAT_1D, UAT_2A, UAT_2B, UAT_3, UAT_4, UAT_5A, UAT_5B, UAT_6A, UAT_6B, UAT_6C, UAT_7, UAT_8A, UAT_8B, UAT_1A_UBAH]
