import { test, expect, type Page } from '@playwright/test'
import { loginSebagai } from './support/sesi'
import { mockApi, permintaanBelumDimock, responsData } from './support/api'
import { papanGapTna, ID_KOMPETENSI, DETAIL } from './support/tna-gap'
import { tinjauanGap, ID_DIMAS, ID_SARI, T_DRAF, T_PERBAIKAN, T_PELATIHAN, TEMUAN_MOCKUP, type OpsiTinjauan, type Temuan } from './support/tinjauan'

// PK-U6: tinjauan HR per karyawan (UAT 11 Des U-17). Spek: docs/designs/pk-u6-tinjauan-per-karyawan.md bagian 7.
// Fixture dasar: Dimas = 1 draf pelatihan; Sari = 1 perbaikan disetujui + 1 pelatihan diubah HR (belum ada rencana).

const FLAGS = { 'tna.gap_board': true, 'tna.review_workspace': true, 'tna.review_per_employee': true }
const ALAMAT = `/tna/tinjauan?kind=competency&competencyId=${ID_KOMPETENSI}&tab=kompetensi`
const T_PERBAIKAN_DIMAS = 'f0000000-0000-4000-8000-000000000004'
const T_PELATIHAN_DIMAS = 'f0000000-0000-4000-8000-000000000005'

async function setup(page: Page, o: OpsiTinjauan & { flags?: Record<string, boolean>; detail?: unknown } = {}) {
  const { flags = FLAGS, detail, ...opsi } = o
  const papan = papanGapTna({ peran: 'hr', detail: detail ? responsData(detail) : undefined })
  const tinjauan = tinjauanGap(opsi)
  await mockApi(page, papan.penangan)
  await mockApi(page, tinjauan.penangan)
  await loginSebagai(page, 'hr', { submodules: ['cca', 'dna', 'tna', 'ina'], flags })
  return tinjauan.terkirim
}

const pemilih = (page: Page) => page.getByLabel('Karyawan', { exact: true })
const kartu = (page: Page, judul: string) => page.locator('.el-card').filter({ has: page.getByRole('heading', { name: judul }) })
const temuan = (page: Page) => kartu(page, 'Temuan dan klasifikasi').getByRole('listitem')
const status = (page: Page) => page.getByTestId('b7-pengumuman')
const berikutnya = (page: Page) => page.getByRole('button', { name: 'Berikutnya' })

test.afterEach(({ page }) => { expect(permintaanBelumDimock(page)).toEqual([]) })

test('flag mati: tanpa pemilih karyawan, perilaku lama', async ({ page }) => {
  await setup(page, { flags: { 'tna.gap_board': true, 'tna.review_workspace': true } })
  await page.goto(ALAMAT)
  await expect(temuan(page)).toHaveCount(3)
  await expect(pemilih(page)).toHaveCount(0)
})

test('flag menyala: pemilih berisi status per karyawan, Dimas terpilih otomatis, hanya temuan Dimas', async ({ page }) => {
  const sent = await setup(page)
  await page.goto(ALAMAT)
  await expect(pemilih(page)).toBeVisible()
  await expect(pemilih(page).locator('option')).toHaveText(['Semua karyawan', 'Dimas · 1 belum ditinjau', 'Sari · Solusi belum jalan'])
  await expect(page.locator('.b7-person').getByText('0/2 selesai', { exact: true })).toBeVisible()
  await expect(pemilih(page)).toHaveValue(ID_DIMAS)
  await expect(temuan(page)).toHaveCount(1)
  await expect(temuan(page)).toContainText('Kesulitan menentukan akar masalah')
  await expect(page).toHaveURL(new RegExp(`userId=${ID_DIMAS}`))
  // tidak diumumkan saat muat pertama (spek 4.4)
  await expect(status(page)).toHaveText('')
  await page.waitForTimeout(300)
  expect(sent.filter((s) => s.path === 'GET /tna/review')).toHaveLength(1)
})

test('pilih Sari: hanya temuan Sari, diumumkan, tanpa muat ulang', async ({ page }) => {
  const sent = await setup(page)
  await page.goto(ALAMAT)
  await expect(pemilih(page)).toHaveValue(ID_DIMAS)
  await pemilih(page).selectOption(ID_SARI)
  await expect(temuan(page)).toHaveCount(2)
  await expect(kartu(page, 'Temuan dan klasifikasi')).not.toContainText('Kesulitan menentukan akar masalah')
  await expect(status(page)).toHaveText('Menampilkan Sari')
  await expect(page).toHaveURL(new RegExp(`userId=${ID_SARI}`))
  await page.waitForTimeout(300)
  expect(sent.filter((s) => s.path === 'GET /tna/review')).toHaveLength(1)
})

test('Tugaskan untuk Sari hanya memproses temuan Sari; fokus ke Berikutnya, status diumumkan', async ({ page }) => {
  const sent = await setup(page)
  await page.goto(`${ALAMAT}&userId=${ID_SARI}`)
  await kartu(page, 'Solusi pelatihan').getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(kartu(page, 'Solusi pelatihan').getByRole('note')).toContainText('Penugasan terkirim')
  expect(sent.filter((s) => s.path.startsWith('classify'))).toEqual([])
  expect(sent.filter((s) => s.path.startsWith('plan ')).map((s) => s.path)).toEqual([`plan ${T_PELATIHAN}`])
  await expect(berikutnya(page)).toBeFocused()
  await expect(status(page)).toHaveText('Sari · Solusi belum jalan. 0/2 selesai.')
})

test('Buat tindakan untuk Sari hanya meneruskan temuan Sari; catatan tidak terbawa ke Dimas', async ({ page }) => {
  const t: Temuan[] = [...TEMUAN_MOCKUP, { id: T_PERBAIKAN_DIMAS, userId: ID_DIMAS, userName: 'Dimas', title: 'Akses log terbatas', category: 'non_training', confidence: 0.8, reviewStatus: 'approved', held: false, handedOffAt: null }]
  const sent = await setup(page, { temuan: t })
  await page.goto(`${ALAMAT}&userId=${ID_SARI}`)
  await kartu(page, 'Tindakan perbaikan').getByRole('button', { name: 'Buat tindakan di Improvement Needs' }).click()
  await expect(kartu(page, 'Tindakan perbaikan')).toContainText('1 tindakan perbaikan dibuat')
  expect(sent.filter((s) => s.path === 'handoff').map((s) => s.body)).toEqual([{ findingIds: [T_PERBAIKAN] }])
  await pemilih(page).selectOption(ID_DIMAS)
  await expect(kartu(page, 'Tindakan perbaikan')).not.toContainText('tindakan perbaikan dibuat')
  await expect(kartu(page, 'Tindakan perbaikan').getByRole('button', { name: 'Buat tindakan di Improvement Needs' })).toBeVisible()
})

test('Berikutnya berputar; hilang bila tidak ada karyawan lain yang belum selesai', async ({ page }) => {
  await setup(page)
  await page.goto(ALAMAT)
  await expect(pemilih(page)).toHaveValue(ID_DIMAS)
  await berikutnya(page).click()
  await expect(pemilih(page)).toHaveValue(ID_SARI)
  await berikutnya(page).click()
  await expect(pemilih(page)).toHaveValue(ID_DIMAS)
  // Sari diselesaikan: tugaskan + teruskan
  await pemilih(page).selectOption(ID_SARI)
  await kartu(page, 'Solusi pelatihan').getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(kartu(page, 'Solusi pelatihan').getByRole('note')).toBeVisible()
  await kartu(page, 'Tindakan perbaikan').getByRole('button', { name: 'Buat tindakan di Improvement Needs' }).click()
  await expect(kartu(page, 'Tindakan perbaikan')).toContainText('tindakan perbaikan dibuat')
  await expect(page.locator('.b7-person').getByText('1/2 selesai', { exact: true })).toBeVisible()
  await berikutnya(page).click()
  await expect(pemilih(page)).toHaveValue(ID_DIMAS)
  await expect(berikutnya(page)).toHaveCount(0)
})

test('userId di URL membuka karyawan itu; userId tak dikenal tidak membuka orang lain', async ({ page }) => {
  await setup(page)
  await page.goto(`${ALAMAT}&userId=${ID_SARI}`)
  await expect(pemilih(page)).toHaveValue(ID_SARI)
  await page.goto(`${ALAMAT}&userId=e9999999-9999-4999-8999-999999999999`)
  await expect(pemilih(page).locator('option:checked')).toHaveText('Pilih karyawan')
  await expect(temuan(page)).toHaveCount(0)
  await expect(page.getByText('Belum ada temuan AI untuk karyawan ini.')).toBeVisible()
})

test('Semua karyawan: semua temuan tampil dan solusi berjalan untuk semua (perilaku lama)', async ({ page }) => {
  const t: Temuan[] = [{ ...TEMUAN_MOCKUP[0], reviewStatus: 'approved' }, TEMUAN_MOCKUP[1], TEMUAN_MOCKUP[2]]
  const sent = await setup(page, { temuan: t })
  await page.goto(`${ALAMAT}&userId=semua`)
  await expect(temuan(page)).toHaveCount(3)
  await kartu(page, 'Solusi pelatihan').getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(kartu(page, 'Solusi pelatihan').getByRole('note')).toBeVisible()
  expect(sent.filter((s) => s.path.startsWith('plan ')).map((s) => s.path).sort()).toEqual([`plan ${T_DRAF}`, `plan ${T_PELATIHAN}`].sort())
})

test('modul fallback: temuan Sari tanpa rekomendasi memakai modul gap dan course dipasang sebelum assign', async ({ page }) => {
  const t: Temuan[] = [{ id: T_PELATIHAN_DIMAS, userId: ID_DIMAS, userName: 'Dimas', title: 'Belum paham 5 Whys', category: 'training', confidence: 0.9, reviewStatus: 'approved', held: false, handedOffAt: null }, TEMUAN_MOCKUP[2]]
  const sent = await setup(page, { temuan: t, tanpaKatalog: [T_PELATIHAN] })
  await page.goto(`${ALAMAT}&userId=${ID_SARI}`)
  await expect(kartu(page, 'Solusi pelatihan')).toContainText('ST-A2')
  await kartu(page, 'Solusi pelatihan').getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(kartu(page, 'Solusi pelatihan').getByRole('note')).toBeVisible()
  expect(sent.filter((s) => /^(plan|course|assign) /.test(s.path)).map((s) => s.path.split(' ')[0])).toEqual(['plan', 'course', 'assign'])
  expect(sent.find((s) => s.path.startsWith('course '))?.body).toMatchObject({ catalogItemRef: 'ST-A2' })
})

test('pemilih nonaktif selama solusi berjalan', async ({ page }) => {
  await setup(page, { galat: async (path) => { if (path.startsWith('assign')) await new Promise((r) => setTimeout(r, 800)); return undefined } })
  await page.goto(`${ALAMAT}&userId=${ID_SARI}`)
  await kartu(page, 'Solusi pelatihan').getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(pemilih(page)).toBeDisabled()
  await expect(berikutnya(page)).toBeDisabled()
  await expect(kartu(page, 'Solusi pelatihan').getByRole('note')).toBeVisible()
  await expect(pemilih(page)).toBeEnabled()
})

const SELESAI = { id: 's-done', status: 'completed', inviteExpiresAt: null, projectId: 'p1', assignedBy: 'u-hr', open: false }
const DETAIL_DIMAS_SELESAI = { ...DETAIL, employees: DETAIL.employees.map((e) => (e.id === ID_DIMAS ? { ...e, session: SELESAI } : e)) }

test('detail gap: tautan Tinjau pada baris wawancara selesai membawa userId', async ({ page }) => {
  await setup(page, { detail: DETAIL_DIMAS_SELESAI })
  await page.goto(`/tna/gap?kind=competency&competencyId=${ID_KOMPETENSI}&tab=kompetensi`)
  await expect(page.getByRole('link', { name: 'Tinjau Sari' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Tinjau Dimas' }).click()
  await expect(page).toHaveURL(new RegExp(`/tna/tinjauan\\?.*userId=${ID_DIMAS}`))
  await expect(pemilih(page)).toHaveValue(ID_DIMAS)
})

test('detail gap: tanpa tautan Tinjau bila flag per karyawan mati', async ({ page }) => {
  await setup(page, { detail: DETAIL_DIMAS_SELESAI, flags: { 'tna.gap_board': true, 'tna.review_workspace': true } })
  await page.goto(`/tna/gap?kind=competency&competencyId=${ID_KOMPETENSI}&tab=kompetensi`)
  await expect(page.getByRole('link', { name: 'Langsung ke tinjauan HR' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Tinjau Dimas' })).toHaveCount(0)
})

test('status: draf ditahan tetap "belum ditinjau"; nama kembar dan tanpa nama dibedakan', async ({ page }) => {
  const t: Temuan[] = [
    { ...TEMUAN_MOCKUP[0], held: true },
    { id: 'f0000000-0000-4000-8000-000000000011', userId: 'e3333333-3333-4333-8333-333333333333', userName: 'Sari', title: 'Temuan Sari kedua', category: 'training', confidence: 0.9, reviewStatus: 'draft', held: false, handedOffAt: null },
    { id: 'f0000000-0000-4000-8000-000000000012', userId: 'e4444444-4444-4444-8444-444444444444', userName: '', title: 'Temuan tanpa nama', category: 'training', confidence: 0.9, reviewStatus: 'draft', held: false, handedOffAt: null },
    TEMUAN_MOCKUP[1], TEMUAN_MOCKUP[2],
  ]
  await setup(page, { temuan: t })
  await page.goto(ALAMAT)
  await expect(pemilih(page).locator('option')).toHaveText(['Semua karyawan', 'Dimas · 1 belum ditinjau', 'Sari · Solusi belum jalan', 'Sari (2) · 1 belum ditinjau', 'Tanpa nama · 1 belum ditinjau'])
})

test('Improvement Needs tidak aktif: orang tanpa solusi lain dihitung Selesai, tanpa tombol perbaikan', async ({ page }) => {
  await setup(page, { temuan: [TEMUAN_MOCKUP[1]], inaEnabled: false })
  await page.goto(ALAMAT)
  await expect(pemilih(page).locator('option')).toHaveText(['Semua karyawan', 'Sari · Selesai'])
  await expect(kartu(page, 'Tindakan perbaikan').getByRole('button')).toHaveCount(0)
})

test('setelah solusi orang terakhir yang belum selesai, fokus ke pemilih', async ({ page }) => {
  await setup(page, { temuan: [TEMUAN_MOCKUP[2]] })
  await page.goto(ALAMAT)
  await kartu(page, 'Solusi pelatihan').getByRole('button', { name: 'Tugaskan di EliteMentor' }).click()
  await expect(kartu(page, 'Solusi pelatihan').getByRole('note')).toBeVisible()
  await expect(pemilih(page)).toBeFocused()
  await expect(status(page)).toHaveText('Sari · Selesai. 1/1 selesai.')
  await expect(berikutnya(page)).toHaveCount(0)
})
