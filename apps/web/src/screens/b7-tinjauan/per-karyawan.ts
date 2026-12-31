// PK-U6: tinjauan HR per karyawan (docs/designs/pk-u6-tinjauan-per-karyawan.md bagian 4.2 dan 8).
// Fungsi murni tanpa Vue. Kartu tinjauan dan status di pemilih memakai `scope` + `cardState` yang sama,
// supaya status "Selesai" di pemilih tidak bisa berbeda dari tombol yang masih tampil di kartu.
import type { ImprovementSolution, ReviewClassification, ReviewItem, ReviewSolutions, TrainingSolution } from '@/api/lna'

/** Nilai pemilih untuk "Semua karyawan" (perilaku lama, jalur massal). */
export const ALL = 'semua'

/** `training` = temuan pelatihan yang bisa diberi modul; `stored` = di luar Pareto (§6.5), disimpan tanpa modul. */
export interface Scoped { items: ReviewItem[]; training: TrainingSolution[]; stored: TrainingSolution[]; improvement: ImprovementSolution[] }
export type PersonStatus = { kind: 'pending'; count: number } | { kind: 'solution' } | { kind: 'done' }
export interface Person { userId: string; name: string; label: string }

/** Temuan dan solusi satu karyawan; `ALL` = seluruh gap; '' = tidak ada ("Pilih karyawan"). */
export function scope(items: ReviewItem[], sol: ReviewSolutions | null, userId: string): Scoped {
  const all = userId === ALL
  const mine = <T extends { userId: string }>(xs: T[]) => (all ? xs : xs.filter((x) => x.userId === userId))
  const training = mine(sol?.training ?? [])
  return { items: mine(items), training: training.filter((t) => !t.outsidePareto), stored: training.filter((t) => t.outsidePareto), improvement: mine(sol?.improvement ?? []) }
}

/** Draf yang belum diputus HR dan tidak ditahan, dengan saran AI `key` (dikonfirmasi oleh tombol solusi). */
export const unconfirmedOf = (items: ReviewItem[], key: ReviewClassification) =>
  items.filter((f) => f.reviewStatus === 'draft' && !f.held && f.suggestedClassification === key)

/**
 * Apakah kartu masih menampilkan tombol solusi. Pelatihan: tombol hilang bila semua rencana terkirim (penugasan
 * langsung) atau semua temuan punya rencana (ekspor LMS). Perbaikan: tombol hilang bila semua sudah diteruskan,
 * atau modul Improvement Needs tidak aktif.
 */
export function cardState(s: Scoped, sol: ReviewSolutions | null) {
  const unconfT = unconfirmedOf(s.items, 'training').length
  const unconfI = unconfirmedOf(s.items, 'improvement').length
  const hasTraining = s.training.length > 0 || unconfT > 0
  const trainingDone = !unconfT && s.training.length > 0 && (sol?.delivery.assignAvailable
    ? s.training.every((t) => t.planItem?.assignmentStatus === 'sent')
    : s.training.every((t) => t.planItem))
  const improvementPending = !!sol?.inaEnabled && (unconfI > 0 || s.improvement.some((i) => !i.handedOffAt))
  return { trainingPending: hasTraining && !trainingDone, improvementPending }
}

export function statusOf(userId: string, items: ReviewItem[], sol: ReviewSolutions | null): PersonStatus {
  const s = scope(items, sol, userId)
  const drafts = s.items.filter((f) => f.reviewStatus === 'draft').length
  if (drafts) return { kind: 'pending', count: drafts }
  const c = cardState(s, sol)
  return c.trainingPending || c.improvementPending ? { kind: 'solution' } : { kind: 'done' }
}

export function statusLabel(s: PersonStatus): string {
  if (s.kind === 'pending') return `${s.count} belum ditinjau`
  return s.kind === 'solution' ? 'Solusi belum jalan' : 'Selesai'
}

/** Karyawan dalam tinjauan gap, urut nama (bahasa Indonesia) lalu userId; nama kembar diberi akhiran " (2)". */
export function people(items: ReviewItem[], sol: ReviewSolutions | null): Person[] {
  const names = new Map<string, string | null>()
  for (const x of [...items, ...(sol?.training ?? []), ...(sol?.improvement ?? [])]) {
    if (!names.has(x.userId) || (names.get(x.userId) === null && x.userName)) names.set(x.userId, x.userName ?? null)
  }
  const list = [...names].map(([userId, n]) => ({ userId, name: n?.trim() || 'Tanpa nama' }))
    .sort((a, b) => a.name.localeCompare(b.name, 'id') || (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0))
  const seen = new Map<string, number>()
  return list.map((p) => {
    const n = (seen.get(p.name) ?? 0) + 1
    seen.set(p.name, n)
    return { ...p, label: n > 1 ? `${p.name} (${n})` : p.name }
  })
}

/**
 * Pilihan awal dari query `userId`: `ALL` tetap; karyawan yang dikenal tetap; nilai lain yang tidak kosong = `null`
 * ("Pilih karyawan", tidak membuka orang lain); kosong = karyawan pertama yang belum selesai, selain itu yang pertama.
 */
export function initialPerson(list: Person[], status: Map<string, PersonStatus>, query: string | undefined): string | null {
  if (query === ALL) return ALL
  if (query) return list.some((p) => p.userId === query) ? query : null
  return (list.find((p) => status.get(p.userId)?.kind !== 'done') ?? list[0])?.userId ?? null
}

/** Karyawan berikutnya yang belum selesai sesudah `current`, berputar, tanpa `current`; dari "semua"/kosong = yang pertama. */
export function nextPerson(list: Person[], status: Map<string, PersonStatus>, current: string | null): string | null {
  const start = list.findIndex((p) => p.userId === current)
  for (let i = 1; i <= list.length; i++) {
    const p = list[(start + i + list.length) % list.length]!
    if (p.userId !== current && status.get(p.userId)?.kind !== 'done') return p.userId
  }
  return null
}
