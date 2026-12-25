import { test, expect, type Page } from '@playwright/test'
import type { ConsentText } from '../src/api/consent-texts'
import { loginSebagai } from './support/sesi'
import { mockApi, cocok, type PermintaanApi } from './support/api'
import { persetujuanTiruan, teksPersetujuan, ujiPersetujuan, ujiSetujuUlang } from './support/teks-persetujuan'

// B10 tahap 2 (docs/designs/b10-core-competencies.md 11.8): sesi wawancara peserta dan kartu sintesis HR. API di-mock.
const FLAGS = { 'cca.interview': true }
const THEMES = ['vision', 'mission', 'values', 'support']
const assignment = (status: string) => ({ id: 'as-1', tier: 'employee', status, dueDate: '2026-11-30', durationMinutes: 10, completedAt: null })
const question = (i: number) => ({ role: 'ai', theme: THEMES[i], text: `Pertanyaan contoh ${i + 1}?`, options: i === 0 ? ['Sangat jelas', 'Cukup jelas', 'Belum jelas'] : [] })

/** Mock sesi peserta dengan state: persetujuan, giliran, ringkasan, kirim. Mengembalikan daftar permintaan tulis. */
async function mockSesi(page: Page, o: { aiGagalSekali?: boolean; tier?: 'leader' | 'employee'; teks?: () => ConsentText | null } = {}) {
  const { tier = 'employee', teks = () => teksPersetujuan('cca-karyawan') } = o
  const tulis: PermintaanApi[] = []
  const persetujuan = persetujuanTiruan(teks)
  const st = { status: 'assigned', turns: [] as Record<string, unknown>[], summary: false, gagal: !!o.aiGagalSekali, restartsLeft: 1 }
  const answers = () => st.turns.filter((t) => t.role === 'participant').length
  const session = () => ({
    assignment: { ...assignment(st.status), tier, restartsLeft: st.restartsLeft },
    ...persetujuan.sesi(st.status === 'assigned' ? 'consent' : st.status === 'completed' ? 'done' : st.summary ? 'summary' : 'chat'),
    turns: st.turns, answerCount: answers(), questionCount: 4,
    summary: st.summary ? { themes: THEMES.map((theme) => ({ theme, question: 'Q', answer: `Ringkasan ${theme}.` })), createdAt: '2026-11-23T03:00:00Z' } : null,
  })
  const ask = () => {
    if (st.gagal) { st.gagal = false; return null }
    const q = question(answers())
    st.turns.push(q)
    return { position: answers() + 1, ...q }
  }
  await mockApi(page, (req) => {
    if (req.method !== 'GET' && req.path.startsWith('/cca/')) tulis.push(req)
    if (req.method === 'GET' && req.path === '/cca/assignments') {
      const mine = { leader: null, employee: null, [tier]: { ...assignment(st.status), tier } }
      return { json: { data: tier === 'leader' ? { role: tier, mine, canAssign: false, team: [] } : { role: tier, mine } } }
    }
    if (cocok(req, 'GET /cca/assignments/:id/session')) return { json: { data: session() } }
    if (cocok(req, 'POST /cca/assignments/:id/consent')) {
      const ditolak = persetujuan.setuju((req.body as { consentVersion?: string }).consentVersion)
      if (ditolak) return ditolak
      if (st.status !== 'assigned') return { json: { data: { question: null } } }
      st.status = 'in_progress'
      return { json: { data: { question: ask() } } }
    }
    if (req.method === 'POST' && req.path.startsWith('/cca/assignments/as-1/')) {
      const ditolak = persetujuan.tolakLangkah()
      if (ditolak) return ditolak
    }
    if (cocok(req, 'POST /cca/assignments/:id/turns')) {
      const text = (req.body as { text?: string }).text
      if (text !== undefined) st.turns.push({ role: 'participant', theme: THEMES[answers()], text, options: null })
      if (answers() >= 4) return { json: { data: { question: null, done: true } } }
      return { json: { data: { question: ask(), done: false } } }
    }
    if (cocok(req, 'POST /cca/assignments/:id/summary')) { st.summary = true; return { status: 201, json: { data: session().summary } } }
    if (cocok(req, 'POST /cca/assignments/:id/restart')) { st.turns = []; st.summary = false; st.restartsLeft = 0; return { json: { data: { restartsLeft: 0 } } } }
    if (cocok(req, 'POST /cca/assignments/:id/summary/confirm')) { st.status = 'completed'; return { json: { data: { status: 'completed' } } } }
    return undefined
  })
  return tulis
}

test('karyawan: persetujuan, empat pertanyaan dengan pilihan atau isian bebas, ringkasan, lalu kirim', async ({ page }) => {
  const tulis = await mockSesi(page)
  await loginSebagai(page, 'karyawan', { flags: FLAGS })
  await page.goto('/aiv')
  await page.getByRole('button', { name: 'Mulai wawancara' }).click()

  const sesi = page.getByTestId('cc-sesi')
  await expect(sesi.getByText('bukan penilaian kinerja')).toBeVisible()
  await expect(sesi.getByText('angka gabungan seluruh karyawan')).toBeVisible()
  await sesi.getByRole('button', { name: 'Mulai wawancara' }).click()
  await expect(page.getByText('Centang persetujuan untuk melanjutkan').first()).toBeVisible()
  await sesi.getByLabel('Saya sudah membaca keterangan di atas dan setuju mengikuti wawancara.').check()
  await sesi.getByRole('button', { name: 'Mulai wawancara' }).click()

  await expect(sesi.getByText('Pertanyaan 1 dari 4')).toBeVisible()
  await sesi.getByRole('group', { name: 'Pilihan jawaban' }).getByRole('button', { name: 'Cukup jelas' }).click()
  for (const jawaban of ['Mendukung lewat layanan cepat.', 'Credible.', 'Contoh dari pimpinan.']) {
    await expect(sesi.getByTestId('cc-turn-participant').last()).toBeVisible()
    await sesi.getByLabel('Jawaban').fill(jawaban)
    await sesi.getByRole('button', { name: 'Kirim' }).click()
  }
  await expect(sesi.getByTestId('cc-turn-participant')).toHaveCount(4)
  await sesi.getByRole('button', { name: 'Buat ringkasan' }).click()

  await expect(sesi.getByText('Periksa ringkasan ini sebelum dianggap final.')).toBeVisible()
  await expect(sesi.getByTestId('cc-ringkasan')).toContainText('Ringkasan support.')
  await expect(sesi.getByRole('button', { name: 'Ulangi wawancara' })).toBeVisible()
  await sesi.getByRole('button', { name: 'Sesuai, kirim' }).click()
  await expect(sesi.getByRole('heading', { name: 'Ringkasan AI' })).toBeVisible()
  await expect(sesi.getByRole('note').filter({ hasText: 'Terkirim. Hasil diringkas ke HR dan atasan hanya melihat status selesai.' })).toBeVisible()

  expect(tulis.map((r) => `${r.method} ${r.path.replace('/cca/assignments/as-1', '')}`)).toEqual([
    'POST /consent', 'POST /turns', 'POST /turns', 'POST /turns', 'POST /turns', 'POST /summary', 'POST /summary/confirm',
  ])
  expect(tulis[0].body).toEqual({ consentVersion: 'cca-karyawan-v1.1' })
  expect(tulis[1].body).toEqual({ text: 'Cukup jelas' })
})

for (const [tier, peran, jenis, khas] of [
  ['leader', 'atasan', 'cca-pimpinan', ['HR: status selesai atau belum, ringkasan per tema, dan angka kesepakatan para pimpinan, bukan percakapan lengkap.']],
  ['employee', 'karyawan', 'cca-karyawan', ['HR: status selesai atau belum, dan angka gabungan seluruh karyawan (paling sedikit 5 orang), bukan jawaban Anda per orang.']],
] as const) {
  test(`RV-1.4: persetujuan ${jenis} datang dari API, ikut berganti, dan kodenya yang dikirim`, async ({ page }) => {
    const berlaku: { teks: ConsentText | null } = { teks: null }
    const tulis = await mockSesi(page, { tier, teks: () => berlaku.teks })
    await loginSebagai(page, peran, { flags: FLAGS })
    await ujiPersetujuan(page, {
      jenis, berlaku, khas, layar: page.getByTestId('cc-persetujuan'), fakta: 'Asisten AI mengajukan 4 pertanyaan, sekitar 10 menit.',
      buka: async () => { await page.goto('/aiv'); await page.getByRole('button', { name: 'Mulai wawancara' }).click() },
    })
    await expect(page.getByTestId('cc-turn-ai')).toContainText('Pertanyaan contoh 1?')
    expect(tulis.map((r) => r.body)).toEqual([{ consentVersion: `${jenis}-v1.1` }, { consentVersion: `${jenis}-v1.2` }])
  })
}

test('RV-1.4: teks berganti selagi mengisi: karyawan setuju ulang, lalu melanjutkan percakapan yang sama', async ({ page }) => {
  const berlaku: { teks: ConsentText | null } = { teks: teksPersetujuan('cca-karyawan') }
  const tulis = await mockSesi(page, { teks: () => berlaku.teks })
  await loginSebagai(page, 'karyawan', { flags: FLAGS })
  await page.goto('/aiv')
  await page.getByRole('button', { name: 'Mulai wawancara' }).click()
  const sesi = page.getByTestId('cc-sesi')
  await sesi.getByRole('checkbox').check()
  await sesi.getByRole('button', { name: 'Mulai wawancara' }).click()
  await sesi.getByRole('button', { name: 'Cukup jelas' }).click()
  await expect(sesi.getByText('Pertanyaan 2 dari 4')).toBeVisible()
  await ujiSetujuUlang(page, { jenis: 'cca-karyawan', berlaku, layar: page.getByTestId('cc-persetujuan'), fakta: 'Asisten AI mengajukan 4 pertanyaan, sekitar 10 menit.' })
  expect(tulis.filter((r) => r.path.endsWith('/consent')).map((r) => r.body)).toEqual([{ consentVersion: 'cca-karyawan-v1.1' }, { consentVersion: 'cca-karyawan-v1.2' }])
})

test('P7 AIV-2/4/6/7/9: daftar ber-bullet, sesi di kartu mandiri, audit agen, ringkasan berbingkai, kembali ke penugasan', async ({ page }) => {
  await mockSesi(page)
  await loginSebagai(page, 'karyawan', { flags: FLAGS })
  await page.goto('/aiv')
  const kartu = page.getByTestId('cc-wawancara-karyawan')
  await expect(kartu.locator('.cc-list')).toHaveCSS('list-style-type', 'disc')
  await expect(kartu.locator('.cc-list')).toHaveCSS('margin-bottom', '16px')
  await expect(page.getByText('AI mewawancarai Anda tentang pemahaman')).toHaveCSS('margin-top', '0px')
  await kartu.getByRole('button', { name: 'Mulai wawancara' }).click()
  // AIV-6: isi kartu penugasan disembunyikan, sesi tampil di kartu sendiri
  await expect(page.getByTestId('cc-wawancara-karyawan')).toHaveCount(0)
  const sesi = page.getByTestId('cc-sesi')
  await expect(sesi).toBeVisible()
  await sesi.getByLabel('Saya sudah membaca keterangan di atas dan setuju mengikuti wawancara.').check()
  await sesi.getByRole('button', { name: 'Mulai wawancara' }).click()
  await expect(sesi.locator('.el-audit')).toContainText('ELGOS-AI (POC) · log audit: 0 jawaban')
  await expect(sesi.getByTestId('cc-turn-ai').first()).toContainText('ELGOS-AI')
  for (const jawaban of ['a', 'b', 'c', 'd']) {
    await sesi.getByRole('textbox', { name: 'Jawaban' }).fill(jawaban)
    await sesi.getByRole('button', { name: 'Kirim' }).click()
    await expect(sesi.getByTestId('cc-turn-participant').last()).toContainText(jawaban)
  }
  await sesi.getByRole('button', { name: 'Buat ringkasan' }).click()
  await sesi.getByRole('button', { name: 'Sesuai, kirim' }).click()
  const baris = sesi.locator('.cc-mod').first()
  await expect(baris).toHaveCSS('border-top-style', 'solid')
  await sesi.getByRole('button', { name: 'Kembali ke penugasan' }).click()
  await expect(page.getByTestId('cc-wawancara-karyawan')).toBeVisible()
})

// P-C AIV-3/AIV-5 (docs/designs/poc30-pc.md 6.3): label tampilan karyawan dan jumlah pertanyaan dari daftar
test('P-C AIV-3/5: ditugaskan atasan dengan jumlah pertanyaan; tanpa penugasan tombol "Menunggu penugasan atasan" nonaktif', async ({ page }) => {
  let mine: unknown = assignment('assigned')
  await mockApi(page, (req) => (req.method === 'GET' && req.path === '/cca/assignments'
    ? { json: { data: { role: 'employee', questionCount: 4, mine: { leader: null, employee: mine } } } } : undefined))
  await loginSebagai(page, 'karyawan', { flags: FLAGS })
  await page.goto('/aiv')
  const kartu = page.getByTestId('cc-wawancara-karyawan')
  await expect(kartu.getByText('Ditugaskan atasan', { exact: true })).toBeVisible()
  await expect(kartu.locator('.cc-list li')).toHaveText([
    'Sekitar 10 menit, 4 pertanyaan singkat.', 'Dipakai untuk rencana belajar, bukan penilaian kinerja.',
    'Atasan hanya melihat status selesai atau belum.', 'Batas waktu 30 November 2026.',
  ])
  await expect(kartu.getByRole('button', { name: 'Mulai wawancara' })).toBeEnabled()

  mine = null
  await page.reload()
  await expect(kartu.getByText('Belum ada penugasan', { exact: true })).toBeVisible()
  await expect(kartu).toContainText('Atasan Anda belum menugaskan wawancara ini.')
  await expect(kartu.locator('.cc-list li')).toHaveText([
    'Sekitar 10 menit, 4 pertanyaan singkat.', 'Dipakai untuk rencana belajar, bukan penilaian kinerja.', 'Atasan hanya melihat status selesai atau belum.',
  ])
  // aria-disabled (bukan disabled): tetap bisa difokus sehingga pembaca layar mengumumkan alasannya
  const tunggu = kartu.getByRole('button', { name: 'Menunggu penugasan atasan' })
  await expect(tunggu).toHaveAttribute('aria-disabled', 'true')
  await tunggu.focus()
  await expect(tunggu).toBeFocused()
  // Playwright menganggap aria-disabled tidak bisa diklik; force mensimulasikan klik/Enter pengguna
  await tunggu.press('Enter')
  await tunggu.click({ force: true })
  await expect(page.getByTestId('cc-sesi')).toHaveCount(0)
})

test('karyawan: pertanyaan gagal dimuat bisa diminta ulang', async ({ page }) => {
  const tulis = await mockSesi(page, { aiGagalSekali: true })
  await loginSebagai(page, 'karyawan', { flags: FLAGS })
  await page.goto('/aiv')
  await page.getByRole('button', { name: 'Mulai wawancara' }).click()
  const sesi = page.getByTestId('cc-sesi')
  await sesi.getByLabel('Saya sudah membaca keterangan di atas dan setuju mengikuti wawancara.').check()
  await sesi.getByRole('button', { name: 'Mulai wawancara' }).click()
  await expect(sesi.getByText('Pertanyaan berikutnya belum termuat.')).toBeVisible()
  await sesi.getByRole('button', { name: 'Muat pertanyaan' }).click()
  await expect(sesi.getByText('Pertanyaan contoh 1?')).toBeVisible()
  expect(tulis[1]).toMatchObject({ method: 'POST', path: '/cca/assignments/as-1/turns', body: {} })
})

test('karyawan: mengulang wawancara sekali langsung memuat pertanyaan pertama', async ({ page }) => {
  const tulis = await mockSesi(page)
  await loginSebagai(page, 'karyawan', { flags: FLAGS })
  await page.goto('/aiv')
  await page.getByRole('button', { name: 'Mulai wawancara' }).click()
  const sesi = page.getByTestId('cc-sesi')
  await sesi.getByLabel('Saya sudah membaca keterangan di atas dan setuju mengikuti wawancara.').check()
  await sesi.getByRole('button', { name: 'Mulai wawancara' }).click()
  for (let i = 0; i < 4; i += 1) {
    await expect(sesi.getByTestId('cc-turn-ai')).toHaveCount(i + 1)
    await sesi.getByRole('textbox', { name: 'Jawaban' }).fill(`Jawaban ${i + 1}`)
    await sesi.getByRole('button', { name: 'Kirim' }).click()
  }
  await sesi.getByRole('button', { name: 'Buat ringkasan' }).click()
  await sesi.getByRole('button', { name: 'Ulangi wawancara' }).click()
  await expect(sesi.getByText('Pertanyaan 1 dari 4')).toBeVisible()
  await expect(sesi.getByTestId('cc-turn-ai')).toHaveCount(1)
  expect(tulis.slice(-2).map((r) => `${r.method} ${r.path.replace('/cca/assignments/as-1', '')}`)).toEqual(['POST /restart', 'POST /turns'])
  expect(tulis[tulis.length - 1].body).toEqual({})
})

const SYNTH = {
  minRespondents: 5,
  employeeBatch: 5,
  kpis: { themes: 2, leadersCompleted: 2, employeesCompleted: '5–9' },
  themes: [
    { requirementId: 'r-1', name: 'Kolaborasi lintas tim', sourceKind: 'vision', sourceTitle: 'Corporate Vision', leaderAgree: 100, leaderRespondents: 1, employeeAligned: 80, employeeRespondents: '5–9', gap: 20, hot: true, actualScore: null, actualSource: null },
    { requirementId: 'r-2', name: 'Fokus pelanggan', sourceKind: 'vision', sourceTitle: 'Corporate Vision', leaderAgree: 100, leaderRespondents: 1, employeeAligned: null, employeeRespondents: '<5', gap: null, hot: false, actualScore: 70, actualSource: 'manual' },
  ],
}

test('HR: sintesis menandai gap besar, menyembunyikan angka di bawah 5 responden, dan mengisi nilai aktual; pratinjau sesi', async ({ page }) => {
  const tulis: PermintaanApi[] = []
  await mockApi(page, (req) => {
    if (req.method === 'GET' && req.path === '/cca/assignments') return { json: { data: { role: 'hr', mine: { leader: null, employee: null }, kpis: { leadersEligible: 0, leadersAssigned: 0, leadersCompleted: 0, employeesAssigned: 0, employeesCompleted: 0 }, leaders: [] } } }
    if (req.method === 'GET' && req.path === '/cca/synthesis') return { json: { data: SYNTH } }
    if (req.method === 'POST' && req.path === '/cca/synthesis/apply') { tulis.push(req); return { json: { data: { applied: [{ requirementId: 'r-1', previous: { actualScore: null, actualSource: null } }], skipped: [] } } } }
    if (req.method === 'GET' && req.path === '/cca/interview/preview') {
      tulis.push(req)
      return { json: { data: { tier: req.query.get('tier'), questions: THEMES.map((theme, i) => ({ position: i + 1, theme, text: `Pratinjau ${i + 1} Corporate Vision`, options: [] })) } } }
    }
    if (req.method === 'GET' && req.path.startsWith('/cca/')) return { json: { data: [] } }
    return undefined
  })
  await loginSebagai(page, 'hr', { flags: FLAGS })
  await page.goto('/cc?tab=aiv')
  // P5 AH-1: KPI ke-4 Tema tersintesis dari sintesis
  const hr = page.getByTestId('cc-wawancara-hr')
  await expect(hr.locator('.el-kpi__label')).toHaveText(['Pimpinan ditugaskan', 'Wawancara pimpinan selesai', 'Karyawan selesai', 'Tema tersintesis'])
  const kartu = page.getByTestId('cc-sintesis')
  // P5 AH-6/AH-7: daftar tema mockup, bukan tabel
  await expect(kartu).toContainText('Tema dari wawancara pimpinan, dan seberapa jauh jawaban karyawan sejalan.')
  await expect(kartu.getByRole('table')).toHaveCount(0)
  const panas = kartu.getByTestId('cc-tema').filter({ hasText: 'Kolaborasi lintas tim' })
  await expect(panas).toContainText('Visi')
  await expect(panas).toContainText('pimpinan sepakat 100% · karyawan sejalan 80% · gap −20')
  const bar = panas.getByRole('progressbar')
  await expect(bar).toHaveAttribute('aria-valuenow', '80')
  await expect(bar).toHaveClass(/el-bar--critical/)
  const sedikit = kartu.getByTestId('cc-tema').filter({ hasText: 'Fokus pelanggan' })
  await expect(sedikit).toContainText('pimpinan sepakat 100% · karyawan sejalan – · gap –')
  await expect(sedikit.getByRole('progressbar')).not.toHaveClass(/el-bar--critical/)
  await expect(kartu.getByText('Angka karyawan diperbarui setiap 5 penyelesaian baru', { exact: false })).toBeVisible()

  // aksi sekunder di bagian lipat
  await expect(kartu.getByRole('button', { name: /Isi dari sintesis/ })).toHaveCount(0)
  await kartu.getByText('Kelola nilai aktual dan pratinjau').click()
  const kelola = kartu.getByTestId('cc-sintesis-kelola')
  await expect(kelola.getByRole('row', { name: /Fokus pelanggan/ }).getByRole('button', { name: /Isi dari sintesis/ })).toHaveCount(0)
  await kelola.getByRole('button', { name: 'Isi dari sintesis Kolaborasi lintas tim' }).click()
  await expect(kartu.getByRole('status')).toHaveText('Nilai aktual Kolaborasi lintas tim diisi dari sintesis. Nilai sebelumnya: kosong.')
  expect(tulis[0].body).toEqual({ requirementIds: ['r-1'] })

  await kartu.getByRole('button', { name: 'Pratinjau sesi pimpinan' }).click()
  await expect(kartu.getByTestId('cc-pratinjau')).toContainText('Dukungan: Pratinjau 4 Corporate Vision')
  expect(tulis[1].query.get('tier')).toBe('leader')
  await kartu.getByRole('button', { name: 'Pratinjau sesi karyawan' }).click()
  await expect.poll(() => tulis.length).toBe(3)
  expect(tulis[2].query.get('tier')).toBe('employee')

  await kartu.getByRole('link', { name: 'Lihat Corporate Values' }).click()
  await expect(page.getByRole('tab', { name: 'Corporate Values' })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('tab', { name: 'Wawancara AI' }).click()
  await page.getByTestId('cc-sintesis').getByRole('link', { name: 'Lihat Vision & Mission' }).click()
  await expect(page.getByRole('tab', { name: 'Corporate Vision & Mission' })).toHaveAttribute('aria-selected', 'true')
})

test('P5 AH-9: sintesis tanpa daftar tema menampilkan pesan galat, bukan kartu rusak', async ({ page }) => {
  await mockApi(page, (req) => {
    if (req.method === 'GET' && req.path === '/cca/assignments') return { json: { data: { role: 'hr', mine: { leader: null, employee: null }, kpis: { leadersEligible: 0, leadersAssigned: 0, leadersCompleted: 0, employeesAssigned: 0, employeesCompleted: 0 }, leaders: [] } } }
    if (req.method === 'GET' && req.path.startsWith('/cca/')) return { json: { data: [] } }
    return undefined
  })
  await loginSebagai(page, 'hr', { flags: FLAGS })
  await page.goto('/cc?tab=aiv')
  await expect(page.getByTestId('cc-sintesis')).toContainText('Sintesis belum bisa dimuat')
  await expect(page.getByTestId('cc-sintesis').getByText('Lihat Vision & Mission')).toHaveCount(0)
})

// Paritas P8 (docs/designs/paritas-mockup/p8-keputusan-r1-r22.md)
test('P8 R13 AIV-8: pilihan jawaban bergaya .ac mockup dan input satu baris "Atau ketik jawaban Anda sendiri"', async ({ page }) => {
  await mockSesi(page)
  await loginSebagai(page, 'karyawan', { flags: FLAGS })
  await page.goto('/aiv')
  await page.getByRole('button', { name: 'Mulai wawancara' }).click()
  const sesi = page.getByTestId('cc-sesi')
  await sesi.getByLabel('Saya sudah membaca keterangan di atas dan setuju mengikuti wawancara.').check()
  await sesi.getByRole('button', { name: 'Mulai wawancara' }).click()
  const pilihan = sesi.getByRole('group', { name: 'Pilihan jawaban' }).getByRole('button', { name: 'Cukup jelas' })
  // POC30 B4 (T3): pilihan dan gelembung dari ui/ (UiChoiceGroup, UiChatBubble) tanpa beda tampilan
  await expect(pilihan).toHaveClass(/el-ac/)
  await expect(pilihan).toHaveCSS('border-top-left-radius', '8px')
  await expect(pilihan).toHaveCSS('min-height', '36px')
  await expect(pilihan).toHaveCSS('padding', '8px 14px')
  await expect(pilihan).toHaveCSS('border-top-color', 'rgb(115, 119, 127)')
  const ai = sesi.getByTestId('cc-turn-ai').first()
  await expect(ai).toHaveClass(/el-msg el-msg--ai/)
  await expect(ai).toHaveCSS('border-top-left-radius', '16px')
  await expect(ai).toHaveCSS('border-bottom-left-radius', '4px')
  await expect(ai).toHaveCSS('padding', '12px 16px')
  await expect(ai).toHaveCSS('max-width', '78%')
  const jawaban = sesi.getByLabel('Jawaban', { exact: true })
  await expect(jawaban).toHaveJSProperty('tagName', 'INPUT')
  await expect(jawaban).toHaveAttribute('placeholder', 'Atau ketik jawaban Anda sendiri')
  await pilihan.click()
  // pertanyaan kedua tanpa pilihan: placeholder tanpa "Atau"
  await expect(sesi.getByTestId('cc-turn-participant')).toHaveCount(1)
  await expect(sesi.getByLabel('Jawaban', { exact: true })).toHaveAttribute('placeholder', 'Ketik jawaban Anda')
})
