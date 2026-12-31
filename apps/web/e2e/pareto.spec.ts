import { test, expect, type Page } from '@playwright/test'
import { loginSebagai } from './support/sesi'
import { mockApi, cocok, type PermintaanApi } from './support/api'

// Kompetensi Pareto (docs/designs/pareto-wawancara-kompetensi.md §7): usulan skor dengan gap perkiraan, lalu blok
// "Modul Pareto" di Kebutuhan pengembangan pegawai (tugaskan modul, modul belum tersedia). API di-mock; alur yang sama
// terhadap API sungguhan: apps/api/tests/integration/dna-pareto.test.js. Nama kompetensi contoh, bukan daftar Pareto sah.
const FLAGS = { 'dna.development': true, 'dna.pareto': true }
const JR = { id: 'jr1', name: 'Service Desk L1' }
const OVERVIEW = {
  jobs: [{ id: 'jr1', name: JR.name, division: 'IT', dictionary: 'available', competencyCount: 2 }], selectedJobRoleId: 'jr1',
  kpi: { employees: 1, jobFunctions: 0, competencies: 2, jobsWithDictionary: 1, jobsTotal: 1 },
  stageDistribution: [], dictionary: { status: 'available', tool1: false, tool2: true, tool3: true, competencyCount: 2, approvedCount: 2, approved: true, assessedCompetencyCount: 1 },
}
const KOMP = [
  { id: 'c1', code: 'KP-01', name: 'Kompetensi contoh satu', programTier: 'basic', requiredScore: 3, rank: 1 },
  { id: 'c2', code: 'KP-02', name: 'Kompetensi contoh dua', programTier: 'basic', requiredScore: 3, rank: 2 },
]

async function mock(page: Page, { adaCourse = true } = {}) {
  const tulis: PermintaanApi[] = []
  const st = { assigned: false }
  await mockApi(page, (req) => {
    const data = (d: unknown, status = 200) => ({ status, json: { data: d } })
    if (req.method !== 'GET' && req.path.startsWith('/dna/')) tulis.push(req)
    if (cocok(req, 'GET /dna/development/overview')) return data(OVERVIEW)
    if (cocok(req, 'GET /dna/job-roles/jr1/dictionary')) {
      return data({ jobRole: JR, jobFunctions: [], competencies: KOMP.map((k) => ({ ...k, stream: null, approvedAt: '2026-12-01T00:00:00Z', jobFunctionIds: [] })), dictionary: OVERVIEW.dictionary })
    }
    if (cocok(req, 'GET /dna/job-roles/jr1/pareto')) return data(KOMP.map((k) => ({ competencyId: k.id, code: k.code, name: k.name, programTier: k.programTier, requiredScore: 3, rank: k.rank })))
    if (cocok(req, 'GET /dna/competencies')) return data(KOMP.map((k) => ({ id: k.id, code: k.code, name: k.name, programTier: k.programTier, kind: 'job', jobRoleId: 'jr1' })))
    if (cocok(req, 'GET /dna/interview/dictionary-proposals')) return data([])
    if (cocok(req, 'GET /dna/development/employees')) return data([{ id: 'e1', name: 'Ani', stage: 'basic', met: 1, assessed: 1, total: 2, focus: [] }])
    if (cocok(req, 'GET /dna/employees/:id/development-plan')) {
      return data({ person: { id: 'e1', name: 'Ani', jobRoleId: 'jr1', jobRoleName: JR.name }, stage: 'basic', met: 0, assessed: 1, total: 2, untiered: 0, focus: [], advice: 'Fokus modul Pareto.', tiers: [], pareto: { total: 2, met: 0, assessed: 1 } })
    }
    if (cocok(req, 'GET /dna/employees/:id/pareto-plan')) {
      return data({ competencies: [
        { competencyId: 'c1', code: 'KP-01', name: KOMP[0]!.name, rank: 1, score: 2, target: 3, gapPercent: 33, status: 'gap',
          course: adaCourse ? { source: 'elitementor', ref: 'EM-01', title: 'Course contoh' } : null, module: null,
          plan: st.assigned ? { id: 'pl-1', status: 'new', assignmentStatus: 'sent', active: true } : null },
        { competencyId: 'c2', code: 'KP-02', name: KOMP[1]!.name, rank: 2, score: null, target: 3, gapPercent: null, status: 'not_assessed', course: null, module: null, plan: null },
      ] })
    }
    if (cocok(req, 'POST /dna/employees/:id/pareto-plan')) { st.assigned = true; return data({ plan: { id: 'pl-1' }, assignment: { status: 'sent' } }, 201) }
    if (cocok(req, 'GET /dna/interview/score-proposals')) {
      return data([{
        id: 's-1', user: { id: 'e1', name: 'Ani' }, competency: { id: 'c1', code: 'KP-01', name: KOMP[0]!.name, programTier: 'basic' },
        score: 2, scoreSecond: 2, agreement: true, confidence: 0.7, evidence: 'Cerita karyawan.', current: null, completedAt: '2026-12-31T01:00:00Z',
        gapPercent: 33, paretoRank: 1,
      }])
    }
    return undefined
  })
  return tulis
}

test('HR: usulan skor Pareto menampilkan gap perkiraan dan chip Pareto; modul Pareto ditugaskan dari rencana karyawan', async ({ page }) => {
  const tulis = await mock(page)
  await loginSebagai(page, 'hr', { flags: FLAGS })
  await page.goto('/dna')
  await page.getByRole('tab', { name: 'Kebutuhan pengembangan pegawai' }).click()

  const skor = page.getByTestId('dn-usulan-skor')
  await expect(skor.getByRole('columnheader', { name: 'Gap (perkiraan)' })).toBeVisible()
  const baris = skor.getByRole('row', { name: /Ani/ })
  await expect(baris).toContainText('33%')
  await expect(baris.locator('.el-chip').filter({ hasText: 'Pareto' })).toBeVisible()

  const modul = page.getByTestId('dn-pareto-modules')
  await expect(modul.getByRole('heading', { name: 'Penugasan modul Pareto' })).toBeVisible()
  await expect(modul).toContainText(`${KOMP[0]!.name} 2 / 3 · gap 33%`) // spasi antara nama dan skor
  await modul.getByRole('button', { name: `Tugaskan modul ${KOMP[0]!.name}` }).click()
  await expect(modul.getByRole('status')).toHaveText(`Modul ${KOMP[0]!.name} ditugaskan di EliteMentor.`)
  await expect(modul).toContainText('Sudah ditugaskan')
  expect(tulis.map((r) => `${r.method} ${r.path}`)).toEqual(['POST /dna/employees/e1/pareto-plan'])
  expect(tulis[0]!.body).toEqual({ competencyId: 'c1' })
})

// Spek Pareto §7: tautannya untuk HR bila Library terbuka. RV-1.31 (MoM UAT 23 Des butir 1): selama uji, Library terkunci
for (const [keadaan, flags, jumlah] of [
  ['membuka Library', { 'module.li': true }, 1],
  ['tidak ditawarkan selama Library terkunci untuk uji', { 'module.li': true, 'ui.alur_modul': true, 'uji.menu_terkunci': true }, 0],
  ['tidak ditawarkan bila modul Library mati', { 'module.li': false }, 0],
] as const) {
  test(`modul belum tersedia: "Pesan atau kembangkan" ${keadaan}`, async ({ page }) => {
    await mock(page, { adaCourse: false })
    await loginSebagai(page, 'hr', { flags: { ...FLAGS, ...flags } })
    await page.goto('/dna?tab=peg')
    const modul = page.getByTestId('dn-pareto-modules')
    await expect(modul).toContainText('Modul belum tersedia')
    await expect(modul.getByRole('link', { name: /Pesan atau kembangkan/ })).toHaveCount(jumlah)
  })
}

// Review gabungan 31 Des: dengan hanya dna.pareto, HR tetap bisa menilai ulang wawancara Pareto yang gagal dinilai AI
test('HR, hanya dna.pareto: kartu "Belum dinilai AI" tampil dan Nilai ulang menjalankan penilaian', async ({ page }) => {
  const tulis: PermintaanApi[] = []
  await mockApi(page, (req) => {
    const data = (d: unknown, status = 200) => ({ status, json: { data: d } })
    if (req.method !== 'GET' && req.path.startsWith('/dna/')) tulis.push(req)
    if (cocok(req, 'GET /dna/development/overview')) return data(OVERVIEW)
    if (cocok(req, 'GET /dna/interview/assignments')) {
      return data({ role: 'hr', mine: [], jobRole: JR, pareto: {
        enabled: true, assignBy: 'hr_or_leader', dictionaryApproved: true,
        list: KOMP.map((k) => ({ competencyId: k.id, name: k.name, rank: k.rank })), employees: [],
        kpis: { employees: 1, assigned: 1, completed: 1, scoreProposalsPending: 0 },
      } })
    }
    if (cocok(req, 'GET /dna/interview/assignments/unscored')) return data([{ id: 'a-9', user: { id: 'e1', name: 'Ani' }, completedAt: '2026-12-31T02:00:00Z', scoringError: 'AI_UNAVAILABLE' }])
    if (cocok(req, 'POST /dna/interview/assignments/:id/score')) return data({ queued: true }, 202)
    return undefined
  })
  await loginSebagai(page, 'hr', { flags: FLAGS })
  await page.goto('/dna/wawancara')
  const kartu = page.getByTestId('dn-aiv-unscored')
  await expect(kartu.getByRole('heading', { name: 'Belum dinilai AI' })).toBeVisible()
  await kartu.getByRole('button', { name: 'Nilai ulang Ani' }).click()
  await expect.poll(() => tulis.map((r) => `${r.method} ${r.path}`)).toEqual(['POST /dna/interview/assignments/a-9/score'])
  await expect(page.getByTestId('dn-aiv-kpi')).toHaveCount(0) // KPI DN-1 tetap tersembunyi
})

// MoM UAT butir 6: sesudah jawaban Pareto terakhir, AI menutup dengan pesan (diumumkan ke pembaca layar), tanpa penanda jumlah
test('karyawan, wawancara Pareto: pesan penutup sesudah jawaban terakhir, tanpa "Pertanyaan n dari N"', async ({ page }) => {
  const turns = KOMP.flatMap((k, i) => [
    { role: 'ai', theme: `p${i + 1}`, text: `Bagaimana Anda menjalankan ${k.name}?`, options: [] },
    { role: 'participant', theme: `p${i + 1}`, text: 'Cerita saya.', options: null },
  ])
  await mockApi(page, (req) => {
    const data = (d: unknown) => ({ json: { data: d } })
    if (cocok(req, 'GET /dna/interview/assignments/:id/session')) {
      return data({
        assignment: { id: 'a-p', tier: 'pareto', jobRoleId: JR.id, jobRoleName: JR.name, status: 'in_progress', dueDate: '2027-01-07', durationMinutes: 15, completedAt: null, restartsLeft: 1 },
        step: 'chat', consentVersionRequired: 'dna-pareto-consent-id-v1.0', turns, answerCount: 2, questionCount: 2,
        competencies: { covered: 2, total: 2 }, summary: null,
        themes: KOMP.map((k, i) => ({ theme: `p${i + 1}`, label: k.name })),
      })
    }
    return undefined
  })
  await loginSebagai(page, 'karyawan', { flags: FLAGS })
  await page.goto('/dna/wawancara/a-p')
  const sesi = page.getByTestId('dn-sesi')
  await expect(sesi.getByRole('status').filter({ hasText: 'AI sudah selesai bertanya.' }))
    .toHaveText('AI sudah selesai bertanya. Klik Buat ringkasan untuk memeriksa jawaban Anda, lalu kirim ke HR.')
  await expect(sesi.getByRole('button', { name: 'Buat ringkasan' })).toBeVisible()
  await expect(sesi).not.toContainText(/Pertanyaan \d+ dari \d+/)
})
