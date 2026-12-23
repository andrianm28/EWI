<script setup lang="ts">
// B9 Improvement Needs: tindakan perbaikan non-pelatihan, akses atasan (K1), dan verifikasi AI.
// Mengikuti blok INA mockup Pak Eji. Otorisasi data ada di API; layar hanya menyesuaikan dengan `meta.level`.
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppShell from '@/components/AppShell.vue'
import { ApiError } from '@/api/client'
import {
  ina, CATEGORY_LABEL, STATUS_LABEL, NEXT_STATUS, VERIFICATION_LABEL, REPORTED_LABEL, IMPACT_LABEL, EVIDENCE_ACCEPT,
  type ActionCategory, type ActionStatus, type InaAction, type InaKpis, type InaLevel, type OwnerOption, type SupervisorAccess, type Verification,
} from '@/api/ina'
import { useSessionStore } from '@/stores/session'
import { routeOpen } from '@/router'
import { UiAgentCard, UiBreadcrumb, UiButton, UiCard, UiChip, UiDataTable, UiErrorSummary, UiField, UiFilterTags, UiKpiCard, UiMenu, UiNote, UiStatus, UiToggletip, type ChipTone, type UiColumn, type UiSortState } from '@/ui'

const session = useSessionStore()
const aiOn = computed(() => session.access?.flags['ina.ai_verification'] === true)
// PK-U5 (keputusan D3): saran AI + persetujuan HR + tindak lanjut pemilik. Spek docs/designs/pk-u5-alur-improvement-needs.md
const workflowOn = computed(() => session.access?.flags['ina.workflow'] === true)
// UI ringkas versi D (flag ui.ringkas, docs/designs/ui-ringkas-versi-d.md 3.2): tag saring, toggletip, panel samping
const ringkas = computed(() => session.hasFlag('ui.ringkas'))

const level = ref<InaLevel | null>(null)
const actions = ref<InaAction[]>([])
const kpis = ref<InaKpis | null>(null)
const hiddenCount = ref(0)
const pendingCount = ref(0)
const showHidden = ref(false)
const loading = ref(true)
const loadError = ref('')
const noAccess = ref(false)
const notice = ref('')
const manage = computed(() => level.value === 'manage')
// "Buka wawancara AI" (mockup go.aiv, gap C7): HR ke bagian Verifikasi AI di halaman ini; pemilik tindakan ke daftar verifikasinya
const verifTo = computed(() => (!manage.value && session.activeView && routeOpen('ina-verifikasi', session.activeView) ? { name: 'ina-verifikasi' } : null))
async function toVerification() {
  const heading = document.getElementById('ina-verifikasi-ai')
  if (!heading) return
  // versi D: bagian Verifikasi AI dilipat dalam <details>; buka dulu sebelum gulir
  const fold = heading.closest('details')
  if (fold) fold.open = true
  // tunggu gulir selesai baru pindah fokus (modern-web-guidance scroll-completion-effects).
  // scrollIntoView mengembalikan Promise hanya di browser baru; selain itu tunggu scrollend, dengan batas waktu
  // bila tidak ada gulir (judul sudah terlihat) atau scrollend tidak didukung.
  await new Promise<void>((resolve) => {
    let finished = false
    const finish = () => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      document.removeEventListener('scrollend', finish, true)
      resolve()
    }
    const timer = setTimeout(finish, 800)
    document.addEventListener('scrollend', finish, true)
    const result = heading.scrollIntoView({ behavior: 'smooth', block: 'start' }) as unknown
    if (result instanceof Promise) result.then(finish, finish)
  })
  heading.focus({ preventScroll: true })
}

const owners = ref<OwnerOption[]>([])
const supervisors = ref<SupervisorAccess[]>([])
const verifications = ref<Verification[]>([])

const evidence = reactive({ on: false, maxBytes: 0 })
const fail = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan. Coba lagi.')

async function load() {
  loading.value = true
  loadError.value = ''
  noAccess.value = false
  try {
    const res = await ina.actions(showHidden.value)
    // PK-U5: pilihan pemilik dimuat sebelum daftar, karena ?ubah membuka formulir begitu daftar terisi
    if (res.meta.level === 'manage') {
      const [o, s, v] = await Promise.all([ina.owners(), ina.access(), aiOn.value ? ina.verifications() : Promise.resolve({ data: [] as Verification[] })])
      owners.value = o.data
      supervisors.value = s.data
      verifications.value = v.data
    }
    // MoM putaran 2: isian berkas bukti hanya bila flag dan penyimpanan server ada (dibaca dari access/me)
    if (workflowOn.value && res.meta.level !== 'manage' && res.data.some((a) => a.isMine)) {
      const me = await ina.me().catch(() => null)
      evidence.on = me?.data.evidenceFile === true
      evidence.maxBytes = me?.data.evidenceMaxBytes ?? 0
    }
    level.value = res.meta.level
    actions.value = res.data
    kpis.value = res.kpis
    hiddenCount.value = res.meta.hiddenIndividual ?? 0
    pendingCount.value = res.meta.pending ?? 0
  } catch (e) {
    noAccess.value = e instanceof ApiError && e.code === 'NO_INA_ACCESS'
    loadError.value = noAccess.value
      ? 'HR belum memberi Anda akses ke tindakan perbaikan. Hubungi HR bila Anda membutuhkannya.'
      : fail(e)
  } finally {
    loading.value = false
  }
}
onMounted(load)

async function toggleHidden() {
  showHidden.value = !showHidden.value
  filter.value = 'all'
  await load()
}

// ---------- tabel ----------
const sort = ref<UiSortState | null>(null)
const columns = computed<UiColumn[]>(() => [
  { key: 'title', label: 'Temuan', sortable: true },
  { key: 'category', label: 'Kategori', sortable: true },
  { key: 'ownerName', label: 'Pemilik', sortable: true },
  ...(ringkas.value ? [] : [
    { key: 'ownerJobRoleName', label: 'Jabatan pemilik', sortable: true },
    { key: 'sourceRef', label: 'Asal gap', mono: true },
  ]),
  { key: 'dueDate', label: 'Tenggat', sortable: true },
  { key: 'status', label: 'Status', sortable: true },
])
// MoM final: ?selesai=1 (dari pengingat laporan) menyaring daftar ke tindakan Selesai; KPI tetap dari daftar utuh
const onlyDone = computed(() => route.query.selesai === '1')
const asAction = (row: Record<string, unknown>) => row as unknown as InaAction
// POC30 IN-8: status berupa chip terisi (mockup: Berjalan c-rv, Selesai c-ok); pengelola membuka menu status berikut
const STATUS_TONE: Record<ActionStatus, ChipTone> = { new: 'training', in_progress: 'review', done: 'success', rejected: 'neutral' }
const statusItems = (a: InaAction) => NEXT_STATUS[a.status].map((s) => ({ value: s, label: STATUS_LABEL[s] }))
// PK-U5: tanpa approvalStatus (API lama) = sudah disetujui. Pending yang ditolak HR tidak lagi menunggu persetujuan:
// barisnya memakai menu status biasa (Ditolak -> Baru membukanya lagi).
const isPending = (a: InaAction | null | undefined) => a?.approvalStatus === 'pending' && a.status !== 'rejected'
const isApproved = (a: InaAction | null | undefined) => !!a && a.approvalStatus !== 'pending'
const statusSaving = ref<string | null>(null)
// Galat ubah status tampil di halaman, terpisah dari ringkasan galat formulir yang mungkin sedang terbuka (review egm)
const statusErrors = ref<{ message: string }[]>([])
const formatDateTime = (iso: string) => new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })
const todayWib = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10)
const formatDate = (d: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Belum ditentukan')

async function changeStatus(a: InaAction, status: ActionStatus) {
  if (statusSaving.value) return
  notice.value = ''
  statusErrors.value = []
  statusSaving.value = a.id
  try {
    await ina.updateAction(a.id, { status })
    notice.value = `Status "${a.title}" diubah menjadi ${STATUS_LABEL[status]}.`
    await load()
  } catch (e) {
    statusErrors.value = [{ message: fail(e) }]
  } finally {
    statusSaving.value = null
  }
}

// ---------- formulir tambah / ubah ----------
const CATEGORIES = Object.keys(CATEGORY_LABEL) as ActionCategory[]
const formOpen = ref(false)
const editing = ref<InaAction | null>(null)
const saving = ref(false)
const formErrors = ref<{ message: string; fieldId?: string }[]>([])
// detail tidak ada di daftar; dimuat terpisah. Selama belum termuat, detail tidak dikirim agar tidak terhapus.
const detailLoaded = ref(true)
const form = reactive({ title: '', detail: '', category: 'sop' as ActionCategory, subLabel: '', ownerUserId: '', sourceRef: '', dueDate: '', involvesIndividual: false, actionText: '' })
const fieldError = (fieldId: string) => formErrors.value.find((e) => e.fieldId === fieldId)?.message
// PK-U5: isian sudah disentuh HR -> saran AI yang datang belakangan tidak menimpanya
const formDirty = ref(false)
const suggesting = ref(false)
const loadedDetail = ref<string | null>(null)
// hanya akun Atasan/HR yang bisa menindaklanjuti di /ina (API: OWNER_ROLE)
// pemilik yang sudah tercatat pada tindakan yang disetujui tetap tampil walau perannya berubah (tidak terhapus diam-diam)
const ownerChoices = computed(() => (workflowOn.value
  ? owners.value.filter((o) => o.canOwn !== false || (isApproved(editing.value) && o.id === editing.value?.ownerUserId))
  : owners.value))
const ownerName = (id: string | null) => owners.value.find((o) => o.id === id)?.name ?? 'pemilik'
const formTitleText = computed(() => (isPending(editing.value) ? 'Setujui tindakan' : editing.value ? 'Ubah tindakan' : 'Tambah tindakan'))
const resend = ref<{ id: string; name: string } | null>(null)

// Paritas P5 IN-7 (K-P5-5): Ubah dan "Verifikasi lewat AI" pindah dari kolom Aksi ke formulir yang dibuka lewat klik baris.
// `?ubah=<id>` bisa dibagikan; Batal/Simpan menghapusnya; id tak dikenal dihapus dari URL. Pola sama dengan CC (K-P3-10).
const route = useRoute()
const router = useRouter()
const editTo = (row: Record<string, unknown>) => {
  // MoM final: tindakan yang sudah diselesaikan dibuka sebagai ringkasan baca-saja (?lihat), bukan formulir
  if (manage.value && workflowOn.value && isReport(row as unknown as InaAction)) return { query: { ...withoutKeys(['ubah']), lihat: String(row.id) } }
  if (manage.value) return { query: { ...withoutKeys(['lihat']), ubah: String(row.id) } }
  // PK-U5 (U-16): pemilik membuka panel Tindak lanjut untuk tindakan miliknya
  if (workflowOn.value && (row as unknown as InaAction).isMine) return { query: { ...route.query, tindak: String(row.id) } }
  return null
}
/** Query rute tanpa kunci tertentu (?ubah dan ?lihat tidak pernah terbuka bersamaan). */
function withoutKeys(keys: string[]) {
  const query = { ...route.query }
  for (const k of keys) delete query[k]
  return query
}
const isReport = (a: InaAction | null | undefined) => !!a && a.status === 'done' && !!a.completion
const formEl = ref<{ $el: HTMLElement } | null>(null)
const formTitle = ref<HTMLElement | null>(null)
// id yang sudah dicari di daftar "menyangkut individu", supaya pencarian tidak berulang
let hiddenChecked = ''
function dropUbah() {
  if (route.query.ubah === undefined) return
  const query = { ...route.query }; delete query.ubah; void router.replace({ query })
}
async function openFromQuery() {
  const id = typeof route.query.ubah === 'string' ? route.query.ubah : ''
  if (!id || !level.value) return
  // Triase P5: hanya level manage yang bisa mengubah; level lain membuang ?ubah
  if (!manage.value) { dropUbah(); return }
  const a = actions.value.find((x) => x.id === id)
  if (!a) {
    // Tindakan yang menyangkut individu tidak ada di daftar utama: cek daftar itu dulu sebelum membuang id
    if (!showHidden.value && hiddenChecked !== id) {
      hiddenChecked = id
      try {
        if ((await ina.actions(true)).data.some((x) => x.id === id)) { showHidden.value = true; await load(); return }
      } catch { /* jatuh ke dropUbah */ }
    }
    dropUbah()
    return
  }
  if (editing.value?.id !== id || !formOpen.value) {
    openForm(a)
    // Fokus ke judul formulir (tabindex -1) lalu gulir, seperti panel CC
    void nextTick(() => {
      formEl.value?.$el?.scrollIntoView?.({ block: 'nearest' })
      formTitle.value?.focus({ preventScroll: true })
    })
  }
}
watch([actions, () => route.query.ubah], ([, id], [, old]) => {
  if (id) void openFromQuery()
  else if (old && editing.value?.id === old) formOpen.value = false
})
function closeForm() { formOpen.value = false; dropUbah() }

function openForm(a?: InaAction) {
  editing.value = a ?? null
  Object.assign(form, {
    title: a?.title ?? '', detail: '', category: a?.category ?? 'sop', subLabel: a?.subLabel ?? '', ownerUserId: a?.ownerUserId ?? '',
    sourceRef: a?.sourceRef ?? '', dueDate: a?.dueDate ?? '', involvesIndividual: a?.involvesIndividual ?? false,
    actionText: a?.actionText ?? '',
  })
  // pemilik bawaan (T7) yang bukan akun Atasan/HR tidak bisa dipilih saat persetujuan
  if (isPending(a) && form.ownerUserId && !ownerChoices.value.some((o) => o.id === form.ownerUserId)) form.ownerUserId = ''
  formErrors.value = []
  formOpen.value = true
  formDirty.value = false
  resend.value = null
  detailLoaded.value = !a
  loadedDetail.value = null
  if (a) {
    ina.action(a.id).then((res) => {
      if (editing.value?.id === a.id) { form.detail = res.data.detail ?? ''; loadedDetail.value = res.data.detail ?? null; detailLoaded.value = true }
    }).catch(() => { /* detail tetap tidak dikirim */ })
    // PK-U5: saran aturan dari serah temuan diganti saran AI saat HR membuka barisnya, sekali per baris per kunjungan;
    // berikutnya hanya lewat "Minta saran ulang"
    if (isPending(a) && workflowOn.value && a.suggestion?.source !== 'ai' && !suggestedOnce.has(a.id)) {
      suggestedOnce.add(a.id)
      void requestSuggestion(a)
    }
  }
}

const suggestedOnce = new Set<string>()
async function requestSuggestion(a: InaAction) {
  if (suggesting.value) return
  suggesting.value = true
  try {
    const res = await ina.suggest(a.id)
    if (editing.value?.id !== a.id) return
    editing.value = { ...editing.value, ...res.data }
    if (!formDirty.value) Object.assign(form, { category: res.data.category, subLabel: res.data.subLabel ?? '', actionText: res.data.actionText ?? '' })
  } catch { /* saran aturan tetap dipakai */ } finally {
    suggesting.value = false
  }
}

async function submit() {
  const errs: { message: string; fieldId?: string }[] = []
  if (form.title.trim().length < 3) errs.push({ message: 'Tulis temuan atau tindakan, minimal 3 karakter.', fieldId: 'ina-judul' })
  if (form.category === 'lainnya' && !form.subLabel.trim()) errs.push({ message: 'Isi sub-label untuk kategori Lainnya.', fieldId: 'ina-sublabel' })
  const approving = isPending(editing.value) && workflowOn.value
  const approvedFlow = workflowOn.value && isApproved(editing.value)
  if ((approving || (approvedFlow && form.actionText.trim())) && form.actionText.trim().length < 3) errs.push({ message: 'Tulis tindakan yang harus dikerjakan, minimal 3 karakter.', fieldId: 'ina-tindakan' })
  if (approving && !form.ownerUserId) errs.push({ message: 'Pilih pemilik tindakan (akun Atasan atau HR).', fieldId: 'ina-pemilik' })
  // tindakan lama (B9) tanpa tenggat tetap bisa diubah; yang sudah punya tenggat tidak boleh dikosongkan
  if ((approving || (approvedFlow && editing.value?.dueDate)) && !form.dueDate) errs.push({ message: 'Isi tenggat penyelesaian.', fieldId: 'ina-tenggat' })
  else if (approving && form.dueDate < todayWib()) errs.push({ message: 'Tenggat tidak boleh sebelum hari ini.', fieldId: 'ina-tenggat' })
  formErrors.value = errs
  if (errs.length) return
  if (approving) return approve(editing.value!)
  const body: Record<string, unknown> = {
    title: form.title.trim(), category: form.category,
    subLabel: form.category === 'lainnya' ? form.subLabel.trim() : null, ownerUserId: form.ownerUserId || null,
    sourceRef: form.sourceRef.trim() || null, dueDate: form.dueDate || null, involvesIndividual: form.involvesIndividual,
  }
  if (detailLoaded.value) body.detail = form.detail.trim() || null
  if (workflowOn.value && editing.value) body.actionText = form.actionText.trim() || null
  saving.value = true
  try {
    if (editing.value) await ina.updateAction(editing.value.id, body)
    else await ina.createAction(body)
    notice.value = editing.value ? 'Tindakan diperbarui.' : 'Tindakan ditambahkan.'
    closeForm()
    await load()
  } catch (e) {
    formErrors.value = [{ message: fail(e) }]
  } finally {
    saving.value = false
  }
}

/** PK-U5: simpan ubahan judul/detail/asal/individu (bila ada), lalu setujui dan kirim ke pemilik. */
async function approve(a: InaAction) {
  saving.value = true
  try {
    const extra: Record<string, unknown> = {}
    if (form.title.trim() !== a.title) extra.title = form.title.trim()
    if ((form.sourceRef.trim() || null) !== (a.sourceRef ?? null)) extra.sourceRef = form.sourceRef.trim() || null
    if (form.involvesIndividual !== (a.involvesIndividual ?? false)) extra.involvesIndividual = form.involvesIndividual
    if (detailLoaded.value && (form.detail.trim() || null) !== loadedDetail.value) extra.detail = form.detail.trim() || null
    if (Object.keys(extra).length) await ina.updateAction(a.id, extra)
    const res = await ina.approve(a.id, {
      category: form.category, subLabel: form.category === 'lainnya' ? form.subLabel.trim() : null,
      actionText: form.actionText.trim(), dueDate: form.dueDate, ownerUserId: form.ownerUserId,
    })
    const name = res.data.ownerName ?? ownerName(form.ownerUserId)
    notice.value = res.notified
      ? `Tindakan disetujui dan dikirim ke ${name} lewat email dan pengingat di aplikasi.`
      : `Tindakan disetujui. Email ke ${name} belum terkirim; ${name} tetap melihatnya di aplikasi.`
    closeForm()
    await load()
    resend.value = res.notified ? null : { id: a.id, name }
  } catch (e) {
    formErrors.value = [{ message: fail(e) }]
  } finally {
    saving.value = false
  }
}
async function resendEmail() {
  if (!resend.value) return
  const { id, name } = resend.value
  try {
    const res = await ina.notify(id)
    notice.value = res.notified ? `Email terkirim ke ${name}.` : `Email ke ${name} masih gagal terkirim. Coba lagi nanti.`
    if (res.notified) resend.value = null
  } catch (e) {
    statusErrors.value = [{ message: fail(e) }]
  }
}
async function rejectPending(a: InaAction) {
  closeForm()
  await changeStatus(a, 'rejected')
}

// ---------- MoM final: ringkasan penyelesaian untuk HR (baca-saja) ----------
const viewTitle = ref<HTMLElement | null>(null)
const viewing = computed(() => {
  const id = typeof route.query.lihat === 'string' ? route.query.lihat : ''
  return id && manage.value && workflowOn.value ? actions.value.find((a) => a.id === id && isReport(a)) ?? null : null
})
watch(viewing, (a, old) => {
  if (!a || a.id === old?.id) return
  if (formOpen.value) formOpen.value = false
  void nextTick(() => { viewTitle.value?.scrollIntoView?.({ block: 'nearest' }); viewTitle.value?.focus({ preventScroll: true }) })
  // laporan dibuka: tandai sudah dilihat sekali, perbarui baris lokal tanpa memuat ulang daftar
  if (a.completionSeen === false) {
    ina.completionSeen(a.id).then((res) => {
      actions.value = actions.value.map((x) => (x.id === a.id ? { ...x, completionSeen: res.data.completionSeen ?? true } : x))
    }).catch(() => { /* penanda gagal: laporan tetap terlihat, pengingat tetap ada */ })
  }
})
// MoM putaran 2: unduh berkas bukti dan wawancara ulang ukur dampak dari ringkasan
const viewErrors = ref<{ message: string }[]>([])
const impactBusy = ref(false)
async function downloadEvidence(a: InaAction) {
  viewErrors.value = []
  try {
    await ina.downloadEvidence(a.id, a.completion?.evidenceFile?.name ?? 'bukti')
  } catch (e) { viewErrors.value = [{ message: fail(e) }] }
}
const canRequestImpact = (a: InaAction) => a.impactAvailable === true && (!a.impact || a.impact.status === 'abandoned')
async function requestImpact(a: InaAction) {
  if (impactBusy.value) return
  viewErrors.value = []; notice.value = ''; impactBusy.value = true
  try {
    const res = await ina.impactInterview(a.id)
    actions.value = actions.value.map((x) => (x.id === a.id ? { ...x, ...res.data } : x))
    notice.value = 'Wawancara ukur dampak dijadwalkan. Karyawan menerima undangan di halaman wawancaranya.'
  } catch (e) { viewErrors.value = [{ message: fail(e) }] } finally { impactBusy.value = false }
}
watch(viewing, () => { viewErrors.value = [] })
// ?lihat yang tidak dikenal, bukan Selesai, atau level bukan manage dibuang setelah daftar termuat
watch([actions, () => route.query.lihat, level], () => {
  if (!loading.value && route.query.lihat !== undefined && !viewing.value) dropQuery('lihat')
})
async function closeView(id?: string) {
  dropQuery('lihat')
  if (!id) return
  await nextTick()
  document.querySelector<HTMLAnchorElement>(`.ina__table a[href*="lihat=${CSS.escape(id)}"]`)?.focus()
}

// ---------- PK-U5: tindak lanjut pemilik (U-16) ----------
const followTitle = ref<HTMLElement | null>(null)
const following = computed(() => {
  const id = typeof route.query.tindak === 'string' ? route.query.tindak : ''
  return id ? actions.value.find((a) => a.id === id && a.isMine) ?? null : null
})
const followStatus = computed(() => following.value?.status ?? null)
const finishing = ref(false)
const ownerSaving = ref(false)
const ownerErrors = ref<{ message: string; fieldId?: string }[]>([])
const done = reactive({ note: '', evidenceUrl: '' })
const evidencePicked = ref<File | null>(null)
const onEvidencePick = (e: Event) => { evidencePicked.value = (e.target as HTMLInputElement).files?.[0] ?? null }
const mb = (bytes: number) => `${Math.max(1, Math.floor(bytes / (1024 * 1024)))} MB`
const ownerFieldError = (fieldId: string) => ownerErrors.value.find((e) => e.fieldId === fieldId)?.message
watch(following, (a, old) => {
  if (a && a.id !== old?.id) {
    finishing.value = false; ownerErrors.value = []; Object.assign(done, { note: '', evidenceUrl: '' }); evidencePicked.value = null
    void nextTick(() => { followTitle.value?.scrollIntoView?.({ block: 'nearest' }); followTitle.value?.focus({ preventScroll: true }) })
  }
})
// ?tindak untuk tindakan yang bukan milik pemanggil (atau sudah hilang) dihapus setelah daftar termuat
watch([actions, () => route.query.tindak], () => {
  if (!loading.value && route.query.tindak !== undefined && !following.value) dropQuery('tindak')
})
function dropQuery(key: string) {
  if (route.query[key] === undefined) return
  const query = { ...route.query }; delete query[key]; void router.replace({ query })
}
function isEvidenceUrl(v: string) {
  try {
    const u = new URL(v)
    return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password && !!u.hostname
  } catch { return false }
}
async function closeFollow(id?: string) {
  dropQuery('tindak')
  if (!id) return
  // fokus kembali ke tautan baris asal (href memuat ?tindak=<id>) setelah tabel dimuat ulang
  await nextTick()
  document.querySelector<HTMLAnchorElement>(`.ina__table a[href*="tindak=${CSS.escape(id)}"]`)?.focus()
}
async function ownerUpdate(a: InaAction, status: 'in_progress' | 'done') {
  if (ownerSaving.value) return
  if (status === 'done') {
    const errs: { message: string; fieldId?: string }[] = []
    if (done.note.trim().length < 10) errs.push({ message: 'Tulis catatan penyelesaian, minimal 10 karakter.', fieldId: 'ina-catatan' })
    const url = done.evidenceUrl.trim()
    if (evidence.on) {
      // MoM putaran 2 (spek 11.1): bukti = berkas atau tautan, salah satu wajib
      const file = evidencePicked.value
      if (file && evidence.maxBytes && file.size > evidence.maxBytes) errs.push({ message: `Berkas bukti melebihi batas ${mb(evidence.maxBytes)}.`, fieldId: 'ina-berkas' })
      else if (!file && !a.evidenceFile && !url) errs.push({ message: 'Lampirkan berkas bukti atau isi tautan bukti yang diawali https:// atau http://.', fieldId: 'ina-berkas' })
      if (url && !isEvidenceUrl(url)) errs.push({ message: 'Isi tautan bukti yang diawali https:// atau http://.', fieldId: 'ina-bukti' })
    } else if (!isEvidenceUrl(url)) errs.push({ message: 'Isi tautan bukti yang diawali https:// atau http://.', fieldId: 'ina-bukti' })
    ownerErrors.value = errs
    if (errs.length) return
  }
  ownerSaving.value = true
  notice.value = ''
  try {
    if (status === 'done' && evidence.on && evidencePicked.value) {
      // berkas hanya bisa dilampirkan saat Berjalan: tindakan Baru dimulai dulu
      if (a.status === 'new') await ina.ownerStatus(a.id, { status: 'in_progress' })
      await ina.uploadEvidence(a.id, evidencePicked.value)
    }
    await ina.ownerStatus(a.id, status === 'done' ? { status, note: done.note.trim(), evidenceUrl: done.evidenceUrl.trim() } : { status })
    notice.value = `Status "${a.title}" menjadi ${STATUS_LABEL[status]}.`
    await load()
    await closeFollow(a.id)
  } catch (e) {
    ownerErrors.value = [{ message: fail(e) }]
    // langkah awal (Mulai kerjakan, unggah berkas) mungkin sudah tersimpan: muat ulang supaya status di layar sesuai server
    if (status === 'done' && a.status === 'new') await load()
  } finally {
    ownerSaving.value = false
  }
}

// ---------- akses atasan (K1) ----------
async function toggleAccess(s: SupervisorAccess) {
  notice.value = ''
  try {
    if (s.granted) await ina.revoke(s.supervisorId)
    else await ina.grant(s.supervisorId)
    notice.value = s.granted ? `Akses ${s.name ?? s.email} dicabut.` : `Akses diberikan kepada ${s.name ?? s.email}.`
    supervisors.value = (await ina.access()).data
  } catch (e) {
    formErrors.value = [{ message: fail(e) }]
  }
}

// ---------- verifikasi AI ----------
const canVerify = (a: InaAction) => aiOn.value && !isPending(a) && !!a.ownerUserId && !a.involvesIndividual && ['new', 'in_progress'].includes(a.status)
  && !(a.lastVerification && ['assigned', 'in_progress'].includes(a.lastVerification.status))
async function assign(a: InaAction) {
  notice.value = ''
  try {
    await ina.assign(a.id, null)
    notice.value = `Verifikasi untuk "${a.title}" ditugaskan kepada ${a.ownerName ?? 'pemilik'}.`
    closeForm()
    await load()
  } catch (e) {
    formErrors.value = [{ message: fail(e) }]
  }
}
async function cancelVerification(v: Verification) {
  try {
    await ina.cancel(v.id)
    notice.value = 'Verifikasi dibatalkan.'
    await load()
  } catch (e) {
    formErrors.value = [{ message: fail(e) }]
  }
}
// ---------- versi D: tag saring pilih-satu (spek 3.2, tabel aturan tag) ----------
type FilterKey = 'all' | 'pending' | 'late' | 'noowner' | 'done'
const filter = ref<FilterKey>('all')
const FILTER_RULE: Record<FilterKey, (a: InaAction) => boolean> = {
  all: () => true,
  pending: (a) => isPending(a),
  late: (a) => !!a.overdue,
  noowner: (a) => !a.ownerUserId && !isPending(a) && ['new', 'in_progress'].includes(a.status),
  done: (a) => a.status === 'done',
}
const filterItems = computed(() => {
  const n = (k: FilterKey) => actions.value.filter(FILTER_RULE[k]).length
  const items: { key: FilterKey; label: string; count: number }[] = [{ key: 'all', label: 'Semua', count: n('all') }]
  if (workflowOn.value && n('pending')) items.push({ key: 'pending', label: 'Perlu persetujuan', count: n('pending') })
  items.push({ key: 'late', label: 'Terlambat', count: n('late') }, { key: 'noowner', label: 'Tanpa pemilik', count: n('noowner') }, { key: 'done', label: 'Selesai', count: n('done') })
  return items
})
const filterModel = computed({ get: () => filter.value, set: (k: string) => { filter.value = k as FilterKey } })
// kembali ke Semua bila tag aktif tidak lagi tampil (mis. tindakan pending terakhir disetujui)
watch(filterItems, (items) => { if (!items.some((t) => t.key === filter.value)) filter.value = 'all' })
// kembali ke Semua bila ?ubah / ?tindak menunjuk baris yang tersaring
watch([actions, () => route.query.ubah, () => route.query.tindak], () => {
  const ids = [route.query.ubah, route.query.tindak].filter((x): x is string => typeof x === 'string')
  const rule = FILTER_RULE[filter.value]
  if (ids.some((id) => actions.value.some((a) => a.id === id && !rule(a)))) filter.value = 'all'
})
const listed = computed(() => (onlyDone.value ? actions.value.filter((a) => a.status === 'done') : actions.value))
const shown = computed(() => (ringkas.value ? listed.value.filter(FILTER_RULE[filter.value]) : listed.value))
const rows = computed(() => shown.value as unknown as Record<string, unknown>[])
const filterEmpty = computed(() => ringkas.value && filter.value !== 'all' && actions.value.length > 0 && !shown.value.length)
const panelOpen = computed(() => ringkas.value && (formOpen.value || !!following.value || !!viewing.value))

const REPORTED_TONE = { done: 'success', in_progress: 'info', blocked: 'critical' } as const
</script>

<template>
  <AppShell>
    <UiBreadcrumb :items="[{ label: 'Learning Needs Analysis' }, { label: 'Improvement Needs' }]" />
    <div v-if="ringkas" class="ina__titlebar">
      <h1 class="el-h1 ina__flat">Improvement Needs</h1>
      <UiChip v-if="aiOn && !loadError" tone="review" icon="smart_toy">Dipantau Agen AI</UiChip>
      <UiToggletip v-if="kpis && !loadError && level !== 'summary'" label="Siapa yang bisa melihat?" icon="group">
        <template v-if="workflowOn">HR melihat semua tindakan. Atasan melihat tindakan miliknya, dan tindakan timnya bila diberi akses. Temuan yang menyangkut individu tidak tampil di sini.</template>
        <template v-else>HR melihat semua tindakan. Atasan melihat tindakan timnya bila diberi akses. Temuan yang menyangkut individu tidak tampil di sini.</template>
      </UiToggletip>
      <span class="ina__grow" />
      <template v-if="aiOn && !loadError">
        <UiButton v-if="manage" variant="text" size="sm" @click="toVerification">Buka wawancara AI</UiButton>
        <UiButton v-else-if="verifTo" variant="text" size="sm" :to="verifTo">Buka wawancara AI</UiButton>
      </template>
    </div>
    <h1 v-else class="el-h1">Improvement Needs</h1>
    <!-- Gap C7 25 Nov (mengganti K-P3-2): verifikasi tetap dimulai per tindakan; tombol membuka bagian/daftar verifikasi -->
    <UiAgentCard v-if="aiOn && !loadError && !ringkas" title="Verifikasi tindakan perbaikan" action="Buka wawancara AI" :to="verifTo" data-testid="ina-ai">
      AI menanyai pemilik tindakan perbaikan (atasan atau karyawan pada jabatan terkait) tentang hambatan dan status, lalu merangkum untuk HR.
      <template v-if="manage" #action><UiButton variant="tonal" size="sm" @click="toVerification">Buka wawancara AI</UiButton></template>
    </UiAgentCard>
    <p v-if="!ringkas" class="el-muted ina__lead">Masalah non-pelatihan (SOP, alat, sistem, budaya) yang berjalan bersamaan dengan Training Needs agar solusi tepat sasaran.</p>

    <!-- IN-11: tanpa akses bukan galat, jadi nada peringatan -->
    <UiNote v-if="loadError" :tone="noAccess ? 'warning' : 'critical'" data-testid="ina-galat">{{ loadError }}</UiNote>
    <p v-else-if="loading && !kpis" class="el-muted">Memuat tindakan perbaikan…</p>

    <template v-if="kpis && !loadError">
      <!-- wilayah status selalu ada di DOM supaya pembaca layar mengumumkan perubahan isinya -->
      <p class="ina__notice" role="status" data-testid="ina-info">{{ notice }}</p>
      <p v-if="resend" class="ina__row"><UiButton variant="tonal" size="sm" @click="resendEmail">Kirim ulang email</UiButton></p>
      <UiErrorSummary :errors="statusErrors" />
      <UiErrorSummary v-if="!formOpen" :errors="formErrors" />

      <div v-if="!ringkas || level === 'summary'" class="el-grid el-grid-4 ina__section" data-testid="ina-kpi">
        <UiKpiCard label="Tindakan" :value="String(kpis.total)" :note="kpis.overdue ? `${kpis.overdue} lewat tenggat` : 'total tercatat'" />
        <UiKpiCard label="Selesai" :value="String(kpis.done)" :note="manage ? 'klik status untuk ubah' : 'tindakan selesai'" />
        <UiKpiCard label="SOP / Alat / Sistem" :value="String(kpis.process)" note="perbaikan proses" />
        <UiKpiCard label="Budaya" :value="String(kpis.culture)" note="perlu dukungan manajemen" />
      </div>

      <UiNote v-if="manage && workflowOn && pendingCount && !ringkas" tone="warning" class="ina__section" data-testid="ina-menunggu">
        {{ pendingCount }} tindakan menunggu persetujuan. Klik barisnya, periksa saran AI, isi tenggat, lalu setujui agar diteruskan ke pemiliknya.
      </UiNote>

      <UiNote v-if="level === 'summary'" class="ina__section">{{ ringkas ? 'Anda melihat angka ringkasan.' : 'Anda melihat angka ringkasan. Daftar tindakan hanya untuk HR dan atasan langsung yang diberi akses oleh HR.' }}</UiNote>

      <template v-else>
        <!-- IN-6: judul di luar tabel, tombol kelola di kanannya -->
        <div class="ina__head">
          <h2 class="el-h2">{{ showHidden ? 'Tindakan yang menyangkut individu' : 'Tindakan perbaikan' }}</h2>
          <div v-if="manage" class="ina__row">
            <UiButton v-if="hiddenCount || showHidden" variant="text" size="sm" data-testid="ina-tersembunyi" @click="toggleHidden">
              {{ showHidden ? 'Kembali ke daftar utama' : `Lihat ${hiddenCount} tindakan yang menyangkut individu` }}
            </UiButton>
            <UiButton v-if="!formOpen" variant="tonal" size="sm" data-testid="ina-tambah" @click="openForm(); dropUbah()">Tambah tindakan</UiButton>
          </div>
        </div>

        <UiNote v-if="onlyDone" class="ina__section" data-testid="ina-saring-selesai">
          Menampilkan tindakan berstatus Selesai.
          <UiButton variant="text" size="sm" :to="{ query: withoutKeys(['selesai']) }">Tampilkan semua</UiButton>
        </UiNote>

        <UiFilterTags v-if="ringkas" v-model="filterModel" :items="filterItems" label="Saring tindakan" class="ina__section" />
        <div :class="['ina__wrap', { 'ina__wrap--d': ringkas }]">
        <div :class="['ina__split', { 'ina__split--open': panelOpen }]">
        <UiCard v-if="formOpen" ref="formEl" class="ina__section ina__form-card" data-testid="ina-form">
          <h2 ref="formTitle" class="el-h3" tabindex="-1">{{ formTitleText }}</h2>
          <form novalidate @submit.prevent="submit" @input="formDirty = true" @change="formDirty = true">
            <UiErrorSummary :errors="formErrors" />
            <!-- PK-U5 (U-15): saran kategori dan tindakan; HR boleh mengubahnya sebelum menyetujui -->
            <div v-if="workflowOn && isPending(editing) && editing?.suggestion" class="ina__saran" data-testid="ina-saran">
              <p class="ina__saran-head">
                <UiChip :tone="editing.suggestion.source === 'ai' ? 'review' : 'neutral'">{{ editing.suggestion.source === 'ai' ? 'Saran AI' : 'Saran otomatis' }}</UiChip>
                <span>{{ CATEGORY_LABEL[editing.suggestion.category] }}{{ editing.suggestion.subLabel ? ` · ${editing.suggestion.subLabel}` : '' }}</span>
              </p>
              <p class="el-muted">{{ editing.suggestion.reason }}</p>
              <p class="el-muted ina__notice-ai" role="status">{{ suggesting ? 'Meminta saran AI…' : '' }}</p>
              <UiButton v-if="!suggesting" variant="text" size="sm" @click="requestSuggestion(editing)">Minta saran ulang</UiButton>
            </div>
            <UiNote v-if="workflowOn && isPending(editing) && editing?.ownerUserId && !editing.ownerEligible" tone="warning" class="ina__sub">
              Pemilik bawaan ({{ editing.ownerName ?? 'atasan langsung' }}) bukan akun Atasan atau HR, jadi tidak bisa menindaklanjuti. Pilih pemilik lain.
            </UiNote>
            <div class="el-grid el-grid-2">
              <UiField id="ina-judul" v-slot="{ attrs }" label="Temuan atau tindakan" hint="Tulis masalah proses atau sistemnya, bukan nama orang.">
                <input v-bind="attrs" v-model="form.title" class="el-input" type="text" maxlength="255" />
              </UiField>
              <UiField id="ina-kategori" v-slot="{ attrs }" label="Kategori">
                <select v-bind="attrs" v-model="form.category" class="el-input">
                  <option v-for="c in CATEGORIES" :key="c" :value="c">{{ CATEGORY_LABEL[c] }}</option>
                </select>
              </UiField>
              <UiField v-if="form.category === 'lainnya'" id="ina-sublabel" v-slot="{ attrs }" label="Sub-label">
                <input v-bind="attrs" v-model="form.subLabel" class="el-input" type="text" maxlength="64" />
              </UiField>
              <UiField id="ina-pemilik" v-slot="{ attrs }" label="Pemilik" :error="fieldError('ina-pemilik')" :hint="workflowOn ? 'Bawaan: atasan langsung karyawan. Hanya akun Atasan atau HR.' : undefined">
                <select v-bind="attrs" v-model="form.ownerUserId" class="el-input">
                  <option value="">{{ workflowOn && isPending(editing) ? 'Pilih pemilik' : 'Belum ditentukan' }}</option>
                  <option v-for="o in ownerChoices" :key="o.id" :value="o.id">{{ o.name ?? 'Tanpa nama' }}{{ o.jobRoleName ? ` · ${o.jobRoleName}` : '' }}</option>
                </select>
              </UiField>
              <UiField id="ina-asal" v-slot="{ attrs }" label="Asal gap" hint="Misalnya kode kompetensi atau nama target.">
                <input v-bind="attrs" v-model="form.sourceRef" class="el-input" type="text" maxlength="255" />
              </UiField>
              <UiField id="ina-tenggat" v-slot="{ attrs }" label="Tenggat" :error="fieldError('ina-tenggat')">
                <input v-bind="attrs" v-model="form.dueDate" class="el-input" type="date" :min="workflowOn && isPending(editing) ? todayWib() : undefined" />
              </UiField>
            </div>
            <UiField v-if="workflowOn && editing" id="ina-tindakan" v-slot="{ attrs }" label="Tindakan" class="ina__sub" :error="fieldError('ina-tindakan')" hint="Langkah yang dikerjakan pemilik. Terlihat oleh pemilik dan atasan yang diberi akses.">
              <textarea v-bind="attrs" v-model="form.actionText" class="el-input" maxlength="1000" rows="3" />
            </UiField>
            <UiField id="ina-detail" v-slot="{ attrs }" label="Detail" class="ina__sub">
              <textarea v-bind="attrs" v-model="form.detail" class="el-input" maxlength="4000" :disabled="!detailLoaded" :placeholder="detailLoaded ? '' : 'Memuat detail…'" />
            </UiField>
            <label class="el-check ina__sub">
              <input v-model="form.involvesIndividual" type="checkbox" />
              <span>Menyangkut individu tertentu. Tindakan ini disembunyikan dari daftar dan hanya terlihat oleh HR.</span>
            </label>
            <!-- PK-U5: HR melihat penyelesaian oleh pemilik -->
            <div v-if="editing?.completion" class="ina__sub ina__done" data-testid="ina-penyelesaian">
              <h3 class="el-h3">Penyelesaian</h3>
              <p>{{ editing.completion.note ?? 'Diselesaikan HR tanpa catatan.' }}</p>
              <p class="el-muted">Oleh {{ editing.completion.completedByName ?? 'akun yang sudah dihapus' }}, {{ formatDateTime(editing.completion.completedAt) }} WIB</p>
              <p v-if="editing.completion.evidenceUrl">
                <a :href="editing.completion.evidenceUrl" target="_blank" rel="noopener noreferrer">Buka tautan bukti (tab baru)</a>
              </p>
            </div>
            <div class="ina__row ina__sub">
              <UiButton v-if="workflowOn && isPending(editing)" type="submit" :disabled="saving">{{ saving ? 'Menyimpan…' : 'Setujui dan kirim ke pemilik' }}</UiButton>
              <UiButton v-else type="submit" :disabled="saving">{{ saving ? 'Menyimpan…' : 'Simpan' }}</UiButton>
              <UiButton v-if="workflowOn && isPending(editing) && editing" variant="outlined" @click="rejectPending(editing)">Tolak tindakan</UiButton>
              <UiButton v-if="editing && canVerify(editing)" variant="tonal" @click="assign(editing)">Verifikasi lewat AI</UiButton>
              <UiButton variant="text" @click="closeForm">Batal</UiButton>
            </div>
          </form>
        </UiCard>

        <div class="ina__main">
        <UiDataTable
          v-model:sort="sort" :columns="columns" :rows="rows" row-key="id" class="ina__section ina__table"
          :caption="showHidden ? 'Tindakan yang menyangkut individu' : 'Tindakan perbaikan'" caption-hidden
          :empty-text="filterEmpty ? 'Tidak ada tindakan untuk saringan ini.' : showHidden ? 'Tidak ada tindakan yang menyangkut individu.' : 'Belum ada tindakan perbaikan.'"
          :row-to="editTo" row-link-key="title"
        >
          <template #cell-title="{ row }"><span class="ina__title">{{ row.title }}</span></template>
          <template #cell-category="{ row }">
            <UiChip tone="improvement" class="ina__nowrap">{{ CATEGORY_LABEL[asAction(row).category] }}{{ asAction(row).subLabel ? ` · ${asAction(row).subLabel}` : '' }}</UiChip>
          </template>
          <template #cell-ownerName="{ row }">{{ asAction(row).ownerName ?? 'Belum ditentukan' }}<div v-if="ringkas && asAction(row).ownerJobRoleName" class="el-muted ina__small">{{ asAction(row).ownerJobRoleName }}</div></template>
          <template #cell-ownerJobRoleName="{ row }">{{ asAction(row).ownerJobRoleName ?? '' }}</template>
          <template #cell-sourceRef="{ row }"><span class="ina__nowrap">{{ asAction(row).sourceRef ?? '' }}</span></template>
          <template #cell-dueDate="{ row }">
            {{ formatDate(asAction(row).dueDate) }}
            <UiChip v-if="asAction(row).overdue" tone="critical" class="ina__overdue">Lewat tenggat</UiChip>
          </template>
          <template #cell-status="{ row }">
            <UiMenu
              v-if="manage && !isPending(asAction(row)) && statusItems(asAction(row)).length" :items="statusItems(asAction(row))"
              :label="`Status ${asAction(row).title}: ${STATUS_LABEL[asAction(row).status]}. Ubah status`"
              :chip="STATUS_TONE[asAction(row).status]" :pending="statusSaving !== null"
              @select="(s) => changeStatus(asAction(row), s as ActionStatus)"
            >{{ STATUS_LABEL[asAction(row).status] }}</UiMenu>
            <UiChip v-else-if="isPending(asAction(row))" tone="review">Perlu persetujuan</UiChip>
            <UiChip v-else :tone="STATUS_TONE[asAction(row).status]">{{ STATUS_LABEL[asAction(row).status] }}</UiChip>
            <UiChip v-if="manage && asAction(row).completionSeen === false" tone="review" class="ina__overdue">Baru selesai</UiChip>
          </template>
        </UiDataTable>
        </div>

        <!-- MoM final (action item 4): HR membaca laporan penyelesaian atasan tanpa formulir ubah -->
        <UiCard v-if="viewing" class="ina__section ina__view-card" data-testid="ina-ringkasan">
          <h2 ref="viewTitle" class="el-h3" tabindex="-1">Ringkasan penyelesaian</h2>
          <dl class="ina__dl">
            <dt>Temuan</dt><dd>{{ viewing.title }}</dd>
            <dt>Kategori</dt><dd>{{ CATEGORY_LABEL[viewing.category] }}{{ viewing.subLabel ? ` · ${viewing.subLabel}` : '' }}</dd>
            <dt>Tindakan</dt><dd>{{ viewing.actionText ?? viewing.title }}</dd>
            <dt>Pemilik</dt><dd>{{ viewing.ownerName ?? 'Belum ditentukan' }}</dd>
            <dt>Tenggat</dt><dd>{{ formatDate(viewing.dueDate) }}</dd>
          </dl>
          <div v-if="viewing.completion" class="ina__sub ina__done" data-testid="ina-penyelesaian">
            <h3 class="el-h3">Penyelesaian</h3>
            <p>{{ viewing.completion.note ?? 'Diselesaikan HR tanpa catatan.' }}</p>
            <p class="el-muted">Oleh {{ viewing.completion.completedByName ?? 'akun yang sudah dihapus' }}, {{ formatDateTime(viewing.completion.completedAt) }} WIB</p>
            <p v-if="viewing.completion.evidenceUrl">
              <a :href="viewing.completion.evidenceUrl" target="_blank" rel="noopener noreferrer">Buka tautan bukti (tab baru)</a>
            </p>
            <p v-if="viewing.completion.evidenceFile">
              <UiButton variant="text" icon="download" @click="viewing && downloadEvidence(viewing)">Unduh berkas bukti ({{ viewing.completion.evidenceFile.name }})</UiButton>
            </p>
          </div>
          <UiErrorSummary :errors="viewErrors" />
          <!-- MoM putaran 2 (spek 11.2): wawancara ulang karyawan asal temuan untuk mengukur dampak -->
          <div v-if="viewing.impactAvailable" class="ina__sub">
            <h3 class="el-h3">Ukur dampak</h3>
            <p v-if="viewing.impact" class="el-muted" data-testid="ina-dampak">Wawancara ukur dampak: {{ IMPACT_LABEL[viewing.impact.status] }}</p>
            <template v-if="canRequestImpact(viewing)">
              <p class="el-muted">Karyawan asal temuan diwawancarai ulang tentang gap yang sama untuk melihat apakah masalahnya sudah berkurang.</p>
              <UiButton variant="tonal" :disabled="impactBusy" @click="viewing && requestImpact(viewing)">Wawancara ulang untuk ukur dampak</UiButton>
            </template>
          </div>
          <div class="ina__row ina__sub">
            <UiButton @click="closeView(viewing?.id)">Tutup</UiButton>
            <UiButton variant="text" :to="{ query: { ...withoutKeys(['lihat']), ubah: viewing.id } }">Ubah tindakan</UiButton>
          </div>
        </UiCard>

        <!-- PK-U5 (U-16): panel tindak lanjut pemilik -->
        <UiCard v-if="following" class="ina__section ina__follow-card" data-testid="ina-tindak">
          <h2 ref="followTitle" class="el-h3" tabindex="-1">Tindak lanjut</h2>
          <UiErrorSummary :errors="ownerErrors" />
          <dl class="ina__dl">
            <dt>Temuan</dt><dd>{{ following.title }}</dd>
            <dt>Kategori</dt><dd>{{ CATEGORY_LABEL[following.category] }}{{ following.subLabel ? ` · ${following.subLabel}` : '' }}</dd>
            <dt>Tindakan</dt><dd>{{ following.actionText ?? following.title }}</dd>
            <dt>Tenggat</dt><dd>{{ formatDate(following.dueDate) }}</dd>
            <dt>Status</dt><dd>{{ STATUS_LABEL[following.status] }}</dd>
          </dl>
          <form v-if="finishing" novalidate class="ina__sub" @submit.prevent="following && ownerUpdate(following, 'done')">
            <UiField id="ina-catatan" v-slot="{ attrs }" label="Catatan penyelesaian" hint="Apa yang sudah dikerjakan dan hasilnya." :error="ownerFieldError('ina-catatan')">
              <textarea v-bind="attrs" v-model="done.note" class="el-input" maxlength="2000" rows="3" />
            </UiField>
            <UiField v-if="evidence.on" id="ina-berkas" v-slot="{ attrs }" label="Berkas bukti (PDF atau gambar)" :hint="`Misalnya SOP baru. Paling besar ${mb(evidence.maxBytes)}. Isi berkas atau tautan bukti, salah satu.`" :error="ownerFieldError('ina-berkas')" class="ina__sub">
              <input v-bind="attrs" class="el-input" type="file" :accept="EVIDENCE_ACCEPT" @change="onEvidencePick" />
            </UiField>
            <p v-if="evidence.on && following.evidenceFile && !evidencePicked" class="el-muted">Berkas terlampir: {{ following.evidenceFile.name }}</p>
            <UiField id="ina-bukti" v-slot="{ attrs }" :label="evidence.on ? 'Tautan bukti (bila tidak melampirkan berkas)' : 'Tautan bukti'" hint="Tautan dokumen, foto, atau tiket, diawali https://" :error="ownerFieldError('ina-bukti')" class="ina__sub">
              <input v-bind="attrs" v-model="done.evidenceUrl" class="el-input" type="url" inputmode="url" autocomplete="url" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="2000" />
            </UiField>
            <div class="ina__row ina__sub">
              <UiButton type="submit" :disabled="ownerSaving">{{ ownerSaving ? 'Menyimpan…' : 'Simpan penyelesaian' }}</UiButton>
              <UiButton variant="text" @click="finishing = false; ownerErrors = []">Batal</UiButton>
            </div>
          </form>
          <div v-else class="ina__row ina__sub">
            <UiButton v-if="followStatus === 'new'" :disabled="ownerSaving" @click="following && ownerUpdate(following, 'in_progress')">Mulai kerjakan</UiButton>
            <UiButton v-if="followStatus === 'new' || followStatus === 'in_progress'" variant="tonal" @click="finishing = true">Tandai selesai</UiButton>
            <UiButton variant="text" @click="closeFollow(following?.id)">Tutup</UiButton>
          </div>
        </UiCard>
        </div>
        </div>

        <UiNote v-if="!ringkas" class="ina__section ina__access">
          <template v-if="workflowOn"><b>Akses:</b> HR melihat semua tindakan. Atasan melihat tindakan yang ditugaskan kepadanya. Bila HR memberi akses, atasan juga melihat tindakan timnya. Temuan yang menyangkut individu tidak ditampilkan di sini; hanya masalah proses dan sistem.</template>
          <template v-else><b>Akses:</b> HR melihat semua tindakan. Atasan langsung melihat tindakan timnya hanya bila HR memberinya akses. Temuan yang menyangkut individu tidak ditampilkan di sini; hanya masalah proses dan sistem.</template>
        </UiNote>

        <component :is="ringkas ? 'details' : UiCard" v-if="manage && aiOn" :class="['ina__section', { 'ina__fold': ringkas }]" data-testid="ina-verifikasi">
          <summary v-if="ringkas" id="ina-verifikasi-ai" class="el-h3">Verifikasi AI ({{ verifications.length }})</summary>
          <h2 v-else id="ina-verifikasi-ai" class="el-h3" tabindex="-1">Verifikasi AI</h2>
          <p v-if="!ringkas" class="el-muted">AI menanyakan status tindakan kepada pemiliknya lewat percakapan singkat, lalu meringkasnya untuk HR. Isi percakapan hanya bisa dibuka pemiliknya. Status tindakan tetap Anda yang memutuskan.</p>
          <UiDataTable
            v-if="verifications.length" :columns="[{ key: 'actionTitle', label: 'Tindakan' }, { key: 'ownerName', label: 'Pemilik' }, { key: 'status', label: 'Verifikasi' }, { key: 'reportedStatus', label: 'Dilaporkan pemilik' }, { key: 'summary', label: 'Ringkasan' }, { key: 'aksi', label: 'Aksi' }]"
            :rows="(verifications as unknown as Record<string, unknown>[])" row-key="id" caption="Verifikasi tindakan perbaikan" caption-hidden class="ina__sub"
          >
            <template #cell-status="{ row }">{{ VERIFICATION_LABEL[(row as unknown as Verification).status] }}</template>
            <template #cell-reportedStatus="{ row }">
              <UiStatus v-if="(row as unknown as Verification).reportedStatus" :tone="REPORTED_TONE[(row as unknown as Verification).reportedStatus!]">{{ REPORTED_LABEL[(row as unknown as Verification).reportedStatus!] }}</UiStatus>
              <span v-else class="el-muted">Belum ada</span>
            </template>
            <template #cell-summary="{ row }">{{ (row as unknown as Verification).summary ?? 'Belum ada' }}</template>
            <template #cell-aksi="{ row }">
              <UiButton v-if="['assigned', 'in_progress'].includes((row as unknown as Verification).status)" variant="text" size="sm" @click="cancelVerification(row as unknown as Verification)">Batalkan</UiButton>
            </template>
          </UiDataTable>
          <p v-else class="el-muted ina__sub">Belum ada verifikasi. Klik baris tindakan yang punya pemilik, lalu pilih "Verifikasi lewat AI".</p>
        </component>

        <component :is="ringkas ? 'details' : UiCard" v-if="manage" :class="['ina__section', { 'ina__fold': ringkas }]" data-testid="ina-akses">
          <summary v-if="ringkas" class="el-h3">Akses atasan</summary>
          <h2 v-else class="el-h3">Akses atasan</h2>
          <p v-if="ringkas" class="el-muted">Setiap perubahan tercatat di log audit.</p>
          <p v-else class="el-muted">Atasan yang diberi akses melihat tindakan milik dirinya dan bawahan langsungnya. Akses ini juga berlaku untuk daftar temuan di luar pelatihan. Setiap perubahan dicatat di log audit.</p>
          <ul v-if="supervisors.length" class="ina__list">
            <li v-for="s in supervisors" :key="s.supervisorId">
              <span><b>{{ s.name ?? s.email }}</b> <span class="el-muted">{{ s.email }}</span></span>
              <UiStatus :tone="s.granted ? 'success' : 'neutral'">{{ s.granted ? 'Punya akses' : 'Tanpa akses' }}</UiStatus>
              <UiButton :variant="s.granted ? 'outlined' : 'tonal'" size="sm" @click="toggleAccess(s)">{{ s.granted ? 'Cabut akses' : 'Beri akses' }}</UiButton>
            </li>
          </ul>
          <p v-else class="el-muted">Belum ada akun berperan Atasan.</p>
        </component>
      </template>
    </template>
  </AppShell>
</template>

<style scoped>
.ina__titlebar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-bottom: 8px; }
.ina__flat { margin: 0; }
.ina__grow { flex: 1; }
.ina__small { font-size: 12px; }
/* Versi D: formulir/tindak lanjut di kolom kanan bila lebar konten cukup (container query, bukan viewport).
   Urutan DOM sama dengan tampilan lama: formulir, tabel, tindak lanjut. */
.ina__wrap--d { container-type: inline-size; }
.ina__wrap--d :is(.ina__form-card, .ina__view-card, .ina__follow-card) :deep(.el-grid-2) { grid-template-columns: 1fr; }
@container (min-width: 880px) {
  .ina__split--open { display: grid; grid-template-columns: minmax(0, 1fr) minmax(340px, 420px); grid-template-rows: auto auto auto 1fr; gap: 0 16px; align-items: start; }
  .ina__split--open .ina__main { grid-column: 1; grid-row: 1 / span 4; min-width: 0; }
  .ina__split--open :is(.ina__form-card, .ina__view-card, .ina__follow-card) { grid-column: 2; }
}
.ina__fold { padding: 16px 20px; border: 1px solid var(--el-outline-variant); border-radius: 16px; background: var(--el-surface-card, var(--el-surface)); }
.ina__fold > summary { cursor: pointer; margin: 0; }
.ina__head { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; margin-top: 24px; }
.ina__head .el-h2 { margin: 0; }
.ina__access { font-size: 13px; }
/* IN-7: tujuh kolom muat di 1280-1440; teks kolom pendek tidak dilipat */
.ina__table :deep(td), .ina__table :deep(th) { padding-left: 12px; padding-right: 12px; }
/* Kategori dan Asal gap tidak dilipat; Pemilik, Jabatan, dan Tenggat boleh,
   chip lewat tenggat turun ke baris baru. Kelas per kolom lewat slot sel, bukan nth-child (triase P5). */
.ina__nowrap { white-space: nowrap; }
.ina__overdue { margin-top: 4px; }
.ina__title { display: inline-block; min-width: 200px; font-weight: 500; }
.ina__lead { margin: 0 0 16px; }
.ina__section { margin-top: 16px; }
.ina__sub { margin-top: 12px; }
.ina__row { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; }
.ina__notice { margin: 0 0 12px; color: var(--el-success); font-weight: 500; }
.ina__notice:empty, .ina__notice-ai:empty { margin: 0; }
.ina__saran { margin: 12px 0; padding: 12px 16px; border-radius: 12px; background: var(--el-surface-container, var(--el-surface)); border: 1px solid var(--el-outline-variant); }
.ina__saran-head { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin: 0 0 4px; }
.ina__saran p { margin: 0 0 4px; }
.ina__done p { margin: 0 0 4px; }
.ina__dl { display: grid; grid-template-columns: max-content 1fr; gap: 6px 16px; margin: 12px 0 0; }
.ina__dl dt { color: var(--el-on-surface-variant); }
.ina__dl dd { margin: 0; }
.ina__list { list-style: none; margin: 12px 0 0; padding: 0; }
.ina__list li { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; justify-content: space-between; padding: 10px 0; border-top: 1px solid var(--el-outline-variant); }
</style>
