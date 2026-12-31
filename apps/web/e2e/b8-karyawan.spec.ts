import { test, expect, type BrowserContext, type Page } from '@playwright/test'
import { loginSebagai, type OpsiSesi, type Peran } from './support/sesi'
import { mockApi, mockApiDasar, cocok, type ResponsApi } from './support/api'
import { penanganHasilSaya } from './support/hasil-saya'

// B8 layar web: "Hasil saya" (rute my) dan "Rencana belajar" (rute li). Spek: docs/designs/b8-karyawan.md "Layar web".
// API di-mock lewat support/ B18.

const ON = { 'learner.home': true }
const data = (d: unknown, status = 200): ResponsApi => ({ status, json: { data: d } })

async function masuk(page: Page, peran: Peran = 'karyawan', opsi: OpsiSesi = {}, over: Record<string, unknown> = {}) {
  const me = `u-${peran}`
  // Penangan dasar: kalah dari mockApi milik test, apa pun urutannya
  await mockApiDasar(page, penanganHasilSaya(me, over))
  return loginSebagai(page, peran, { ...opsi, flags: { ...ON, ...opsi.flags } })
}

test('karyawan mendarat di Hasil saya dengan skor vs target dan status kompetensi', async ({ page }) => {
  await masuk(page)
  await expect(page).toHaveURL(/\/my$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Hasil saya' })).toBeVisible()
  await expect(page.getByText('Posisi: Engineer Service Delivery · L1.')).toBeVisible()
  const tabel = page.getByRole('table')
  await expect(tabel.getByRole('row', { name: /ST-B4.*Manajemen tiket.*3 \/ 3.*Menguasai/ })).toBeVisible()
  await expect(tabel.getByRole('row', { name: /–.*Analisis insiden.*3 \/ 4.*Sebagian/ })).toBeVisible()
  await expect(tabel.getByRole('row', { name: /TC-I1.*Otomasi infrastruktur.*1 \/ 4.*Belum/ })).toBeVisible()
  await expect(tabel.getByRole('row', { name: /ST-A2.*Komunikasi pelanggan.*– \/ 2.*Belum dinilai/ })).toBeVisible()
})

test('menu karyawan sesuai mockup, tanpa butir peralihan; undangan membuka sesi', async ({ page }) => {
  await masuk(page)
  const nav = page.getByRole('navigation', { name: 'Navigasi utama' })
  await expect(nav.getByRole('link')).toHaveText(['Hasil saya', 'Wawancara visi & nilai', 'Wawancara akar masalah', 'Rencana belajar'])
  const undangan = page.getByTestId('my-invitations')
  await expect(undangan).toContainText('bukan untuk penilaian kinerja')
  await expect(undangan).toContainText('Tenggat')
  // paritas: catatan undangan berjarak 20px dari bagian berikutnya (.b8-list tidak menimpa .b8-sub)
  await expect(undangan).toHaveCSS('margin-bottom', '20px')
  await undangan.getByRole('link', { name: 'Mulai wawancara' }).click()
  await expect(page).toHaveURL(/\/iv\/s1$/)
})

test('undangan berjalan bisa dilanjutkan; undangan lewat tanpa tombol', async ({ page }) => {
  await masuk(page, 'karyawan', {}, {
    invitations: [
      { sessionId: 's2', submodule: 'tna', status: 'in_progress', inviteExpiresAt: '2026-11-01T16:59:59.000Z', expired: true, canStart: false, canContinue: true },
      { sessionId: 's3', submodule: 'tna', status: 'scheduled', inviteExpiresAt: '2026-11-01T16:59:59.000Z', expired: true, canStart: false, canContinue: false },
    ],
  })
  const undangan = page.getByTestId('my-invitations')
  await expect(undangan.getByRole('link', { name: 'Lanjutkan wawancara' })).toHaveAttribute('href', '/iv/s2')
  await expect(undangan.getByText('Undangan sudah berakhir. Minta HR memperpanjang undangan Anda.')).toBeVisible()
  await expect(undangan.getByRole('link')).toHaveCount(1)
})

test('undangan menyebut topik sesuai jenis gap: kompetensi, OKR, KPI (uji ulang UAT)', async ({ page }) => {
  const u = { submodule: 'tna', status: 'scheduled', inviteExpiresAt: '2026-12-30T16:59:59.000Z', expired: false, canStart: true, canContinue: false }
  await masuk(page, 'karyawan', {}, {
    invitations: [
      { ...u, sessionId: 's4', focusKind: 'competency', focusLabel: 'Root Cause Analysis', focusMetricType: null },
      { ...u, sessionId: 's5', focusKind: 'okr', focusLabel: 'Resolusi tiket L1 tepat waktu', focusMetricType: 'okr' },
      { ...u, sessionId: 's6', focusKind: 'okr', focusLabel: 'First Contact Resolution (%)', focusMetricType: 'kpi' },
    ],
  })
  const undangan = page.getByTestId('my-invitations')
  await expect(undangan).toContainText('ada 1 wawancara singkat tentang kompetensi "Root Cause Analysis" di jabatan Anda.')
  await expect(undangan).toContainText('ada 1 wawancara singkat tentang target kerja OKR "Resolusi tiket L1 tepat waktu".')
  await expect(undangan).toContainText('ada 1 wawancara singkat tentang target kerja KPI "First Contact Resolution (%)".')
  // HR bisa mengundang semua karyawan di satu jabatan, jadi undangan tidak menyimpulkan skor atau target karyawan ini
  await expect(undangan).not.toContainText('di bawah target')
  await expect(undangan).not.toContainText('belum tercapai')
  await expect(undangan).not.toContainText('(KPI) Anda')
  await expect(undangan).toContainText('Hasilnya dipakai untuk menyusun rencana belajar, bukan untuk penilaian kinerja.')
})

test('undangan wawancara ukur dampak menyebut wawancara ulang setelah tindakan perbaikan (INA 11.2)', async ({ page }) => {
  const u = { submodule: 'tna', status: 'scheduled', inviteExpiresAt: '2026-12-30T16:59:59.000Z', expired: false, canStart: true, canContinue: false }
  await masuk(page, 'karyawan', {}, {
    invitations: [
      { ...u, sessionId: 's7', focusKind: 'okr', focusLabel: 'First Contact Resolution (%) (ukur dampak)', focusMetricType: 'kpi', focusImpact: true },
    ],
  })
  const undangan = page.getByTestId('my-invitations')
  await expect(undangan).toContainText('ada 1 wawancara ulang singkat tentang hasil tindakan perbaikan untuk target kerja KPI "First Contact Resolution (%)".')
  await expect(undangan).toContainText('Hasilnya dipakai untuk mengukur dampak tindakan perbaikan, bukan untuk penilaian kinerja.')
  await expect(undangan).not.toContainText('belum tercapai')
  await expect(undangan).not.toContainText('menyusun rencana belajar')
})

test('kartu Rencana belajar saya: kosong memakai teks mockup; terisi menampilkan jumlah per status dan tautan', async ({ page }) => {
  await masuk(page)
  const kartu = page.getByTestId('my-plan')
  await expect(kartu).toContainText('akan muncul di sini setelah HR menyetujui hasil wawancara')
  // R16 dibalik 30 Nov: satu-satunya tautan di kartu kosong adalah halaman contoh
  await expect(kartu.getByRole('link')).toHaveText(['Lihat contoh rekomendasi'])

  const lain = await page.context().newPage()
  await masuk(lain, 'karyawan', {}, { plan: { total: 3, byStatus: { new: 1, in_progress: 1, completed: 1 } } })
  const isi = lain.getByTestId('my-plan')
  await expect(isi).toContainText('Belum dimulai: 1')
  await expect(isi).toContainText('Sedang berjalan: 1')
  await expect(isi).toContainText('Selesai: 1')
  await expect(isi.getByRole('link', { name: 'Lihat rencana belajar' })).toHaveAttribute('href', '/li')
})

test('bagian null tersembunyi; TNA mati menyembunyikan Rencana belajar dan /li kembali ke Hasil saya', async ({ page }) => {
  await masuk(page, 'karyawan', { submodules: ['dna'] }, { competencies: null, invitations: null, interviews: null, plan: null })
  await expect(page.getByRole('heading', { level: 1, name: 'Hasil saya' })).toBeVisible()
  await expect(page.getByRole('table')).toHaveCount(0)
  await expect(page.getByTestId('my-plan')).toHaveCount(0)
  await expect(page.getByTestId('my-invitations')).toHaveCount(0)
  await expect(page.getByRole('navigation', { name: 'Navigasi utama' }).getByRole('link', { name: 'Rencana belajar' })).toHaveCount(0)
  await page.goto('/li')
  await expect(page).toHaveURL(/\/my$/)
})

test('flag learner.home mati: karyawan tetap di Beranda lama tanpa butir Hasil saya', async ({ page }) => {
  await loginSebagai(page, 'karyawan')
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('navigation', { name: 'Navigasi utama' }).getByRole('link', { name: 'Hasil saya' })).toHaveCount(0)
})

test('HR dengan flag menyala melihat "Karyawan (saya)" dan mendarat di Hasil saya', async ({ page }) => {
  await mockApi(page, (req) => (cocok(req, 'GET /dashboard') ? data({}) : undefined))
  await masuk(page, 'hr')
  const views = page.getByRole('group', { name: 'Tampilan' })
  await views.getByRole('button', { name: 'Karyawan (saya)' }).click()
  await expect(page).toHaveURL(/\/my$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Hasil saya' })).toBeVisible()
})

test('hasil gagal dimuat: galat dan Coba lagi; kartu Data saya tetap tampil', async ({ page }) => {
  let gagal = true
  await mockApi(page, (req) => {
    if (cocok(req, 'GET /my/results') && gagal) return { status: 500, json: { error: { code: 'ERROR', message: 'Server sedang bermasalah' } } }
    if (cocok(req, 'GET /employees/me/data-requests')) return data([])
    return undefined
  })
  await masuk(page)
  await expect(page.getByText('Server sedang bermasalah')).toBeVisible()
  await expect(page.getByTestId('my-privacy')).toBeVisible()
  gagal = false
  await page.getByRole('button', { name: 'Coba lagi' }).click()
  await expect(page.getByRole('table')).toBeVisible()
})

interface Kirim { method: string; path: string; body: unknown }
async function dataSaya(page: Page, o: { peran?: Peran; permintaan?: unknown[]; tolak?: boolean } = {}) {
  const sent: Kirim[] = []
  let rows = o.permintaan ?? []
  await mockApi(page, (req) => {
    if (cocok(req, 'GET /employees/me/data-requests')) return data(rows)
    if (cocok(req, 'GET /employees/:id/export')) { sent.push({ method: 'GET', path: req.path, body: null }); return { json: { data: { profile: {} } } } }
    if (cocok(req, 'POST /employees/me/data-requests')) {
      sent.push({ method: 'POST', path: req.path, body: req.body })
      if (o.tolak) return { status: 409, json: { error: { code: 'REQUEST_EXISTS', message: 'Permintaan hapus data Anda masih diproses' } } }
      const b = req.body as { type: string }
      const row = { id: 'r9', type: b.type, status: 'open', createdAt: '2026-11-23T03:00:00.000Z', dueAt: b.type === 'delete_data' ? '2026-11-26T03:00:00.000Z' : null, sessions: 1 }
      rows = [row, ...rows]
      return data(row, 201)
    }
    const batal = cocok(req, 'DELETE /employees/me/data-requests/:id')
    if (batal) { sent.push({ method: 'DELETE', path: req.path, body: null }); rows = []; return data({ id: batal.id, status: 'cancelled' }) }
    return undefined
  })
  await masuk(page, o.peran ?? 'karyawan', {}, { interviews: [{ sessionId: 's0', submodule: 'tna', status: 'completed', endedAt: '2026-11-10T03:00:00.000Z', consentVersion: 'tna-v1.1', consentWithdrawnAt: null, transcriptPath: '/api/tna/sessions/s0/transcript' }] })
  return sent
}

test('Data saya: unduh memakai jalur ekspor tanpa awalan ganda', async ({ page }) => {
  const sent = await dataSaya(page)
  const unduh = page.waitForEvent('download')
  await page.getByTestId('my-privacy').getByRole('button', { name: 'Unduh data saya' }).click()
  expect((await unduh).suggestedFilename()).toMatch(/^elgos-data-saya-\d{4}-\d{2}-\d{2}\.json$/)
  expect(sent).toEqual([{ method: 'GET', path: '/employees/u-karyawan/export', body: null }])
})

test('Data saya: tarik persetujuan lewat konfirmasi di halaman', async ({ page }) => {
  const sent = await dataSaya(page)
  const kartu = page.getByTestId('my-privacy')
  await kartu.getByRole('button', { name: 'Tarik persetujuan wawancara' }).click()
  const panel = kartu.getByRole('region', { name: 'Konfirmasi tarik persetujuan' })
  await expect(panel).toContainText('tidak bisa dipulihkan')
  await panel.getByRole('button', { name: 'Batal' }).click()
  expect(sent).toEqual([])
  await kartu.getByRole('button', { name: 'Tarik persetujuan wawancara' }).click()
  await kartu.getByRole('button', { name: 'Ya, tarik persetujuan' }).click()
  await expect(kartu.getByRole('status')).toHaveText('Persetujuan ditarik. 1 wawancara dihentikan.')
  expect(sent).toEqual([{ method: 'POST', path: '/employees/me/data-requests', body: { type: 'withdraw_consent' } }])
})

test('Data saya: minta hapus dengan alasan, lalu batalkan', async ({ page }) => {
  const sent = await dataSaya(page)
  const kartu = page.getByTestId('my-privacy')
  await kartu.getByLabel('Alasan (opsional)').fill('Saya keluar dari perusahaan')
  await kartu.getByRole('button', { name: 'Kirim permintaan hapus' }).click()
  await expect(kartu.getByRole('status')).toContainText('Permintaan hapus terkirim')
  await expect(kartu.getByRole('button', { name: 'Kirim permintaan hapus' })).toHaveCount(0)
  await expect(kartu.getByRole('listitem').filter({ hasText: 'Hapus data' })).toContainText('Terbuka')
  await kartu.getByRole('button', { name: 'Batalkan' }).click()
  await expect(kartu.getByRole('button', { name: 'Kirim permintaan hapus' })).toBeVisible()
  expect(sent).toEqual([
    { method: 'POST', path: '/employees/me/data-requests', body: { type: 'delete_data', reason: 'Saya keluar dari perusahaan' } },
    { method: 'DELETE', path: '/employees/me/data-requests/r9', body: null },
  ])
})

test('Data saya: galat 409 tampil; akun HR tidak melihat isian hapus', async ({ page, browser }) => {
  await dataSaya(page, { tolak: true })
  const kartu = page.getByTestId('my-privacy')
  await kartu.getByRole('button', { name: 'Kirim permintaan hapus' }).click()
  await expect(kartu.getByText('Permintaan hapus data Anda masih diproses')).toBeVisible()

  const hr = await (await browser.newContext()).newPage()
  await mockApi(hr, (req) => (cocok(req, 'GET /dashboard') ? data({}) : undefined))
  await dataSaya(hr, { peran: 'hr' })
  await hr.getByRole('group', { name: 'Tampilan' }).getByRole('button', { name: 'Karyawan (saya)' }).click()
  const k = hr.getByTestId('my-privacy')
  await expect(k).toContainText('Akun HR atau Admin Platform dihapus lewat Admin Platform.')
  await expect(k.getByRole('button', { name: 'Kirim permintaan hapus' })).toHaveCount(0)
})

const KARTU = [
  { id: 'p1', title: 'Alur tiket layanan', description: 'Alur tiket dari masuk sampai ditutup.', level: 'Basic', mode: null, code: 'ST-B4', status: 'completed', courseStatus: 'passed', courseScore: 87.5, reason: 'Belum paham eskalasi', needsModule: false, where: { target: 'elitementor', label: 'EliteMentor' }, launchUrl: 'https://elitementor.contoh.test/c/st-b4' },
  { id: 'p2', title: 'Dasar otomasi', description: null, level: null, mode: null, code: null, status: 'in_progress', courseStatus: 'failed', courseScore: 40, reason: 'Dasar otomasi', needsModule: false, where: { target: 'lms', label: 'Moodle Klien' }, launchUrl: null },
  { id: 'p3', title: 'Modul sedang disiapkan', description: null, level: null, mode: null, code: null, status: 'new', courseStatus: null, courseScore: null, reason: 'Analisis akar masalah', needsModule: true, where: { target: 'elitementor', label: 'EliteMentor' }, launchUrl: null },
  { id: 'p4', title: 'Analisis insiden', description: null, level: 'Intermediate', mode: null, code: 'ST-A2', status: 'new', courseStatus: null, courseScore: null, reason: 'Analisis insiden', needsModule: false, where: { target: 'elitementor', label: 'EliteMentor' }, launchUrl: 'https://elitementor.contoh.test/c/st-a2' },
]

async function rencana(page: Page, cards: unknown[], delivery = { target: 'elitementor', label: 'EliteMentor' }) {
  await mockApi(page, (req) => (cocok(req, 'GET /my/learning-plan') ? { json: { data: cards, delivery } } : undefined))
  await masuk(page)
  await page.getByRole('navigation', { name: 'Navigasi utama' }).getByRole('link', { name: 'Rencana belajar' }).click()
  await expect(page).toHaveURL(/\/li$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Rencana belajar' })).toBeVisible()
}

// em-gap-pretest.md E8: skor pretest/posttest EliteMentor dan gap training yang sudah tertutup
test('Rencana belajar: skor pretest dan posttest, dan kompetensi terpenuhi', async ({ page }) => {
  const dasar = { description: null, level: 'Basic', mode: null, code: 'ST-B1', reason: null, needsModule: false, where: { target: 'elitementor', label: 'EliteMentor' }, launchUrl: null, courseStatus: null, courseScore: null }
  await rencana(page, [
    { ...dasar, id: 'g1', title: 'Analisis akar masalah', status: 'completed', courseStatus: 'passed', courseScore: 85, scoreBefore: 40, scoreAfter: 85, findingResolved: true },
    { ...dasar, id: 'g2', title: 'Fondasi layanan', status: 'in_progress', scoreBefore: 30, scoreAfter: null, findingResolved: false },
    { ...dasar, id: 'g3', title: 'Komunikasi', status: 'new', scoreBefore: null, scoreAfter: null, findingResolved: false },
  ])
  const g1 = page.getByTestId('li-card-g1')
  const skor = g1.getByTestId('li-skor-g1')
  await expect(skor).toContainText('Pretest 40')
  await expect(skor).toContainText('Posttest 85')
  await expect(skor.locator('.el-sr-only')).toHaveText(', lalu')
  await expect(g1.getByText('Kompetensi terpenuhi')).toBeVisible()
  await expect(page.getByTestId('li-skor-g2')).toHaveText('Pretest 30')
  await expect(page.getByTestId('li-card-g2').getByText('Kompetensi terpenuhi')).toHaveCount(0)
  await expect(page.getByTestId('li-skor-g3')).toHaveCount(0)
  // panah hanya hiasan: pembaca layar mendengar kalimat, bukan "panah kanan"
  await expect(skor.locator('[aria-hidden="true"]')).toHaveText('→')
})

test('Rencana belajar: kartu dengan status, skor, tautan keluar, dan modul yang disiapkan', async ({ page }) => {
  await rencana(page, KARTU)
  await expect(page.getByText('EliteMentor langsung membantu Anda belajar')).toBeVisible()
  const k1 = page.getByTestId('li-card-p1')
  await expect(k1).toContainText('Basic')
  await expect(k1).toContainText('Selesai · skor 87,5')
  await expect(k1).toContainText('Alasan: Belum paham eskalasi')
  await expect(k1).toContainText('ST-B4')
  const buka = k1.getByRole('link', { name: /Buka EliteMentor/ })
  await expect(buka).toHaveAttribute('href', 'https://elitementor.contoh.test/c/st-b4')
  await expect(buka).toHaveAttribute('target', '_blank')
  await expect(buka).toHaveAttribute('rel', 'noopener noreferrer')

  const k2 = page.getByTestId('li-card-p2')
  await expect(k2).toContainText('Sedang berjalan')
  await expect(k2).toContainText('Tidak lulus')
  await expect(k2).toContainText('Moodle Klien')
  await expect(k2).toContainText('Tautan belum tersedia')
  await expect(k2).not.toContainText('Alasan:')

  const k3 = page.getByTestId('li-card-p3')
  await expect(k3).toContainText('Belum dimulai')
  await expect(k3.getByText('Modul sedang disiapkan')).toHaveCount(1)
  await expect(k3.getByRole('link')).toHaveCount(0)

  await expect(page.getByTestId('li-card-p4').getByRole('link', { name: /Belajar dengan EliteMentor/ })).toBeVisible()
})

test('Rencana belajar: kosong, dan pengantar memakai nama LMS tenant', async ({ page }) => {
  await rencana(page, [], { target: 'lms', label: 'Moodle Klien' })
  await expect(page.getByText('Pelatihan dipelajari di Moodle Klien.')).toBeVisible()
  await expect(page.getByText('Belum ada rencana belajar. Modul akan muncul di sini setelah HR menyetujui hasil wawancara Anda.')).toBeVisible()
})

test('P7 LI-1..LI-4: chip mode berwarna, offline "Ujian di EliteMentor", ikon di tombol, catatan EliteMentor', async ({ page }) => {
  await rencana(page, [{ ...KARTU[3], id: 'on', mode: 'Online' }, { ...KARTU[3], id: 'off', mode: 'Offline' }])
  const on = page.getByTestId('li-card-on')
  const off = page.getByTestId('li-card-off')
  await expect(on.locator('.el-chip', { hasText: 'Online' })).toHaveClass(/el-chip--training/)
  await expect(off.locator('.el-chip', { hasText: 'Offline' })).toHaveClass(/el-chip--improvement/)
  await expect(off.getByRole('link', { name: /Ujian di EliteMentor/ })).toBeVisible()
  await expect(on.getByRole('link', { name: /Belajar dengan EliteMentor/ }).locator('.el-icon')).toHaveCount(1)
  await expect(page.getByRole('note').filter({ hasText: 'Pelatihan online dipelajari bersama EliteMentor. Untuk pelatihan offline, ujian dikerjakan di EliteMentor saat Anda berada di lokasi; skor langsung masuk ke ELGOS.' })).toBeVisible()
})

test('HR dengan peran dari API (B2) berganti ke Karyawan (saya) lewat switch-role', async ({ page }) => {
  const ganti: unknown[] = []
  await mockApi(page, (req) => {
    if (cocok(req, 'GET /dashboard')) return data({})
    if (cocok(req, 'GET /me/access')) {
      const view = ganti.length ? 'karyawan' : 'hr'
      return { json: { submodules: ['cca', 'dna', 'tna', 'ina'], products: ['full_suite'], flags: { 'module.dna': true, 'module.tna': true, ...ON },
        role: ganti.length ? 'learner' : 'hr_admin', view,
        roles: [{ role: 'hr_admin', view: 'hr', label: 'HR / L&D' }, { role: 'learner', view: 'karyawan', label: 'Karyawan' }] } }
    }
    if (cocok(req, 'POST /auth/switch-role')) {
      ganti.push(req.body)
      return { json: { token: 'token-learner', user: { id: 'u-hr', tenantId: 't-contoh', email: 'hr@contoh.test', role: 'learner', roles: ['hr_admin', 'learner'] } } }
    }
    return undefined
  })
  await masuk(page, 'hr')
  await page.getByRole('group', { name: 'Tampilan' }).getByRole('button', { name: 'Karyawan (saya)' }).click()
  await expect(page).toHaveURL(/\/my$/)
  expect(ganti).toEqual([{ role: 'learner' }])
})

// Paritas P8 (docs/designs/paritas-mockup/p8-keputusan-r1-r22.md)
test('P8 R3/R17 + R16 dibalik 30 Nov (E-04, UAT KY-01): status titik + teks, undangan KPI, "Lihat contoh rekomendasi" membuka halaman contoh', async ({ page }) => {
  await masuk(page)
  const tabel = page.getByRole('table')
  const menguasai = tabel.getByRole('row', { name: /ST-B4/ }).getByRole('cell').last()
  await expect(menguasai.locator('.b8-dot')).toHaveCount(1)
  await expect(menguasai).toHaveText('Menguasai')
  await expect(tabel.locator('.el-status')).toHaveCount(0)
  const undangan = page.getByTestId('my-invitations')
  await expect(undangan).toContainText('ada 1 wawancara singkat tentang target kerja (KPI) Anda yang belum tercapai.')
  await expect(undangan).not.toContainText('hambatan kerja')
  // MY-4: copy mockup persis; MY-5: tombol outlined ke halaman contoh (keputusan user 30 Nov "Tutup sisa + R16 saja")
  const rencana = page.getByTestId('my-plan')
  await expect(rencana).toContainText('Modul dari EliteMentor akan muncul di sini setelah HR menyetujui hasil wawancara.')
  const api: string[] = []
  page.on('request', (r) => { if (new URL(r.url()).pathname.startsWith('/api/')) api.push(new URL(r.url()).pathname) })
  await rencana.getByRole('link', { name: 'Lihat contoh rekomendasi' }).click()
  await expect(page).toHaveURL(/\/my\/contoh-rekomendasi$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Contoh rekomendasi' })).toBeVisible()
  const lokasi = page.getByRole('navigation', { name: 'Lokasi' })
  await expect(lokasi.getByRole('link', { name: 'Hasil saya' })).toHaveAttribute('href', '/my')
  await expect(lokasi.getByText('Contoh rekomendasi')).toHaveAttribute('aria-current', 'page')
  // Jelas berlabel contoh, bukan data karyawan mana pun; statis (tanpa permintaan API baru)
  await expect(page.getByText('Ini contoh ilustratif')).toBeVisible()
  await expect(page.getByText('bukan rencana belajar Anda dan bukan data karyawan lain')).toBeVisible()
  const kartu = page.getByTestId('contoh-kartu')
  await expect(kartu).toHaveCount(3)
  for (const k of await kartu.all()) await expect(k.getByText('Contoh', { exact: true })).toBeVisible()
  await expect(kartu.first()).toContainText('CONTOH-1')
  await expect(page.getByTestId('contoh-kartu').getByRole('button')).toHaveCount(0)
  await expect(page.getByTestId('contoh-kartu').getByRole('link')).toHaveCount(0)
  expect(api).toEqual([])
  await page.getByRole('link', { name: 'Kembali ke Hasil saya' }).click()
  await expect(page).toHaveURL(/\/my$/)
})

test('R16: kartu Rencana belajar berisi tidak menampilkan "Lihat contoh rekomendasi"', async ({ page }) => {
  await masuk(page, 'karyawan', {}, { plan: { total: 2, byStatus: { new: 1, completed: 1 } } })
  const rencana = page.getByTestId('my-plan')
  await expect(rencana.getByRole('link', { name: 'Lihat rencana belajar' })).toBeVisible()
  await expect(rencana.getByRole('link', { name: 'Lihat contoh rekomendasi' })).toHaveCount(0)
})

const KARTU_LTI_ON = { ...KARTU[3], id: 'lti-on', launchUrl: null, lti: { linkId: '11111111-1111-4111-8111-111111111111', label: 'Belajar dengan EliteMentor' } }
const KARTU_LTI_OFF = { ...KARTU[3], id: 'lti-off', mode: 'Offline', code: 'IAC-1512', launchUrl: null, lti: { linkId: '22222222-2222-4222-8222-222222222222', label: 'Ujian di EliteMentor' } }
const simEm = (context: BrowserContext) =>
  context.route('**/em-sim/lti/login**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>EM</title><h1>EliteMentor (simulasi)</h1>' }))

test('EM-LTI: tombol EliteMentor meluncurkan lewat LTI di tab baru; galat diumumkan', async ({ page, context }) => {
  const kartu = [
    KARTU_LTI_ON,
    KARTU_LTI_OFF,
  ]
  const sent: unknown[] = []
  let gagal = true
  await mockApi(page, (req) => {
    if (!cocok(req, 'POST /my/elitementor/launch')) return undefined
    sent.push(req.body)
    if (gagal) return { status: 409, json: { error: { code: 'TOOL_UNAVAILABLE', message: 'EliteMentor sedang tidak tersedia untuk perusahaan Anda' } } }
    return { json: { data: { url: '/em-sim/lti/login?iss=x' } } }
  })
  await simEm(context)
  await rencana(page, kartu)
  await expect(page.getByTestId('li-card-lti-off').getByRole('button', { name: 'Ujian di EliteMentor' })).toBeVisible()
  const tombol = page.getByTestId('li-card-lti-on').getByRole('button', { name: 'Belajar dengan EliteMentor (tab baru)' })
  // Galat: tab kosong yang dibuka saat klik ditutup lagi, pesan diumumkan, tombol tetap bisa difokus dan ditekan ulang
  await tombol.click()
  await expect(page.getByRole('alert')).toContainText('EliteMentor sedang tidak tersedia')
  await expect.poll(() => context.pages().length).toBe(1)
  await expect(tombol).toBeEnabled()
  await expect(tombol).not.toHaveAttribute('aria-disabled', 'true')
  // Berhasil: EliteMentor terbuka di tab baru tanpa akses balik ke ELGOS (noopener); Rencana belajar tetap di tab asal
  gagal = false
  const [tab] = await Promise.all([context.waitForEvent('page'), tombol.click()])
  await expect(tab.getByRole('heading', { name: 'EliteMentor (simulasi)' })).toBeVisible()
  expect(await tab.evaluate('window.opener')).toBeNull()
  await expect(page).toHaveURL(/\/li$/)
  await expect(tombol).toBeFocused()
  expect(sent).toEqual([{ linkId: '11111111-1111-4111-8111-111111111111' }, { linkId: '11111111-1111-4111-8111-111111111111' }])
})

test('EM-LTI: pemblokir pop-up menolak tab baru → EliteMentor dibuka di tab yang sama', async ({ page, context }) => {
  await page.addInitScript('window.open = () => null')
  await mockApi(page, (req) => (cocok(req, 'POST /my/elitementor/launch') ? { json: { data: { url: '/em-sim/lti/login?iss=x' } } } : undefined))
  await simEm(context)
  await rencana(page, [KARTU_LTI_ON])
  await page.getByTestId('li-card-lti-on').getByRole('button', { name: 'Belajar dengan EliteMentor (tab baru)' }).click()
  await expect(page.getByRole('heading', { name: 'EliteMentor (simulasi)' })).toBeVisible()
  expect(context.pages()).toHaveLength(1)
})

test('EM-LTI: saat menunggu URL, klik ulang tidak membuka tab atau peluncuran kedua; tombol tampil menunggu tetapi tetap fokus', async ({ page, context }) => {
  const kartu = [
    KARTU_LTI_ON,
    KARTU_LTI_OFF,
  ]
  let lepas: () => void = () => {}
  const tahan = new Promise<void>((r) => { lepas = r })
  const sent: unknown[] = []
  await mockApi(page, async (req) => {
    if (!cocok(req, 'POST /my/elitementor/launch')) return undefined
    sent.push(req.body); await tahan
    return { json: { data: { url: '/em-sim/lti/login?iss=x' } } }
  })
  await simEm(context)
  await rencana(page, kartu)
  const belajar = page.getByTestId('li-card-lti-on').getByRole('button', { name: /Belajar dengan EliteMentor|Membuka EliteMentor/ })
  const ujian = page.getByTestId('li-card-lti-off').getByRole('button', { name: /Ujian di EliteMentor/ })
  const [tab] = await Promise.all([context.waitForEvent('page'), belajar.click()])
  await expect(belajar).toHaveAttribute('aria-busy', 'true')
  await expect(belajar).toHaveText(/Membuka EliteMentor…/)
  await expect(ujian).toHaveAttribute('aria-disabled', 'true')
  // tampilan menunggu sama dengan tombol nonaktif lama (UiButton :disabled), termasuk saat hover
  await ujian.hover()
  await expect(ujian).toHaveCSS('cursor', 'not-allowed')
  await expect(ujian).toHaveCSS('filter', 'none')
  await belajar.click({ force: true })
  // fokus tetap pada tombol (aria-disabled, bukan disabled); dokumen bisa tidak aktif karena tab baru di depan
  expect(await page.evaluate('document.activeElement?.dataset?.testid')).toBe('li-lti-lti-on')
  await ujian.click({ force: true })
  expect(context.pages()).toHaveLength(2)
  lepas()
  await expect(tab.getByRole('heading', { name: 'EliteMentor (simulasi)' })).toBeVisible()
  expect(sent).toHaveLength(1)
  expect(context.pages()).toHaveLength(2)
})

test('EM-LTI: kembali ke tab Rencana belajar memuat ulang status kartu', async ({ page }) => {
  const kartu = [KARTU_LTI_ON]
  await rencana(page, kartu)
  await expect(page.getByTestId('li-card-lti-on')).not.toContainText('Lulus dari tab lain')
  kartu.splice(0, 1, { ...KARTU_LTI_ON, title: 'Lulus dari tab lain' })
  await page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
  await expect(page.getByTestId('li-card-lti-on')).toContainText('Lulus dari tab lain')
})
