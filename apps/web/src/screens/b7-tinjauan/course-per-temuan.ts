// Course untuk tiap temuan pelatihan di Tinjauan HR (docs/designs/perbaikan-review-25des-pr89.md bagian 3).
// Fungsi murni tanpa Vue. Kartu dan penugasan memakai hasil yang sama, jadi course yang ditugaskan = course yang tampil.
import type { ReviewCatalogItem, TrainingSolution } from '@/api/lna'

export interface ShownCourse { source: string | null; code: string; name: string; tier: string | null; catalogItemId?: string; picked?: boolean; borrowed?: boolean }
/** Pilihan HR di dialog "Ambil dari modul Pareto", per kompetensi (`competencyKey`). */
export type Picks = ReadonlyMap<string, ReviewCatalogItem>

/** Sama dengan normalisasi nama kompetensi di server; temuan tanpa kompetensi berbagi kunci kosong. */
export const competencyKey = (name: string | null) => (name ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('id')
export const courseKey = (c: Pick<ShownCourse, 'source' | 'code'>) => `${c.source ?? ''}|${c.code}`

/** Course di rencana temuan itu, selain itu rekomendasi server untuk temuan itu. */
function ownCourse(t: TrainingSolution): ShownCourse | null {
  const p = t.planItem
  if (p?.catalogItemRef) return { source: p.catalogSource, code: p.catalogItemRef, name: p.catalogItemTitle ?? '', tier: p.catalogItemTier ?? null }
  const r = t.recommendation
  return r ? { source: r.source, code: r.ref, name: r.title, tier: r.programTier, ...(r.catalogItemId ? { catalogItemId: r.catalogItemId } : {}) } : null
}

/** Satu-satunya course di `list`; null bila tidak ada atau lebih dari satu (tidak ditebak). */
function onlyCourse(list: TrainingSolution[]): ShownCourse | null {
  const found = new Map<string, ShownCourse>()
  for (const t of list) { const c = ownCourse(t); if (c) found.set(courseKey(c), c) }
  return found.size === 1 ? [...found.values()][0]! : null
}

/**
 * Course per temuan untuk semua temuan pelatihan di gap. Urutan: milik temuan itu sendiri, pilihan HR untuk kompetensinya,
 * lalu (hanya bila HR tidak bisa memilih course, `canPick` false) meminjam satu-satunya course orang itu, selain itu
 * satu-satunya course di gap (UAT E-02). Temuan berkompetensi hanya meminjam dari temuan dengan kompetensi yang sama.
 */
export function coursesFor(gap: TrainingSolution[], picks: Picks, canPick: boolean): Map<string, ShownCourse | null> {
  // RV-1.20: course yang kodenya tidak ada di katalog tetap tampil untuk temuannya sendiri, tetapi tidak dipinjamkan
  const lendable = gap.filter((x) => !x.planItem?.catalogItemRef || x.planItem.courseInCatalog)
  const borrowed = (t: TrainingSolution): ShownCourse | null => {
    if (canPick) return null
    const key = competencyKey(t.competencyName)
    const pool = key ? lendable.filter((x) => competencyKey(x.competencyName) === key) : lendable
    const mine = pool.filter((x) => x.userId === t.userId)
    const c = onlyCourse(mine.some(ownCourse) ? mine : pool)
    return c && { ...c, borrowed: true }
  }
  const picked = (t: TrainingSolution): ShownCourse | null => {
    const c = picks.get(competencyKey(t.competencyName))
    return c ? { source: c.source, code: c.ref, name: c.title, tier: null, catalogItemId: c.id, picked: true } : null
  }
  return new Map(gap.map((t) => [t.findingId, ownCourse(t) ?? picked(t) ?? borrowed(t)]))
}

export interface CourseGroup { key: string; course: ShownCourse; competencies: string[]; count: number }
/** Course berbeda yang tampil di kartu, urut kemunculan. Pilihan HR dikelompokkan per kompetensi supaya bisa diganti satu per satu. */
export function groupCourses(list: TrainingSolution[], courses: Map<string, ShownCourse | null>): CourseGroup[] {
  const groups = new Map<string, CourseGroup>()
  for (const t of list) {
    const course = courses.get(t.findingId)
    if (!course) continue
    const key = course.picked ? `${courseKey(course)}|${competencyKey(t.competencyName)}` : courseKey(course)
    const g = groups.get(key) ?? { key, course, competencies: [], count: 0 }
    if (!g.course.tier && course.tier) g.course = { ...g.course, tier: course.tier }
    if (t.competencyName && !g.competencies.includes(t.competencyName)) g.competencies.push(t.competencyName)
    g.count += 1
    groups.set(key, g)
  }
  return [...groups.values()]
}

export interface Uncovered { key: string; label: string }
/** Kompetensi yang temuannya belum punya course. */
export function uncoveredOf(list: TrainingSolution[], courses: Map<string, ShownCourse | null>): Uncovered[] {
  const out = new Map<string, Uncovered>()
  for (const t of list) {
    if (courses.get(t.findingId)) continue
    const key = competencyKey(t.competencyName)
    if (!out.has(key)) out.set(key, { key, label: t.competencyName?.trim() || 'temuan tanpa kompetensi' })
  }
  return [...out.values()]
}
