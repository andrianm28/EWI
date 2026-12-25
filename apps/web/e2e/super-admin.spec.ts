import { test, expect, type Page } from '@playwright/test'
import { loginSebagai } from './support/sesi'
import { mockApi, cocok } from './support/api'

// B12 konsol Super Admin. API di-mock. Spek: docs/designs/b12-super-admin.md (rencana web, butir e2e 1–6).
const ON = { 'platform.console': true }
const nav = (page: Page) => page.getByRole('navigation', { name: 'Navigasi utama' })

const TENANTS = [
  { id: 't-1', slug: 'pt-elitery', name: 'PT Elitery', status: 'active', adminEmail: 'admin@elitery.test', users: 42, activeModules: 3, createdAt: '2026-11-10T02:00:00Z' },
  { id: 't-2', slug: 'pt-tunggu', name: 'PT Tunggu', status: 'pending_admin', adminEmail: 'admin@tunggu.test', users: 1, activeModules: 0, createdAt: '2026-11-18T02:00:00Z' },
  { id: 't-3', slug: 'pt-beku', name: 'PT Beku', status: 'suspended', adminEmail: null, users: 0, activeModules: 0, createdAt: '2026-11-01T02:00:00Z' },
]
const MODULES = [
  { key: 'cca', name: 'Core Competencies', available: true, earlyAccess: true, entitled: true, flagOn: false, killSwitch: false, effective: false },
  { key: 'dna', name: 'Developmental Needs', available: true, earlyAccess: false, entitled: true, flagOn: true, killSwitch: true, effective: false },
  { key: 'tna', name: 'Training Needs', available: true, earlyAccess: false, entitled: true, flagOn: false, killSwitch: false, effective: false },
  { key: 'li', name: 'Learning Intervention', available: true, earlyAccess: false, entitled: false, flagOn: false, killSwitch: false, effective: false },
]
const SETTINGS = {
  editable: { sessionIdleMinutes: 30, aiHrAgreementTarget: 85 },
  display: { encryption: 'local', aiModel: { provider: 'bedrock', model: 'model-uji' }, ssoTenants: 0, idleEnforcedTenants: 1, idleEnforcement: 'per_tenant' },
  encryptionProvider: 'local',
}

async function konsol(page: Page) {
  let tenants = structuredClone(TENANTS)
  let modules = structuredClone(MODULES)
  let settings = structuredClone(SETTINGS)
  const sent: { method: string; path: string; body: unknown }[] = []
  await mockApi(page, (req) => {
    if (!req.path.startsWith('/platform/')) return undefined
    if (req.method !== 'GET') sent.push({ method: req.method, path: req.path, body: req.body })
    if (req.method === 'GET' && req.path === '/platform/tenants') {
      return { json: { data: { kpis: { tenants: tenants.length, activeTenants: 1, users: 43, modulesAvailable: 8 }, tenants } } }
    }
    if (req.method === 'POST' && req.path === '/platform/tenants') {
      const body = req.body as { name: string; adminEmail: string }
      const slug = body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
      if (req.query.get('dryRun') === '1') {
        return { json: { data: { slug, exists: tenants.some((t) => t.slug === slug), report: [{ step: 'tenant', status: 'dibuat', detail: slug }] } } }
      }
      const tenant = { id: 't-9', slug, name: body.name, status: 'pending_admin', adminEmail: body.adminEmail, users: 1, activeModules: 0, createdAt: '2026-11-23T02:00:00Z' }
      tenants = [tenant, ...tenants]
      return { status: 201, json: { data: { tenant: { id: tenant.id, slug, name: tenant.name, status: tenant.status }, slug, invitation: 'failed' } } }
    }
    if (cocok(req, 'POST /platform/tenants/:id/invite')) return { json: { data: { invitation: 'sent' } } }
    if (cocok(req, 'GET /platform/tenants/:id/modules')) return { json: { data: modules } }
    const m = cocok(req, 'PUT /platform/tenants/:id/modules/:key')
    if (m) {
      const enabled = (req.body as { enabled: boolean }).enabled
      modules = modules.map((x) => (x.key === m.key ? { ...x, flagOn: enabled, effective: enabled && x.entitled !== false && !x.killSwitch } : x))
      return { json: { data: modules.find((x) => x.key === m.key) } }
    }
    if (req.path === '/platform/settings' && req.method === 'GET') return { json: { data: settings } }
    if (req.path === '/platform/settings' && req.method === 'PUT') {
      const body = req.body as Record<string, number>
      if (body.sessionIdleMinutes !== undefined && (body.sessionIdleMinutes < 5 || body.sessionIdleMinutes > 480)) {
        return { status: 400, json: { error: { code: 'BAD_REQUEST', message: 'Batas waktu sesi (menit) harus bilangan bulat 5–480' } } }
      }
      settings = { ...settings, editable: { ...settings.editable, ...body } }
      return { json: { data: settings } }
    }
    if (req.path === '/platform/ai-quality') {
      return { json: { data: [
        { tenantId: 't-1', name: 'PT Elitery', reviewed: 40, approved: 36, agreement: 90, meetsTarget: true, enoughData: true, daily: [{ day: '2026-11-20', reviewed: 12, approved: 11, agreement: 91.7, enoughData: true }, { day: '2026-11-21', reviewed: 3, approved: 2, agreement: 66.7, enoughData: false }] },
        { tenantId: 't-2', name: 'PT Tunggu', reviewed: 4, approved: 3, agreement: 75, meetsTarget: null, enoughData: false, daily: [] },
      ] } }
    }
    if (req.path === '/platform/ai-cost') {
      return { json: { data: [{ tenantId: 't-1', name: 'PT Elitery', week: '2026-11-16', sessions: 12, calls: 80, tokensIn: 120000, tokensOut: 30000, costUsd: 1.25, costMissing: true }] } }
    }
    if (req.path === '/platform/log') {
      return { json: { data: [
        { id: '2', at: '2026-11-23T04:00:00Z', actorEmail: 'super@contoh.test', action: 'create', resource: 'consent.text', targetTenantName: null, meta: { version: 'uji-v2', legalStatus: 'draft', currentCode: 'uji-v2.1', replaces: 'uji-v1.1', warnings: [] } },
        { id: '1', at: '2026-11-23T03:00:00Z', actorEmail: 'super@contoh.test', action: 'update', resource: 'tenant.module', targetTenantName: 'PT Elitery', meta: { module: 'tna', enabled: true } },
      ] } }
    }
    if (req.path === '/platform/attempts') return { json: { data: [{ day: '2026-11-23', outcome: 'unknown_org', count: 12 }] } }
    return undefined
  })
  return { sent }
}

test('1. Super Admin mendarat di Tenant; KPI dan status tenant tampil sebagai teks', async ({ page }) => {
  await konsol(page)
  await loginSebagai(page, 'super', { flags: ON })
  await expect(page).toHaveURL(/\/tenants$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Organisasi' })).toBeVisible()
  await expect(page.getByTestId('kpi-tenant')).toContainText('3')
  await expect(page.getByText('43', { exact: true })).toBeVisible()
  const rows = page.getByRole('table', { name: 'Daftar organisasi' }).getByRole('row')
  await expect(rows.filter({ hasText: 'PT Elitery' })).toContainText('Aktif')
  await expect(rows.filter({ hasText: 'PT Tunggu' })).toContainText('Menunggu admin')
  await expect(rows.filter({ hasText: 'PT Beku' })).toContainText('Ditangguhkan')
  await expect(nav(page).getByRole('link')).toContainText(['Organisasi', 'Konfigurasi platform'])
  // P7 TEN-1/2/5
  await expect(page.getByText('Admin Platform mengelola organisasi klien: satu organisasi adalah satu perusahaan dengan datanya sendiri.')).toBeVisible()
  await expect(page.getByText('dari 3 organisasi terdaftar')).toBeVisible()
  await expect(page.getByText('seluruh organisasi')).toBeVisible()
  await expect(page.getByText('dapat diaktifkan per organisasi')).toBeVisible()
  await expect(rows.filter({ hasText: 'PT Elitery' })).toContainText(/\d+ \/ \d+/)
})

test('1b. Jawaban tenant berbentuk salah: layar memberi pesan galat, bukan halaman kosong', async ({ page }) => {
  // Bentuk asli (API lokal 24 Nov): { data: { kpis, tenants } }. Di sini data berupa array mentah.
  await mockApi(page, (req) => {
    if (req.method === 'GET' && req.path === '/platform/tenants') return { json: { data: TENANTS } }
    if (req.method === 'GET' && req.path === '/platform/settings') return { json: { data: SETTINGS } }
    return undefined
  })
  await loginSebagai(page, 'super', { flags: ON })
  await expect(page.getByRole('heading', { level: 1, name: 'Organisasi' })).toBeVisible()
  await expect(page.getByText('Data organisasi tidak bisa dibaca. Muat ulang halaman; bila masih gagal, hubungi tim ELGOS.')).toBeVisible()
})

test('1c. Panel Modul: jawaban modul berbentuk salah atau kosong diberi pesan', async ({ page }) => {
  let modules: unknown = { modules: MODULES }
  await mockApi(page, (req) => {
    if (req.method === 'GET' && req.path === '/platform/tenants') {
      return { json: { data: { kpis: { tenants: 1, activeTenants: 1, users: 42, modulesAvailable: 8 }, tenants: TENANTS.slice(0, 1) } } }
    }
    if (req.method === 'GET' && req.path === '/platform/settings') return { json: { data: SETTINGS } }
    if (cocok(req, 'GET /platform/tenants/:id/modules')) return { json: { data: modules } }
    return undefined
  })
  await loginSebagai(page, 'super', { flags: ON })
  // POC30 TEN-3: kartu modul selalu tampil untuk tenant terpilih (tanpa tombol Tutup); memilih ulang memuat ulang modul
  const panel = page.getByRole('region', { name: 'Modul untuk PT Elitery' })
  await expect(panel).toContainText('Data modul tidak bisa dibaca. Pilih organisasi lagi atau muat ulang halaman.')
  await expect(panel.getByRole('button', { name: 'Tutup' })).toHaveCount(0)
  modules = []
  await page.getByRole('button', { name: 'Modul', exact: true }).click()
  await expect(panel).toContainText('Belum ada modul untuk organisasi ini.')
})

test('1e. Panel Modul: baris memuat tampil, dan pindah tenant cepat tidak menampilkan modul tenant lain', async ({ page }) => {
  let lepasLambat: () => void = () => {}
  const lambat = new Promise<void>((r) => { lepasLambat = r })
  await mockApi(page, async (req) => {
    if (req.method === 'GET' && req.path === '/platform/tenants') {
      return { json: { data: { kpis: { tenants: 2, activeTenants: 1, users: 43, modulesAvailable: 8 }, tenants: TENANTS.slice(0, 2) } } }
    }
    if (req.method === 'GET' && req.path === '/platform/settings') return { json: { data: SETTINGS } }
    const m = cocok(req, 'GET /platform/tenants/:id/modules')
    if (m?.id === 't-1') { await lambat; return { json: { data: [MODULES[0]] } } }
    if (m?.id === 't-2') return { json: { data: [MODULES[2]] } }
    return undefined
  })
  await loginSebagai(page, 'super', { flags: ON })
  const rows = page.getByRole('table', { name: 'Daftar organisasi' }).getByRole('row')
  await rows.filter({ hasText: 'PT Elitery' }).getByRole('button', { name: 'Modul', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Modul untuk PT Elitery' })).toContainText('Memuat modul…')
  await rows.filter({ hasText: 'PT Tunggu' }).getByRole('button', { name: 'Modul', exact: true }).click()
  const panel = page.getByRole('region', { name: 'Modul untuk PT Tunggu' })
  await expect(panel).toContainText('Training Needs')
  lepasLambat()
  await page.waitForTimeout(300)
  await expect(panel).toContainText('Training Needs')
  await expect(panel).not.toContainText('Core Competencies')
})

test('1d. Shell Super Admin tidak meminta isi karyawan (GET /ina/access/me) walau tenant menyalakan INA', async ({ page }) => {
  const minta: string[] = []
  await konsol(page)
  await mockApi(page, (req) => {
    if (req.path.startsWith('/ina/')) { minta.push(`${req.method} ${req.path}`); return { status: 403, json: { error: { code: 'EMPLOYEE_CONTENT_PRIVATE', message: 'tidak' } } } }
    return undefined
  })
  await loginSebagai(page, 'super', { submodules: ['dna', 'tna', 'ina'], flags: { ...ON, 'ina.ai_verification': true } })
  await expect(page.getByTestId('kpi-tenant')).toBeVisible()
  await page.getByRole('link', { name: 'Konfigurasi platform' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Konfigurasi platform' })).toBeVisible()
  expect(minta).toEqual([])
})

test('2. Buat tenant: Periksa memberi slug, slug ganda diperingatkan, simpan, undangan gagal bisa dikirim ulang', async ({ page }) => {
  const { sent } = await konsol(page)
  await loginSebagai(page, 'super', { flags: ON })
  // POC30 TEN-3: formulir selalu tampil di kartu "Buat tenant baru" di bawah tabel
  await expect(page.getByRole('button', { name: 'Buat organisasi baru' })).toHaveCount(0)
  // P7 TEN-6
  await expect(page.getByLabel('Nama perusahaan')).toHaveAttribute('placeholder', 'PT Contoh Sejahtera')
  await expect(page.getByLabel('Email Admin Organisasi')).toHaveAttribute('placeholder', 'admin@contoh.co.id')
  await expect(page.getByText('Admin Organisasi menerima undangan dan menyiapkan pengguna, jabatan, dan data sendiri.')).toBeVisible()
  await page.getByLabel('Nama perusahaan').fill('PT Elitery')
  await page.getByLabel('Email Admin Organisasi').fill('admin@baru.test')
  await page.getByRole('button', { name: 'Periksa' }).click()
  await expect(page.getByTestId('slug-hasil')).toContainText('pt-elitery')
  await expect(page.getByTestId('slug-hasil')).toContainText('sudah dipakai')
  await page.getByLabel('Nama perusahaan').fill('PT Contoh Baru')
  await page.getByRole('button', { name: 'Periksa' }).click()
  await expect(page.getByTestId('slug-hasil')).toContainText('pt-contoh-baru')
  await page.getByRole('button', { name: 'Buat organisasi', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('email undangan gagal terkirim')
  await expect(page.getByRole('status').locator('.el-note--warning')).toBeVisible()
  // POC30 TEN-3: formulir yang selalu tampil dikosongkan setelah tenant dibuat
  await expect(page.getByLabel('Nama perusahaan')).toHaveValue('')
  await expect(page.getByLabel('Email Admin Organisasi')).toHaveValue('')
  await expect(page.getByTestId('slug-hasil')).toHaveCount(0)
  const row = page.getByRole('table', { name: 'Daftar organisasi' }).getByRole('row').filter({ hasText: 'PT Contoh Baru' })
  await expect(row).toContainText('Menunggu admin')
  await row.getByRole('button', { name: 'Kirim ulang undangan' }).click()
  await expect(page.getByRole('status')).toContainText('Undangan dikirim ulang')
  expect(sent.map((s) => `${s.method} ${s.path}`)).toEqual([
    'POST /platform/tenants', 'POST /platform/tenants', 'POST /platform/tenants', 'POST /platform/tenants/t-9/invite'])
})

test('3. Panel modul: nyalakan Training Needs; kill switch dan tanpa akses tampil sebagai teks', async ({ page }) => {
  const { sent } = await konsol(page)
  await loginSebagai(page, 'super', { flags: ON })
  // POC30 TEN-4: satu baris per modul (nama + chip Akses awal + teks kecil akses · status) dengan sakelar
  const panel = page.getByRole('region', { name: 'Modul untuk PT Elitery' })
  const baris = (nama: string) => panel.getByRole('listitem').filter({ hasText: nama })
  await expect(baris('Developmental Needs')).toContainText('Dimatikan darurat')
  await expect(baris('Learning Intervention')).toContainText('Belum berlangganan')
  await expect(baris('Core Competencies').locator('.el-chip--review')).toHaveText('Akses awal')
  await expect(panel.getByRole('checkbox')).toHaveCount(0)
  const tna = panel.getByRole('switch', { name: 'Aktifkan Training Needs' })
  await expect(tna).toHaveAttribute('aria-checked', 'false')
  await tna.click()
  await expect(tna).toHaveAttribute('aria-checked', 'true')
  await expect(baris('Training Needs')).toContainText('Aktif')
  expect(sent).toContainEqual({ method: 'PUT', path: '/platform/tenants/t-1/modules/tna', body: { enabled: true } })
})

test('4. Konfigurasi platform: menurunkan batas sesi meminta konfirmasi, galat rentang di ringkasan, 2FA tidak dipakai', async ({ page }) => {
  const { sent } = await konsol(page)
  await loginSebagai(page, 'super', { flags: ON })
  await nav(page).getByRole('link', { name: 'Konfigurasi platform' }).click()
  await expect(page).toHaveURL(/\/platform$/)
  await expect(page.getByText('Tidak dipakai (login lewat link email, PD-10)')).toBeVisible()
  await expect(page.getByText('30 menit tanpa aktivitas, di 1 organisasi')).toBeVisible()
  const idle = page.getByLabel('Batas waktu sesi (menit)')
  await idle.fill('3')
  await page.getByRole('button', { name: 'Simpan konfigurasi' }).click()
  await expect(page.getByRole('alert')).toContainText('5–480')
  expect(sent).toEqual([])
  await idle.fill('20')
  await page.getByRole('button', { name: 'Simpan konfigurasi' }).click()
  await expect(page.getByTestId('konfirmasi-sesi')).toContainText('berlaku untuk semua organisasi')
  await page.getByRole('button', { name: 'Ya, turunkan batas sesi' }).click()
  await expect(page.getByRole('status')).toContainText('Konfigurasi disimpan')
  expect(sent).toEqual([{ method: 'PUT', path: '/platform/settings', body: { sessionIdleMinutes: 20, aiHrAgreementTarget: 85 } }])
})

test('5. Kartu AI: data belum cukup untuk n < 10; unduh CSV biaya; log dan percobaan tampil', async ({ page }) => {
  await konsol(page)
  await page.route('**/api/platform/ai-cost?*format=csv*', (r) => r.fulfill({
    status: 200, headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="biaya-ai-mingguan.csv"' },
    body: 'minggu,tenant,sesi,panggilan,token_masuk,token_keluar,biaya_usd,biaya_belum_tercatat\r\n',
  }))
  await loginSebagai(page, 'super', { flags: ON })
  await page.goto('/platform')
  const quality = page.getByRole('table', { name: 'Kesepakatan AI–HR per organisasi' })
  await expect(quality.getByRole('row').filter({ hasText: 'PT Elitery' })).toContainText('Memenuhi target')
  await expect(quality.getByRole('row').filter({ hasText: 'PT Tunggu' })).toContainText('Data belum cukup (n < 10)')
  await quality.getByRole('row').filter({ hasText: 'PT Elitery' }).getByRole('button', { name: 'Per hari' }).click()
  const daily = page.getByRole('table', { name: 'Kesepakatan per hari PT Elitery' })
  await expect(daily.getByRole('row').filter({ hasText: '2026-11-21' })).toContainText('data belum cukup (n < 10)')
  await expect(page.getByRole('table', { name: 'Biaya token mingguan' })).toContainText('biaya belum tercatat')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Unduh CSV' }).click()
  expect((await download).suggestedFilename()).toBe('biaya-ai-mingguan.csv')
  await expect(page.getByRole('table', { name: 'Log audit platform' })).toContainText('PT Elitery')
  await expect(page.getByRole('table', { name: 'Log audit platform' })).toContainText('Teks persetujuan: uji-v2 diterbitkan')
  await expect(page.getByRole('table', { name: 'Percobaan masuk tanpa organisasi' })).toContainText('Organisasi tidak dikenal')
})

test('6. Flag mati: menu Tenant dan Konfigurasi tidak tampil, /tenants tidak bisa dibuka', async ({ page }) => {
  await konsol(page)
  await loginSebagai(page, 'super', { flags: { 'platform.console': false } })
  await expect(nav(page).getByRole('link', { name: 'Organisasi' })).toHaveCount(0)
  await expect(nav(page).getByRole('link', { name: 'Konfigurasi platform' })).toHaveCount(0)
  await page.goto('/tenants')
  await expect(page).not.toHaveURL(/\/tenants$/)
})

// Paritas P8 (docs/designs/paritas-mockup/p8-keputusan-r1-r22.md)
test('P8 R3: status tenant berupa chip terisi', async ({ page }) => {
  await konsol(page)
  await loginSebagai(page, 'super', { flags: ON })
  const rows = page.getByRole('table', { name: 'Daftar organisasi' }).getByRole('row')
  await expect(rows.filter({ hasText: 'PT Elitery' }).locator('.el-chip--success')).toHaveText('Aktif')
  await expect(rows.filter({ hasText: 'PT Beku' }).locator('.el-chip--review')).toHaveText('Ditangguhkan')
  await expect(page.getByRole('table', { name: 'Daftar organisasi' }).locator('.el-status')).toHaveCount(0)
})

test('P8 R18: kartu model AI memakai label produk dan chip kriteria pilot; ID penyedia hanya baris Super Admin', async ({ page }) => {
  await konsol(page)
  await loginSebagai(page, 'super', { flags: ON })
  await nav(page).getByRole('link', { name: 'Konfigurasi platform' }).click()
  const kartu = page.getByTestId('pf-model')
  await expect(kartu.getByRole('heading', { name: 'Model AI wawancara' })).toBeVisible()
  await expect(kartu).toContainText('Versi model dan skrip wawancara yang tersedia untuk organisasi.')
  await expect(kartu.locator('.el-chip').first()).toHaveText('ELGOS-AI (POC)')
  await expect(kartu.locator('.el-chip--review')).toHaveText('Kesepakatan AI–HR ≥ 85% (kriteria pilot)')
  await expect(kartu.getByTestId('pf-model-id')).toHaveText('ID penyedia (hanya Admin Platform): bedrock · model-uji')
})

test('Gap C8 (mockup super--tenants): kartu modul tampil untuk tenant pertama tanpa klik, dan berpindah ke tenant yang baru dibuat', async ({ page }) => {
  await konsol(page)
  await loginSebagai(page, 'super', { flags: ON })
  const first = page.getByRole('region', { name: 'Modul untuk PT Elitery' })
  await expect(first.getByRole('switch', { name: 'Aktifkan Training Needs' })).toBeVisible()
  await page.getByLabel('Nama perusahaan').fill('PT Contoh Baru')
  await page.getByLabel('Email Admin Organisasi').fill('admin@baru.test')
  await page.getByRole('button', { name: 'Periksa' }).click()
  await expect(page.getByTestId('slug-hasil')).toContainText('Slug tersedia')
  await page.getByRole('button', { name: 'Buat organisasi', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Modul untuk PT Contoh Baru' }).getByRole('switch', { name: 'Aktifkan Training Needs' })).toBeVisible()
})

test('POC30 TEN-3: dua kartu berdampingan di bawah tabel; tenant pertama terpilih; klik baris memilih tenant lain', async ({ page }) => {
  const { sent } = await konsol(page)
  await loginSebagai(page, 'super', { flags: ON })
  const table = page.getByRole('table', { name: 'Daftar organisasi' })
  const modul = page.getByRole('region', { name: 'Modul untuk PT Elitery' })
  const buat = page.getByRole('region', { name: 'Buat organisasi baru' })
  await expect(modul.getByRole('heading', { name: 'Modul untuk PT Elitery' })).toBeVisible()
  await expect(buat.getByRole('heading', { name: 'Buat organisasi baru' })).toBeVisible()
  await expect(buat.getByLabel('Nama perusahaan')).toBeVisible()
  // berdampingan dan di bawah tabel
  const [t, m, b] = await Promise.all([table.boundingBox(), modul.boundingBox(), buat.boundingBox()])
  expect(m!.y).toBeGreaterThan(t!.y + t!.height - 1)
  expect(Math.abs(m!.y - b!.y)).toBeLessThan(2)
  expect(b!.x).toBeGreaterThan(m!.x + m!.width - 1)
  await expect(table.locator('tr.is-selected')).toContainText('PT Elitery')
  // klik sel nama (bukan tombol) memilih tenant
  await table.getByRole('row').filter({ hasText: 'PT Tunggu' }).getByRole('cell').first().click()
  const kedua = page.getByRole('region', { name: 'Modul untuk PT Tunggu' })
  await expect(kedua.getByRole('switch', { name: 'Aktifkan Developmental Needs' })).toHaveAttribute('aria-checked', 'true')
  await expect(table.locator('tr.is-selected')).toContainText('PT Tunggu')
  expect(sent.filter((s) => s.method !== 'GET')).toEqual([])
})

test('POC30 TEN-4 review: sakelar tenant A lalu pindah ke tenant B sebelum jawaban; panel B tidak ditimpa modul A', async ({ page }) => {
  let lepas: () => void = () => {}
  const tahan = new Promise<void>((r) => { lepas = r })
  const put: string[] = []
  await mockApi(page, async (req) => {
    if (req.method === 'GET' && req.path === '/platform/tenants') {
      return { json: { data: { kpis: { tenants: 2, activeTenants: 1, users: 43, modulesAvailable: 8 }, tenants: TENANTS.slice(0, 2) } } }
    }
    if (req.method === 'GET' && req.path === '/platform/settings') return { json: { data: SETTINGS } }
    const g = cocok(req, 'GET /platform/tenants/:id/modules')
    if (g?.id === 't-1') return { json: { data: [MODULES[2]] } }
    if (g?.id === 't-2') return { json: { data: [{ ...MODULES[2], name: 'Training Needs B' }] } }
    const m = cocok(req, 'PUT /platform/tenants/:id/modules/:key')
    if (m) { put.push(m.id); await tahan; return { json: { data: { ...MODULES[2], flagOn: true, effective: true } } } }
    return undefined
  })
  await loginSebagai(page, 'super', { flags: ON })
  const a = page.getByRole('region', { name: 'Modul untuk PT Elitery' })
  const sw = a.getByRole('switch', { name: 'Aktifkan Training Needs' })
  await sw.focus()
  await page.keyboard.press('Space')
  // review self (B0 §4 pola `pending` UiSegmented): selama PUT sakelar aria-disabled, bukan disabled, sehingga fokus tidak hilang
  await expect(sw).toHaveAttribute('aria-disabled', 'true')
  await expect(sw).toBeFocused()
  await page.keyboard.press('Space')
  expect(put).toEqual(['t-1'])
  await page.getByRole('table', { name: 'Daftar organisasi' }).getByRole('row').filter({ hasText: 'PT Tunggu' }).getByRole('cell').first().click()
  const b = page.getByRole('region', { name: 'Modul untuk PT Tunggu' })
  await expect(b.getByRole('switch', { name: 'Aktifkan Training Needs B' })).toHaveAttribute('aria-checked', 'false')
  lepas()
  await page.waitForTimeout(300)
  await expect(b.getByRole('switch', { name: 'Aktifkan Training Needs B' })).toHaveAttribute('aria-checked', 'false')
  expect(put).toEqual(['t-1'])
})

// POC30 review egm (S2, S5, R7): galat PUT, tombol Modul terpilih, pengumuman tenant terpilih, tanpa daftar kosong saat galat
test('POC30 TEN-4 review: PUT gagal tidak mengubah sakelar dan menampilkan galat; Modul terpilih aria-pressed', async ({ page }) => {
  await mockApi(page, (req) => {
    if (req.method === 'GET' && req.path === '/platform/tenants') {
      return { json: { data: { kpis: { tenants: 2, activeTenants: 1, users: 43, modulesAvailable: 8 }, tenants: TENANTS.slice(0, 2) } } }
    }
    if (req.method === 'GET' && req.path === '/platform/settings') return { json: { data: SETTINGS } }
    if (cocok(req, 'GET /platform/tenants/:id/modules')) return { json: { data: MODULES } }
    if (cocok(req, 'PUT /platform/tenants/:id/modules/:key')) return { status: 500, json: { error: { code: 'X', message: 'Modul gagal diubah, coba lagi.' } } }
    return undefined
  })
  await loginSebagai(page, 'super', { flags: ON })
  const table = page.getByRole('table', { name: 'Daftar organisasi' })
  await expect(table.getByRole('row').filter({ hasText: 'PT Elitery' }).getByRole('button', { name: 'Modul' })).toHaveAttribute('aria-pressed', 'true')
  await expect(table.getByRole('row').filter({ hasText: 'PT Tunggu' }).getByRole('button', { name: 'Modul' })).toHaveAttribute('aria-pressed', 'false')
  // pengumuman tenant terpilih di wilayah live yang selalu ada
  await expect(page.getByTestId('tn-terpilih')).toHaveText('Modul untuk PT Elitery')
  const panel = page.getByRole('region', { name: 'Modul untuk PT Elitery' })
  const tna = panel.getByRole('switch', { name: 'Aktifkan Training Needs' })
  await expect(tna).toHaveAttribute('aria-checked', 'false')
  await tna.click()
  await expect(panel.locator('.el-note--critical')).toContainText('Modul gagal diubah, coba lagi.')
  await expect(tna).toHaveAttribute('aria-checked', 'false')
  await expect(tna).not.toHaveAttribute('aria-disabled', 'true')
  await table.getByRole('row').filter({ hasText: 'PT Tunggu' }).getByRole('button', { name: 'Modul' }).click()
  await expect(page.getByTestId('tn-terpilih')).toHaveText('Modul untuk PT Tunggu')
})

test('POC30 TEN-4 review: galat muat modul tanpa daftar kosong', async ({ page }) => {
  await mockApi(page, (req) => {
    if (req.method === 'GET' && req.path === '/platform/tenants') {
      return { json: { data: { kpis: { tenants: 1, activeTenants: 1, users: 42, modulesAvailable: 8 }, tenants: TENANTS.slice(0, 1) } } }
    }
    if (req.method === 'GET' && req.path === '/platform/settings') return { json: { data: SETTINGS } }
    if (cocok(req, 'GET /platform/tenants/:id/modules')) return { status: 500, json: { error: { code: 'X', message: 'Modul tidak bisa dimuat.' } } }
    return undefined
  })
  await loginSebagai(page, 'super', { flags: ON })
  const panel = page.getByRole('region', { name: 'Modul untuk PT Elitery' })
  await expect(panel).toContainText('Modul tidak bisa dimuat.')
  await expect(panel.getByRole('list')).toHaveCount(0)
})
