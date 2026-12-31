import { test, expect, type Page } from '@playwright/test'
import { loginSebagai, type Peran } from './support/sesi'
import { mockApi, mockApiDasar, cocok, responsData, galatMock, type Terkirim } from './support/api'
import { penanganHasilSaya } from './support/hasil-saya'

// Sertifikat -> pemenuhan kompetensi (spek docs/designs/sertifikat-kompetensi.md 8.4; MoM UAT 23 Des butir 10).
// API di-mock; aturan persetujuan sendiri diuji di API (tests/integration/sertifikat-persetujuan.test.js).

const FLAG = { 'learner.home': true, 'dna.certifications': true }

const klaim = (over: Record<string, unknown> = {}) => ({
  id: 'k1', certificationId: 'c1', userId: 'u-aji', competencyId: 'comp1', competencyName: 'Mengoperasikan layanan cloud',
  reason: 'Sertifikat menguji dasar layanan cloud.', status: 'suggested', supervisorDecision: null, supervisorAt: null,
  hrDecision: null, hrAt: null, rejectNote: null, assessmentId: null, ...over,
})
const sertifikat = (over: Record<string, unknown> = {}) => ({
  id: 'c1', userId: 'u-karyawan', title: 'AWS Certified Cloud Practitioner', issuer: 'Amazon Web Services', passedAt: '2026-06-01',
  expiresAt: '2029-06-01', source: 'upload', fileName: 'aws.pdf', hasFile: true, suggestedAt: '2026-12-31T01:00:00Z', claims: [], ...over,
})
const antrean = (over: Record<string, unknown> = {}) => ({
  ...klaim(), employeeName: 'Aji', certificationTitle: 'AWS Certified Cloud Practitioner', certificationIssuer: 'Amazon Web Services',
  passedAt: '2026-06-01', expiresAt: null, hasFile: true, ...over,
})

async function masukKaryawan(page: Page, flags: Record<string, boolean> = FLAG) {
  await mockApiDasar(page, penanganHasilSaya('u-karyawan', {}))
  return loginSebagai(page, 'karyawan', { flags })
}

test('Hasil saya tanpa flag dna.certifications tidak menampilkan kartu sertifikat', async ({ page }) => {
  await masukKaryawan(page, { 'learner.home': true })
  await expect(page.getByRole('heading', { level: 1, name: 'Hasil saya' })).toBeVisible()
  await expect(page.getByTestId('my-certifications')).toHaveCount(0)
})

test('karyawan menambah sertifikat: isian wajib dicek, berkas diunggah, lalu AI menyarankan kompetensi', async ({ page }) => {
  const terkirim: Terkirim[] = []
  let daftar: unknown[] = [sertifikat({ id: 'c0', title: 'ITIL Foundation', issuer: 'Axelos', claims: [klaim({ status: 'rejected', rejectNote: 'Perlu dibuktikan lewat wawancara.' })] })]
  await mockApi(page, (req) => {
    if (cocok(req, 'GET /dna/certifications')) return responsData(daftar)
    if (cocok(req, 'POST /dna/certifications')) { terkirim.push({ path: 'create', body: req.body }); return responsData(sertifikat({ hasFile: false, fileName: null }), 201) }
    if (cocok(req, 'PUT /dna/certifications/:id/file')) { terkirim.push({ path: `file?${req.query.get('filename')}`, body: null }); return responsData(sertifikat()) }
    if (cocok(req, 'POST /dna/certifications/:id/suggest')) {
      terkirim.push({ path: 'suggest', body: null })
      const baru = sertifikat({ claims: [klaim({ userId: 'u-karyawan' })] })
      daftar = [...daftar, baru]
      return responsData(baru)
    }
    return undefined
  })
  await masukKaryawan(page)
  const kartu = page.getByTestId('my-certifications')
  await expect(kartu.getByRole('heading', { name: 'Sertifikat saya' })).toBeVisible()
  await expect(kartu).toContainText('Atasan dan HR yang memutuskan')
  await expect(kartu).toContainText('Ditolak')
  await expect(kartu).toContainText('Kompetensi ini dinilai lewat wawancara. Alasan: Perlu dibuktikan lewat wawancara.')

  const pemicu = kartu.getByRole('button', { name: 'Tambah sertifikat' })
  await pemicu.click()
  const dialog = page.getByRole('dialog', { name: 'Tambah sertifikat' })
  await expect(dialog.getByLabel('Judul sertifikat (wajib)')).toBeFocused()
  await dialog.getByRole('button', { name: 'Simpan' }).click()
  await expect(dialog.getByText('Isi judul sertifikat')).toBeVisible()
  await expect(dialog.getByText('Pilih berkas sertifikat')).toBeVisible()
  await expect(dialog.getByLabel('Judul sertifikat (wajib)')).toHaveAttribute('aria-invalid', 'true')
  expect(terkirim).toEqual([])

  await dialog.getByLabel('Judul sertifikat (wajib)').fill('AWS Certified Cloud Practitioner')
  await dialog.getByLabel('Penyelenggara (wajib)').fill('Amazon Web Services')
  await dialog.getByLabel('Tanggal lulus (wajib)').fill('2026-06-01')
  await dialog.getByLabel('Berkas sertifikat (wajib)').setInputFiles({ name: 'aws.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') })
  await dialog.getByRole('button', { name: 'Simpan' }).click()

  await expect(page.getByRole('status').filter({ hasText: 'AI menyarankan 1 kompetensi' })).toBeVisible()
  await expect(dialog).toBeHidden()
  await expect(pemicu).toBeFocused()
  expect(terkirim).toEqual([
    { path: 'create', body: { title: 'AWS Certified Cloud Practitioner', issuer: 'Amazon Web Services', passedAt: '2026-06-01', expiresAt: null } },
    { path: 'file?aws.pdf', body: null },
    { path: 'suggest', body: null },
  ])
  await expect(kartu).toContainText('Menunggu persetujuan')
  expect(galatMock(page)).toEqual([])
})

async function masukPenyetuju(page: Page, peran: Peran, state: { pending: unknown[]; recent: unknown[]; approval: string }, terkirim: Terkirim[]) {
  await mockApi(page, (req) => {
    if (cocok(req, 'GET /dna/certifications/queue')) return responsData(state)
    const d = cocok(req, 'POST /dna/certifications/claims/:id/decision')
    if (d) {
      terkirim.push({ path: `decision/${d.id}`, body: req.body })
      const body = req.body as { decision: string }
      const item = antrean({ status: body.decision === 'reject' ? 'rejected' : 'suggested', supervisorDecision: body.decision })
      state.pending = []; state.recent = [item]
      return responsData(item)
    }
    const r = cocok(req, 'POST /dna/certifications/claims/:id/reopen')
    if (r) { terkirim.push({ path: `reopen/${r.id}`, body: null }); state.recent = []; state.pending = [antrean()]; return responsData(klaim()) }
    if (cocok(req, 'PUT /dna/certifications/settings')) {
      terkirim.push({ path: 'settings', body: req.body })
      state.approval = (req.body as { approval: string }).approval
      return responsData({ approval: state.approval, reevaluated: 1 })
    }
    if (cocok(req, 'POST /dna/certifications/suggest-pending')) { terkirim.push({ path: 'suggest-pending', body: null }); return responsData({ processed: 2, skipped: 0, remaining: 0 }) }
    return undefined
  })
  await loginSebagai(page, peran, { flags: { 'dna.certifications': true } })
}

test('atasan: menu Persetujuan sertifikat, setujui satu saran, tolak wajib beralasan', async ({ page }) => {
  const terkirim: Terkirim[] = []
  const state = { pending: [antrean(), antrean({ id: 'k2', competencyName: 'Mengelola proyek layanan' })], recent: [] as unknown[], approval: 'supervisor_and_hr' }
  await masukPenyetuju(page, 'atasan', state, terkirim)
  await page.getByRole('navigation', { name: 'Navigasi utama' }).getByRole('link', { name: 'Persetujuan sertifikat' }).click()
  await expect(page).toHaveURL(/\/dna\/sertifikat$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Persetujuan sertifikat' })).toBeVisible()
  await expect(page.getByTestId('cert-policy')).toContainText('Aturan persetujuan: Atasan dan HR.')
  await expect(page.getByRole('radio')).toHaveCount(0)

  await page.getByRole('button', { name: 'Setujui Mengoperasikan layanan cloud untuk Aji' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'masih menunggu persetujuan lain' })).toBeVisible()

  state.pending = [antrean({ id: 'k2', competencyName: 'Mengelola proyek layanan' })]
  await page.reload()
  const tolak = page.getByRole('button', { name: 'Tolak Mengelola proyek layanan untuk Aji' })
  await tolak.click()
  const dialog = page.getByRole('dialog', { name: 'Tolak saran kompetensi' })
  await expect(dialog.getByLabel('Alasan penolakan (wajib)')).toBeFocused()
  await dialog.getByRole('button', { name: 'Tolak' }).click()
  await expect(dialog.getByText('Tulis alasan paling sedikit 10 karakter')).toBeVisible()
  await dialog.getByLabel('Alasan penolakan (wajib)').fill('Belum terlihat di pekerjaan, perlu wawancara.')
  await dialog.getByRole('button', { name: 'Tolak' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('status').filter({ hasText: 'ditolak. Kompetensi ini dinilai lewat wawancara.' })).toBeVisible()
  expect(terkirim).toEqual([
    { path: 'decision/k1', body: { decision: 'approve' } },
    { path: 'decision/k2', body: { decision: 'reject', note: 'Belum terlihat di pekerjaan, perlu wawancara.' } },
  ])
  expect(galatMock(page)).toEqual([])
})

test('HR: ganti aturan persetujuan, minta saran untuk sertifikat impor, buka lagi saran yang ditolak', async ({ page }) => {
  const terkirim: Terkirim[] = []
  const state = { pending: [] as unknown[], recent: [antrean({ status: 'rejected', hrDecision: 'reject' })], approval: 'supervisor_and_hr' }
  await masukPenyetuju(page, 'hr', state, terkirim)
  await page.goto('/dna/sertifikat')
  const aturan = page.getByRole('group', { name: 'Aturan persetujuan' })
  await expect(aturan.getByRole('radio', { name: /Atasan dan HR/ })).toBeChecked()
  await expect(page.getByRole('button', { name: 'Simpan aturan' })).toBeDisabled()
  await aturan.getByRole('radio', { name: /Atasan atau HR/ }).check()
  await page.getByRole('button', { name: 'Simpan aturan' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Aturan persetujuan disimpan: Atasan atau HR. 1 saran kini disetujui.' })).toBeVisible()

  await page.getByRole('button', { name: 'Minta saran AI untuk sertifikat impor' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Saran AI dibuat untuk 2 sertifikat impor.' })).toBeVisible()

  await page.getByRole('button', { name: 'Buka lagi Mengoperasikan layanan cloud untuk Aji' }).click()
  await expect(page.getByRole('button', { name: 'Setujui Mengoperasikan layanan cloud untuk Aji' })).toBeVisible()
  expect(terkirim).toEqual([
    { path: 'settings', body: { approval: 'supervisor_or_hr' } },
    { path: 'suggest-pending', body: null },
    { path: 'reopen/k1', body: null },
  ])
  expect(galatMock(page)).toEqual([])
})

test('tanpa flag, rute Persetujuan sertifikat tidak terbuka dan menunya tidak ada', async ({ page }) => {
  await mockApi(page, (req) => (cocok(req, 'GET /dna/certifications/queue') ? responsData({ pending: [], recent: [], approval: 'supervisor_and_hr' }) : undefined))
  await loginSebagai(page, 'atasan')
  await expect(page.getByRole('navigation', { name: 'Navigasi utama' }).getByRole('link', { name: 'Persetujuan sertifikat' })).toHaveCount(0)
  await page.goto('/dna/sertifikat')
  await expect(page.getByRole('heading', { level: 1, name: 'Persetujuan sertifikat' })).toHaveCount(0)
})
