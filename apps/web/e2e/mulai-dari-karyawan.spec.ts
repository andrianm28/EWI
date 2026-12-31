import { test, expect, type Page } from '@playwright/test'
import { loginSebagai } from './support/sesi'
import { cocok, mockApi, responsData } from './support/api'
import { papanGapTna } from './support/tna-gap'
import { DASHBOARD_HR } from './support/dashboard'

// UAT 23 Des butir 8 dan 9: dashboard dan Training Needs dimulai dari karyawan (flag dashboard.people_first).
// Spek: docs/designs/ui-alur-modul.md bagian 6.
const WORKFORCE = { total: 42, competency: { gap: 12, above: 5, met: 15, incomplete: 10 }, interviews: { assigned: 20, completed: 14 } }
const BARIS = [
  { id: 'k1', name: 'Raka', jobRoleName: 'Service Delivery L1', status: 'gap', assessed: 4, required: 4, below: 2, above: 1, interviews: { assigned: 2, completed: 1 } },
  { id: 'k2', name: 'Laras', jobRoleName: 'Service Delivery L1', status: 'above', assessed: 4, required: 4, below: 0, above: 3, interviews: { assigned: 0, completed: 0 } },
  { id: 'k3', name: 'Bayu', jobRoleName: null, status: 'incomplete', assessed: 0, required: 0, below: 0, above: 0, interviews: { assigned: 0, completed: 0 } },
]

async function masuk(page: Page, flags: Record<string, boolean> = { 'dashboard.people_first': true }, dashboard: unknown = { ...DASHBOARD_HR, workforce: WORKFORCE }) {
  await mockApi(page, papanGapTna({ peran: 'hr' }).penangan)
  await mockApi(page, (r) => (cocok(r, 'GET /dashboard') ? responsData(dashboard) : undefined))
  await mockApi(page, (r) => (cocok(r, 'GET /tna/gaps/employees') ? responsData({ workforce: WORKFORCE, rows: BARIS }) : undefined))
  await loginSebagai(page, 'hr', { submodules: ['dna', 'tna'], products: ['dna', 'tna'], flags: { 'dashboard.main': true, 'tna.gap_board': true, ...flags } })
}

test('dashboard dimulai dari karyawan', async ({ page }) => {
  await masuk(page)
  const kpi = page.getByTestId('kpi-karyawan')
  await expect(kpi).toHaveText([/Total karyawan\s*42/, /Punya gap kompetensi\s*12\s*orang/, /Di atas target\s*5\s*orang/, /Wawancara selesai\s*14\s*dari 20 ditugaskan/])
  await expect(page.getByTestId('kpi').filter({ hasText: 'Pegawai dianalisis' })).toHaveCount(0) // kartu modul di bawahnya tetap punya metrik ini
  await kpi.nth(1).getByRole('link').click()
  await expect(page).toHaveURL(/\/tna\?tab=karyawan&status=gap$/)
  await expect(page.getByRole('table', { name: 'Karyawan' }).getByRole('row')).toHaveCount(2)
})

test('dashboard: sumber angka yang tertutup tidak tampil sebagai nol', async ({ page }) => {
  await masuk(page, undefined, { ...DASHBOARD_HR, workforce: { total: 42, competency: null, interviews: null } })
  await expect(page.getByTestId('kpi-karyawan').nth(1)).toContainText('Modul belum aktif')
  await expect(page.getByTestId('kpi-karyawan').nth(3)).toContainText('Modul belum aktif')
})

test('Training Needs: tab Karyawan jadi bawaan, bisa disaring menurut status', async ({ page }) => {
  await masuk(page)
  await page.goto('/tna')
  await expect(page.getByRole('tab', { name: 'Karyawan' })).toHaveAttribute('aria-selected', 'true')
  const tabel = page.getByRole('table', { name: 'Karyawan' })
  await expect(tabel.getByRole('row')).toHaveCount(4)
  await expect(tabel.getByRole('row', { name: /Raka/ })).toContainText('Punya gap')
  await expect(tabel.getByRole('row', { name: /Raka/ })).toContainText('1 dari 2')
  await page.getByRole('button', { name: 'Di atas target (5)' }).click()
  await expect(page).toHaveURL(/status=above/)
  await expect(tabel.getByRole('row')).toHaveCount(2)
  await expect(tabel).toContainText('Laras')
})

test('Training Needs: flag mati, tab dan permintaan API tidak berubah', async ({ page }) => {
  let diminta = 0
  page.on('request', (r) => { if (r.url().includes('/gaps/employees')) diminta += 1 })
  await masuk(page, {})
  await page.goto('/tna')
  await expect(page.getByRole('tab', { name: 'Ringkasan' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('tab', { name: 'Karyawan' })).toHaveCount(0)
  expect(diminta).toBe(0)
})

test('390 px: dashboard dan tab Karyawan tanpa gulir samping', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await masuk(page)
  for (const alamat of ['/dashboard', '/tna']) {
    await page.goto(alamat)
    await expect(page.getByTestId('kpi-karyawan').first()).toBeVisible()
    expect(Number(await page.evaluate('document.documentElement.scrollWidth'))).toBeLessThanOrEqual(390)
  }
})
