<script setup lang="ts">
// Pengembangan modul (mockup, layar `lidev`): tujuan → rancangan materi → asesmen → tinjau dan ajukan ke SME.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { isNavigationFailure, onBeforeRouteLeave, useRoute, useRouter, type RouteLocationNormalized } from 'vue-router'
import AppShell from '@/components/AppShell.vue'
import './li.css'
import { ApiError } from '@/api/client'
import { UiAuditLine, UiBreadcrumb, UiButton, UiCard, UiChip, UiDataTable, UiDialog, UiErrorSummary, UiField, UiIcon, UiNote, UiStepper, type UiColumn } from '@/ui'
import { useSessionStore } from '@/stores/session'
import { li, type Draft } from './api'
import { DRAFT_LABEL, KIND_LABEL, LEVEL_LABEL } from './labels'

const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const draft = ref<Draft | null>(null)
const error = ref('')
const notice = ref('')
const busy = ref(false)
const step = ref('tujuan')
const reviewerName = ref('')
const reviewNote = ref('')
// P-D LI-29/LI-31: target dialog Ubah (lihat openEdit/applyEdit di bawah)
type EditTarget = 'objective' | 'session' | 'assessment'
const editing = ref<{ what: EditTarget; index: number; text: string; submittedEmpty?: boolean } | null>(null)
const STEPS = [{ key: 'tujuan', label: 'Tujuan pembelajaran' }, { key: 'materi', label: 'Rancangan materi' }, { key: 'asesmen', label: 'Asesmen' }, { key: 'ajukan', label: 'Tinjau dan ajukan' }]
// LI-33: label tombol lanjut menyebut langkah berikutnya (mockup)
const NEXT_LABEL: Record<string, string> = { tujuan: 'Lanjut: rancang materi', materi: 'Lanjut: asesmen', asesmen: 'Lanjut: tinjau dan ajukan' }
// K-P6-5: "Simpan perubahan" ada di menu sekunder, jadi perubahan disimpan otomatis saat pindah langkah dan saat
// meninggalkan layar (tanpa dialog). Bila simpan gagal, langkah/rute tidak berpindah dan galat tampil.
// Review 24 Nov: selama simpan berjalan klik berikutnya diabaikan (klik ganda tidak melompati langkah).
async function go(d: number) {
  if (busy.value) return
  if (dirty.value && !(await save(AUTO_SAVED))) return
  step.value = STEPS[STEPS.findIndex((s) => s.key === step.value) + d]!.key
}
const AUTO_SAVED = 'Perubahan disimpan otomatis.'
const content = (d: Draft) => JSON.stringify({ objectives: d.objectives, sessions: d.sessions, assessments: d.assessments })
const saved = ref('')
const dirty = computed(() => !!draft.value && editable.value && content(draft.value) !== saved.value)
// P9 CD-1: keluar, sesi habis, atau tujuan rute publik (login) tidak menyimpan dan tidak pernah ditahan;
// simpan yang gagal karena sesi berakhir (401) juga tidak menahan navigasi ke login.
// Review 24 Nov: simpan gagal (bukan 401) menawarkan "Tinggalkan tanpa menyimpan?" supaya layar tidak terkunci.
// Simpan yang sedang berjalan (mis. dari Lanjut) ditunggu, bukan digandakan; hanya navigasi terakhir yang membuka dialog.
// Navigasi Back/Forward peramban diulang dengan router.go(delta) supaya riwayat tidak mendapat entri ganda.
const leaveTarget = ref<RouteLocationNormalized | null>(null)
const leaveError = ref('')
// selama penjaga keluar bekerja atau dialog terbuka, ringkasan galat tidak ditampilkan (tidak diumumkan dua kali)
const guarding = ref(false)
let discard = false
let leaveSeq = 0
let leaveDelta: number | null = null
let popNav: { to: string; delta: number } | null = null
const stopListen = router.options.history.listen((to, _from, info) => { popNav = { to, delta: info.delta } })
onBeforeUnmount(stopListen)
onBeforeRouteLeave(async (to) => {
  editing.value = null // P-D: teks dialog Ubah yang belum diterapkan dibuang; tidak ada dua modal bertumpuk
  const delta = popNav && popNav.to === to.fullPath ? popNav.delta : null
  popNav = null
  if (discard || !session.isAuthenticated || to.meta.public) return true
  if (!inflight && !dirty.value) return true
  const seq = ++leaveSeq
  guarding.value = true
  try {
    let ok = inflight ? await inflight : true
    if (seq !== leaveSeq) return false // navigasi lain sudah menggantikan yang ini
    if (dirty.value) ok = await save(AUTO_SAVED)
    if (seq !== leaveSeq) return false
    if (ok || !session.isAuthenticated) return true
    leaveTarget.value = to
    leaveDelta = delta
    leaveError.value = error.value
    return false
  } finally { if (!leaveTarget.value) guarding.value = false }
})
function stay() { leaveTarget.value = null; guarding.value = false }
async function leaveWithoutSaving() {
  const to = leaveTarget.value
  if (!to) return
  discard = true
  leaveTarget.value = null
  if (leaveDelta) { router.go(leaveDelta); return }
  // router.push tidak menolak saat navigasi dibatalkan; hasilnya NavigationFailure
  const failure = await router.push(to.fullPath)
  if (isNavigationFailure(failure)) { discard = false; guarding.value = false }
}
// menutup tab atau memuat ulang: hanya peringatan bawaan peramban
const onUnload = (e: BeforeUnloadEvent) => { if (dirty.value) e.preventDefault() }
onMounted(() => window.addEventListener('beforeunload', onUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', onUnload))

onMounted(async () => {
  try {
    draft.value = (await li.draft(String(route.params.id))).data
    saved.value = content(draft.value)
  } catch (e) { error.value = e instanceof ApiError ? e.message : 'Draf tidak bisa dimuat' }
})

// sama dengan aturan server: tujuan terukur bila memuat angka kriteria
const measurable = (t: string) => /\d/.test(t)
const editable = computed(() => !!draft.value && ['draft', 'returned'].includes(draft.value.status))
const vague = computed(() => (draft.value?.objectives ?? []).filter((o) => !measurable(o.text)).length)
const statusTone = computed(() => (draft.value?.status === 'approved' ? 'success' : draft.value?.status === 'returned' ? 'review' : 'training'))
// LI-32: kalimat mockup saat terpenuhi, kalimat kekurangan saat belum
const checks = computed(() => {
  const d = draft.value
  if (!d) return []
  const n = d.objectives.length - vague.value
  return [
    vague.value === 0
      ? { ok: true, text: `Seluruh tujuan pembelajaran terukur (${n} dari ${d.objectives.length}).` }
      : { ok: false, text: `Belum semua tujuan pembelajaran terukur (${n} dari ${d.objectives.length}).` },
    d.sessions.length ? { ok: true, text: 'Setiap sesi materi terhubung ke tujuan yang jelas.' } : { ok: false, text: 'Belum ada sesi materi.' },
    d.assessments.length ? { ok: true, text: 'Setiap tujuan memiliki instrumen asesmen dan kriteria lulus.' } : { ok: false, text: 'Belum ada instrumen asesmen.' },
  ]
})

// Tindakan yang sedang berjalan; penjaga keluar menunggunya alih-alih memulai PUT kedua. Return true bila berhasil.
let inflight: Promise<boolean> | null = null
function act(fn: () => Promise<{ data: Draft }>, done: string): Promise<boolean> {
  busy.value = true; error.value = ''; notice.value = ''
  const run = (async () => {
    try {
      draft.value = { ...draft.value!, ...(await fn()).data }
      saved.value = content(draft.value)
      notice.value = done
      return true
    } catch (e) { error.value = e instanceof ApiError ? e.message : 'Tindakan gagal'; return false } finally { busy.value = false }
  })()
  inflight = run
  return run.finally(() => { if (inflight === run) inflight = null })
}
const save = (done = 'Perubahan disimpan.') => act(() => li.saveDraft(draft.value!.id, { objectives: draft.value!.objectives, sessions: draft.value!.sessions, assessments: draft.value!.assessments }), done)
const confirmDelete = ref(false)
// N1: cakupan asesmen "n dari m tujuan" (m = tujuan bertipe sama)
function coverage(a: Draft['assessments'][number]) {
  const total = draft.value?.objectives.filter((o) => o.kind === a.kind).length ?? 0
  return total ? `${a.objectives} dari ${total} tujuan tercakup` : `${a.objectives} tujuan tercakup`
}
async function submit() {
  if (await save()) await act(() => li.submitDraft(draft.value!.id), 'Draf diajukan untuk tinjauan SME.')
}
async function remove() {
  busy.value = true; error.value = ''
  try {
    await li.deleteDraft(draft.value!.id)
    saved.value = content(draft.value!) // draf sudah dihapus: jangan simpan otomatis saat keluar
    await router.push({ name: 'req' })
  }
  catch (e) { error.value = e instanceof ApiError ? e.message : 'Draf tidak bisa dihapus' } finally { busy.value = false }
}
// P-D LI-29/LI-31: langkah 1–3 dibaca seperti mockup; teks disunting satu per satu di dialog. "Terapkan" hanya mengubah
// draf di layar (tujuan tanpa angka tetap ditulis dan tampil "Belum terukur", tombol kirim ke SME terkunci); penyimpanan
// tetap lewat simpan otomatis saat pindah langkah atau keluar (K-P6-5) dan menu Kelola draf.
const OBJ_TONE = { K: 'training', S: 'improvement', A: 'review' } as const
const OBJ_COLUMNS: UiColumn[] = [
  { key: 'kind', label: 'Tipe' }, { key: 'item', label: 'Butir KSA (Tool 2)' }, { key: 'text', label: 'Tujuan pembelajaran terukur' },
  { key: 'assessment', label: 'Asesmen' }, { key: 'status', label: 'Status' },
]
const objRows = computed(() => (draft.value?.objectives ?? []).map((o, i) => ({ ...o, index: i, n: i + 1, status: measurable(o.text) })))
// Satu peta per jenis yang disunting (judul dialog, label field, baca dan tulis teks); n mulai 1
const EDIT: Record<EditTarget, { title: (d: Draft, i: number) => string; label: (d: Draft, i: number) => string; get: (d: Draft, i: number) => string; set: (d: Draft, i: number, v: string) => void }> = {
  objective: { title: (_d, i) => `Ubah tujuan terukur ${i + 1}`, label: (_d, i) => `Tujuan terukur ${i + 1}`, get: (d, i) => d.objectives[i]!.text, set: (d, i, v) => { d.objectives[i]!.text = v } },
  session: { title: (_d, i) => `Ubah isi sesi ${i + 1}`, label: (_d, i) => `Isi sesi ${i + 1}`, get: (d, i) => d.sessions[i]!.detail, set: (d, i, v) => { d.sessions[i]!.detail = v } },
  assessment: {
    title: (d, i) => `Ubah instrumen ${d.assessments[i]!.title}`, label: (d, i) => `Instrumen dan kriteria lulus ${d.assessments[i]!.title}`,
    get: (d, i) => d.assessments[i]!.detail, set: (d, i, v) => { d.assessments[i]!.detail = v },
  },
}
const editTitle = computed(() => (editing.value && draft.value ? EDIT[editing.value.what].title(draft.value, editing.value.index) : ''))
const editLabel = computed(() => (editing.value && draft.value ? EDIT[editing.value.what].label(draft.value, editing.value.index) : ''))
// Galat hanya untuk teks kosong (Terapkan ditolak). Tujuan tanpa angka = peringatan lewat petunjuk field (tanpa
// aria-invalid), karena tetap boleh diterapkan; draf baru terkunci saat diajukan ke SME.
const editError = computed(() => (editing.value?.submittedEmpty && !editing.value.text.trim() ? 'Isi teks lebih dulu' : undefined))
const editHint = computed(() => (editing.value?.what === 'objective' && !measurable(editing.value.text) ? 'Belum terukur. Tambahkan kriteria ukur berupa angka.' : undefined))
function openEdit(what: EditTarget, index: number) {
  editing.value = { what, index, text: EDIT[what].get(draft.value!, index) }
}
function applyEdit() {
  const e = editing.value
  if (!e || !draft.value || busy.value) return
  if (!e.text.trim()) { e.submittedEmpty = true; return }
  EDIT[e.what].set(draft.value, e.index, e.text.trim())
  editing.value = null
}
const review = (decision: 'approved' | 'returned') => act(
  () => li.reviewDraft(draft.value!.id, { decision, note: reviewNote.value, reviewerName: reviewerName.value }),
  decision === 'approved' ? 'Persetujuan SME dicatat.' : 'Draf dikembalikan untuk diperbaiki.',
)
</script>

<template>
  <AppShell>
    <UiBreadcrumb :items="[{ label: 'Permintaan & pengembangan', to: { name: 'req' } }, { label: 'Pengembangan modul' }]" />
    <UiErrorSummary v-if="error && !guarding" :errors="[{ message: error }]" />
    <UiNote v-if="notice" tone="success" data-testid="info">{{ notice }}</UiNote>

    <template v-if="draft">
      <p class="li-chips li-chips--tight">
        <UiChip class="el-mono">{{ draft.moduleCode }}</UiChip><UiChip tone="training">{{ LEVEL_LABEL[draft.moduleLevel] }}</UiChip><UiChip>{{ draft.moduleStream ?? 'Tanpa rumpun' }}</UiChip>
        <UiChip :tone="statusTone" data-testid="status-draf">{{ DRAFT_LABEL[draft.status] }}</UiChip>
      </p>
      <h1 class="el-h1">{{ draft.moduleName }}</h1>
      <!-- P8 R8 (PK-3, LI-28): kalimat mockup dengan subjek jujur; draf dibuat templat (generatedBy template), bukan agen AI -->
      <p class="el-muted">Templat ELGOS menyusun draf dari tujuan pembelajaran di DACUM Tool 1 (job function) dan Tool 2 (KSA), dengan prinsip instructional design. Anda meninjau tiap tahap sebelum lanjut.</p>
      <UiNote v-if="draft.status === 'returned' && draft.reviewNote" tone="warning">Catatan {{ draft.reviewerName ?? 'SME' }}: {{ draft.reviewNote }}</UiNote>

      <!-- LI-27: stepper vertikal + catatan pendekatan di kartu kiri 240px, konten di kanan -->
      <div class="li-dev li-gap">
        <UiCard tonal data-testid="draf-langkah">
          <UiStepper :steps="STEPS" :current="step" label="Tahap pengembangan modul" />
          <p class="el-muted li-dev__note">Pendekatan: backward design (tujuan → asesmen → aktivitas), kata kerja operasional Bloom, dan urutan peristiwa belajar Gagné.</p>
        </UiCard>

        <UiCard data-testid="draf-konten">
          <template v-if="step === 'tujuan'">
            <h2 class="el-h2">Tujuan pembelajaran</h2>
            <UiNote class="li-dev__block"><b>Tujuan umum modul (DACUM):</b> {{ draft.moduleObjective || 'Belum diisi.' }}</UiNote>
            <UiNote :tone="vague ? 'warning' : 'success'" class="li-dev__block">
              <b>{{ draft.objectives.length - vague }} dari {{ draft.objectives.length }} tujuan terukur.</b>
              {{ vague ? 'Setiap tujuan perlu kata kerja operasional, kondisi, dan kriteria ukur berupa angka.' : 'Setiap tujuan KSA memiliki kata kerja operasional, kondisi, dan kriteria ukur.' }}
            </UiNote>
            <UiDataTable :columns="OBJ_COLUMNS" :rows="objRows" row-key="index" caption="Tujuan pembelajaran terukur" caption-hidden class="li-dev__block">
              <template #cell-kind="{ row }"><UiChip :tone="OBJ_TONE[row.kind as keyof typeof OBJ_TONE]">{{ KIND_LABEL[row.kind as keyof typeof KIND_LABEL] }}</UiChip></template>
              <template #cell-assessment="{ row }"><span class="el-muted">{{ row.assessment || '–' }}</span></template>
              <template #cell-status="{ row }">
                <span class="li-cell-actions">
                  <UiChip :tone="row.status ? 'success' : 'review'">{{ row.status ? 'Terukur' : 'Belum terukur' }}</UiChip>
                  <UiButton v-if="editable" variant="text" size="sm" :aria-label="`Ubah tujuan ${row.n}`" :disabled="busy" @click="openEdit('objective', row.index as number)">Ubah</UiButton>
                </span>
              </template>
            </UiDataTable>
          </template>

          <template v-else-if="step === 'materi'">
            <h2 class="el-h2">Rancangan materi</h2>
            <p class="el-muted">Urutan sesi disusun mundur dari tujuan dan asesmen, sehingga setiap aktivitas melayani tujuan yang terukur.</p>
            <div v-for="(s, i) in draft.sessions" :key="i" class="li-mod">
              <p class="li-mod__head"><b>{{ i + 1 }}. {{ s.title }}</b><UiChip>{{ s.covers }}</UiChip></p>
              <p class="el-muted li-mod__text">{{ s.detail }}</p>
              <UiButton v-if="editable" variant="text" size="sm" :aria-label="`Ubah sesi ${i + 1}`" :disabled="busy" @click="openEdit('session', i)">Ubah</UiButton>
            </div>
          </template>

          <template v-else-if="step === 'asesmen'">
            <h2 class="el-h2">Asesmen</h2>
            <p class="el-muted">Setiap tujuan memiliki instrumen dan kriteria lulus yang jelas.</p>
            <div v-for="(a, i) in draft.assessments" :key="i" class="li-mod">
              <p class="li-mod__head"><b>{{ a.title }}</b><UiChip tone="success">{{ coverage(a) }}</UiChip></p>
              <p class="el-muted li-mod__text">{{ a.detail }}</p>
              <UiButton v-if="editable" variant="text" size="sm" :aria-label="`Ubah asesmen ${a.title}`" :disabled="busy" @click="openEdit('assessment', i)">Ubah</UiButton>
            </div>
          </template>

          <template v-else>
            <h2 class="el-h2">Tinjau dan ajukan</h2>
            <ul class="li-checks">
              <li v-for="c in checks" :key="c.text" :class="c.ok ? 'is-ok' : 'is-warn'">
                <UiIcon :name="c.ok ? 'check_circle' : 'warning'" :size="20" /><span>{{ c.text }}</span>
              </li>
            </ul>
            <UiNote v-if="draft.status === 'approved'" tone="success" class="li-gap">Rancangan disetujui {{ draft.reviewerName ?? 'SME' }}. Modul menjadi tersedia setelah course-nya dipasang dan ditautkan di katalog.</UiNote>
            <section v-if="draft.status === 'sme_review'" class="li-gap" aria-label="Catat keputusan SME">
              <h3 class="el-h3">Catat keputusan SME</h3>
              <p class="el-muted li-small">Tinjauan dilakukan SME di luar ELGOS. HR mencatat hasilnya di sini dengan nama peninjau.</p>
              <UiField id="nama-sme" v-slot="{ attrs }" label="Nama SME yang meninjau"><input v-bind="attrs" v-model="reviewerName" class="el-input" type="text"></UiField>
              <UiField id="catatan-sme" v-slot="{ attrs }" label="Catatan" hint="Wajib diisi bila draf dikembalikan"><textarea v-bind="attrs" v-model="reviewNote" class="el-input" rows="2" /></UiField>
              <div class="li-actions">
                <UiButton :disabled="busy || !reviewerName.trim()" @click="review('approved')">Catat: disetujui SME</UiButton>
                <UiButton variant="outlined" :disabled="busy || !reviewerName.trim() || !reviewNote.trim()" @click="review('returned')">Catat: dikembalikan</UiButton>
              </div>
            </section>
          </template>

          <div class="li-actions">
            <UiButton v-if="step !== 'tujuan'" variant="outlined" :disabled="busy" @click="go(-1)">Kembali</UiButton>
            <UiButton v-if="step !== 'ajukan'" :disabled="busy" @click="go(1)">{{ NEXT_LABEL[step] }}</UiButton>
            <template v-else>
              <UiButton v-if="editable" :disabled="busy || vague > 0" @click="submit">Kirim ke SME untuk tinjauan</UiButton>
              <UiButton variant="tonal" :to="{ name: 'req' }">Ke daftar permintaan</UiButton>
            </template>
          </div>
          <!-- LI-33: Simpan dan Hapus tidak ada di mockup; dipindah ke menu sekunder supaya tata letak tetap 1:1 -->
          <details v-if="editable" class="li-more">
            <summary>Kelola draf</summary>
            <div class="li-actions">
              <UiButton variant="outlined" size="sm" :disabled="busy || !dirty" @click="save()">Simpan perubahan</UiButton>
              <UiButton v-if="!confirmDelete" variant="text" size="sm" :disabled="busy" @click="confirmDelete = true">Hapus draf</UiButton>
            </div>
            <div v-if="confirmDelete" class="li-row li-confirm" role="group" aria-label="Konfirmasi hapus draf">
              <span>Yakin hapus draf ini? Draf yang dihapus tidak bisa dikembalikan.</span>
              <span class="li-chips">
                <UiButton size="sm" :disabled="busy" @click="remove">Ya, hapus</UiButton>
                <UiButton variant="text" size="sm" :disabled="busy" @click="confirmDelete = false">Batal</UiButton>
              </span>
            </div>
          </details>
          <UiAuditLine class="li-gap" :items="['Templat ELGOS', 'sumber: DACUM Tool 1 dan Tool 2', 'draf perlu persetujuan SME sebelum dipakai']" />
        </UiCard>
      </div>
    </template>
    <UiDialog :open="!!editing" :title="editTitle" @close="editing = null">
      <form v-if="editing" novalidate @submit.prevent="applyEdit">
        <UiField id="draf-ubah" v-slot="{ attrs }" :label="editLabel" :hint="editHint" :error="editError">
          <textarea v-bind="attrs" v-model="editing.text" class="el-input" rows="4" />
        </UiField>
        <div class="li-actions">
          <UiButton variant="outlined" type="button" @click="editing = null">Batal</UiButton>
          <UiButton type="submit" :disabled="busy">Terapkan</UiButton>
        </div>
      </form>
    </UiDialog>
    <UiDialog :open="!!leaveTarget" title="Tinggalkan tanpa menyimpan?" @close="stay">
      <p>Perubahan pada draf gagal disimpan. Bila Anda meninggalkan layar ini, perubahan tersebut hilang.</p>
      <UiNote tone="critical" class="li-dev__block">{{ leaveError }}</UiNote>
      <div class="li-actions">
        <UiButton variant="outlined" @click="stay">Tetap di sini</UiButton>
        <UiButton @click="leaveWithoutSaving">Tinggalkan tanpa menyimpan</UiButton>
      </div>
    </UiDialog>
  </AppShell>
</template>

<style>
.li-dev { display: grid; grid-template-columns: 240px minmax(0, 1fr); gap: 16px; align-items: start; }
@media (max-width: 900px) { .li-dev { grid-template-columns: minmax(0, 1fr); } }
.li-dev__note { font-size: 12px; margin: 12px 0 0; }
.li-dev__block { margin-bottom: 12px; }
.li-mod { border: 1px solid var(--el-outline-variant); border-radius: 12px; padding: 12px 14px; margin-bottom: 8px; background: var(--el-surface-card); }
.li-mod__head { display: flex; justify-content: space-between; gap: 12px; align-items: center; margin: 0; }
.li-mod__text { margin: 4px 0 0; }
.li-cell-actions { display: inline-flex; gap: 4px; align-items: center; flex-wrap: wrap; }
.li-checks { list-style: none; margin: 0; padding: 0; }
.li-checks li { display: flex; gap: 12px; align-items: center; padding: 8px 0; border-bottom: 1px solid var(--el-outline-variant); }
.li-checks .is-ok .el-icon { color: var(--el-success); }
.li-checks .is-warn .el-icon { color: var(--el-warning); }
.li-more { margin-top: 12px; }
.li-confirm { margin-top: 12px; padding: 12px 16px; border-radius: 12px; background: var(--el-critical-container); color: var(--el-on-critical-container); }
.li-more summary { cursor: pointer; color: var(--el-primary); font-weight: 500; font-size: 14px; }
</style>
