import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test, expect, type Page } from '@playwright/test'
import { loginSebagai, navigasi, type Peran } from './support/sesi'
import { mockApi } from './support/api'
import { penanganDashboardHr } from './support/dashboard'
import { papanGapTna } from './support/tna-gap'
import { penanganHasilSaya } from './support/hasil-saya'

// RV-1.14 (spek docs/designs/rv-1-14-profil-flag.md bagian 8): nilai flag dibaca langsung dari berkas profil di repo,
// bukan salinan. API di-mock, jadi yang dibuktikan di sini gerbang web: layar lama (Beranda lama, halaman POC /m/dna,
// pengelolaan TNA lama tanpa papan) tidak muncul saat flag desain baru menyala, dan fitur di luar skrip tidak tampil.

type Entri = { nilai: boolean }
type Berkas = { turunan?: string; flag: Record<string, Entri> }
const FOLDER = fileURLToPath(new URL('../../api/src/core/flags/profiles/', import.meta.url))
const baca = (nama: string): Berkas => JSON.parse(readFileSync(`${FOLDER}${nama}.json`, 'utf8')) as Berkas

/** Semua flag profil (turunan digabung dengan induknya) sebagai nilai /me/access. */
function flagProfil(nama: string): Record<string, boolean> {
  const b = baca(nama)
  const flag = { ...(b.turunan ? baca(b.turunan).flag : {}), ...b.flag }
  return Object.fromEntries(Object.entries(flag).map(([k, v]) => [k, v.nilai]))
}

/** Masuk dengan SEMUA flag profil; submodul diturunkan dari flag module.* yang menyala, entitlement full_suite. */
async function masukDenganProfil(page: Page, peran: Peran, profil: string) {
  const flags = flagProfil(profil)
  const submodules = Object.keys(flags).filter((k) => k.startsWith('module.') && flags[k]).map((k) => k.slice('module.'.length))
  await loginSebagai(page, peran, { flags, submodules, products: ['full_suite'] })
}

const DI_LUAR_SKRIP_HR = ['Improvement Needs', 'Career & Promotion', 'Core Competencies', 'Learning Impact Measurement', 'Learning Delivery']
const asisten = (page: Page) => page.getByRole('button', { name: 'Buka Asisten ELGOS' })

// Kelengkapan daftar flag dijaga test unit API (flag-profiles.test.js), jadi PR yang menambah flag tidak perlu mengubah berkas ini
test('profil tahap ukur menyalakan tepat sebelas flag', () => {
  expect(Object.values(flagProfil('tahap-ukur')).filter(Boolean)).toHaveLength(11)
})

test('tahap ukur, HR: Dashboard utama, bukan Beranda lama; fitur di luar skrip dan Asisten tidak tampil', async ({ page }) => {
  await mockApi(page, penanganDashboardHr)
  await masukDenganProfil(page, 'hr', 'tahap-ukur')
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard utama' })).toBeVisible()
  await expect(page.getByTestId('card-dna')).toHaveCount(0) // kartu Beranda lama
  const nav = navigasi(page)
  await expect(nav.getByRole('link').first()).toHaveText('Dashboard utama')
  for (const label of DI_LUAR_SKRIP_HR) await expect(nav.getByText(label, { exact: true })).toHaveCount(0)
  await expect(asisten(page)).toHaveCount(0)
})

test('tahap ukur, HR: /dna membuka Developmental Needs, bukan halaman POC /m/dna', async ({ page }) => {
  await mockApi(page, (req) => (req.method === 'GET' && req.path.startsWith('/dna/') ? { json: { data: { jobs: [], selectedJobRoleId: null, kpi: {}, stageDistribution: [], dictionary: null } } } : undefined))
  await masukDenganProfil(page, 'hr', 'tahap-ukur')
  await page.goto('/dna')
  await expect(page.getByRole('heading', { level: 1, name: 'Developmental Needs' })).toBeVisible()
  await expect(page).toHaveURL(/\/dna$/)
})

test('tahap ukur, HR: /tna menampilkan papan gap, bukan hanya pengelolaan TNA lama', async ({ page }) => {
  await mockApi(page, papanGapTna({ peran: 'hr' }).penangan)
  await masukDenganProfil(page, 'hr', 'tahap-ukur')
  await page.goto('/tna')
  await expect(page.getByRole('heading', { level: 1, name: 'Training Needs' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Ringkasan' })).toBeVisible()
  await expect(page.getByTestId('tna-findings')).toHaveCount(0) // pengelolaan lama pindah ke /tna/kelola
  await expect(page.getByRole('link', { name: 'Kelola TNA' })).toBeVisible()
})

test('tahap ukur, karyawan: Hasil saya, tanpa wawancara visi & nilai, wawancara ulang, atau Asisten', async ({ page }) => {
  await mockApi(page, penanganHasilSaya('u-karyawan'))
  await masukDenganProfil(page, 'karyawan', 'tahap-ukur')
  await expect(page.getByRole('heading', { level: 1, name: 'Hasil saya' })).toBeVisible()
  const nav = navigasi(page)
  await expect(nav.getByText('Wawancara akar masalah', { exact: true })).toBeVisible()
  for (const label of ['Wawancara visi & nilai', 'Wawancara ulang', 'Wawancara pengembangan']) await expect(nav.getByText(label, { exact: true })).toHaveCount(0)
  await expect(asisten(page)).toHaveCount(0)
})

// Keputusan pemilik 31 Des 2026: menu di luar skrip uji ulang tampil terkunci, bukan hilang
test('uji ulang, HR: fungsi 6, 8, dan 9 tampil; Core Competencies dan LIM tampil terkunci dan tidak bisa dibuka', async ({ page }) => {
  await mockApi(page, penanganDashboardHr)
  await masukDenganProfil(page, 'hr', 'uji-ulang')
  const nav = navigasi(page)
  await expect(nav.getByRole('link', { name: 'Improvement Needs', exact: true })).toHaveAttribute('href', '/ina')
  await expect(nav.getByRole('link', { name: /Promotion$/ })).not.toHaveAttribute('href', /\/modul\//)
  for (const [nama, kunci] of [[/Core Competencies/, 'cc'], [/Impact Measurement/, 'lim']] as const) {
    const butir = nav.getByRole('link', { name: nama })
    await expect(butir).toHaveAccessibleName(/terkunci/)
    await expect(butir).toHaveAttribute('href', `/modul/${kunci}`)
  }
  await page.goto('/lim')
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard utama' })).toBeVisible() // alamat langsung tetap tertutup
  await expect(asisten(page)).toBeVisible()
})

// Bagian 14 (PR96-1): Rencana belajar ikut module.li. Tahap ukur mematikannya, uji ulang menyalakannya.
test('tahap ukur, karyawan: tanpa menu, layar, dan kartu Rencana belajar', async ({ page }) => {
  await mockApi(page, penanganHasilSaya('u-karyawan'))
  await masukDenganProfil(page, 'karyawan', 'tahap-ukur')
  await expect(page.getByRole('heading', { level: 1, name: 'Hasil saya' })).toBeVisible()
  await expect(navigasi(page).getByText('Rencana belajar', { exact: true })).toHaveCount(0)
  await expect(page.getByTestId('my-plan')).toHaveCount(0)
  for (const path of ['/li', '/my/contoh-rekomendasi']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1, name: 'Hasil saya' })).toBeVisible() // rute tertutup kembali ke beranda
  }
})

test('tahap ukur, HR: Kelola TNA tanpa tombol dan bagian Training plan', async ({ page }) => {
  await mockApi(page, papanGapTna({ peran: 'hr' }).penangan)
  await masukDenganProfil(page, 'hr', 'tahap-ukur')
  const mintaRencana: string[] = []
  page.on('request', (r) => { if (new URL(r.url()).pathname === '/api/tna/plan-items') mintaRencana.push(r.url()) })
  await page.goto('/tna/kelola')
  await expect(page.getByText('Kesulitan analisis insiden')).toBeVisible()
  expect(mintaRencana).toEqual([]) // daftar rencana tidak dimuat
  await expect(page.getByRole('button', { name: 'Buat training plan' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Training plan' })).toHaveCount(0)
  await expect(page.getByText('Item training plan')).toHaveCount(0)
})

test('uji ulang, karyawan: menu, layar, dan kartu Rencana belajar tampil', async ({ page }) => {
  await mockApi(page, penanganHasilSaya('u-karyawan'))
  await masukDenganProfil(page, 'karyawan', 'uji-ulang')
  await expect(page.getByTestId('my-plan')).toBeVisible()
  await navigasi(page).getByText('Rencana belajar', { exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Rencana belajar' })).toBeVisible()
})

test('uji ulang, HR: Kelola TNA menampilkan tombol Buat training plan', async ({ page }) => {
  await mockApi(page, papanGapTna({ peran: 'hr' }).penangan)
  await masukDenganProfil(page, 'hr', 'uji-ulang')
  await page.goto('/tna/kelola')
  await expect(page.getByRole('button', { name: 'Buat training plan' })).toBeVisible()
  await expect(page.getByText('Item training plan')).toBeVisible()
})
