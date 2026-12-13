// UJI-TNA-09 (docs/designs/uji-tna-brd.md bagian 4): kasus gerbang yang memeriksa ANGKA papan gap Training Needs di
// layar terhadap data acuan, bukan hanya tab/tabel tampil (HR-07, HR-08, AT-03 lama). Data: tenant "acuan" dari
// apps/api/scripts/seed-regresi-tna.js. Teks harapan diturunkan dari nilai harapan hitung tangan (HARAPAN) dengan
// format layar (id-ID, minus U+2212, skor 0-100 tanpa "%"), bukan disalin dari tampilan.
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { KOMPETENSI, KINERJA, PERIOD, HARAPAN } = require('../../apps/api/tests/fixtures/tna-acuan/acuan-v1.js')

const HR = 'HR / L&D', AT = 'Atasan'
const ANGKA = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 })
const f = (n) => { const t = ANGKA.format(n); return /^-?0$/.test(t) ? '0' : t.replace(/^-/, '−') }
const nama = Object.fromEntries(KOMPETENSI.map((k) => [k.kode, k.nama]))
// skala skor 0-4 tampil 0-100 (spek B5 R3)
const toPct = (skor) => Math.round((skor / 4) * 100)

/** Sel baris tabel (tanpa header) di panel tab aktif, sebagai teks. */
async function barisTabel(U) {
  const rows = U.page.getByRole('tabpanel').locator('table tbody tr')
  await rows.first().waitFor({ timeout: 8000 }).catch(() => {})
  return rows.evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.innerText.replace(/\s+/g, ' ').trim())))
}

/** Bandingkan tabel gap kompetensi di layar dengan baris harapan (kolom Kode, Kompetensi, Target, Aktual, Gap, Orang). */
async function cekKompetensi(U, harapan) {
  const layar = await barisTabel(U)
  U.harap(layar.length === harapan.length, `jumlah baris gap kompetensi ${layar.length} = ${harapan.length}`)
  harapan.forEach((h, i) => {
    const sel = layar[i] || []
    const exp = [h.code, nama[h.code], f(h.targetPct ?? toPct(h.target)), f(h.actualPct), f(-h.gapPct), `${h.peopleWithGap} dari ${h.assessed}`]
    const got = sel.slice(0, 6)
    U.harap(JSON.stringify(got) === JSON.stringify(exp), `baris ${i + 1} ${h.code}: layar ${JSON.stringify(got)} = harapan ${JSON.stringify(exp)}`)
  })
}

const UNIT = Object.fromEntries(KINERJA.map((r) => [r[2], r[7]]))

async function cekOkr(U, harapan) {
  const layar = await barisTabel(U)
  U.harap(layar.length === harapan.length, `jumlah baris gap OKR ${layar.length} = ${harapan.length} (CSAT tercapai semua, tidak tampil)`)
  harapan.forEach((h, i) => {
    const u = UNIT[h.name]
    const exp = [h.name, `${f(h.target)} ${u}`, `${f(h.actual)} ${u}`, `${f(h.diff)} ${u}`, `${h.peopleMissed} dari ${h.peopleTotal}`]
    const got = (layar[i] || []).slice(0, 5)
    U.harap(JSON.stringify(got) === JSON.stringify(exp), `baris ${i + 1}: layar ${JSON.stringify(got)} = harapan ${JSON.stringify(exp)}`)
  })
}

const dasar = { lapis: 'L1 Regression', prioritas: 'P1', jenis: 'Positif', modul: 'Training Needs', verifikasi: 'Assertion angka', sumber: 'BRD TNA (Gap Engine vs DACUM), uji-tna-brd.md' }

export const KASUS_TNA = [
  { ...dasar, id: 'TNA-01', peran: HR, akun: 'acuan-hr', layar: 'hr--tna--komp', fr: 'FR-TNA-09',
    judul: 'Gap kompetensi HR = nilai harapan matriks DACUM acuan',
    prasyarat: 'Login hr@acuan.test (tenant acuan, seed-regresi-tna)',
    langkah: ['Menu Training Needs', 'Tab Gap kompetensi', 'Bandingkan tiap baris dengan tabel 3.3 spek uji-tna-brd'],
    harapan: 'Urutan ST-B1, ST-A2, ST-B3, ST-A1, ST-B2; ST-B1 target 75, aktual 35, gap −40, 5 dari 5; kompetensi draf ST-X9 tidak tampil.',
    async jalan(U) { await U.ke('/tna'); await U.tab('Gap kompetensi'); await cekKompetensi(U, HARAPAN.hrKompetensi) } },
  { ...dasar, id: 'TNA-02', peran: AT, akun: 'acuan-spv', layar: 'atasan--tna--komp', fr: 'FR-TNA-09, RG-3',
    judul: 'Gap kompetensi atasan = nilai harapan tim sendiri (AT-03 dengan angka)',
    prasyarat: 'Login spv-a@acuan.test',
    langkah: ['Menu Training Needs', 'Tab Gap kompetensi', 'Bandingkan dengan tabel 3.4 spek'],
    harapan: 'ST-B1 aktual 31, gap −44, 4 dari 4; data tim SPV-B tidak ikut dihitung.',
    async jalan(U) { await U.ke('/tna'); await U.tab('Gap kompetensi'); await cekKompetensi(U, HARAPAN.spvAKompetensi) } },
  { ...dasar, id: 'TNA-03', peran: HR, akun: 'acuan-hr', layar: 'hr--tna--okr', fr: 'FR-TNA-10',
    judul: 'Gap OKR HR = nilai harapan periode terbaru',
    prasyarat: 'Login hr@acuan.test',
    langkah: ['Menu Training Needs', 'Tab Gap OKR', `Periode ${PERIOD}`, 'Bandingkan dengan tabel 3.5 spek'],
    harapan: 'Waktu eskalasi P2: 30 menit, 34,6 menit, 4,6 menit, 3 dari 5; Laporan pasca-insiden: 95 %, 91,25 %, −3,75 %, 2 dari 4.',
    async jalan(U) { await U.ke('/tna'); await U.tab('Gap OKR'); await cekOkr(U, HARAPAN.hrOkr) } },
  { ...dasar, id: 'TNA-04', peran: HR, akun: 'acuan-hr', layar: 'hr--gap', fr: 'FR-TNA-09',
    judul: 'Detail gap terbesar (ST-B1): angka dan bukti benar',
    prasyarat: 'Login hr@acuan.test',
    langkah: ['Tab Gap kompetensi', 'Klik baris teratas', 'Lihat kartu TARGET/AKTUAL/GAP dan bukti'],
    harapan: 'Baris teratas = Analisis akar masalah (5 Whys); TARGET 75, AKTUAL 35, GAP −40; bukti "5 dari 5 karyawan yang dinilai berada di bawah target." dan "1 karyawan belum dinilai".',
    async jalan(U) {
      await U.ke('/tna'); await U.tab('Gap kompetensi')
      await U.klik(U.page.getByRole('tabpanel').getByRole('link', { name: nama['ST-B1'] }))
      const h = HARAPAN.hrKompetensi[0]
      for (const [label, nilai] of [['TARGET', h.targetPct], ['AKTUAL', h.actualPct], ['GAP', -h.gapPct]]) {
        const kartu = U.page.locator('.el-kpi').filter({ has: U.page.locator('.el-kpi__label', { hasText: new RegExp(`^${label}$`, 'i') }) })
        const isi = (await kartu.locator('.el-kpi__value').first().innerText().catch(() => '')).trim()
        U.harap(isi === f(nilai), `kartu ${label}: layar "${isi}" = harapan "${f(nilai)}"`)
      }
      await U.ada(`${h.peopleWithGap} dari ${h.assessed} karyawan yang dinilai berada di bawah target.`, 'bukti jumlah di bawah target')
      await U.ada(`${h.peopleTotal - h.assessed} karyawan belum dinilai untuk kompetensi ini.`, 'bukti belum dinilai')
    } },
  { ...dasar, id: 'TNA-05', peran: HR, akun: 'acuan-hr', layar: 'hr--tna--tahap', fr: 'BRD TNA AC tahap gap terbesar (B5b S1-S3)',
    judul: 'Competency Lag per tahap Plan-Evaluate dan tahap gap terbesar = nilai harapan acuan',
    prasyarat: 'Login hr@acuan.test (flag tna.stage_lag menyala di tenant acuan)',
    langkah: ['Menu Training Needs', 'Tab Ringkasan', 'Lihat kartu Competency Lag per tahap dan tabel per karyawan'],
    harapan: 'Lag Plan 0,2, Organize 0,25, Implement 1,2, Monitor 0, Evaluate 1,6; penanda "Gap terbesar" di Evaluate; L1-01/02/04 = Evaluate, L1-03/05 = Implement.',
    async jalan(U) {
      await U.ke('/tna'); await U.tab('Ringkasan')
      const panel = U.page.getByTestId('tna-tahap')
      await panel.waitFor({ timeout: 8000 }).catch(() => {})
      for (const [tahap, lag] of Object.entries(HARAPAN.lagPerTahapHr)) {
        const n = await panel.getByRole('progressbar', { name: `Lag ${tahap}: ${f(lag)}`, exact: true }).count()
        U.harap(n === 1, `batang "Lag ${tahap}: ${f(lag)}" ada (${n})`)
      }
      const tanda = (await panel.getByTestId(`tahap-${HARAPAN.tahapGapTerbesarHr.toLowerCase()}`).innerText().catch(() => ''))
      U.harap(tanda.includes('Gap terbesar'), `penanda Gap terbesar di ${HARAPAN.tahapGapTerbesarHr}`)
      U.harap((await panel.getByText('Gap terbesar', { exact: true }).count()) === 1, 'hanya satu penanda Gap terbesar')
      const tabel = U.page.getByRole('table', { name: 'Tahap gap terbesar per karyawan' })
      for (const [orang, tahap] of Object.entries(HARAPAN.tahapGapTerbesarPerLearner)) {
        const sel = await tabel.getByRole('row', { name: new RegExp(`^${orang}\\b`) }).locator('td').nth(1).innerText().catch(() => '')
        U.harap(sel.trim() === tahap, `${orang}: tahap gap terbesar layar "${sel.trim()}" = harapan "${tahap}"`)
      }
    } },
  { ...dasar, id: 'TNA-06', peran: HR, akun: 'acuan-hr', layar: 'hr--tna--mismatch', fr: 'BRD TNA Curriculum Mismatch (B5b S4)',
    judul: 'Curriculum Mismatch = kompetensi bergap tanpa materi katalog',
    prasyarat: 'Login hr@acuan.test (katalog acuan hanya memetakan ST-A2 dan ST-B3)',
    langkah: ['Menu Training Needs', 'Tab Ringkasan', 'Lihat kartu Curriculum Mismatch'],
    harapan: 'Daftar berisi ST-B1 lalu ST-A1 (urut gap terbesar); ST-A2 dan ST-B3 tidak muncul karena punya materi.',
    async jalan(U) {
      await U.ke('/tna'); await U.tab('Ringkasan')
      const daftar = U.page.getByTestId('tna-mismatch')
      await daftar.waitFor({ timeout: 8000 }).catch(() => {})
      const kode = await daftar.locator('li > .el-mono').allInnerTexts().catch(() => [])
      U.harap(JSON.stringify(kode) === JSON.stringify(HARAPAN.curriculumMismatch), `kode mismatch layar ${JSON.stringify(kode)} = harapan ${JSON.stringify(HARAPAN.curriculumMismatch)}`)
    } },
]
