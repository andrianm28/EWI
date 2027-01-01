import { test, expect, type Page } from '@playwright/test'
import { loginSebagai, type OpsiSesi, type Peran } from './support/sesi'
import { cocok, mockApi, responsData } from './support/api'
import { papanGapTna } from './support/tna-gap'
import { DASHBOARD_HR } from './support/dashboard'

// Cadence 30 Des: menu alur modul, modul terkunci, isi ringkas (flag ui.alur_modul).
// Spek: docs/designs/ui-alur-modul.md.
const ALUR = { 'ui.alur_modul': true, 'dashboard.main': true, 'tna.gap_board': true }

async function masuk(page: Page, peran: Peran = 'hr', opsi: OpsiSesi = {}) {
  await mockApi(page, papanGapTna({ peran: peran === 'atasan' ? 'atasan' : 'hr' }).penangan)
  await mockApi(page, (r) => (cocok(r, 'GET /dashboard') ? responsData(DASHBOARD_HR) : undefined))
  await loginSebagai(page, peran, { submodules: ['dna', 'tna'], products: ['dna', 'tna'], ...opsi, flags: { ...ALUR, ...opsi.flags } })
}
const nav = (page: Page) => page.getByRole('navigation', { name: 'Navigasi utama' })
const alur = (page: Page) => nav(page).getByRole('list', { name: 'Alur modul' })
const teksTautan = async (page: Page) => (await alur(page).getByRole('link').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim())

test('HR: alur modul berurutan DNA, TNA, Intervention, Impact Measurement, Promotion; yang tertutup tampil terkunci', async ({ page }) => {
  await masuk(page)
  await expect(alur(page).getByRole('link', { name: /DNA/ })).toHaveAttribute('href', '/dna')
  expect(await teksTautan(page)).toEqual([
    '1 DNA · Developmental Needs', '2 TNA · Training Needs',
    'Permintaan & pengembangan (terkunci)', 'Learning Delivery (terkunci)',
    '4 Impact Measurement (terkunci)', '5 Promotion (terkunci)',
  ])
  await expect(alur(page).getByRole('button', { name: 'Intervention' })).toHaveAttribute('aria-expanded', 'true')
  // Dashboard tetap di atas alur; modul di luar alur tetap terlihat di bawahnya
  await expect(nav(page).getByRole('link').first()).toHaveText('Dashboard utama')
  const lain = nav(page).getByRole('list', { name: 'Lainnya' })
  await expect(lain.getByRole('link')).toHaveText([/Core Competencies/, /Improvement Needs/, 'Permintaan data karyawan'])
})

test('modul di luar plan: layar terkunci menjelaskan sebabnya dan menu tetap menandai posisinya', async ({ page }) => {
  await masuk(page, 'hr', { flags: { 'module.lim': true } })
  await alur(page).getByRole('link', { name: /Impact Measurement/ }).click()
  await expect(page).toHaveURL(/\/modul\/lim$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Impact Measurement' })).toBeVisible()
  await expect(page.getByTestId('modul-terkunci')).toContainText('Belum termasuk plan organisasi Anda')
  await expect(page.getByTestId('modul-terkunci')).toContainText('langsung terbuka setelah plan di-upgrade')
  await expect(alur(page).getByRole('link', { name: /Impact Measurement/ })).toHaveAttribute('aria-current', 'page')
  await expect(page).toHaveTitle('Impact Measurement · ELGOS')
})

test('modul di luar plan yang flagnya masih mati tidak menjanjikan langsung terbuka', async ({ page }) => {
  await masuk(page)
  await page.goto('/modul/lim')
  await expect(page.getByTestId('modul-terkunci')).toContainText('Belum termasuk plan organisasi Anda')
  await expect(page.getByTestId('modul-terkunci')).not.toContainText('langsung terbuka')
})

test('modul yang belum aktif: teks netral tanpa menyebut plan', async ({ page }) => {
  await masuk(page)
  await alur(page).getByRole('link', { name: /Promotion/ }).click()
  await expect(page.getByTestId('modul-terkunci')).toContainText('Belum aktif untuk organisasi Anda')
  await expect(page.getByTestId('modul-terkunci')).not.toContainText('plan')
})

test('setelah plan di-upgrade, modul langsung terbuka tanpa masuk ulang', async ({ page }) => {
  await masuk(page, 'hr', { flags: { 'module.lim': true } })
  await mockApi(page, (r) => (cocok(r, 'GET /me/access')
    ? { json: { submodules: ['dna', 'tna', 'li', 'ld', 'lim'], products: ['full_suite'], flags: { ...ALUR, 'module.dna': true, 'module.tna': true, 'module.lim': true } } } : undefined))
  await alur(page).getByRole('link', { name: /Impact Measurement/ }).click()
  await expect(page).toHaveURL(/\/lim$/)
  await expect(alur(page).getByRole('link', { name: /Impact Measurement/ })).not.toContainText('terkunci')
})

test('gagal memeriksa hak akses: layar terkunci tetap tampil', async ({ page }) => {
  await masuk(page)
  await mockApi(page, (r) => (cocok(r, 'GET /me/access') ? { status: 503, json: { error: { code: 'X', message: 'Gangguan' } } } : undefined))
  await alur(page).getByRole('link', { name: /Promotion/ }).click()
  await expect(page.getByTestId('modul-terkunci')).toBeVisible()
})

test('kunci modul yang tidak dikenal dialihkan ke beranda', async ({ page }) => {
  await masuk(page)
  await page.goto('/modul/tidak-ada')
  await expect(page).toHaveURL(/\/dashboard$/)
})

test('modul yang bukan untuk peran ini dialihkan ke beranda, bukan tampil terkunci', async ({ page }) => {
  await masuk(page, 'atasan')
  await page.goto('/modul/req')
  await expect(page).toHaveURL(/\/dashboard$/)
})

test('sesi habis di layar terkunci: halaman masuk tetap menyebut sebabnya', async ({ page }) => {
  await masuk(page)
  await mockApi(page, (r) => (cocok(r, 'GET /me/access') && page.url().includes('/modul/') ? { status: 401, json: { error: { code: 'UNAUTHENTICATED', message: 'Sesi habis' } } } : undefined))
  await nav(page).getByRole('link', { name: /Impact Measurement/ }).click()
  await expect(page).toHaveURL(/\/login\?.*alasan=sesi-habis/)
})

test('atasan: alur tanpa Intervention, nomor menyesuaikan', async ({ page }) => {
  await masuk(page, 'atasan')
  expect(await teksTautan(page)).toEqual(['1 DNA · Developmental Needs', '2 TNA · Training Needs', '3 Impact Measurement (terkunci)', '4 Promotion (terkunci)'])
})

test('karyawan dan Admin Organisasi: menu tidak berubah', async ({ page }) => {
  await masuk(page, 'admin', { flags: { 'admin.tenant': true } })
  await expect(alur(page)).toHaveCount(0)
  await expect(nav(page).getByText('terkunci')).toHaveCount(0)
})

test('flag mati: menu lama, tanpa modul terkunci, dan alamat layar terkunci tertutup', async ({ page }) => {
  await masuk(page, 'hr', { flags: { 'ui.alur_modul': false } })
  await expect(nav(page).getByRole('button', { name: 'Learning Needs Analysis' })).toBeVisible()
  await expect(alur(page)).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Status modul' })).toBeVisible()
  await page.goto('/modul/lim')
  await expect(page).toHaveURL(/\/dashboard$/)
})

test('isi ringkas: penjelasan tertutup di "Tentang halaman ini", tombol kerja tetap terlihat', async ({ page }) => {
  await masuk(page)
  await expect(page.getByRole('heading', { name: 'Status modul' })).toHaveCount(0)
  await alur(page).getByRole('link', { name: /TNA/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Training Needs' })).toBeVisible()
  const teks = page.getByText('Reaktif: setiap gap adalah masalah')
  await expect(teks).toBeHidden()
  await page.getByText('Tentang halaman ini').first().click()
  await expect(teks).toBeVisible()
  await expect(page.getByRole('link', { name: 'Contoh wawancara' })).toBeVisible()
  await expect(page.getByText('2 kompetensi menunggu pengesahan HR')).toBeVisible() // status dari data tidak disembunyikan
})

test('390 px: menu, layar terkunci, dan dashboard tanpa gulir samping', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await masuk(page)
  for (const alamat of ['/dashboard', '/tna', '/modul/lim']) {
    await page.goto(alamat)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(Number(await page.evaluate('document.documentElement.scrollWidth'))).toBeLessThanOrEqual(390)
  }
  await page.getByRole('button', { name: 'Menu' }).click()
  await expect(alur(page).getByRole('link', { name: /Promotion/ })).toBeVisible()
})
