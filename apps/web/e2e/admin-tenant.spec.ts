import { test, expect, type Page, type Route } from '@playwright/test'

// B11 Admin Tenant: pengguna & peran, jabatan & kamus, impor & integrasi. API di-mock.
// Spek: docs/designs/b11-admin-tenant.md. Peran tenant_admin dipetakan shell ke tampilan "Admin Tenant".
const FLAGS = { 'module.dna': true, 'module.tna': true, 'admin.tenant': true }
const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, json: body })

const USERS = [
  { id: 'u-1', name: 'Admin Satu', email: 'tenant_admin@demo.test', employeeId: null, role: 'tenant_admin', roleLabel: 'Admin Organisasi', jobRoleId: null, jobRoleName: null, careerLevelId: null, supervisorId: null, status: 'active', lastLoginAt: '2026-11-19T01:00:00Z', pendingLogin: false },
  { id: 'u-2', name: 'Karyawan A', email: 'a@demo.test', employeeId: 'E-1', role: 'learner', roleLabel: 'Karyawan', jobRoleId: 'j-1', jobRoleName: 'Engineer Service Delivery', careerLevelId: null, supervisorId: null, status: 'active', lastLoginAt: null, pendingLogin: true },
  { id: 'u-3', name: 'ETA', email: 'eta@demo.test', employeeId: null, role: 'eta_admin', roleLabel: 'Admin Platform', jobRoleId: null, jobRoleName: null, careerLevelId: null, supervisorId: null, status: 'active', lastLoginAt: '2026-11-18T01:00:00Z', pendingLogin: false },
]
const JOBS = [
  { id: 'j-1', name: 'Engineer Service Delivery', division: 'Operasi', description: null, levels: [], competencyCount: 12, employeeCount: 6, dictionary: 'tersedia', sources: ['dacum'], lastImport: { filename: 'DACUM_SD_v2.1.xlsx', at: '2026-11-18T03:00:00Z' } },
  { id: 'j-2', name: 'Sales', division: null, description: null, levels: [], competencyCount: 0, employeeCount: 0, dictionary: 'belum_tersedia', sources: [], lastImport: null },
]

async function login(page: Page, role = 'tenant_admin', flags: Record<string, boolean> = FLAGS) {
  const user = { id: 'u-1', tenantId: 't-1', email: `${role}@demo.test`, role }
  await page.route('**/api/auth/tenants', (r) => r.fulfill({ json: { data: [] } }))
  // PK-16: form kata sandi hanya tampil bila API mengizinkan (dev/staging)
  await page.route('**/api/auth/methods', (r) => r.fulfill({ json: { password: true, emailLink: true } }))
  await page.route('**/api/auth/login', (r) => r.fulfill({ json: { token: 't', user } }))
  await page.route('**/api/auth/me', (r) => r.fulfill({ json: { user } }))
  await page.route('**/api/me/access', (r) => r.fulfill({ json: { submodules: ['dna', 'tna'], flags } }))
  await page.route(/\/api\/(dna|tna)\//, (r) => r.fulfill({ json: { data: [] } }))
  await page.goto('/login')
  await page.getByLabel('Kode perusahaan').fill('demo')
  await page.getByLabel('Email').fill(user.email)
  await page.getByLabel('Kata sandi').fill(`pw-${Date.now()}`)
  await page.getByRole('button', { name: 'Masuk' }).click()
  await expect(page.getByRole('button', { name: 'Keluar' })).toBeVisible()
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Navigasi utama' })

test('Admin Tenant mendarat di Pengguna & peran; undang, kirim ulang, dan nonaktifkan', async ({ page }) => {
  let users = structuredClone(USERS)
  const sent: { method: string; path: string; body: unknown }[] = []
  await page.route('**/api/tenant-admin/**', (r) => {
    const method = r.request().method()
    const path = new URL(r.request().url()).pathname.replace(/^.*\/api\/tenant-admin/, '')
    if (method !== 'GET') sent.push({ method, path, body: r.request().postDataJSON() })
    if (path === '/users' && method === 'GET') return json(r, { data: users, meta: { total: users.length, sso: true } })
    if (path === '/roles') return json(r, { data: [{ key: 'learner', label: 'Karyawan' }, { key: 'supervisor', label: 'Atasan' }, { key: 'hr_admin', label: 'HR / L&D' }] })
    if (path === '/job-roles') return json(r, { data: JOBS })
    if (path === '/users' && method === 'POST') {
      const body = r.request().postDataJSON()
      const created = { ...USERS[1], id: 'u-9', ...body, roleLabel: 'Atasan', status: 'invited', jobRoleName: null }
      users = [...users, created]
      return json(r, { data: created, invited: true }, 201)
    }
    if (path === '/users/u-2/invite') return json(r, { data: { sent: true } }, 201)
    if (path === '/users/u-2' && method === 'PATCH') {
      users = users.map((u) => (u.id === 'u-2' ? { ...u, status: 'disabled' } : u))
      return json(r, { data: users[1] })
    }
    return json(r, { error: { code: 'NOT_FOUND', message: 'tidak ada' } }, 404)
  })
  await login(page)
  await expect(page).toHaveURL(/\/admin\/pengguna$/)
  await expect(nav(page).getByRole('link')).toHaveText(['Pengguna & peran', 'Jabatan & kamus kompetensi', 'Impor data & integrasi'])
  await expect(page.getByRole('heading', { level: 1, name: 'Pengguna & peran' })).toBeVisible()
  await expect(page.getByTestId('usr-jumlah')).toHaveText('3 pengguna')
  // P7 ADM-1/3/4/5: tanpa baris pil AdminNav; tombol undang berikon; email mono 12px; nama satu baris
  await expect(page.getByRole('navigation', { name: 'Layar Admin Organisasi' })).toHaveCount(0)
  await expect(page.getByTestId('usr-undang').locator('.el-icon')).toHaveCount(1)
  await expect(page.getByRole('cell', { name: 'a@demo.test', exact: true }).locator('.el-mono')).toHaveCSS('font-size', '12px')
  await expect(page.getByRole('row').filter({ hasText: 'Admin Satu' }).locator('b.adm__nowrap')).toHaveCSS('white-space', 'nowrap')
  await expect(page.getByText('SSO aktif')).toBeVisible()

  const row = (name: string) => page.getByRole('row').filter({ hasText: name })
  await expect(row('Karyawan A')).toContainText('Diundang')
  await expect(row('ETA')).toContainText('Dikelola ETA')
  await expect(row('Admin Satu').getByRole('button', { name: 'Nonaktifkan' })).toHaveCount(0) // akun sendiri

  // undang: validasi di layar, lalu kirim
  await page.getByTestId('usr-undang').click()
  await page.getByRole('button', { name: 'Kirim undangan' }).click()
  await expect(page.getByRole('alert')).toContainText('Isi nama pengguna')
  await page.getByLabel('Nama').fill('Atasan Baru')
  await page.getByLabel('Email kerja').fill('atasan.baru@demo.test')
  await page.getByLabel('Peran').selectOption('supervisor')
  await page.getByLabel('Jabatan').selectOption('j-1')
  await page.getByRole('button', { name: 'Kirim undangan' }).click()
  await expect(page.getByTestId('adm-info')).toContainText('Undangan dikirim ke atasan.baru@demo.test')
  // P7 ADM-2: note sukses hijau di dalam wilayah status
  await expect(page.getByTestId('adm-info')).toHaveClass(/el-note--success/)
  await expect(page.getByRole('status').getByTestId('adm-info')).toBeVisible()
  expect(sent[0]).toEqual({ method: 'POST', path: '/users', body: { name: 'Atasan Baru', email: 'atasan.baru@demo.test', role: 'supervisor', jobRoleId: 'j-1', employeeId: null } })

  await row('Karyawan A').getByRole('button', { name: 'Kirim ulang undangan' }).click()
  await expect(page.getByTestId('adm-info')).toHaveText('Undangan dikirim ulang ke a@demo.test.')
  await row('Karyawan A').getByRole('button', { name: 'Nonaktifkan' }).click()
  await expect(row('Karyawan A')).toContainText('Nonaktif')
  expect(sent.at(-1)).toEqual({ method: 'PATCH', path: '/users/u-2', body: { status: 'disabled' } })
})

test('Jabatan & kamus: daftar, nama kembar ditolak, lihat kamus', async ({ page }) => {
  await page.route('**/api/tenant-admin/**', (r) => {
    const method = r.request().method()
    const path = new URL(r.request().url()).pathname.replace(/^.*\/api\/tenant-admin/, '')
    if (path === '/job-roles' && method === 'GET') return json(r, { data: JOBS })
    if (path === '/job-roles' && method === 'POST') return json(r, { error: { code: 'DUPLICATE', message: 'Jabatan dengan nama ini sudah ada' } }, 409)
    if (path === '/job-roles/j-1/competencies') return json(r, { data: [{ id: 'c-1', name: 'Root Cause Analysis', kind: 'job', source: 'dacum' }] })
    return json(r, { data: [], meta: { total: 0, sso: false } })
  })
  await login(page)
  await nav(page).getByRole('link', { name: 'Jabatan & kamus kompetensi' }).click()
  const row = (name: string) => page.getByRole('row').filter({ hasText: name })
  // P-D JOB-1: kalimat mockup dari jabatan yang kamusnya tersedia
  await expect(page.locator('.adm__lead')).toHaveText('Setiap jabatan memiliki kamus kompetensi dan kurikulum Basic · Intermediate · Advanced sendiri. Saat ini baru Engineer Service Delivery yang tersedia.')
  await expect(row('Engineer Service Delivery')).toContainText('Tersedia')
  await expect(row('Engineer Service Delivery')).toContainText('DACUM · DACUM_SD_v2.1.xlsx')
  await expect(row('Sales')).toContainText('Belum tersedia')
  await expect(row('Sales').getByRole('button', { name: 'Lihat kamus' })).toHaveCount(0)
  // P7 JOB-2/JOB-3: jumlah "—" tanpa kamus, sumber kosong copy mockup
  await expect(row('Sales')).toContainText('Belum ada lokakarya DACUM')
  await expect(row('Sales').getByRole('cell', { name: '–' }).first()).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Layar Admin Organisasi' })).toHaveCount(0)

  await page.getByTestId('job-tambah').click()
  await page.getByLabel('Nama jabatan').fill('sales')
  await page.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByRole('alert')).toContainText('Jabatan dengan nama ini sudah ada')

  await page.getByRole('button', { name: 'Batal' }).click()
  await row('Engineer Service Delivery').getByRole('button', { name: 'Lihat kamus' }).click()
  await expect(page.getByTestId('job-kamus')).toContainText('Root Cause Analysis')
})

test('P-D JOB-1: banyak jabatan berkamus diurutkan, paling banyak tiga nama; tanpa jabatan berkamus kalimat tidak tampil', async ({ page }) => {
  const job = (id: string, name: string, dictionary: 'tersedia' | 'belum_tersedia') => ({ ...JOBS[0], id, name, dictionary })
  let data = [job('a', 'Teknisi', 'tersedia'), job('b', 'Analis Data', 'tersedia'), job('c', 'Sales', 'belum_tersedia'), job('d', 'Engineer Service Delivery', 'tersedia'), job('e', 'Penjualan Ritel', 'tersedia')]
  await page.route('**/api/tenant-admin/**', (r) => json(r, new URL(r.request().url()).pathname.endsWith('/job-roles') ? { data } : { data: [], meta: { total: 0, sso: false } }))
  await login(page)
  await nav(page).getByRole('link', { name: 'Jabatan & kamus kompetensi' }).click()
  await expect(page.locator('.adm__lead')).toContainText('Saat ini baru Analis Data, Engineer Service Delivery, Penjualan Ritel, dan 1 jabatan lain yang tersedia.')
  data = [job('c', 'Sales', 'belum_tersedia')]
  await page.reload()
  await expect(page.getByRole('row').filter({ hasText: 'Sales' })).toBeVisible()
  await expect(page.locator('.adm__lead')).toHaveText('Setiap jabatan memiliki kamus kompetensi dan kurikulum Basic · Intermediate · Advanced sendiri.')
})

// PK-U4 (UAT 11 Des, keputusan D4): semua impor di Admin, berurutan 1.1-6.2 dengan prasyarat
const STEPS = [
  { no: '1.1', key: 'dna_job_levels', area: 'dna', label: 'Jenjang & program', description: 'Jabatan beserta jenjangnya.', lastImport: { batchId: 'b-0', filename: 'jenjang.csv', uploadedAt: '2026-11-18T02:00:00Z', uploadedByName: 'Admin Satu', imported: 3 } },
  { no: '1.3', key: 'dna_competencies', area: 'dna', label: 'Kamus kompetensi', description: 'Kompetensi per jabatan.', lastImport: null },
  { no: '3.1', key: 'employees', area: 'tna', label: 'Data karyawan & posisi', description: 'Karyawan dan atasan.', lastImport: null },
  { no: '4.1', key: 'tna_performance', area: 'tna', label: 'Kinerja KPI/OKR/SLA', description: 'Target dan realisasi.', lastImport: null },
]
const CHOICES = { projects: [], programs: [], plans: [] }

test('Impor data & integrasi: urutan langkah, kamus per jabatan dengan sumber DACUM, ringkasan KPI, status integrasi', async ({ page }) => {
  const previews: unknown[] = []
  let invited = 0
  await page.route('**/api/tenant-admin/**', (r) => {
    const method = r.request().method()
    const path = new URL(r.request().url()).pathname.replace(/^.*\/api\/tenant-admin/, '')
    if (path === '/imports/summary') {
      return json(r, { data: {
        competencyModel: [
          { jobRoleId: 'j-1', jobRoleName: 'Engineer Service Delivery', competencyCount: 12, status: 'terimpor', lastImport: { batchId: 'b-1', filename: 'DACUM_SD_v2.1.xlsx', source: 'dacum', uploadedAt: '2026-11-18T03:00:00Z', uploadedByName: 'Admin Satu', imported: 12 } },
          { jobRoleId: 'j-2', jobRoleName: 'Sales', competencyCount: 0, status: 'belum', lastImport: null },
        ],
        performance: [{ period: '2026-Q4', records: 3, missed: 2, lastImport: { batchId: 'b-2', filename: 'okr_q4_2026.csv', source: 'berkas', uploadedAt: '2026-11-18T04:00:00Z', uploadedByName: null } },
          { period: '2026-Q3', records: 0, missed: 0, lastImport: null }],
        integrations: { elitementor: { status: 'terkonfigurasi', organizationMapped: true, sso: true, webhookSync: true }, lms: { targets: ['elitementor', 'moodle'], gapExport: true } },
        steps: STEPS,
      } })
    }
    if (path === '/imports/choices') return json(r, { data: CHOICES })
    if (path === '/invitations/pending' && method === 'POST') { invited += 1; return json(r, { data: { sent: 4 } }) }
    if (path === '/imports/tna/templates') {
      return json(r, { data: [
        { key: 'employees', label: 'Data karyawan & posisi', description: '', options: [], fields: [{ key: 'email', header: 'Email', required: true, oneOf: null, help: null, example: null }] },
        { key: 'tna_performance', label: 'Kinerja', description: '', options: [], fields: [{ key: 'target', header: 'Target', required: true, oneOf: null, help: null, example: null }] },
      ] })
    }
    if (path === '/imports/tna/tna_performance' && method === 'POST') {
      return json(r, { data: { id: 'b-8', kind: 'tna_performance', filename: 'kpi.csv', status: 'uploaded', rowCount: 1, headers: ['Target'], mapping: { target: 'Target' }, options: {}, result: null, createdAt: '', committedAt: null, createdByName: null } }, 201)
    }
    if (path === '/imports/tna/batches/b-8/preview') {
      previews.push(r.request().postDataJSON())
      // OB-4: ringkasan butir tercapai/belum dan status per baris
      return json(r, { data: { valid: 1, rejectedCount: 0, rejected: [], summary: '1 butir OKR untuk 1 karyawan: 0 tercapai, 1 belum tercapai.', sample: [{ row: 2, values: { target: 90 }, status: 'Belum tercapai' }] } })
    }
    if (path === '/imports/dna/templates') {
      return json(r, { data: [
        { key: 'dna_job_levels', label: 'Jenjang & program', description: '', options: [], fields: [{ key: 'jobRole', header: 'Job Role', required: true, oneOf: null, help: null, example: null }] },
        { key: 'dna_competencies', label: 'Kamus', description: '', options: [], fields: [{ key: 'name', header: 'Nama Kompetensi', required: true, oneOf: null, help: null, example: null }] },
      ] })
    }
    if (path === '/imports/dna/dna_competencies' && method === 'POST') {
      return json(r, { data: { id: 'b-9', kind: 'dna_competencies', filename: 'kamus-sales.csv', status: 'uploaded', rowCount: 2, headers: ['Nama Kompetensi'], mapping: { name: 'Nama Kompetensi' }, options: {}, result: null, createdAt: '', committedAt: null, createdByName: null } }, 201)
    }
    if (path === '/imports/dna/batches/b-9/preview') {
      previews.push(r.request().postDataJSON())
      return json(r, { data: { valid: 2, rejectedCount: 0, rejected: [], sample: [] } })
    }
    return json(r, { error: { code: 'NOT_FOUND', message: 'tidak ada' } }, 404)
  })
  await login(page)
  await nav(page).getByRole('link', { name: 'Impor data & integrasi' }).click()

  // urutan impor: satu daftar bernomor dengan status, tautan membuka lipatan langkahnya
  const urutan = page.getByTestId('cfg-urutan')
  await expect(urutan.getByRole('listitem')).toHaveText([/^1\.1 Jenjang & program\s*Terimpor$/, /^1\.3 Kamus kompetensi\s*Belum$/, /^3\.1 Data karyawan & posisi\s*Belum$/, /^4\.1 Kinerja KPI\/OKR\/SLA\s*Belum$/])
  await expect(page.getByTestId('langkah-dna_competencies')).toContainText('Prasyarat: Langkah 1.1 Jenjang & program sudah diimpor.')
  await expect(page.getByTestId('langkah-tna_performance')).toContainText('Prasyarat: Langkah 3.1 Data karyawan & posisi sudah diimpor.')
  await expect(page.getByTestId('langkah-dna_job_levels')).toContainText('Terimpor · 3 baris')
  await urutan.getByRole('link', { name: '1.3 Kamus kompetensi' }).click()
  await expect(page).toHaveURL(/#impor-dna_competencies$/)
  await expect(page.locator('#impor-dna_competencies')).toHaveAttribute('open', '')
  await expect(page.getByRole('heading', { name: '1.3 Kamus kompetensi' })).toBeFocused()
  await page.locator('#impor-dna_competencies summary').click()

  const kamus = page.getByTestId('cfg-kamus')
  await expect(kamus).toContainText('DACUM · DACUM_SD_v2.1.xlsx')
  await expect(kamus).toContainText('Terimpor · 12 kompetensi')
  await expect(kamus).toContainText('Belum diimpor')
  // P-D CFG-4: chip sukses jumlah key result; belum tercapai pindah ke teks
  const kpiCard = page.getByTestId('cfg-kpi')
  await expect(kpiCard.locator('.el-chip', { hasText: '3 key result' })).toBeVisible()
  await expect(kpiCard).not.toContainText('3 target')
  await expect(kpiCard).toContainText('Berkas · okr_q4_2026.csv · 18 Nov 2026')
  await expect(kpiCard).toContainText('2 belum tercapai')
  // P-D CFG-1: tiap berkas di kotak berbingkai radius 12 dengan ikon dekoratif dan chip kanan (2 jabatan + 2 periode + 4 langkah)
  const files = page.locator('.adm__file')
  await expect(files).toHaveCount(8)
  await expect(kpiCard.locator('.el-chip', { hasText: '0 key result' })).toHaveClass(/el-chip--neutral/)
  await expect(kpiCard.locator('.el-chip', { hasText: '3 key result' })).toHaveClass(/el-chip--success/)
  await expect(files.first()).toHaveCSS('border-radius', '12px')
  await expect(files.first().locator('svg[aria-hidden="true"]')).toHaveCount(1)
  // P-D CFG-3: formulir impor dilipat di balik "Impor berkas"; tiap lipatan punya nama aksesibel berbeda
  await expect(page.getByLabel('Impor kamus untuk jabatan')).toBeHidden()
  await expect(page.getByLabel('Periode')).toBeHidden()
  const kamusFold = page.locator('#impor-dna_competencies summary')
  const kpiFold = page.locator('#impor-tna_performance summary')
  await expect(kamusFold).toHaveText(/^Impor berkas\s*Kamus kompetensi$/)
  await expect(kpiFold).toHaveText(/^Impor berkas\s*Kinerja KPI\/OKR\/SLA$/)
  await kamusFold.click()
  await expect(page.getByLabel('Impor kamus untuk jabatan')).toBeVisible()
  await kpiFold.click()
  await expect(page.getByTestId('cfg-integrasi')).toContainText('EliteMentor: Terkonfigurasi (SSO · sync-back)')
  await expect(page.getByTestId('cfg-integrasi')).not.toContainText('deep link')
  await expect(page.getByTestId('cfg-integrasi')).toContainText('EliteMentor, Moodle')

  // kompetensi inti tersedia sebagai pilihan jabatan
  await expect(page.getByLabel('Impor kamus untuk jabatan').locator('option')).toHaveText(['Engineer Service Delivery', 'Sales', 'Kompetensi inti (semua jabatan)'])
  await page.getByLabel('Impor kamus untuk jabatan').selectOption('j-2')
  const kamusStep = page.getByTestId('langkah-dna_competencies')
  // U-03: tombol "Pilih berkas" yang jelas; input asli tetap punya label untuk pembaca layar
  await expect(kamusStep.getByRole('button', { name: 'Pilih berkas Kamus kompetensi', exact: true })).toBeVisible()
  await expect(kamusStep.getByRole('button', { name: 'Unduh XLSX Kamus kompetensi', exact: true })).toBeVisible()
  await expect(kamusStep).toContainText('Belum ada berkas dipilih')
  const chooser = page.waitForEvent('filechooser')
  await kamusStep.getByRole('button', { name: 'Pilih berkas' }).click()
  await (await chooser).setFiles({ name: 'kamus-sales.csv', mimeType: 'text/csv', buffer: Buffer.from('Nama Kompetensi\nNegosiasi\nProspek\n') })
  await expect(page.getByTestId('impor-pemetaan-dna_competencies')).toContainText('kamus-sales.csv · 2 baris')
  // lipatan ditutup lalu dibuka lagi: alur impor yang sedang berjalan tidak hilang
  await kamusFold.click()
  await expect(page.getByTestId('impor-pemetaan-dna_competencies')).toBeHidden()
  await kamusFold.click()
  await expect(page.getByTestId('impor-pemetaan-dna_competencies')).toContainText('kamus-sales.csv · 2 baris')
  await kamusStep.getByRole('button', { name: 'Periksa' }).click()
  await expect(page.getByTestId('impor-pratinjau-dna_competencies')).toContainText('2 baris valid')
  await expect(kamusStep.getByRole('button', { name: 'Simpan 2 baris' })).toBeVisible()
  expect(previews[0]).toEqual({ mapping: { name: 'Nama Kompetensi' }, options: { jobRoleId: 'j-2', source: 'dacum' } })

  // sumber data kinerja dipilih admin, bukan ditetapkan layar
  const kpi = page.getByTestId('langkah-tna_performance')
  await page.getByLabel('Periode').fill('2026-Q4')
  await page.getByLabel('Sumber data kinerja').selectOption('hris')
  await kpi.getByLabel('Berkas (.xlsx atau .csv)').setInputFiles({ name: 'kpi.csv', mimeType: 'text/csv', buffer: Buffer.from('Target\nSLA\n') })
  await kpi.getByRole('button', { name: 'Periksa' }).click()
  await expect(page.getByTestId('impor-pratinjau-tna_performance')).toContainText('1 baris valid')
  await expect(page.getByTestId('impor-ringkasan-tna_performance')).toHaveText('1 butir OKR untuk 1 karyawan: 0 tercapai, 1 belum tercapai.')
  const contoh = page.getByTestId('impor-pratinjau-tna_performance').getByRole('table', { name: 'Contoh baris valid' })
  await expect(contoh.getByRole('columnheader', { name: 'Status' })).toBeVisible()
  await expect(contoh.getByRole('cell', { name: 'Belum tercapai' })).toBeVisible()
  expect(previews[1]).toEqual({ mapping: { target: 'Target' }, options: { period: '2026-Q4', source: 'hris' } })

  // undangan masuk pindah dari halaman HR ke kartu Karyawan
  await page.getByTestId('cfg-undangan').getByRole('button', { name: 'Kirim undangan masuk ke karyawan yang belum pernah masuk' }).click()
  await expect(page.getByTestId('cfg-undangan').getByRole('status')).toHaveText('Undangan masuk dikirim ke 4 karyawan.')
  expect(invited).toBe(1)
})

// R3-3 dipindah dari halaman DNA (PK-U4): skor kompetensi (dulu "Hasil DNA manual") dengan pemetaan kolom dan opsi pengisi kolom kosong
test('Impor data & integrasi: skor kompetensi karyawan dengan pemetaan kolom, unduh template, simpan (R3-3)', async ({ page }) => {
  let uploaded = ''; let previewBody: unknown = null; let commitBody: unknown = null; let summaries = 0
  const batch = { id: 'b1', kind: 'dna_results', filename: 'hasil-elgos.csv', rowCount: 3, options: {}, createdAt: '2026-11-13T10:00:00Z', createdByName: 'HR' }
  await page.route('**/api/tenant-admin/**', async (r) => {
    const method = r.request().method()
    const url = new URL(r.request().url())
    const path = url.pathname.replace(/^.*\/api\/tenant-admin/, '')
    if (path === '/imports/summary') {
      summaries += 1
      return json(r, { data: { competencyModel: [], performance: [], integrations: { elitementor: { status: 'belum', organizationMapped: false, sso: false, webhookSync: false }, lms: { targets: [], gapExport: false } },
        steps: [{ no: '5.1', key: 'dna_results', area: 'dna', label: 'Skor kompetensi karyawan', description: 'Skor 0-4 per karyawan per kompetensi.', lastImport: null }] } })
    }
    if (path === '/imports/choices') return json(r, { data: CHOICES })
    if (path === '/imports/dna/templates') {
      return json(r, { data: [{ key: 'dna_results', label: 'Skor kompetensi karyawan', description: 'Skor 0-4 per karyawan per kompetensi.', options: [
        { key: 'assessor', label: 'Pewawancara (bila kolom kosong)', type: 'text' }, { key: 'assessedAt', label: 'Tanggal wawancara (bila kolom kosong)', type: 'date' }],
      fields: [
        { key: 'employeeId', header: 'ID Karyawan', required: false, oneOf: 'employee', help: null, example: 'E-1' },
        { key: 'email', header: 'Email', required: false, oneOf: 'employee', help: null, example: null },
        { key: 'competency', header: 'Kompetensi', required: false, oneOf: 'competency', help: null, example: null },
        { key: 'score', header: 'Skor', required: true, oneOf: null, help: 'Bilangan bulat 0-4.', example: 2 },
      ] }] })
    }
    if (path === '/imports/dna/templates/dna_results.xlsx') return r.fulfill({ body: Buffer.from('xlsx'), headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' } })
    if (path === '/imports/dna/dna_results' && method === 'POST') {
      uploaded = url.searchParams.get('filename') ?? ''
      expect(r.request().headers()['content-type']).toBe('application/octet-stream')
      return json(r, { data: { ...batch, status: 'uploaded', headers: ['NIK', 'Nama Kompetensi', 'Nilai'], mapping: { employeeId: 'NIK', email: null, competency: null, score: 'Nilai' }, result: null, committedAt: null } }, 201)
    }
    if (path === '/imports/dna/batches/b1/preview') {
      previewBody = r.request().postDataJSON()
      return json(r, { data: { valid: 2, rejectedCount: 1, rejected: [{ row: 4, reason: 'Kompetensi tidak ada di kamus kompetensi organisasi ini' }], sample: [{ row: 2, values: { employeeId: 'D-RINA', competency: 'Memahami kontrak proyek', score: 4 } }] } })
    }
    if (path === '/imports/dna/batches/b1/commit') {
      commitBody = r.request().postDataJSON()
      return json(r, { data: { ...batch, status: 'committed', headers: [], mapping: {}, result: { imported: 2, rejectedCount: 1, rejected: [] }, committedAt: '2026-11-13T10:01:00Z' } })
    }
    return json(r, { error: { code: 'NOT_FOUND', message: 'tidak ada' } }, 404)
  })
  await login(page)
  await page.goto('/admin/impor#impor-dna_results')
  const step = page.getByTestId('langkah-dna_results')
  await expect(page.locator('#impor-dna_results')).toHaveAttribute('open', '')
  await expect(step).toContainText('Prasyarat: Langkah kamus kompetensi dan data karyawan sudah diimpor.')
  const download = page.waitForEvent('download')
  await step.getByRole('button', { name: 'Unduh XLSX' }).click()
  expect((await download).suggestedFilename()).toBe('template-elgos-dna_results.xlsx')

  await step.getByLabel('Berkas (.xlsx atau .csv)').setInputFiles({ name: 'hasil-elgos.csv', mimeType: 'text/csv', buffer: Buffer.from('NIK,Nama Kompetensi,Nilai\nD-RINA,Memahami kontrak proyek,4\n') })
  const mapping = page.getByTestId('impor-pemetaan-dna_results')
  await expect(mapping).toContainText('hasil-elgos.csv · 3 baris')
  await expect(mapping.getByLabel('ID Karyawan')).toHaveValue('NIK')
  await mapping.getByLabel('Kompetensi').selectOption('Nama Kompetensi')
  await step.getByLabel('Pewawancara (bila kolom kosong)').fill('Tim ETA')
  await step.getByLabel('Tanggal wawancara (bila kolom kosong)').fill('2026-10-20')
  await step.getByRole('button', { name: 'Periksa' }).click()
  const preview = page.getByTestId('impor-pratinjau-dna_results')
  await expect(preview).toContainText('2 baris valid, 1 baris akan dilewati')
  await expect(preview).toContainText('Baris 4: Kompetensi tidak ada')
  await expect(preview).toContainText('Memahami kontrak proyek')
  const expected = { mapping: { employeeId: 'NIK', email: null, competency: 'Nama Kompetensi', score: 'Nilai' }, options: { assessor: 'Tim ETA', assessedAt: '2026-10-20' } }
  expect(previewBody).toEqual(expected)
  const before = summaries
  await step.getByRole('button', { name: 'Simpan 2 baris' }).click()
  await expect(step.getByRole('status')).toHaveText('2 baris disimpan dari hasil-elgos.csv, 1 baris dilewati.')
  expect(commitBody).toEqual(expected)
  expect(uploaded).toBe('hasil-elgos.csv')
  await expect(mapping).toHaveCount(0)
  await expect.poll(() => summaries).toBeGreaterThan(before)
})

// D4: skor dampak belajar diimpor di Admin; rencana pengukuran dipilih dari daftar (satu rencana langsung terpilih)
test('Impor data & integrasi: program 6.1 dan rencana pengukuran 6.2 dipilih dari daftar pilihan', async ({ page }) => {
  let previewBody: unknown = null
  await page.route('**/api/tenant-admin/**', (r) => {
    const method = r.request().method()
    const path = new URL(r.request().url()).pathname.replace(/^.*\/api\/tenant-admin/, '')
    if (path === '/imports/summary') {
      return json(r, { data: { competencyModel: [], performance: [], integrations: { elitementor: { status: 'belum', organizationMapped: false, sso: false, webhookSync: false }, lms: { targets: [], gapExport: false } },
        steps: [{ no: '6.1', key: 'cca_program_results', area: 'cca', label: 'Hasil program nilai korporasi', description: 'Hasil per karyawan.', lastImport: null },
          { no: '6.2', key: 'lim_measurements', area: 'lim', label: 'Skor dampak belajar', description: 'Skor per karyawan per kompetensi.', lastImport: null }] } })
    }
    if (path === '/imports/choices') return json(r, { data: { projects: [], programs: [{ key: 'pg-1', name: 'Elite Way' }, { key: 'pg-2', name: 'Elite Care' }], plans: [{ id: 'p-1', name: 'Pilot L1' }] } })
    if (path === '/imports/cca/templates') {
      return json(r, { data: [{ key: 'cca_program_results', label: 'Hasil program', description: '', options: [{ key: 'programKey', label: 'Program', type: 'text', required: true }], fields: [] }] })
    }
    if (path === '/imports/lim/templates') {
      return json(r, { data: [{ key: 'lim_measurements', label: 'Skor dampak belajar', description: '', options: [{ key: 'planId', label: 'Rencana pengukuran', type: 'lim_plan', required: true }],
        fields: [{ key: 'competencyName', header: 'Nama Kompetensi', required: true, oneOf: null, help: null, example: null }] }] })
    }
    if (path === '/imports/lim/lim_measurements' && method === 'POST') {
      return json(r, { data: { id: 'bt-1', kind: 'lim_measurements', filename: 'skor.csv', status: 'uploaded', rowCount: 1, headers: ['Nama Kompetensi'], mapping: { competencyName: 'Nama Kompetensi' }, options: {}, result: null, createdAt: '', committedAt: null, createdByName: null } }, 201)
    }
    if (path === '/imports/lim/batches/bt-1/preview') { previewBody = r.request().postDataJSON(); return json(r, { data: { valid: 1, rejectedCount: 0, rejected: [], sample: [] } }) }
    return json(r, { error: { code: 'NOT_FOUND', message: 'tidak ada' } }, 404)
  })
  await login(page)
  await page.goto('/admin/impor#impor-cca_program_results')
  // 6.1: program dipilih dari daftar program CCA (lebih dari satu = belum terpilih)
  const program = page.getByTestId('langkah-cca_program_results').getByLabel(/^Program/)
  await expect(program.locator('option')).toHaveText(['Pilih', 'Elite Way', 'Elite Care'])
  await expect(program).toHaveValue('')
  await page.goto('/admin/impor#impor-lim_measurements')
  const step = page.getByTestId('langkah-lim_measurements')
  await expect(step).toContainText('Rencana pengukuran dibuat HR lebih dulu di Impact Measurement.')
  await step.getByLabel('Berkas (.xlsx atau .csv)').setInputFiles({ name: 'skor.csv', mimeType: 'text/csv', buffer: Buffer.from('Nama Kompetensi\nRCA') })
  await expect(step.getByLabel(/Rencana pengukuran/)).toHaveValue('p-1')
  await step.getByRole('button', { name: 'Periksa' }).click()
  await expect.poll(() => (previewBody as { options?: unknown } | null)?.options).toEqual({ planId: 'p-1' })
})

test('flag admin.tenant mati: layar tidak bisa dibuka', async ({ page }) => {
  await login(page, 'tenant_admin', { ...FLAGS, 'admin.tenant': false })
  // menu B0 belum membaca meta.flag rute (lihat PR); penjaga rute yang menutup layar
  await expect(page).not.toHaveURL(/\/admin\/pengguna$/)
  await page.goto('/admin/pengguna')
  await expect(page).not.toHaveURL(/\/admin\/pengguna$/)
})

test('triase P7 ADM-1: Super Admin yang membuka layar admin lewat alamat mendapat tautan antar tiga layar; HR tidak lagi (interim dicabut 24 Nov)', async ({ page }) => {
  await page.route('**/api/tenant-admin/**', (r) => {
    const path = new URL(r.request().url()).pathname.replace(/^.*\/api\/tenant-admin/, '')
    if (path === '/users') return json(r, { data: USERS, meta: { total: USERS.length, sso: false } })
    if (path === '/roles') return json(r, { data: [] })
    if (path === '/job-roles') return json(r, { data: JOBS })
    return json(r, { error: { code: 'NOT_FOUND', message: 'tidak ada' } }, 404)
  })
  await login(page, 'eta_admin')
  await expect(nav(page).getByRole('link', { name: 'Pengguna & peran' })).toHaveCount(0)
  await page.goto('/admin/pengguna')
  const links = page.getByRole('navigation', { name: 'Layar Admin Organisasi' })
  await expect(links.getByRole('link')).toHaveText(['Pengguna & peran', 'Jabatan & kamus kompetensi', 'Impor data & integrasi'])
  await expect(links.getByRole('link', { name: 'Pengguna & peran' })).toHaveAttribute('aria-current', 'page')
  await links.getByRole('link', { name: 'Jabatan & kamus kompetensi' }).click()
  await expect(page).toHaveURL(/\/admin\/jabatan$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Jabatan & kamus kompetensi' })).toBeVisible()
  await expect(links.getByRole('link', { name: 'Jabatan & kamus kompetensi' })).toHaveAttribute('aria-current', 'page')
})

test('ADM-1 sesudah interim dicabut: HR yang membuka /admin/pengguna lewat alamat dialihkan', async ({ page }) => {
  await login(page, 'hr_admin')
  await page.goto('/admin/pengguna')
  await expect(page).not.toHaveURL(/\/admin\/pengguna$/)
  await expect(page.getByRole('navigation', { name: 'Layar Admin Organisasi' })).toHaveCount(0)
})

// Paritas P8 (docs/designs/paritas-mockup/p8-keputusan-r1-r22.md)
test('P8 R3: status pengguna berupa chip terisi seperti mockup', async ({ page }) => {
  await page.route('**/api/tenant-admin/**', (r) => {
    const path = new URL(r.request().url()).pathname.replace(/^.*\/api\/tenant-admin/, '')
    if (path === '/users') return json(r, { data: USERS, meta: { total: USERS.length, sso: true } })
    if (path === '/roles') return json(r, { data: [{ key: 'learner', label: 'Karyawan' }] })
    if (path === '/job-roles') return json(r, { data: JOBS })
    return json(r, { error: { code: 'NOT_FOUND', message: 'tidak ada' } }, 404)
  })
  await login(page)
  await expect(page.getByRole('row', { name: /Karyawan A/ }).locator('.el-chip--training')).toHaveText('Diundang')
  const baris = page.getByRole('row', { name: /Admin Satu/ })
  await expect(baris.locator('.el-chip--success')).toHaveText('Aktif')
  await expect(baris.locator('.el-status')).toHaveCount(0)
})

// RV-1.19 (docs/designs/rv-1-19-butir-kecil-impor-admin.md): butir kecil dari rapat dan simulasi UAT 23 Des
const langkah = (no: string, key: string, area: string, label: string, o: Record<string, unknown> = {}) => ({ no, key, area, label, description: '', lastImport: null, ...o })
const terimpor = { lastImport: { batchId: 'b-9', filename: 'berkas.xlsx', uploadedAt: '2026-12-23T07:00:00Z', uploadedByName: 'Admin Satu', imported: 3 } }
/** Layar impor dengan ringkasan tetap; `ringkasan()` dibaca ulang tiap permintaan supaya test bisa mengubahnya. */
async function bukaImpor(page: Page, ringkasan: () => { steps?: unknown[]; elitementor?: Record<string, unknown> }) {
  await page.route('**/api/tenant-admin/**', (r) => {
    const path = new URL(r.request().url()).pathname.replace(/^.*\/api\/tenant-admin/, '')
    if (path === '/imports/summary') {
      const { steps = [], elitementor = {} } = ringkasan()
      return json(r, { data: { competencyModel: [], performance: [], steps, integrations: {
        elitementor: { status: 'belum_dikonfigurasi', organizationMapped: false, lti: false, sso: false, webhookSync: false, ...elitementor }, lms: { targets: ['elitementor'], gapExport: false } } } })
    }
    if (path === '/imports/choices') return json(r, { data: CHOICES })
    const kinds = path.match(/^\/imports\/(\w+)\/templates$/)
    if (kinds) return json(r, { data: (ringkasan().steps as { key: string; area: string }[]).filter((s) => s.area === kinds[1]).map((s) => ({ key: s.key, label: s.key, description: '', options: [], fields: [] })) })
    return json(r, { error: { code: 'NOT_FOUND', message: 'tidak ada' } }, 404)
  })
  await login(page)
  await page.goto('/admin/impor')
}

test('RV-1.19 E1: data karyawan terlewat, kinerja dan skor sudah diimpor → peringatan di urutan impor dan di langkahnya', async ({ page }) => {
  let karyawan: Record<string, unknown> = { dataReady: false }
  await bukaImpor(page, () => ({ steps: [
    langkah('1.1', 'dna_job_levels', 'dna', 'Jenjang & program', { ...terimpor, dataReady: true }),
    langkah('1.3', 'dna_competencies', 'dna', 'Kamus kompetensi', { ...terimpor, dataReady: true }),
    langkah('3.1', 'employees', 'tna', 'Data karyawan & posisi', karyawan),
    langkah('4.1', 'tna_performance', 'tna', 'Kinerja KPI/OKR/SLA', terimpor),
    langkah('5.1', 'dna_results', 'dna', 'Skor kompetensi karyawan', terimpor),
  ] }))
  const urutan = page.getByTestId('cfg-urutan')
  await expect(urutan.getByRole('note')).toHaveText('Urutan terlewat. 3.1 Data karyawan & posisi belum diimpor, padahal 4.1 Kinerja KPI/OKR/SLA dan 5.1 Skor kompetensi karyawan sudah. Hasilnya bisa tidak tampil sampai langkah itu diimpor. Untuk 3.1, mengisi jabatan semua karyawan di Pengguna & peran juga cukup.')
  // sebelum memilih berkas, langkah yang prasyaratnya belum siap menulisnya; terbaca juga oleh pembaca layar di tombolnya
  await page.locator('#impor-dna_results summary').click()
  const skor = page.getByTestId('langkah-dna_results')
  await expect(skor.getByRole('note')).toHaveText('Belum diimpor: 3.1 Data karyawan & posisi. Impor langkah itu dulu. Bila dilewati, baris bisa ditolak, atau diterima tetapi hasilnya tidak tampil. Untuk 3.1, mengisi jabatan semua karyawan di Pengguna & peran juga cukup.')
  await expect(skor.getByRole('button', { name: 'Pilih berkas' })).toHaveAccessibleDescription(/^Prasyarat: Langkah 1\.3 .* sudah diimpor\. Belum diimpor: 3\.1 Data karyawan & posisi\./)
  // langkah yang terlewat sendiri tidak diperingatkan
  await page.locator('#impor-employees summary').click()
  await expect(page.getByTestId('langkah-employees').getByRole('button', { name: 'Pilih berkas' })).toHaveAccessibleDescription(/^Prasyarat: /)
  await expect(page.getByTestId('langkah-employees').getByRole('note')).toHaveCount(0)

  // sesudah 3.1 diimpor semua peringatan hilang
  karyawan = { ...terimpor, dataReady: false }
  await page.reload()
  await expect(urutan.getByRole('listitem').filter({ hasText: '3.1' })).toContainText('Terimpor')
  await expect(page.getByRole('note', { includeHidden: true })).toHaveCount(0)

  // data karyawan diisi tanpa impor (Pengguna & peran): bukan urutan yang terlewat
  karyawan = { dataReady: true }
  await page.reload()
  await expect(urutan.getByRole('listitem').filter({ hasText: '3.1' })).toContainText('Belum')
  await expect(page.getByRole('note', { includeHidden: true })).toHaveCount(0)
})

test('RV-1.19 E1: organisasi baru tidak dipenuhi peringatan; dua langkah terlewat mendapat satu kalimat masing-masing', async ({ page }) => {
  let sudah: Record<string, unknown> = {}
  let karyawan = [langkah('3.1', 'employees', 'tna', 'Data karyawan & posisi', { dataReady: false })]
  await bukaImpor(page, () => ({ steps: [
    langkah('1.3', 'dna_competencies', 'dna', 'Kamus kompetensi', { dataReady: false }),
    ...karyawan,
    langkah('5.1', 'dna_results', 'dna', 'Skor kompetensi karyawan', sudah),
  ] }))
  const urutan = page.getByTestId('cfg-urutan')
  await expect(urutan).toContainText('baris yang merujuk data yang belum ada di ELGOS ditolak saat diperiksa')
  await expect(page.getByRole('note')).toHaveCount(0)
  await page.locator('#impor-dna_results summary').click()
  await expect(page.getByTestId('langkah-dna_results').getByRole('note')).toContainText('Belum diimpor: 1.3 Kamus kompetensi dan 3.1 Data karyawan & posisi.')

  sudah = terimpor
  await page.reload()
  await expect(urutan.getByRole('note')).toHaveText('Urutan terlewat. 1.3 Kamus kompetensi belum diimpor, padahal 5.1 Skor kompetensi karyawan sudah. 3.1 Data karyawan & posisi belum diimpor, padahal 5.1 Skor kompetensi karyawan sudah. Hasilnya bisa tidak tampil sampai langkah itu diimpor. Untuk 3.1, mengisi jabatan semua karyawan di Pengguna & peran juga cukup.')

  // langkah yang tidak tampil bagi pengguna tidak diperingatkan, dan jabatan hanya disebut untuk langkah karyawan
  karyawan = []
  await page.reload()
  await expect(urutan.getByRole('note')).toHaveText('Urutan terlewat. 1.3 Kamus kompetensi belum diimpor, padahal 5.1 Skor kompetensi karyawan sudah. Hasilnya bisa tidak tampil sampai langkah itu diimpor.')
})

test('RV-1.19 E1: tanpa keterangan dataReady dari API tidak ada peringatan', async ({ page }) => {
  await bukaImpor(page, () => ({ steps: [
    langkah('3.1', 'employees', 'tna', 'Data karyawan & posisi'),
    langkah('4.1', 'tna_performance', 'tna', 'Kinerja KPI/OKR/SLA', terimpor),
  ] }))
  await expect(page.getByTestId('cfg-urutan').getByRole('listitem')).toHaveCount(2)
  await expect(page.getByRole('note', { includeHidden: true })).toHaveCount(0)
})

test('RV-1.19 E2: kartu 5 menyebut skor kompetensi, tidak lagi "DNA manual"', async ({ page }) => {
  await bukaImpor(page, () => ({ steps: [
    langkah('4.1', 'tna_performance', 'tna', 'Kinerja KPI/OKR/SLA'),
    langkah('5.1', 'dna_results', 'dna', 'Skor kompetensi karyawan', { description: 'Skor 0-4 per karyawan per kompetensi dari wawancara manual, dasar gap kompetensi. Bukan untuk data KPI atau OKR.' }),
  ] }))
  const kartu = page.getByTestId('cfg-hasil')
  await expect(kartu).toContainText('Skor kompetensi dari wawancara manual, status lulus program atau course, dan sertifikat karyawan.')
  await expect(kartu.getByRole('heading', { name: '5.1 Skor kompetensi karyawan' })).toBeVisible()
  await expect(kartu).toContainText('Bukan untuk data KPI atau OKR.')
  await expect(page.locator('body')).not.toContainText(/hasil DNA/i)
})

test('RV-1.19 E3: EliteMentor yang diluncurkan lewat LTI tidak lagi ditulis belum dikonfigurasi', async ({ page }) => {
  let elitementor: Record<string, unknown> = { status: 'terkonfigurasi', lti: true }
  await bukaImpor(page, () => ({ elitementor }))
  const kartu = page.getByTestId('cfg-integrasi')
  await expect(kartu).toContainText('EliteMentor: Terkonfigurasi (LTI)')
  await expect(kartu).not.toContainText('belum disambungkan')

  elitementor = { status: 'terkonfigurasi', organizationMapped: true, lti: true, sso: true, webhookSync: true }
  await page.reload()
  await expect(kartu).toContainText('EliteMentor: Terkonfigurasi (LTI · SSO · sync-back)')

  // tidak ada jalur sama sekali: keadaan lama tetap
  elitementor = {}
  await page.reload()
  await expect(kartu).toContainText('EliteMentor: Belum dikonfigurasi')
  await expect(kartu).toContainText('Perusahaan Anda belum disambungkan ke EliteMentor.')
})
