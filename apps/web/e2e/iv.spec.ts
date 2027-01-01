import { test, expect, type Page } from '@playwright/test'
import type { ConsentText } from '../src/api/consent-texts'
import { loginSebagai, type Peran } from './support/sesi'
import { cocok, mockApi, permintaanBelumDimock, responsData } from './support/api'
import { sesiWawancara, type OpsiSesiWawancara } from './support/wawancara'
import { penanganHasilSaya } from './support/hasil-saya'
import { teksPersetujuan, ujiHasilTertahan, ujiSetujuUlang } from './support/teks-persetujuan'

// B6 Wawancara akar masalah: daftar sesi dan alur persetujuan → wawancara → ringkasan → selesai.
// Spek: docs/designs/b6-wawancara-akar-masalah.md bagian 15. API di-mock.

const SUMMARY_ON = { 'tna.interview_summary': true }

type Opts = Omit<OpsiSesiWawancara, 'pemilik'> & { peran?: Peran; flags?: Record<string, boolean> }

/** Masuk lewat support/ B18 (loginSebagai + mockApi) dengan sesi s1 berstate. Mengembalikan permintaan tulis yang dikirim layar. */
async function setup(page: Page, { peran = 'karyawan', flags, ...sesi }: Opts = {}) {
  const { penangan, terkirim } = sesiWawancara({ ...sesi, pemilik: `u-${peran}` })
  await mockApi(page, penangan)
  await loginSebagai(page, peran, { submodules: ['cca', 'dna', 'tna', 'ina'], flags })
  return terkirim
}

// Layar tidak boleh bergantung pada endpoint yang tidak di-mock (jaring pengaman support/api.ts)
test.afterEach(({ page }) => { expect(permintaanBelumDimock(page)).toEqual([]) })

test('daftar wawancara menampilkan topik, durasi, tenggat, dan riwayat', async ({ page }) => {
  await setup(page)
  await page.goto('/iv')
  await expect(page.getByRole('heading', { level: 1, name: 'Wawancara akar masalah' })).toBeVisible()
  const open = page.getByTestId('iv-open')
  await expect(open).toContainText('Analisis insiden')
  await expect(open).toContainText('15 menit')
  await expect(open).toContainText('Belum mulai')
  await expect(page.getByTestId('iv-history')).toContainText('Target kerja yang belum tercapai')
  await open.getByRole('link', { name: /Analisis insiden/ }).click()
  await expect(page).toHaveURL(/\/iv\/s1$/)
})

test('persetujuan tanpa centang menampilkan ringkasan galat', async ({ page }) => {
  await setup(page, { flags: SUMMARY_ON })
  await page.goto('/iv/s1')
  await expect(page.getByText('Topik: Analisis insiden')).toBeVisible()
  // review P3: teks breadcrumb sama dengan mockup
  await expect(page.getByRole('navigation', { name: 'Lokasi' })).toHaveText(/Training Needs\s*›\s*Wawancara akar masalah/)
  await page.getByRole('button', { name: 'Lanjut ke wawancara' }).click()
  await expect(page.getByRole('alert')).toContainText('Centang persetujuan untuk melanjutkan')
  // Ringkasan galat mengambil fokus supaya dibacakan; tautannya membawa ke kotak centang
  await expect(page.getByRole('alert')).toBeFocused()
  await page.getByRole('alert').getByRole('link', { name: 'Centang persetujuan untuk melanjutkan' }).click()
  await expect(page.getByTestId('consent-check')).toBeFocused()
})

for (const [n, lokasi, bukan] of [
  [1, 'Percakapan Anda diproses oleh model AI Claude melalui Amazon Web Services di Singapura.', 'Jakarta'],
  [2, 'Percakapan Anda diproses oleh model AI Claude melalui Amazon Web Services di Jakarta, Indonesia.', 'Singapura'],
] as const) {
  test(`RV-1.4: teks persetujuan, lokasi AI, dan kodenya datang dari jawaban API, dan kode itu yang dikirim: tna-v1.${n}`, async ({ page }) => {
    const sent = await setup(page, { teks: () => teksPersetujuan('tna', n) })
    await page.goto('/iv/s1')
    const persetujuan = page.getByTestId('consent')
    await expect(persetujuan).toContainText(lokasi)
    await expect(persetujuan).not.toContainText(bukan)
    await expect(persetujuan).toContainText(`tna-v1.${n}`)
    await page.getByRole('checkbox', { name: 'Saya sudah membaca keterangan di atas dan setuju mengikuti wawancara.' }).check()
    await page.getByRole('button', { name: 'Lanjut ke wawancara' }).click()
    await expect(page.getByTestId('turn-ai')).toContainText('analisis insiden terakhir')
    expect(sent.find((x) => x.path === 'consent')?.body).toEqual({ consentVersion: `tna-v1.${n}` })
  })
}

for (const [jenis, sesi] of [['tna', {}], ['tna-dampak', { ukurDampak: true }]] as [string, Opts][]) {
  test(`RV-1.4: teks ${jenis} menyebut semua yang bisa dilihat HR dan atasan langsung`, async ({ page }) => {
    await setup(page, sesi)
    await page.goto('/iv/s1')
    const butir = page.getByTestId('consent').getByRole('listitem')
    await expect(butir.filter({ hasText: /^HR:/ })).toHaveText('HR: status wawancara, temuan dari wawancara, dan catatan yang Anda tulis untuk HR, bukan percakapan lengkap Anda.')
    await expect(butir.filter({ hasText: /^Atasan langsung:/ })).toHaveText('Atasan langsung: status wawancara, temuan yang sudah ditinjau HR, serta rencana belajar Anda dan kemajuannya, bukan percakapan lengkap Anda.')
  })
}

// Isi versi 2 sengaja berbeda dari teks awal: legal mengganti seluruh teks tanpa ubah kode (RV-2.3)
const VERSI_DUA: ConsentText = {
  code: 'tna-v2.1', kind: 'tna', statement: 'Saya setuju dengan versi dua.', textHash: 'hash-uji',
  blocks: [
    { type: 'heading', text: 'Judul versi dua' },
    { type: 'paragraph', text: 'Kalimat **tebal** dan <em>tanda</em> biasa.' },
    { type: 'subheading', text: 'Bagian baru' },
    { type: 'list', items: ['Butir satu', 'Butir **dua**'] },
    { type: 'ai_location', text: 'Kalimat lokasi versi dua.' },
  ],
}

test('RV-1.4: teks berganti saat dibaca: setuju ditolak, teks dan kode baru tampil, centang terhapus, lalu kode baru yang terkirim', async ({ page }) => {
  let teks = teksPersetujuan('tna')
  const sent = await setup(page, { teks: () => teks })
  await page.goto('/iv/s1')
  await page.getByTestId('consent-check').check()
  teks = VERSI_DUA
  await page.getByRole('button', { name: 'Lanjut ke wawancara' }).click()

  await expect(page.getByRole('alert')).toContainText('Teks persetujuan sudah berubah. Baca dan setujui teks tna-v2.1.')
  await expect(page.getByRole('alert')).toBeFocused()
  const persetujuan = page.getByTestId('consent')
  await expect(persetujuan.getByRole('heading', { level: 2, name: 'Judul versi dua' })).toBeVisible()
  await expect(persetujuan.getByRole('heading', { level: 3, name: 'Bagian baru' })).toBeVisible()
  await expect(persetujuan.getByText('Kalimat tebal dan <em>tanda</em> biasa.')).toBeVisible()
  await expect(persetujuan.locator('strong')).toHaveText(['tebal', 'dua'])
  await expect(persetujuan.getByRole('listitem')).toHaveText(['Butir satu', 'Butir dua'])
  await expect(persetujuan).toContainText('Kalimat lokasi versi dua.')
  await expect(persetujuan).toContainText('tna-v2.1')
  await expect(persetujuan).not.toContainText('Persetujuan sebelum mulai')

  const centang = page.getByRole('checkbox', { name: 'Saya setuju dengan versi dua.' })
  await expect(centang).not.toBeChecked()
  await page.getByRole('button', { name: 'Lanjut ke wawancara' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Centang persetujuan untuk melanjutkan' })).toBeFocused()
  expect(sent.map((x) => x.body)).toEqual([{ consentVersion: 'tna-v1.1' }])
  await centang.check()
  await page.getByRole('button', { name: 'Lanjut ke wawancara' }).click()
  await expect(page.getByTestId('turn-ai')).toContainText('analisis insiden terakhir')
  expect(sent.map((x) => x.body)).toEqual([{ consentVersion: 'tna-v1.1' }, { consentVersion: 'tna-v2.1' }])
})

test('RV-1.4: teks persetujuan belum terbit: ada pesan, tanpa kotak centang dan tombol mulai', async ({ page }) => {
  await setup(page, { teks: () => null })
  await page.goto('/iv/s1')
  await expect(page.getByTestId('consent')).toContainText('Teks persetujuan untuk wawancara ini belum terbit. Hubungi HR.')
  await expect(page.getByRole('checkbox')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Lanjut ke wawancara' })).toHaveCount(0)
})

/** Wawancara yang sudah berjalan: satu jawaban tersimpan, dan pertanyaan kedua menunggu dijawab. */
const BERJALAN: Opts['state'] = {
  status: 'in_progress',
  turns: [
    { speaker: 'ai', text: 'Ceritakan analisis insiden terakhir yang Anda kerjakan.', at: '', id: '201' },
    { speaker: 'human', text: 'Minggu lalu, gangguan pembayaran.', at: '', id: '202' },
    { speaker: 'ai', text: 'Apa yang paling menghambat saat itu?', at: '', id: '203' },
  ],
}

for (const [jenis, sesi, fakta] of [
  ['tna', {}, 'Asisten AI akan membahas kompetensi "Analisis insiden" dan pekerjaan Anda yang terkait.'],
  ['tna-dampak', { ukurDampak: true }, 'Ini wawancara ulang setelah tindakan perbaikan selesai. Asisten AI akan menanyakan apa yang berubah pada kompetensi "Analisis insiden" sejak itu.'],
] as [string, Opts, string][]) {
  test(`RV-1.4: teks ${jenis} berganti selagi mengisi: karyawan setuju ulang, lalu melanjutkan percakapan yang sama`, async ({ page }) => {
    const berlaku: { teks: ConsentText | null } = { teks: teksPersetujuan(jenis) }
    const sent = await setup(page, { ...sesi, state: BERJALAN, pertanyaan: 3, teks: () => berlaku.teks })
    await page.goto('/iv/s1')
    await ujiSetujuUlang(page, { jenis, berlaku, fakta, layar: page.getByTestId('consent') })
    expect(sent.filter((x) => x.path === 'consent').map((x) => x.body)).toEqual([{ consentVersion: `${jenis}-v1.2` }])
    // Yang ditolak lalu yang dikirim lagi: keduanya menjawab pertanyaan yang sama
    const jawaban = { text: 'Jawaban yang sempat ditolak.', afterTurnId: '203' }
    expect(sent.filter((x) => x.path === 'turns').slice(0, 2).map((x) => x.body)).toEqual([jawaban, jawaban])
  })
}

test('RV-1.4: wawancara dimulai dari awal: jawaban yang belum terkirim tidak terbawa', async ({ page }) => {
  await setup(page, { flags: SUMMARY_ON, state: BERJALAN })
  await page.goto('/iv/s1')
  await page.getByLabel('Jawaban').fill('Ditulis setelah ringkasannya ada.')
  // Ringkasannya sudah dibuat dari tab lain, jadi server menolak jawaban ini
  await page.evaluate("fetch('/api/tna/sessions/s1/summary', { method: 'POST' })")
  await page.getByRole('button', { name: 'Kirim' }).click()
  await page.getByRole('button', { name: /Ulangi wawancara/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Hapus dan ulangi' }).click()
  await page.getByTestId('consent-check').check()
  await page.getByRole('button', { name: 'Lanjut ke wawancara' }).click()
  await expect(page.getByLabel('Jawaban')).toHaveValue('')
})

/** Wawancara kedua (s2) yang sedang berjalan, lalu wawancara pertama (s1) dibuka dari daftar. */
async function bukaDuaWawancara(page: Page) {
  await mockApi(page, (req) => (cocok(req, 'GET /tna/sessions/s2')
    ? responsData({ id: 's2', status: 'in_progress', step: 'chat', turns: [{ speaker: 'ai', text: 'Pertanyaan di wawancara kedua.', at: '' }], transcriptVisible: true })
    : undefined))
  await page.goto('/iv/s2')
  await page.getByRole('link', { name: 'Wawancara akar masalah' }).click()
  await page.getByTestId('iv-open').getByRole('link', { name: /Analisis insiden/ }).click()
  await expect(page.getByText('Apa yang paling menghambat saat itu?')).toBeVisible()
}

test('RV-1.4: wawancara lain dibuka: jawaban yang belum terkirim tidak terbawa', async ({ page }) => {
  await setup(page, { state: BERJALAN })
  await bukaDuaWawancara(page)
  await page.getByLabel('Jawaban').fill('Belum saya kirim.')
  await page.evaluate('history.go(-2)')
  await expect(page.getByText('Pertanyaan di wawancara kedua.')).toBeVisible()
  await expect(page.getByLabel('Jawaban')).toHaveValue('')
})

test('RV-1.17: wawancara lain dibuka saat dialog konfirmasi terbuka: dialognya tertutup dan tidak ada yang terkirim', async ({ page }) => {
  const sent = await setup(page, { state: BERJALAN })
  await bukaDuaWawancara(page)
  await page.getByRole('button', { name: 'Akhiri wawancara' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.evaluate('history.go(-2)')
  await expect(page.getByText('Pertanyaan di wawancara kedua.')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(sent).toEqual([])
})

test('RV-1.4: jawaban terakhir dibalas setelah wawancara lain dibuka: wawancara itu masih bisa dijawab', async ({ page }) => {
  await setup(page, { state: BERJALAN })
  let jawab = () => {}
  const tahan = new Promise<void>((selesai) => { jawab = selesai })
  await mockApi(page, async (req) => { if (cocok(req, 'POST /tna/sessions/s1/turns')) await tahan; return undefined })
  await bukaDuaWawancara(page)
  await page.getByLabel('Jawaban').fill('Jawaban terakhir untuk wawancara pertama.')
  const dibalas = page.waitForResponse('**/api/tna/sessions/s1/turns')
  await page.getByRole('button', { name: 'Kirim' }).click()
  await page.evaluate('history.go(-2)')
  await expect(page.getByText('Pertanyaan di wawancara kedua.')).toBeVisible()
  jawab()
  expect((await (await dibalas).json()).data.done).toBe(true)
  await page.evaluate('new Promise((lanjut) => { setTimeout(lanjut, 200) })') // layar selesai mengolah balasannya
  await expect(page.getByLabel('Jawaban')).toBeVisible()
})

test('RV-1.4: wawancara selesai dikirim setelah wawancara lain dibuka: karyawan tetap di sana dan tulisannya tidak hilang', async ({ page }) => {
  await setup(page, { state: BERJALAN })
  let jawab = () => {}
  const tahan = new Promise<void>((selesai) => { jawab = selesai })
  await mockApi(page, async (req) => { if (cocok(req, 'POST /tna/sessions/s1/complete')) await tahan; return undefined })
  await bukaDuaWawancara(page)
  const terkirim = page.waitForResponse('**/api/tna/sessions/s1/complete')
  await page.getByRole('button', { name: 'Akhiri wawancara' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Akhiri dan kirim' }).click()
  await page.evaluate('history.go(-2)')
  await expect(page.getByText('Pertanyaan di wawancara kedua.')).toBeVisible()
  await page.getByLabel('Jawaban').fill('Sedang saya tulis.')
  jawab()
  await (await terkirim).finished()
  await page.evaluate('new Promise((lanjut) => { setTimeout(lanjut, 200) })') // layar selesai mengolah balasannya
  await expect(page).toHaveURL(/\/iv\/s2$/)
  await expect(page.getByLabel('Jawaban')).toHaveValue('Sedang saya tulis.')
})

test('RV-1.4: ringkasan selesai disusun setelah wawancara lain dibuka: temuannya tidak muncul di sana', async ({ page }) => {
  await setup(page, { flags: SUMMARY_ON, state: { ...BERJALAN, turns: BERJALAN?.turns?.slice(0, 2) } })
  let jawab = () => {}
  const tahan = new Promise<void>((selesai) => { jawab = selesai })
  await mockApi(page, async (req) => {
    if (cocok(req, 'POST /tna/sessions/s1/summary')) await tahan
    if (cocok(req, 'GET /tna/sessions/s2')) return responsData({ id: 's2', status: 'in_progress', step: 'summary', turns: [], transcriptVisible: true })
    if (cocok(req, 'GET /tna/sessions/s2/summary')) return responsData({ findings: [{ title: 'Temuan di wawancara kedua', detail: '', category: 'training', confidence: 0.8 }], state: 'pending' })
    return undefined
  })
  await page.goto('/iv/s2')
  await page.getByRole('link', { name: 'Wawancara akar masalah' }).click()
  await page.getByTestId('iv-open').getByRole('link', { name: /Analisis insiden/ }).click()
  const disusun = page.waitForResponse('**/api/tna/sessions/s1/summary')
  await page.getByRole('button', { name: 'Lihat ringkasan temuan' }).click()
  await page.evaluate('history.go(-2)')
  await expect(page.getByText('Temuan di wawancara kedua')).toBeVisible()
  jawab()
  await (await disusun).finished()
  await page.evaluate('new Promise((lanjut) => { setTimeout(lanjut, 200) })') // layar selesai mengolah ringkasannya
  await expect(page.getByText('Temuan di wawancara kedua')).toBeVisible()
  await expect(page.getByText('Belum paham langkah eskalasi insiden')).toHaveCount(0)
})

test('RV-1.4: jawaban ditolak setelah wawancara lain dibuka: jawaban dan galatnya tidak muncul di sana', async ({ page }) => {
  let teks = teksPersetujuan('tna')
  const sent = await setup(page, { state: BERJALAN, teks: () => teks })
  let jawab = () => {}
  const tahan = new Promise<void>((selesai) => { jawab = selesai })
  await mockApi(page, async (req) => { if (cocok(req, 'POST /tna/sessions/s1/turns')) await tahan; return undefined })
  await bukaDuaWawancara(page)
  teks = teksPersetujuan('tna', 2)
  await page.getByLabel('Jawaban').fill('Jawaban untuk wawancara pertama.')
  const ditolak = page.waitForResponse('**/api/tna/sessions/s1/turns')
  await page.getByRole('button', { name: 'Kirim' }).click()
  await page.evaluate('history.go(-2)')
  await expect(page.getByText('Pertanyaan di wawancara kedua.')).toBeVisible()
  jawab()
  expect((await ditolak).status()).toBe(409)
  await page.evaluate('new Promise((lanjut) => { setTimeout(lanjut, 200) })') // layar selesai mengolah penolakannya
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByLabel('Jawaban')).toHaveValue('')
  expect(sent.map((x) => x.path)).toEqual(['turns'])
})

test('RV-1.4: setuju ulang di langkah ringkasan: ringkasannya tampil lagi dan bisa dikirim', async ({ page }) => {
  let teks = teksPersetujuan('tna')
  const sent = await setup(page, { flags: SUMMARY_ON, state: { ...BERJALAN, summaryAt: '2026-11-20T03:00:00.000Z' }, teks: () => teks })
  await page.goto('/iv/s1')
  const temuan = page.getByText('Belum paham langkah eskalasi insiden')
  const audit = page.locator('.el-card .el-audit')
  await expect(temuan).toBeVisible()
  await expect(audit).toContainText('log audit: persetujuan tercatat · 1 jawaban')
  teks = teksPersetujuan('tna', 2)
  await page.getByRole('button', { name: 'Sesuai, kirim ke HR' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Kirim ke HR' }).click()
  await expect(audit).toContainText('log audit: persetujuan perlu diperbarui · 1 jawaban')
  await expect(temuan).toHaveCount(0)
  await page.getByTestId('consent-check').check()
  await page.getByRole('button', { name: 'Setujui dan lanjutkan' }).click()
  await expect(temuan).toBeVisible()
  await expect(audit).toContainText('log audit: persetujuan tercatat · 1 jawaban')
  await page.getByRole('button', { name: 'Sesuai, kirim ke HR' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Kirim ke HR' }).click()
  await expect(page.getByText('Ringkasan sudah dikirim ke HR untuk ditinjau.')).toBeVisible()
  expect(sent.map((x) => x.path)).toEqual(['confirm', 'consent', 'confirm'])
})

// RV-1.4: topik sesi ditulis aplikasi di atas teks katalog. Target dan realisasi hanya disebut bila AI menerimanya
const KPI = { focusKind: 'okr', focusLabel: 'Waktu respons', focusMetricType: 'kpi' }
const TANPA_TOPIK = { focusKind: null, focusLabel: null }
const MELESET = { triggerRecordIds: ['rek-1'] }
for (const [gap, sesi, kalimat] of [
  ['kompetensi', {}, 'Asisten AI akan membahas kompetensi "Analisis insiden" dan pekerjaan Anda yang terkait.'],
  ['target kerja', { detail: { ...KPI, ...MELESET } }, 'Asisten AI akan membahas target kerja KPI "Waktu respons" beserta target dan realisasinya. Bila angkanya salah, sampaikan saat wawancara.'],
  ['target kerja, tanpa target yang meleset', { detail: KPI }, 'Asisten AI akan membahas target kerja KPI "Waktu respons" dan pekerjaan Anda yang terkait.'],
  ['undangan tanpa topik', { detail: { ...TANPA_TOPIK, ...MELESET } }, 'Asisten AI akan menyebut KPI Anda yang belum tercapai beserta target dan realisasinya. Bila angkanya salah, sampaikan saat wawancara.'],
  ['undangan tanpa topik, tanpa target yang meleset', { detail: TANPA_TOPIK }, 'Asisten AI akan membahas pekerjaan Anda dan kompetensi di jabatan Anda.'],
  ['ukur dampak (INA 11.2)', { ukurDampak: true }, 'Ini wawancara ulang setelah tindakan perbaikan selesai. Asisten AI akan menanyakan apa yang berubah pada kompetensi "Analisis insiden" sejak itu.'],
  ['ukur dampak target kerja', { ukurDampak: true, detail: { ...KPI, focusLabel: 'Waktu respons (ukur dampak)' } }, 'Ini wawancara ulang setelah tindakan perbaikan selesai. Asisten AI akan menanyakan apa yang berubah pada target kerja KPI "Waktu respons" sejak itu.'],
] as [string, Opts, string][]) {
  test(`persetujuan menyebut topik sesuai jenis gap: ${gap}`, async ({ page }) => {
    await setup(page, sesi)
    await page.goto('/iv/s1')
    await expect(page.getByTestId('consent').getByRole('paragraph').first()).toHaveText(kalimat)
  })
}

test('AI selesai bertanya lebih cepat: kotak jawaban hilang dan pesan langkah berikutnya diumumkan (T10 UAT 11 Des)', async ({ page }) => {
  await setup(page, { flags: SUMMARY_ON })
  await page.goto('/iv/s1')
  await page.getByTestId('consent-check').check()
  await page.getByRole('button', { name: 'Lanjut ke wawancara' }).click()
  await expect(page.getByRole('status').filter({ has: page.getByTestId('iv-ai-selesai') })).toHaveCount(0)
  await page.getByLabel('Jawaban').fill('Saya belum pernah dilatih eskalasi.')
  await page.getByRole('button', { name: 'Kirim' }).click()
  await expect(page.getByLabel('Jawaban')).toHaveCount(0)
  await expect(page.getByRole('status').filter({ has: page.getByTestId('iv-ai-selesai') }))
    .toHaveText('AI sudah selesai bertanya. Klik Lihat ringkasan temuan untuk memeriksa jawaban Anda, lalu kirim ke HR.')
})

test('tombol ringkasan baru ada setelah AI selesai bertanya, bukan sejak jawaban pertama (RV-1.19)', async ({ page }) => {
  await setup(page, { flags: SUMMARY_ON, state: { status: 'in_progress', turns: [
    { speaker: 'ai', text: 'Ceritakan analisis insiden terakhir Anda.', at: '' }, { speaker: 'human', text: 'Saya belum pernah dilatih eskalasi.', at: '' },
    { speaker: 'ai', text: 'Siapa yang biasanya membantu Anda?', at: '' },
  ] } })
  await page.goto('/iv/s1')
  const ringkasan = page.getByRole('button', { name: 'Lihat ringkasan temuan' })
  await expect(page.getByLabel('Jawaban')).toBeVisible()
  await expect(ringkasan).toHaveCount(0)
  await page.getByLabel('Jawaban').fill('Rekan satu tim.')
  await page.getByRole('button', { name: 'Kirim' }).click()
  await expect(ringkasan).toBeVisible()
})

test('alur lengkap: persetujuan, jawaban, ringkasan, kirim ke HR', async ({ page }) => {
  const sent = await setup(page, { flags: SUMMARY_ON })
  await page.goto('/iv/s1')
  await page.getByTestId('consent-check').check()
  await page.getByRole('button', { name: 'Lanjut ke wawancara' }).click()
  await expect(page.getByTestId('turn-ai')).toContainText('analisis insiden terakhir')
  expect(sent.find((x) => x.path === 'consent')?.body).toEqual({ consentVersion: 'tna-v1.1' })
  await page.getByLabel('Jawaban').fill('Saya belum pernah dilatih eskalasi.')
  await page.getByRole('button', { name: 'Kirim' }).click()
  await page.getByRole('button', { name: 'Lihat ringkasan temuan' }).click()
  await expect(page.getByRole('heading', { name: 'Ringkasan temuan AI' })).toBeVisible()
  await expect(page.getByText('Belum paham langkah eskalasi insiden')).toBeVisible()
  await expect(page.getByText('Keyakinan AI: 80%')).toBeVisible()
  await expect(page.getByText('Perlu ditinjau HR')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Kirim dengan catatan' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Sesuai, kirim ke HR' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Kirim ke HR' }).click()
  await expect(page.getByText('Ringkasan sudah dikirim ke HR untuk ditinjau.')).toBeVisible()
  expect(sent.find((x) => x.path === 'confirm')?.body).toEqual({})
  await expect(page.getByText('S1ABCDEF · model ELGOS-AI (POC) · log audit: persetujuan tercatat · 1 jawaban')).toBeVisible()
})

test('P7 IV-1/3/4/5/9/10/11: judul persetujuan, audit sebelum setuju di dalam kartu, gelembung mockup, temuan, note sukses', async ({ page }) => {
  await setup(page, { flags: SUMMARY_ON })
  await page.goto('/iv/s1')
  await expect(page.getByRole('heading', { level: 2, name: 'Persetujuan sebelum mulai' })).toBeVisible()
  const audit = page.locator('.el-card .el-audit')
  await expect(audit).toContainText('log audit: persetujuan belum · 0 jawaban')
  await expect(page.getByText('Topik: Analisis insiden')).toHaveCSS('margin-bottom', '20px')
  await page.getByTestId('consent-check').check()
  await page.getByRole('button', { name: 'Lanjut ke wawancara' }).click()
  const ai = page.getByTestId('turn-ai').first()
  await expect(ai).toContainText('ELGOS-AI')
  await expect(ai).toHaveCSS('border-top-width', '0px')
  await expect(ai).toHaveCSS('border-top-left-radius', '16px')
  await page.getByLabel('Jawaban').fill('Saya belum pernah dilatih eskalasi.')
  await page.getByRole('button', { name: 'Kirim' }).click()
  const me = page.getByTestId('turn-human').first()
  await expect(me).toHaveCSS('background-color', 'rgb(11, 58, 110)')
  await expect(audit).toContainText('persetujuan tercatat · 1 jawaban')
  await page.getByRole('button', { name: 'Lihat ringkasan temuan' }).click()
  const finding = page.locator('.iv-finding').first()
  const chip = finding.locator('.el-chip').first()
  const text = finding.locator('.iv-finding__title')
  expect((await chip.boundingBox())!.x).toBeGreaterThan((await text.boundingBox())!.x + 100)
  await page.getByRole('button', { name: 'Sesuai, kirim ke HR' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Kirim ke HR' }).click()
  await expect(page.getByRole('note').filter({ hasText: 'Terima kasih. Ringkasan sudah dikirim ke HR untuk ditinjau. Anda akan menerima rencana belajar atau kabar tindak lanjut.' })).toBeVisible()
})

test('RV-1.29: jawaban mengirim id pertanyaan yang dijawab', async ({ page }) => {
  const sent = await setup(page, { flags: SUMMARY_ON })
  await page.goto('/iv/s1')
  await page.getByTestId('consent-check').check()
  await page.getByRole('button', { name: 'Lanjut ke wawancara' }).click()
  await expect(page.getByTestId('turn-ai')).toContainText('analisis insiden terakhir')
  await page.getByLabel('Jawaban').fill('Saya belum pernah dilatih eskalasi.')
  await page.getByRole('button', { name: 'Kirim' }).click()
  await expect(page.getByRole('button', { name: 'Lihat ringkasan temuan' })).toBeVisible()
  expect(sent.find((x) => x.path === 'turns')?.body).toEqual({ text: 'Saya belum pernah dilatih eskalasi.', afterTurnId: '101' })
})

test('RV-1.29: jawaban yang sudah tersimpan tidak dikembalikan ke kotak teks dan percakapan dimuat ulang', async ({ page }) => {
  await setup(page, { flags: SUMMARY_ON, tolakJawaban: 'TURN_DUPLICATE' })
  await page.goto('/iv/s1')
  await page.getByTestId('consent-check').check()
  await page.getByRole('button', { name: 'Lanjut ke wawancara' }).click()
  await page.getByLabel('Jawaban').fill('Jawaban yang terkirim dua kali.')
  await page.getByRole('button', { name: 'Kirim' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Jawaban ini sudah tersimpan.' })).toBeVisible()
  await expect(page.getByLabel('Jawaban')).toHaveValue('')
  await expect(page.getByTestId('turn-human')).toHaveCount(1)
  await expect(page.getByTestId('turn-human')).toContainText('Jawaban yang terkirim dua kali.')
  await expect(page.getByText('Pertanyaan berikutnya dari AI.')).toBeVisible()
})

test('RV-1.4: jawaban yang sudah tersimpan dikirim lagi sesudah teksnya berganti: sesudah setuju ulang, kotak jawabannya kosong', async ({ page }) => {
  let teks = teksPersetujuan('tna')
  const sent = await setup(page, { state: BERJALAN, teks: () => teks, tolakJawaban: 'TURN_DUPLICATE' })
  await page.goto('/iv/s1')
  await page.getByLabel('Jawaban').fill('Jawaban yang terkirim dua kali.')
  teks = teksPersetujuan('tna', 2)
  await page.getByRole('button', { name: 'Kirim' }).click()
  await page.getByTestId('consent-check').check()
  await page.getByRole('button', { name: 'Setujui dan lanjutkan' }).click()
  await expect(page.getByText('Pertanyaan berikutnya dari AI.')).toBeVisible()
  await expect(page.getByTestId('turn-human').filter({ hasText: 'Jawaban yang terkirim dua kali.' })).toHaveCount(1)
  await expect(page.getByLabel('Jawaban')).toHaveValue('')
  expect(sent.map((x) => x.path)).toEqual(['turns', 'consent'])
  expect(sent[0]?.body).toEqual({ text: 'Jawaban yang terkirim dua kali.', afterTurnId: '203' })
})

test('RV-1.29: pertanyaan berganti sebelum jawaban terkirim: teks dikembalikan dan pertanyaan baru tampil', async ({ page }) => {
  await setup(page, { flags: SUMMARY_ON, tolakJawaban: 'TURN_STALE' })
  await page.goto('/iv/s1')
  await page.getByTestId('consent-check').check()
  await page.getByRole('button', { name: 'Lanjut ke wawancara' }).click()
  await page.getByLabel('Jawaban').fill('Jawaban untuk pertanyaan lama.')
  await page.getByRole('button', { name: 'Kirim' }).click()
  await expect(page.getByText('Pertanyaan baru setelah pindah mode.')).toBeVisible()
  await expect(page.getByLabel('Jawaban')).toHaveValue('Jawaban untuk pertanyaan lama.')
  await expect(page.getByTestId('turn-human')).toHaveCount(0)
})

test('ulangi wawancara kembali ke langkah persetujuan', async ({ page }) => {
  const sent = await setup(page, { flags: SUMMARY_ON, state: { status: 'in_progress', summaryAt: '2026-11-20T03:00:00.000Z', turns: [{ speaker: 'ai', text: 'Q', at: '' }, { speaker: 'human', text: 'A', at: '' }] } })
  await page.goto('/iv/s1')
  await expect(page.getByRole('heading', { name: 'Ringkasan temuan AI' })).toBeVisible()
  await page.getByRole('button', { name: /Ulangi wawancara/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Hapus dan ulangi' }).click()
  await expect(page.getByRole('button', { name: 'Lanjut ke wawancara' })).toBeVisible()
  expect(sent.some((x) => x.path === 'restart')).toBe(true)
})

test('jatah ulangi habis: kirim dengan catatan tidak sesuai', async ({ page }) => {
  const sent = await setup(page, { flags: SUMMARY_ON, state: { status: 'in_progress', restartCount: 2, summaryAt: '2026-11-20T03:00:00.000Z', turns: [{ speaker: 'ai', text: 'Q', at: '' }, { speaker: 'human', text: 'A', at: '' }] } })
  await page.goto('/iv/s1')
  await expect(page.getByRole('button', { name: /Ulangi wawancara/ })).toBeDisabled()
  await page.getByRole('button', { name: 'Kirim dengan catatan' }).click()
  await page.getByLabel('Catatan untuk HR').fill('Temuan kedua tidak sesuai, alatnya sudah diperbaiki.')
  await page.getByRole('button', { name: 'Kirim ringkasan dengan catatan' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Kirim ke HR' }).click()
  await expect(page.getByText('Ringkasan sudah dikirim ke HR untuk ditinjau.')).toBeVisible()
  expect(sent.find((x) => x.path === 'confirm')?.body).toEqual({ accurate: false, note: 'Temuan kedua tidak sesuai, alatnya sudah diperbaiki.' })
})

test('catatan terlalu pendek: pesan aturan panjang tampil di ringkasan galat dan field ditandai', async ({ page }) => {
  const sent = await setup(page, { flags: SUMMARY_ON, state: { status: 'in_progress', restartCount: 2, summaryAt: '2026-11-20T03:00:00.000Z', turns: [{ speaker: 'ai', text: 'Q', at: '' }, { speaker: 'human', text: 'A', at: '' }] } })
  await page.goto('/iv/s1')
  await page.getByRole('button', { name: 'Kirim dengan catatan' }).click()
  await page.getByLabel('Catatan untuk HR').fill('pendek')
  await page.getByRole('button', { name: 'Kirim ringkasan dengan catatan' }).click()
  await expect(page.getByRole('alert')).toContainText('Tulis catatan 10-1000 karakter untuk HR')
  await expect(page.getByLabel('Catatan untuk HR')).toHaveAttribute('aria-invalid', 'true')
  expect(sent.some((x) => x.path === 'confirm')).toBe(false)
})

test('ringkasan gagal dimuat: langkah sesi tetap tampil dengan galat', async ({ page }) => {
  await setup(page, {
    flags: SUMMARY_ON, summary: { status: 500, json: { error: { code: 'INTERNAL', message: 'Terjadi kesalahan' } } },
    state: { status: 'in_progress', summaryAt: '2026-11-20T03:00:00.000Z', turns: [{ speaker: 'ai', text: 'Q', at: '' }, { speaker: 'human', text: 'A', at: '' }] },
  })
  await page.goto('/iv/s1')
  await expect(page.getByRole('heading', { name: 'Ringkasan temuan AI' })).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('Terjadi kesalahan')
})

test('flag ringkasan mati: wawancara ditutup dengan tombol lama', async ({ page }) => {
  const sent = await setup(page, { state: { status: 'in_progress', turns: [{ speaker: 'ai', text: 'Q', at: '' }] } })
  await page.goto('/iv/s1')
  await expect(page.getByRole('button', { name: 'Lihat ringkasan temuan' })).toHaveCount(0)
  await page.getByLabel('Jawaban').fill('Jawaban saya.')
  await page.getByRole('button', { name: 'Kirim' }).click()
  await page.getByRole('button', { name: 'Selesai dan kirim' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Kirim ke HR' }).click()
  await expect.poll(() => sent.some((x) => x.path === 'complete')).toBe(true)
})

test('HR membuka sesi orang lain: percakapan tidak tampil', async ({ page }) => {
  await setup(page, { peran: 'hr', interviewee: false, state: { status: 'completed' } })
  await page.goto('/iv/s1')
  await expect(page.getByTestId('transcript-private')).toHaveText('Percakapan wawancara hanya bisa dibaca karyawan yang bersangkutan.')
  await expect(page.getByText('Status: Selesai')).toBeVisible()
  await expect(page.getByTestId('turn-human')).toHaveCount(0)
})

test('alamat lama /m/tna/sessions/:id dialihkan ke /iv/:id', async ({ page }) => {
  await setup(page, { flags: SUMMARY_ON })
  await page.goto('/m/tna/sessions/s1')
  await expect(page).toHaveURL(/\/iv\/s1$/)
})

// B8: transkrip hanya untuk yang diwawancarai (PO-6 A) kini bisa dibaca setelah sesi selesai atau dibatalkan
const TRANSKRIP = [
  { speaker: 'ai' as const, text: 'Ceritakan analisis insiden terakhir yang Anda kerjakan.', at: '' },
  { speaker: 'human' as const, text: 'Saya belum pernah dilatih eskalasi.', at: '' },
]

test('sesi selesai menampilkan transkrip read-only untuk yang diwawancarai', async ({ page }) => {
  await setup(page, { state: { status: 'completed', turns: TRANSKRIP } })
  await page.goto('/iv/s1')
  const transkrip = page.getByRole('region', { name: 'Transkrip' })
  await expect(transkrip).toContainText('Saya belum pernah dilatih eskalasi.')
  await expect(transkrip.getByRole('textbox')).toHaveCount(0)
})

for (const [siapa, summaryConfirmedAt, terkirim] of [
  ['dikirim karyawan', '2026-11-19T03:00:00.000Z', 'Ringkasan sudah dikirim ke HR untuk ditinjau.'],
  ['ditutup HR', null, 'Wawancara ini sudah selesai.'],
] as const) {
  test(`RV-1.4: analisis tertahan, wawancara ${siapa}: persetujuan diminta di layar hasil, dan transkripnya tetap terbaca`, async ({ page }) => {
    const sent = await setup(page, { tertahan: true, state: { status: 'completed', summaryConfirmedAt, turns: TRANSKRIP }, teks: () => teksPersetujuan('tna', 2) })
    await page.goto('/iv/s1')
    await expect(page.locator('.el-card .el-audit')).toContainText('log audit: persetujuan perlu diperbarui · 1 jawaban')
    await ujiHasilTertahan({ layar: page.getByTestId('consent'), terkirim: page.getByText(terkirim), isi: page.getByRole('region', { name: 'Transkrip' }) })
    expect(sent).toEqual([{ path: 'consent', body: { consentVersion: 'tna-v1.2' } }])
  })
}

test('sesi yang persetujuannya ditarik menyebut penarikan, bukan sekadar dibatalkan', async ({ page }) => {
  await setup(page, { state: { status: 'abandoned', turns: TRANSKRIP }, withdrawnAt: '2026-11-20T03:00:00.000Z' })
  await page.goto('/iv/s1')
  await expect(page.getByText('Persetujuan Anda untuk wawancara ini sudah ditarik.')).toBeVisible()
  await expect(page.getByText('Sesi ini dibatalkan.')).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Transkrip' })).toContainText('Saya belum pernah dilatih eskalasi.')
})

test('sesi selesai yang persetujuannya kemudian ditarik juga menyebut penarikan', async ({ page }) => {
  await setup(page, { state: { status: 'completed', summaryConfirmedAt: '2026-11-19T03:00:00.000Z', turns: TRANSKRIP }, withdrawnAt: '2026-11-20T03:00:00.000Z' })
  await page.goto('/iv/s1')
  await expect(page.getByText('Persetujuan Anda untuk wawancara ini sudah ditarik.')).toBeVisible()
  await expect(page.getByText('Ringkasan sudah dikirim ke HR untuk ditinjau.')).toHaveCount(0)
})

test('triase P7: penutup AI sesudah kuota mengakhiri wawancara', async ({ page }) => {
  const turns = Array.from({ length: 11 }, (_, i) => ({ speaker: (i % 2 ? 'human' : 'ai') as 'ai' | 'human', text: i % 2 ? `Jawaban ${i}` : `Tanya ${i}`, at: '' }))
  await setup(page, { state: { status: 'in_progress', turns } })
  await page.goto('/iv/s1')
  // RV-1.17: penutup AI sesudah kuota (giliran AI melewati batas) berarti AI selesai; kotak jawaban tidak tampil
  await expect(page.getByLabel('Jawaban')).toHaveCount(0)
})

// Paritas P8 (docs/designs/paritas-mockup/p8-keputusan-r1-r22.md)
test('P8 R13/R18: input jawaban satu baris; audit memakai label produk "model ELGOS-AI (POC)"', async ({ page }) => {
  await setup(page, { flags: SUMMARY_ON })
  await page.goto('/iv/s1')
  const audit = page.locator('.el-card .el-audit')
  await expect(audit).toContainText('S1ABCDEF · model ELGOS-AI (POC) · log audit: persetujuan belum · 0 jawaban')
  await page.getByTestId('consent-check').check()
  await page.getByRole('button', { name: 'Lanjut ke wawancara' }).click()
  const jawaban = page.getByLabel('Jawaban')
  await expect(jawaban).toHaveJSProperty('tagName', 'INPUT')
  await expect(jawaban).toHaveAttribute('placeholder', 'Ketik jawaban Anda')
})

test('P8 R15: daftar wawancara karyawan memakai breadcrumb mockup tanpa tautan', async ({ page }) => {
  // Hasil saya menyala: karyawan tidak punya menu Training Needs
  await mockApi(page, penanganHasilSaya('u-karyawan'))
  await setup(page, { flags: { 'learner.home': true } })
  await page.goto('/iv')
  const crumb = page.getByRole('navigation', { name: 'Lokasi' })
  await expect(crumb).toHaveText(/Training Needs\s*›\s*Wawancara akar masalah/)
  await expect(crumb.getByRole('link')).toHaveCount(0)
})

// Triase review independen P8 (docs/designs/paritas-mockup/egm/p8-code-review.md)
test('P8 triase #1: karyawan dengan menu peralihan Training Needs mendapat tautan breadcrumb', async ({ page }) => {
  await setup(page)
  await expect(page.getByRole('navigation', { name: 'Navigasi utama' }).getByRole('link', { name: 'Training Needs' })).toBeVisible()
  await page.goto('/iv')
  await expect(page.getByRole('navigation', { name: 'Lokasi' }).getByRole('link', { name: 'Training Needs' })).toHaveAttribute('href', '/tna')
  await page.goto('/iv/s1')
  await expect(page.getByRole('navigation', { name: 'Lokasi' }).getByRole('link', { name: 'Training Needs' })).toHaveAttribute('href', '/tna')
})

test('P8 triase #1: HR mendapat tautan breadcrumb Training Needs', async ({ page }) => {
  await setup(page, { peran: 'hr' })
  await page.goto('/iv')
  await expect(page.getByRole('navigation', { name: 'Lokasi' }).getByRole('link', { name: 'Training Needs' })).toHaveAttribute('href', '/tna')
})

test('P8 triase #9: label AI dari API (berisi ID penyedia) tidak tampil di baris audit', async ({ page }) => {
  await setup(page, { flags: SUMMARY_ON })
  await page.goto('/iv/s1')
  const audit = page.locator('.el-card .el-audit')
  await expect(audit).toContainText('model ELGOS-AI (POC)')
  await expect(page.locator('body')).not.toContainText('penyedia-model-uji')
})

// 2 Des (permintaan user): kotak percakapan menggulir di dalam dirinya, halaman tidak memanjang ke bawah,
// pesan terbaru tampil dan kotak jawaban tetap terlihat.
test('percakapan panjang menggulir di dalam kotak, bukan memanjangkan halaman', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  // 7 giliran (4 pertanyaan, batas 5 belum tercapai) dengan teks panjang supaya melebihi tinggi kotak
  const panjang = ' Saya jelaskan langkah yang saya ambil, kendala yang muncul, dan siapa saja yang terlibat saat itu.'.repeat(3)
  const turns = Array.from({ length: 7 }, (_, i) => ({ speaker: (i % 2 ? 'human' : 'ai') as 'ai' | 'human', text: `Pesan ke-${i + 1}.${panjang}`, at: '' }))
  await setup(page, { state: { status: 'in_progress', turns } })
  await page.goto('/iv/s1')
  const log = page.getByRole('log', { name: 'Percakapan wawancara' })
  await expect(log.getByText('Pesan ke-7.', { exact: false })).toBeVisible()
  // Kotak punya tinggi terbatas dan isinya bisa digulir
  const m = await log.evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight, top: el.scrollTop, oy: el.ownerDocument.defaultView!.getComputedStyle(el).overflowY }))
  expect(m.oy).toBe('auto')
  expect(m.sh).toBeGreaterThan(m.ch)
  expect(m.ch).toBeLessThan(800)
  // Tergulir ke pesan terbaru
  await expect.poll(() => log.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThan(4)
  await expect(log.getByText('Pesan ke-7.', { exact: false })).toBeInViewport()
  await expect(page.getByLabel('Jawaban')).toBeInViewport()
  // Jawaban baru ikut menggulir kotak ke bawah
  await page.getByLabel('Jawaban').fill('Jawaban terbaru saya.')
  await page.getByRole('button', { name: 'Kirim' }).click()
  await expect(log.getByText('Jawaban terbaru saya.')).toBeInViewport()
})

// RV-1.17: konfirmasi sebelum kirim final dan sebelum ulangi; penanda pertanyaan bukan nilai (docs/designs/rv-1-17-layar-wawancara.md)
const SESI_RINGKASAN = { status: 'in_progress', summaryAt: '2026-11-20T03:00:00.000Z', turns: [{ speaker: 'ai' as const, text: 'Q', at: '' }, { speaker: 'human' as const, text: 'A', at: '' }] }

test('RV-1.17 K1: kirim ringkasan ke HR minta konfirmasi; Batal tidak mengirim dan memegang fokus awal', async ({ page }) => {
  const sent = await setup(page, { flags: SUMMARY_ON, state: SESI_RINGKASAN })
  await page.goto('/iv/s1')
  await page.getByRole('button', { name: 'Sesuai, kirim ke HR' }).click()
  const dialog = page.getByRole('dialog', { name: 'Kirim ringkasan ke HR?' })
  await expect(dialog).toContainText('tidak bisa diubah lagi')
  await expect(dialog.getByRole('button', { name: 'Batal' })).toBeFocused()
  await dialog.getByRole('button', { name: 'Batal' }).click()
  await expect(dialog).toHaveCount(0)
  expect(sent.some((x) => x.path === 'confirm')).toBe(false)
  await page.getByRole('button', { name: 'Sesuai, kirim ke HR' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Kirim ke HR' }).click()
  await expect(page.getByText('Ringkasan sudah dikirim ke HR untuk ditinjau.')).toBeVisible()
  expect(sent.find((x) => x.path === 'confirm')?.body).toEqual({})
  // Tombol pembuka hilang sesudah terkirim: fokus pindah ke judul halaman, bukan ke body
  await expect(page.getByRole('heading', { level: 1, name: 'Wawancara akar masalah' })).toBeFocused()
})

test('RV-1.17 K2: ulangi wawancara minta konfirmasi yang menyebut jawaban dihapus; Esc membatalkan', async ({ page }) => {
  const sent = await setup(page, { flags: SUMMARY_ON, state: SESI_RINGKASAN })
  await page.goto('/iv/s1')
  await page.getByRole('button', { name: /Ulangi wawancara/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Ulangi wawancara?' })
  await expect(dialog).toContainText('Semua jawaban dan ringkasan di wawancara ini akan dihapus')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  expect(sent.some((x) => x.path === 'restart')).toBe(false)
  await page.getByRole('button', { name: /Ulangi wawancara/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Hapus dan ulangi' }).click()
  await expect(page.getByRole('button', { name: 'Lanjut ke wawancara' })).toBeVisible()
  expect(sent.some((x) => x.path === 'restart')).toBe(true)
})

test('RV-1.17 K3: kirim dengan catatan dan kirim tanpa ringkasan baru terkirim sesudah dikonfirmasi', async ({ page }) => {
  const sent = await setup(page, { flags: SUMMARY_ON, state: { ...SESI_RINGKASAN, restartCount: 2 } })
  await page.goto('/iv/s1')
  await page.getByRole('button', { name: 'Kirim dengan catatan' }).click()
  await page.getByLabel('Catatan untuk HR').fill('Temuan kedua tidak sesuai, alatnya sudah diperbaiki.')
  await page.getByRole('button', { name: 'Kirim ringkasan dengan catatan' }).click()
  const dialog = page.getByRole('dialog', { name: 'Kirim ringkasan dengan catatan?' })
  await expect(dialog).toBeVisible()
  expect(sent.some((x) => x.path === 'confirm')).toBe(false)
  await dialog.getByRole('button', { name: 'Kirim ke HR' }).click()
  await expect(page.getByText('Ringkasan sudah dikirim ke HR untuk ditinjau.')).toBeVisible()
  expect(sent.find((x) => x.path === 'confirm')?.body).toEqual({ accurate: false, note: 'Temuan kedua tidak sesuai, alatnya sudah diperbaiki.' })
})

test('RV-1.17 K3: flag ringkasan mati, akhiri wawancara sebelum AI selesai minta konfirmasi', async ({ page }) => {
  const sent = await setup(page, { state: { status: 'in_progress', turns: [{ speaker: 'ai', text: 'Q1', at: '' }, { speaker: 'human', text: 'A1', at: '' }, { speaker: 'ai', text: 'Q2', at: '' }] } })
  await page.goto('/iv/s1')
  await page.getByRole('button', { name: 'Akhiri wawancara' }).click()
  const dialog = page.getByRole('dialog', { name: 'Akhiri wawancara sekarang?' })
  await expect(dialog).toContainText('AI belum selesai bertanya')
  expect(sent.some((x) => x.path === 'complete')).toBe(false)
  await dialog.getByRole('button', { name: 'Akhiri dan kirim' }).click()
  await expect.poll(() => sent.some((x) => x.path === 'complete')).toBe(true)
})

// MoM UAT 23 Des butir 6 (Pak Eji [143:42]-[143:50]): "interviewee-nya nggak usah tahu sebenarnya ada berapa tanya".
// Tidak ada penanda jumlah atau urutan pertanyaan, dan tidak ada kalimat batas pertanyaan.
test('MoM UAT 23 Des: layar wawancara tidak menampilkan jumlah, urutan, atau batas pertanyaan', async ({ page }) => {
  await setup(page, { state: { status: 'in_progress', turns: [{ speaker: 'ai', text: 'Q1', at: '' }, { speaker: 'human', text: 'A1', at: '' }, { speaker: 'ai', text: 'Q2', at: '' }] } })
  await page.goto('/iv/s1')
  await expect(page.getByTestId('turn-ai')).toHaveCount(2)
  await expect(page.getByLabel('Jawaban')).toBeVisible()
  await expect(page.getByText(/Pertanyaan ke-/)).toHaveCount(0)
  await expect(page.getByText(/Pertanyaan \d+ dari \d+/)).toHaveCount(0)
  await expect(page.getByText(/paling banyak \d+ pertanyaan/)).toHaveCount(0)
  await expect(page.getByText(/^\s*\d+\s*\/\s*\d+\s*$/)).toHaveCount(0)
})

// MoM UAT 23 Des butir 6 (penguji [144:12]-[144:16]): tombol Lihat ringkasan tertutup dan harus digeser ke bawah di laptop.
test('MoM UAT 23 Des: di layar laptop pesan selesai dan tombol ringkasan terlihat tanpa menggulir', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  const turns = Array.from({ length: 9 }, (_, i) => ({ speaker: (i % 2 ? 'human' : 'ai') as 'ai' | 'human', text: i % 2 ? `Jawaban ${i} `.repeat(12) : `Tanya ${i} `.repeat(12), at: '' }))
  await setup(page, { flags: SUMMARY_ON, state: { status: 'in_progress', turns } })
  await page.goto('/iv/s1')
  await page.getByLabel('Jawaban').fill('Jawaban terakhir.')
  await page.getByRole('button', { name: 'Kirim' }).click()
  await expect(page.getByTestId('iv-ai-selesai')).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('button', { name: 'Lihat ringkasan temuan' })).toBeInViewport({ ratio: 1 })
})

test('RV-1.17 S1: jawaban untuk pertanyaan terakhir saat kuota habis menampilkan pesan selesai', async ({ page }) => {
  const turns = Array.from({ length: 9 }, (_, i) => ({ speaker: (i % 2 ? 'human' : 'ai') as 'ai' | 'human', text: i % 2 ? `Jawaban ${i}` : `Tanya ${i}`, at: '' }))
  await setup(page, { flags: SUMMARY_ON, state: { status: 'in_progress', turns } })
  await page.goto('/iv/s1')
  await page.getByLabel('Jawaban').fill('Jawaban terakhir.')
  await page.getByRole('button', { name: 'Kirim' }).click()
  await expect(page.getByTestId('iv-ai-selesai')).toContainText('AI sudah selesai bertanya')
  await expect(page.getByLabel('Jawaban')).toHaveCount(0)
})

test('RV-1.17: sesudah ringkasan dibuat, fokus pindah ke judul halaman karena tombolnya hilang', async ({ page }) => {
  await setup(page, { flags: SUMMARY_ON, state: { status: 'in_progress', turns: SESI_RINGKASAN.turns } })
  await page.goto('/iv/s1')
  await page.getByRole('button', { name: 'Lihat ringkasan temuan' }).click()
  await expect(page.getByRole('heading', { name: 'Ringkasan temuan AI' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'Wawancara akar masalah' })).toBeFocused()
})

test('RV-1.17: fokus yang sudah dipindah karyawan tidak direbut saat ringkasannya selesai', async ({ page }) => {
  await setup(page, { flags: SUMMARY_ON, state: { status: 'in_progress', turns: SESI_RINGKASAN.turns } })
  let selesai = () => {}
  const menyusun = new Promise<void>((r) => { selesai = r })
  await page.route(/\/sessions\/s1\/summary$/, async (route) => { await menyusun; await route.fallback() })
  await page.goto('/iv/s1')
  await page.getByRole('button', { name: 'Lihat ringkasan temuan' }).click()
  const tautan = page.getByRole('navigation', { name: 'Lokasi' }).getByRole('link')
  await tautan.focus()
  selesai()
  await expect(page.getByRole('heading', { name: 'Ringkasan temuan AI' })).toBeVisible()
  await expect(tautan).toBeFocused()
})

// Tinjauan independen PR #97 (review-draft-pr-25des/pr-97.md)
test('PR97-2: konfirmasi yang ditolak server membiarkan fokus di ringkasan galat; pesan sukses diumumkan', async ({ page }) => {
  await setup(page, { flags: SUMMARY_ON, state: SESI_RINGKASAN, tolakKonfirmasi: true })
  await page.goto('/iv/s1')
  await page.getByRole('button', { name: 'Sesuai, kirim ke HR' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Kirim ke HR' }).click()
  await expect(page.getByRole('alert')).toContainText('Sesi sudah berubah')
  await expect(page.getByRole('alert')).toBeFocused()
})

test('PR97-2: pesan sukses kirim ke HR berada di wilayah status', async ({ page }) => {
  await setup(page, { flags: SUMMARY_ON, state: SESI_RINGKASAN })
  await page.goto('/iv/s1')
  await page.getByRole('button', { name: 'Sesuai, kirim ke HR' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Kirim ke HR' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Ringkasan sudah dikirim ke HR untuk ditinjau.' })).toBeVisible()
})

test('PR97-3: peringatan dialog ulangi menjadi deskripsi dialog', async ({ page }) => {
  await setup(page, { flags: SUMMARY_ON, state: SESI_RINGKASAN })
  await page.goto('/iv/s1')
  await page.getByRole('button', { name: /Ulangi wawancara/ }).click()
  await expect(page.getByRole('dialog', { name: 'Ulangi wawancara?' })).toHaveAccessibleDescription(/akan dihapus/)
})

test('PR97-5/7: flag ringkasan mati di langkah ringkasan: kirim minta konfirmasi dengan teks tanpa kata ringkasan', async ({ page }) => {
  const sent = await setup(page, { state: SESI_RINGKASAN })
  await page.goto('/iv/s1')
  await page.getByRole('button', { name: 'Selesai dan kirim' }).click()
  const dialog = page.getByRole('dialog', { name: 'Kirim hasil wawancara ke HR?' })
  await expect(dialog).toHaveAccessibleDescription('Sesudah dikirim, Anda tidak bisa mengubah jawaban. HR melihat temuan, bukan percakapan Anda.')
  expect(sent.some((x) => x.path === 'complete')).toBe(false)
  await dialog.getByRole('button', { name: 'Kirim ke HR' }).click()
  await expect.poll(() => sent.some((x) => x.path === 'complete')).toBe(true)
})

test('PR97-7: tanpa penanda pertanyaan sebelum dan sesudah AI selesai', async ({ page }) => {
  await setup(page, { state: { status: 'in_progress', turns: [] } })
  await page.goto('/iv/s1')
  await expect(page.getByText(/Pertanyaan ke-/)).toHaveCount(0)
  await page.getByLabel('Jawaban').fill('Jawaban pertama')
  await page.getByRole('button', { name: 'Kirim' }).click()
  await expect(page.getByTestId('iv-ai-selesai')).toBeVisible()
  await expect(page.getByText(/AI bertanya paling banyak/)).toHaveCount(0)
})
