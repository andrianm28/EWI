import { test, expect, type Page, type Route } from '@playwright/test'
import { tanggalWib } from './support/tanggal'

// PK-U5 (keputusan D3, 11 Des): saran AI -> HR setujui + tenggat -> atasan langsung menerima (pengingat + email)
// -> atasan Mulai kerjakan / Tandai selesai dengan catatan + tautan bukti -> HR melihat penyelesaian. API di-mock.
// Spek: docs/designs/pk-u5-alur-improvement-needs.md.
const FLAGS = { 'module.dna': true, 'module.tna': true, 'module.ina': true, 'ina.dashboard': true, 'ina.workflow': true }
const KPIS = { total: 1, done: 0, process: 0, culture: 1, overdue: 0 }
const TENGGAT = tanggalWib(7)

const PENDING = {
  id: 'a-1', title: 'Kerja sama antar shift kurang', category: 'budaya', subLabel: null, ownerUserId: 'u-spv', ownerName: 'Dimas', ownerJobRoleName: 'Supervisor L1',
  sourceRef: null, dueDate: null, status: 'new', overdue: false, lastVerification: null, findingId: 'f-1', involvesIndividual: false,
  approvalStatus: 'pending', actionText: 'Bahas masalah ini dalam pertemuan tim dan sepakati cara kerja bersama.', isMine: false, completion: null,
  suggestion: { category: 'budaya', subLabel: null, action: 'Bahas masalah ini dalam pertemuan tim dan sepakati cara kerja bersama.', reason: 'Saran otomatis dari kata kunci judul temuan.', source: 'aturan' },
  approvedAt: null, notifiedAt: null, ownerEligible: true,
}
const SARAN_AI = { ...PENDING, actionText: 'Adakan sesi kesepakatan serah terima antar shift.', suggestion: { ...PENDING.suggestion, action: 'Adakan sesi kesepakatan serah terima antar shift.', reason: 'Masalah koordinasi tim.', source: 'ai' } }

async function login(page: Page, role: string) {
  const user = { id: role === 'supervisor' ? 'u-spv' : 'u-hr', tenantId: 't-1', email: `${role}@demo.test`, role }
  await page.route('**/api/auth/tenants', (r) => r.fulfill({ json: { data: [] } }))
  await page.route('**/api/auth/methods', (r) => r.fulfill({ json: { password: true, emailLink: true } }))
  await page.route('**/api/auth/login', (r) => r.fulfill({ json: { token: 't', user } }))
  await page.route('**/api/auth/me', (r) => r.fulfill({ json: { user } }))
  await page.route('**/api/me/access', (r) => r.fulfill({ json: { submodules: ['dna', 'tna', 'ina'], flags: FLAGS } }))
  await page.route(/\/api\/(dna|tna|dashboard)\//, (r) => r.fulfill({ json: { data: [] } }))
  await page.goto('/login')
  await page.getByLabel('Kode perusahaan').fill('demo')
  await page.getByLabel('Email').fill(user.email)
  await page.getByLabel('Kata sandi').fill(`pw-${Date.now()}`)
  await page.getByRole('button', { name: 'Masuk' }).click()
  await expect(page.getByRole('button', { name: 'Keluar' })).toBeVisible()
}
const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, json: body })
const pathOf = (r: Route) => new URL(r.request().url()).pathname.replace(/^.*\/api\/ina/, '')

test('HR: baris Perlu persetujuan, saran AI dimuat, tenggat wajib, Setujui dan kirim ke pemilik', async ({ page }) => {
  let action: Record<string, unknown> = structuredClone(PENDING)
  let approveBody: Record<string, unknown> | null = null
  await page.route('**/api/ina/**', async (r) => {
    const path = pathOf(r); const method = r.request().method()
    if (path === '/access/me') return json(r, { data: { level: 'manage', pendingVerifications: 0, assignedActions: 0 } })
    if (path === '/actions' && method === 'GET') return json(r, { data: [action], kpis: KPIS, meta: { level: 'manage', hiddenIndividual: 0, pending: action.approvalStatus === 'pending' ? 1 : 0 } })
    if (path === '/actions/a-1' && method === 'GET') return json(r, { data: { ...action, detail: null } })
    if (path === '/actions/a-1/suggestion') { action = structuredClone(SARAN_AI); return json(r, { data: action }) }
    if (path === '/actions/a-1/approve') {
      approveBody = r.request().postDataJSON()
      action = { ...action, approvalStatus: 'approved', dueDate: approveBody!.dueDate, notifiedAt: '2026-12-12T01:00:00Z' }
      return json(r, { data: action, notified: true })
    }
    if (path === '/owners') return json(r, { data: [{ id: 'u-spv', name: 'Dimas', jobRoleName: 'Supervisor L1', canOwn: true }, { id: 'u-k', name: 'Karyawan', jobRoleName: null, canOwn: false }] })
    if (path === '/access') return json(r, { data: [] })
    return json(r, { data: [] })
  })
  await login(page, 'hr_admin')
  await page.goto('/ina')
  const table = page.getByRole('table', { name: 'Tindakan perbaikan' })
  await expect(table.getByText('Perlu persetujuan')).toBeVisible()
  await expect(page.getByTestId('ina-menunggu')).toContainText('1 tindakan menunggu persetujuan')
  await table.getByRole('link', { name: 'Kerja sama antar shift kurang' }).click()
  const form = page.getByTestId('ina-form')
  await expect(form.getByRole('heading', { name: 'Setujui tindakan' })).toBeFocused()
  // saran aturan diganti saran AI begitu formulir terbuka
  await expect(form.getByTestId('ina-saran')).toContainText('Masalah koordinasi tim.')
  await expect(form.getByTestId('ina-saran')).toContainText('Saran AI')
  await expect(form.getByLabel('Tindakan', { exact: true })).toHaveValue('Adakan sesi kesepakatan serah terima antar shift.')
  // pemilik yang bukan Atasan/HR tidak ditawarkan
  await expect(form.getByLabel('Pemilik').locator('option', { hasText: 'Karyawan' })).toHaveCount(0)
  await form.getByRole('button', { name: 'Setujui dan kirim ke pemilik' }).click()
  const errs = form.getByRole('alert')
  await expect(errs).toBeFocused()
  await expect(errs.getByRole('link', { name: 'Isi tenggat penyelesaian.' })).toBeVisible()
  await expect(form.getByLabel('Tenggat')).toHaveAttribute('aria-invalid', 'true')
  await form.getByLabel('Tenggat').fill(TENGGAT)
  await form.getByRole('button', { name: 'Setujui dan kirim ke pemilik' }).click()
  await expect(page.getByTestId('ina-info')).toHaveText('Tindakan disetujui dan dikirim ke Dimas lewat email dan pengingat di aplikasi.')
  expect(approveBody).toEqual({ category: 'budaya', subLabel: null, actionText: 'Adakan sesi kesepakatan serah terima antar shift.', dueDate: TENGGAT, ownerUserId: 'u-spv' })
  await expect(table.getByText('Perlu persetujuan')).toHaveCount(0)
})

test('HR: email gagal terkirim memberi tombol Kirim ulang email', async ({ page }) => {
  let action: Record<string, unknown> = { ...structuredClone(SARAN_AI), suggestion: { ...SARAN_AI.suggestion } }
  let notified = 0
  await page.route('**/api/ina/**', async (r) => {
    const path = pathOf(r); const method = r.request().method()
    if (path === '/access/me') return json(r, { data: { level: 'manage', pendingVerifications: 0, assignedActions: 0 } })
    if (path === '/actions' && method === 'GET') return json(r, { data: [action], kpis: KPIS, meta: { level: 'manage', hiddenIndividual: 0, pending: 0 } })
    if (path === '/actions/a-1' && method === 'GET') return json(r, { data: { ...action, detail: null } })
    if (path === '/actions/a-1/approve') { action = { ...action, approvalStatus: 'approved', dueDate: TENGGAT }; return json(r, { data: action, notified: false }) }
    if (path === '/actions/a-1/notify') { notified += 1; action = { ...action, notifiedAt: '2026-12-12T01:00:00Z' }; return json(r, { data: action, notified: true }) }
    if (path === '/owners') return json(r, { data: [{ id: 'u-spv', name: 'Dimas', jobRoleName: null, canOwn: true }] })
    return json(r, { data: [] })
  })
  await login(page, 'hr_admin')
  await page.goto('/ina?ubah=a-1')
  const form = page.getByTestId('ina-form')
  await form.getByLabel('Tenggat').fill(TENGGAT)
  await form.getByRole('button', { name: 'Setujui dan kirim ke pemilik' }).click()
  await expect(page.getByTestId('ina-info')).toContainText('Email ke Dimas belum terkirim')
  await page.getByRole('button', { name: 'Kirim ulang email' }).click()
  await expect(page.getByTestId('ina-info')).toHaveText('Email terkirim ke Dimas.')
  expect(notified).toBe(1)
})

test('atasan: pengingat tindakan baru, Mulai kerjakan, Tandai selesai dengan catatan + tautan bukti', async ({ page }) => {
  let action: Record<string, unknown> = { ...structuredClone(SARAN_AI), approvalStatus: 'approved', dueDate: TENGGAT, isMine: true, suggestion: undefined }
  const bodies: unknown[] = []
  await page.route('**/api/ina/**', async (r) => {
    const path = pathOf(r); const method = r.request().method()
    if (path === '/access/me') return json(r, { data: { level: 'owner', pendingVerifications: 0, assignedActions: action.status === 'new' ? 1 : 0 } })
    if (path === '/actions' && method === 'GET') return json(r, { data: [action], kpis: KPIS, meta: { level: 'owner' } })
    if (path === '/actions/a-1/owner-status') {
      const body = r.request().postDataJSON(); bodies.push(body)
      action = body.status === 'done'
        ? { ...action, status: 'done', completion: { note: body.note, evidenceUrl: body.evidenceUrl, completedByName: 'Dimas', completedAt: '2026-12-12T02:00:00Z' } }
        : { ...action, status: body.status }
      return json(r, { data: action })
    }
    return json(r, { data: [] })
  })
  await login(page, 'supervisor')
  const pengingat = page.getByTestId('ina-tugas')
  await expect(pengingat).toContainText('1 tindakan perbaikan baru untuk Anda')
  await pengingat.getByRole('link', { name: 'Buka tindakan' }).click()
  await expect(page).toHaveURL(/\/ina$/)
  await expect(page.getByTestId('ina-tugas')).toHaveCount(0)
  await expect(page.getByText('Atasan melihat tindakan yang ditugaskan kepadanya')).toBeVisible()
  // U-16: baris milik sendiri bisa diklik
  await page.getByRole('table', { name: 'Tindakan perbaikan' }).getByRole('link', { name: 'Kerja sama antar shift kurang' }).click()
  const panel = page.getByTestId('ina-tindak')
  await expect(panel.getByRole('heading', { name: 'Tindak lanjut' })).toBeFocused()
  await expect(panel).toContainText('Adakan sesi kesepakatan serah terima antar shift.')
  await panel.getByRole('button', { name: 'Mulai kerjakan' }).click()
  await expect(page.getByTestId('ina-info')).toHaveText('Status "Kerja sama antar shift kurang" menjadi Berjalan.')
  await page.getByRole('table', { name: 'Tindakan perbaikan' }).getByRole('link', { name: 'Kerja sama antar shift kurang' }).click()
  await panel.getByRole('button', { name: 'Tandai selesai' }).click()
  await panel.getByRole('button', { name: 'Simpan penyelesaian' }).click()
  await expect(panel.getByRole('alert')).toBeFocused()
  await expect(panel.getByRole('alert').getByRole('link')).toHaveText(['Tulis catatan penyelesaian, minimal 10 karakter.', 'Isi tautan bukti yang diawali https:// atau http://.'])
  await panel.getByLabel('Catatan penyelesaian').fill('Sesi tim sudah dilakukan 12 Des, notulen terlampir.')
  await panel.getByLabel('Tautan bukti').fill('javascript:alert(1)')
  await panel.getByRole('button', { name: 'Simpan penyelesaian' }).click()
  await expect(panel.getByRole('alert').getByRole('link')).toHaveText(['Isi tautan bukti yang diawali https:// atau http://.'])
  await expect(panel.getByLabel('Tautan bukti')).toHaveAttribute('type', 'url')
  await panel.getByLabel('Tautan bukti').fill('https://drive.google.com/notulen')
  await panel.getByRole('button', { name: 'Simpan penyelesaian' }).click()
  await expect(page.getByTestId('ina-info')).toHaveText('Status "Kerja sama antar shift kurang" menjadi Selesai.')
  expect(bodies).toEqual([{ status: 'in_progress' }, { status: 'done', note: 'Sesi tim sudah dilakukan 12 Des, notulen terlampir.', evidenceUrl: 'https://drive.google.com/notulen' }])
  await expect(page.getByTestId('ina-tindak')).toHaveCount(0)
})

test('HR melihat penyelesaian: catatan, penyelesai, dan tautan bukti di tab baru', async ({ page }) => {
  const action = {
    ...structuredClone(SARAN_AI), approvalStatus: 'approved', dueDate: TENGGAT, status: 'done',
    completion: { note: 'Sesi tim sudah dilakukan.', evidenceUrl: 'https://drive.google.com/notulen', completedByName: 'Dimas', completedAt: '2026-12-12T02:00:00Z' },
  }
  await page.route('**/api/ina/**', async (r) => {
    const path = pathOf(r); const method = r.request().method()
    if (path === '/access/me') return json(r, { data: { level: 'manage', pendingVerifications: 0, assignedActions: 0 } })
    if (path === '/actions' && method === 'GET') return json(r, { data: [action], kpis: { ...KPIS, done: 1 }, meta: { level: 'manage', hiddenIndividual: 0, pending: 0 } })
    if (path === '/actions/a-1' && method === 'GET') return json(r, { data: { ...action, detail: null } })
    if (path === '/owners') return json(r, { data: [] })
    return json(r, { data: [] })
  })
  await login(page, 'hr_admin')
  await page.goto('/ina?ubah=a-1')
  const done = page.getByTestId('ina-penyelesaian')
  await expect(done).toContainText('Sesi tim sudah dilakukan.')
  await expect(done).toContainText('Dimas')
  await expect(done).toContainText('12 Des 2026')
  const link = done.getByRole('link', { name: /Buka tautan bukti/ })
  await expect(link).toHaveAttribute('href', 'https://drive.google.com/notulen')
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(link).toHaveAttribute('target', '_blank')
})

test('HR menerima laporan penyelesaian: pengingat Lihat, chip Baru selesai, ringkasan baca-saja menandai sudah dilihat', async ({ page }) => {
  // MoM final UAT 11 Des action item 4; spek docs/designs/mom-uat-final-15des.md bagian 1
  const selesai = {
    ...structuredClone(SARAN_AI), approvalStatus: 'approved', dueDate: TENGGAT, status: 'done', completionSeen: false,
    completion: { note: 'Sesi tim sudah dilakukan.', evidenceUrl: 'https://drive.google.com/notulen', completedByName: 'Dimas', completedAt: '2026-12-12T02:00:00Z' },
  }
  const lain = { ...structuredClone(SARAN_AI), id: 'a-2', title: 'Headset sering rusak', approvalStatus: 'approved', dueDate: TENGGAT, status: 'in_progress', completionSeen: true }
  let action: Record<string, unknown> = selesai
  let seenCalls = 0
  await page.route('**/api/ina/**', async (r) => {
    const path = pathOf(r); const method = r.request().method()
    if (path === '/access/me') return json(r, { data: { level: 'manage', pendingVerifications: 0, assignedActions: 0, completedForHr: action.completionSeen ? 0 : 1 } })
    if (path === '/actions' && method === 'GET') return json(r, { data: [action, lain], kpis: { ...KPIS, total: 2, done: 1 }, meta: { level: 'manage', hiddenIndividual: 0, pending: 0 } })
    if (path === '/actions/a-1' && method === 'GET') return json(r, { data: { ...action, detail: null } })
    if (path === '/actions/a-1/completion-seen' && method === 'POST') { seenCalls += 1; action = { ...action, completionSeen: true }; return json(r, { data: action }) }
    if (path === '/owners') return json(r, { data: [] })
    return json(r, { data: [] })
  })
  await login(page, 'hr_admin')
  const laporan = page.getByTestId('ina-laporan')
  await expect(laporan).toContainText('1 tindakan perbaikan diselesaikan atasan.')
  await laporan.getByRole('link', { name: 'Lihat' }).click()
  await expect(page).toHaveURL(/\/ina\?selesai=1/)
  await expect(page.getByTestId('ina-laporan')).toHaveCount(0)
  const table = page.getByRole('table', { name: 'Tindakan perbaikan' })
  // saringan Selesai: baris Berjalan tidak tampil
  await expect(table.getByRole('link', { name: 'Headset sering rusak' })).toHaveCount(0)
  await expect(table.getByText('Baru selesai')).toBeVisible()
  const row = table.getByRole('link', { name: 'Kerja sama antar shift kurang' })
  await row.click()
  const ringkasan = page.getByTestId('ina-ringkasan')
  await expect(ringkasan.getByRole('heading', { name: 'Ringkasan penyelesaian' })).toBeFocused()
  await expect(page.getByTestId('ina-form')).toHaveCount(0)
  await expect(ringkasan.getByRole('textbox')).toHaveCount(0)
  await expect(ringkasan.getByRole('button', { name: 'Simpan' })).toHaveCount(0)
  await expect(ringkasan).toContainText('Adakan sesi kesepakatan serah terima antar shift.')
  const done = ringkasan.getByTestId('ina-penyelesaian')
  await expect(done).toContainText('Sesi tim sudah dilakukan.')
  await expect(done).toContainText('Dimas')
  const link = done.getByRole('link', { name: /Buka tautan bukti/ })
  await expect(link).toHaveAttribute('target', '_blank')
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(table.getByText('Baru selesai')).toHaveCount(0)
  expect(seenCalls).toBe(1)
  await ringkasan.getByRole('button', { name: 'Tutup' }).click()
  await expect(page.getByTestId('ina-ringkasan')).toHaveCount(0)
  await expect(row).toBeFocused()
  await expect(page).not.toHaveURL(/lihat=/)
  // membuka lagi tidak memanggil completion-seen lagi; "Ubah tindakan" membuka formulir lama
  await row.click()
  await page.getByTestId('ina-ringkasan').getByRole('link', { name: 'Ubah tindakan' }).click()
  await expect(page.getByTestId('ina-form')).toBeVisible()
  await expect(page.getByTestId('ina-ringkasan')).toHaveCount(0)
  expect(seenCalls).toBe(1)
})

test('MoM putaran 2: atasan Tandai selesai dari status Baru dengan berkas bukti saja (tanpa tautan)', async ({ page }) => {
  // spek docs/designs/mom-uat-final-15des.md bagian 11.1 (flag ina.evidence_file)
  let action: Record<string, unknown> = { ...structuredClone(SARAN_AI), approvalStatus: 'approved', dueDate: TENGGAT, isMine: true, suggestion: undefined, evidenceFile: null }
  const calls: string[] = []
  let uploaded: { url: string; size: number } | null = null
  await page.route('**/api/ina/**', async (r) => {
    const path = pathOf(r); const method = r.request().method()
    if (path === '/access/me') return json(r, { data: { level: 'owner', pendingVerifications: 0, assignedActions: 0, evidenceFile: true, evidenceMaxBytes: 1024 * 1024 } })
    if (path === '/actions' && method === 'GET') return json(r, { data: [action], kpis: KPIS, meta: { level: 'owner' } })
    if (path === '/actions/a-1/evidence-file' && method === 'POST') {
      calls.push(`berkas:${action.status}`)
      uploaded = { url: r.request().url(), size: r.request().postDataBuffer()?.length ?? 0 }
      action = { ...action, evidenceFile: { name: 'SOP shift.pdf', mime: 'application/pdf', size: uploaded.size, uploadedAt: '2026-12-15T08:00:00Z' } }
      return json(r, { data: action }, 201)
    }
    if (path === '/actions/a-1/owner-status') {
      const body = r.request().postDataJSON(); calls.push(JSON.stringify(body))
      action = body.status === 'done'
        ? { ...action, status: 'done', completion: { note: body.note, evidenceUrl: null, evidenceFile: action.evidenceFile, completedByName: 'Dimas', completedAt: '2026-12-15T08:00:00Z' } }
        : { ...action, status: body.status }
      return json(r, { data: action })
    }
    return json(r, { data: [] })
  })
  await login(page, 'supervisor')
  await page.goto('/ina?tindak=a-1')
  const panel = page.getByTestId('ina-tindak')
  await panel.getByRole('button', { name: 'Tandai selesai' }).click()
  await panel.getByLabel('Catatan penyelesaian').fill('SOP serah terima shift baru sudah dibagikan ke tim.')
  await panel.getByRole('button', { name: 'Simpan penyelesaian' }).click()
  await expect(panel.getByRole('alert').getByRole('link')).toHaveText(['Lampirkan berkas bukti atau isi tautan bukti yang diawali https:// atau http://.'])
  const berkas = panel.getByLabel('Berkas bukti (PDF atau gambar)')
  await expect(berkas).toHaveAttribute('accept', '.pdf,application/pdf,image/jpeg,image/png,image/webp')
  // berkas terlalu besar ditolak di layar sebelum diunggah
  await berkas.setInputFiles({ name: 'besar.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(1024 * 1024 + 1) })
  await panel.getByRole('button', { name: 'Simpan penyelesaian' }).click()
  await expect(panel.getByRole('alert').getByRole('link')).toHaveText(['Berkas bukti melebihi batas 1 MB.'])
  await berkas.setInputFiles({ name: 'SOP shift.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 sop') })
  await panel.getByRole('button', { name: 'Simpan penyelesaian' }).click()
  await expect(page.getByTestId('ina-info')).toHaveText('Status "Kerja sama antar shift kurang" menjadi Selesai.')
  // status Baru: mulai dulu, lalu unggah (unggah hanya saat Berjalan), lalu Selesai tanpa tautan
  expect(calls).toEqual([
    JSON.stringify({ status: 'in_progress' }), 'berkas:in_progress',
    JSON.stringify({ status: 'done', note: 'SOP serah terima shift baru sudah dibagikan ke tim.', evidenceUrl: '' }),
  ])
  expect(uploaded!.url).toContain('filename=SOP%20shift.pdf')
  expect(uploaded!.size).toBe(12)
})

test('MoM putaran 2: HR mengunduh berkas bukti dan memicu wawancara ulang ukur dampak dari ringkasan', async ({ page }) => {
  // spek docs/designs/mom-uat-final-15des.md bagian 11.1-11.2 (flag ina.evidence_file, ina.impact_interview)
  let action: Record<string, unknown> = {
    ...structuredClone(SARAN_AI), approvalStatus: 'approved', dueDate: TENGGAT, status: 'done', completionSeen: true, impact: null, impactAvailable: true,
    evidenceFile: { name: 'SOP shift.pdf', mime: 'application/pdf', size: 12, uploadedAt: '2026-12-15T08:00:00Z' },
    completion: { note: 'SOP baru dibagikan.', evidenceUrl: null, evidenceFile: { name: 'SOP shift.pdf', mime: 'application/pdf', size: 12 }, completedByName: 'Dimas', completedAt: '2026-12-15T08:00:00Z' },
  }
  const posted: unknown[] = []
  let gagal = true
  await page.route('**/api/ina/**', async (r) => {
    const path = pathOf(r); const method = r.request().method()
    if (path === '/access/me') return json(r, { data: { level: 'manage', pendingVerifications: 0, assignedActions: 0, completedForHr: 0, evidenceFile: true } })
    if (path === '/actions' && method === 'GET') return json(r, { data: [action], kpis: { ...KPIS, done: 1 }, meta: { level: 'manage', hiddenIndividual: 0, pending: 0 } })
    if (path === '/actions/a-1/evidence-file' && method === 'GET') {
      return r.fulfill({ status: 200, body: Buffer.from('%PDF-1.4 sop'), headers: { 'content-type': 'application/pdf', 'content-disposition': "attachment; filename*=UTF-8''SOP%20shift.pdf" } })
    }
    if (path === '/actions/a-1/impact-interview' && method === 'POST') {
      posted.push(r.request().postDataJSON())
      if (gagal) { gagal = false; return json(r, { error: { code: 'OPEN_SESSION', message: 'Karyawan ini masih punya wawancara yang belum selesai di proyek yang sama' } }, 409) }
      action = { ...action, impact: { sessionId: 's-9', status: 'scheduled' } }
      return json(r, { data: action }, 201)
    }
    if (path === '/owners') return json(r, { data: [] })
    return json(r, { data: [] })
  })
  await login(page, 'hr_admin')
  await page.goto('/ina?lihat=a-1')
  const ringkasan = page.getByTestId('ina-ringkasan')
  const unduh = page.waitForEvent('download')
  await ringkasan.getByRole('button', { name: 'Unduh berkas bukti (SOP shift.pdf)' }).click()
  expect((await unduh).suggestedFilename()).toBe('SOP shift.pdf')
  const picu = ringkasan.getByRole('button', { name: 'Wawancara ulang untuk ukur dampak' })
  await expect(ringkasan).toContainText('Karyawan asal temuan diwawancarai ulang tentang gap yang sama untuk melihat apakah masalahnya sudah berkurang.')
  await picu.click()
  await expect(ringkasan.getByRole('alert')).toContainText('Karyawan ini masih punya wawancara yang belum selesai di proyek yang sama')
  await picu.click()
  await expect(ringkasan.getByTestId('ina-dampak')).toHaveText('Wawancara ukur dampak: Dijadwalkan')
  await expect(ringkasan.getByRole('button', { name: 'Wawancara ulang untuk ukur dampak' })).toHaveCount(0)
  await expect(page.getByTestId('ina-info')).toHaveText('Wawancara ukur dampak dijadwalkan. Karyawan menerima undangan di halaman wawancaranya.')
  expect(posted).toEqual([{}, {}])
})

test('Ukur dampak pada akun karyawan nonaktif: status wawancara yang sudah ada tetap tampil, tombolnya tidak', async ({ page }) => {
  const action = {
    ...structuredClone(SARAN_AI), approvalStatus: 'approved', dueDate: TENGGAT, status: 'done', completionSeen: true,
    impact: { sessionId: 's-9', status: 'abandoned' }, impactAvailable: false,
    completion: { note: 'SOP baru dibagikan.', evidenceUrl: null, evidenceFile: null, completedByName: 'Atasan Contoh', completedAt: '2026-12-15T08:00:00Z' },
  }
  await page.route('**/api/ina/**', async (r) => {
    const path = pathOf(r)
    if (path === '/access/me') return json(r, { data: { level: 'manage', pendingVerifications: 0, assignedActions: 0, completedForHr: 0 } })
    if (path === '/actions') return json(r, { data: [action], kpis: { ...KPIS, done: 1 }, meta: { level: 'manage', hiddenIndividual: 0, pending: 0 } })
    return json(r, { data: [] })
  })
  await login(page, 'hr_admin')
  await page.goto('/ina?lihat=a-1')
  const ringkasan = page.getByTestId('ina-ringkasan')
  await expect(ringkasan.getByTestId('ina-dampak')).toHaveText('Wawancara ukur dampak: Dibatalkan')
  await expect(ringkasan.getByRole('button', { name: 'Wawancara ulang untuk ukur dampak' })).toHaveCount(0)
})

test('HR: tindakan pending yang ditolak bisa dibuka lagi; pemilik lama tetap tampil di tindakan yang disetujui', async ({ page }) => {
  let ditolak: Record<string, unknown> = { ...structuredClone(PENDING), status: 'rejected' }
  const lama = { ...structuredClone(SARAN_AI), id: 'a-2', title: 'Headset sering rusak', approvalStatus: 'approved', dueDate: null, ownerUserId: 'u-x', ownerName: 'Mantan Atasan', ownerEligible: false }
  let patchBody: Record<string, unknown> | null = null
  await page.route('**/api/ina/**', async (r) => {
    const path = pathOf(r); const method = r.request().method()
    if (path === '/access/me') return json(r, { data: { level: 'manage', pendingVerifications: 0, assignedActions: 0 } })
    if (path === '/actions' && method === 'GET') return json(r, { data: [ditolak, lama], kpis: KPIS, meta: { level: 'manage', hiddenIndividual: 0, pending: 1 } })
    if (path === '/actions/a-1' && method === 'PATCH') {
      patchBody = r.request().postDataJSON(); ditolak = { ...ditolak, status: 'new' }
      return json(r, { data: ditolak })
    }
    if (/^\/actions\/a-\d$/.test(path)) return json(r, { data: { ...(path.endsWith('2') ? lama : ditolak), detail: null } })
    if (path === '/owners') return json(r, { data: [{ id: 'u-spv', name: 'Dimas', jobRoleName: null, canOwn: true }, { id: 'u-x', name: 'Mantan Atasan', jobRoleName: null, canOwn: false }] })
    return json(r, { data: [] })
  })
  await login(page, 'hr_admin')
  await page.goto('/ina')
  const table = page.getByRole('table', { name: 'Tindakan perbaikan' })
  await expect(table.getByText('Perlu persetujuan')).toHaveCount(0)
  await table.getByRole('button', { name: /Status Kerja sama antar shift kurang: Ditolak/ }).click()
  await page.getByRole('menuitem', { name: 'Baru' }).click()
  await expect.poll(() => patchBody).toEqual({ status: 'new' })
  await expect(table.getByText('Perlu persetujuan')).toBeVisible()
  // tindakan lama: pemilik yang perannya sudah berubah tidak terhapus diam-diam, dan tenggat kosong tidak menghalangi simpan
  await table.getByRole('link', { name: 'Headset sering rusak' }).click()
  const form = page.getByTestId('ina-form')
  await expect(form.getByLabel('Pemilik')).toHaveValue('u-x')
})
