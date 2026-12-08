import { test, expect, type Page, type Route } from '@playwright/test'
import { DASHBOARD_HR } from './support/dashboard'

// B2: ganti tampilan memakai peran aktif di API (POST /auth/switch-role). Spek: docs/designs/b2-peran.md.
// Rute uji didaftarkan lewat localStorage (build VITE_UI_KIT=1), seperti e2e shell B0.
const ROLES = [
  { role: 'hr_admin', view: 'hr', label: 'HR / L&D' },
  { role: 'learner', view: 'karyawan', label: 'Karyawan (saya)' },
]
const ROUTES = [{ name: 'my', views: ['karyawan'] }, { name: 'dash', views: ['hr', 'atasan'] }]
const base = { id: 'u-1', tenantId: 't-1', email: 'hr@demo.test', roles: ['hr_admin', 'learner'], tenantName: 'Demo Organisasi' }

const bearer = (r: Route) => r.request().headers()['authorization'] ?? ''

async function setup(page: Page, { switchStatus = 200 }: { switchStatus?: number } = {}) {
  const calls: unknown[] = []
  await page.addInitScript((r) => localStorage.setItem('elgos.test-routes', JSON.stringify(r)), ROUTES)
  await page.route('**/api/auth/tenants', (r) => r.fulfill({ json: { data: [] } }))
  await page.route(/\/api\/auth\/methods(\?.*)?$/, (r) => r.fulfill({ json: { password: true, emailLink: true } }))
  await page.route('**/api/auth/login', (r) => r.fulfill({ json: { token: 'tok-hr', user: { ...base, role: 'hr_admin' } } }))
  await page.route('**/api/auth/me', (r) => r.fulfill({ json: { user: { ...base, role: bearer(r).includes('tok-karyawan') ? 'learner' : 'hr_admin' } } }))
  await page.route('**/api/me/access', (r) => {
    const asEmployee = bearer(r).includes('tok-karyawan')
    return r.fulfill({ json: { submodules: [], flags: {}, roles: ROLES, role: asEmployee ? 'learner' : 'hr_admin', view: asEmployee ? 'karyawan' : 'hr' } })
  })
  await page.route('**/api/auth/switch-role', async (r) => {
    calls.push({ body: r.request().postDataJSON(), auth: bearer(r) })
    if (switchStatus !== 200) return r.fulfill({ status: switchStatus, json: { error: { code: 'ROLE_VIEW_CHANGED', message: 'Tampilan sudah berganti di tab lain. Muat ulang halaman.' } } })
    return r.fulfill({ json: { token: 'tok-karyawan', user: { ...base, role: 'learner', view: 'karyawan' } } })
  })
  await page.goto('/login')
  await page.getByLabel('Kode perusahaan').fill('demo')
  await page.getByLabel('Email').fill('hr@demo.test')
  await page.getByLabel('Kata sandi').fill('x')
  await page.getByRole('button', { name: 'Masuk', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Keluar' })).toBeVisible()
  return calls
}

test('pemilih tampilan memanggil ganti peran di API; token baru dipakai; tampilan mengikuti peran aktif', async ({ page }) => {
  const calls = await setup(page)
  const views = page.getByRole('group', { name: 'Tampilan' })
  await expect(views.getByRole('button')).toHaveText(['HR / L&D', 'Karyawan (saya)'])
  await expect(views.getByRole('button', { name: 'HR / L&D' })).toHaveAttribute('aria-pressed', 'true')

  await views.getByRole('button', { name: 'Karyawan (saya)' }).click()
  await expect(page).toHaveURL(/\/uji\/my$/)
  await expect(page.getByTestId('identitas')).toContainText('Karyawan')
  expect(calls).toEqual([{ body: { role: 'learner' }, auth: 'Bearer tok-hr' }])

  // Muat ulang: tampilan aktif dibaca dari API (token karyawan), bukan dari pilihan di browser
  await page.reload()
  await expect(views.getByRole('button', { name: 'Karyawan (saya)' })).toHaveAttribute('aria-pressed', 'true')
})

test('tautan langsung ke layar HR dari tampilan karyawan mengganti peran aktif lewat API', async ({ page }) => {
  const calls = await setup(page)
  await page.getByRole('group', { name: 'Tampilan' }).getByRole('button', { name: 'Karyawan (saya)' }).click()
  await expect(page).toHaveURL(/\/uji\/my$/)
  await page.route('**/api/auth/switch-role', (r) => {
    calls.push({ body: r.request().postDataJSON(), auth: bearer(r) })
    return r.fulfill({ json: { token: 'tok-hr', user: { ...base, role: 'hr_admin', view: 'hr' } } })
  })
  await page.goto('/uji/dash')
  await expect(page.getByRole('group', { name: 'Tampilan' }).getByRole('button', { name: 'HR / L&D' })).toHaveAttribute('aria-pressed', 'true')
  expect(calls.at(-1)).toEqual({ body: { role: 'hr_admin' }, auth: 'Bearer tok-karyawan' })
})

test('ganti peran ditolak API: tampilan tidak berubah', async ({ page }) => {
  await setup(page, { switchStatus: 409 })
  const views = page.getByRole('group', { name: 'Tampilan' })
  await views.getByRole('button', { name: 'Karyawan (saya)' }).click()
  await expect(views.getByRole('button', { name: 'HR / L&D' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page).toHaveURL(/\/uji\/dash$/)
})

// ---- poc30-pa: akun multi-peran dengan peran aktif yang berganti (mock API bersama untuk test A1/A6 di bawah) ----
interface MultiPeran {
  user: { id: string; email: string; roles: string[] }
  roles: { role: string; view: string; label: string; viewDefault?: boolean }[]
  start: string
  access?: Record<string, unknown>
  routes?: { name: string; views?: string[]; roles?: string[] }[]
}
async function masukMultiPeran(page: Page, o: MultiPeran) {
  const user = { tenantId: 't-1', tenantName: 'Demo Organisasi', ...o.user }
  const st = { active: o.start, switches: [] as string[], requests: [] as string[] }
  const viewOf = (role: string) => o.roles.find((r) => r.role === role)!.view
  if (o.routes) await page.addInitScript((r) => localStorage.setItem('elgos.test-routes', JSON.stringify(r)), o.routes)
  page.on('request', (req) => { if (req.url().includes('/api/')) st.requests.push(`${new URL(req.url()).pathname} ${req.headers()['authorization'] ?? ''}`) })
  await page.route('**/api/auth/tenants', (r) => r.fulfill({ json: { data: [] } }))
  await page.route(/\/api\/auth\/methods(\?.*)?$/, (r) => r.fulfill({ json: { password: true, emailLink: true } }))
  await page.route('**/api/auth/login', (r) => r.fulfill({ json: { token: `tok-${o.start}`, user: { ...user, role: o.start } } }))
  await page.route('**/api/auth/me', (r) => r.fulfill({ json: { user: { ...user, role: st.active } } }))
  await page.route('**/api/me/access', (r) => r.fulfill({ json: { submodules: [], flags: {}, ...o.access, roles: o.roles, role: st.active, view: viewOf(st.active) } }))
  await page.route('**/api/auth/switch-role', (r) => {
    st.active = (r.request().postDataJSON() as { role: string }).role
    st.switches.push(st.active)
    return r.fulfill({ json: { token: `tok-${st.active}`, user: { ...user, role: st.active, view: viewOf(st.active) } } })
  })
  await page.goto('/login')
  await page.getByLabel('Kode perusahaan').fill('demo')
  await page.getByLabel('Email').fill(user.email)
  await page.getByLabel('Kata sandi').fill('x')
  await page.getByRole('button', { name: 'Masuk', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Keluar' })).toBeVisible()
  return st
}
const KADIV_ROLES = [
  { role: 'learner', view: 'karyawan', label: 'Karyawan (saya)' },
  { role: 'pimpinan', view: 'atasan', label: 'Atasan' },
  { role: 'supervisor', view: 'atasan', label: 'Atasan', viewDefault: true },
]

// poc30-pa A1: akun Atasan + Pimpinan. API menandai peran bawaan tampilan (`viewDefault`); tombol Atasan harus mengaktifkan
// supervisor (bukan entri pertama, pimpinan) supaya Dashboard tim tidak 403. Urutan di mock sengaja seperti database lama.
test('A1: Karyawan (saya) → Atasan mengaktifkan peran bawaan tampilan (supervisor), bukan pimpinan', async ({ page }) => {
  const st = await masukMultiPeran(page, { user: { id: 'u-2', email: 'kadiv@demo.test', roles: ['learner', 'pimpinan', 'supervisor'] }, roles: KADIV_ROLES, start: 'learner', routes: ROUTES })
  const views = page.getByRole('group', { name: 'Tampilan' })
  await expect(views.getByRole('button')).toHaveText(['Karyawan (saya)', 'Atasan'])
  await views.getByRole('button', { name: 'Atasan' }).click()
  await expect(page).toHaveURL(/\/uji\/dash$/)
  expect(st.switches).toEqual(['supervisor'])
})

// poc30-pa A1 (review spek egm zoom-out #1): gerbang peran rute menilai peran aktif tampilan, bukan semua peran akun.
// Sesi yang aktif sebagai pimpinan (peran utama akun) tidak dibawa ke layar yang hanya menerima supervisor (403 di API).
test('A1: sesi aktif pimpinan di tampilan Atasan tidak membuka rute khusus supervisor', async ({ page }) => {
  await masukMultiPeran(page, {
    user: { id: 'u-3', email: 'kadiv@demo.test', roles: ['pimpinan', 'supervisor'] }, roles: KADIV_ROLES, start: 'pimpinan',
    routes: [{ name: 'my', views: ['karyawan'] }, { name: 'dash', views: ['atasan'], roles: ['supervisor'] }],
  })
  await expect(page.getByTestId('identitas')).toContainText('Atasan')
  await page.goto('/uji/dash')
  await expect(page.getByTestId('identitas')).toContainText('Atasan')
  await expect(page).not.toHaveURL(/\/uji\/dash$/)
})

// poc30-pa A1 (review diff readiness R4): tautan lintas tampilan yang ditolak gerbang tidak mengganti peran aktif.
test('A1: tautan ke layar khusus supervisor dari Karyawan tanpa peran itu: tetap di Karyawan, switch-role tidak dipanggil', async ({ page }) => {
  const st = await masukMultiPeran(page, {
    user: { id: 'u-5', email: 'pim@demo.test', roles: ['learner', 'pimpinan'] }, start: 'learner',
    roles: [{ role: 'learner', view: 'karyawan', label: 'Karyawan (saya)' }, { role: 'pimpinan', view: 'atasan', label: 'Atasan' }],
    routes: [{ name: 'my', views: ['karyawan'] }, { name: 'dash', views: ['atasan'], roles: ['supervisor'] }],
  })
  await expect(page).toHaveURL(/\/uji\/my$/)
  await page.goto('/uji/dash')
  await expect(page.getByTestId('identitas')).toContainText('Karyawan')
  expect(st.switches).toEqual([])
})

// poc30-pa A1 (review diff readiness S1, codebase-details #1): pindah tampilan tidak memasang ulang layar LAMA dengan token
// peran baru. Atasan di /dashboard → Karyawan (saya): tidak ada GET /dashboard dengan token learner (403 = gejala A1).
test('A1: Atasan di /dashboard → Karyawan (saya) tidak memanggil /dashboard dengan token learner', async ({ page }) => {
  await page.route(/\/api\/(dna|tna|my|employees)\//, (r) => r.fulfill({ json: { data: null } }))
  await page.route('**/api/dashboard', (r) => r.fulfill({ json: { data: { ...DASHBOARD_HR, scope: 'team' } } }))
  const st = await masukMultiPeran(page, {
    user: { id: 'u-6', email: 'kadiv@demo.test', roles: ['learner', 'pimpinan', 'supervisor'] }, roles: KADIV_ROLES, start: 'supervisor',
    access: { submodules: ['dna', 'tna'], products: ['full_suite'], flags: { 'module.dna': true, 'module.tna': true, 'dashboard.main': true, 'learner.home': true } },
  })
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect.poll(() => st.requests.filter((x) => x.startsWith('/api/dashboard ')).length).toBe(1)
  await page.getByRole('group', { name: 'Tampilan' }).getByRole('button', { name: 'Karyawan (saya)' }).click()
  await expect(page).toHaveURL(/\/my$/)
  await page.waitForTimeout(300)
  expect(st.switches).toEqual(['learner'])
  expect(st.requests.filter((x) => x.startsWith('/api/dashboard ') && x.endsWith('tok-learner'))).toEqual([])
})

// poc30-pa A6 (NFR-02): muat ulang halaman memanggil /me/access dan /auth/me serentak, bukan berurutan (satu RTT lebih cepat).
// /auth/me gagal tetap tidak mengeluarkan pengguna (galat profil ditelan seperti sebelumnya).
test('A6: muat ulang memanggil /me/access dan /auth/me serentak; /auth/me 500 tidak mengeluarkan pengguna', async ({ page }) => {
  await setup(page)
  let lepas: () => void = () => {}
  const tahan = new Promise<void>((ok) => { lepas = ok })
  let accessSelesai = false
  let meSaatAccessDitahan: boolean | null = null
  await page.route('**/api/me/access', async (r) => {
    await tahan
    accessSelesai = true
    return r.fulfill({ json: { submodules: [], flags: {}, roles: ROLES, role: 'hr_admin', view: 'hr' } })
  })
  await page.route('**/api/auth/me', (r) => {
    if (meSaatAccessDitahan === null) meSaatAccessDitahan = !accessSelesai
    lepas()
    return r.fulfill({ status: 500, json: { error: { code: 'ERROR', message: 'galat' } } })
  })
  setTimeout(() => lepas(), 3000) // pengaman: versi berurutan tetap selesai, lalu asersi di bawah gagal
  await page.reload()
  await expect(page.getByRole('button', { name: 'Keluar' })).toBeVisible()
  await expect(page).toHaveURL(/\/uji\/dash$/)
  expect(meSaatAccessDitahan).toBe(true)
})

// poc30-pa A1 (review spek egm zoom-out #5): HR + Atasan pindah tampilan di rute yang sama (/dashboard). Layar dipasang
// ulang untuk peran aktif baru sehingga data dimuat ulang dengan token baru, bukan angka HR yang basi. Muat ulang halaman
// memasang layar sekali saja (review code-review spec (c)2).
test('A1: HR → Atasan di /dashboard memuat ulang dashboard dengan token peran baru; muat ulang satu kali', async ({ page }) => {
  const dash: string[] = []
  let active = 'hr_admin'
  await page.route(/\/api\/(dna|tna)\//, (r) => r.fulfill({ json: { data: [] } }))
  await page.route('**/api/dashboard', (r) => {
    dash.push(bearer(r))
    return r.fulfill({ json: { data: { ...DASHBOARD_HR, scope: active === 'hr_admin' ? 'all' : 'team' } } })
  })
  const st = await masukMultiPeran(page, {
    user: { id: 'u-4', email: 'hrspv@demo.test', roles: ['hr_admin', 'supervisor'] }, start: 'hr_admin',
    roles: [{ role: 'hr_admin', view: 'hr', label: 'HR / L&D' }, { role: 'supervisor', view: 'atasan', label: 'Atasan' }, { role: 'learner', view: 'karyawan', label: 'Karyawan (saya)' }],
    access: { submodules: ['dna', 'tna'], products: ['full_suite'], flags: { 'module.dna': true, 'module.tna': true, 'dashboard.main': true } },
  })
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect.poll(() => dash).toEqual(['Bearer tok-hr_admin'])
  active = 'supervisor'
  await page.getByRole('group', { name: 'Tampilan' }).getByRole('button', { name: 'Atasan' }).click()
  await expect(page.getByTestId('identitas')).toContainText('Atasan')
  await expect.poll(() => dash).toEqual(['Bearer tok-hr_admin', 'Bearer tok-supervisor'])
  expect(st.switches).toEqual(['supervisor'])
  await page.reload()
  await expect.poll(() => dash.length).toBe(3)
  await page.waitForTimeout(300)
  expect(dash.length).toBe(3)
})
