import { test, expect, type Page } from '@playwright/test'
import { DASHBOARD_HR as HR_DATA } from './support/dashboard'

// B3 Dashboard utama (HR) dan Dashboard tim (atasan). Spek: docs/designs/b3-dashboard.md.
// Seam yang diuji: layar /dashboard lewat browser, dengan GET /api/dashboard di-mock.
const SUBMODULES = ['cca', 'dna', 'tna', 'ina']
const BASE_FLAGS: Record<string, boolean> = { 'module.dna': true, 'module.tna': true, 'dashboard.main': true }

interface Opts { role?: string; roles?: string[]; flags?: Record<string, boolean>; dashboard?: unknown; status?: number }

async function loginAs(page: Page, o: Opts = {}) {
  const role = o.role ?? 'hr_admin'
  const user = { id: 'u-1', tenantId: 't-1', email: `${role}@demo.test`, role, ...(o.roles ? { roles: o.roles } : {}) }
  await page.route('**/api/auth/tenants', (r) => r.fulfill({ json: { data: [] } }))
  // PK-16: form kata sandi hanya tampil bila API mengizinkan (dev/staging)
  await page.route('**/api/auth/methods', (r) => r.fulfill({ json: { password: true, emailLink: true } }))
  await page.route('**/api/auth/login', (r) => r.fulfill({ json: { token: 't', user } }))
  await page.route('**/api/auth/me', (r) => r.fulfill({ json: { user } }))
  await page.route('**/api/me/access', (r) => r.fulfill({ json: { submodules: SUBMODULES, products: ['dna', 'tna'], flags: { ...BASE_FLAGS, ...o.flags } } }))
  await page.route(/\/api\/(dna|tna)\//, (r) => r.fulfill({ json: { data: [] } }))
  await page.route('**/api/dashboard', (r) => (o.status
    ? r.fulfill({ status: o.status, json: { error: { code: 'X', message: 'Layanan sedang gangguan' } } })
    : r.fulfill({ json: { data: o.dashboard ?? HR_DATA } })))
  await page.goto('/login')
  await page.getByLabel('Kode perusahaan').fill('demo')
  await page.getByLabel('Email').fill(user.email)
  await page.getByLabel('Kata sandi').fill(`pw-${Date.now()}`)
  await page.getByRole('button', { name: 'Masuk' }).click()
  await expect(page.getByRole('button', { name: 'Keluar' })).toBeVisible()
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Navigasi utama' })

test('HR: mendarat di Dashboard utama dengan empat KPI', async ({ page }) => {
  await loginAs(page)
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard utama' })).toBeVisible()
  await expect(nav(page).getByRole('link').first()).toHaveText('Dashboard utama')
  const kpi = page.getByTestId('kpi')
  await expect(kpi).toHaveCount(4)
  await expect(kpi.nth(0)).toContainText('Pegawai dianalisis')
  await expect(kpi.nth(0)).toContainText('30')
  await expect(kpi.nth(0)).toContainText('dari 42 pegawai')
  await expect(kpi.nth(1)).toContainText('12')
  await expect(kpi.nth(1)).toContainText('dan 7 target KPI/OKR meleset')
  // RV-1.19 E5: nama kartu menyebut apa yang dihitung; "Kesepakatan AI–HR" dibaca sebagai ketepatan AI
  await expect(kpi.nth(2)).toContainText('Temuan AI disetujui HR')
  await expect(kpi.nth(2)).toContainText('88%')
  await expect(kpi.nth(2)).toContainText('tanpa diubah · target pilot ≥ 85% · bukan ukuran ketepatan AI')
  await expect(page.getByText('Kesepakatan AI–HR')).toHaveCount(0)
  await expect(kpi.nth(3)).toContainText('9 hari')
  await expect(kpi.nth(3)).toContainText('median 14 sesi · target ≤ 14 hari')
})

const TEAM_DATA = {
  scope: 'team',
  people: 5,
  kpis: { employeesAnalyzed: 3, competencyGaps: 2, okrGaps: 1, aiHrAgreement: null, analysisDays: null },
  modules: [
    { no: 1, key: 'lna', active: true, parts: [{ key: 'cca', active: false }, { key: 'dna', active: true }, { key: 'tna', active: true }, { key: 'ina', active: false }] },
    { no: 4, key: 'lim', active: false },
    { no: 5, key: 'cp', active: false },
  ],
  pareto: { rows: [{ key: 'c1', label: 'Root Cause Analysis', people: 2, score: 3, share: 1, cumulativeShare: 1, hot: true }], total: 1, hotCount: 1 },
  actions: [{ key: 'interviews_open', count: 1 }],
}

test('atasan: Dashboard tim tanpa angka khusus HR', async ({ page }) => {
  await loginAs(page, { role: 'supervisor', dashboard: TEAM_DATA })
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard tim' })).toBeVisible()
  await expect(page.getByText('Ringkasan tim Anda. Hanya bawahan langsung yang dihitung.')).toBeVisible()
  const kpi = page.getByTestId('kpi')
  await expect(kpi).toHaveCount(2)
  await expect(kpi.nth(0)).toContainText('dari 5 pegawai')
  await expect(page.getByText(/Temuan AI disetujui HR|Kesepakatan AI–HR/)).toHaveCount(0)
})

test('multi-peran di tampilan Atasan: label ikut cakupan data dari API, bukan tampilan aktif', async ({ page }) => {
  // API menghitung dengan peran utama (hr_admin) sehingga mengirim scope 'all'; layar tidak boleh menyebutnya "tim"
  await page.addInitScript(() => { try { sessionStorage.setItem('elgos.view', 'atasan') } catch { /* abaikan */ } })
  await loginAs(page, { role: 'hr_admin', roles: ['hr_admin', 'supervisor'] })
  await page.goto('/dashboard')
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard utama' })).toBeVisible()
  await expect(page.getByTestId('kpi')).toHaveCount(4)
})

test('angka kosong: tanda – dengan alasannya', async ({ page }) => {
  await loginAs(page, {
    dashboard: {
      ...HR_DATA,
      kpis: { employeesAnalyzed: null, competencyGaps: null, okrGaps: 4, aiHrAgreement: { percent: null, approved: 0, reviewed: 0, targetPercent: 85 }, analysisDays: null },
    },
  })
  const kpi = page.getByTestId('kpi')
  await expect(kpi.nth(0)).toContainText('–')
  await expect(kpi.nth(0)).toContainText('Modul belum aktif')
  await expect(kpi.nth(1)).toContainText('–')
  await expect(kpi.nth(1)).toContainText('4 target KPI/OKR meleset')
  await expect(kpi.nth(2)).toContainText('–')
  await expect(kpi.nth(2)).toContainText('Belum ada temuan yang ditinjau HR')
  await expect(kpi.nth(3)).toContainText('–')
  await expect(kpi.nth(3)).toContainText('Belum ada sesi yang selesai ditinjau')
})

test('status modul: lima modul, status tertulis, Buka hanya ke layar yang bisa dibuka', async ({ page }) => {
  await loginAs(page)
  const mod = page.getByTestId('modul')
  await expect(mod).toHaveCount(5)
  await expect(mod.nth(0)).toContainText('Modul 1')
  await expect(mod.nth(0)).toContainText('Learning Needs Analysis')
  await expect(mod.nth(0)).toContainText('Aktif')
  // POC30 B7: LNA dengan angka memakai metrik pegawai dianalisis (kasus bagian-aktif diuji terpisah)
  await expect(mod.nth(0)).toContainText('30 dari 42 pegawai dianalisis')
  // Keterangan modul sama dengan mockup final (Main.dc.html, daftar modules); nama vendor tidak di-hardcode (K4)
  await expect(mod.nth(0)).toContainText('Core Competencies, Developmental, Training, dan Improvement Needs')
  await expect(mod.nth(1)).toContainText('Library modul, program, dan permintaan modul baru')
  await expect(mod.nth(2)).toContainText('Pelaksanaan lewat EliteMentor/LMS')
  await expect(mod.nth(3)).toContainText('Penutupan gap dan OKR')
  await expect(mod.nth(4)).toContainText('Kesiapan berbasis bukti')
  await expect(mod.nth(1)).toContainText('Learning Intervention')
  await expect(mod.nth(1)).toContainText('Belum aktif')
  await expect(mod.nth(1).getByRole('link', { name: /Buka/ })).toHaveCount(0)
  // Career & Promotion aktif di data, tetapi layarnya (B16) belum ada: tidak ada tombol Buka
  await expect(mod.nth(4)).toContainText('Aktif')
  await expect(mod.nth(4).getByRole('link', { name: /Buka/ })).toHaveCount(0)
  await mod.nth(0).getByRole('link', { name: 'Buka Learning Needs Analysis' }).click()
  await expect(page).toHaveURL(/\/m\/dna$/)
})

// POC30 B7 (D4): kartu status modul seragam; batang hanya dari data nyata (docs/designs/poc30-pb.md 3.7)
test('POC30 D4: batang LNA dari pegawai dianalisis, modul lain tanpa batang, tinggi kartu seragam, chip tanpa ikon', async ({ page }) => {
  await loginAs(page)
  const mod = page.getByTestId('modul')
  await expect(mod).toHaveCount(5)
  const bar = mod.nth(0).getByRole('progressbar', { name: 'Pegawai dianalisis' })
  await expect(bar).toHaveAttribute('aria-valuenow', '71')
  await expect(mod.nth(0)).toContainText('30 dari 42 pegawai dianalisis')
  // modul aktif lain: tanpa batang, kalimat jujur
  await expect(mod.nth(4).getByRole('progressbar')).toHaveCount(0)
  await expect(mod.nth(4)).toContainText('Metrik modul belum tersedia di dashboard')
  // belum aktif: tanpa batang
  await expect(mod.nth(1).getByRole('progressbar')).toHaveCount(0)
  await expect(mod.nth(1).getByTestId('modul-metrik')).toHaveText('Modul belum aktif')
  // chip status hanya teks (mockup tanpa ikon)
  await expect(mod.locator('.el-chip svg')).toHaveCount(0)
  // tinggi seragam dan baris metrik sejajar di dasar kartu
  const boxes = await mod.evaluateAll((els) => els.map((e) => {
    const r = e.getBoundingClientRect()
    const m = e.querySelector('[data-testid="modul-metrik"]')!.getBoundingClientRect()
    return { h: Math.round(r.height), gap: Math.round(r.bottom - m.bottom) }
  }))
  expect(new Set(boxes.map((b) => b.h)).size).toBe(1)
  expect(new Set(boxes.map((b) => b.gap)).size).toBe(1)
})

test('POC30 D4: LNA tanpa angka menampilkan bagian aktif tanpa batang', async ({ page }) => {
  await loginAs(page, { dashboard: { ...HR_DATA, kpis: { ...HR_DATA.kpis, employeesAnalyzed: null } } })
  const lna = page.getByTestId('modul').nth(0)
  await expect(lna.getByRole('progressbar')).toHaveCount(0)
  await expect(lna.getByTestId('modul-metrik')).toHaveText('DNA · TNA')
})

test('POC30 D4 review: LNA aktif tanpa angka dan tanpa bagian aktif tetap punya kalimat', async ({ page }) => {
  const modules = HR_DATA.modules.map((m) => (m.key === 'lna' ? { ...m, parts: m.parts!.map((x) => ({ ...x, active: false })) } : m))
  await loginAs(page, { dashboard: { ...HR_DATA, modules, kpis: { ...HR_DATA.kpis, employeesAnalyzed: null } } })
  await expect(page.getByTestId('modul').nth(0).getByTestId('modul-metrik')).toHaveText('Belum ada bagian modul yang aktif')
})

test('POC30 D4: pegawai dianalisis melebihi jumlah pegawai dijepit 100%', async ({ page }) => {
  await loginAs(page, { dashboard: { ...HR_DATA, people: 10, kpis: { ...HR_DATA.kpis, employeesAnalyzed: 12 } } })
  const lna = page.getByTestId('modul').nth(0)
  await expect(lna.getByRole('progressbar', { name: 'Pegawai dianalisis' })).toHaveAttribute('aria-valuenow', '100')
})

test('atasan: status modul hanya modul di menunya', async ({ page }) => {
  await loginAs(page, { role: 'supervisor', dashboard: TEAM_DATA })
  await expect(page.getByTestId('modul')).toHaveCount(3)
  await expect(page.getByTestId('modul').nth(1)).toContainText('Learning Impact Measurement')
})

test('Pareto: baris prioritas ditandai teks, bukan warna saja; kosong punya pesan', async ({ page }) => {
  await loginAs(page)
  const card = page.getByTestId('pareto')
  await expect(card.getByRole('heading', { name: 'Pareto 20/80: gap yang perlu diprioritaskan' })).toBeVisible()
  await expect(card).toContainText('2 dari 3 kebutuhan menyumbang sekitar 80% total. Mulai dari yang ditandai Prioritas.')
  const rows = card.getByTestId('pareto-baris')
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(0)).toContainText('Root Cause Analysis')
  await expect(rows.nth(0)).toContainText('9 orang · kum. 50%')
  await expect(rows.nth(0)).toContainText('Prioritas')
  await expect(rows.nth(2)).not.toContainText('Prioritas')
  await expect(rows.nth(0).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50')
})

test('P7 D2/D3: angka Pareto mono di kanan baris label; tombol Buka bervarian teks', async ({ page }) => {
  await loginAs(page)
  const row = page.getByTestId('pareto').getByTestId('pareto-baris').nth(0)
  const label = row.getByText('Root Cause Analysis')
  const num = row.getByText('9 orang · kum. 50%')
  const lb = (await label.boundingBox())!
  const nb = (await num.boundingBox())!
  expect(Math.abs(nb.y - lb.y)).toBeLessThan(12)
  expect(nb.x).toBeGreaterThan(lb.x + lb.width)
  await expect(page.getByTestId('modul').nth(0).getByRole('link', { name: 'Buka Learning Needs Analysis' })).toHaveClass(/el-btn--text/)
})

test('P3 D1: baris Pareto kompetensi menaut ke Detail gap bila papan gap terbuka', async ({ page }) => {
  await loginAs(page, { flags: { 'tna.gap_board': true } })
  const rows = page.getByTestId('pareto').getByTestId('pareto-baris')
  await expect(rows).toHaveCount(3)
  // P-C TD-1: asal=dash agar breadcrumb Detail gap kembali ke Dashboard utama
  await expect(rows.nth(0)).toHaveAttribute('href', '/tna/gap?kind=competency&competencyId=c1&asal=dash')
  // review 24 Nov: tanpa aria-label yang menimpa teks tautan; nama aksesibel dari isi yang terlihat (label di depan)
  await expect(rows.nth(0)).not.toHaveAttribute('aria-label', /.*/)
  // nama penuh dan berjangkar: label, chip, angka mono, lalu nilai progres (50); teks tambahan membuat test gagal
  await expect(rows.nth(0)).toHaveAccessibleName(/^Root Cause Analysis Prioritas 9 orang · kum\. 50% 50$/)
  // temuan tanpa kompetensi tidak punya detail gap
  await expect(rows.nth(2)).not.toHaveAttribute('href', /.*/)
  await rows.nth(1).focus()
  await expect(rows.nth(1)).toBeFocused()
})

test('P3 D1: tanpa flag papan gap baris Pareto bukan tautan', async ({ page }) => {
  await loginAs(page)
  await expect(page.getByTestId('pareto').getByRole('link')).toHaveCount(0)
})

test('Pareto kosong dan TNA tertutup', async ({ page }) => {
  await loginAs(page, { dashboard: { ...HR_DATA, pareto: { rows: [], total: 0, hotCount: 0 } } })
  await expect(page.getByTestId('pareto')).toContainText('Belum ada temuan pelatihan yang disetujui HR.')
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await loginAs(page, { dashboard: { ...HR_DATA, pareto: null } })
  await page.goto('/dashboard')
  await expect(page.getByTestId('pareto')).toContainText('Modul Training Needs belum aktif.')
})

test('kunci modul yang belum dikenal layar dilewati, halaman tetap tampil', async ({ page }) => {
  await loginAs(page, { dashboard: { ...HR_DATA, modules: [...HR_DATA.modules, { no: 6, key: 'baru', active: true }] } })
  await expect(page.getByTestId('modul')).toHaveCount(5)
  await expect(page.getByTestId('kpi')).toHaveCount(4)
})

test('Perlu tindakan: satu baris per butir, tombol hanya ke layar yang bisa dibuka', async ({ page }) => {
  await loginAs(page, { dashboard: { ...HR_DATA, actions: [...HR_DATA.actions.slice(0, 3), { key: 'non_training_findings', count: 2 }, HR_DATA.actions[3]] } })
  const card = page.getByTestId('tindakan')
  const rows = card.getByTestId('tindakan-baris')
  await expect(rows).toHaveCount(5)
  // Urutan mengikuti API (satu sumber, spek 3.5); antrean tinjauan memuat semua draf, bukan hanya hasil AI
  await expect(rows.nth(0)).toContainText('4 temuan menunggu tinjauan HR')
  await expect(rows.nth(1)).toContainText('2 wawancara akar masalah belum selesai')
  await expect(rows.nth(2)).toContainText('1 rencana belajar butuh modul baru')
  await expect(rows.nth(3)).toContainText('2 temuan Improvement Needs (di luar pelatihan)')
  await expect(rows.nth(4)).toContainText('3 kompetensi di kamus belum disetujui')
  await rows.nth(0).getByRole('link', { name: 'Tinjau' }).click()
  await expect(page).toHaveURL(/\/m\/tna\/review$/)
})

test('Perlu tindakan kosong', async ({ page }) => {
  await loginAs(page, { dashboard: { ...HR_DATA, actions: [] } })
  await expect(page.getByTestId('tindakan')).toContainText('Tidak ada yang menunggu tindakan.')
})

// RV-1.19 E6: pengingat menyebut ada tindakan baru, sedangkan "Perlu tindakan" menulis tidak ada (UAT 23 Des, U8-18)
const INA_ON = { 'module.ina': true, 'ina.dashboard': true, 'ina.workflow': true, 'ina.ai_verification': true }
const inaMe = (page: Page, me: Record<string, unknown>) => page.route('**/api/ina/**', (r) => r.fulfill({ json: { data: r.request().url().endsWith('/access/me') ? me : [] } }))

test('Perlu tindakan atasan: tindakan dan verifikasi Improvement Needs miliknya sama dengan pengingat', async ({ page }) => {
  await inaMe(page, { level: 'owner', assignedActions: 2, pendingVerifications: 1 })
  await loginAs(page, { role: 'supervisor', flags: INA_ON, dashboard: { ...TEAM_DATA, actions: [...TEAM_DATA.actions, { key: 'ina_assigned', count: 2 }, { key: 'ina_verifications', count: 1 }] } })
  const rows = page.getByTestId('tindakan').getByTestId('tindakan-baris')
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(1)).toContainText('2 tindakan perbaikan baru untuk Anda')
  await expect(rows.nth(1)).toContainText('Disetujui HR dan ditugaskan kepada Anda.')
  await expect(page.getByTestId('ina-tugas')).toContainText('2 tindakan perbaikan baru untuk Anda.')
  await expect(rows.nth(2)).toContainText('1 verifikasi tindakan perbaikan menunggu jawaban Anda')
  await expect(rows.nth(2).getByRole('link', { name: 'Buka' })).toHaveAttribute('href', '/ina/verifikasi')
  await expect(page.getByTestId('ina-pengingat')).toContainText('1 verifikasi tindakan perbaikan menunggu jawaban Anda.')
  await rows.nth(1).getByRole('link', { name: 'Buka tindakan' }).click()
  await expect(page).toHaveURL(/\/ina$/)
})

for (const [layar, width, height] of [['lebar', 1280, 900], ['ponsel', 390, 844]] as const) {
  test(`Layar ${layar}: tautan Pareto dan "Perlu tindakan" yang difokus tidak tertutup pengingat melayang`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await inaMe(page, { level: 'owner', assignedActions: 2, pendingVerifications: 1 })
    await loginAs(page, {
      role: 'supervisor', flags: { ...INA_ON, assistant: true, 'tna.gap_board': true },
      dashboard: { ...TEAM_DATA, pareto: HR_DATA.pareto, actions: [...TEAM_DATA.actions, { key: 'ina_assigned', count: 2 }, { key: 'ina_verifications', count: 1 }] },
    })
    await expect(page.getByTestId('ina-pengingat')).toBeVisible()
    const tautan = page.getByTestId('pareto').or(page.getByTestId('tindakan')).getByRole('link')
    await expect(tautan).toHaveCount(5)
    for (let i = 0; i < 5; i += 1) {
      // pengguna menggulir sampai tautan berikutnya ada di balik pengingat, lalu memindahkan fokus ke sana
      await tautan.nth(i).evaluate((el) => {
        const layarIni = el.ownerDocument.defaultView!
        layarIni.scrollBy(0, el.getBoundingClientRect().bottom + 40 - layarIni.innerHeight)
      })
      if (i) await page.keyboard.press('Tab')
      else await tautan.first().focus()
      await expect(tautan.nth(i)).toBeFocused()
      // elemen teratas di tepi atas dan bawah tautan adalah tautan itu sendiri, bukan pengingat atau tombol asisten
      expect(await tautan.nth(i).evaluate((el) => {
        const r = el.getBoundingClientRect()
        return [r.top + 2, r.bottom - 2].every((y) => el.contains(el.ownerDocument.elementFromPoint(r.x + r.width / 2, y)))
      }), `tautan ke-${i + 1}`).toBe(true)
    }
  })
}

test('Perlu tindakan HR: laporan penyelesaian atasan membuka daftar tindakan yang selesai', async ({ page }) => {
  await inaMe(page, { level: 'manage', assignedActions: 0, completedForHr: 3, pendingVerifications: 0 })
  await loginAs(page, { flags: INA_ON, dashboard: { ...HR_DATA, actions: [...HR_DATA.actions, { key: 'ina_completed', count: 3 }] } })
  const baris = page.getByTestId('tindakan').getByTestId('tindakan-baris').last()
  await expect(baris).toContainText('3 tindakan perbaikan diselesaikan atasan')
  await expect(baris).toContainText('Laporan penyelesaiannya belum dibuka HR.')
  await expect(page.getByTestId('ina-laporan')).toContainText('3 tindakan perbaikan diselesaikan atasan.')
  await baris.getByRole('link', { name: 'Lihat' }).click()
  await expect(page).toHaveURL(/\/ina\?selesai=1$/)
})

test('galat API tampil di halaman dengan pesannya', async ({ page }) => {
  await loginAs(page, { status: 503 })
  await expect(page.getByTestId('dash-galat')).toContainText('Dashboard tidak bisa dimuat. Layanan sedang gangguan')
  await expect(page.getByTestId('kpi')).toHaveCount(0)
})

test('flag dashboard.main mati: tetap Beranda lama dan /dashboard tidak bisa dibuka', async ({ page }) => {
  await loginAs(page, { flags: { 'dashboard.main': false } })
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByTestId('card-dna')).toBeVisible()
  await expect(nav(page).getByRole('link').first()).toHaveText('Beranda')
  await page.goto('/dashboard')
  await expect(page).toHaveURL(/\/$/)
})

test('pimpinan (tampilan Atasan, ditolak API) tetap di Beranda', async ({ page }) => {
  await loginAs(page, { role: 'pimpinan' })
  await expect(page).toHaveURL(/\/$/)
  await expect(nav(page).getByRole('link').first()).toHaveText('Beranda')
})

test('snapshot visual: Dashboard utama terang dan gelap', async ({ page }) => {
  await loginAs(page)
  await expect(page.getByTestId('tindakan-baris')).toHaveCount(4)
  await page.evaluate('document.fonts.ready.then(() => true)')
  // Baseline dibuat di sandbox lokal; antialiasing Chromium CI berbeda ±3% pada halaman padat teks ini
  // (angka mono Pareto, P7 D2). Ambang 4% sampai baseline dibuat ulang di CI.
  await expect(page).toHaveScreenshot('dashboard-hr-terang.png', { fullPage: true, maxDiffPixelRatio: 0.04 })
  await page.getByRole('button', { name: 'Mode gelap' }).click()
  await expect(page).toHaveScreenshot('dashboard-hr-gelap.png', { fullPage: true, maxDiffPixelRatio: 0.04 })
})
