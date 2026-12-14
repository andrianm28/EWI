import { test, expect, type Page } from '@playwright/test'
import { loginSebagai, type Peran } from './support/sesi'
import { mockApi, cocok, type PermintaanApi } from './support/api'
import { DASHBOARD_HR } from './support/dashboard'

// UI ringkas versi D (flag ui.ringkas). Spek: docs/designs/ui-ringkas-versi-d.md bagian 3 dan 6.
// Flag mati diuji oleh spec layar yang sudah ada (dashboard, improvement-needs, b16-cp), yang tidak menyalakannya.
const RINGKAS = { 'ui.ringkas': true }
const data = (d: unknown, extra: Record<string, unknown> = {}) => ({ json: { data: d, ...extra } })

async function masuk(page: Page, peran: Peran, flags: Record<string, boolean>) {
  await loginSebagai(page, peran, { flags: { 'module.dna': true, 'module.tna': true, 'module.ina': true, ...flags, ...RINGKAS } })
}

// ---------------------------------------------------------------- Dashboard
test.describe('Dashboard D', () => {
  const FLAGS = { 'dashboard.main': true }

  test('HR: daftar kerja Perlu tindakan, analitik tertutup lalu terbuka', async ({ page }) => {
    await mockApi(page, (req) => (cocok(req, 'GET /dashboard') ? data(DASHBOARD_HR) : undefined))
    await masuk(page, 'hr', FLAGS)
    await page.goto('/dashboard')
    await expect(page.getByRole('heading', { level: 1, name: 'Perlu tindakan' })).toBeVisible()
    const baris = page.getByTestId('kerja-baris')
    await expect(baris).toHaveCount(4)
    await expect(baris.first()).toContainText('Temuan AI')
    await expect(baris.first()).toContainText('4 temuan menunggu tinjauan HR')
    await expect(page.getByTestId('kpi')).toHaveCount(0)
    const toggle = page.getByRole('button', { name: 'Lihat analitik modul' })
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await toggle.click()
    await expect(page.getByRole('button', { name: 'Tutup analitik' })).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByTestId('kpi')).toHaveCount(4)
    await expect(page.getByTestId('modul')).toHaveCount(5)
  })

  test('HR: kosong menampilkan Semua beres', async ({ page }) => {
    await mockApi(page, (req) => (cocok(req, 'GET /dashboard') ? data({ ...DASHBOARD_HR, actions: [] }) : undefined))
    await masuk(page, 'hr', FLAGS)
    await page.goto('/dashboard')
    await expect(page.getByText('Semua beres.')).toBeVisible()
  })

  test('Atasan: KPI tim tetap tampil di atas daftar', async ({ page }) => {
    const tim = { ...DASHBOARD_HR, scope: 'team', people: 5, pareto: null, actions: [] }
    await mockApi(page, (req) => (cocok(req, 'GET /dashboard') ? data(tim) : undefined))
    await masuk(page, 'atasan', FLAGS)
    await page.goto('/dashboard')
    await expect(page.getByRole('heading', { level: 1, name: 'Perlu tindakan' })).toBeVisible()
    await expect(page.getByText('Hanya bawahan langsung yang dihitung.')).toBeVisible()
    await expect(page.getByTestId('kpi')).toHaveCount(2)
    await page.getByRole('button', { name: 'Lihat analitik modul' }).click()
    await expect(page.getByTestId('kpi')).toHaveCount(2)
    await expect(page.getByRole('heading', { name: 'Status modul' })).toBeVisible()
    await expect(page.getByTestId('pareto')).toContainText('Modul Training Needs belum aktif.')
  })
})

// ---------------------------------------------------------------- Improvement Needs
const FLAGS_INA = { 'ina.dashboard': true, 'ina.ai_verification': true }
const AKSI = [
  { id: 'a-1', title: 'Perbarui SOP eskalasi insiden', category: 'sop', subLabel: null, ownerUserId: 'u-2', ownerName: 'Karyawan A', ownerJobRoleName: 'Engineer L1', sourceRef: 'ST-A2', dueDate: '2026-11-01', status: 'new', overdue: true, lastVerification: null, findingId: null, involvesIndividual: false },
  { id: 'a-2', title: 'Forum umpan balik bulanan', category: 'budaya', subLabel: null, ownerUserId: null, ownerName: null, ownerJobRoleName: null, sourceRef: null, dueDate: null, status: 'in_progress', overdue: false, lastVerification: null, findingId: null, involvesIndividual: false },
  { id: 'a-3', title: 'Dokumentasi serah terima shift', category: 'sop', subLabel: null, ownerUserId: 'u-2', ownerName: 'Karyawan A', ownerJobRoleName: 'Engineer L1', sourceRef: null, dueDate: '2026-12-01', status: 'done', overdue: false, lastVerification: null, findingId: null, involvesIndividual: false },
]
const KPIS_INA = { total: 3, done: 1, process: 2, culture: 1, overdue: 1 }

async function mockIna(page: Page, level: 'manage' | 'summary' = 'manage') {
  await mockApi(page, (req) => {
    if (cocok(req, 'GET /ina/access/me')) return data({ level, pendingVerifications: 0 })
    if (cocok(req, 'GET /ina/actions')) return data(level === 'summary' ? [] : AKSI, { kpis: KPIS_INA, meta: { level, hiddenIndividual: 0 } })
    const one = cocok(req, 'GET /ina/actions/:id')
    if (one) return data({ ...AKSI.find((a) => a.id === one.id), detail: null })
    if (cocok(req, 'GET /ina/owners')) return data([{ id: 'u-2', name: 'Karyawan A', jobRoleName: 'Engineer L1' }])
    if (cocok(req, 'GET /ina/access')) return data([{ supervisorId: 's-1', name: 'Sari', email: 'sari@contoh.test', granted: false }])
    if (cocok(req, 'GET /ina/verifications')) return data([])
    return undefined
  })
}

test.describe('Improvement Needs D', () => {
  test('HR: tanpa KPI dan kotak Akses; toggletip; tag menyaring', async ({ page }) => {
    await mockIna(page)
    await masuk(page, 'hr', FLAGS_INA)
    await page.goto('/ina')
    await expect(page.getByRole('heading', { level: 1, name: 'Improvement Needs' })).toBeVisible()
    await expect(page.getByTestId('ina-kpi')).toHaveCount(0)
    await expect(page.getByText(/^Akses:/)).toHaveCount(0)
    await expect(page.getByText('Dipantau Agen AI')).toBeVisible()

    const tip = page.getByRole('button', { name: 'Siapa yang bisa melihat?' })
    await tip.click()
    await expect(tip).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('tooltip').getByText('Temuan yang menyangkut individu tidak tampil di sini.')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(tip).toHaveAttribute('aria-expanded', 'false')

    const tags = page.getByRole('group', { name: 'Saring tindakan' })
    await expect(tags.getByRole('button', { name: /Semua 3/ })).toHaveAttribute('aria-pressed', 'true')
    const tabel = page.getByRole('table', { name: 'Tindakan perbaikan' })
    await tags.getByRole('button', { name: /Terlambat 1/ }).click()
    await expect(tabel.getByRole('row')).toHaveCount(2)
    await expect(tabel).toContainText('Perbarui SOP eskalasi insiden')
    await tags.getByRole('button', { name: /Tanpa pemilik 1/ }).click()
    await expect(tabel).toContainText('Forum umpan balik bulanan')
    await expect(tabel.getByRole('columnheader', { name: 'Asal gap' })).toHaveCount(0)
  })

  test('HR: klik baris membuka formulir di kolom kanan, sebelah tabel; ?ubah membuka di Semua; details', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await mockIna(page)
    await masuk(page, 'hr', FLAGS_INA)
    await page.goto('/ina')
    const tabel = page.getByRole('table', { name: 'Tindakan perbaikan' })
    await tabel.getByText('Perbarui SOP eskalasi insiden').click()
    const form = page.getByTestId('ina-form')
    await expect(form).toBeVisible()
    const [kotakForm, kotakTabel] = [await form.boundingBox(), await tabel.boundingBox()]
    expect(kotakForm!.x).toBeGreaterThan(kotakTabel!.x + kotakTabel!.width - 1)

    await page.goto('/ina?ubah=a-1')
    await expect(form).toBeVisible()
    const tags = page.getByRole('group', { name: 'Saring tindakan' })
    await expect(tags.getByRole('button', { name: /Semua 3/ })).toHaveAttribute('aria-pressed', 'true')

    const verif = page.locator('details', { has: page.locator('summary', { hasText: 'Verifikasi AI (0)' }) })
    await expect(verif).not.toHaveAttribute('open', '')
    await expect(page.locator('summary', { hasText: 'Akses atasan' })).toBeVisible()
    await page.getByRole('button', { name: 'Buka wawancara AI' }).click()
    await expect(verif).toHaveAttribute('open', '')
    await expect(page.locator('#ina-verifikasi-ai')).toBeFocused()
  })

  test('level summary tetap kartu angka', async ({ page }) => {
    await mockIna(page, 'summary')
    await masuk(page, 'atasan', FLAGS_INA)
    await page.goto('/ina')
    await expect(page.getByTestId('ina-kpi')).toBeVisible()
    await expect(page.getByText('Anda melihat angka ringkasan.')).toBeVisible()
  })
})

// ---------------------------------------------------------------- Tinjau hasil AI
const temuan = (id: string, o: Record<string, unknown> = {}) => ({
  id, projectId: 'p', sessionId: null, userId: `u-${id}`, userName: `Karyawan ${id}`, category: 'training', title: `Temuan ${id}`, detail: `Rincian ${id}`,
  competencyName: 'Root Cause Analysis', metricName: null, target: null, actual: null, confidence: 0.8, scoringAgreement: true, reviewStatus: 'draft',
  reviewedByName: null, reviewedAt: null, reviewNote: null, originalTitle: null, originalDetail: null, originalCategory: null, createdAt: '2026-12-10T00:00:00Z',
  held: false, heldAt: null, heldByName: null, holdNote: null, suggestedClassification: 'training', reviewDueAt: null, overdue: false, handedOffAt: null, ...o,
})

test.describe('Tinjau hasil AI D', () => {
  test('daftar-detail, bukti terbuka untuk keyakinan rendah, Setujui pindah ke butir berikutnya', async ({ page }) => {
    let draft = [temuan('1'), temuan('2', { confidence: 0.3, scoringAgreement: false }), temuan('3')]
    const kirim: PermintaanApi[] = []
    await mockApi(page, (req) => {
      if (cocok(req, 'GET /tna/review')) {
        const counts = { draft: draft.length, approved: 3 - draft.length, edited: 0, rejected: 0, held: 0, overdue: 0 }
        return data(req.query.get('status') === 'reviewed' ? [] : draft, { counts, targetDays: 2 })
      }
      const r = cocok(req, 'POST /tna/findings/:id/review')
      if (r) { kirim.push(req); draft = draft.filter((f) => f.id !== r.id); return data(temuan(r.id, { reviewStatus: 'approved' })) }
      return undefined
    })
    await masuk(page, 'hr', { 'tna.gap_board': true })
    await page.goto('/m/tna/review')
    await expect(page.getByRole('heading', { level: 1, name: 'Tinjau hasil AI' })).toBeVisible()
    await expect(page.getByText('Temuan tampil ke atasan dan karyawan setelah Anda setujui.')).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Menunggu (3)' })).toBeVisible()
    const daftar = page.getByRole('list', { name: 'Temuan' })
    await expect(daftar.getByRole('button').first()).toHaveAttribute('aria-current', 'true')
    await expect(daftar).not.toContainText('%')

    await daftar.getByRole('button', { name: /Karyawan 2/ }).click()
    const detail = page.getByTestId('tinjau-detail')
    await expect(detail.getByRole('heading', { name: 'Temuan 2' })).toBeVisible()
    await expect(detail).toContainText('Keyakinan rendah')
    await expect(detail).toContainText('Dua penilaian AI berbeda')
    await expect(detail.locator('details')).toHaveAttribute('open', '')

    await detail.getByRole('button', { name: 'Setujui' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Disetujui. Kini tampil ke atasan dan karyawan.' })).toBeVisible()
    expect(kirim).toHaveLength(1)
    await expect(detail.getByRole('heading', { name: 'Temuan 3' })).toBeFocused()
    await expect(page.getByRole('tab', { name: 'Menunggu (2)' })).toBeVisible()

    // Butir terakhir: daftar habis, fokus ke judul halaman (bukan <body>)
    await detail.getByRole('button', { name: 'Setujui' }).click()
    await expect(detail.getByRole('heading', { name: 'Temuan 1' })).toBeFocused()
    await detail.getByRole('button', { name: 'Setujui' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Tinjau hasil AI' })).toBeFocused()
  })
})

// ---------------------------------------------------------------- Career & Promotion
const progs = (n: number) => ['basic', 'intermediate', 'advanced'].map((tier, i) => ({ tier, passed: i < n }))
const PETA = {
  okrMin: 80, kpi: { employees: 2, divisions: 1, eligible: 1, awaitingDecision: 1, belowCurrent: 1 }, divisions: ['IT'],
  employees: [
    { id: 'e1', name: 'Ani', division: 'IT', jobRoleId: 'jr1', jobRoleName: 'Engineer', level: { id: 'l1', name: 'Junior' }, programs: progs(2), okr: { achievement: 92, period: '2026-11', count: 2 }, status: 'eligible', nextLevel: { id: 'l2', name: 'Senior', requiredProgramTier: 'intermediate' }, decisionState: 'none' },
    { id: 'e2', name: 'Budi', division: 'IT', jobRoleId: 'jr1', jobRoleName: 'Engineer', level: { id: 'l1', name: 'Junior' }, programs: progs(0), okr: null, status: 'below_current', nextLevel: { id: 'l2', name: 'Senior', requiredProgramTier: 'intermediate' }, decisionState: 'none' },
  ],
}
const keputusan = (o: Record<string, unknown> = {}) => ({
  employee: { id: 'e1', name: 'Ani', division: 'IT', jobRoleName: 'Engineer' }, fromLevel: { id: 'l1', name: 'Junior' }, toLevel: { id: 'l2', name: 'Senior' },
  requirement: { programPassed: true, okr: { achievement: 92, min: 80, met: true } }, eligible: true, supervisor: null, hr: null,
  actions: ['recommend', 'hold'], blockedReason: null, ...o,
})

async function mockCp(page: Page, gagal = false) {
  const kirim: PermintaanApi[] = []
  let rows = [keputusan()]
  await mockApi(page, (req) => {
    if (cocok(req, 'GET /dna/career/map')) return data(PETA)
    const ev = cocok(req, 'GET /dna/career/employees/:id/evidence')
    if (ev) {
      const p = PETA.employees.find((e) => e.id === ev.id)!
      return data({ person: { id: p.id, name: p.name, division: p.division, jobRoleName: p.jobRoleName, level: p.level }, status: p.status, nextLevel: p.nextLevel, programsPassed: [], okr: null, reinterview: null, supervisorRecommendation: null })
    }
    if (cocok(req, 'GET /dna/career/decisions')) return data(rows)
    if (cocok(req, 'POST /dna/career/decisions/:userId/:tahap')) {
      kirim.push(req)
      if (gagal) return { status: 500, json: { error: { code: 'X', message: 'Keputusan gagal disimpan.' } } }
      rows = [keputusan({ supervisor: { decision: 'recommend', byName: 'Sari', at: '2026-12-14T01:00:00Z', note: 'Siap' }, actions: [], blockedReason: 'waiting_supervisor' })]
      return data(rows[0])
    }
    return undefined
  })
  return kirim
}

test.describe('Career & Promotion D', () => {
  const FLAGS = { 'promotion.recommendation': true }

  test('atasan: toggletip syarat, tag Memenuhi syarat, dialog rekomendasi dengan catatan', async ({ page }) => {
    const kirim = await mockCp(page)
    await masuk(page, 'atasan', FLAGS)
    await page.goto('/cp')
    await expect(page.getByText('Kesiapan naik jenjang tim Anda.')).toBeVisible()
    await expect(page.getByText('Lulus program bukan berarti otomatis naik jabatan.')).toHaveCount(0)
    await page.getByRole('button', { name: 'Syarat promosi' }).click()
    await expect(page.getByRole('tooltip').getByText(/kinerja minimal 80%/)).toBeVisible()

    const tags = page.getByRole('group', { name: 'Saring status' })
    await tags.getByRole('button', { name: /Memenuhi syarat 1/ }).click()
    const peta = page.getByTestId('cp-map').getByRole('table')
    await expect(peta).toContainText('Ani')
    await expect(peta).not.toContainText('Budi')

    await page.getByRole('tab', { name: 'Keputusan promosi' }).click()
    await page.getByRole('button', { name: 'Rekomendasikan Ani' }).click()
    const dlg = page.getByRole('dialog', { name: 'Rekomendasikan Ani ke HR?' })
    await expect(dlg).toContainText('Keputusan akhir di HR. Tercatat di log audit.')
    await dlg.getByLabel('Catatan (opsional)').fill('Siap')
    await dlg.getByRole('button', { name: 'Rekomendasikan' }).click()
    await expect(dlg).toHaveCount(0)
    expect(kirim[0]?.body).toMatchObject({ decision: 'recommend', note: 'Siap' })
    await expect(page.getByTestId('cp-done')).toBeFocused()
  })

  test('galat API tampil di dalam dialog dan dialog tetap terbuka', async ({ page }) => {
    await mockCp(page, true)
    await masuk(page, 'atasan', FLAGS)
    await page.goto('/cp')
    await page.getByRole('tab', { name: 'Keputusan promosi' }).click()
    await page.getByRole('button', { name: 'Tunda Ani' }).click()
    const dlg = page.getByRole('dialog', { name: 'Tunda Ani?' })
    await dlg.getByRole('button', { name: 'Tunda' }).click()
    await expect(dlg).toContainText('Keputusan gagal disimpan.')
  })
})
