import { test, expect, type Page } from '@playwright/test'
import { loginSebagai, type Peran } from './support/sesi'
import { mockApi, permintaanBelumDimock, type Terkirim } from './support/api'
import { penanganDashboardHr } from './support/dashboard'
import { papanGapTna, ID_KOMPETENSI } from './support/tna-gap'
import { tinjauanGap, galatApi, RINCIAN_RAHASIA, ID_DIMAS, T_DRAF, T_PERBAIKAN, T_PELATIHAN, TEMUAN_MOCKUP, KATALOG_PARETO, type OpsiTinjauan } from './support/tinjauan'

// Paritas B7 web: tinjauan temuan AI per gap (mockup layar `review`). Spek: docs/designs/paritas-mockup/b7-tinjauan-web.md.
// API di-mock; flag tna.review_workspace dan tna.gap_board bawaan mati di produksi, di sini dinyalakan per test.

const FLAGS = { 'tna.gap_board': true, 'tna.review_workspace': true }
const ALAMAT = `/tna/tinjauan?kind=competency&competencyId=${ID_KOMPETENSI}&tab=kompetensi`

async function setup(page: Page, o: OpsiTinjauan & { peran?: Peran; flags?: Record<string, boolean>; submodules?: string[] } = {}) {
  const { peran = 'hr', flags = FLAGS, submodules = ['cca', 'dna', 'tna', 'ina'], ...opsi } = o
  const papan = papanGapTna({ peran })
  const tinjauan = tinjauanGap(opsi)
  await mockApi(page, papan.penangan)
  await mockApi(page, tinjauan.penangan)
  await loginSebagai(page, peran, { submodules, flags })
  return tinjauan.terkirim
}

const kartu = (page: Page, judul: string) => page.locator('.el-card').filter({ has: page.getByRole('heading', { name: judul }) })
const baris = (page: Page, judul: string) => page.getByRole('listitem').filter({ hasText: judul })

const tunggu = (ms: number) => new Promise((r) => setTimeout(r, ms))
const galatTeks = (page: Page) => page.getByRole('alert')

test.afterEach(({ page }) => { expect(permintaanBelumDimock(page)).toEqual([]) })

test('HR membuka tinjauan dari detail gap; breadcrumb kembali ke asal gap', async ({ page }) => {
  const sent = await setup(page)
  await page.goto(`/tna/gap?kind=competency&competencyId=${ID_KOMPETENSI}&tab=kompetensi`)
  await page.getByRole('link', { name: 'Langsung ke tinjauan HR' }).click()
  await expect(page).toHaveURL(/\/tna\/tinjauan\?/)
  await expect(page.getByRole('heading', { level: 1, name: 'Tinjauan temuan AI' })).toBeVisible()
  await expect(page.getByText('Analisis insiden. HR memastikan klasifikasi sebelum solusi dijalankan; AI tidak memutuskan sendiri.')).toBeVisible()
  await expect(page.getByTestId('judul-layar')).toHaveText('Tinjauan HR')
  const bc = page.getByRole('navigation', { name: 'Lokasi' })
  await expect(bc).toHaveText(/Training Needs\s*›\s*Tinjauan HR/)
  // permintaan memakai filter gap yang sama dengan detail gap
  expect(sent.find((s) => s.path === 'GET /tna/review')?.body).toMatchObject({ kind: 'competency', competencyId: ID_KOMPETENSI })
  expect(sent.find((s) => s.path === 'GET /tna/review/solutions')?.body).toMatchObject({ kind: 'competency', competencyId: ID_KOMPETENSI })
  await bc.getByRole('link', { name: 'Training Needs' }).click()
  await expect(page).toHaveURL(/\/tna\?tab=kompetensi$/)
})

// Keputusan user 24 Nov "Ikuti mockup penuh": saran AI dipilihkan, meta hanya "· AI n%", tanpa tautan antrean lama
test('daftar temuan: saran AI dipilihkan untuk draf, meta hanya keyakinan AI, tanpa rincian (PO-6) dan tanpa tautan antrean', async ({ page }) => {
  const sent = await setup(page)
  await page.goto(ALAMAT)
  const temuan = kartu(page, 'Temuan dan klasifikasi')
  await expect(temuan.getByRole('listitem')).toHaveCount(3)
  const draf = baris(page, 'Kesulitan menentukan akar masalah')
  await expect(draf.locator('.b7-finding__text')).toHaveText('Kesulitan menentukan akar masalah (teknik analisis) · AI 90%')
  // draf belum diputus: saran AI tampil terpilih (mockup `rev`), belum dikirim ke server
  await expect(draf.getByRole('button', { name: 'Training Needs' })).toHaveAttribute('aria-pressed', 'true')
  for (const label of ['Improvement Needs', 'Perlu ditinjau HR']) await expect(draf.getByRole('button', { name: label })).toHaveAttribute('aria-pressed', 'false')
  expect(sent.filter((x) => x.path.startsWith('classify'))).toEqual([])
  const perbaikan = baris(page, 'Tidak ada template baku')
  await expect(perbaikan.locator('.b7-finding__text')).toHaveText('Tidak ada template baku · AI 92%')
  await expect(perbaikan.getByRole('button', { name: 'Improvement Needs' })).toHaveAttribute('aria-pressed', 'true')
  // sudah diputus: tidak bisa kembali ke "Perlu ditinjau HR" (API 409 ALREADY_REVIEWED)
  await expect(perbaikan.getByRole('button', { name: 'Perlu ditinjau HR' })).toBeDisabled()
  await expect(page.getByText(RINCIAN_RAHASIA)).toHaveCount(0)
  await expect(page.getByText('saran AI')).toHaveCount(0)
  await expect(page.getByText('Dimas')).toHaveCount(0)
  await expect(temuan.getByRole('link')).toHaveCount(0)
})

test('saran AI terpilih: klik pilihan yang sama menyimpannya lewat classify', async ({ page }) => {
  const sent = await setup(page)
  await page.goto(ALAMAT)
  const draf = baris(page, 'Kesulitan menentukan akar masalah')
  await draf.getByRole('button', { name: 'Training Needs' }).click()
  await expect.poll(() => sent.filter((x) => x.path === `classify ${T_DRAF}`).map((x) => x.body)).toEqual([{ classification: 'training' }])
  await expect(draf.getByRole('button', { name: 'Training Needs' })).toHaveAttribute('aria-pressed', 'true')
})

// Review egm a0603c8: saran AI yang tampil terpilih dibedakan untuk pembaca layar (tampilan tetap mockup)
test('saran AI terpilih punya teks pembaca layar "saran AI, belum dikonfirmasi"; pilihan tersimpan tidak', async ({ page }) => {
  await setup(page)
  await page.goto(ALAMAT)
  const draf = baris(page, 'Kesulitan menentukan akar masalah')
  await expect(draf.getByRole('button', { name: 'Training Needs' })).toHaveAccessibleName('Training Needs, saran AI, belum dikonfirmasi')
  await expect(draf.getByRole('button', { name: 'Improvement Needs' })).toHaveAccessibleName('Improvement Needs')
  const perbaikan = baris(page, 'Tidak ada template baku')
  await expect(perbaikan.getByRole('button', { name: 'Improvement Needs' })).toHaveAccessibleName('Improvement Needs')
})

// Review egm a0603c8 (P1): pilihan yang gagal disimpan tidak boleh tampil terpilih
test('klasifikasi gagal (500): pilihan kembali ke nilai sebelumnya (saran AI)', async ({ page }) => {
  await setup(page, { galat: (path) => (path === `classify ${T_DRAF}` ? galatApi(500, 'INTERNAL', 'Galat server') : undefined) })
  await page.goto(ALAMAT)
  const draf = baris(page, 'Kesulitan menentukan akar masalah')
  await draf.getByRole('button', { name: 'Improvement Needs' }).click()
  await expect(galatTeks(page)).toContainText('Galat server')
  await expect(draf.getByRole('button', { name: 'Improvement Needs' })).toHaveAttribute('aria-pressed', 'false')
  await expect(draf.getByRole('button', { name: 'Training Needs' })).toHaveAttribute('aria-pressed', 'true')
})

// Review egm a0603c8 (P1): tombol solusi tidak boleh mengonfirmasi saran AI selagi pilihan HR sendiri sedang disimpan
test('tombol solusi nonaktif selama klasifikasi disimpan; pilihan HR tidak ditimpa saran AI', async ({ page }) => {
  const sent = await setup(page, { galat: async (path) => { if (path === `classify ${T_DRAF}`) await tunggu(800); return undefined } })
  await page.goto(ALAMAT)
  await baris(page, 'Kesulitan menentukan akar masalah').getByRole('button', { name: 'Improvement Needs' }).click()
  const tugaskan = kartu(page, 'Solusi pelatihan').getByRole('button', { name: 'Tugaskan di EliteMentor' })
  await expect(tugaskan).toBeDisabled()
  const buat = kartu(page, 'Tindakan perbaikan').getByRole('button', { name: 'Buat tindakan di Improvement Needs' })
  await expect(buat).toBeDisabled()
  await expect(tugaskan).toBeEnabled()
  await tugaskan.click()
  await expect(kartu(page, 'Solusi pelatihan').getByRole('note')).toBeVisible()
  expect(sent.filter((x) => x.path === `classify ${T_DRAF}`).map((x) => x.body)).toEqual([{ classification: 'improvement' }])
})

// Review egm a0603c8 (P2/P3): konfirmasi saran 409 memuat ulang temuan; solusi hanya untuk temuan yang diputus server
test('konfirmasi saran AI 409: data dimuat ulang, tanpa catatan sukses, solusi hanya temuan yang sudah diputus', async ({ page }) => {
  const sent = await setup(page, {
    galat: (path, temuan) => {
      if (path !== `classify ${T_DRAF}`) return undefined
      Object.assign(temuan.find((t) => t.id === T_DRAF)!, { reviewStatus: 'approved', category: 'non_training' })
      return galatApi(409, 'ALREADY_REVIEWED', 'Temuan ini sudah direview')
    },
  })
  await page.goto(ALAMAT)
  const solusi = kartu(page, 'Solusi pelatihan')
  await solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(galatTeks(page)).toContainText('Kesulitan menentukan akar masalah (teknik analisis): Temuan ini sudah direview')
  const draf = baris(page, 'Kesulitan menentukan akar masalah')
  await expect(draf.getByRole('button', { name: 'Improvement Needs' })).toHaveAttribute('aria-pressed', 'true')
  await expect(draf.getByRole('button', { name: 'Training Needs' })).toHaveAttribute('aria-pressed', 'false')
  expect(sent.map((x) => x.path).filter((x) => /^(plan|assign)/.test(x))).toEqual([`plan ${T_PELATIHAN}`, 'assign plan-3'])
  // T_PELATIHAN terkirim: catatan sukses tampil hanya karena tidak ada lagi saran yang tertunda
  await expect(solusi.getByRole('note')).toHaveText('Penugasan terkirim ke EliteMentor. Progres akan tersinkron kembali ke ELGOS.')
})

test('konfirmasi saran AI gagal (500): tanpa catatan sukses, solusi hanya temuan yang sudah diputus', async ({ page }) => {
  const sent = await setup(page, { galat: (path) => (path === `classify ${T_DRAF}` ? galatApi(500, 'INTERNAL', 'Galat server') : undefined) })
  await page.goto(ALAMAT)
  const solusi = kartu(page, 'Solusi pelatihan')
  await solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(galatTeks(page)).toContainText('Kesulitan menentukan akar masalah (teknik analisis): Galat server')
  await expect(solusi.getByRole('note')).toHaveCount(0)
  await expect(solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' })).toBeVisible()
  expect(sent.map((x) => x.path).filter((x) => /^(plan|assign)/.test(x))).toEqual([`plan ${T_PELATIHAN}`, 'assign plan-3'])
})

// Review egm a0603c8 (P2): pesan sama dengan solusi pelatihan bila konfirmasi tersimpan tetapi muat ulang gagal
test('Buat tindakan: konfirmasi tersimpan tetapi muat ulang gagal: pesan "Klasifikasi tersimpan…", tanpa serah', async ({ page }) => {
  let dikonfirmasi = false
  const sent = await setup(page, {
    temuan: [{ ...TEMUAN_MOCKUP[1]!, reviewStatus: 'draft' }],
    galat: (path) => {
      if (path === `classify ${T_PERBAIKAN}`) { dikonfirmasi = true; return undefined }
      return dikonfirmasi && path === 'GET /tna/review/solutions' ? galatApi(500, 'INTERNAL', 'Galat server') : undefined
    },
  })
  await page.goto(ALAMAT)
  await kartu(page, 'Tindakan perbaikan').getByRole('button', { name: 'Buat tindakan di Improvement Needs' }).click()
  await expect(galatTeks(page)).toContainText('Klasifikasi tersimpan, tetapi data tidak bisa dimuat ulang.')
  await expect(galatTeks(page)).not.toContainText('tidak bisa diteruskan')
  expect(sent.filter((x) => x.path === 'handoff')).toEqual([])
})

// Review egm a0603c8 (P2): temuan perbaikan baru setelah serah membuat tombol tampil lagi
test('setelah serah, temuan yang baru diklasifikasi Improvement Needs memunculkan lagi tombol Buat tindakan', async ({ page }) => {
  await setup(page)
  await page.goto(ALAMAT)
  const ina = kartu(page, 'Tindakan perbaikan')
  await ina.getByRole('button', { name: 'Buat tindakan di Improvement Needs' }).click()
  await expect(ina.getByRole('note')).toHaveText('1 tindakan perbaikan dibuat dan muncul di Improvement Needs.')
  await baris(page, 'Praktik dan umpan balik sangat minim').getByRole('button', { name: 'Improvement Needs' }).click()
  await expect(ina.getByRole('button', { name: 'Buat tindakan di Improvement Needs' })).toBeVisible()
  await expect(ina.getByRole('note')).toHaveCount(0)
})

test('hanya temuan dengan saran AI: kartu solusi menghitungnya; tombol menyimpan klasifikasi lalu menjalankan solusi', async ({ page }) => {
  const sent = await setup(page, {
    temuan: [
      { ...TEMUAN_MOCKUP[0]! },
      { ...TEMUAN_MOCKUP[1]!, reviewStatus: 'draft' },
    ],
  })
  await page.goto(ALAMAT)
  const solusi = kartu(page, 'Solusi pelatihan')
  await expect(solusi).not.toContainText('Belum ada temuan yang diklasifikasi sebagai pelatihan.')
  await solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(solusi.getByRole('note')).toHaveText('Penugasan terkirim ke EliteMentor. Progres akan tersinkron kembali ke ELGOS.')
  const ina = kartu(page, 'Tindakan perbaikan')
  await expect(ina).not.toContainText('Belum ada temuan non-pelatihan.')
  await ina.getByRole('button', { name: 'Buat tindakan di Improvement Needs' }).click()
  await expect(ina.getByRole('note')).toHaveText('1 tindakan perbaikan dibuat dan muncul di Improvement Needs.')
  // klik HR = konfirmasi: klasifikasi saran disimpan dulu, baru solusinya
  expect(sent.map((x) => x.path).filter((x) => /^(classify|plan|assign|handoff)/.test(x))).toEqual([
    `classify ${T_DRAF}`, `plan ${T_DRAF}`, 'assign plan-1', `classify ${T_PERBAIKAN}`, 'handoff',
  ])
  expect(sent.find((x) => x.path === `classify ${T_PERBAIKAN}`)?.body).toEqual({ classification: 'improvement', confirmSuggestion: true })
  expect(sent.find((x) => x.path === 'handoff')?.body).toEqual({ findingIds: [T_PERBAIKAN] })
})

test('klasifikasi tersimpan langsung lewat classify', async ({ page }) => {
  const sent = await setup(page)
  await page.goto(ALAMAT)
  const draf = baris(page, 'Kesulitan menentukan akar masalah')
  await draf.getByRole('button', { name: 'Improvement Needs' }).click()
  await expect(draf.getByRole('button', { name: 'Improvement Needs' })).toHaveAttribute('aria-pressed', 'true')
  await expect(draf.getByRole('button', { name: 'Training Needs' })).toHaveAttribute('aria-pressed', 'false')
  expect(sent.find((s) => s.path === `classify ${T_DRAF}`)?.body).toEqual({ classification: 'improvement' })
})


test('alamat gap tidak lengkap atau tidak valid: pesan, tanpa daftar', async ({ page }) => {
  await setup(page, { galat: (path) => (path === 'GET /tna/review' ? galatApi(400, 'BAD_REQUEST', 'Kompetensi tidak valid') : undefined) })
  await page.goto('/tna/tinjauan?tab=kompetensi')
  await expect(galatTeks(page)).toContainText('Alamat gap tidak lengkap. Buka tinjauan dari detail gap Training Needs.')
  await expect(page.getByRole('heading', { name: 'Temuan dan klasifikasi' })).toHaveCount(0)
  await page.goto('/tna/tinjauan?kind=competency&competencyId=bukan-uuid')
  await expect(galatTeks(page)).toContainText('Kompetensi tidak valid')
  await expect(page.getByRole('heading', { name: 'Temuan dan klasifikasi' })).toHaveCount(0)
})

test('memuat: teks "Memuat…" dan aria-busy selama solusi belum datang', async ({ page }) => {
  await setup(page, { tundaSolusiMs: 1500 })
  await page.goto(ALAMAT)
  const memuat = page.getByText('Memuat…')
  await expect(memuat).toBeVisible()
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(1)
  await expect(kartu(page, 'Temuan dan klasifikasi').getByRole('listitem')).toHaveCount(3)
  await expect(memuat).toHaveCount(0)
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0)
})

test('klasifikasi sedang disimpan: fokus tetap di tombol, klik ulang diabaikan, temuan lain tetap bisa diklasifikasi', async ({ page }) => {
  const sent = await setup(page, { galat: async (path) => { if (path === `classify ${T_DRAF}`) await tunggu(1000); return undefined } })
  await page.goto(ALAMAT)
  const draf = baris(page, 'Kesulitan menentukan akar masalah')
  const pilih = draf.getByRole('button', { name: 'Improvement Needs' })
  await pilih.click()
  await expect(pilih).toHaveAttribute('aria-disabled', 'true')
  await expect(pilih).toBeFocused()
  // bukan atribut disabled bawaan (yang membuang fokus); force: Playwright menganggap aria-disabled tidak bisa diklik
  await expect(pilih).not.toHaveAttribute('disabled')
  await draf.getByRole('button', { name: 'Training Needs' }).click({ force: true })
  // temuan lain tidak ikut terkunci
  const lain = baris(page, 'Praktik dan umpan balik sangat minim')
  await lain.getByRole('button', { name: 'Improvement Needs' }).click()
  await expect(lain.getByRole('button', { name: 'Improvement Needs' })).toHaveAttribute('aria-pressed', 'true')
  await expect(pilih).toHaveAttribute('aria-pressed', 'true')
  await expect(pilih).not.toHaveAttribute('aria-disabled', 'true')
  expect(sent.filter((s) => s.path === `classify ${T_DRAF}`)).toHaveLength(1)
  expect(sent.filter((s) => s.path === `classify ${T_PELATIHAN}`)).toHaveLength(1)
})

test('klasifikasi terkunci selama solusi dijalankan', async ({ page }) => {
  const sent = await setup(page, { galat: async (path) => { if (path.startsWith('assign')) await tunggu(1000); return undefined } })
  await page.goto(ALAMAT)
  await kartu(page, 'Solusi pelatihan').getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  const pilih = baris(page, 'Kesulitan menentukan akar masalah').getByRole('button', { name: 'Training Needs' })
  await expect(pilih).toHaveAttribute('aria-disabled', 'true')
  await pilih.click({ force: true })
  await expect(kartu(page, 'Solusi pelatihan').getByRole('note')).toBeVisible()
  // hanya konfirmasi saran AI dari tombol solusi; klik selama solusi berjalan diabaikan
  expect(sent.filter((s) => s.path.startsWith('classify'))).toEqual([{ path: `classify ${T_DRAF}`, body: { classification: 'training', confirmSuggestion: true } }])
})

test('klasifikasi 409: pesan API dan nilai dari server tampil setelah dimuat ulang', async ({ page }) => {
  await setup(page, {
    galat: (path, temuan) => {
      if (path !== `classify ${T_DRAF}`) return undefined
      // HR lain sudah memutusnya sebagai Improvement Needs
      Object.assign(temuan.find((t) => t.id === T_DRAF)!, { reviewStatus: 'approved', category: 'non_training' })
      return galatApi(409, 'ALREADY_REVIEWED', 'Temuan ini sudah direview')
    },
  })
  await page.goto(ALAMAT)
  const draf = baris(page, 'Kesulitan menentukan akar masalah')
  await draf.getByRole('button', { name: 'Training Needs' }).click()
  await expect(galatTeks(page)).toContainText('Temuan ini sudah direview')
  await expect(draf.getByRole('button', { name: 'Improvement Needs' })).toHaveAttribute('aria-pressed', 'true')
  await expect(draf.getByRole('button', { name: 'Training Needs' })).toHaveAttribute('aria-pressed', 'false')
})

test('klasifikasi tersimpan tetapi muat ulang gagal: pesan tersimpan, bukan gagal', async ({ page }) => {
  let tersimpan = false
  await setup(page, {
    galat: (path) => {
      if (path === `classify ${T_DRAF}`) { tersimpan = true; return undefined }
      return tersimpan && path === 'GET /tna/review/solutions' ? galatApi(500, 'INTERNAL', 'Galat server') : undefined
    },
  })
  await page.goto(ALAMAT)
  const draf = baris(page, 'Kesulitan menentukan akar masalah')
  await draf.getByRole('button', { name: 'Improvement Needs' }).click()
  await expect(galatTeks(page)).toContainText('Klasifikasi tersimpan, tetapi data tidak bisa dimuat ulang.')
  await expect(galatTeks(page)).not.toContainText('gagal disimpan')
  await expect(draf.getByRole('button', { name: 'Improvement Needs' })).toHaveAttribute('aria-pressed', 'true')
})

test('serah ke Improvement Needs tersimpan tetapi muat ulang gagal: pesan tersimpan', async ({ page }) => {
  let diserahkan = false
  await setup(page, {
    galat: (path) => {
      if (path === 'handoff') { diserahkan = true; return undefined }
      return diserahkan && path === 'GET /tna/review' ? galatApi(500, 'INTERNAL', 'Galat server') : undefined
    },
  })
  await page.goto(ALAMAT)
  await kartu(page, 'Tindakan perbaikan').getByRole('button', { name: 'Buat tindakan di Improvement Needs' }).click()
  await expect(galatTeks(page)).toContainText('Temuan diteruskan ke Improvement Needs dan tersimpan, tetapi data tidak bisa dimuat ulang.')
  await expect(galatTeks(page)).not.toContainText('tidak bisa diteruskan')
})

test('penugasan 409 untuk satu temuan: pesan "{judul}: …", temuan lain tetap tersimpan', async ({ page }) => {
  const T_KEDUA = 'f0000000-0000-4000-8000-000000000004'
  const sent = await setup(page, {
    temuan: [...TEMUAN_MOCKUP, { id: T_KEDUA, userId: TEMUAN_MOCKUP[0]!.userId, userName: 'Dimas', title: 'Belum terbiasa menulis laporan insiden', category: 'training', confidence: 0.8, reviewStatus: 'approved', held: false, handedOffAt: null }],
    galat: (path) => (path === 'assign plan-3' ? galatApi(409, 'ASSIGN_IN_PROGRESS', 'Penugasan rencana ini sedang dikirim. Coba lagi sebentar.') : undefined),
  })
  await page.goto(ALAMAT)
  await kartu(page, 'Solusi pelatihan').getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(galatTeks(page)).toContainText('Praktik dan umpan balik sangat minim: Penugasan rencana ini sedang dikirim. Coba lagi sebentar.')
  await expect(galatTeks(page)).not.toContainText('Belum terbiasa menulis laporan insiden')
  expect(sent.map((s) => s.path).filter((p) => /^(plan|assign)/.test(p))).toEqual([`plan ${T_DRAF}`, 'assign plan-1', `plan ${T_PELATIHAN}`, 'assign plan-3', `plan ${T_KEDUA}`, 'assign plan-4'])
  // yang gagal masih bisa dicoba lagi
  await expect(kartu(page, 'Solusi pelatihan').getByRole('button', { name: 'Tugaskan di EliteMentor' })).toBeVisible()
})

test('solusi pelatihan: modul rekomendasi, tugaskan di EliteMentor (rencana lalu penugasan), catatan terkirim', async ({ page }) => {
  const sent = await setup(page)
  await page.goto(ALAMAT)
  const solusi = kartu(page, 'Solusi pelatihan')
  await expect(solusi.locator('.el-chip')).toHaveText('Training Needs')
  await expect(solusi).toContainText('ST-A2')
  await expect(solusi).toContainText('RCA & Post-Incident Report')
  await expect(solusi).toContainText('Level Intermediate · Analisis insiden')
  await expect(solusi).toContainText('Bila klien tidak memakai EliteMentor, gap diekspor ke LMS klien.')
  await solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(solusi.getByRole('note')).toHaveText('Penugasan terkirim ke EliteMentor. Progres akan tersinkron kembali ke ELGOS.')
  await expect(solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' })).toHaveCount(0)
  // saran AI temuan draf ikut dikonfirmasi lebih dulu (keputusan user 24 Nov)
  expect(sent.map((s) => s.path).filter((p) => /^(classify|plan|assign)/.test(p))).toEqual([`classify ${T_DRAF}`, `plan ${T_DRAF}`, 'assign plan-1', `plan ${T_PELATIHAN}`, 'assign plan-3'])
})

test('tenant belajar di LMS sendiri: buat rencana saja, lalu unduh daftar gap', async ({ page }) => {
  const sent = await setup(page, { delivery: { target: 'lms', label: 'Moodle Elitery', assignAvailable: false } })
  await page.goto(ALAMAT)
  const solusi = kartu(page, 'Solusi pelatihan')
  await expect(solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' })).toHaveCount(0)
  await expect(solusi).toContainText('Perusahaan Anda belajar di Moodle Elitery.')
  await solusi.getByRole('button', { name: 'Buat rencana' }).click()
  await expect(solusi.getByRole('note')).toHaveText('Rencana dibuat. Unduh daftar gap untuk Moodle Elitery.')
  const unduh = page.waitForEvent('download')
  await solusi.getByRole('button', { name: 'Unduh daftar gap (CSV)' }).click()
  await unduh
  expect(sent.map((s) => s.path).filter((p) => /^(plan|assign|export)/.test(p))).toEqual([`plan ${T_DRAF}`, `plan ${T_PELATIHAN}`, 'export.csv'])
  // P9 IR-5: CSV di layar per gap hanya gap ini (rujukan gap ikut, tanpa tab asal)
  expect(sent.find((s) => s.path === 'export.csv')?.body).toEqual({ kind: 'competency', competencyId: ID_KOMPETENSI })
})

test('tindakan perbaikan: teruskan ke Improvement Needs', async ({ page }) => {
  const sent = await setup(page)
  await page.goto(ALAMAT)
  const ina = kartu(page, 'Tindakan perbaikan')
  await expect(ina.locator('.el-chip')).toHaveText('Improvement Needs')
  await expect(ina).toContainText('Temuan non-pelatihan menjadi tindakan perbaikan (SOP, alat, sistem, atau budaya) dengan pemilik dan tenggat.')
  await ina.getByRole('button', { name: 'Buat tindakan di Improvement Needs' }).click()
  // review 24 Nov: teks sukses persis mockup (`makeIna`)
  await expect(ina.getByRole('note')).toHaveText('1 tindakan perbaikan dibuat dan muncul di Improvement Needs.')
  expect(sent.find((s) => s.path === 'handoff')?.body).toEqual({ findingIds: [T_PERBAIKAN] })
  // sudah diteruskan: klasifikasinya terkunci (API 409 ALREADY_ACTIONED)
  await expect(baris(page, 'Tidak ada template baku').getByRole('button', { name: 'Training Needs' })).toBeDisabled()
})

test('modul Improvement Needs mati: tombol serah tidak tampil', async ({ page }) => {
  await setup(page, { inaEnabled: false })
  await page.goto(ALAMAT)
  const ina = kartu(page, 'Tindakan perbaikan')
  await expect(ina.getByRole('button', { name: 'Buat tindakan di Improvement Needs' })).toHaveCount(0)
  await expect(ina).toContainText('Modul Improvement Needs belum aktif untuk perusahaan Anda.')
})

test('tanpa temuan pelatihan dan non-pelatihan: teks kosong mockup', async ({ page }) => {
  // saran AI "Perlu ditinjau HR" (keyakinan rendah) tidak dihitung kartu solusi mana pun (mockup)
  await setup(page, { temuan: [{ ...TEMUAN_MOCKUP[0]!, confidence: 0.4 }] })
  await page.goto(ALAMAT)
  await expect(kartu(page, 'Solusi pelatihan')).toContainText('Belum ada temuan yang diklasifikasi sebagai pelatihan.')
  await expect(kartu(page, 'Tindakan perbaikan')).toContainText('Belum ada temuan non-pelatihan.')
})

test('flag tinjauan mati: tombol detail gap ke antrean lama, rute baru memantul', async ({ page }) => {
  await setup(page, { flags: { 'tna.gap_board': true } })
  await page.goto(`/tna/gap?kind=competency&competencyId=${ID_KOMPETENSI}&tab=kompetensi`)
  await expect(page.getByRole('link', { name: 'Langsung ke tinjauan HR' })).toHaveAttribute('href', '/m/tna/review')
  await page.goto(ALAMAT)
  await expect(page).not.toHaveURL(/\/tna\/tinjauan/)
})

test('atasan tidak bisa membuka tinjauan HR (spek B7: hanya HR; RV-3 perlu keputusan)', async ({ page }) => {
  await setup(page, { peran: 'atasan' })
  await page.goto(ALAMAT)
  await expect(page).not.toHaveURL(/\/tna\/tinjauan/)
})

// R39-2 (aturan 24 Nov, core/rbac denyEmployeeContent): Super Admin diblokir dari isi karyawan, jadi rute tinjauan memantul
test('R39-2: Super Admin membuka rute tinjauan HR dan antrean: dialihkan, tanpa permintaan /tna/review', async ({ page }) => {
  const sent = await setup(page, { peran: 'super' })
  for (const alamat of [ALAMAT, '/m/tna/review']) {
    await page.goto(alamat)
    await expect(page.getByRole('button', { name: 'Keluar' })).toBeVisible()
    await expect(page).not.toHaveURL(/\/tna\/tinjauan|\/m\/tna\/review/)
  }
  expect(sent.filter((s) => s.path.startsWith('GET /tna/review'))).toEqual([])
})

// P9 S-1/CD-5 (B0 5.3 aturan 2): rute antrean punya meta.views; tautan langsung dari tampilan Atasan pindah ke HR
test('P9 S-1: akun HR yang juga atasan membuka antrean dari tampilan Atasan: tampilan pindah ke HR', async ({ page }) => {
  await mockApi(page, papanGapTna({ peran: 'hr' }).penangan)
  await mockApi(page, tinjauanGap().penangan)
  await mockApi(page, penanganDashboardHr)
  await loginSebagai(page, 'hr', { submodules: ['cca', 'dna', 'tna', 'ina'], flags: { ...FLAGS, 'dashboard.main': true }, peranLain: ['atasan'] })
  const tampilan = page.getByRole('group', { name: 'Tampilan' })
  await tampilan.getByRole('button', { name: 'Atasan' }).click()
  await expect(tampilan.getByRole('button', { name: 'Atasan' })).toHaveAttribute('aria-pressed', 'true')
  await page.goto('/m/tna/review')
  await expect(page.getByRole('heading', { level: 1, name: 'Review hasil AI' })).toBeVisible()
  await expect(tampilan.getByRole('button', { name: 'HR / L&D' })).toHaveAttribute('aria-pressed', 'true')
})

// P9 CD-12: pindah gap saat respons gap sebelumnya belum tiba; respons lama tidak menimpa gap terbaru
test('P9 CD-12: respons gap lama yang tiba belakangan tidak menimpa gap yang sedang dibuka', async ({ page }) => {
  const GAP_B = '9b9b9b9b-9b9b-49b9-89b9-9b9b9b9b9b9b'
  let sent: { path: string; body: unknown }[] = []
  const t = tinjauanGap({
    galat: async (path) => {
      if (path !== 'GET /tna/review') return undefined
      const q = sent.filter((x) => x.path === path).at(-1)?.body as Record<string, string>
      if (q.competencyId === GAP_B) {
        return { json: { data: [], counts: { draft: 0, approved: 0, edited: 0, rejected: 0, held: 0, overdue: 0 }, targetDays: 2, gap: { key: `c:${GAP_B}`, label: 'Gap kedua' } } }
      }
      await new Promise((ok) => setTimeout(ok, 800))
      return undefined
    },
  })
  sent = t.terkirim
  await mockApi(page, papanGapTna({ peran: 'hr' }).penangan)
  await mockApi(page, t.penangan)
  await loginSebagai(page, 'hr', { submodules: ['cca', 'dna', 'tna', 'ina'], flags: FLAGS })
  // R39-4: tunggu respons gap pertama (yang lambat) benar-benar tiba, bukan jeda tetap
  const responsLama = page.waitForResponse((r) => {
    const u = new URL(r.url())
    return u.pathname === '/api/tna/review' && u.searchParams.get('competencyId') === ID_KOMPETENSI
  })
  await page.goto(ALAMAT)
  await expect.poll(() => sent.filter((x) => x.path === 'GET /tna/review').length).toBe(1)
  // navigasi di dalam aplikasi (tanpa memuat ulang) supaya permintaan gap pertama tetap berjalan
  const alamatB = `/tna/tinjauan?kind=competency&competencyId=${GAP_B}&tab=kompetensi`
  await page.evaluate(`history.pushState({}, '', ${JSON.stringify(alamatB)}); dispatchEvent(new PopStateEvent('popstate'))`)
  await expect(page.getByText('Gap kedua. HR memastikan klasifikasi')).toBeVisible()
  await (await responsLama).finished()
  // beri aplikasi satu putaran render setelah respons lama diproses (dua frame animasi)
  await page.evaluate('new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))')
  await expect(page.getByText('Gap kedua. HR memastikan klasifikasi')).toBeVisible()
  await expect(page.getByText('Analisis insiden. HR memastikan')).toHaveCount(0)
  await expect(page.getByText('Belum ada temuan AI untuk gap ini.')).toBeVisible()
})

test('antrean lama memakai komponen ELGOS', async ({ page }) => {
  await setup(page)
  await page.goto('/m/tna/review')
  await expect(page.getByRole('heading', { level: 1, name: 'Review hasil AI' })).toBeVisible()
  await expect(page.getByTestId(`review-item-${T_DRAF}`)).toHaveClass(/el-card/)
  await expect(page.locator('[class*="text-slate"], [class*="bg-slate"], [class*="rounded-lg"]')).toHaveCount(0)
})

test('snapshot visual: tinjauan HR 1440', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await setup(page)
  await page.goto(ALAMAT)
  await expect(kartu(page, 'Temuan dan klasifikasi').getByRole('listitem')).toHaveCount(3)
  await page.evaluate('document.fonts.ready.then(() => true)')
  // TL-1: CI berbeda anti-alias ~3% dari baseline lokal; ambang dikembalikan ke 0,02 saat baseline dibuat dari CI
  await expect(page).toHaveScreenshot('tinjauan-hr-terang.png', { fullPage: true, maxDiffPixelRatio: 0.04 })
})

// UAT 25 Nov E-02: temuan dari Claude asli tanpa kompetensi katalog membuat rencana tanpa course, lalu
// "Tugaskan di EliteMentor" kena 409 NEEDS_MODULE padahal kartu menampilkan modul. Modul yang tampil di kartu
// dipasang ke rencana tanpa course sebelum ditugaskan.
test('Tugaskan: rencana tanpa course memakai modul yang tampil di kartu, lalu ditugaskan tanpa 409', async ({ page }) => {
  const sent = await setup(page, {
    temuan: [{ ...TEMUAN_MOCKUP[0]!, reviewStatus: 'approved' }, { ...TEMUAN_MOCKUP[2]! }],
    tanpaKatalog: [T_PELATIHAN],
  })
  await page.goto(ALAMAT)
  const solusi = kartu(page, 'Solusi pelatihan')
  await expect(solusi).toContainText('RCA & Post-Incident Report')
  await solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(solusi.getByRole('note')).toHaveText('Penugasan terkirim ke EliteMentor. Progres akan tersinkron kembali ke ELGOS.')
  await expect(galatTeks(page)).toHaveCount(0)
  expect(sent.map((x) => x.path).filter((x) => /^(plan|course|assign)/.test(x))).toEqual([
    `plan ${T_DRAF}`, 'assign plan-1', `plan ${T_PELATIHAN}`, 'course plan-3', 'assign plan-3',
  ])
  expect(sent.find((x) => x.path === 'course plan-3')?.body).toEqual({ catalogSource: 'elitementor', catalogItemRef: 'ST-A2', catalogItemTitle: 'RCA & Post-Incident Report' })
})

// --- PK-U1 (flag tna.catalog_fallback): pilihan saat tidak ada modul yang cocok. Spek: docs/designs/pk-u1-katalog-rencana-belajar.md ---
const DUA_PELATIHAN = [{ ...TEMUAN_MOCKUP[0]!, reviewStatus: 'approved' as const }, { ...TEMUAN_MOCKUP[2]! }]
const MODUL_ID = 'a0000000-0000-4000-8000-000000000001'
const FALLBACK = { catalogCount: 3, vendor: { enabled: true, modules: [{ id: MODUL_ID, code: 'SD-B1-01', name: 'Fondasi layanan' }] } }
const tanpaModul = (o: OpsiTinjauan = {}) => ({ temuan: DUA_PELATIHAN, rekomendasi: null, fallback: FALLBACK, ...o })
const pilihan = (page: Page) => page.getByRole('group', { name: 'Cara melengkapi modul' })

// --- RV-1.20 (spek: docs/designs/rv-1-20-kode-course.md, butir 7): course di kartu dipasang ke rencana yang belum punya
// course, jadi kode salah yang terlanjur terkirim untuk satu karyawan tidak boleh menular ke karyawan lain. ---
const KODE_SALAH = { source: 'elitementor', ref: 'SD-BASlC', title: 'Course dengan kode salah' }
const dimasTerkirimSalah = { [T_DRAF]: { course: KODE_SALAH, assignmentStatus: 'sent' as const, dikenal: false } }

const pengiriman = (sent: Terkirim[]) => sent.map((x) => x.path).filter((x) => /^(plan|course|assign)/.test(x))

test('RV-1.20 kode salah yang sudah terkirim: temuan lain yang belum punya course dipasangi rekomendasi, bukan kode itu', async ({ page }) => {
  // temuan tanpa kompetensi milik orang yang sama, jadi tanpa rekomendasi sendiri dan paling dekat dengan kode salah itu
  const tanpaCourse = { ...TEMUAN_MOCKUP[1]!, userId: ID_DIMAS, userName: 'Dimas', category: 'training' as const }
  const sent = await setup(page, { temuan: [DUA_PELATIHAN[0]!, tanpaCourse, DUA_PELATIHAN[1]!], tanpaKatalog: [tanpaCourse.id], rencanaAwal: dimasTerkirimSalah })
  await page.goto(ALAMAT)
  const solusi = kartu(page, 'Solusi pelatihan')
  await expect(solusi).toContainText('RCA & Post-Incident Report')
  await solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect.poll(() => pengiriman(sent)).toEqual([`plan ${tanpaCourse.id}`, 'course plan-2', 'assign plan-2', `plan ${T_PELATIHAN}`, 'assign plan-3'])
  expect(sent.find((x) => x.path === 'course plan-2')?.body).toEqual({ catalogSource: 'elitementor', catalogItemRef: 'ST-A2', catalogItemTitle: 'RCA & Post-Incident Report' })
})

test('RV-1.20 kode salah yang sudah terkirim: tanpa rekomendasi, temuan karyawan lain dengan kompetensi yang sama tidak dipasangi kode itu', async ({ page }) => {
  const sent = await setup(page, { temuan: DUA_PELATIHAN, rekomendasi: null, rencanaAwal: dimasTerkirimSalah })
  await page.goto(ALAMAT)
  const solusi = kartu(page, 'Solusi pelatihan')
  await expect(solusi).toContainText('Belum ada modul yang cocok di katalog')
  await solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(galatTeks(page)).toContainText('Rencana ini belum punya course')
  expect(pengiriman(sent)).toEqual([`plan ${T_PELATIHAN}`, 'assign plan-3'])
})

test('RV-1.20 kode salah yang sudah terkirim tidak dipakai untuk saran AI yang belum dikonfirmasi', async ({ page }) => {
  const sent = await setup(page, { temuan: [DUA_PELATIHAN[0]!, { ...DUA_PELATIHAN[1]!, reviewStatus: 'draft' }], rencanaAwal: dimasTerkirimSalah })
  await page.goto(ALAMAT)
  const solusi = kartu(page, 'Solusi pelatihan')
  // klik pertama hanya menyimpan saran: course-nya belum pernah tampil di kartu
  await solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(galatTeks(page)).toContainText('course "RCA & Post-Incident Report" belum Anda lihat')
  await expect(solusi).toContainText('RCA & Post-Incident Report')
  expect(pengiriman(sent)).toEqual([])
  await solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect.poll(() => pengiriman(sent)).toEqual([`plan ${T_PELATIHAN}`, 'assign plan-3'])
})

test('RV-1.20 kode salah yang sudah terkirim: saran AI yang belum dikonfirmasi dan tanpa rekomendasi tidak dipasangi kode itu', async ({ page }) => {
  const sent = await setup(page, { temuan: [DUA_PELATIHAN[0]!, { ...DUA_PELATIHAN[1]!, reviewStatus: 'draft' }], rekomendasi: null, rencanaAwal: dimasTerkirimSalah })
  await page.goto(ALAMAT)
  await kartu(page, 'Solusi pelatihan').getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(galatTeks(page)).toContainText('Rencana ini belum punya course')
  expect(pengiriman(sent)).toEqual([`plan ${T_PELATIHAN}`, 'assign plan-3'])
})

test('RV-1.20 kode salah yang sudah terkirim: tanpa rekomendasi, rencana karyawan lain memakai course pilihan HR', async ({ page }) => {
  const sent = await setup(page, tanpaModul({ rencanaAwal: dimasTerkirimSalah }))
  await page.goto(ALAMAT)
  await pilihan(page).getByRole('button', { name: 'Ambil dari modul Pareto' }).click()
  const dialog = page.getByRole('dialog', { name: 'Ambil dari modul Pareto' })
  await dialog.getByRole('radio', { name: /Service Delivery - Basic/ }).check()
  await dialog.getByRole('button', { name: 'Pakai course ini' }).click()
  await kartu(page, 'Solusi pelatihan').getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect.poll(() => sent.map((x) => x.path).filter((x) => /^(plan|course|assign)/.test(x))).toEqual([`plan ${T_PELATIHAN}`, 'course plan-3', 'assign plan-3'])
  expect(sent.find((x) => x.path === 'course plan-3')?.body).toEqual({ catalogItemId: KATALOG_PARETO[0]!.id })
})

test('RV-1.20 semua rencana sudah punya course: kartu tetap menampilkan course yang terkirim', async ({ page }) => {
  await setup(page, { temuan: [DUA_PELATIHAN[0]!], rencanaAwal: dimasTerkirimSalah })
  await page.goto(ALAMAT)
  const solusi = kartu(page, 'Solusi pelatihan')
  await expect(solusi).toContainText(KODE_SALAH.title)
  await expect(solusi.getByRole('note')).toHaveText('Penugasan terkirim ke EliteMentor. Progres akan tersinkron kembali ke ELGOS.')
})

test('PK-U1 flag mati: tanpa modul tetap tampilan lama', async ({ page }) => {
  await setup(page, { temuan: DUA_PELATIHAN, rekomendasi: null })
  await page.goto(ALAMAT)
  const solusi = kartu(page, 'Solusi pelatihan')
  await expect(solusi).toContainText('Belum ada modul yang cocok di katalog. Rencana dibuat sebagai kebutuhan modul baru.')
  await expect(solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' })).toBeVisible()
  await expect(pilihan(page)).toHaveCount(0)
})

test('PK-U1 tanpa modul: tiga pilihan, tombol yang pasti gagal disembunyikan, Pesan ke vendor ke modul Library', async ({ page }) => {
  await setup(page, tanpaModul())
  await page.goto(ALAMAT)
  const solusi = kartu(page, 'Solusi pelatihan')
  await expect(solusi).toContainText('Belum ada modul yang cocok di katalog. Pilih cara melengkapinya:')
  await expect(solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' })).toHaveCount(0)
  const grup = pilihan(page)
  await expect(grup.getByRole('button', { name: 'Ambil dari modul Pareto' })).toBeVisible()
  await expect(grup.getByRole('link', { name: 'Pesan ke vendor: SD-B1-01' })).toHaveAttribute('href', `/lib?modul=${MODUL_ID}`)
  await expect(grup.getByRole('button', { name: 'Unduh daftar gap' })).toBeVisible()
})

test('MoM 3.4 Buat modul dengan ELGOS: tombol per modul membuat rancangan lalu membukanya; galat tampil; tanpa modul ke Permintaan', async ({ page }) => {
  // vendor.enabled berarti pilihan modul baru dan Learning Intervention menyala: sesi juga punya submodul li supaya rancangan bisa dibuka
  await setup(page, { ...tanpaModul(), submodules: ['cca', 'dna', 'tna', 'ina', 'li'] })
  const drafts: string[] = []
  let gagal = true
  await page.route('**/api/li/modules/*/draft', async (r) => {
    drafts.push(r.request().url())
    if (gagal) { gagal = false; return r.fulfill({ status: 409, json: { error: { code: 'PATH_ACTIVE', message: 'Modul ini sudah punya permintaan ke vendor yang masih berjalan' } } }) }
    return r.fulfill({ status: 201, json: { data: { id: 'd-9' } } })
  })
  await page.route('**/api/li/drafts/d-9', (r) => r.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: 'mock' } } }))
  await page.goto(ALAMAT)
  const tombol = pilihan(page).getByRole('button', { name: 'Buat modul dengan ELGOS: SD-B1-01' })
  await tombol.click()
  await expect(page.getByRole('alert')).toContainText('Modul ini sudah punya permintaan ke vendor yang masih berjalan')
  await tombol.click()
  await expect(page).toHaveURL(/\/req\/draf\/d-9$/)
  expect(drafts.every((u) => u.endsWith(`/api/li/modules/${MODUL_ID}/draft`))).toBe(true)
})

test('MoM 3.4 Buat modul dengan ELGOS tanpa modul terkait: tautan ke Permintaan & pengembangan', async ({ page }) => {
  await setup(page, tanpaModul({ fallback: { catalogCount: 3, vendor: { enabled: true, modules: [] } } }))
  await page.goto(ALAMAT)
  await expect(pilihan(page).getByRole('link', { name: 'Buat modul dengan ELGOS' })).toHaveAttribute('href', '/req')
})

test('PK-U1 vendor: tanpa modul terkait ke Library; Learning Intervention mati tidak tampil; katalog kosong diberi arahan impor', async ({ page }) => {
  await setup(page, tanpaModul({ fallback: { catalogCount: 0, vendor: { enabled: true, modules: [] } } }))
  await page.goto(ALAMAT)
  await expect(pilihan(page).getByRole('link', { name: 'Pesan ke vendor' })).toHaveAttribute('href', '/lib')
  await expect(pilihan(page).getByRole('button', { name: 'Ambil dari modul Pareto' })).toHaveCount(0)
  await expect(kartu(page, 'Solusi pelatihan')).toContainText('Katalog belum berisi course. Impor katalog di Admin › Impor data & integrasi.')
})

// RV-1.19 E4: sejak flag tna.new_module_options, ini keadaan bawaan (docs/designs/rv-1-19-butir-kecil-impor-admin.md butir 4)
test('PK-U1 vendor mati: hanya modul Pareto dan unduh daftar gap yang ditawarkan', async ({ page }) => {
  await setup(page, tanpaModul({ fallback: { catalogCount: 3, vendor: { enabled: false, modules: [] } } }))
  await page.goto(ALAMAT)
  await expect(pilihan(page).getByRole('button')).toHaveText(['Ambil dari modul Pareto', 'Unduh daftar gap'])
  await expect(pilihan(page).getByRole('link')).toHaveCount(0)
})

test('PK-U1 Ambil dari modul Pareto: cari, pilih, pakai, lalu Tugaskan memasang course lewat catalogItemId', async ({ page }) => {
  const sent = await setup(page, tanpaModul())
  await page.goto(ALAMAT)
  const buka = pilihan(page).getByRole('button', { name: 'Ambil dari modul Pareto' })
  await buka.click()
  const dialog = page.getByRole('dialog', { name: 'Ambil dari modul Pareto' })
  await expect(dialog).toBeVisible()
  expect(sent.find((s) => s.path === 'GET /tna/review/catalog')?.body).toEqual({ kind: 'competency', competencyId: ID_KOMPETENSI })
  const cari = dialog.getByRole('searchbox', { name: 'Cari course' })
  await expect(cari).toBeFocused()
  await expect(dialog.getByRole('radio')).toHaveCount(3)
  const pakai = dialog.getByRole('button', { name: 'Pakai course ini' })
  await expect(pakai).toBeDisabled()
  await cari.fill('tiket')
  await expect(dialog.getByRole('radio')).toHaveCount(0)
  await cari.fill('ticket')
  await expect(dialog.getByRole('radio')).toHaveCount(1)
  await cari.fill('')
  await dialog.getByRole('radio', { name: /Service Delivery - Basic/ }).check()
  await expect(dialog).toBeVisible() // memilih radio tidak langsung menyimpan
  await pakai.click()
  await expect(dialog).toBeHidden()
  const solusi = kartu(page, 'Solusi pelatihan')
  await expect(solusi).toContainText('Service Delivery - Basic')
  await expect(solusi).toContainText('Dipilih HR')
  expect(sent.filter((s) => s.path.startsWith('course'))).toEqual([])
  await solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(solusi.getByRole('note')).toHaveText('Penugasan terkirim ke EliteMentor. Progres akan tersinkron kembali ke ELGOS.')
  await expect(galatTeks(page)).toHaveCount(0)
  expect(sent.map((x) => x.path).filter((x) => /^(plan|course|assign)/.test(x))).toEqual([
    `plan ${T_DRAF}`, 'course plan-1', 'assign plan-1', `plan ${T_PELATIHAN}`, 'course plan-3', 'assign plan-3',
  ])
  expect(sent.find((x) => x.path === 'course plan-1')?.body).toEqual({ catalogItemId: KATALOG_PARETO[0]!.id })
})

test('PK-U1 dialog: Esc menutup dan fokus kembali; Ganti course membuka lagi', async ({ page }) => {
  await setup(page, tanpaModul())
  await page.goto(ALAMAT)
  const buka = pilihan(page).getByRole('button', { name: 'Ambil dari modul Pareto' })
  await buka.click()
  const dialog = page.getByRole('dialog', { name: 'Ambil dari modul Pareto' })
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(buka).toBeFocused()
  await buka.click()
  await dialog.getByRole('radio', { name: /Ticket Life Cycle/ }).check()
  await dialog.getByRole('button', { name: 'Pakai course ini' }).click()
  const solusi = kartu(page, 'Solusi pelatihan')
  await expect(solusi.getByRole('button', { name: 'Ganti course' })).toBeFocused()
  await solusi.getByRole('button', { name: 'Ganti course' }).click()
  // pilihan saat ini tetap tercentang saat dialog dibuka lagi
  await expect(dialog.getByRole('radio', { name: /Ticket Life Cycle/ })).toBeChecked()
  await dialog.getByRole('radio', { name: /Komunikasi Pelanggan/ }).check()
  await dialog.getByRole('button', { name: 'Pakai course ini' }).click()
  await expect(solusi).toContainText('Komunikasi Pelanggan')
  await expect(solusi).not.toContainText('Ticket Life Cycle')
})

test('PK-U1 course sudah diisi orang lain (409 COURSE_ALREADY_SET): tidak dianggap galat, solusi dimuat ulang', async ({ page }) => {
  const sent = await setup(page, tanpaModul({
    galat: (path) => (path === 'course plan-1' ? galatApi(409, 'COURSE_ALREADY_SET', 'Rencana ini sudah punya course. Muat ulang untuk melihatnya.') : undefined),
    delivery: { target: 'elitementor', label: 'EliteMentor', assignAvailable: false },
  }))
  await page.goto(ALAMAT)
  await pilihan(page).getByRole('button', { name: 'Ambil dari modul Pareto' }).click()
  const dialog = page.getByRole('dialog', { name: 'Ambil dari modul Pareto' })
  await dialog.getByRole('radio', { name: /Service Delivery - Basic/ }).check()
  await dialog.getByRole('button', { name: 'Pakai course ini' }).click()
  await kartu(page, 'Solusi pelatihan').getByRole('button', { name: 'Buat rencana' }).click()
  await expect.poll(() => sent.filter((x) => x.path === 'course plan-3').length).toBe(1)
  // solusi dimuat ulang setelah 409, tanpa galat dan tanpa penugasan (delivery tanpa penugasan langsung)
  await expect.poll(() => sent.filter((x) => x.path === 'GET /tna/review/solutions').length).toBeGreaterThan(1)
  await expect(galatTeks(page)).toHaveCount(0)
  expect(sent.filter((x) => x.path.startsWith('assign'))).toEqual([])
})

test('PK-U1 Unduh daftar gap: rencana dibuat tanpa course lalu CSV gap diunduh, walau satu rencana gagal', async ({ page }) => {
  const sent = await setup(page, tanpaModul({
    galat: (path) => (path === `plan ${T_PELATIHAN}` ? galatApi(409, 'ALREADY_ACTIONED', 'Klasifikasi temuan ini baru saja berubah. Muat ulang lalu coba lagi.') : undefined),
  }))
  await page.goto(ALAMAT)
  const solusi = kartu(page, 'Solusi pelatihan')
  await expect(solusi).toContainText('Rencana dibuat sebagai kebutuhan modul baru, lalu daftar gap per karyawan diunduh untuk LMS atau tim konten internal.')
  const unduh = page.waitForEvent('download')
  await pilihan(page).getByRole('button', { name: 'Unduh daftar gap' }).click()
  await unduh
  expect(sent.map((s) => s.path).filter((p) => /^(plan|assign|course|export)/.test(p))).toEqual([`plan ${T_DRAF}`, `plan ${T_PELATIHAN}`, 'export.csv'])
  expect(sent.find((s) => s.path === 'export.csv')?.body).toEqual({ kind: 'competency', competencyId: ID_KOMPETENSI })
  await expect(galatTeks(page)).toContainText('Praktik dan umpan balik sangat minim: Klasifikasi temuan ini baru saja berubah.')
  // rencana tanpa course: pilihan tetap tersedia untuk melengkapi modulnya
  await expect(pilihan(page).getByRole('button', { name: 'Ambil dari modul Pareto' })).toBeVisible()
})

test('PK-U1 dialog: pilihan yang tersembunyi oleh pencarian tidak bisa dipakai', async ({ page }) => {
  await setup(page, tanpaModul())
  await page.goto(ALAMAT)
  await pilihan(page).getByRole('button', { name: 'Ambil dari modul Pareto' }).click()
  const dialog = page.getByRole('dialog', { name: 'Ambil dari modul Pareto' })
  await dialog.getByRole('radio', { name: /Service Delivery - Basic/ }).check()
  await dialog.getByRole('searchbox', { name: 'Cari course' }).fill('ticket')
  await expect(dialog.getByRole('button', { name: 'Pakai course ini' })).toBeDisabled()
})

test('PK-U1 LMS sendiri: semua rencana sudah dibuat tanpa course, course pilihan HR tetap bisa dipasang', async ({ page }) => {
  const sent = await setup(page, tanpaModul({ delivery: { target: 'lms', label: 'Moodle Elitery', assignAvailable: false } }))
  await page.goto(ALAMAT)
  const unduh = page.waitForEvent('download')
  await pilihan(page).getByRole('button', { name: 'Unduh daftar gap' }).click()
  await unduh
  await expect(kartu(page, 'Solusi pelatihan')).toContainText('Rencana dibuat sebagai kebutuhan modul baru.')
  await pilihan(page).getByRole('button', { name: 'Ambil dari modul Pareto' }).click()
  const dialog = page.getByRole('dialog', { name: 'Ambil dari modul Pareto' })
  await dialog.getByRole('radio', { name: /Service Delivery - Basic/ }).check()
  await dialog.getByRole('button', { name: 'Pakai course ini' }).click()
  const solusi = kartu(page, 'Solusi pelatihan')
  await solusi.getByRole('button', { name: 'Buat rencana' }).click()
  await expect(solusi.getByRole('note')).toHaveText('Rencana dibuat. Unduh daftar gap untuk Moodle Elitery.')
  expect(sent.filter((x) => x.path.startsWith('course')).map((x) => x.body)).toEqual([
    { catalogItemId: KATALOG_PARETO[0]!.id }, { catalogItemId: KATALOG_PARETO[0]!.id },
  ])
})

test('PK-U1 409 COURSE_ALREADY_SET saat Tugaskan: rencana itu tidak ditugaskan di putaran ini', async ({ page }) => {
  const sent = await setup(page, tanpaModul({
    galat: (path) => (path === 'course plan-1' ? galatApi(409, 'COURSE_ALREADY_SET', 'Rencana ini sudah punya course. Muat ulang untuk melihatnya.') : undefined),
  }))
  await page.goto(ALAMAT)
  await pilihan(page).getByRole('button', { name: 'Ambil dari modul Pareto' }).click()
  const dialog = page.getByRole('dialog', { name: 'Ambil dari modul Pareto' })
  await dialog.getByRole('radio', { name: /Service Delivery - Basic/ }).check()
  await dialog.getByRole('button', { name: 'Pakai course ini' }).click()
  await kartu(page, 'Solusi pelatihan').getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect.poll(() => sent.filter((x) => x.path === 'assign plan-3').length).toBe(1)
  await expect(galatTeks(page)).toHaveCount(0)
  expect(sent.filter((x) => x.path === 'assign plan-1')).toEqual([])
})

// --- Review 25 Des (docs/designs/perbaikan-review-25des-pr89.md): course per temuan dan pindah halaman di tengah proses ---
const RCA = { source: 'elitementor', ref: 'RCA-B', title: 'RCA Dasar', url: null, programTier: 'basic' }
const KOM = { source: 'elitementor', ref: 'KOM-B', title: 'Komunikasi Dasar', url: null, programTier: 'basic' }
const T_BARU = 'f0000000-0000-4000-8000-000000000007'
const GAP_LAIN = '9b9b9b9b-9b9b-49b9-89b9-9b9b9b9b9b9b'
const alur = (sent: { path: string }[]) => sent.map((x) => x.path).filter((x) => /^(classify|plan|course|assign|handoff|export)/.test(x))
/** Pindah gap di dalam aplikasi (tanpa memuat ulang halaman). */
const pindahGap = (page: Page) => page.evaluate(`history.pushState({}, '', ${JSON.stringify(`/tna/tinjauan?kind=competency&competencyId=${GAP_LAIN}&tab=kompetensi`)}); dispatchEvent(new PopStateEvent('popstate'))`)

test('dua kompetensi dengan course berbeda: kartu menampilkan keduanya dan tiap temuan mendapat course-nya sendiri', async ({ page }) => {
  const sent = await setup(page, {
    temuan: DUA_PELATIHAN,
    perTemuan: { [T_DRAF]: { competencyName: 'Analisis insiden', rekomendasi: RCA }, [T_PELATIHAN]: { competencyName: 'Komunikasi', rekomendasi: KOM } },
  })
  await page.goto(ALAMAT)
  const modul = kartu(page, 'Solusi pelatihan').locator('.b7-mod')
  await expect(modul).toHaveText([/RCA-B.*RCA Dasar.*Level Basic · Analisis insiden.*1 temuan/, /KOM-B.*Komunikasi Dasar.*Level Basic · Komunikasi.*1 temuan/])
  await kartu(page, 'Solusi pelatihan').getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(kartu(page, 'Solusi pelatihan').getByRole('note')).toBeVisible()
  expect(alur(sent)).toEqual([`plan ${T_DRAF}`, 'assign plan-1', `plan ${T_PELATIHAN}`, 'assign plan-3'])
})

test('kompetensi tanpa modul tidak mendapat course temuan lain (pilihan katalog mati)', async ({ page }) => {
  const sent = await setup(page, {
    temuan: DUA_PELATIHAN,
    perTemuan: { [T_DRAF]: { competencyName: 'Analisis insiden', rekomendasi: RCA }, [T_PELATIHAN]: { competencyName: 'Komunikasi', rekomendasi: null } },
  })
  await page.goto(ALAMAT)
  const solusi = kartu(page, 'Solusi pelatihan')
  await expect(solusi).toContainText('Belum ada modul yang cocok di katalog untuk Komunikasi. Rencana dibuat sebagai kebutuhan modul baru.')
  await solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(galatTeks(page)).toContainText('Praktik dan umpan balik sangat minim: Rencana ini belum punya course.')
  expect(alur(sent)).toEqual([`plan ${T_DRAF}`, 'assign plan-1', `plan ${T_PELATIHAN}`, 'assign plan-3'])
})

test('kompetensi tanpa modul (pilihan katalog menyala): course lain ditugaskan, sisanya tetap punya pilihan sendiri', async ({ page }) => {
  const sent = await setup(page, {
    temuan: DUA_PELATIHAN, fallback: FALLBACK,
    perTemuan: { [T_DRAF]: { competencyName: 'Analisis insiden', rekomendasi: RCA }, [T_PELATIHAN]: { competencyName: 'Komunikasi', rekomendasi: null } },
  })
  await page.goto(ALAMAT)
  const solusi = kartu(page, 'Solusi pelatihan')
  await expect(solusi).toContainText('RCA Dasar')
  await expect(solusi).toContainText('Belum ada modul yang cocok di katalog untuk Komunikasi. Pilih cara melengkapinya:')
  await solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(solusi.getByRole('note')).toHaveText('Course yang tersedia sudah ditugaskan ke EliteMentor.')
  await expect(solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' })).toHaveCount(0)
  await expect(galatTeks(page)).toHaveCount(0)
  expect(alur(sent)).toEqual([`plan ${T_DRAF}`, 'assign plan-1', `plan ${T_PELATIHAN}`])
  // HR memilih course untuk sisanya: hanya temuan itu yang diproses
  await pilihan(page).getByRole('button', { name: 'Ambil dari modul Pareto' }).click()
  const dialog = page.getByRole('dialog', { name: 'Ambil dari modul Pareto' })
  await dialog.getByRole('radio', { name: /Komunikasi Pelanggan/ }).check()
  await dialog.getByRole('button', { name: 'Pakai course ini' }).click()
  await solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(solusi.getByRole('note')).toHaveText('Penugasan terkirim ke EliteMentor. Progres akan tersinkron kembali ke ELGOS.')
  expect(alur(sent).slice(3)).toEqual(['course plan-3', 'assign plan-3'])
})

test('dua kompetensi tanpa modul: pilihan HR hanya untuk kompetensi yang dipilih', async ({ page }) => {
  const sent = await setup(page, {
    temuan: DUA_PELATIHAN, fallback: FALLBACK,
    perTemuan: { [T_DRAF]: { competencyName: 'Analisis insiden', rekomendasi: null }, [T_PELATIHAN]: { competencyName: 'Komunikasi', rekomendasi: null } },
  })
  await page.goto(ALAMAT)
  await pilihan(page).getByRole('button', { name: 'Ambil dari modul Pareto: Komunikasi' }).click()
  const dialog = page.getByRole('dialog', { name: 'Ambil dari modul Pareto' })
  await expect(dialog).toContainText('Course ini untuk 1 temuan: Komunikasi.')
  await dialog.getByRole('radio', { name: /Komunikasi Pelanggan/ }).check()
  await dialog.getByRole('button', { name: 'Pakai course ini' }).click()
  const solusi = kartu(page, 'Solusi pelatihan')
  await expect(solusi).toContainText('Belum ada modul yang cocok di katalog untuk Analisis insiden.')
  await solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(solusi.getByRole('note')).toHaveText('Course yang tersedia sudah ditugaskan ke EliteMentor.')
  expect(alur(sent)).toEqual([`plan ${T_DRAF}`, `plan ${T_PELATIHAN}`, 'course plan-3', 'assign plan-3'])
})

test('temuan tanpa kompetensi: course temuan lain tidak ditebak saat HR bisa memilih sendiri', async ({ page }) => {
  await setup(page, { temuan: DUA_PELATIHAN, tanpaKatalog: [T_PELATIHAN], fallback: FALLBACK })
  await page.goto(ALAMAT)
  await expect(kartu(page, 'Solusi pelatihan')).toContainText('Belum ada modul yang cocok di katalog untuk temuan tanpa kompetensi. Pilih cara melengkapinya:')
})

test('temuan tanpa kompetensi: lebih dari satu course di gap tidak ditebak', async ({ page }) => {
  const T_KETIGA = 'f0000000-0000-4000-8000-000000000006'
  const sent = await setup(page, {
    temuan: [...DUA_PELATIHAN, { ...TEMUAN_MOCKUP[2]!, id: T_KETIGA, userId: 'e3333333-3333-4333-8333-333333333333', userName: 'Rina', title: 'Belum jelas', reviewStatus: 'approved' }],
    perTemuan: {
      [T_DRAF]: { competencyName: 'Analisis insiden', rekomendasi: RCA }, [T_PELATIHAN]: { competencyName: 'Komunikasi', rekomendasi: KOM },
      [T_KETIGA]: { competencyName: null, rekomendasi: null },
    },
  })
  await page.goto(ALAMAT)
  await kartu(page, 'Solusi pelatihan').getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(galatTeks(page)).toContainText('Belum jelas: Rencana ini belum punya course.')
  expect(alur(sent).filter((x) => x.startsWith('course'))).toEqual([])
})

test('course yang belum tampil saat klik tidak ditugaskan di putaran itu; klik kedua menugaskannya', async ({ page }) => {
  const sent = await setup(page, {
    temuan: [TEMUAN_MOCKUP[0]!, TEMUAN_MOCKUP[2]!],
    perTemuan: { [T_DRAF]: { competencyName: 'Komunikasi', rekomendasi: KOM }, [T_PELATIHAN]: { competencyName: 'Analisis insiden', rekomendasi: RCA } },
  })
  await page.goto(ALAMAT)
  const solusi = kartu(page, 'Solusi pelatihan')
  await expect(solusi).not.toContainText('Komunikasi Dasar')
  await solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(galatTeks(page)).toContainText('Kesulitan menentukan akar masalah (teknik analisis): course "Komunikasi Dasar" belum Anda lihat. Periksa, lalu tekan tombol sekali lagi.')
  await expect(solusi).toContainText('Komunikasi Dasar')
  expect(alur(sent)).toEqual([`classify ${T_DRAF}`, `plan ${T_PELATIHAN}`, 'assign plan-3'])
  await solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(solusi.getByRole('note')).toBeVisible()
  expect(alur(sent).slice(3)).toEqual([`plan ${T_DRAF}`, 'assign plan-1'])
})

test('course berubah saat rencana dibuat: tidak ditugaskan sebelum HR melihatnya', async ({ page }) => {
  let berubah = false
  const sent = await setup(page, {
    temuan: [TEMUAN_MOCKUP[2]!],
    galat: (path) => {
      if (path !== `plan ${T_PELATIHAN}` || berubah) return undefined
      berubah = true
      return { status: 201, json: { data: { id: 'plan-9', status: 'new', catalogSource: 'elitementor', catalogItemRef: 'LAIN-1', catalogItemTitle: 'Course lain' } } }
    },
  })
  await page.goto(ALAMAT)
  await kartu(page, 'Solusi pelatihan').getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(galatTeks(page)).toContainText('course "Course lain" belum Anda lihat')
  expect(alur(sent)).toEqual([`plan ${T_PELATIHAN}`])
})

test('pindah gap di tengah Tugaskan: temuan berikutnya dan gap lain tidak disentuh, tombol di gap baru tetap bisa dipakai', async ({ page }) => {
  const sent = await setup(page, { temuan: DUA_PELATIHAN, galat: async (path) => { if (path === 'assign plan-1') await tunggu(1200); return undefined } })
  await page.goto(ALAMAT)
  const tugaskan = kartu(page, 'Solusi pelatihan').getByRole('button', { name: 'Tugaskan di EliteMentor' })
  await tugaskan.click()
  await expect.poll(() => alur(sent)).toContain('assign plan-1')
  await pindahGap(page)
  await expect.poll(() => sent.filter((x) => x.path === 'GET /tna/review').length).toBe(2)
  await expect(tugaskan).toBeEnabled()
  await tunggu(1500)
  expect(alur(sent)).toEqual([`plan ${T_DRAF}`, 'assign plan-1'])
  await expect(tugaskan).toBeEnabled()
})

test('meninggalkan layar di tengah konfirmasi saran AI: tidak ada rencana, serah, atau permintaan tanpa rujukan gap', async ({ page }) => {
  for (const [judul, tombol, id] of [['Solusi pelatihan', 'Tugaskan di EliteMentor', T_DRAF], ['Tindakan perbaikan', 'Buat tindakan di Improvement Needs', T_PERBAIKAN]] as const) {
    const sent = await setup(page, {
      temuan: [TEMUAN_MOCKUP[0]!, { ...TEMUAN_MOCKUP[1]!, reviewStatus: 'draft' }],
      galat: async (path) => { if (path === `classify ${id}`) await tunggu(800); return undefined },
    })
    await page.goto(ALAMAT)
    await kartu(page, judul).getByRole('button', { name: tombol }).click()
    await expect.poll(() => alur(sent)).toEqual([`classify ${id}`])
    await page.getByRole('navigation', { name: 'Lokasi' }).getByRole('link', { name: 'Training Needs' }).click()
    await expect(page).toHaveURL(/\/tna\?tab=kompetensi$/)
    await tunggu(1200)
    expect(alur(sent)).toEqual([`classify ${id}`])
    expect(sent.filter((x) => x.path === 'GET /tna/review/solutions').every((x) => (x.body as { competencyId?: string }).competencyId === ID_KOMPETENSI)).toBe(true)
  }
})

test('selama gap baru dimuat, kartu gap lama tidak bisa diklik', async ({ page }) => {
  let ke = 0
  await setup(page, { galat: async (path) => { if (path === 'GET /tna/review/solutions' && ++ke > 1) await tunggu(1000); return undefined } })
  await page.goto(ALAMAT)
  await expect(kartu(page, 'Solusi pelatihan').getByRole('button', { name: 'Tugaskan di EliteMentor' })).toBeVisible()
  await pindahGap(page)
  await expect(page.getByText('Memuat…')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Tugaskan di EliteMentor' })).toHaveCount(0)
  await expect(kartu(page, 'Solusi pelatihan').getByRole('button', { name: 'Tugaskan di EliteMentor' })).toBeVisible()
})

test('temuan yang disetujui HR lain setelah layar dimuat tidak ikut ditugaskan', async ({ page }) => {
  const sent = await setup(page, {
    temuan: [TEMUAN_MOCKUP[0]!],
    galat: (path, temuan) => {
      if (path === `classify ${T_DRAF}`) temuan.push({ ...TEMUAN_MOCKUP[2]!, id: T_BARU, title: 'Disetujui HR lain', reviewStatus: 'approved' })
      return undefined
    },
  })
  await page.goto(ALAMAT)
  const tugaskan = kartu(page, 'Solusi pelatihan').getByRole('button', { name: 'Tugaskan di EliteMentor' })
  await tugaskan.click()
  await expect.poll(() => alur(sent)).toEqual([`classify ${T_DRAF}`, `plan ${T_DRAF}`, 'assign plan-1'])
  await expect(tugaskan).toBeEnabled()
  expect(alur(sent)).toHaveLength(3)
})

test('pilihan katalog mati: temuan tanpa course memakai satu-satunya course untuk kompetensi yang sama, bukan course kompetensi lain', async ({ page }) => {
  // HR tidak bisa memilih course di layar; tanpa ini penugasan pasti ditolak NEEDS_MODULE (regresi HR-10)
  const temuan = [
    { ...TEMUAN_MOCKUP[0]!, reviewStatus: 'approved' as const }, TEMUAN_MOCKUP[2]!,
    { ...TEMUAN_MOCKUP[2]!, id: T_BARU, title: 'Belum rutin memberi kabar ke pelanggan' },
  ]
  const sent = await setup(page, {
    temuan,
    perTemuan: {
      [T_DRAF]: { competencyName: 'Analisis insiden', rekomendasi: null },
      [T_PELATIHAN]: { competencyName: ' analisis  Insiden', rekomendasi: RCA },
      [T_BARU]: { competencyName: 'Komunikasi', rekomendasi: null },
    },
  })
  await page.goto(ALAMAT)
  await expect(kartu(page, 'Solusi pelatihan')).toContainText('RCA Dasar')
  await kartu(page, 'Solusi pelatihan').getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect.poll(() => alur(sent).filter((x) => x.startsWith('assign')).length).toBeGreaterThanOrEqual(2)
  const pasang = sent.filter((x) => x.path.startsWith('course '))
  expect(pasang.map((x) => x.path)).toEqual(['course plan-1'])
  expect(pasang[0]!.body).toMatchObject({ catalogItemRef: 'RCA-B' })
})

test('course karyawan lain tidak ditugaskan bila belum tampil di kartu orang itu saat klik', async ({ page }) => {
  // Dimas hanya punya saran AI tanpa kompetensi; Sari di gap yang sama punya satu course. Pilihan katalog mati (UAT E-02).
  const sent = await setup(page, {
    flags: { ...FLAGS, 'tna.review_per_employee': true }, temuan: [TEMUAN_MOCKUP[0]!, TEMUAN_MOCKUP[2]!], tanpaKatalog: [T_DRAF],
  })
  await page.goto(`${ALAMAT}&userId=${TEMUAN_MOCKUP[0]!.userId}`)
  const solusi = kartu(page, 'Solusi pelatihan')
  await expect(solusi).not.toContainText('RCA & Post-Incident Report')
  await solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(galatTeks(page)).toContainText('course "RCA & Post-Incident Report" belum Anda lihat')
  await expect(solusi).toContainText('RCA & Post-Incident Report')
  expect(alur(sent)).toEqual([`classify ${T_DRAF}`])
})

test('pindah gap saat rencana dibuat atau course dipasang (pilihan katalog menyala): tidak ada course lama dipasang, tidak ada penugasan', async ({ page }) => {
  for (const [tunda, harapan] of [
    [`plan ${T_DRAF}`, [`plan ${T_DRAF}`]],
    ['course plan-1', [`plan ${T_DRAF}`, 'course plan-1']],
  ] as const) {
    const sent = await setup(page, tanpaModul({
      galat: async (path) => {
        if (path !== tunda) return undefined
        await tunggu(800)
        return path.startsWith('course') ? galatApi(409, 'COURSE_ALREADY_SET', 'Rencana ini sudah punya course. Muat ulang untuk melihatnya.') : undefined
      },
    }))
    await page.goto(ALAMAT)
    await pilihan(page).getByRole('button', { name: 'Ambil dari modul Pareto' }).click()
    const dialog = page.getByRole('dialog', { name: 'Ambil dari modul Pareto' })
    await dialog.getByRole('radio', { name: /Service Delivery - Basic/ }).check()
    await dialog.getByRole('button', { name: 'Pakai course ini' }).click()
    await kartu(page, 'Solusi pelatihan').getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
    await expect.poll(() => alur(sent)).toEqual([...harapan])
    await pindahGap(page)
    await tunggu(1300)
    expect(alur(sent)).toEqual([...harapan])
  }
})

test('Unduh daftar gap: temuan yang course-nya sudah dipilih HR ikut dibuatkan rencana dan pilihannya tidak hilang', async ({ page }) => {
  const sent = await setup(page, {
    temuan: DUA_PELATIHAN, fallback: FALLBACK,
    perTemuan: { [T_DRAF]: { competencyName: 'Analisis insiden', rekomendasi: null }, [T_PELATIHAN]: { competencyName: 'Komunikasi', rekomendasi: null } },
  })
  await page.goto(ALAMAT)
  await pilihan(page).getByRole('button', { name: 'Ambil dari modul Pareto: Komunikasi' }).click()
  const dialog = page.getByRole('dialog', { name: 'Ambil dari modul Pareto' })
  await dialog.getByRole('radio', { name: /Komunikasi Pelanggan/ }).check()
  await dialog.getByRole('button', { name: 'Pakai course ini' }).click()
  const unduh = page.waitForEvent('download')
  await pilihan(page).getByRole('button', { name: 'Unduh daftar gap' }).click()
  await unduh
  expect(alur(sent)).toEqual([`plan ${T_DRAF}`, `plan ${T_PELATIHAN}`, 'export.csv'])
  const solusi = kartu(page, 'Solusi pelatihan')
  await expect(solusi).toContainText('Dipilih HR')
  await solusi.getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(solusi.getByRole('note')).toBeVisible()
  expect(alur(sent).slice(3)).toEqual(['course plan-3', 'assign plan-3'])
})

test('LMS sendiri, pilihan katalog mati: rencana lama tanpa course yang kini punya rekomendasi tetap bisa dipasangi course itu', async ({ page }) => {
  const perTemuan: NonNullable<OpsiTinjauan['perTemuan']> = { [T_PELATIHAN]: { competencyName: 'Komunikasi', rekomendasi: null } }
  const sent = await setup(page, {
    temuan: [TEMUAN_MOCKUP[2]!], perTemuan, delivery: { target: 'lms', label: 'Moodle Elitery', assignAvailable: false },
  })
  await page.goto(ALAMAT)
  const solusi = kartu(page, 'Solusi pelatihan')
  await solusi.getByRole('button', { name: 'Buat rencana' }).click()
  await expect(solusi.getByRole('button', { name: 'Buat rencana' })).toHaveCount(0)
  // katalog diimpor sesudahnya: server kini punya rekomendasi untuk rencana itu
  perTemuan[T_PELATIHAN] = { competencyName: 'Komunikasi', rekomendasi: KOM }
  await page.reload()
  await expect(solusi).toContainText('Komunikasi Dasar')
  await solusi.getByRole('button', { name: 'Buat rencana' }).click()
  await expect.poll(() => alur(sent)).toEqual([`plan ${T_PELATIHAN}`, 'course plan-3'])
  await expect(solusi.getByRole('button', { name: 'Buat rencana' })).toHaveCount(0)
})

test('Unduh daftar gap: temuan yang sudah punya rekomendasi server tidak ikut dibuatkan rencana', async ({ page }) => {
  const sent = await setup(page, {
    temuan: DUA_PELATIHAN, fallback: FALLBACK,
    perTemuan: { [T_DRAF]: { competencyName: 'Analisis insiden', rekomendasi: RCA }, [T_PELATIHAN]: { competencyName: 'Komunikasi', rekomendasi: null } },
  })
  await page.goto(ALAMAT)
  const unduh = page.waitForEvent('download')
  await pilihan(page).getByRole('button', { name: 'Unduh daftar gap' }).click()
  await unduh
  expect(alur(sent)).toEqual([`plan ${T_PELATIHAN}`, 'export.csv'])
})
