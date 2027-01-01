import { test, expect, type Page, type Route } from '@playwright/test'

// PK-U3 Paket DACUM di Admin › Impor data & integrasi (docs/designs/pk-u3-paket-dacum.md bagian 8). API di-mock.
const FLAGS = { 'module.dna': true, 'module.tna': true, 'admin.tenant': true }
const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, json: body })
const count = (created: number, updated = 0, unchanged = 0) => ({ created, updated, unchanged })
const SUMMARY = { jobRole: 'baru', levels: count(3), jobFunctions: count(8), competencies: count(48), modules: count(48), items: 194, pendingApproval: 48 }
const PREVIEW = { jobRole: 'Service Delivery L1', isNewJobRole: true, summary: SUMMARY, errors: [], warnings: [{ sheet: 'Modul', row: 3, message: 'Modul ST-B1 juga dipakai jabatan Sales' }], sample: [{ code: 'ST-B1', name: 'Fondasi Layanan', programTier: 'basic', status: 'baru' }], canCommit: true }
const BATCH = { id: 'p-1', filename: 'paket.xlsx', status: 'uploaded', source: 'paket', createdAt: '', committedAt: null }
const XLSX = { name: 'paket.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from('PK') }

async function login(page: Page) {
  const user = { id: 'u-1', tenantId: 't-1', email: 'tenant_admin@demo.test', role: 'tenant_admin' }
  await page.route('**/api/auth/tenants', (r) => r.fulfill({ json: { data: [] } }))
  await page.route('**/api/auth/methods', (r) => r.fulfill({ json: { password: true, emailLink: true } }))
  await page.route('**/api/auth/login', (r) => r.fulfill({ json: { token: 't', user } }))
  await page.route('**/api/auth/me', (r) => r.fulfill({ json: { user } }))
  await page.route('**/api/me/access', (r) => r.fulfill({ json: { submodules: ['dna', 'tna'], flags: FLAGS } }))
  await page.route(/\/api\/(dna|tna)\//, (r) => r.fulfill({ json: { data: [] } }))
  await page.goto('/login')
  await page.getByLabel('Kode perusahaan').fill('demo')
  await page.getByLabel('Email').fill(user.email)
  await page.getByLabel('Kata sandi').fill(`pw-${Date.now()}`)
  await page.getByRole('button', { name: 'Masuk' }).click()
  await expect(page.getByRole('button', { name: 'Keluar' })).toBeVisible()
}

/** Mock rute Admin; `over(path, method)` boleh menjawab lebih dulu. */
async function mockAdmin(page: Page, { dacumPackage = true, over }: { dacumPackage?: boolean; over?: (r: Route, path: string, method: string) => Promise<void> | undefined } = {}) {
  const sent: string[] = []
  // Playwright mencegat dialog berkas sejak ada pendengarnya, tanpa menunggu pencegatan itu aktif. Pendengar yang baru
  // dipasang tepat sebelum tombolnya ditekan kadang terlambat, lalu test menunggu sampai batas waktunya.
  page.on('filechooser', () => {})
  await page.route('**/api/tenant-admin/**', (r) => {
    const method = r.request().method()
    const path = new URL(r.request().url()).pathname.replace(/^.*\/api\/tenant-admin/, '')
    sent.push(`${method} ${path}${new URL(r.request().url()).search}`)
    const custom = over && over(r, path, method)
    if (custom) return custom
    if (path === '/imports/summary') {
      return json(r, { data: { dacumPackage, competencyModel: [], performance: [], integrations: { elitementor: { status: 'belum_dikonfigurasi', organizationMapped: false, sso: false, webhookSync: false }, lms: { targets: [], gapExport: true } } } })
    }
    if (path === '/dacum-package' && method === 'POST') return json(r, { data: { batch: BATCH, preview: PREVIEW } }, 201)
    if (path === '/dacum-package/p-1/commit') return json(r, { data: { batch: { ...BATCH, status: 'committed' }, summary: SUMMARY } })
    return json(r, { error: { code: 'NOT_FOUND', message: 'tidak ada' } }, 404)
  })
  return sent
}
const openConfig = (page: Page) => page.getByRole('navigation', { name: 'Navigasi utama' }).getByRole('link', { name: 'Impor data & integrasi' }).click()

test('unggah Paket DACUM -> pratinjau (fokus ke judul) -> simpan, semua dengan keyboard', async ({ page }) => {
  const sent = await mockAdmin(page)
  await login(page)
  await openConfig(page)
  const panel = page.getByTestId('dacum-paket')
  await expect(panel.getByRole('heading', { name: 'Paket DACUM' })).toBeVisible()
  await expect(page.getByTestId('cfg-kamus')).toContainText('Unggah Paket DACUM di bawah')

  const upload = panel.getByRole('button', { name: 'Unggah Paket DACUM' })
  await upload.focus()
  const chooser = page.waitForEvent('filechooser')
  await page.keyboard.press('Enter')
  await (await chooser).setFiles(XLSX)

  const heading = page.getByRole('heading', { name: 'Pratinjau: Service Delivery L1' })
  await expect(heading).toBeFocused()
  const preview = page.getByTestId('dacum-pratinjau')
  await expect(preview).toContainText('Paket DACUM · paket.xlsx · jabatan baru')
  await expect(preview.getByRole('row', { name: /Kompetensi/ })).toContainText('48')
  await expect(preview).toContainText('194 butir K/S/A. 48 kompetensi akan menunggu Sahkan HR.')
  await expect(preview).toContainText('Lembar Modul baris 3: Modul ST-B1 juga dipakai jabatan Sales')
  await expect(preview.getByRole('button', { name: 'Unduh workbook' })).toHaveCount(0)

  await preview.getByRole('button', { name: 'Simpan paket' }).focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('status')).toHaveText('Paket DACUM tersimpan: 48 kompetensi, 48 modul. 48 kompetensi menunggu Sahkan HR di layar kamus.')
  await expect(preview).toBeHidden()
  expect(sent).toContain('POST /dacum-package?filename=paket.xlsx')
  expect(sent).toContain('POST /dacum-package/p-1/commit')
  expect(sent.filter((s) => s === 'GET /imports/summary')).toHaveLength(2)
})

test('paket bergalat: ringkasan galat dan Simpan nonaktif dengan alasan', async ({ page }) => {
  await mockAdmin(page, {
    over: (r, path, method) => (path === '/dacum-package' && method === 'POST'
      ? json(r, { data: { batch: BATCH, preview: { ...PREVIEW, canCommit: false, errors: [{ sheet: 'Kamus', row: 5, message: 'Job function nomor 9 tidak ada' }] } } }, 201)
      : undefined),
  })
  await login(page)
  await openConfig(page)
  await page.getByTestId('dacum-paket-berkas').setInputFiles(XLSX)
  const preview = page.getByTestId('dacum-pratinjau')
  await expect(preview.getByRole('alert')).toContainText('Lembar Kamus baris 5: Job function nomor 9 tidak ada')
  const save = preview.getByRole('button', { name: 'Simpan paket' })
  await expect(save).toBeDisabled()
  await expect(save).toHaveAttribute('aria-describedby', 'dpk-alasan')
  await expect(page.locator('#dpk-alasan')).toContainText('Simpan nonaktif karena paket masih punya galat')
})

test('Ubah DACUM mentah: jabatan wajib, status diperiksa, pratinjau hasil form ETA bisa diunduh', async ({ page }) => {
  let polls = 0
  const sent = await mockAdmin(page, {
    over: (r, path) => {
      if (path === '/dacum-package/convert') return json(r, { data: { id: 'job-1' } }, 202)
      if (path === '/dacum-package/convert/job-1') { polls += 1; return json(r, { data: polls < 2 ? { status: 'running', method: null } : { status: 'done', method: 'eta', batchId: 'p-2' } }) }
      if (path === '/dacum-package/p-2') return json(r, { data: { batch: { ...BATCH, id: 'p-2', filename: 'DACUM.xlsx', source: 'eta' }, preview: PREVIEW } })
      if (path === '/dacum-package/p-2/workbook.xlsx') return r.fulfill({ status: 200, body: Buffer.from('PK'), contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
      return undefined
    },
  })
  await page.clock.install()
  await login(page)
  await openConfig(page)
  const panel = page.getByTestId('dacum-paket')
  await panel.getByText('Ubah DACUM mentah').click()
  await panel.getByRole('button', { name: 'Pilih berkas DACUM' }).click()
  await expect(panel.getByRole('alert')).toContainText('Pilih atau ketik jabatan tujuan')
  await panel.getByLabel('Jabatan tujuan').fill('Service Delivery L1')
  await expect(panel.getByText('dikirim ke layanan AI (Amazon Bedrock)')).toBeVisible()
  const chooser = page.waitForEvent('filechooser')
  await panel.getByRole('button', { name: 'Pilih berkas DACUM' }).focus()
  await page.keyboard.press('Enter')
  await (await chooser).setFiles({ ...XLSX, name: 'DACUM.xlsx' })
  await expect(panel.getByRole('progressbar')).toBeVisible()
  await expect(panel.getByText('Mengubah DACUM (bisa beberapa menit)')).toBeVisible()
  await page.clock.runFor(3500)
  await expect(page.getByRole('heading', { name: 'Pratinjau: Service Delivery L1' })).toBeFocused()
  await expect(page.getByTestId('dacum-pratinjau')).toContainText('Dikenali sebagai form DACUM ETA · DACUM.xlsx')
  const download = page.waitForEvent('download')
  await page.getByTestId('dacum-pratinjau').getByRole('button', { name: 'Unduh workbook' }).click()
  expect((await download).suggestedFilename()).toBe('paket-dacum.xlsx')
  expect(sent).toContain('POST /dacum-package/convert?jobRole=Service%20Delivery%20L1&filename=DACUM.xlsx')
})

test('flag paket mati: panel tidak tampil', async ({ page }) => {
  await mockAdmin(page, { dacumPackage: false })
  await login(page)
  await openConfig(page)
  await expect(page.getByTestId('cfg-kamus')).toBeVisible()
  await expect(page.getByTestId('dacum-paket')).toHaveCount(0)
})

test('Ubah DACUM gagal: pesan galat tugas tampil di ringkasan galat', async ({ page }) => {
  await mockAdmin(page, {
    over: (r, path) => {
      if (path === '/dacum-package/convert') return json(r, { data: { id: 'job-2' } }, 202)
      if (path === '/dacum-package/convert/job-2') return json(r, { data: { status: 'failed', method: null, error: 'Format DACUM tidak dikenali. Pakai template Paket DACUM atau minta ETA mengaktifkan pengubah AI.' } })
      return undefined
    },
  })
  await login(page)
  await openConfig(page)
  const panel = page.getByTestId('dacum-paket')
  await panel.getByText('Ubah DACUM mentah').click()
  await panel.getByLabel('Jabatan tujuan').fill('Sales')
  await panel.getByTestId('dacum-mentah-berkas').setInputFiles({ ...XLSX, name: 'lain.xlsx' })
  await expect(panel.getByRole('alert')).toContainText('Format DACUM tidak dikenali')
  await expect(page.getByTestId('dacum-pratinjau')).toHaveCount(0)
})
