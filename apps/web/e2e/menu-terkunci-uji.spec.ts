import { test, expect, type Page } from '@playwright/test'
import { loginSebagai, type OpsiSesi, type Peran } from './support/sesi'
import { cocok, mockApi, responsData } from './support/api'
import { papanGapTna } from './support/tna-gap'
import { DASHBOARD_HR } from './support/dashboard'

// RV-1.31 (MoM UAT 23 Des butir 1, keputusan pengguna 31 Des: tampil terkunci). Dengan flag uji.menu_terkunci, menu di
// luar skrip uji (Permintaan & pengembangan, Learning Delivery, Library, Program & Course) tampil terkunci walau
// module.li dan module.ld menyala, karena keduanya dibutuhkan jalur lain di skrip (impor DACUM berlembar Modul, nilai EM).
// Spek: docs/designs/rv-1-31-menu-terkunci-uji.md.
const DASAR = { 'ui.alur_modul': true, 'dashboard.main': true, 'tna.gap_board': true, 'module.li': true, 'module.ld': true, 'admin.tenant': true }

async function masuk(page: Page, peran: Peran, kunci: boolean, opsi: OpsiSesi = {}) {
  await mockApi(page, papanGapTna({ peran: 'hr' }).penangan)
  await mockApi(page, (r) => (cocok(r, 'GET /dashboard') ? responsData(DASHBOARD_HR) : undefined))
  await loginSebagai(page, peran, {
    submodules: ['dna', 'tna'], products: ['dna', 'tna', 'full_suite'], ...opsi,
    flags: { ...DASAR, 'uji.menu_terkunci': kunci, ...opsi.flags },
  })
}
const nav = (page: Page) => page.getByRole('navigation', { name: 'Navigasi utama' })

test('HR: Permintaan & pengembangan dan Learning Delivery tampil terkunci; layar terkunci menyebut uji', async ({ page }) => {
  await masuk(page, 'hr', true)
  await expect(nav(page).getByRole('link', { name: 'Permintaan & pengembangan (terkunci)' })).toBeVisible()
  await expect(nav(page).getByRole('link', { name: 'Learning Delivery (terkunci)' })).toBeVisible()
  await nav(page).getByRole('link', { name: 'Learning Delivery (terkunci)' }).click()
  await expect(page).toHaveURL(/\/modul\/ld$/)
  await expect(page.getByTestId('modul-terkunci')).toContainText('Tidak dipakai di uji ini')
  await expect(page.getByTestId('modul-terkunci')).not.toContainText('plan')
})

test('HR: alamat langsung ke menu terkunci dibelokkan ke layar terkunci', async ({ page }) => {
  await masuk(page, 'hr', true)
  await page.goto('/req')
  await expect(page).toHaveURL(/\/modul\/req$/)
  await expect(page.getByTestId('modul-terkunci')).toContainText('Tidak dipakai di uji ini')
})

test('Admin Organisasi: Library dan Program & Course tampil terkunci dan alamatnya dibelokkan', async ({ page }) => {
  await masuk(page, 'admin', true)
  await expect(nav(page).getByRole('link', { name: 'Library (terkunci)' })).toBeVisible()
  await expect(nav(page).getByRole('link', { name: 'Program & Course (terkunci)' })).toBeVisible()
  await nav(page).getByRole('link', { name: 'Program & Course (terkunci)' }).click()
  await expect(page).toHaveURL(/\/modul\/prog$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Program & Course' })).toBeVisible()
  await expect(page.getByTestId('modul-terkunci')).toContainText('Tidak dipakai di uji ini')
  await page.goto('/lib')
  await expect(page).toHaveURL(/\/modul\/lib$/)
})

test('flag mati: menu yang sama terbuka seperti biasa', async ({ page }) => {
  await masuk(page, 'hr', false)
  await expect(nav(page).getByRole('link', { name: 'Learning Delivery', exact: true })).toBeVisible()
  await expect(nav(page).getByRole('link', { name: /terkunci/ }).filter({ hasText: /Learning Delivery|Permintaan/ })).toHaveCount(0)
})
