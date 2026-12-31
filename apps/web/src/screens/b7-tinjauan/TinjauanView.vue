<script setup lang="ts">
// Tinjauan temuan AI per gap (mockup Pak Eji, layar `review`). HR mengklasifikasi temuan AI satu gap lalu menjalankan
// solusinya. Spek: docs/designs/paritas-mockup/b7-tinjauan-web.md; kontrak API: docs/designs/b7-tinjauan-hr.md.
// Tanpa transkrip dan tanpa rincian temuan (PO-6 A); hanya HR (spek B7, RV-3 menunggu keputusan).
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppShell from '@/components/AppShell.vue'
import DasarTemuan from '@/components/DasarTemuan.vue'
import { ApiError } from '@/api/client'
import { lna, TIER_LABEL, type ReviewCatalogItem, type ReviewClassification, type ReviewGapQuery, type ReviewItem, type ReviewSolutions } from '@/api/lna'
import { UiBreadcrumb, UiButton, UiCard, UiChip, UiErrorSummary, UiField, UiNote, UiSegmented } from '@/ui'
import { useSessionStore } from '@/stores/session'
import { gapRefFromQuery } from '@/screens/b5-tna/api'
import { li } from '@/screens/b13-li/api'
import { CLASSIFICATION_LABEL } from '@/screens/b5-tna/labels'
import { ALL, cardState, initialPerson, nextPerson, people, scope, statusLabel, statusOf, unconfirmedOf, type PersonStatus } from './per-karyawan'
import CourseChooser from './CourseChooser.vue'
import './b7.css'

const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const gapRef = computed(() => gapRefFromQuery(route.query))
const gapQuery = computed<ReviewGapQuery | null>(() => gapRef.value)
const backTab = computed(() => (typeof route.query.tab === 'string' ? route.query.tab : gapRef.value?.kind === 'okr' ? 'okr' : 'kompetensi'))

const items = ref<ReviewItem[]>([])
const gapLabel = ref('')
const solutions = ref<ReviewSolutions | null>(null)
const errors = ref<{ message: string }[]>([])
/** Temuan yang klasifikasinya sedang disimpan; temuan lain tetap bisa diklasifikasi bersamaan. */
const pendingIds = ref(new Set<string>())
const busy = ref(false)
const loading = ref(false)
const handedCount = ref<number | null>(null)

const message = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback)

// P9 CD-12: pindah gap (watch kunci gap) saat respons gap sebelumnya belum tiba; respons lama dibuang (pola listSeq LibraryView)
let loadSeq = 0
/** Muat ulang temuan dan solusi gap ini. Temuan yang ditolak tidak diklasifikasi lagi (menolak dan riwayatnya di antrean lama). */
async function refresh(query: ReviewGapQuery, seq = loadSeq) {
  const [q, s] = await Promise.all([lna.reviewQueue('all', query), lna.reviewSolutions(query)])
  if (seq !== loadSeq) return
  items.value = q.data.filter((f) => f.reviewStatus !== 'rejected')
  gapLabel.value = q.gap?.label ?? ''
  solutions.value = s.data
  resolveSelection()
}
async function load() {
  const seq = ++loadSeq
  if (!gapQuery.value) { errors.value = [{ message: 'Alamat gap tidak lengkap. Buka tinjauan dari detail gap Training Needs.' }]; return }
  loading.value = true
  try { await refresh(gapQuery.value, seq) } catch (e) {
    if (seq === loadSeq) errors.value = [{ message: message(e, 'Tinjauan temuan tidak bisa dimuat') }]
  } finally { if (seq === loadSeq) loading.value = false }
}
/** Tulis sudah berhasil, hanya muat ulang yang gagal: jangan laporkan sebagai gagal menyimpan. */
const savedButStale = (what: string) => ({ message: `${what}, tetapi data tidak bisa dimuat ulang.` })
onMounted(load)
// review diff PK-U6: respons yang tiba setelah HR meninggalkan layar dibuang (tidak menulis userId ke URL halaman lain)
onUnmounted(() => { loadSeq += 1 })
// PK-U6: hanya kunci gap yang memuat ulang; `userId` (pemilih karyawan) dan `tab` tidak (spek 4.2)
const gapKey = computed(() => JSON.stringify(gapRef.value))
// PK-U1: course pilihan HR (dialog modul Pareto) hanya berlaku untuk gap dan karyawan yang sedang tampil
watch(gapKey, () => { errors.value = []; handedCount.value = null; selected.value = null; chosen.value = null; load() })

// --- PK-U6: tinjauan per karyawan (flag tna.review_per_employee; mati = seluruh gap seperti sebelumnya) ---
const perEmployee = computed(() => session.hasFlag('tna.review_per_employee'))
const personList = computed(() => (perEmployee.value ? people(items.value, solutions.value) : []))
const statuses = computed(() => new Map<string, PersonStatus>(personList.value.map((p) => [p.userId, statusOf(p.userId, items.value, solutions.value)])))
const doneCount = computed(() => personList.value.filter((p) => statuses.value.get(p.userId)?.kind === 'done').length)
/** Pilihan pemilih: userId, `ALL`, atau null ("Pilih karyawan": userId di URL tidak dikenal). Diisi setelah data dimuat. */
const selected = ref<string | null>(null)
const activeUser = computed(() => (perEmployee.value ? (selected.value ?? '') : ALL))
const scoped = computed(() => scope(items.value, solutions.value, activeUser.value))
const next = computed(() => nextPerson(personList.value, statuses.value, selected.value))
const personLabel = (id: string | null) => personList.value.find((p) => p.userId === id)?.label ?? ''
const optionText = (id: string) => `${personLabel(id)} · ${statusLabel(statuses.value.get(id) ?? { kind: 'done' })}`
const announce = ref('')
const selectEl = ref<HTMLSelectElement | null>(null)
const nextBtn = ref<{ $el: HTMLElement } | null>(null)
/** Setelah data dimuat: pilih karyawan dari query (atau bawaan) dan tulis ke URL tanpa memuat ulang. */
function resolveSelection() {
  if (!perEmployee.value || !personList.value.length) return
  const q = typeof route.query.userId === 'string' ? route.query.userId : undefined
  const keep = selected.value && (selected.value === ALL || personList.value.some((p) => p.userId === selected.value)) ? selected.value : null
  const pick = keep ?? initialPerson(personList.value, statuses.value, q)
  selected.value = pick
  if (pick && pick !== q && route.name === 'review') router.replace({ query: { ...route.query, userId: pick } })
}
function choose(id: string) {
  if (solutionBlocked.value || id === selected.value) return
  selected.value = id
  errors.value = []; handedCount.value = null; chosen.value = null
  announce.value = id === ALL ? 'Menampilkan semua karyawan' : `Menampilkan ${personLabel(id)}`
  router.replace({ query: { ...route.query, userId: id } })
}
async function goNext() {
  if (!next.value) return
  choose(next.value)
  await nextTick()
  if (!next.value) selectEl.value?.focus()
}
/** Solusi selesai tanpa galat: umumkan status orang itu dan pindahkan fokus (tombol solusi diganti catatan). */
async function afterSolution(uid: string) {
  if (!perEmployee.value || !uid || errors.value.length) return
  const who = uid === ALL ? 'Semua karyawan' : `${personLabel(uid)} · ${statusLabel(statuses.value.get(uid) ?? { kind: 'done' })}`
  announce.value = `${who}. ${doneCount.value}/${personList.value.length} selesai.`
  await nextTick()
  if (next.value) nextBtn.value?.$el.focus(); else selectEl.value?.focus()
}

// --- Klasifikasi tiga tombol (mockup `rev`) ---
const KEY_OF_CATEGORY = { training: 'training', non_training: 'improvement' } as const
const LABEL: Record<ReviewClassification, string> = {
  training: CLASSIFICATION_LABEL.training, improvement: CLASSIFICATION_LABEL.non_training, needs_review: CLASSIFICATION_LABEL.review,
}
const decided = (f: ReviewItem) => f.reviewStatus === 'approved' || f.reviewStatus === 'edited'
/** Pilihan tersimpan di server; '' = draf yang belum diputus HR. */
const current = (f: ReviewItem): string => (decided(f) ? KEY_OF_CATEGORY[f.category] : f.held ? 'needs_review' : '')
/**
 * Keputusan user 24 Nov "Ikuti mockup penuh" (mockup `rev`: `decided[i] || f.type`): draf yang belum diputus tampil
 * dengan saran AI terpilih. Saran itu belum tersimpan; klik HR pada pilihan itu atau pada tombol solusi menyimpannya.
 */
const preselected = (f: ReviewItem): string => (f.reviewStatus === 'draft' && !f.held ? f.suggestedClassification : '')
const shown = (f: ReviewItem): string => current(f) || preselected(f)
/** Temuan draf yang saran AI-nya `key` dan belum dikonfirmasi HR (dihitung kartu solusi seperti mockup). */
const unconfirmed = (key: ReviewClassification, uid: string = activeUser.value) => unconfirmedOf(scope(items.value, null, uid).items, key)
/**
 * Simpan saran AI `key` yang belum dikonfirmasi (klik tombol solusi = konfirmasi HR). Return galat per temuan dan
 * `ok` = data setelahnya berhasil dimuat ulang. 409 (diputus di tempat lain) memuat ulang temuan juga, supaya nilai
 * server yang tampil, bukan saran lama.
 */
async function confirmSuggestions(key: ReviewClassification, uid: string) {
  const failed: { message: string }[] = []
  let saved = 0
  let conflict = false
  for (const f of unconfirmed(key, uid)) {
    try {
      const out = (await lna.classifyFinding(f.id, key)).data
      items.value = items.value.map((x) => (x.id === f.id ? out : x))
      saved += 1
    } catch (e) {
      failed.push({ message: `${f.title}: ${message(e, 'klasifikasi gagal disimpan')}` })
      if (e instanceof ApiError && e.status === 409) conflict = true
    }
  }
  if (!saved && !conflict) return { failed, ok: true }
  try {
    if (conflict) await refresh(gapQuery.value!)
    else solutions.value = (await lna.reviewSolutions(gapQuery.value!)).data
    return { failed, ok: true }
  } catch {
    return { failed: [...failed, saved ? savedButStale('Klasifikasi tersimpan') : { message: 'Tinjauan temuan tidak bisa dimuat ulang' }], ok: false }
  }
}
const SUGGESTION_HINT = 'saran AI, belum dikonfirmasi'
const planned = computed(() => new Set((solutions.value?.training ?? []).filter((t) => t.planItem).map((t) => t.findingId)))
/** Sudah ditindaklanjuti (rencana atau serah ke Improvement Needs): API menolak klasifikasi ulang (409 ALREADY_ACTIONED). */
const actioned = (f: ReviewItem) => !!f.handedOffAt || planned.value.has(f.id)
const optionsFor = (f: ReviewItem) => (['training', 'improvement', 'needs_review'] as const).map((key) => ({
  key, label: LABEL[key],
  // tampilan sama dengan mockup; pembaca layar diberi tahu bahwa pilihan ini saran AI yang belum tersimpan
  hint: !current(f) && preselected(f) === key ? SUGGESTION_HINT : undefined,
  disabled: actioned(f) || (key === 'needs_review' && decided(f)),
  // sedang menyimpan atau solusi sedang dijalankan: aria-disabled supaya fokus tidak hilang dari tombol yang diklik
  pending: busy.value || pendingIds.value.has(f.id),
}))
function setPending(id: string, on: boolean) {
  const next = new Set(pendingIds.value)
  if (on) next.add(id); else next.delete(id)
  pendingIds.value = next
}
/** Tombol solusi menunggu: solusi berjalan, atau pilihan HR sedang disimpan (konfirmasi saran tidak boleh menimpanya). */
const solutionBlocked = computed(() => busy.value || pendingIds.value.size > 0)
const pct = (c: number | null) => (c === null ? '' : ` · AI ${Math.round(c * 100)}%`)

async function classify(f: ReviewItem, key: string) {
  if (key === current(f) || busy.value || pendingIds.value.has(f.id)) return
  errors.value = []; setPending(f.id, true)
  let saved = false
  try {
    const out = (await lna.classifyFinding(f.id, key as ReviewClassification)).data
    items.value = items.value.map((x) => (x.id === f.id ? out : x))
    saved = true
    solutions.value = (await lna.reviewSolutions(gapQuery.value!)).data
  } catch (e) {
    if (saved) { errors.value = [savedButStale('Klasifikasi tersimpan')]; return }
    errors.value = [{ message: message(e, 'Klasifikasi gagal disimpan') }]
    // 409: temuan sudah diputus atau ditindaklanjuti di tempat lain; tampilkan nilai dari server
    if (e instanceof ApiError && e.status === 409) {
      try { await refresh(gapQuery.value!) } catch { errors.value.push({ message: 'Tinjauan temuan tidak bisa dimuat ulang' }) }
    }
  } finally { setPending(f.id, false) }
}

// UAT 11: wawancara ulang untuk temuan di bawah batas keyakinan; temuan ditahan (tetap draf) sampai hasil baru masuk
async function reinterview(f: ReviewItem) {
  if (busy.value || pendingIds.value.has(f.id)) return
  errors.value = []; setPending(f.id, true)
  try {
    const out = (await lna.reinterviewFinding(f.id)).data.finding
    items.value = items.value.map((x) => (x.id === f.id ? out : x))
  } catch (e) {
    errors.value = [{ message: message(e, 'Wawancara ulang gagal diminta') }]
  } finally { setPending(f.id, false) }
}

// --- Solusi pelatihan (mockup `modRec`, `sendEM`) ---
// PK-U6: semua turunan memakai temuan/solusi karyawan terpilih (`uid`; ALL = seluruh gap)
const trainingOf = (uid: string) => scope(items.value, solutions.value, uid).training
const training = computed(() => scoped.value.training)
const delivery = computed(() => solutions.value?.delivery ?? null)
// PK-U1: course pilihan HR dari dialog "Ambil dari modul Pareto"; hanya di layar sampai tombol utama ditekan
const chosen = ref<ReviewCatalogItem | null>(null)
interface ShownModule { source: string | null; code: string; name: string; tier: string | null; competency: string | null; catalogItemId?: string; picked?: boolean }
function moduleIn(list: typeof training.value): ShownModule | null {
  const withCourse = list.find((t) => t.planItem?.catalogItemRef)
  if (withCourse?.planItem) return { source: withCourse.planItem.catalogSource ?? null, code: withCourse.planItem.catalogItemRef!, name: withCourse.planItem.catalogItemTitle ?? '', tier: null, competency: withCourse.competencyName }
  const rec = list.find((t) => t.recommendation)
  if (rec?.recommendation) {
    const r = rec.recommendation
    return { source: r.source, code: r.ref, name: r.title, tier: r.programTier, competency: rec.competencyName, ...(r.catalogItemId ? { catalogItemId: r.catalogItemId } : {}) }
  }
  return null
}
/**
 * Modul orang itu, selain itu modul pertama di gap (PK-U6 4.3): server hanya merekomendasikan untuk temuan
 * berkompetensi, dan fallback UAT E-02 di runTraining butuh modul supaya penugasan tidak ditolak NEEDS_MODULE.
 */
function moduleFor(uid: string): ShownModule | null {
  const m = moduleIn(trainingOf(uid)) ?? moduleIn(solutions.value?.training ?? [])
  if (m) return m
  const c = chosen.value
  return c ? { source: c.source, code: c.ref, name: c.title, tier: null, competency: trainingOf(uid)[0]?.competencyName ?? null, catalogItemId: c.id, picked: true } : null
}
const module_ = computed(() => moduleFor(activeUser.value))
const moduleMeta = computed(() => {
  const m = module_.value
  if (!m) return ''
  return [m.tier ? `Level ${TIER_LABEL[m.tier] ?? m.tier}` : '', m.competency ?? ''].filter(Boolean).join(' · ')
})
const card = computed(() => cardState(scoped.value, solutions.value))
const hasTraining = computed(() => training.value.length > 0 || unconfirmed('training').length > 0)
/** Kartu tanpa tombol pelatihan: semua terkirim (penugasan langsung) atau semua punya rencana (ekspor). Sama dengan status pemilih. */
const trainingDone = computed(() => hasTraining.value && !card.value.trainingPending)
const allSent = computed(() => !unconfirmed('training').length && training.value.length > 0 && training.value.every((t) => t.planItem?.assignmentStatus === 'sent'))
const allPlanned = computed(() => !unconfirmed('training').length && training.value.length > 0 && training.value.every((t) => t.planItem))
// PK-U1 (flag tna.catalog_fallback, spek 3.1): tanpa course dari rencana, server, atau pilihan HR -> tiga pilihan
const fallback = computed(() => solutions.value?.fallback ?? null)
const noModule = computed(() => !!fallback.value && training.value.length > 0 && !module_.value && !allSent.value)
/** PK-U1: course tampil (pilihan HR atau rekomendasi) tetapi ada rencana tanpa course: tombol utama tetap ditawarkan untuk memasangnya. */
const needsAttach = computed(() => !!fallback.value && !!module_.value && training.value.some((t) => t.planItem && !t.planItem.catalogItemRef && t.planItem.assignmentStatus !== 'sending' && t.planItem.assignmentStatus !== 'sent'))
/** Tautan "Pesan ke vendor": sampai tiga modul terkait masing-masing ke detailnya, selain itu ke Library. */
const vendorLinks = computed(() => {
  const v = fallback.value?.vendor
  if (!v?.enabled) return []
  if (v.modules.length && v.modules.length <= 3) return v.modules.map((m) => ({ key: m.id, label: `Pesan ke vendor: ${m.code}`, to: { name: 'lib', query: { modul: m.id } } }))
  return [{ key: 'lib', label: 'Pesan ke vendor', to: { name: 'lib' } }]
})
/** MoM 3.4 "Buat modul dengan ELGOS": sampai tiga modul terkait masing-masing membuat rancangan; selain itu ke Permintaan & pengembangan. */
const buildOptions = computed(() => {
  const v = fallback.value?.vendor
  if (!v?.enabled) return []
  if (v.modules.length && v.modules.length <= 3) return v.modules.map((m) => ({ key: m.id, label: `Buat modul dengan ELGOS: ${m.code}`, moduleId: m.id as string | null }))
  return [{ key: 'req', label: 'Buat modul dengan ELGOS', moduleId: null as string | null }]
})
const drafting = ref<string | null>(null)
async function buildModule(moduleId: string) {
  if (drafting.value) return
  errors.value = []; drafting.value = moduleId
  try {
    const { data } = await li.startDraft(moduleId)
    await router.push({ name: 'req-draf', params: { id: data.id } })
  } catch (e) {
    errors.value = [{ message: message(e, 'Rancangan modul tidak bisa dibuat') }]
  } finally { drafting.value = null }
}
const chooserOpen = ref(false)
const changeBtn = ref<InstanceType<typeof UiButton> | null>(null)
async function useCourse(c: ReviewCatalogItem) {
  chosen.value = c
  chooserOpen.value = false
  // tombol pembuka hilang setelah course dipilih: fokus pindah ke "Ganti course" supaya tidak jatuh ke body
  // UiDialog menutup <dialog> di nextTick-nya sendiri; tunggu satu frame supaya latar tidak lagi inert
  await nextTick()
  requestAnimationFrame(() => (changeBtn.value?.$el as HTMLElement | undefined)?.focus())
}
/** Pasang course yang tampil ke rencana tanpa course. true = rencana kini punya course (atau sudah diisi orang lain). */
async function attachCourse(planId: string, shown: ShownModule) {
  if (shown.catalogItemId && fallback.value) {
    try { await lna.setPlanCourseById(planId, shown.catalogItemId) } catch (e) {
      // diisi orang lain atau impor katalog sementara itu: bukan galat. Course itu belum dilihat HR, jadi rencana ini
      // tidak ditugaskan di putaran ini; nilai server tampil setelah muat ulang
      if (e instanceof ApiError && e.status === 409 && e.code === 'COURSE_ALREADY_SET') return false
      throw e
    }
    return true
  }
  if (!shown.source) return false
  await lna.setPlanCourse(planId, { catalogSource: shown.source, catalogItemRef: shown.code, catalogItemTitle: shown.name })
  return true
}

async function runTraining() {
  if (!delivery.value || solutionBlocked.value) return
  // PK-U6: orang terpilih dicatat saat klik; daftar diturunkan ulang dari `uid` setelah await, bukan dari pemilih
  const uid = activeUser.value
  errors.value = []; busy.value = true
  const confirmed = await confirmSuggestions('training', uid)
  const failed: { message: string }[] = [...confirmed.failed]
  // muat ulang gagal: solusi tidak dijalankan dengan data lama
  if (!confirmed.ok) { errors.value = failed; busy.value = false; return }
  let wrote = false
  // UAT E-02: temuan tanpa kompetensi katalog (mis. dari Claude asli) mendapat rencana tanpa course;
  // modul yang tampil di kartu dipasang dulu supaya penugasan tidak ditolak NEEDS_MODULE
  const shown = moduleFor(uid)
  for (const t of trainingOf(uid)) {
    try {
      const plan = t.planItem ?? (await lna.planFinding(t.findingId)).data
      const planId = plan.id
      if (!t.planItem) wrote = true
      let hasCourse = !!plan.catalogItemRef
      if (!hasCourse && shown && plan.assignmentStatus !== 'sent' && plan.assignmentStatus !== 'sending') {
        hasCourse = await attachCourse(planId, shown)
        wrote = wrote || hasCourse
      }
      // PK-U1: dengan pilihan katalog, rencana tanpa course tidak ditugaskan (pasti 409 NEEDS_MODULE)
      const assignable = !fallback.value || hasCourse
      if (delivery.value.assignAvailable && assignable && t.planItem?.assignmentStatus !== 'sent') { await lna.assignPlanItem(planId); wrote = true }
    } catch (e) { failed.push({ message: `${t.title}: ${message(e, 'gagal diproses')}` }) }
  }
  chosen.value = null
  errors.value = failed
  try {
    solutions.value = (await lna.reviewSolutions(gapQuery.value!)).data
  } catch (e) {
    errors.value.push(wrote ? savedButStale('Rencana tersimpan') : { message: message(e, 'Solusi tidak bisa dimuat ulang') })
  }
  busy.value = false
  await afterSolution(uid)
}
/**
 * PK-U1 "Unduh daftar gap" (spek 3.2): konfirmasi saran AI, buat rencana tanpa course untuk temuan yang belum punya,
 * lalu unduh CSV gap walau sebagian gagal; galat per temuan ditampilkan setelah solusi dimuat ulang.
 */
async function planAndDownload() {
  if (solutionBlocked.value) return
  const uid = activeUser.value
  errors.value = []; busy.value = true
  const confirmed = await confirmSuggestions('training', uid)
  const failed: { message: string }[] = [...confirmed.failed]
  if (!confirmed.ok) { errors.value = failed; busy.value = false; return }
  let wrote = false
  for (const t of trainingOf(uid).filter((x) => !x.planItem)) {
    try { await lna.planFinding(t.findingId); wrote = true } catch (e) { failed.push({ message: `${t.title}: ${message(e, 'gagal diproses')}` }) }
  }
  try { await lna.downloadGapCsv(gapQuery.value ?? undefined) } catch (e) { failed.push({ message: message(e, 'Daftar gap tidak bisa diunduh') }) }
  errors.value = failed
  try {
    solutions.value = (await lna.reviewSolutions(gapQuery.value!)).data
  } catch (e) {
    errors.value.push(wrote ? savedButStale('Rencana tersimpan') : { message: message(e, 'Solusi tidak bisa dimuat ulang') })
  }
  busy.value = false
  await afterSolution(uid)
}
async function downloadCsv() {
  errors.value = []
  try { await lna.downloadGapCsv(gapQuery.value ?? undefined) } catch (e) { errors.value = [{ message: message(e, 'Daftar gap tidak bisa diunduh') }] }
}

// --- Tindakan perbaikan (mockup `makeIna`): temuan diteruskan ke modul Improvement Needs (B9); teks sukses persis mockup (review 24 Nov) ---
const improvement = computed(() => scoped.value.improvement)
const pendingImprovement = computed(() => unconfirmed('improvement').length)
const hasImprovement = computed(() => improvement.value.length > 0 || pendingImprovement.value > 0)
const pendingHandoff = computed(() => improvement.value.filter((i) => !i.handedOffAt))
// Catatan hanya bila semua temuan perbaikan sudah diteruskan (temuan yang baru diklasifikasi memunculkan tombol lagi)
const handedNote = computed(() => {
  if (!improvement.value.length || pendingImprovement.value || pendingHandoff.value.length) return null
  return handedCount.value ?? improvement.value.length
})
async function handoff() {
  if (solutionBlocked.value) return
  const uid = activeUser.value
  errors.value = []; busy.value = true
  let saved = false
  let failed: { message: string }[] = []
  try {
    const confirmed = await confirmSuggestions('improvement', uid)
    failed = confirmed.failed
    if (!confirmed.ok) { errors.value = failed; return }
    const ids = scope(items.value, solutions.value, uid).improvement.filter((i) => !i.handedOffAt).map((i) => i.findingId)
    if (ids.length) {
      const r = (await lna.handoffImprovement(ids)).data
      handedCount.value = r.handedOff.length + r.already.length
      saved = true
      await refresh(gapQuery.value!)
    }
    errors.value = failed
  } catch (e) {
    errors.value = [...failed, saved ? savedButStale('Temuan diteruskan ke Improvement Needs dan tersimpan') : { message: message(e, 'Temuan tidak bisa diteruskan') }]
  } finally { busy.value = false }
  await afterSolution(uid)
}
</script>

<template>
  <AppShell>
    <UiBreadcrumb :items="[{ label: 'Training Needs', to: { name: 'tna', query: { tab: backTab } } }, { label: 'Tinjauan HR' }]" />
    <h1 class="el-h1">Tinjauan temuan AI</h1>
    <p class="b7-sub">{{ gapLabel ? `${gapLabel}. ` : '' }}HR memastikan klasifikasi sebelum solusi dijalankan; AI tidak memutuskan sendiri.</p>
    <UiErrorSummary :errors="errors" />
    <!-- PK-U6: pemilih karyawan (spek 4.2); hanya status (polite), bukan galat -->
    <p v-if="perEmployee" class="el-sr-only" role="status" data-testid="b7-pengumuman">{{ announce }}</p>
    <div v-if="perEmployee && personList.length && solutions" class="b7-person">
      <UiField id="b7-karyawan" label="Karyawan" v-slot="{ attrs }" class="b7-person__field">
        <select
          v-bind="attrs" ref="selectEl" class="el-input" :value="selected ?? ''" :disabled="solutionBlocked"
          @change="choose(($event.target as HTMLSelectElement).value)"
        >
          <option v-if="!selected" value="" disabled>Pilih karyawan</option>
          <option :value="ALL">Semua karyawan</option>
          <option v-for="p in personList" :key="p.userId" :value="p.userId">{{ optionText(p.userId) }}</option>
        </select>
      </UiField>
      <span class="el-muted b7-small">{{ doneCount }}/{{ personList.length }} selesai</span>
      <UiButton v-if="next" ref="nextBtn" variant="text" :disabled="solutionBlocked" @click="goNext">Berikutnya</UiButton>
    </div>
    <p v-if="loading && !solutions" class="el-muted" aria-busy="true">Memuat…</p>

    <div v-if="solutions" class="el-grid el-grid-2 b7-grid" :aria-busy="loading ? 'true' : undefined">
      <UiCard>
        <h3 class="el-h3">Temuan dan klasifikasi</h3>
        <ul class="b7-findings">
          <li v-for="f in scoped.items" :key="f.id" class="b7-finding">
            <div class="b7-finding__text">
              {{ f.title }}<span class="el-muted b7-small">{{ pct(f.confidence) }}</span>
              <DasarTemuan
                v-if="f.basis" :basis="f.basis" :confidence-min="f.confidenceMin" :below-confidence-min="f.belowConfidenceMin"
                :reinterview="f.reinterview" :decided="f.reviewStatus !== 'draft'" :busy="busy || pendingIds.has(f.id)" @reinterview="reinterview(f)"
              />
            </div>
            <UiSegmented
              :model-value="shown(f)" :options="optionsFor(f)" variant="chips" :label="`Klasifikasi: ${f.title}`"
              @select="classify(f, $event)"
            />
          </li>
        </ul>
        <p v-if="!scoped.items.length" class="el-muted">{{ perEmployee && personList.length && !selected ? 'Belum ada temuan AI untuk karyawan ini.' : 'Belum ada temuan AI untuk gap ini.' }}</p>
      </UiCard>

      <div class="b7-col">
        <UiCard>
          <div class="b7-head"><h3 class="el-h3 b7-h3">Solusi pelatihan</h3><UiChip tone="training">Training Needs</UiChip></div>
          <template v-if="hasTraining">
            <!-- hanya saran AI yang belum dikonfirmasi: rekomendasi modul belum dihitung server, blok modul tidak ditampilkan -->
            <template v-if="noModule && fallback">
              <!-- PK-U1 (spek 3.2): keadaan di luar mockup; tombol yang pasti gagal (NEEDS_MODULE) tidak ditampilkan -->
              <div class="b7-mod">
                <div class="el-muted">Belum ada modul yang cocok di katalog. Pilih cara melengkapinya:</div>
                <div v-if="allPlanned" class="el-muted b7-small b7-gap-xs">Rencana dibuat sebagai kebutuhan modul baru.</div>
              </div>
              <div class="b7-options" role="group" aria-label="Cara melengkapi modul">
                <UiButton v-if="fallback.catalogCount > 0" variant="outlined" :disabled="solutionBlocked" @click="chooserOpen = true">Ambil dari modul Pareto</UiButton>
                <UiButton v-for="l in vendorLinks" :key="l.key" variant="outlined" :to="l.to" :disabled="solutionBlocked">{{ l.label }}</UiButton>
                <template v-for="b in buildOptions" :key="`buat-${b.key}`">
                  <UiButton v-if="b.moduleId" variant="outlined" :disabled="solutionBlocked || drafting !== null" @click="buildModule(b.moduleId)">{{ b.label }}</UiButton>
                  <UiButton v-else variant="outlined" :to="{ name: 'req' }" :disabled="solutionBlocked">{{ b.label }}</UiButton>
                </template>
                <UiButton variant="outlined" icon="download" :disabled="solutionBlocked" @click="planAndDownload">Unduh daftar gap</UiButton>
              </div>
              <div v-if="fallback.catalogCount === 0" class="el-muted b7-small b7-gap-s">Katalog belum berisi course. Impor katalog di Admin › Impor data &amp; integrasi.</div>
              <div class="el-muted b7-small b7-gap-s">Rencana dibuat sebagai kebutuhan modul baru, lalu daftar gap per karyawan diunduh untuk LMS atau tim konten internal.</div>
            </template>
            <div v-else-if="training.length" class="b7-mod">
              <template v-if="module_">
                <span class="el-mono b7-mod__code">{{ module_.code }}</span>
                <div class="b7-mod__name">{{ module_.name }}</div>
                <div v-if="moduleMeta" class="el-muted b7-small">{{ moduleMeta }}</div>
                <div v-if="module_.picked" class="b7-row b7-gap-xs">
                  <UiChip tone="neutral">Dipilih HR</UiChip>
                  <UiButton ref="changeBtn" variant="text" size="sm" :disabled="solutionBlocked" @click="chooserOpen = true">Ganti course</UiButton>
                </div>
              </template>
              <div v-else class="el-muted">Belum ada modul yang cocok di katalog. Rencana dibuat sebagai kebutuhan modul baru.</div>
            </div>
            <template v-if="!noModule && delivery?.assignAvailable">
              <UiNote v-if="trainingDone" tone="success">Penugasan terkirim ke EliteMentor. Progres akan tersinkron kembali ke ELGOS.</UiNote>
              <template v-else>
                <UiButton icon="open_in_new" :disabled="solutionBlocked" @click="runTraining">Tugaskan di EliteMentor</UiButton>
                <div class="el-muted b7-small b7-gap-s">Satu klik. Bila klien tidak memakai EliteMentor, gap diekspor ke LMS klien.</div>
              </template>
            </template>
            <template v-else-if="!noModule && delivery">
              <template v-if="trainingDone && !needsAttach">
                <UiNote tone="success">Rencana dibuat. Unduh daftar gap untuk {{ delivery.label }}.</UiNote>
                <UiButton variant="outlined" icon="download" class="b7-gap-m" @click="downloadCsv">Unduh daftar gap (CSV)</UiButton>
              </template>
              <template v-else>
                <UiButton :disabled="solutionBlocked" @click="runTraining">Buat rencana</UiButton>
                <div class="el-muted b7-small b7-gap-s">Perusahaan Anda belajar di {{ delivery.label }}. Buat rencana, lalu unduh daftar gap untuk diunggah ke sana.</div>
              </template>
            </template>
          </template>
          <div v-else class="el-muted b7-gap-s">Belum ada temuan yang diklasifikasi sebagai pelatihan.</div>
        </UiCard>

        <UiCard>
          <div class="b7-head"><h3 class="el-h3 b7-h3">Tindakan perbaikan</h3><UiChip tone="improvement">Improvement Needs</UiChip></div>
          <template v-if="hasImprovement">
            <div class="el-muted b7-explain">Temuan non-pelatihan menjadi tindakan perbaikan (SOP, alat, sistem, atau budaya) dengan pemilik dan tenggat.</div>
            <UiNote v-if="handedNote !== null" tone="success">{{ handedNote }} tindakan perbaikan dibuat dan muncul di Improvement Needs.</UiNote>
            <template v-else-if="solutions.inaEnabled">
              <UiButton :disabled="solutionBlocked" @click="handoff">Buat tindakan di Improvement Needs</UiButton>
            </template>
            <div v-else class="el-muted">Modul Improvement Needs belum aktif untuk perusahaan Anda.</div>
          </template>
          <div v-else class="el-muted b7-gap-s">Belum ada temuan non-pelatihan.</div>
        </UiCard>
      </div>
    </div>
    <CourseChooser :open="chooserOpen" :gap="gapQuery" :selected-id="chosen?.id ?? null" @close="chooserOpen = false" @choose="useCourse" />
  </AppShell>
</template>
