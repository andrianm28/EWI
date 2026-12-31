import { test, expect, type Page } from '@playwright/test'
import type { ConsentText } from '../src/api/consent-texts'
import { loginSebagai } from './support/sesi'
import { mockApi, cocok, type PermintaanApi } from './support/api'
import { persetujuanTiruan, teksPersetujuan, ujiHasilTertahan, ujiPersetujuan, ujiSetujuUlang } from './support/teks-persetujuan'

// DN-1 wawancara AI Developmental Needs (docs/designs/dn1-wawancara-ai-dna.md §9, §10). API di-mock; alur yang sama
// terhadap API sungguhan: apps/api/tests/integration/dna-wawancara.test.js.
const FLAGS = { 'dna.development': true, 'dna.interview': true }
const JR = { id: 'jr1', name: 'Service Desk L1' }
const LEADER_THEMES = ['competencies', 'levels', 'targets', 'priorities']
const due = '2026-12-31'
const asg = (o: Record<string, unknown>) => ({ id: 'a-1', tier: 'leader', jobRoleId: JR.id, jobRoleName: JR.name, status: 'assigned', dueDate: due, durationMinutes: 10, completedAt: null, ...o })

const OVERVIEW = {
  jobs: [{ id: 'jr1', name: JR.name, division: 'IT', dictionary: 'available', competencyCount: 3 }], selectedJobRoleId: 'jr1',
  kpi: { employees: 2, jobFunctions: 0, competencies: 3, jobsWithDictionary: 1, jobsTotal: 1 },
  stageDistribution: [], dictionary: { status: 'available', tool1: false, tool2: true, tool3: true, competencyCount: 3, approvedCount: 3, approved: true, assessedCompetencyCount: 0 },
}

/** Mock HR: daftar atasan, KPI, penugasan, belum dinilai, usulan kamus dan skor. */
async function mockHr(page: Page) {
  const tulis: PermintaanApi[] = []
  const st = { assigned: false, dictDecided: false, scoreDecided: false }
  await mockApi(page, (req) => {
    const data = (d: unknown, status = 200) => ({ status, json: { data: d } })
    if (req.method !== 'GET' && req.path.startsWith('/dna/')) tulis.push(req)
    if (cocok(req, 'GET /dna/development/overview')) return data(OVERVIEW)
    if (cocok(req, 'GET /dna/interview/assignments')) {
      return data({
        role: 'hr', mine: [], jobRole: JR,
        leaders: [{ userId: 'u-spv', name: 'Sari Atasan', teamTotal: 2, assignment: st.assigned ? { id: 'a-1', status: 'assigned', dueDate: due } : null, teamAssigned: 0, teamDone: 0 }],
        kpis: { leadersEligible: 1, leadersAssigned: st.assigned ? 1 : 0, leadersCompleted: 0, employeesCompleted: 0, dictionaryProposalsPending: 1, scoreProposalsPending: 1, unscored: 1 },
      })
    }
    if (cocok(req, 'GET /dna/interview/assignments/unscored')) return data([{ id: 'a-9', user: { id: 'u-b', name: 'Budi' }, completedAt: '2026-12-08T03:00:00Z', scoringError: 'AI_UNAVAILABLE' }])
    if (cocok(req, 'POST /dna/interview/assignments')) { st.assigned = true; return data({ tier: 'leader', assigned: [{ ...asg({}), assigneeId: 'u-spv' }], skipped: [], rejected: [] }, 201) }
    if (cocok(req, 'POST /dna/interview/assignments/:id/score')) return data({ queued: true }, 202)
    if (cocok(req, 'GET /dna/job-roles/jr1/dictionary')) {
      return data({ jobRole: JR, jobFunctions: [], competencies: [{ id: 'c1', code: 'SD-01', name: 'Analisis log', stream: null, programTier: 'basic', requiredScore: 2, approvedAt: null, jobFunctionIds: [] }],
        dictionary: { ...OVERVIEW.dictionary, approved: !st.dictDecided } })
    }
    if (cocok(req, 'GET /dna/interview/dictionary-proposals')) {
      return data(st.dictDecided ? [] : [{
        id: 'p-1', kind: 'change', status: 'pending', competencyId: 'c1', competencyName: 'Analisis log',
        current: { name: 'Analisis log', programTier: 'basic', requiredScore: 2 }, proposed: { name: null, programTier: null, requiredScore: 3 },
        reason: 'Atasan menilai target modul ini perlu dinaikkan.', proposer: { userId: 'u-spv', name: 'Sari Atasan' }, createdAt: '2026-12-08T03:00:00Z',
      }])
    }
    if (cocok(req, 'POST /dna/interview/dictionary-proposals/:id/decision')) { st.dictDecided = true; return data({ status: 'accepted', competencyId: 'c1' }) }
    if (cocok(req, 'GET /dna/development/employees')) return data([{ id: 'e1', name: 'Ani', stage: 'basic', met: 0, assessed: 0, total: 1, focus: [] }])
    if (cocok(req, 'GET /dna/employees/:id/development-plan')) {
      return data({ person: { id: 'e1', name: 'Ani', jobRoleId: 'jr1', jobRoleName: JR.name }, stage: 'not_assessed', met: 0, assessed: 0, total: 1, untiered: 0, focus: [], advice: 'Belum dinilai.', tiers: [] })
    }
    if (cocok(req, 'GET /dna/interview/score-proposals')) {
      return data(st.scoreDecided ? [] : [{
        id: 's-1', user: { id: 'e1', name: 'Ani' }, competency: { id: 'c1', code: 'SD-01', name: 'Analisis log', programTier: 'basic' },
        score: 3, scoreSecond: 3, agreement: true, confidence: 0.6, evidence: 'Rutin menganalisis log.', current: null, completedAt: '2026-12-08T03:00:00Z',
      }])
    }
    if (cocok(req, 'POST /dna/interview/score-proposals/decision')) { st.scoreDecided = true; return data({ approved: ['s-1'], skipped: [] }) }
    return undefined
  })
  return tulis
}

test('flag dna.interview mati: tanpa tombol di kartu DNA dan tanpa menu Wawancara pengembangan', async ({ page }) => {
  await mockHr(page)
  await loginSebagai(page, 'atasan', { flags: { 'dna.development': true } })
  await page.goto('/dna')
  await expect(page.getByTestId('dn-agen').getByRole('link')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Wawancara pengembangan' })).toHaveCount(0)
  await page.goto('/dna/wawancara')
  await expect(page).not.toHaveURL(/\/dna\/wawancara/)
})

test('HR menugaskan atasan lewat dialog (fokus kembali), menilai ulang, lalu meninjau usulan kamus dan skor', async ({ page }) => {
  const tulis = await mockHr(page)
  await loginSebagai(page, 'hr', { flags: FLAGS })
  await page.goto('/dna')
  await page.getByTestId('dn-agen').getByRole('link', { name: 'Buka wawancara AI' }).click()
  await expect(page).toHaveURL(/\/dna\/wawancara$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Wawancara AI · Developmental Needs' })).toBeVisible()
  await expect(page.getByTestId('dn-aiv-kpi')).toContainText('0 / 1')

  const tugaskan = page.getByRole('button', { name: 'Tugaskan Sari Atasan' })
  await tugaskan.click()
  const dialog = page.getByRole('dialog', { name: 'Tugaskan wawancara validasi kamus' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Batal' }).click()
  await expect(dialog).toBeHidden()
  await expect(tugaskan).toBeFocused()
  await tugaskan.click()
  await dialog.getByRole('button', { name: 'Tugaskan' }).click()
  await expect(page.getByRole('status').filter({ hasText: '1 orang ditugaskan.' })).toBeVisible()
  await expect(page.getByTestId('dn-aiv-kpi')).toContainText('1 / 1')

  await page.getByTestId('dn-aiv-unscored').getByRole('button', { name: 'Nilai ulang Budi' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Penilaian ulang Budi dijalankan' })).toBeVisible()

  await page.getByRole('link', { name: 'Tinjau usulan kamus' }).click()
  await expect(page.getByRole('tab', { name: 'Kamus kompetensi' })).toHaveAttribute('aria-selected', 'true')
  const kamus = page.getByTestId('dn-usulan-kamus')
  await expect(kamus).toContainText('1 usulan dari wawancara atasan')
  await expect(kamus).toContainText('Basic · target 2 → target 3')
  await kamus.getByRole('button', { name: 'Terima usulan Analisis log' }).click()
  await expect(kamus.getByRole('status')).toHaveText('Usulan Analisis log diterima. Kamus berubah dan perlu disahkan ulang.')

  await page.getByRole('tab', { name: 'Kebutuhan pengembangan pegawai' }).click()
  const skor = page.getByTestId('dn-usulan-skor')
  await expect(skor).toContainText('1 usulan skor menunggu')
  await skor.getByLabel('Pilih usulan Ani untuk Analisis log').check()
  await skor.getByRole('button', { name: 'Setujui terpilih' }).click()
  await expect(skor.getByRole('status')).toHaveText('1 usulan skor disetujui dan masuk rencana pengembangan.')

  expect(tulis.map((r) => `${r.method} ${r.path}`)).toEqual([
    'POST /dna/interview/assignments', 'POST /dna/interview/assignments/a-9/score',
    'POST /dna/interview/dictionary-proposals/p-1/decision', 'POST /dna/interview/score-proposals/decision',
  ])
  expect(tulis[0]!.body).toMatchObject({ tier: 'leader', jobRoleId: 'jr1', assigneeIds: ['u-spv'] })
})

/**
 * Mock peserta: satu jabatan, sesi wawancara dengan state. Bawaan: atasan, validasi kamus. tertahan = wawancara karyawan yang
 * sudah selesai dengan teks lokasi Singapura, dan usulan skornya menunggu setuju ulang. pilihan = jawaban yang disarankan AI.
 */
async function mockPeserta(page: Page, o: { tier?: 'leader' | 'employee' | 'pareto'; teks?: () => ConsentText | null; competencies?: { covered: number; total: number }; tertahan?: boolean; pilihan?: string[] } = {}) {
  const { tier = 'leader', teks = () => teksPersetujuan('dna-validasi'), competencies = { covered: 3, total: 3 }, tertahan = false, pilihan = [] } = o
  const kodeTerkirim: unknown[] = []
  const persetujuan = persetujuanTiruan(teks, tertahan ? teksPersetujuan('dna-posisi') : null)
  const st = { status: tertahan ? 'completed' : 'assigned', turns: [] as Record<string, unknown>[], summary: tertahan, decided: false }
  const answers = () => st.turns.filter((t) => t.role === 'participant').length
  const session = () => ({
    assignment: { ...asg({ status: st.status, tier }), restartsLeft: 1 },
    ...persetujuan.sesi(st.status === 'assigned' ? 'consent' : st.status === 'completed' ? 'done' : st.summary ? 'summary' : 'chat', tertahan),
    turns: st.turns, answerCount: answers(), questionCount: 4, competencies,
    summary: st.summary ? {
      themes: LEADER_THEMES.map((theme) => ({ theme, question: 'Q', answer: `Ringkasan ${theme}.` })),
      proposals: [{ kind: 'change', competencyName: 'Analisis log', current: { programTier: 'basic', requiredScore: 2 }, proposed: { requiredScore: 3 }, reason: 'Target perlu naik.' }],
      createdAt: '2026-12-08T03:00:00Z',
    } : null,
  })
  const ask = () => { const q = { role: 'ai', theme: LEADER_THEMES[answers()], text: `Pertanyaan ${answers() + 1}?`, options: pilihan }; st.turns.push(q); return { position: answers() + 1, ...q } }
  await mockApi(page, (req) => {
    const data = (d: unknown, status = 200) => ({ status, json: { data: d } })
    if (cocok(req, 'GET /dna/development/overview')) return data(OVERVIEW)
    if (cocok(req, 'GET /dna/interview/assignments')) {
      const done = st.status === 'completed'
      return data({ role: 'leader', mine: [asg({ status: st.status })], jobs: [{
        jobRoleId: JR.id, jobRoleName: JR.name, leaderAssignment: asg({ status: st.status }),
        canAssign: false, blockedBy: done ? 'DICTIONARY_REVIEW_PENDING' : 'LEADER_INTERVIEW_REQUIRED',
        team: [{ userId: 'u-ani', name: 'Ani', assignment: null }],
      }] })
    }
    if (cocok(req, 'GET /dna/interview/assignments/:id/session')) return data(session())
    if (cocok(req, 'POST /dna/interview/assignments/:id/consent')) {
      kodeTerkirim.push(req.body)
      const ditolak = persetujuan.setuju((req.body as { consentVersion?: string }).consentVersion)
      if (ditolak) return ditolak
      if (st.status !== 'assigned') return data({ question: null })
      st.status = 'in_progress'
      return data({ question: ask() })
    }
    if (req.method === 'POST' && req.path.startsWith('/dna/interview/assignments/a-1/')) {
      const ditolak = persetujuan.tolakLangkah()
      if (ditolak) return ditolak
    }
    if (cocok(req, 'POST /dna/interview/assignments/:id/turns')) {
      const text = (req.body as { text?: string }).text
      if (text !== undefined) st.turns.push({ role: 'participant', theme: LEADER_THEMES[answers()], text, options: null })
      return answers() >= 4 ? data({ question: null, done: true }) : data({ question: ask(), done: false })
    }
    if (cocok(req, 'POST /dna/interview/assignments/:id/summary')) { st.summary = true; return data(session().summary, 201) }
    if (cocok(req, 'POST /dna/interview/assignments/:id/summary/confirm')) { st.status = 'completed'; return data({ status: 'completed', proposals: 1 }) }
    return undefined
  })
  return kodeTerkirim
}

for (const [tier, peran, jenis, competencies, fakta, khas] of [
  ['leader', 'atasan', 'dna-validasi', { covered: 3, total: 3 }, 'Jabatan: Service Desk L1. Asisten AI mengajukan 4 pertanyaan, sekitar 10 menit.',
    ['HR: status selesai atau belum, dan usulan perubahan kamus beserta alasan singkat yang diringkas AI dari jawaban Anda, bukan percakapan lengkap.']],
  ['employee', 'karyawan', 'dna-posisi', { covered: 60, total: 72 }, 'Jabatan: Service Desk L1. Asisten AI mengajukan 4 pertanyaan, sekitar 10 menit. 60 dari 72 modul di kamus jabatan ini dibahas.',
    ['HR: status selesai atau belum, usulan skor per kompetensi, dan alasan singkatnya, yang bisa memuat kutipan singkat dari jawaban Anda, bukan percakapan lengkap.',
      'Atasan langsung: status selesai atau belum. Skor yang disetujui HR masuk rencana pengembangan Anda dan dapat dilihat atasan langsung.']],
] as const) {
  test(`RV-1.4: persetujuan ${jenis} datang dari API, ikut berganti, dan kodenya yang dikirim`, async ({ page }) => {
    const berlaku: { teks: ConsentText | null } = { teks: null }
    const kodeTerkirim = await mockPeserta(page, { tier, competencies, teks: () => berlaku.teks })
    await loginSebagai(page, peran, { flags: FLAGS })
    await ujiPersetujuan(page, { jenis, berlaku, fakta, khas, layar: page.getByTestId('dn-persetujuan'), buka: async () => { await page.goto('/dna/wawancara/a-1') } })
    await expect(page.getByTestId('dn-turn-ai')).toContainText('Pertanyaan 1?')
    expect(kodeTerkirim).toEqual([{ consentVersion: `${jenis}-v1.1` }, { consentVersion: `${jenis}-v1.2` }])
  })
}

// MoM UAT 23 Des butir 6: jumlah pertanyaan tidak ditampilkan, juga tidak sebelum karyawan setuju. Daftar Pareto paling banyak
// sepuluh, jadi hitungan modul kamus juga tidak berlaku.
test('RV-1.4: persetujuan dna-pareto hanya menyebut jabatan dan lamanya, dan percakapannya tanpa hitungan', async ({ page }) => {
  const berlaku: { teks: ConsentText | null } = { teks: null }
  const kodeTerkirim = await mockPeserta(page, { tier: 'pareto', competencies: { covered: 60, total: 72 }, teks: () => berlaku.teks })
  await loginSebagai(page, 'karyawan', { flags: { 'dna.development': true, 'dna.pareto': true } })
  await ujiPersetujuan(page, {
    jenis: 'dna-pareto', berlaku, layar: page.getByTestId('dn-persetujuan'), buka: async () => { await page.goto('/dna/wawancara/a-1') },
    fakta: 'Jabatan: Service Desk L1. Wawancara ini sekitar 10 menit.',
    khas: ['Skor yang disetujui HR dapat menjadi salah satu dasar rekomendasi promosi. Keputusannya tetap di tangan atasan dan HR.'],
  })
  await expect(page.getByTestId('dn-turn-ai')).toContainText('Pertanyaan 1?')
  await expect(page.getByTestId('dn-sesi')).not.toContainText(/\d+ dari \d+/)
  expect(kodeTerkirim).toEqual([{ consentVersion: 'dna-pareto-v1.1' }, { consentVersion: 'dna-pareto-v1.2' }])
})

test('RV-1.4: karyawan memilih jawaban yang disarankan, lalu menulis jawabannya sendiri', async ({ page }) => {
  await mockPeserta(page, { tier: 'employee', teks: () => teksPersetujuan('dna-posisi'), pilihan: ['Sering', 'Kadang', 'Belum pernah'] })
  await loginSebagai(page, 'karyawan', { flags: FLAGS })
  await page.goto('/dna/wawancara/a-1')
  const sesi = page.getByTestId('dn-sesi')
  await sesi.getByRole('checkbox').check()
  await sesi.getByRole('button', { name: 'Mulai wawancara' }).click()
  await sesi.getByRole('group', { name: 'Pilihan jawaban' }).getByRole('button', { name: 'Kadang' }).click()
  const jawaban = sesi.getByTestId('dn-turn-participant')
  await expect(jawaban).toHaveText('AndaKadang')
  await sesi.getByRole('textbox', { name: 'Jawaban' }).fill('Saya memimpin analisis insiden.')
  await sesi.getByRole('button', { name: 'Kirim' }).click()
  await expect(jawaban.last()).toHaveText('AndaSaya memimpin analisis insiden.')
})

test('RV-1.4: teks berganti selagi mengisi: karyawan setuju ulang, lalu melanjutkan percakapan yang sama', async ({ page }) => {
  const berlaku: { teks: ConsentText | null } = { teks: teksPersetujuan('dna-posisi') }
  const kodeTerkirim = await mockPeserta(page, { tier: 'employee', teks: () => berlaku.teks })
  await loginSebagai(page, 'karyawan', { flags: FLAGS })
  await page.goto('/dna/wawancara/a-1')
  const sesi = page.getByTestId('dn-sesi')
  await sesi.getByRole('checkbox').check()
  await sesi.getByRole('button', { name: 'Mulai wawancara' }).click()
  await sesi.getByLabel('Jawaban').fill('Saya memimpin analisis insiden.')
  await sesi.getByRole('button', { name: 'Kirim' }).click()
  await expect(sesi.getByText('Pertanyaan 2 dari 4')).toBeVisible()
  await ujiSetujuUlang(page, {
    jenis: 'dna-posisi', berlaku, layar: page.getByTestId('dn-persetujuan'), fakta: 'Jabatan: Service Desk L1. Asisten AI mengajukan 4 pertanyaan, sekitar 10 menit.',
  })
  expect(kodeTerkirim).toEqual([{ consentVersion: 'dna-posisi-v1.1' }, { consentVersion: 'dna-posisi-v1.2' }])
})

test('RV-1.4: usulan skor yang tertahan: persetujuan diminta di layar hasil, dan ringkasannya tetap terbaca', async ({ page }) => {
  const kodeTerkirim = await mockPeserta(page, { tier: 'employee', tertahan: true, teks: () => teksPersetujuan('dna-posisi', 2) })
  await loginSebagai(page, 'karyawan', { flags: FLAGS })
  await page.goto('/dna/wawancara/a-1')
  await ujiHasilTertahan({
    layar: page.getByTestId('dn-persetujuan'), isi: page.getByTestId('dn-ringkasan'),
    terkirim: page.getByRole('note').filter({ hasText: 'Terkirim. Skor usulan AI ditinjau HR dulu sebelum masuk rencana pengembangan Anda.' }),
  })
  await expect(page.getByRole('button', { name: 'Kembali ke penugasan' })).toBeVisible()
  expect(kodeTerkirim).toEqual([{ consentVersion: 'dna-posisi-v1.2' }])
})

test('atasan menjalankan wawancara validasi kamus sampai terkirim, melihat usulan, dan tombol tugaskan tim nonaktif dengan alasan', async ({ page }) => {
  await mockPeserta(page)
  await loginSebagai(page, 'atasan', { flags: FLAGS })
  await page.goto('/dna/wawancara')
  await expect(page.getByTestId(`dn-aiv-blocked-${JR.id}`)).toHaveText('Selesaikan wawancara validasi kamus jabatan ini dulu.')
  await expect(page.getByRole('button', { name: 'Tugaskan Ani' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Tugaskan Ani' })).toHaveAccessibleDescription('Selesaikan wawancara validasi kamus jabatan ini dulu.')
  await page.getByRole('link', { name: 'Mulai wawancara' }).click()
  await expect(page).toHaveURL(/\/dna\/wawancara\/a-1$/)

  const sesi = page.getByTestId('dn-sesi')
  await expect(sesi.getByText('bukan penilaian kinerja Anda')).toBeVisible()
  await expect(sesi.getByText('usulan perubahan kamus beserta alasan singkat')).toBeVisible()
  await sesi.getByLabel('Saya sudah membaca keterangan di atas dan setuju mengikuti wawancara.').check()
  await sesi.getByRole('button', { name: 'Mulai wawancara' }).click()
  for (const jawaban of ['Analisis log perlu target lebih tinggi.', 'Sudah tepat.', 'Ada yang perlu diubah.', 'RCA.']) {
    await expect(sesi.getByLabel('Jawaban')).toBeVisible()
    await sesi.getByLabel('Jawaban').fill(jawaban)
    await sesi.getByRole('button', { name: 'Kirim' }).click()
    await expect(sesi.getByTestId('dn-turn-participant').last()).toHaveText(new RegExp(jawaban.replace('.', '\\.')))
  }
  await sesi.getByRole('button', { name: 'Buat ringkasan' }).click()
  await expect(sesi.getByTestId('dn-usulan')).toContainText('Analisis log')
  await expect(sesi.getByTestId('dn-usulan')).toContainText('Basic · target 2 → target 3')
  await sesi.getByRole('button', { name: 'Sesuai, kirim' }).click()
  await expect(sesi.getByText('Usulan dikirim ke HR.')).toBeVisible()
  await sesi.getByRole('button', { name: 'Kembali ke penugasan' }).click()
  await expect(page.getByTestId(`dn-aiv-blocked-${JR.id}`)).toHaveText('Menunggu HR memutus usulan kamus.')
})

test('karyawan masuk lewat menu Wawancara pengembangan dan melihat kartu penugasannya', async ({ page }) => {
  await mockApi(page, (req) => {
    if (cocok(req, 'GET /dna/interview/assignments')) {
      return { json: { data: { role: 'employee', mine: [asg({ id: 'a-7', tier: 'employee' })] } } }
    }
    return undefined
  })
  await loginSebagai(page, 'karyawan', { flags: FLAGS })
  await page.getByRole('link', { name: 'Wawancara pengembangan' }).click()
  await expect(page).toHaveURL(/\/dna\/wawancara$/)
  const kartu = page.getByTestId('dn-aiv-karyawan')
  await expect(kartu).toContainText('Wawancara posisi pengembangan · Service Desk L1')
  await expect(kartu).toContainText('Skor yang disetujui HR masuk rencana pengembangan Anda dan dapat dilihat atasan langsung.')
  await expect(kartu.getByRole('link', { name: 'Mulai wawancara' })).toHaveAttribute('href', '/dna/wawancara/a-7')
})
