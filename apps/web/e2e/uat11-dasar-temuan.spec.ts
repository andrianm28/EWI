import { test, expect, type Page } from '@playwright/test'
import { loginSebagai } from './support/sesi'
import { mockApi, permintaanBelumDimock, cocok, responsData as data } from './support/api'
import { papanGapTna, ID_KOMPETENSI } from './support/tna-gap'
import { tinjauanGap, TEMUAN_MOCKUP, T_DRAF } from './support/tinjauan'
import { sesiWawancara } from './support/wawancara'

// UAT 11 (MoM 23 Des 4.5): dasar temuan AI di tiga layar (flag tna.finding_basis; API mengirim `basis` hanya bila menyala).
// Spek: docs/designs/uat11-kesimpulan-rujukan-keyakinan.md. Alur yang sama terhadap API sungguhan:
// apps/api/tests/integration/uat11-dasar-temuan.test.js.

const RUJUKAN = [{ competencyId: ID_KOMPETENSI, name: 'Analisis insiden', indicator: 'Memakai metode Five Whys' }]
const DASAR = {
  conclusion: 'Perlu pelatihan metode Five Whys untuk analisis insiden', references: RUJUKAN, noModelBasis: false,
  confidenceReason: 'Disebut dua kali dengan contoh tiket.', combinedNote: null,
}

test.afterEach(({ page }) => { expect(permintaanBelumDimock(page)).toEqual([]) })

/** Antrean lintas karyawan: satu temuan dengan dasar dan di bawah batas, satu temuan lama tanpa dasar. */
async function antrean(page: Page) {
  const butir = (id: string, extra: Record<string, unknown>) => ({
    id, projectId: 'p1', sessionId: 's1', userId: 'u1', userName: 'Dimas', category: 'training', title: `Temuan ${id}`, detail: null,
    competencyName: 'Analisis insiden', metricName: null, target: null, actual: null, confidence: 0.6, scoringAgreement: false,
    reviewStatus: 'draft', reviewedByName: null, reviewedAt: null, reviewNote: null, originalTitle: null, originalDetail: null,
    originalCategory: null, createdAt: '2026-12-23T03:00:00.000Z', held: false, heldAt: null, heldByName: null, holdNote: null,
    suggestedClassification: 'needs_review', reviewDueAt: null, overdue: false, handedOffAt: null, ...extra,
  })
  await mockApi(page, async (req) => {
    if (cocok(req, 'GET /tna/review')) {
      return {
        json: {
          data: [
            butir('a1', { basis: { ...DASAR, combinedNote: 'Dua penilaian AI berbeda, jadi keyakinan dibagi dua.' }, confidenceMin: 0.8, belowConfidenceMin: true }),
            butir('a2', { basis: { conclusion: null, references: [], noModelBasis: true, confidenceReason: null, combinedNote: null }, confidenceMin: 0.8, belowConfidenceMin: false, confidence: 0.9 }),
            butir('a3', {}),
          ],
          counts: { draft: 3, approved: 0, edited: 0, rejected: 0, held: 0, overdue: 0 }, targetDays: 2,
        },
      }
    }
    return undefined
  })
}

test('antrean HR: kesimpulan, rujukan, alasan, dan tanda di bawah batas keyakinan', async ({ page }) => {
  await antrean(page)
  await loginSebagai(page, 'hr', { submodules: ['cca', 'dna', 'tna', 'ina'] })
  await page.goto('/m/tna/review')
  const a1 = page.getByTestId('review-item-a1')
  const dasar = a1.getByRole('group', { name: 'Dasar temuan AI' })
  await expect(dasar.getByRole('term')).toHaveText(['Kesimpulan', 'Rujukan model kompetensi', 'Alasan keyakinan'])
  await expect(dasar.getByRole('definition').nth(0)).toHaveText(DASAR.conclusion)
  await expect(dasar.getByRole('definition').nth(1)).toHaveText('Analisis insiden: Memakai metode Five Whys')
  await expect(dasar.getByRole('definition').nth(2)).toHaveText(`${DASAR.confidenceReason} Dua penilaian AI berbeda, jadi keyakinan dibagi dua.`)
  // tanda berupa teks, tidak hanya warna
  await expect(a1.getByRole('note')).toHaveText('Di bawah batas keyakinan 80%: periksa lebih teliti.')

  const a2 = page.getByTestId('review-item-a2')
  // temuan training tanpa kesimpulan dan rujukan: hanya tulisan "tanpa dasar"
  await expect(a2.getByRole('group', { name: 'Dasar temuan AI' }).getByRole('definition')).toHaveText(['Tidak ada dasar di model kompetensi'])
  await expect(a2.getByRole('note')).toHaveCount(0)
  // flag mati (tanpa `basis`): tampilan lama
  await expect(page.getByTestId('review-item-a3').getByRole('group', { name: 'Dasar temuan AI' })).toHaveCount(0)
})

test('tinjauan per gap: kesimpulan dan rujukan, tanpa alasan keyakinan', async ({ page }) => {
  const temuan = TEMUAN_MOCKUP.map((t) => (t.id === T_DRAF
    ? { ...t, basis: { ...DASAR, confidenceReason: null }, confidenceMin: 0.8, belowConfidenceMin: false }
    : t))
  const papan = papanGapTna({ peran: 'hr' })
  await mockApi(page, papan.penangan)
  await mockApi(page, tinjauanGap({ temuan }).penangan)
  await loginSebagai(page, 'hr', { submodules: ['cca', 'dna', 'tna', 'ina'], flags: { 'tna.gap_board': true, 'tna.review_workspace': true } })
  await page.goto(`/tna/tinjauan?kind=competency&competencyId=${ID_KOMPETENSI}&tab=kompetensi`)
  const baris = page.getByRole('listitem').filter({ hasText: 'Kesulitan menentukan akar masalah' })
  const dasar = baris.getByRole('group', { name: 'Dasar temuan AI' })
  await expect(dasar.getByRole('term')).toHaveText(['Kesimpulan', 'Rujukan model kompetensi'])
  await expect(page.getByText('Alasan keyakinan')).toHaveCount(0)
})

test('ringkasan karyawan: kesimpulan, rujukan, dan alasan keyakinan', async ({ page }) => {
  const sesi = sesiWawancara({ pemilik: 'u-karyawan', state: { status: 'in_progress', summaryAt: '2026-12-23T03:00:00.000Z', turns: [{ speaker: 'ai', text: 'Q', at: '' }, { speaker: 'human', text: 'A', at: '' }] } })
  await mockApi(page, sesi.penangan)
  // didaftarkan terakhir supaya menang atas ringkasan bawaan mock sesi
  await mockApi(page, async (req) => (cocok(req, 'GET /tna/sessions/s1/summary')
    ? data({ findings: [{ title: 'Belum memakai Five Whys', detail: null, category: 'training', confidence: 0.6, basis: DASAR }], createdAt: '2026-12-23T03:00:00.000Z', confirmedAt: null, state: 'pending' })
    : undefined))
  await loginSebagai(page, 'karyawan', { submodules: ['cca', 'dna', 'tna', 'ina'], flags: { 'tna.interview_summary': true } })
  await page.goto('/iv/s1')
  const dasar = page.getByRole('group', { name: 'Dasar temuan AI' })
  await expect(dasar.getByRole('term')).toHaveText(['Kesimpulan', 'Rujukan model kompetensi', 'Alasan keyakinan'])
  await expect(dasar.getByRole('definition').nth(0)).toHaveText(DASAR.conclusion)
})
