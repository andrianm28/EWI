import { test, expect, type Page } from '@playwright/test'
import { loginSebagai } from './support/sesi'
import { mockApi, cocok } from './support/api'

// B4 Developmental Needs (spek: docs/designs/b4-developmental-needs.md). API di-mock lewat support/ (B18 4.2);
// alur yang sama terhadap API sungguhan: apps/api/tests/integration/alur-dna-pengembangan.test.js.
const B4 = { flags: { 'dna.development': true } }

const status = (o = {}) => ({ status: 'available', tool1: true, tool2: true, tool3: true, competencyCount: 3, approvedCount: 1, approved: false, assessedCompetencyCount: 2, ...o })
const OVERVIEW = {
  jobs: [
    { id: 'jr1', name: 'Engineer Service Delivery', division: 'IT', dictionary: 'available', competencyCount: 3 },
    { id: 'jr2', name: 'Solution Architect', division: 'IT', dictionary: 'none', competencyCount: 0 },
  ],
  selectedJobRoleId: 'jr1',
  kpi: { employees: 2, jobFunctions: 1, competencies: 3, jobsWithDictionary: 1, jobsTotal: 2 },
  stageDistribution: [
    { stage: 'basic', count: 1, percent: 50 }, { stage: 'intermediate', count: 0, percent: 0 }, { stage: 'advanced', count: 0, percent: 0 },
    { stage: 'done', count: 1, percent: 50 }, { stage: 'not_assessed', count: 0, percent: 0 },
  ],
  dictionary: status(),
}
const COMPS = [
  { id: 'c1', code: 'ST-B1', name: 'Fondasi layanan', stream: 'Specific Technical', programTier: 'basic', requiredScore: 3, approvedAt: null, jobFunctionIds: ['jf1'] },
  { id: 'c2', code: 'TC-I1', name: 'Automation', stream: 'Technical', programTier: 'intermediate', requiredScore: 3, approvedAt: null, jobFunctionIds: [] },
]

const JABATAN = { id: 'jr1', name: 'Engineer Service Delivery' }
const JOB_FUNCTIONS = [{ id: 'jf1', order: 1, name: 'Penanganan insiden', competencyCount: 1 }]
const CURRICULUM = { jobRole: JABATAN, untiered: 1, tiers: [
  { tier: 'basic', count: 1, modules: [{ id: 'c1', code: 'ST-B1', name: 'Fondasi layanan', stream: 'Specific Technical' }] },
  { tier: 'intermediate', count: 1, modules: [{ id: 'c2', code: 'TC-I1', name: 'Automation', stream: 'Technical' }] },
  { tier: 'advanced', count: 0, modules: [] },
] }
const EMPLOYEES = [
  { id: 'e1', name: 'Ani', stage: 'basic', met: 0, assessed: 1, total: 2, focus: ['ST-B1'] },
  { id: 'e2', name: 'Budi', stage: 'done', met: 2, assessed: 2, total: 2, focus: [] },
]
function plan(id: string, name: string, stage: 'basic' | 'done', score: number) {
  return {
    person: { id, name, jobRoleId: 'jr1', jobRoleName: JABATAN.name }, stage, met: stage === 'done' ? 2 : 0, assessed: stage === 'done' ? 2 : 1, total: 2, untiered: 1,
    focus: stage === 'done' ? [] : ['ST-B1'], advice: stage === 'done' ? 'Semua modul yang dinilai tercapai.' : 'Fokus pada modul Basic yang belum tercapai: ST-B1.',
    tiers: [
      { tier: 'basic', modules: [{ competencyId: 'c1', code: 'ST-B1', name: 'Fondasi layanan', stream: null, score, target: 3, status: score >= 3 ? 'met' : 'develop', mastery: score >= 3 ? 'mastered' : 'not_yet' }] },
      { tier: 'intermediate', modules: [{ competencyId: 'c2', code: 'TC-I1', name: 'Automation', stream: null, score: stage === 'done' ? 3 : null, target: 3, status: stage === 'done' ? 'met' : 'not_assessed', mastery: null }] },
      { tier: 'advanced', modules: [] },
    ],
  }
}
const PLANS: Record<string, unknown> = { e1: plan('e1', 'Ani', 'basic', 1), e2: plan('e2', 'Budi', 'done', 3) }

/** Mock API B4 lewat support/ (B18). `state.overview` boleh diganti test; `calls` mencatat query kamus. */
async function mockDna(page: Page) {
  const state = { calls: [] as string[], approved: false, overview: OVERVIEW as Record<string, unknown>, dict: {} as Record<string, unknown>, pareto: [] as unknown[], paretoStatus: 200 }
  const dictStatus = () => status({ ...(state.approved ? { approvedCount: 3, approved: true } : {}), ...state.dict })
  await mockApi(page, (req) => {
    const data = (d: unknown) => ({ json: { data: d } })
    if (cocok(req, 'GET /dna/development/overview')) return data({ ...state.overview, dictionary: dictStatus() })
    if (cocok(req, 'GET /dna/job-roles/jr1/dictionary')) {
      if (req.query.toString()) state.calls.push(`?${req.query.toString()}`)
      const tier = req.query.get('tier'); const jf = req.query.get('jobFunctionId')
      const rows = COMPS.filter((c) => (!tier || c.programTier === tier) && (!jf || c.jobFunctionIds.includes(jf)))
      return data({ jobRole: JABATAN, jobFunctions: JOB_FUNCTIONS, competencies: rows, dictionary: dictStatus() })
    }
    if (cocok(req, 'POST /dna/job-roles/jr1/dictionary/approve')) { state.approved = true; return data({ approved: 2 }) }
    if (cocok(req, 'GET /dna/job-roles/jr1/curriculum')) return data(CURRICULUM)
    const tolakPareto = { status: state.paretoStatus, json: { error: { code: 'FORBIDDEN', message: 'Kompetensi Pareto belum diaktifkan untuk organisasi Anda' } } }
    if (cocok(req, 'GET /dna/job-roles/jr1/pareto')) return state.paretoStatus === 200 ? data(state.pareto) : tolakPareto
    // Blok penugasan Pareto dan usulan skor ikut dimuat saat dna.pareto menyala
    if (cocok(req, 'GET /dna/employees/:id/pareto-plan')) return state.paretoStatus === 200 ? data({ competencies: [] }) : tolakPareto
    if (cocok(req, 'GET /dna/interview/score-proposals')) return data([])
    if (cocok(req, 'GET /dna/development/employees')) return data(EMPLOYEES)
    const p = cocok(req, 'GET /dna/employees/:id/development-plan')
    if (p && PLANS[p.id]) return data(PLANS[p.id])
    return undefined
  })
  return state
}

/** Halaman POC /m/dna memanggil endpoint DNA lama; isinya tidak diuji di sini. */
const mockPocDna = (page: Page) => mockApi(page, (req) => (req.method === 'GET' && req.path.startsWith('/dna/') && !req.path.startsWith('/dna/development/') ? { json: { data: [] } } : undefined))

test('HR: ringkasan, kamus dengan filter dan pengesahan, kurikulum, dan rencana pegawai', async ({ page }) => {
  const { calls } = await mockDna(page)
  await loginSebagai(page, 'hr', B4)
  await page.goto('/dna')
  await expect(page.getByRole('heading', { level: 1, name: 'Developmental Needs' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Solution Architect/ })).toBeDisabled()
  const dash = page.getByTestId('dn-dash')
  await expect(dash).toContainText('1 / 2')
  await expect(dash).toContainText('Tuntas')
  await expect(page.getByTestId('dn-status')).toContainText('menunggu pengesahan HR')

  await page.getByRole('tab', { name: 'Kamus kompetensi' }).click()
  const kamus = page.getByTestId('dn-kamus')
  await expect(kamus.getByRole('row')).toHaveCount(3)
  await kamus.getByRole('button', { name: /JF1/ }).click()
  await expect(page.getByTestId('dn-kamus-note')).toContainText('JF1: Penanganan insiden')
  await expect(kamus.getByRole('row')).toHaveCount(2)
  await kamus.getByRole('button', { name: /JF1/ }).click()
  await page.getByRole('group', { name: 'Level program' }).getByRole('button', { name: 'Intermediate' }).click()
  await expect(kamus).toContainText('TC-I1')
  await expect(kamus).not.toContainText('ST-B1')
  expect(calls).toContain('?tier=intermediate')
  // UAT ProDev 17 Des: pengesahan tampil di atas tabel, bukan di bawah 48 baris kamus
  const sahkan = page.getByTestId('dn-kamus-sahkan')
  await expect(sahkan).toContainText('1 dari 3 kompetensi sudah disahkan. Kamus belum dipakai sebagai target di Training Needs sebelum disahkan HR.')
  const hasil = page.getByTestId('dn-kamus-sahkan-hasil')
  await expect(hasil).toHaveAttribute('role', 'status') // wilayah pengumuman sudah ada sebelum pesan muncul
  const tombol = kamus.getByRole('button', { name: 'Sahkan kamus' })
  await expect(tombol).toHaveCount(1)
  const yTombol = (await tombol.boundingBox())!.y
  const yTabel = (await kamus.getByRole('table').boundingBox())!.y
  expect(yTombol).toBeLessThan(yTabel)
  await tombol.click()
  await expect(hasil).toHaveText('2 kompetensi disahkan.')
  await expect(hasil).toBeFocused()
  await expect(sahkan).toHaveCount(0)
  await expect(kamus.getByRole('button', { name: 'Sahkan kamus' })).toHaveCount(0)

  await page.getByRole('tab', { name: 'Kurikulum Basic · Intermediate · Advanced' }).click()
  await expect(page.getByTestId('dn-kur')).toContainText('1 kompetensi belum punya level program')
  await expect(page.getByTestId('dn-kur')).toContainText('Automation')

  await page.getByRole('tab', { name: 'Kebutuhan pengembangan pegawai' }).click()
  // A4: cakupan tampil di tabel bila belum semua modul dinilai
  await expect(page.getByRole('row', { name: /Ani/ })).toContainText('dinilai 1 dari 2')
  await expect(page.getByRole('row', { name: /Budi/ })).not.toContainText('dinilai 2 dari')
  await expect(page.getByTestId('dn-plan')).toContainText('Rencana pengembangan: Ani')
  await expect(page.getByTestId('dn-plan')).toContainText('Perlu dikembangkan')
  await expect(page.getByTestId('dn-plan')).toContainText('Baru 1 dari 2 modul yang dinilai')
  await page.getByRole('button', { name: 'Budi', exact: true }).click()
  await expect(page.getByTestId('dn-plan')).toContainText('Tahap Tuntas')
})

test('Atasan tidak melihat tombol pengesahan; tanpa jabatan berkamus tampil petunjuk', async ({ page }) => {
  const state = await mockDna(page)
  await loginSebagai(page, 'atasan', B4)
  await page.goto('/dna')
  await page.getByRole('tab', { name: 'Kamus kompetensi' }).click()
  await expect(page.getByTestId('dn-kamus')).toContainText('Fondasi layanan')
  await expect(page.getByRole('button', { name: 'Sahkan kamus' })).toHaveCount(0)

  state.overview = { ...OVERVIEW, jobs: [OVERVIEW.jobs[1]], selectedJobRoleId: null }
  await page.reload()
  await expect(page.getByTestId('dn-empty')).toContainText('Belum ada jabatan yang punya kamus kompetensi')
})

test('flag dna.development mati, atau akun karyawan: /dna diarahkan ke halaman POC /m/dna', async ({ page }) => {
  await mockDna(page)
  await mockPocDna(page)
  await loginSebagai(page, 'hr', { flags: { 'dna.development': false } })
  await page.goto('/dna')
  await expect(page).toHaveURL(/\/m\/dna$/)
  await expect(page.getByTestId('dn-jobs')).toHaveCount(0)
})

test('karyawan membuka menu Developmental Needs: diarahkan ke halaman POC, bukan layar B4', async ({ page }) => {
  await mockDna(page)
  await mockPocDna(page)
  await loginSebagai(page, 'karyawan', B4)
  await page.goto('/dna')
  await expect(page).toHaveURL(/\/m\/dna$/)
})

// Integrasi poc30 (drift P-A): b4Open memakai peran aktif tampilan, bukan semua peran akun (kelas celah yang sama dengan A1).
// Akun HR yang juga role_leader di tampilan Atasan memakai token role_leader; API B4 menolaknya, jadi diarahkan ke POC.
test('b4Open: HR + role_leader di tampilan Atasan diarahkan ke POC; di tampilan HR layar B4 terbuka', async ({ page }) => {
  await mockDna(page)
  await mockPocDna(page)
  const state = { role: 'role_leader', view: 'atasan' }
  const roles = [{ role: 'hr_admin', view: 'hr', label: 'HR / L&D' }, { role: 'role_leader', view: 'atasan', label: 'Atasan' }, { role: 'learner', view: 'karyawan', label: 'Karyawan (saya)' }]
  await mockApi(page, (req) => {
    if (cocok(req, 'GET /me/access')) return { json: { submodules: ['dna'], products: ['full_suite'], flags: { 'module.dna': true, 'dna.development': true }, roles, role: state.role, view: state.view } }
    return undefined
  })
  await loginSebagai(page, 'hr', { ...B4, peranLain: ['atasan'] })
  await page.goto('/dna')
  await expect(page).toHaveURL(/\/m\/dna$/)

  state.role = 'hr_admin'; state.view = 'hr'
  await page.reload()
  await page.goto('/dna')
  await expect(page).toHaveURL(/^https?:\/\/[^/]+\/dna$/)
  await expect(page.getByTestId('dn-jobs')).toBeVisible()
})

// Paritas P3 (docs/designs/paritas-mockup/p3-komponen-bersama.md)
test('P3 DN-1/DN-2: breadcrumb 12px; kartu Agen AI tanpa tombol bila daftar wawancara AI tertutup', async ({ page }) => {
  await mockDna(page)
  await loginSebagai(page, 'hr', B4)
  await page.goto('/dna')
  const crumb = page.getByRole('navigation', { name: 'Lokasi' })
  await expect(crumb).toHaveText(/Learning Needs Analysis\s*›\s*Developmental Needs/)
  await expect(crumb).toHaveCSS('font-size', '12px')
  const kartu = page.getByTestId('dn-agen')
  await expect(kartu.getByRole('heading', { name: 'Agen AI · Validasi kamus kompetensi' })).toBeVisible()
  await expect(kartu).toContainText('Pilot')
  await expect(kartu).toContainText('AI mewawancarai atasan pemilik jabatan untuk memvalidasi hasil DACUM, lalu karyawan jabatan itu untuk menilai posisi mereka pada tingkat Basic, Intermediate, Advanced.')
  await expect(kartu.getByRole('link')).toHaveCount(0)
})

// DN-1 (bug 8 Des): "Buka wawancara AI" dulu membuka wawancara Core Competencies (/cc?tab=aiv, /aiv). Kini ke wawancara
// AI khusus Developmental Needs; tanpa flag dna.interview tombol tidak tampil walau cca.interview menyala.
test('DN-1: "Buka wawancara AI" ke /dna/wawancara untuk HR dan atasan, bukan ke Core Competencies', async ({ page }) => {
  await mockDna(page)
  await loginSebagai(page, 'hr', { flags: { 'dna.development': true, 'cca.interview': true, 'dna.interview': true } })
  await page.goto('/dna')
  await expect(page.getByTestId('dn-agen').getByRole('link', { name: 'Buka wawancara AI' })).toHaveAttribute('href', '/dna/wawancara')
})

test('DN-1: atasan dengan dna.interview ke /dna/wawancara; tanpa flag tidak ada tombol walau cca.interview menyala', async ({ page }) => {
  await mockDna(page)
  await loginSebagai(page, 'atasan', { flags: { 'dna.development': true, 'cca.interview': true, 'dna.interview': true } })
  await page.goto('/dna')
  await expect(page.getByTestId('dn-agen').getByRole('link', { name: 'Buka wawancara AI' })).toHaveAttribute('href', '/dna/wawancara')
  await loginSebagai(page, 'atasan', { flags: { 'dna.development': true, 'cca.interview': true } })
  await page.goto('/dna')
  await expect(page.getByTestId('dn-agen')).toBeVisible()
  await expect(page.getByTestId('dn-agen').getByRole('link')).toHaveCount(0)
})

// Paritas P5 (docs/designs/paritas-mockup/p5-lna.md)
test('P5 DN-3/DN-4/DN-11/DN-13/DN-14: label tab dan copy mockup, judul kurikulum satu baris, chip tahap per tingkat', async ({ page }) => {
  await mockDna(page)
  await loginSebagai(page, 'hr', B4)
  await page.goto('/dna')
  await expect(page.getByRole('tab')).toHaveText(['Ringkasan', 'Kamus kompetensi', 'Kurikulum Basic · Intermediate · Advanced', 'Kebutuhan pengembangan pegawai'])
  await expect(page.getByText('Jabatan lain akan muncul di pilihan di atas setelah kamusnya dibuat lewat DACUM.')).toBeVisible()
  await page.getByRole('tab', { name: 'Kurikulum Basic · Intermediate · Advanced' }).click()
  await expect(page.getByTestId('dn-kur').getByRole('heading', { level: 2 }).first()).toHaveText(/^Basic · \d+ modul$/)
  await page.getByRole('tab', { name: 'Kebutuhan pengembangan pegawai' }).click()
  const ani = page.getByRole('row', { name: /Ani/ })
  await expect(ani.locator('.el-chip').first()).toHaveClass(/el-chip--review/)
  await expect(page.getByRole('row', { name: /Budi/ }).locator('.el-chip').first()).toHaveClass(/el-chip--success/)
  await expect(ani.getByRole('cell').nth(2)).not.toHaveCSS('text-align', 'right')
})

test('paritas DN-5/DN-6/DN-9/DN-12: note KPI kamus, copy status kamus, catatan kamus mockup, baris pegawai bisa diklik dan tersorot', async ({ page }) => {
  await mockDna(page)
  await loginSebagai(page, 'hr', B4)
  await page.goto('/dna')
  const kpi = page.locator('.el-kpi').filter({ hasText: 'Jabatan dengan kamus' })
  await expect(kpi.locator('.el-kpi__note')).toHaveText('1 lainnya belum dibuat')
  await expect(page.getByTestId('dn-status')).toContainText('Kamus disusun dari lokakarya DACUM dan menunggu pengesahan HR sebelum dipakai sebagai target di Training Needs.')
  await expect(page.getByTestId('dn-status')).not.toContainText('1 dari 3')

  await page.getByRole('tab', { name: 'Kamus kompetensi' }).click()
  await expect(page.getByTestId('dn-kamus-note')).toHaveText('Engineer Service Delivery (2 dari 3 modul sudah memiliki data asesmen)')
  await page.getByTestId('dn-kamus').getByRole('button', { name: /JF1/ }).click()
  await expect(page.getByTestId('dn-kamus-note')).toHaveText('Engineer Service Delivery · JF1: Penanganan insiden (2 dari 3 modul sudah memiliki data asesmen)')

  await page.getByRole('tab', { name: 'Kebutuhan pengembangan pegawai' }).click()
  const peg = page.getByTestId('dn-peg')
  await expect(peg).toContainText('Klik baris untuk melihat rencana lengkap.')
  await expect(peg.getByRole('columnheader')).toHaveText(['Pegawai', 'Tahap saat ini', 'Modul tercapai', 'Fokus pengembangan'])
  await expect(page.getByRole('row', { name: /Ani/ })).toHaveClass(/is-selected/)
  await page.getByRole('row', { name: /Budi/ }).getByRole('cell').nth(1).click()
  await expect(page.getByTestId('dn-plan')).toContainText('Rencana pengembangan: Budi')
  await expect(page.getByRole('row', { name: /Budi/ })).toHaveClass(/is-selected/)
  await expect(page.getByRole('row', { name: /Ani/ })).not.toHaveClass(/is-selected/)
  // review egm: status terpilih juga terbaca pembaca layar lewat aria-current pada tombol nama
  await expect(page.getByRole('button', { name: 'Budi', exact: true })).toHaveAttribute('aria-current', 'true')
  await expect(page.getByRole('button', { name: 'Ani', exact: true })).not.toHaveAttribute('aria-current', /.*/)
  // review egm: sorotan bertahan saat baris terpilih di-hover, di tema terang dan gelap
  const sel = page.getByRole('row', { name: /Budi/ }).getByRole('cell').nth(2)
  await sel.hover()
  await expect(sel).toHaveCSS('background-color', 'rgb(236, 239, 245)')
  await page.evaluate("document.documentElement.dataset.theme = 'dark'")
  await expect(sel).toHaveCSS('background-color', 'rgb(39, 42, 47)')
})

test('review egm: rencana yang tiba belakangan tidak menimpa pegawai yang baru dipilih', async ({ page }) => {
  await mockDna(page)
  await loginSebagai(page, 'hr', B4)
  // rencana Ani (dibuka otomatis) sengaja lambat; Budi dipilih sebelum rencana Ani tiba
  let aniTiba = false
  await mockApi(page, async (req) => {
    if (!cocok(req, 'GET /dna/employees/e1/development-plan')) return undefined
    await new Promise((ok) => setTimeout(ok, 1200))
    aniTiba = true
    return { json: { data: PLANS.e1 } }
  })
  await page.goto('/dna')
  await page.getByRole('tab', { name: 'Kebutuhan pengembangan pegawai' }).click()
  await page.getByRole('button', { name: 'Budi', exact: true }).click()
  await expect(page.getByTestId('dn-plan')).toContainText('Rencana pengembangan: Budi')
  await expect.poll(() => aniTiba).toBe(true)
  await page.waitForTimeout(100)
  await expect(page.getByTestId('dn-plan')).toContainText('Rencana pengembangan: Budi')
  await expect(page.getByRole('row', { name: /Budi/ })).toHaveClass(/is-selected/)
})

// P-C C2 (docs/designs/poc30-pc.md 6.2): DN-7 tautan impor ke Konfigurasi hanya bila boleh; DN-8 kartu JF kode + nama; DN-15 tingkat kosong tanpa teks
test('P-C DN-7: tautan impor ke Impor data & integrasi hanya untuk akun yang punya tampilan Admin Tenant', async ({ page }) => {
  const state = await mockDna(page)
  await loginSebagai(page, 'hr', { flags: { ...B4.flags, 'admin.tenant': true, 'dashboard.main': true }, peranLain: ['admin'] })
  const tampilan = page.getByRole('group', { name: 'Tampilan' })
  await tampilan.getByRole('button', { name: 'HR / L&D' }).click()
  await expect(tampilan.getByRole('button', { name: 'HR / L&D' })).toHaveAttribute('aria-pressed', 'true')
  await page.goto('/dna')
  await expect(page.getByRole('link', { name: 'Impor data dan hasil asesmen per karyawan' })).toHaveAttribute('href', '/admin/impor')
  state.overview = { ...OVERVIEW, jobs: [OVERVIEW.jobs[1]], selectedJobRoleId: null }
  await page.reload()
  await expect(page.getByTestId('dn-empty').getByRole('link')).toHaveAttribute('href', '/admin/impor')

  const lain = await page.context().newPage()
  const s2 = await mockDna(lain)
  await loginSebagai(lain, 'hr', { flags: { ...B4.flags, 'admin.tenant': true } })
  await lain.goto('/dna')
  await expect(lain.getByTestId('dn-dash')).toBeVisible()
  await expect(lain.getByRole('link', { name: 'Impor data dan hasil asesmen per karyawan' })).toHaveCount(0)
  s2.overview = { ...OVERVIEW, jobs: [OVERVIEW.jobs[1]], selectedJobRoleId: null }
  await lain.reload()
  await expect(lain.getByTestId('dn-empty')).toContainText('Kamus dibuat dari hasil DACUM lewat impor kamus kompetensi.')
  await expect(lain.getByTestId('dn-empty').getByRole('link')).toHaveCount(0)
})

test('P-C DN-8/DN-15: kartu JF hanya kode + nama; kartu tingkat rencana tanpa modul kosong secara visual', async ({ page }) => {
  await mockDna(page)
  await loginSebagai(page, 'hr', B4)
  await page.goto('/dna')
  await page.getByRole('tab', { name: 'Kamus kompetensi' }).click()
  const jf1 = page.getByTestId('dn-kamus').getByRole('button', { name: /JF1/ })
  await expect(jf1).toHaveText(/^\s*JF1\s*Penanganan insiden\s*$/)
  await page.getByRole('tab', { name: 'Kebutuhan pengembangan pegawai' }).click()
  const advanced = page.getByTestId('dn-plan').locator('.el-card').filter({ has: page.getByRole('heading', { name: 'Advanced' }) })
  await expect(advanced.locator('p')).toHaveCount(0)
  await expect(advanced.locator('.el-sr-only')).toHaveText('Belum ada modul.')
})

test('temuan UAT 10 Des (T1): kamus tanpa Level Program memberi catatan di tab pegawai, bukan diam-diam "Belum dinilai"', async ({ page }) => {
  const state = await mockDna(page)
  state.dict = { tool3: false }
  await loginSebagai(page, 'hr', B4)
  await page.goto('/dna')
  await page.getByRole('tab', { name: 'Kebutuhan pengembangan pegawai' }).click()
  await expect(page.getByTestId('dn-tanpa-level')).toContainText('Kamus Engineer Service Delivery belum punya Level Program (Basic, Intermediate, Advanced)')
  // kamus bertingkat: tanpa catatan
  state.dict = {}
  await page.reload()
  await page.getByRole('tab', { name: 'Kebutuhan pengembangan pegawai' }).click()
  await expect(page.getByTestId('dn-peg')).toContainText('Klik baris untuk melihat rencana lengkap.')
  await expect(page.getByTestId('dn-tanpa-level')).toHaveCount(0)
})


// RV-1.32 (MoM UAT 23 Des butir 7): dengan dna.pareto, rencana pegawai membuka modul Pareto lebih dulu dengan hitungan
// "n dari N modul Pareto terpenuhi"; kurikulum lengkap dibuka lewat satu tombol di halaman yang sama. Daftar Pareto dari API
// (PR #108), tidak ditulis di kode.
const PARETO = [
  { competencyId: 'c1', code: 'ST-B1', name: 'Fondasi layanan', programTier: 'basic', requiredScore: 3, rank: 1 },
  { competencyId: 'c2', code: 'TC-I1', name: 'Automation', programTier: 'intermediate', requiredScore: 3, rank: 2 },
]
test('RV-1.32: rencana pegawai membuka modul Pareto dulu, hitungan Pareto, dan tombol kurikulum lengkap', async ({ page }) => {
  const state = await mockDna(page)
  state.pareto = PARETO
  await loginSebagai(page, 'hr', { flags: { ...B4.flags, 'dna.pareto': true } })
  await page.goto('/dna?tab=peg')
  const planCard = page.getByTestId('dn-plan')
  await expect(planCard).toContainText('Rencana pengembangan: Ani')
  const pareto = planCard.getByTestId('dn-pareto')
  await expect(pareto.getByRole('heading', { name: 'Modul Pareto' })).toBeVisible()
  await expect(pareto).toContainText('0 dari 2 modul Pareto terpenuhi')
  await expect(pareto).toContainText('1 belum dinilai')
  await expect(pareto.getByRole('listitem')).toHaveCount(2)
  await expect(pareto.getByRole('listitem').first()).toContainText('ST-B1')
  await expect(pareto.getByRole('listitem').first()).toContainText('Perlu dikembangkan')
  await expect(pareto.getByRole('listitem').nth(1)).toContainText('Belum dinilai')
  const toggle = planCard.getByRole('button', { name: 'Tampilkan kurikulum lengkap' })
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(planCard.getByRole('heading', { name: 'Basic', exact: true })).toHaveCount(0)
  await toggle.click()
  await expect(planCard.getByRole('button', { name: 'Sembunyikan kurikulum lengkap' })).toHaveAttribute('aria-expanded', 'true')
  await expect(planCard.getByRole('heading', { name: 'Basic', exact: true })).toBeVisible()
  // Kolom tabel diperjelas: hitungannya semua kompetensi yang sudah dinilai, bukan modul Pareto
  await expect(page.getByRole('columnheader', { name: /Kompetensi terpenuhi/ })).toBeVisible()
  await page.getByRole('button', { name: 'Budi', exact: true }).click()
  await expect(planCard.getByTestId('dn-pareto')).toContainText('2 dari 2 modul Pareto terpenuhi')
})

test('RV-1.32: daftar Pareto kosong, rencana tampil seperti biasa', async ({ page }) => {
  await mockDna(page)
  await loginSebagai(page, 'hr', { flags: { ...B4.flags, 'dna.pareto': true } })
  await page.goto('/dna?tab=peg')
  await expect(page.getByTestId('dn-plan')).toContainText('Rencana pengembangan: Ani')
  await expect(page.getByTestId('dn-pareto')).toHaveCount(0)
  await expect(page.getByTestId('dn-plan').getByRole('heading', { name: 'Basic', exact: true })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'Modul tercapai' })).toBeVisible()
})

test('RV-1.32: flag dna.pareto mati, daftar tidak diminta dan rencana tampil seperti biasa', async ({ page }) => {
  const state = await mockDna(page)
  state.pareto = PARETO
  const diminta: string[] = []
  page.on('request', (r) => { if (/\/api\/dna\/job-roles\/[^/]+\/pareto$/.test(r.url())) diminta.push(r.url()) })
  await loginSebagai(page, 'hr', B4)
  await page.goto('/dna?tab=peg')
  await expect(page.getByTestId('dn-plan').getByRole('heading', { name: 'Basic', exact: true })).toBeVisible()
  await expect(page.getByTestId('dn-pareto')).toHaveCount(0)
  expect(diminta).toEqual([])
})

test('RV-1.32: API Pareto menolak, tanpa galat halaman dan kurikulum tetap tampil', async ({ page }) => {
  const state = await mockDna(page)
  state.paretoStatus = 403
  await loginSebagai(page, 'hr', { flags: { ...B4.flags, 'dna.pareto': true } })
  await page.goto('/dna?tab=peg')
  await expect(page.getByTestId('dn-plan').getByRole('heading', { name: 'Basic', exact: true })).toBeVisible()
  await expect(page.getByTestId('dn-pareto')).toHaveCount(0)
  await expect(page.getByRole('alert').filter({ hasText: /Pareto/ })).toHaveCount(0)
  await expect(page.getByText('Kompetensi Pareto belum diaktifkan')).toHaveCount(0)
})

// Review gabungan 31 Des: modul Pareto berstatus locked (tingkat di atas tahap karyawan) tidak ditulis "Belum dibuka" di
// bagian Modul Pareto, karena Penugasan modul Pareto (PR #108) tidak menunggu urutan tingkat
test('RV-1.32: modul Pareto yang terkunci di kurikulum ditulis Perlu dikembangkan di bagian Modul Pareto', async ({ page }) => {
  const state = await mockDna(page)
  state.pareto = PARETO
  const p = plan('e1', 'Ani', 'basic', 1) as { tiers: { modules: { status: string; score: number | null }[] }[] }
  p.tiers[1]!.modules[0] = { ...p.tiers[1]!.modules[0]!, status: 'locked', score: 2 }
  await page.route('**/api/dna/employees/e1/development-plan', (r) => r.fulfill({ json: { data: p } }))
  await loginSebagai(page, 'hr', { flags: { ...B4.flags, 'dna.pareto': true } })
  await page.goto('/dna?tab=peg')
  const pareto = page.getByTestId('dn-pareto')
  await expect(pareto.getByRole('listitem').nth(1)).toContainText('Perlu dikembangkan')
  await expect(pareto).not.toContainText('Belum dibuka')
  await page.getByRole('button', { name: 'Tampilkan kurikulum lengkap' }).click()
  await expect(page.getByTestId('dn-plan')).toContainText('Belum dibuka')
})

test('RV-1.32: kompetensi Pareto yang tidak ada di rencana ditulis terpisah', async ({ page }) => {
  const state = await mockDna(page)
  state.pareto = [...PARETO, { competencyId: 'c9', code: 'ST-X9', name: 'Kompetensi lama', programTier: 'basic', requiredScore: 3, rank: 3 }]
  await loginSebagai(page, 'hr', { flags: { ...B4.flags, 'dna.pareto': true } })
  await page.goto('/dna?tab=peg')
  const pareto = page.getByTestId('dn-pareto')
  await expect(pareto).toContainText('0 dari 3 modul Pareto terpenuhi, 1 belum dinilai, 1 tidak ada di rencana')
  await expect(pareto.getByRole('listitem').nth(2)).toContainText('Tidak ada di rencana')
})
