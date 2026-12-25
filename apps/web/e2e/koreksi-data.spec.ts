import { test, expect, type Page } from '@playwright/test'
import { loginSebagai } from './support/sesi'
import { mockApi, cocok, permintaanBelumDimock, responsData, type PermintaanApi, type ResponsApi } from './support/api'
import { tanggalWib } from './support/tanggal'

// RV-3.17 (docs/designs/rv-3-17-koreksi-data.md bagian 9, E1-E6). API di-mock; aturan yang sama terhadap API sungguhan:
// apps/api/tests/integration/rv-3-17-koreksi-data.test.js. Tanggal tetap di sini selalu sudah lewat, kecuali 2062.
const KOREKSI = { flags: { 'dna.development': true, 'dna.assessment_correction': true } }

interface Hasil { id: string; userId: string; competencyId: string; score: number; assessedOn: string; source: string; correctedAt: string | null; retired?: boolean }
const KOMPETENSI: Record<string, { code: string; name: string }> = {
  k1: { code: 'ST-B1', name: 'Eskalasi insiden' }, k2: { code: 'ST-B2', name: 'Analisis log' },
}
const ORANG = [
  { id: 'e1', name: 'Ani', employeeId: 'E-1', jobRoleName: 'Engineer Service Delivery', disabled: false },
  { id: 'e2', name: 'Budi', employeeId: null, jobRoleName: null, disabled: true },
]

/** Mock tiga hal yang dilihat layar: daftar orang, hasil per orang, dan tulis. `tolakBerikutnya` dijawab sekali. */
async function mockKoreksi(page: Page) {
  const st = {
    hasil: [
      { id: 'a1', userId: 'e1', competencyId: 'k1', score: 1, assessedOn: '2062-12-01', source: 'manual_interview', correctedAt: null },
      { id: 'a2', userId: 'e1', competencyId: 'k1', score: 4, assessedOn: '2026-12-18', source: 'ai_interview', correctedAt: null },
      { id: 'a3', userId: 'e2', competencyId: 'k2', score: 2, assessedOn: '2026-11-03', source: 'manual_interview', correctedAt: null, retired: true },
    ] as Hasil[],
    tulis: [] as PermintaanApi[],
    tolakBerikutnya: null as ResponsApi | null,
  }
  const milik = (id: string) => st.hasil.filter((h) => h.userId === id).sort((a, b) => b.assessedOn.localeCompare(a.assessedOn))
  await mockApi(page, (req) => {
    if (cocok(req, 'GET /dna/assessments/employees')) {
      return responsData(ORANG.filter((o) => milik(o.id).length).map((o) => ({ ...o, count: milik(o.id).length, futureCount: milik(o.id).filter((h) => h.assessedOn > tanggalWib(0)).length })))
    }
    const orang = cocok(req, 'GET /dna/employees/:id/assessments')
    if (orang) {
      const rows = milik(orang.id!)
      return responsData({
        person: ORANG.find((o) => o.id === orang.id),
        assessments: rows.map((h) => ({
          id: h.id, score: h.score, assessedOn: h.assessedOn, source: h.source, assessor: null, correctedAt: h.correctedAt,
          latest: rows.find((x) => x.competencyId === h.competencyId) === h,
          competency: { id: h.competencyId, ...KOMPETENSI[h.competencyId], retired: h.retired ?? false, jobRoleName: 'Engineer Service Delivery', careerLevelName: 'L1' },
        })),
      })
    }
    const ubah = cocok(req, 'PATCH /dna/assessments/:id')
    const hapus = cocok(req, 'POST /dna/assessments/:id/delete')
    if (!ubah && !hapus) return undefined
    st.tulis.push(req)
    if (st.tolakBerikutnya) { const r = st.tolakBerikutnya; st.tolakBerikutnya = null; return r }
    if (hapus) { st.hasil = st.hasil.filter((h) => h.id !== hapus.id); return responsData({ id: hapus.id }) }
    const h = st.hasil.find((x) => x.id === ubah!.id)!
    Object.assign(h, (req.body as { to: Partial<Hasil> }).to, { correctedAt: '2026-12-25T03:00:00.000Z' })
    return responsData({ id: h.id, score: h.score, assessedOn: h.assessedOn })
  })
  return st
}

/** Layar Developmental Needs dengan satu jabatan berkamus dan satu pegawai. */
async function mockDna(page: Page) {
  const jabatan = { id: 'jr1', name: 'Engineer Service Delivery' }
  const status = { status: 'available', tool1: true, tool2: true, tool3: true, competencyCount: 1, approvedCount: 1, approved: true, assessedCompetencyCount: 1 }
  await mockApi(page, (req) => {
    if (cocok(req, 'GET /dna/development/overview')) {
      return responsData({
        jobs: [{ ...jabatan, division: null, dictionary: 'available', competencyCount: 1 }], selectedJobRoleId: 'jr1', stageDistribution: [], dictionary: status,
        kpi: { employees: 1, jobFunctions: 0, competencies: 1, jobsWithDictionary: 1, jobsTotal: 1 },
      })
    }
    if (cocok(req, 'GET /dna/development/employees')) return responsData([{ id: 'e1', name: 'Ani', stage: 'basic', met: 0, assessed: 1, total: 1, focus: [] }])
    if (cocok(req, 'GET /dna/employees/:id/development-plan')) {
      return responsData({ person: { id: 'e1', name: 'Ani', jobRoleId: 'jr1', jobRoleName: jabatan.name }, stage: 'basic', met: 0, assessed: 1, total: 1, untiered: 0, focus: [], advice: 'Fokus pada modul Basic.', tiers: [] })
    }
    return undefined
  })
}

/** Kamus dua jabatan: jr1 punya satu kompetensi aktif dan dua pensiun; satu-satunya kompetensi jr2 pensiun. API hanya menyebut yang pensiun ke HR. */
async function mockKamus(page: Page, { hr = true } = {}) {
  const komp = (id: string, name: string, code: string | null = null, careerLevelName: string | null = null) => ({ id, name, code, careerLevelName })
  const st = {
    jabatan: [
      { id: 'jr1', name: 'Engineer Service Delivery', aktif: [komp('c1', 'Analisis log', 'ST-B2')], pensiun: [komp('p1', 'Dokumentasi tiket'), komp('p2', 'Eskalasi insiden', 'ST-B4', 'L1')] },
      { id: 'jr2', name: 'Analis NOC', aktif: [], pensiun: [komp('p3', 'Topologi lama', 'AN-1')] },
    ],
    aktifkan: [] as string[],
    tolakBerikutnya: null as ResponsApi | null,
  }
  const status = (n: number) => ({ status: n ? 'available' : 'none', tool1: n > 0, tool2: false, tool3: false, competencyCount: n, approvedCount: 0, approved: false, assessedCompetencyCount: 0 })
  await mockApi(page, (req) => {
    if (cocok(req, 'GET /dna/development/overview')) {
      const pilih = st.jabatan.find((j) => j.id === (req.query.get('jobRoleId') ?? 'jr1'))!
      return responsData({
        jobs: st.jabatan.map((j) => ({ id: j.id, name: j.name, division: null, dictionary: j.aktif.length ? 'available' : 'none', competencyCount: j.aktif.length, ...(hr ? { hasRetired: j.pensiun.length > 0 } : {}) })),
        selectedJobRoleId: pilih.id, stageDistribution: [], dictionary: status(pilih.aktif.length),
        kpi: { employees: 0, jobFunctions: 0, competencies: pilih.aktif.length, jobsWithDictionary: st.jabatan.filter((j) => j.aktif.length).length, jobsTotal: 2 },
      })
    }
    const kamus = cocok(req, 'GET /dna/job-roles/:id/dictionary')
    if (kamus) {
      const j = st.jabatan.find((x) => x.id === kamus.id)!
      return responsData({
        jobRole: { id: j.id, name: j.name }, jobFunctions: [], dictionary: status(j.aktif.length), ...(hr ? { retired: j.pensiun } : {}),
        competencies: j.aktif.map((c) => ({ id: c.id, code: c.code, name: c.name, stream: null, programTier: 'basic', requiredScore: 3, approvedAt: null, jobFunctionIds: [] })),
      })
    }
    const aktifkan = cocok(req, 'POST /dna/competencies/:id/reactivate')
    if (!aktifkan) return undefined
    if (st.tolakBerikutnya) { const r = st.tolakBerikutnya; st.tolakBerikutnya = null; return r }
    st.aktifkan.push(aktifkan.id!)
    const j = st.jabatan.find((x) => x.pensiun.some((c) => c.id === aktifkan.id))!
    const c = j.pensiun.find((x) => x.id === aktifkan.id)!
    j.pensiun = j.pensiun.filter((x) => x !== c)
    j.aktif.push(c)
    return responsData({ id: c.id, name: c.name })
  })
  return st
}

const tabel = (page: Page, nama: string) => page.getByRole('table', { name: `Hasil asesmen ${nama}` })

test('E1 HR membuka koreksi dari Ringkasan dan dari rencana pegawai', async ({ page }) => {
  await mockDna(page)
  await mockKoreksi(page)
  await loginSebagai(page, 'hr', KOREKSI)
  await page.goto('/dna')
  await page.getByTestId('dn-dash').getByRole('link', { name: 'Koreksi hasil asesmen' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Koreksi hasil asesmen' })).toBeVisible()
  await expect(page.getByLabel('Karyawan')).toHaveValue('')

  await page.goto('/dna?tab=peg')
  await page.getByTestId('dn-plan').getByRole('link', { name: 'Koreksi hasil asesmen Ani' }).click()
  await expect(page.getByLabel('Karyawan')).toHaveValue('e1')
  await expect(tabel(page, 'Ani')).toBeVisible()
})

for (const [siapa, peran, flags] of [
  ['flag koreksi mati', 'hr', { 'dna.development': true }],
  ['atasan', 'atasan', KOREKSI.flags],
  // dashboard.main menyala supaya tampilan HR ditawarkan ke akun ini; API koreksi tetap hanya untuk peran HR
  ['Admin Organisasi yang bukan HR', 'admin', { ...KOREKSI.flags, 'admin.tenant': true, 'dashboard.main': true }],
] as const) {
  test(`E1 tertutup untuk ${siapa}: tanpa tautan, tanpa halaman, tanpa permintaan`, async ({ page }) => {
    await mockDna(page)
    await loginSebagai(page, peran, { flags })
    if (peran !== 'admin') {
      await page.goto('/dna')
      await expect(page.getByTestId('dn-dash')).toBeVisible()
      await expect(page.getByRole('link', { name: /Koreksi hasil asesmen/ })).toHaveCount(0)
      await page.getByRole('tab', { name: 'Kebutuhan pengembangan pegawai' }).click()
      await expect(page.getByTestId('dn-plan')).toBeVisible()
      await expect(page.getByRole('link', { name: /Koreksi hasil asesmen/ })).toHaveCount(0)
    }
    await page.goto('/dna/hasil-asesmen?karyawan=e1')
    await expect(page.getByRole('button', { name: 'Keluar' })).toBeVisible()
    await expect(page).not.toHaveURL(/hasil-asesmen/)
    await expect(page.getByRole('heading', { name: 'Koreksi hasil asesmen' })).toHaveCount(0)
    expect(permintaanBelumDimock(page).filter((r) => /\/assessments/.test(r))).toEqual([])
  })
}

test('E2 HR mengoreksi tanggal salah ketik: skor yang benar kembali menjadi hasil terbaru', async ({ page }) => {
  const st = await mockKoreksi(page)
  await loginSebagai(page, 'hr', KOREKSI)
  await page.goto('/dna/hasil-asesmen')

  // Orang yang punya tanggal di masa depan disebut di atas daftar, dan namanya langsung membuka hasilnya
  await page.getByRole('note').getByRole('link', { name: 'Ani' }).click()
  await expect(page.getByLabel('Karyawan')).toHaveValue('e1')
  const salah = tabel(page, 'Ani').getByRole('row').filter({ hasText: '1 Des 2062' })
  await expect(salah).toContainText('Eskalasi insiden')
  await expect(salah).toContainText('Engineer Service Delivery · L1')
  await expect(salah).toContainText('Terbaru')

  await salah.getByRole('button', { name: 'Koreksi Eskalasi insiden, 1 Des 2062' }).click()
  const dialog = page.getByRole('dialog', { name: 'Koreksi hasil asesmen' })
  await expect(dialog).toContainText('Ani')
  await expect(dialog.getByRole('radio', { name: '1' })).toBeChecked()
  await expect(dialog.getByLabel('Tanggal asesmen')).toHaveValue('2062-12-01')
  await expect(dialog.getByLabel('Tanggal asesmen')).toHaveAttribute('max', tanggalWib(0))

  await dialog.getByLabel('Tanggal asesmen').fill('')
  await dialog.getByRole('button', { name: 'Simpan koreksi' }).click()
  await dialog.getByRole('alert').getByRole('link', { name: 'Isi tanggal asesmen' }).click()
  await expect(dialog.getByLabel('Tanggal asesmen')).toBeFocused()
  expect(st.tulis).toEqual([])

  // Galat server tampil di dialog dan isiannya tetap ada
  st.tolakBerikutnya = { status: 409, json: { error: { code: 'INVALID_STATE', message: 'Hasil asesmen ini sudah berubah. Muat ulang lalu coba lagi.' } } }
  await dialog.getByLabel('Tanggal asesmen').fill('2026-11-10')
  await dialog.getByRole('button', { name: 'Simpan koreksi' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Hasil asesmen ini sudah berubah')
  await expect(dialog.getByLabel('Tanggal asesmen')).toHaveValue('2026-11-10')

  await dialog.getByRole('button', { name: 'Simpan koreksi' }).click()
  await expect(dialog).toBeHidden()
  expect(st.tulis.at(-1)!.body).toEqual({ from: { score: 1, assessedOn: '2062-12-01' }, to: { score: 1, assessedOn: '2026-11-10' } })
  const dikoreksi = tabel(page, 'Ani').getByRole('row').filter({ hasText: '10 Nov 2026' })
  await expect(dikoreksi).toContainText('Dikoreksi')
  await expect(dikoreksi).not.toContainText('Terbaru')
  await expect(tabel(page, 'Ani').getByRole('row').filter({ hasText: '18 Des 2026' })).toContainText('Terbaru')
  await expect(page.getByRole('log')).toContainText('Ani, Eskalasi insiden: skor 1 tanggal 1 Des 2062 menjadi skor 1 tanggal 10 Nov 2026')
  await expect(page.getByRole('note')).toHaveCount(0)

  // Baris pindah urutan, tetapi fokus tetap di tombolnya; karyawan tetap terpilih, juga sesudah muat ulang
  await expect(dikoreksi.getByRole('button', { name: /^Koreksi/ })).toBeFocused()
  await expect(page.getByLabel('Karyawan')).toHaveValue('e1')
  await page.reload()
  await expect(page.getByLabel('Karyawan')).toHaveValue('e1')
  await expect(dikoreksi).toBeVisible()
})

test('E3 HR menghapus hasil salah orang: alasan wajib, nilai yang dihapus tetap terbaca, dan daftar menjadi kosong', async ({ page }) => {
  const st = await mockKoreksi(page)
  await loginSebagai(page, 'hr', KOREKSI)
  await page.goto('/dna/hasil-asesmen')

  // Akun nonaktif tetap bisa dipilih; daftar baru dibuka saat tombol ditekan
  await expect(page.getByLabel('Karyawan').getByRole('option')).toHaveText(['Pilih karyawan', 'Ani · E-1 · Engineer Service Delivery', 'Budi · nonaktif'])
  await page.getByLabel('Karyawan').selectOption('e2')
  await expect(tabel(page, 'Budi')).toHaveCount(0)
  await page.getByRole('button', { name: 'Tampilkan' }).click()
  await expect(tabel(page, 'Budi').getByRole('row').filter({ hasText: 'Analisis log' })).toContainText('Pensiun')

  await page.getByRole('button', { name: 'Hapus Analisis log, 3 Nov 2026' }).click()
  const dialog = page.getByRole('dialog', { name: 'Hapus hasil asesmen' })
  await expect(dialog).toContainText('Budi · Analisis log · skor 2 tanggal 3 Nov 2026')
  await dialog.getByRole('button', { name: 'Hapus hasil ini' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Pilih alasan')
  expect(st.tulis).toEqual([])

  await dialog.getByRole('radio', { name: 'Salah karyawan' }).check()
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Hapus hasil ini' }).click()
  await expect(dialog).toBeHidden()
  expect(st.tulis.map((r) => [r.path, r.body])).toEqual([['/dna/assessments/a3/delete', { from: { score: 2, assessedOn: '2026-11-03' }, reason: 'wrong_employee' }]])

  // Skor dan tanggalnya tetap di layar supaya bisa diimpor lagi, juga sesudah pindah ke karyawan lain
  await expect(page.getByRole('log')).toHaveText('Budi, Analisis log: skor 2 tanggal 3 Nov 2026 dihapus.')
  await expect(tabel(page, 'Budi')).toContainText('Belum ada hasil asesmen.')
  await expect(page.getByLabel('Karyawan')).toHaveValue('e2')
  await expect(page.getByRole('heading', { name: 'Hasil asesmen Budi' })).toBeFocused()
  await page.getByRole('note').getByRole('link', { name: 'Ani' }).click()
  await expect(tabel(page, 'Ani')).toBeVisible()
  await expect(page.getByRole('log')).toContainText('skor 2 tanggal 3 Nov 2026 dihapus')
})

test('tombol Kembali saat dialog terbuka menutup dialognya, bukan membawanya ke karyawan lain', async ({ page }) => {
  await mockKoreksi(page)
  await loginSebagai(page, 'hr', KOREKSI)
  await page.goto('/dna/hasil-asesmen?karyawan=e2')
  await page.getByRole('note').getByRole('link', { name: 'Ani' }).click()
  await page.getByRole('button', { name: 'Koreksi Eskalasi insiden, 18 Des 2026' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.goBack()
  await expect(tabel(page, 'Budi')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('Tampilkan tanpa memilih karyawan memberi tahu apa yang kurang; organisasi tanpa hasil diberi keterangan', async ({ page }) => {
  const st = await mockKoreksi(page)
  await loginSebagai(page, 'hr', KOREKSI)
  await page.goto('/dna/hasil-asesmen')
  await page.getByRole('button', { name: 'Tampilkan' }).click()
  await expect(page.getByLabel('Karyawan')).toHaveAccessibleDescription(/Pilih karyawan dulu/)
  await expect(page.getByLabel('Karyawan')).toBeFocused()
  await page.getByLabel('Karyawan').selectOption('e1')
  await expect(page.getByLabel('Karyawan')).toHaveAccessibleDescription('')

  st.hasil = []
  await page.reload()
  await expect(page.getByLabel('Karyawan')).toHaveAccessibleDescription('Belum ada karyawan yang punya hasil asesmen.')
})

test('jawaban yang tiba belakangan tidak menimpa karyawan yang dipilih sesudahnya', async ({ page }) => {
  await mockKoreksi(page)
  let lepas = () => {}
  const tertahan = new Promise<void>((ok) => { lepas = ok })
  await mockApi(page, async (req) => {
    if (cocok(req, 'GET /dna/employees/e1/assessments')) await tertahan
    return undefined
  })
  await loginSebagai(page, 'hr', KOREKSI)
  await page.goto('/dna/hasil-asesmen?karyawan=e1')
  await page.getByLabel('Karyawan').selectOption('e2')
  await page.getByRole('button', { name: 'Tampilkan' }).click()
  await expect(tabel(page, 'Budi')).toBeVisible()
  const terlambat = page.waitForResponse('**/dna/employees/e1/assessments')
  lepas()
  await (await terlambat).finished()
  await page.evaluate('new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))')
  await expect(page.getByRole('heading', { name: 'Hasil asesmen Budi' })).toBeVisible()
  await expect(page.getByLabel('Karyawan')).toHaveValue('e2')
})

for (const [keadaan, koreksi, older, pesan] of [
  ['koreksi terbuka', true, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], 'Baris 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 dan 2 baris lain belum dipakai karena sudah ada hasil yang lebih baru. Bila tanggal hasil itu salah, minta HR mengoreksinya di Developmental Needs.'],
  ['koreksi tertutup', false, [3, 7], 'Baris 3, 7 belum dipakai karena sudah ada hasil yang lebih baru.'],
  ['semua baris dipakai', true, [], ''],
] as const) {
  test(`E6 impor hasil DNA menyebut baris yang belum dipakai: ${keadaan}`, async ({ page }) => {
    const berkas = { id: 'b1', kind: 'dna_results', filename: 'hasil.csv', rowCount: 12, options: {}, createdAt: '2026-12-20T03:00:00Z', createdByName: 'Admin' }
    await mockApi(page, (req) => {
      if (cocok(req, 'GET /tenant-admin/imports/summary')) {
        return responsData({
          competencyModel: [], performance: [], integrations: { elitementor: { status: 'belum_dikonfigurasi', organizationMapped: false, sso: false, webhookSync: false }, lms: { targets: [], gapExport: false } },
          steps: [{ no: '5.1', key: 'dna_results', area: 'dna', label: 'Hasil DNA manual', description: 'Skor 0-4.', lastImport: null }],
        })
      }
      if (cocok(req, 'GET /tenant-admin/imports/choices')) return responsData({ projects: [], programs: [], plans: [] })
      if (cocok(req, 'GET /tenant-admin/imports/dna/templates')) return responsData([{ key: 'dna_results', label: 'Hasil DNA manual', description: 'Skor 0-4.', options: [], fields: [{ key: 'score', header: 'Skor', required: true, oneOf: null, help: null, example: 2 }] }])
      if (cocok(req, 'POST /tenant-admin/imports/dna/dna_results')) return responsData({ ...berkas, status: 'uploaded', headers: ['Skor'], mapping: { score: 'Skor' }, result: null, committedAt: null }, 201)
      if (cocok(req, 'POST /tenant-admin/imports/dna/batches/b1/preview')) return responsData({ valid: 12, rejectedCount: 0, rejected: [], sample: [] })
      if (cocok(req, 'POST /tenant-admin/imports/dna/batches/b1/commit')) return responsData({ ...berkas, status: 'committed', headers: [], mapping: {}, result: { imported: 12, rejectedCount: 0, rejected: [], older }, committedAt: '2026-12-20T03:01:00Z' })
      return undefined
    })
    await loginSebagai(page, 'admin', { flags: { 'admin.tenant': true, 'dna.development': true, 'dna.assessment_correction': koreksi } })
    await page.goto('/admin/impor#impor-dna_results')
    const langkah = page.getByTestId('langkah-dna_results')
    await langkah.getByLabel('Berkas (.xlsx atau .csv)').setInputFiles({ name: 'hasil.csv', mimeType: 'text/csv', buffer: Buffer.from('Skor\n2\n') })
    await langkah.getByRole('button', { name: 'Periksa' }).click()
    await langkah.getByRole('button', { name: 'Simpan 12 baris' }).click()
    await expect(langkah.getByRole('status').getByRole('paragraph')).toHaveText(['12 baris disimpan dari hasil.csv.', ...(pesan ? [pesan] : [])])

    // Berkas berikutnya memulai dari awal: keterangan lama tidak tertinggal
    await langkah.getByLabel('Berkas (.xlsx atau .csv)').setInputFiles({ name: 'hasil.csv', mimeType: 'text/csv', buffer: Buffer.from('Skor\n2\n') })
    await expect(langkah.getByRole('button', { name: 'Periksa' })).toBeVisible()
    await expect(langkah.getByRole('status')).toHaveText('')
  })
}

test('E4 HR mengaktifkan lagi kompetensi pensiun lewat dialog konfirmasi', async ({ page }) => {
  const st = await mockKamus(page)
  await loginSebagai(page, 'hr', { flags: { 'dna.development': true } })
  await page.goto('/dna?tab=kamus')
  const pensiun = page.getByRole('region', { name: 'Kompetensi pensiun' })
  const kamus = page.getByRole('table', { name: 'Kamus kompetensi' })
  await expect(kamus).toContainText('Analisis log')
  await expect(kamus).not.toContainText('Eskalasi insiden')
  const tombol = pensiun.getByRole('button', { name: 'Aktifkan lagi Eskalasi insiden, ST-B4, L1' })
  await expect(tombol).toBeHidden()
  await pensiun.getByText('Kompetensi pensiun (2)').click()

  // Konfirmasi menyebut akibatnya; Batal adalah fokus awal dan tidak mengirim apa pun
  await tombol.click()
  const dialog = page.getByRole('dialog', { name: 'Aktifkan lagi Eskalasi insiden?' })
  await expect(dialog).toContainText('skor lamanya dihitung lagi')
  await expect(dialog).toContainText('Sahkan kamus')
  await expect(dialog).toContainText('perlu diimpor lagi')
  await expect(dialog).toContainText('usulan atasan')
  await expect(dialog.getByRole('button', { name: 'Batal' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(tombol).toBeFocused()
  expect(st.aktifkan).toEqual([])

  // Galat API tampil di dialog, dan daftarnya tidak berubah
  st.tolakBerikutnya = { status: 409, json: { error: { code: 'CONFLICT', message: 'Sudah ada kompetensi aktif dengan nama yang sama di jabatan dan jenjang ini' } } }
  await tombol.click()
  await dialog.getByRole('button', { name: 'Aktifkan lagi' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Sudah ada kompetensi aktif dengan nama yang sama')
  await dialog.getByRole('button', { name: 'Aktifkan lagi' }).click()

  await expect(dialog).toBeHidden()
  // Tombol barisnya hilang, jadi fokus pindah ke pesan hasil
  await expect(pensiun.locator(':focus')).toHaveText('Eskalasi insiden aktif lagi. Sahkan kamus supaya ikut dihitung di Training Needs.')
  expect(st.aktifkan).toEqual(['p2'])
  await expect(kamus).toContainText('Eskalasi insiden')
  await expect(pensiun.getByText('Kompetensi pensiun (1)')).toBeVisible()
  await expect(tombol).toHaveCount(0)
})

test('E4 jabatan yang semua kompetensinya pensiun bisa dibuka HR, dan kamusnya tersedia lagi sesudah diaktifkan', async ({ page }) => {
  await mockKamus(page)
  await loginSebagai(page, 'hr', { flags: { 'dna.development': true } })
  await page.goto('/dna?tab=kamus')
  const jabatan = page.getByTestId('dn-jobs').getByRole('button', { name: /Analis NOC/ })
  await expect(jabatan).toContainText('Belum tersedia')
  await jabatan.click()
  const pensiun = page.getByRole('region', { name: 'Kompetensi pensiun' })
  await pensiun.getByText('Kompetensi pensiun (1)').click()
  await pensiun.getByRole('button', { name: 'Aktifkan lagi Topologi lama, AN-1' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Aktifkan lagi' }).click()
  await expect(pensiun.locator(':focus')).toHaveText(/^Topologi lama aktif lagi\./)
  await expect(pensiun.getByText(/Kompetensi pensiun \(/)).toHaveCount(0)
  await expect(jabatan).toContainText('Kamus tersedia')

  // Pesan itu milik jabatan ini saja
  await page.getByTestId('dn-jobs').getByRole('button', { name: /Engineer Service Delivery/ }).click()
  await expect(page.getByRole('table', { name: 'Kamus kompetensi' })).toContainText('Analisis log')
  await expect(page.getByText(/aktif lagi\./)).toHaveCount(0)
})

test('E4 atasan tidak melihat kompetensi pensiun, dan jabatan tanpa kamus tetap tidak bisa dibuka', async ({ page }) => {
  await mockKamus(page, { hr: false })
  await loginSebagai(page, 'atasan', { flags: { 'dna.development': true } })
  await page.goto('/dna?tab=kamus')
  await expect(page.getByRole('table', { name: 'Kamus kompetensi' })).toContainText('Analisis log')
  await expect(page.getByText(/pensiun/i)).toHaveCount(0)
  await expect(page.getByTestId('dn-jobs').getByRole('button', { name: /Analis NOC/ })).toBeDisabled()
})
