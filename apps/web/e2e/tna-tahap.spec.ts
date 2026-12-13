import { test, expect, type Page } from '@playwright/test'
import { loginSebagai } from './support/sesi'
import { papanGapTna, type OpsiPapanGap } from './support/tna-gap'
import { mockApi, permintaanBelumDimock, responsData } from './support/api'

// B5b Gap Engine per tahap Plan-Evaluate (docs/designs/b5b-gap-per-tahap.md bagian 7): Competency Lag per tahap,
// tahap gap terbesar (tim dan per karyawan), Curriculum Mismatch. API di-mock; flag tna.stage_lag bawaan mati.

type Opts = Partial<OpsiPapanGap> & { flags?: Record<string, boolean> }
const TAHAP_ON = { 'tna.gap_board': true, 'tna.stage_lag': true }

async function setup(page: Page, { peran = 'hr', flags = TAHAP_ON, ...papan }: Opts = {}) {
  const { penangan } = papanGapTna({ ...papan, peran })
  const diminta: string[] = []
  page.on('request', (r) => { if (r.url().includes('/api/tna/gaps/')) diminta.push(new URL(r.url()).pathname) })
  await mockApi(page, penangan)
  await loginSebagai(page, peran, { submodules: ['cca', 'dna', 'tna', 'ina'], flags })
  await page.goto('/tna')
  await expect(page.getByRole('heading', { level: 1, name: 'Training Needs' })).toBeVisible()
  return diminta
}

test.afterEach(({ page }) => { expect(permintaanBelumDimock(page)).toEqual([]) })

test('flag tahap mati: panel tidak tampil dan endpoint tahap tidak diminta', async ({ page }) => {
  const diminta = await setup(page, { flags: { 'tna.gap_board': true } })
  await expect(page.getByRole('tabpanel')).toContainText('Lihat gap kompetensi')
  await expect(page.getByTestId('tna-tahap')).toHaveCount(0)
  expect(diminta.filter((p) => p.endsWith('/stages') || p.endsWith('/curriculum-mismatch'))).toEqual([])
})

test('HR: Competency Lag per tahap menandai Evaluate sebagai gap terbesar dengan teks, bukan warna saja', async ({ page }) => {
  await setup(page)
  const panel = page.getByTestId('tna-tahap')
  await expect(panel.getByRole('heading', { level: 2, name: 'Competency Lag per tahap' })).toBeVisible()
  await expect(panel.getByRole('progressbar', { name: 'Lag Evaluate: 1,6' })).toBeVisible()
  await expect(panel.getByRole('progressbar', { name: 'Lag Implement: 1,2' })).toBeVisible()
  await expect(panel.getByRole('progressbar', { name: 'Lag Monitor: 0' })).toBeVisible()
  await expect(panel.getByTestId('tahap-evaluate')).toContainText('Gap terbesar')
  await expect(panel.getByText('Gap terbesar', { exact: true })).toHaveCount(1)
  await expect(panel).toContainText('1 kompetensi belum punya tahap')
})

test('HR: tabel per karyawan menyebut tahap gap terbesar tiap orang', async ({ page }) => {
  await setup(page)
  const tabel = page.getByRole('table', { name: 'Tahap gap terbesar per karyawan' })
  await expect(tabel.getByRole('row', { name: /Dimas/ })).toContainText('Implement')
  await expect(tabel.getByRole('row', { name: /Sari/ })).toContainText('Evaluate')
  await expect(tabel.getByRole('row', { name: /Dimas/ })).toContainText('–')
})

test('HR: Curriculum Mismatch mendaftar gap tanpa materi katalog', async ({ page }) => {
  await setup(page)
  const daftar = page.getByTestId('tna-mismatch')
  await expect(page.getByText('Gap ini belum punya materi di katalog. Siapkan materi baru atau pilih vendor.')).toBeVisible()
  await expect(daftar.getByRole('listitem')).toHaveCount(2)
  await expect(daftar.getByRole('listitem').first()).toContainText('ST-B1')
  await expect(daftar.getByRole('listitem').first()).toContainText('Evaluate')
  await expect(daftar.getByRole('listitem').first()).toContainText('5 orang')
})

test('kamus tanpa tahap dan katalog lengkap: teks keadaan kosong', async ({ page }) => {
  const kosong = { stages: ['plan', 'organize', 'implement', 'monitor', 'evaluate'].map((s) => ({ stage: s, label: s, lag: null, competencies: 0, gapCompetencies: 0, importance: 0 })), largestStage: null, taggedCompetencies: 0, untaggedCompetencies: 5, learners: [] }
  await setup(page, { tahap: responsData(kosong), mismatch: responsData({ rows: [], total: 0 }) })
  await expect(page.getByTestId('tahap-kosong')).toHaveText('Kamus belum punya data tahap. Impor kolom Tahap di kamus kompetensi.')
  await expect(page.getByTestId('tna-mismatch-kosong')).toHaveText('Semua gap sudah punya materi di katalog.')
  await expect(page.getByRole('table', { name: 'Tahap gap terbesar per karyawan' })).toHaveCount(0)
})

test('kamus bertahap belum disahkan ulang: arahkan ke pengesahan, bukan impor ulang', async ({ page }) => {
  const menunggu = { stages: ['plan', 'organize', 'implement', 'monitor', 'evaluate'].map((s) => ({ stage: s, label: s, lag: null, competencies: 0, gapCompetencies: 0, importance: 0 })), largestStage: null, taggedCompetencies: 5, untaggedCompetencies: 0, learners: [] }
  await setup(page, { tahap: responsData(menunggu) })
  await expect(page.getByTestId('tahap-menunggu')).toContainText('Sahkan kamus')
  await expect(page.getByTestId('tahap-kosong')).toHaveCount(0)
})

test('galat endpoint tahap tidak menjatuhkan papan gap', async ({ page }) => {
  await setup(page, { tahap: { status: 500, json: { error: { code: 'INTERNAL', message: 'Gagal' } } } })
  await expect(page.getByTestId('tna-tahap')).toContainText('Gagal')
  await expect(page.getByRole('tabpanel')).toContainText('Lihat gap kompetensi')
})
