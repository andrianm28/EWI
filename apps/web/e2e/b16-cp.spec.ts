import { test, expect, type Page } from '@playwright/test'
import { loginSebagai } from './support/sesi'
import { mockApi, cocok } from './support/api'

// B16 Career & Promotion (spek: docs/designs/b16-career-promotion.md). API di-mock lewat support/ (B18 4.2);
// alur yang sama terhadap API sungguhan: apps/api/tests/integration/alur-promosi.test.js.
const B16 = { flags: { 'promotion.recommendation': true } }
const progs = (n: number) => ['basic', 'intermediate', 'advanced'].map((tier, i) => ({ tier, passed: i < n }))
const MAP = {
  okrMin: 80, kpi: { employees: 3, divisions: 2, eligible: 1, awaitingDecision: 1, belowCurrent: 1 }, divisions: ['IT', 'Sales'],
  employees: [
    { id: 'e1', name: 'Ani', division: 'IT', jobRoleId: 'jr1', jobRoleName: 'Engineer', level: { id: 'l1', name: 'Junior' }, programs: progs(2), okr: { achievement: 92.5, period: '2026-11', count: 2 }, status: 'eligible', nextLevel: { id: 'l2', name: 'Senior', requiredProgramTier: 'intermediate' }, decisionState: 'none' },
    { id: 'e2', name: 'Budi', division: 'IT', jobRoleId: 'jr1', jobRoleName: 'Engineer', level: { id: 'l1', name: 'Junior' }, programs: progs(0), okr: null, status: 'below_current', nextLevel: { id: 'l2', name: 'Senior', requiredProgramTier: 'intermediate' }, decisionState: 'none' },
    { id: 'e3', name: 'Cici', division: 'Sales', jobRoleId: 'jr2', jobRoleName: 'Account', level: { id: 'l9', name: 'Staf' }, programs: progs(2), okr: { achievement: 79.5, period: '2026-11', count: 1 }, status: 'program_passed_okr_low', nextLevel: { id: 'l10', name: 'Senior' }, decisionState: 'none' },
  ],
}
const decision = (o: Record<string, unknown> = {}) => ({
  employee: { id: 'e1', name: 'Ani', division: 'IT', jobRoleName: 'Engineer' }, fromLevel: { id: 'l1', name: 'Junior' }, toLevel: { id: 'l2', name: 'Senior' },
  requirement: { programPassed: true, okr: { achievement: 92.5, min: 80, met: true } }, eligible: true, supervisor: null, hr: null, actions: [], blockedReason: 'waiting_supervisor', ...o,
})

/** Mock API B16 lewat support/ (B18). Keputusan yang dikirim dicatat di `posts`; `sesudah` membentuk baris setelah keputusan. */
async function mockCp(page: Page, decisions: unknown[], sesudah: (aksi: string) => unknown = () => decision({
  supervisor: { decision: 'recommend', byName: 'Sari', at: '2026-11-19T09:00:00Z', note: 'Siap' }, actions: ['recommend', 'hold'], blockedReason: null,
})) {
  const posts: { path: string; body: unknown }[] = []
  let rows = decisions
  await mockApi(page, (req) => {
    const data = (d: unknown) => ({ json: { data: d } })
    if (cocok(req, 'GET /dna/career/map')) return data(MAP)
    const ev = cocok(req, 'GET /dna/career/employees/:id/evidence')
    if (ev) {
      const p = MAP.employees.find((e) => e.id === ev.id)
      if (!p) return undefined
      return data({ person: { id: p.id, name: p.name, division: p.division, jobRoleName: p.jobRoleName, level: p.level }, status: p.status, nextLevel: p.nextLevel,
        programsPassed: p.programs.filter((x) => x.passed).map((x) => x.tier), okr: p.okr ? { ...p.okr, min: 80, met: p.okr.achievement >= 80 } : null, reinterview: null, supervisorRecommendation: null })
    }
    if (cocok(req, 'GET /dna/career/paths')) return data({ jobRole: { id: 'jr1', name: 'Engineer' }, okrMin: 80, levels: [
      { id: 'l1', order: 0, name: 'Junior', requiredProgramTier: 'basic', moduleCount: 4, employees: 2, readyForNext: 1 },
      { id: 'l2', order: 1, name: 'Senior', requiredProgramTier: 'intermediate', moduleCount: 6, employees: 0, readyForNext: 0 },
    ] })
    if (cocok(req, 'GET /dna/career/decisions')) return data(rows)
    const d = cocok(req, 'POST /dna/career/decisions/:userId/:tahap')
    if (d) {
      posts.push({ path: req.path, body: req.body })
      rows = [sesudah((req.body as { decision: string }).decision)]
      return data(rows[0])
    }
    return undefined
  })
  return posts
}

test('HR: peta per divisi, bukti, jalur jenjang, dan keputusan menunggu atasan', async ({ page }) => {
  await mockCp(page, [decision()])
  await loginSebagai(page, 'hr', B16)
  await page.goto('/cp')
  await expect(page.getByRole('heading', { level: 1, name: 'Career & Promotion' })).toBeVisible()
  const map = page.getByTestId('cp-map')
  await expect(map).toContainText('Memenuhi syarat Senior')
  await expect(map).toContainText('Belum memenuhi kompetensi jabatan')
  await expect(map).toContainText('Program lulus, kinerja belum 80%')
  await expect(map).toContainText('Kinerja saat ini 79%') // pembulatan tidak menyeberangi ambang
  await expect(page.getByTestId('cp-evidence')).toContainText('Bukti untuk Ani')
  await expect(page.getByTestId('cp-evidence')).toContainText('Pencapaian kinerja (syarat ≥ 80%)')
  await expect(page.getByTestId('cp-evidence')).toContainText('93% · terpenuhi')
  await page.getByRole('group', { name: 'Divisi' }).getByRole('button', { name: 'Sales' }).click()
  await expect(map.getByRole('table')).not.toContainText('Ani')
  await page.getByRole('button', { name: 'Pilih Cici' }).click()
  await expect(page.getByTestId('cp-evidence')).toContainText('Bukti untuk Cici')

  await page.getByRole('tab', { name: 'Jalur jenjang' }).click()
  await expect(page.getByTestId('cp-path')).toContainText('lulus program Basic (4 modul)')
  await expect(page.getByTestId('cp-path')).toContainText('Naik ke Senior: lulus program Intermediate dan kinerja ≥ 80%')
  await expect(page.getByTestId('cp-path')).toContainText('Jenjang tertinggi pada jalur ini.')
  await page.getByRole('tab', { name: 'Keputusan promosi' }).click()
  await expect(page.getByTestId('cp-dec')).toContainText('Junior → Senior')
  await expect(page.getByTestId('cp-dec')).toContainText('Menunggu atasan')
  await expect(page.getByTestId('cp-dec').getByRole('button', { name: /Setujui/ })).toHaveCount(0)
})

test('Atasan merekomendasikan dengan catatan; keputusan tercatat dengan nama', async ({ page }) => {
  const posts = await mockCp(page, [decision({ actions: ['recommend', 'hold'], blockedReason: null })])
  await loginSebagai(page, 'atasan', B16)
  await page.goto('/cp')
  await page.getByRole('tab', { name: 'Keputusan promosi' }).click()
  // triase P7: summary menyebut nama karyawan untuk pembaca layar
  await expect(page.locator('summary', { hasText: 'Tambah catatan' })).toHaveText('Tambah catatan untuk Ani')
  await page.getByText('Tambah catatan').click()
  await page.getByLabel('Catatan untuk Ani').fill('Siap')
  await page.getByRole('button', { name: 'Rekomendasikan Ani' }).click()
  await expect(page.getByTestId('cp-dec').getByRole('status')).toHaveText('Rekomendasikan: Ani tercatat.')
  expect(posts).toHaveLength(1)
  expect(posts[0]!.path).toBe('/dna/career/decisions/e1/supervisor')
  expect(posts[0]!.body).toEqual({ decision: 'recommend', note: 'Siap' })
  await expect(page.getByTestId('cp-dec')).toContainText('Sari')
  await expect(page.getByTestId('cp-dec')).toContainText('Merekomendasikan')
})

test('Atasan: tombol keputusan yang sudah tercatat nonaktif sampai ada catatan baru, tombol satunya tetap aktif (RV-1.19)', async ({ page }) => {
  const atasan = (keputusan: string) => ({ decision: keputusan, byName: 'Sari', at: '2026-11-19T09:00:00Z', note: null })
  const bisa = { actions: ['recommend', 'hold'], blockedReason: null }
  // siklus sebelumnya sudah ditunda HR, jadi atasan boleh merekomendasikan lagi
  const posts = await mockCp(page, [decision({ ...bisa, supervisor: atasan('recommend'), hr: { decision: 'hold', byName: 'Rina', at: '2026-11-19T10:00:00Z', note: null } })],
    (aksi) => decision({ ...bisa, supervisor: atasan(aksi) }))
  await loginSebagai(page, 'atasan', B16)
  await page.goto('/cp')
  await page.getByRole('tab', { name: 'Keputusan promosi' }).click()
  const status = page.getByTestId('cp-dec').getByRole('status')
  const rekomendasikan = page.getByRole('button', { name: 'Rekomendasikan Ani' })
  const tunda = page.getByRole('button', { name: 'Tunda Ani' })
  await rekomendasikan.dblclick()
  await expect(status).toHaveText('Rekomendasikan: Ani tercatat.')
  await expect(rekomendasikan).toHaveAttribute('aria-disabled', 'true')
  await expect(rekomendasikan).toHaveAccessibleDescription('Sudah tercatat. Tulis catatan baru untuk memperbaruinya.')
  await expect(rekomendasikan).toBeFocused()
  await rekomendasikan.click({ force: true })
  await expect(tunda).toBeEnabled()

  await page.getByText('Tambah catatan').click()
  await page.getByLabel('Catatan untuk Ani').fill('Sudah siap memimpin shift')
  await rekomendasikan.click()
  await expect(rekomendasikan).toHaveAttribute('aria-disabled', 'true')
  await tunda.click()
  await expect(status).toHaveText('Tunda: Ani tercatat.')
  await expect(tunda).toHaveAttribute('aria-disabled', 'true')
  await expect(rekomendasikan).toBeEnabled()
  expect(posts.map((p) => p.body)).toEqual([{ decision: 'recommend' }, { decision: 'recommend', note: 'Sudah siap memimpin shift' }, { decision: 'hold' }])
})

test('Atasan: keputusan yang gagal dikirim bisa dicoba lagi (RV-1.19)', async ({ page }) => {
  const posts = await mockCp(page, [decision({ actions: ['recommend', 'hold'], blockedReason: null })])
  await page.route('**/api/dna/career/decisions/e1/supervisor', (r) => r.fulfill({ status: 503, json: { error: { code: 'X', message: 'Layanan sedang gangguan' } } }), { times: 1 })
  await loginSebagai(page, 'atasan', B16)
  await page.goto('/cp')
  await page.getByRole('tab', { name: 'Keputusan promosi' }).click()
  const rekomendasikan = page.getByRole('button', { name: 'Rekomendasikan Ani' })
  await rekomendasikan.click()
  await expect(page.getByText('Layanan sedang gangguan')).toBeVisible()
  await expect(rekomendasikan).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Tunda Ani' })).toBeEnabled()
  expect(posts).toHaveLength(0)
  await rekomendasikan.click()
  await expect(page.getByTestId('cp-dec').getByRole('status')).toHaveText('Rekomendasikan: Ani tercatat.')
  await expect(page.getByText('Layanan sedang gangguan')).toHaveCount(0)
})

test('HR tetap bisa menunda walaupun atasan sudah menunda (RV-1.19)', async ({ page }) => {
  const atasan = { decision: 'hold', byName: 'Sari', at: '2026-11-19T09:00:00Z', note: null }
  const posts = await mockCp(page, [decision({ supervisor: atasan, actions: ['hold'], blockedReason: null })],
    () => decision({ supervisor: atasan, hr: { decision: 'hold', byName: 'Pengguna Contoh', at: '2026-11-19T10:00:00Z', note: null }, actions: [], blockedReason: 'held' }))
  await loginSebagai(page, 'hr', B16)
  await page.goto('/cp')
  await page.getByRole('tab', { name: 'Keputusan promosi' }).click()
  await page.getByRole('button', { name: 'Tunda Ani' }).click()
  await expect(page.getByTestId('cp-dec').getByRole('status')).toHaveText('Tunda: Ani tercatat.')
  expect(posts).toEqual([{ path: '/dna/career/decisions/e1/hr', body: { decision: 'hold' } }])
  await expect(page.getByTestId('cp-dec')).toContainText('Ditunda HR')
})

test('HR yang mencatat rekomendasi itu sendiri tidak mendapat tombol keputusan', async ({ page }) => {
  await mockCp(page, [decision({ supervisor: { decision: 'recommend', byName: 'Rina', at: '2026-11-19T09:00:00Z', note: null }, actions: [], blockedReason: 'self_recommended' })])
  await loginSebagai(page, 'hr', B16)
  await page.goto('/cp')
  await page.getByRole('tab', { name: 'Keputusan promosi' }).click()
  await expect(page.getByTestId('cp-dec')).toContainText('Anda yang merekomendasi')
  await expect(page.getByRole('button', { name: 'Setujui Ani' })).toHaveCount(0)
})

test('Menu dan rute tertutup bila flag promotion.recommendation mati', async ({ page }) => {
  await loginSebagai(page, 'hr', { flags: { 'promotion.recommendation': false } })
  await page.goto('/cp')
  await expect(page.getByRole('heading', { level: 1, name: 'Career & Promotion' })).toHaveCount(0)
})

test('HR menyetujui rekomendasi atasan; nama HR tercatat dan tombol keputusan hilang (B18 3.3 rekomendasi promosi)', async ({ page }) => {
  const rekomendasi = { decision: 'recommend', byName: 'Sari', at: '2026-11-19T09:00:00Z', note: 'Siap' }
  const posts = await mockCp(page, [decision({ supervisor: rekomendasi, actions: ['approve', 'hold'], blockedReason: null })],
    () => decision({ supervisor: rekomendasi, hr: { decision: 'approved', byName: 'Pengguna Contoh', at: '2026-11-19T10:00:00Z', note: null }, actions: [], blockedReason: 'approved' }))
  await loginSebagai(page, 'hr', B16)
  await page.goto('/cp')
  await page.getByRole('tab', { name: 'Keputusan promosi' }).click()
  await page.getByRole('button', { name: 'Setujui Ani' }).click()
  await expect(page.getByTestId('cp-dec').getByRole('status')).toHaveText('Setujui: Ani tercatat.')
  expect(posts).toEqual([{ path: '/dna/career/decisions/e1/hr', body: { decision: 'approve' } }])
  await expect(page.getByTestId('cp-dec')).toContainText('Disetujui')
  await expect(page.getByTestId('cp-dec')).toContainText('Pengguna Contoh')
  await expect(page.getByRole('button', { name: 'Setujui Ani' })).toHaveCount(0)
})

test('P3 X-3: breadcrumb "Career & Promotion" 12px di atas judul', async ({ page }) => {
  await mockCp(page, [])
  await loginSebagai(page, 'hr', B16)
  await page.goto('/cp')
  const crumb = page.getByRole('navigation', { name: 'Lokasi' })
  await expect(crumb).toHaveText('Career & Promotion')
  await expect(crumb).toHaveCSS('font-size', '12px')
})

test('P7 CP-1..9: copy mockup, label Divisi, baris dipilih lewat nama, chip status dan sub per status', async ({ page }) => {
  const m = { ...MAP, employees: [...MAP.employees, { id: 'e4', name: 'Dedi', division: 'IT', jobRoleId: 'jr1', jobRoleName: 'Engineer', level: { id: 'l1', name: 'Junior' }, programs: progs(1), okr: { achievement: 70, period: null, count: 1 }, status: 'on_track', nextLevel: { id: 'l2', name: 'Senior', requiredProgramTier: 'intermediate' }, decisionState: 'none' }] }
  await mockCp(page, [decision()])
  await mockApi(page, (req) => {
    if (cocok(req, 'GET /dna/career/map')) return { json: { data: m } }
    if (cocok(req, 'GET /dna/career/employees/e4/evidence')) {
      return { json: { data: { person: { id: 'e4', name: 'Dedi', division: 'IT', jobRoleName: 'Engineer', level: { id: 'l1', name: 'Junior' } }, status: 'on_track', nextLevel: m.employees[3]!.nextLevel,
        programsPassed: ['basic'], okr: { achievement: 70, min: 80, met: false, period: null, count: 1 }, reinterview: null, supervisorRecommendation: null } } }
    }
    return undefined
  })
  await loginSebagai(page, 'hr', B16)
  await page.goto('/cp')
  await expect(page.getByText('Seluruh divisi dan departemen.')).toBeVisible()
  await expect(page.getByText('Memenuhi syarat jenjang berikutnya')).toBeVisible()
  await expect(page.getByText('program dan kinerja ≥ 80%; belum keputusan')).toBeVisible()
  await expect(page.getByText('Belum memenuhi kompetensi jabatan', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('perlu lulus program tingkat jabatannya')).toBeVisible()
  await expect(page.getByTestId('cp-map').getByText('Divisi:', { exact: true })).toBeVisible()
  const table = page.getByTestId('cp-map').getByRole('table')
  await expect(table.getByRole('columnheader', { name: 'Bukti' })).toHaveCount(0)
  const dedi = table.getByRole('row').filter({ hasText: 'Dedi' })
  await expect(dedi.locator('.el-chip', { hasText: 'Menuju Senior' })).toHaveClass(/el-chip--review/)
  await expect(dedi).toContainText('Perlu lulus Intermediate')
  await expect(table.getByRole('row').filter({ hasText: 'Ani' })).toContainText('Program dan kinerja terpenuhi; menunggu keputusan')
  await expect(table.getByRole('row').filter({ hasText: 'Cici' })).toContainText('Kinerja saat ini 79%')
  await expect(table.getByRole('row').filter({ hasText: 'Budi' })).toContainText('Perlu lulus Basic')
  await expect(table.locator('.el-chip .el-icon')).toHaveCount(0)
  await page.getByRole('button', { name: 'Pilih Dedi' }).click()
  await expect(page.getByRole('button', { name: 'Pilih Dedi' })).toHaveAttribute('aria-current', 'true')
  await expect(page.getByTestId('cp-evidence')).toContainText('Bukti untuk Dedi')
  await expect(page.getByTestId('cp-evidence')).toContainText('AI hanya menyusun ringkasan dan tidak merekomendasikan keputusan.')
  await page.getByRole('tab', { name: 'Keputusan promosi' }).click()
  await expect(page.getByTestId('cp-dec')).toContainText('HR memutuskan setelah ada rekomendasi atasan. Memenuhi dua syarat (program dan kinerja) tidak otomatis disetujui.')
  await expect(page.getByTestId('cp-dec')).toContainText('Program dan kinerja terpenuhi')
})

// P-C C4 (docs/designs/poc30-pc.md 6.4): CP-4/CP-9 departemen di peta, bukti, dan Keputusan; CP-7 wawancara ulang dari LIM
test('P-C CP-4/7/9: kolom Divisi · Departemen, sub departemen di bukti dan Keputusan, verdict wawancara ulang', async ({ page }) => {
  const m = { ...MAP, employees: MAP.employees.map((e) => ({ ...e, department: e.id === 'e1' ? 'Platform' : null })) }
  const reinterview: Record<string, unknown> = { e1: { verdict: 'retention_drop', completedAt: '2026-11-20T03:00:00Z' }, e2: null, e3: { verdict: 'confirmed', completedAt: '2026-11-21T03:00:00Z' } }
  await mockCp(page, [decision({ employee: { id: 'e1', name: 'Ani', division: 'IT', department: 'Platform', jobRoleName: 'Engineer' } }),
    decision({ employee: { id: 'e3', name: 'Cici', division: null, department: 'Penjualan', jobRoleName: 'Account' } })])
  await mockApi(page, (req) => {
    if (cocok(req, 'GET /dna/career/map')) return { json: { data: m } }
    const ev = cocok(req, 'GET /dna/career/employees/:id/evidence')
    if (ev) {
      const p = m.employees.find((e) => e.id === ev.id)!
      return { json: { data: { person: { id: p.id, name: p.name, division: p.division, department: p.department, jobRoleName: p.jobRoleName, level: p.level }, status: p.status, nextLevel: p.nextLevel,
        programsPassed: [], okr: null, reinterview: reinterview[p.id], supervisorRecommendation: null } } }
    }
    return undefined
  })
  await loginSebagai(page, 'hr', B16)
  await page.goto('/cp')
  const table = page.getByTestId('cp-map').getByRole('table')
  await expect(table.getByRole('columnheader', { name: 'Divisi · Departemen' })).toBeVisible()
  const ani = table.getByRole('row').filter({ hasText: 'Ani' })
  await expect(ani.getByRole('cell').nth(1)).toHaveText(/^\s*IT\s*Platform\s*$/)
  await expect(table.getByRole('row').filter({ hasText: 'Budi' }).getByRole('cell').nth(1)).toHaveText(/^\s*IT\s*$/)

  const bukti = page.getByTestId('cp-evidence')
  await page.getByRole('button', { name: 'Pilih Ani' }).click()
  await expect(bukti).toContainText('IT · Platform · Engineer · Junior')
  const ulang = bukti.locator('.cp-mod').filter({ hasText: 'Wawancara ulang AI' })
  await expect(ulang.locator('b')).toHaveText('Perlu penguatan')
  await page.getByRole('button', { name: 'Pilih Budi' }).click()
  await expect(ulang.locator('b')).toHaveText('Belum ada')
  await page.getByRole('button', { name: 'Pilih Cici' }).click()
  await expect(ulang.locator('b')).toHaveText('Terkonfirmasi')
  reinterview.e2 = { verdict: 'missing', completedAt: '2026-11-22T03:00:00Z' }
  await page.getByRole('button', { name: 'Pilih Budi' }).click()
  await expect(ulang.locator('b')).toHaveText('Data belum lengkap')

  await page.getByRole('tab', { name: 'Keputusan promosi' }).click()
  const dec = page.getByTestId('cp-dec').getByRole('table')
  await expect(dec.getByRole('row').filter({ hasText: 'Ani' })).toContainText('IT · Platform')
  await expect(dec.getByRole('row').filter({ hasText: 'Cici' })).toContainText('Tanpa divisi · Penjualan')
})

// Regresi 8 Des T-07 (NFR-01): /cp melebar 441 px di 390 px setelah kolom Divisi · Departemen (#70 C4).
test('NFR-01: Career & Promotion HR tidak melebar di ponsel 390 px; tabel bergulir di wadahnya', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockCp(page, [decision({ actions: ['recommend', 'hold'], blockedReason: null })])
  await loginSebagai(page, 'hr', B16)
  await page.goto('/cp')
  await expect(page.getByTestId('cp-map')).toBeVisible()
  const muat = () => page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth')
  expect(await muat()).toBe(true)
  for (const tab of await page.getByRole('tab').all()) {
    await tab.click()
    expect(await muat(), `tab ${await tab.textContent()}`).toBe(true)
  }
})

// Kompetensi Pareto §6.6 (flag dna.pareto, keputusan user 31 Des): syarat program diganti "Pareto terpenuhi"
const PARETO = { flags: { ...B16.flags, 'dna.pareto': true } }
test('Pareto: alasan status menyebut modul Pareto, bukan kelulusan program', async ({ page }) => {
  const pareto = (met: number, total = 10) => ({ paretoMet: met === total, pareto: { met, total } })
  const map = { ...MAP, employees: [
    { ...MAP.employees[0], ...pareto(10) },
    { ...MAP.employees[1], status: 'on_track', ...pareto(4) },
    { ...MAP.employees[2], ...pareto(10) },
    { ...MAP.employees[0], id: 'e4', name: 'Dodi', ...pareto(10), decisionState: 'approved' },
    { ...MAP.employees[1], id: 'e5', name: 'Eka', status: 'no_path', level: null, nextLevel: null, programs: [], noPathReason: 'no_level', ...pareto(0, 0), pareto: null },
  ] }
  await mockApi(page, (req) => {
    if (cocok(req, 'GET /dna/career/map')) return { json: { data: map } }
    if (cocok(req, 'GET /dna/career/decisions')) return { json: { data: [] } }
    if (cocok(req, 'GET /dna/career/paths')) return { json: { data: { jobRole: null, okrMin: 80, levels: [] } } }
    return undefined
  })
  await loginSebagai(page, 'hr', PARETO)
  await page.goto('/cp')
  const m = page.getByTestId('cp-map')
  await expect(m).toContainText('Modul Pareto dan kinerja terpenuhi; menunggu keputusan')
  await expect(m).toContainText('4 dari 10 modul Pareto terpenuhi')
  await expect(m).toContainText('Modul Pareto terpenuhi, kinerja belum 80%')
  await expect(m).not.toContainText('Perlu lulus')
  // keputusan sudah tercatat: tidak lagi "menunggu keputusan"; tanpa jenjang: alasan yang benar
  await expect(m.getByRole('row', { name: /Dodi/ })).toContainText('Promosi disetujui')
  await expect(m.getByRole('row', { name: /Eka/ })).toContainText('Jenjang belum diatur')
  await expect(m.getByRole('row', { name: /Eka/ })).not.toContainText('Daftar Pareto belum diatur')
})

test('Pareto: bukti, jalur jenjang, dan tabel keputusan memakai syarat modul Pareto', async ({ page }) => {
  const pareto = { paretoMet: true, pareto: { met: 10, total: 10 } }
  const [ani] = MAP.employees
  await mockApi(page, (req) => {
    const data = (d: unknown) => ({ json: { data: d } })
    if (cocok(req, 'GET /dna/career/map')) return data({ ...MAP, employees: [{ ...ani, ...pareto }] })
    if (cocok(req, 'GET /dna/career/employees/:id/evidence')) {
      return data({ person: { id: ani!.id, name: ani!.name, division: ani!.division, jobRoleName: ani!.jobRoleName, level: ani!.level }, status: ani!.status, nextLevel: ani!.nextLevel,
        programsPassed: [], okr: { ...ani!.okr, min: 80, met: true }, reinterview: null, supervisorRecommendation: null, ...pareto })
    }
    if (cocok(req, 'GET /dna/career/decisions')) return data([decision({ requirement: { paretoMet: true, okr: { achievement: 92.5, min: 80, met: true } } })])
    if (cocok(req, 'GET /dna/career/paths')) return data({ jobRole: { id: 'jr1', name: 'Engineer' }, okrMin: 80, levels: [
      { id: 'l1', order: 0, name: 'Junior', requiredProgramTier: 'basic', moduleCount: 4, employees: 1, readyForNext: 1 },
      { id: 'l2', order: 1, name: 'Senior', requiredProgramTier: null, moduleCount: 0, employees: 0, readyForNext: 0 },
    ] })
    return undefined
  })
  await loginSebagai(page, 'hr', PARETO)
  await page.goto('/cp')
  await expect(page.getByText('modul Pareto dan kinerja ≥ 80%; belum keputusan')).toBeVisible()
  const peta = page.getByTestId('cp-map').getByRole('table')
  await expect(peta.getByRole('columnheader', { name: 'Modul Pareto terpenuhi' })).toBeVisible()
  await expect(peta.getByRole('cell', { name: '10 dari 10', exact: true })).toBeVisible()
  await expect(peta).not.toContainText(/program/i)
  await expect(page.getByTestId('cp-evidence')).toContainText('Modul Pareto terpenuhi10 dari 10')
  await page.getByRole('tab', { name: 'Jalur jenjang' }).click()
  await expect(page.getByTestId('cp-path')).toContainText('Naik ke Senior: semua modul Pareto jabatan terpenuhi dan kinerja ≥ 80%, lalu disetujui atasan dan HR.')
  await expect(page.getByTestId('cp-path')).not.toContainText('program')
  await page.getByRole('tab', { name: 'Keputusan promosi' }).click()
  await expect(page.getByTestId('cp-dec')).toContainText('Modul Pareto dan kinerja terpenuhi')
  await expect(page.getByTestId('cp-dec')).not.toContainText(/program/i)
})

for (const [siapa, noPathReason, jabatan, tertulis] of [
  ['karyawan yang daftar Pareto jabatannya belum diatur', 'no_pareto', 'Service Desk L1', 'Daftar belum diatur'],
  ['karyawan tanpa jabatan', 'no_job_role', null, 'Jabatan belum diatur'],
] as const) {
  test(`Pareto: bukti untuk ${siapa} menulis "${tertulis}", bukan kelulusan program`, async ({ page }) => {
    const [, budi] = MAP.employees
    const belum = { status: 'no_path', nextLevel: null, programs: [], noPathReason, paretoMet: false, pareto: null }
    await mockApi(page, (req) => {
      const data = (d: unknown) => ({ json: { data: d } })
      if (cocok(req, 'GET /dna/career/map')) return data({ ...MAP, employees: [{ ...budi, jobRoleName: jabatan, ...belum }] })
      if (cocok(req, 'GET /dna/career/employees/:id/evidence')) {
        return data({ person: { id: budi!.id, name: budi!.name, division: budi!.division, jobRoleName: jabatan, level: budi!.level }, ...belum,
          programsPassed: [], okr: null, reinterview: null, supervisorRecommendation: null })
      }
      if (cocok(req, 'GET /dna/career/decisions')) return data([])
      return undefined
    })
    await loginSebagai(page, 'hr', PARETO)
    await page.goto('/cp')
    const bukti = page.getByTestId('cp-evidence')
    await expect(bukti).toContainText(`Modul Pareto terpenuhi${tertulis}`)
    await expect(bukti).not.toContainText('Program lulus')
    await expect(page.getByTestId('cp-map').getByRole('row', { name: /Budi/ })).not.toContainText('Belum ada kamus')
  })
}

// Flag dimuat saat masuk, sedangkan isi peta datang dari API. Yang tampil mengikuti isi petanya.
test('Pareto baru dimatikan saat layar terbuka: judul kolom dan isinya sama-sama kembali ke program', async ({ page }) => {
  await mockCp(page, [])
  await loginSebagai(page, 'hr', PARETO)
  await page.goto('/cp')
  const peta = page.getByTestId('cp-map').getByRole('table')
  const ani = peta.getByRole('row').filter({ hasText: 'Ani' })
  await expect(ani).toContainText('Program dan kinerja terpenuhi; menunggu keputusan')
  await expect(peta.getByRole('columnheader', { name: 'Program kompetensi' })).toBeVisible()
  await expect(ani.getByText('Intermediate lulus', { exact: true })).toBeVisible()
  await expect(page.getByRole('main')).not.toContainText(/Pareto/)
})

test('Pareto: tanpa karyawan di peta, teks layarnya tetap menyebut modul Pareto', async ({ page }) => {
  await mockApi(page, (req) => (cocok(req, 'GET /dna/career/map')
    ? { json: { data: { ...MAP, kpi: { employees: 0, divisions: 0, eligible: 0, awaitingDecision: 0, belowCurrent: 0 }, divisions: [], employees: [] } } }
    : undefined))
  await loginSebagai(page, 'hr', PARETO)
  await page.goto('/cp')
  await expect(page.getByText('modul Pareto dan kinerja ≥ 80%; belum keputusan')).toBeVisible()
  await expect(page.getByRole('main')).not.toContainText(/program/i)
})
