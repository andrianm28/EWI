<script setup lang="ts">
// RV-3.17: HR mengoreksi atau menghapus satu hasil asesmen (docs/designs/rv-3-17-koreksi-data.md bagian 7.7).
// Halaman sendiri, bukan tombol di kartu rencana pegawai: hasil yang salah orang bisa jatuh ke akun tanpa kamus jabatan.
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppShell from '@/components/AppShell.vue'
import { ASSESSMENT_SOURCE_LABEL } from '@/api/lna'
import { UiBreadcrumb, UiButton, UiChip, UiDataTable, UiDialog, UiErrorSummary, UiField, UiNote, UiStatus, type UiColumn } from '@/ui'
import { todayIso } from '../b10-core-competencies/due'
import { focusIfLost } from '../b10-core-competencies/focus'
import { tanggal } from '../b15-lim/labels'
import { DELETE_REASONS, dnaApi, type AssessedPerson, type Assessment, type AssessmentPerson, type AssessmentValue, type DeleteReason } from './api'

const route = useRoute()
const router = useRouter()
/** Karyawan terpilih ada di alamat, jadi tetap terpilih sesudah muat ulang. */
const userId = computed(() => (typeof route.query.karyawan === 'string' ? route.query.karyawan : ''))
const picked = ref('')
const pickError = ref('')
const people = ref<AssessedPerson[]>([])
const noPeople = ref(false)
const detail = ref<{ person: AssessmentPerson; assessments: Assessment[] } | null>(null)
const error = ref('')
const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Terjadi kesalahan')

async function run(fn: () => Promise<unknown>) {
  error.value = ''
  try { await fn() } catch (e) { error.value = messageOf(e) }
}
async function loadPeople() {
  people.value = await dnaApi.assessedPeople()
  noPeople.value = !people.value.length
}
async function loadDetail() {
  const id = userId.value
  if (!id) return
  const data = await dnaApi.assessments(id)
  // jawaban yang tiba belakangan tidak menimpa karyawan yang dipilih sesudahnya
  if (id === userId.value) detail.value = data
}
onMounted(() => run(loadPeople))

const personTo = (id: string) => ({ name: 'dna-asesmen', query: { karyawan: id } })
function show() {
  if (!picked.value) {
    pickError.value = 'Pilih karyawan dulu'
    document.getElementById('koreksi-karyawan')?.focus()
  } else if (picked.value === userId.value) void run(loadDetail) // alamatnya tidak berubah, jadi dimuat ulang di sini
  else void router.push(personTo(picked.value))
}
watch(picked, () => { pickError.value = '' })
const nameOf = (p: AssessmentPerson) => p.name ?? '(tanpa nama)'
const future = computed(() => people.value.filter((p) => p.futureCount > 0))
/** Karyawan terpilih selalu ada di pilihan, juga bila belum punya hasil atau hasil terakhirnya baru dihapus. */
const options = computed<(AssessmentPerson & Partial<AssessedPerson>)[]>(() => {
  const p = detail.value?.person
  return p && !people.value.some((x) => x.id === p.id) ? [p, ...people.value] : people.value
})
const optionLabel = (p: AssessmentPerson & Partial<AssessedPerson>) =>
  [nameOf(p), p.employeeId, p.jobRoleName, p.disabled && 'nonaktif'].filter(Boolean).join(' · ')

const COLUMNS: UiColumn[] = [
  { key: 'competency', label: 'Kompetensi', sortable: true, sortValue: (r) => (r as unknown as Assessment).competency.name },
  { key: 'score', label: 'Skor', sortable: true, align: 'right', mono: true },
  { key: 'assessedOn', label: 'Tanggal', sortable: true },
  { key: 'source', label: 'Asal' }, { key: 'tags', label: 'Keterangan' }, { key: 'actions', label: 'Tindakan' },
]
const positionOf = (a: Assessment) => [a.competency.code, a.competency.jobRoleName ?? 'Semua jabatan', a.competency.careerLevelName].filter(Boolean).join(' · ')
const valueText = (v: AssessmentValue) => `skor ${v.score} tanggal ${tanggal(v.assessedOn)}`

const open = ref<{ kind: 'edit' | 'delete'; row: Assessment } | null>(null)
const form = reactive({ score: 0, assessedOn: '', reason: '' as DeleteReason | '' })
const formErrors = ref<{ message: string; fieldId?: string }[]>([])
const fieldError = (fieldId: string) => formErrors.value.find((e) => e.fieldId === fieldId)?.message
const busy = ref(false)
const listTitle = ref<HTMLElement | null>(null)
/** Perubahan yang disimpan selama halaman ini terbuka: dibacakan pembaca layar dan tetap terlihat. */
const changes = ref<string[]>([])
watch(form, () => { formErrors.value = [] })
// dialog ikut ditutup: tombol Kembali bisa mengganti karyawan selagi dialog terbuka
watch(userId, (id) => { picked.value = id; detail.value = null; open.value = null; run(loadDetail) }, { immediate: true })

function start(kind: 'edit' | 'delete', row: Assessment) {
  Object.assign(form, { score: row.score, assessedOn: row.assessedOn, reason: '' })
  formErrors.value = []
  open.value = { kind, row }
}
function dismiss() { if (!busy.value) open.value = null }

/**
 * Dialog baru ditutup setelah daftar dimuat ulang: barisnya bisa pindah urutan, dan <dialog> mengembalikan fokus ke tombol
 * baris itu di tempat barunya. Perubahan diumumkan sesudah dialog tertutup, karena latar dialog tidak dibaca pembaca layar.
 * Tombol Kembali bisa menutup dialog ini selagi menunggu; dialog yang dibuka sesudahnya dibiarkan, dan galatnya tampil di halaman.
 */
async function submit(send: () => Promise<unknown>, subject: string, outcome: string) {
  const dialog = open.value
  formErrors.value = []
  busy.value = true
  try {
    await send()
    await run(() => Promise.all([loadPeople(), loadDetail()]))
    if (open.value === dialog) open.value = null
    await nextTick()
    await focusIfLost(() => listTitle.value)
    changes.value.push(`${subject}: ${outcome}`)
  } catch (e) {
    if (open.value === dialog) formErrors.value = [{ message: messageOf(e) }]
    else error.value = `${subject}: ${messageOf(e)}`
  } finally { busy.value = false }
}
const subjectOf = (a: Assessment, who: AssessmentPerson) => `${nameOf(who)}, ${a.competency.name}`
function saveEdit(a: Assessment, who: AssessmentPerson) {
  const from = { score: a.score, assessedOn: a.assessedOn }
  const to = { score: form.score, assessedOn: form.assessedOn }
  if (!to.assessedOn) { formErrors.value = [{ message: 'Isi tanggal asesmen', fieldId: 'koreksi-tanggal' }]; return }
  void submit(() => dnaApi.correctAssessment(a.id, from, to), subjectOf(a, who), `${valueText(from)} menjadi ${valueText(to)}.`)
}
function remove(a: Assessment, who: AssessmentPerson) {
  const from = { score: a.score, assessedOn: a.assessedOn }
  const { reason } = form
  if (!reason) { formErrors.value = [{ message: 'Pilih alasan', fieldId: 'hapus-alasan-wrong_employee' }]; return }
  void submit(() => dnaApi.deleteAssessment(a.id, from, reason), subjectOf(a, who), `${valueText(from)} dihapus.`)
}
</script>

<template>
  <AppShell>
    <UiBreadcrumb :items="[{ label: 'Learning Needs Analysis' }, { label: 'Developmental Needs', to: { name: 'dna' } }, { label: 'Koreksi hasil asesmen' }]" />
    <h1 class="el-h1">Koreksi hasil asesmen</h1>
    <p class="el-muted ak-sub">Betulkan skor atau tanggal yang salah. Setiap perubahan tercatat di audit.</p>
    <UiErrorSummary :errors="error ? [{ message: error }] : []" />

    <UiNote v-if="future.length" tone="warning">
      Hasil bertanggal di masa depan selalu dihitung sebagai yang terbaru. Koreksi hasil milik
      <template v-for="(p, i) in future" :key="p.id">{{ i ? ', ' : '' }}<RouterLink :to="personTo(p.id)" class="ak-link">{{ nameOf(p) }}</RouterLink></template>.
    </UiNote>

    <!-- Tombol, bukan langsung saat pilihan berubah: tiap daftar yang dibuka tercatat sebagai baca data individu -->
    <form class="ak-pick" @submit.prevent="show">
      <UiField id="koreksi-karyawan" v-slot="{ attrs }" label="Karyawan" :hint="noPeople ? 'Belum ada karyawan yang punya hasil asesmen.' : undefined" :error="pickError">
        <select v-bind="attrs" v-model="picked" class="el-input">
          <option value="" disabled>Pilih karyawan</option>
          <option v-for="p in options" :key="p.id" :value="p.id">{{ optionLabel(p) }}</option>
        </select>
      </UiField>
      <UiButton type="submit" variant="tonal">Tampilkan</UiButton>
    </form>

    <div role="log" aria-label="Perubahan yang baru disimpan" class="ak-log">
      <p v-for="(c, i) in changes" :key="i"><UiStatus tone="success">{{ c }}</UiStatus></p>
    </div>

    <template v-if="detail">
      <h2 ref="listTitle" class="el-h2" tabindex="-1">Hasil asesmen {{ nameOf(detail.person) }}</h2>
      <UiDataTable :columns="COLUMNS" :rows="detail.assessments" row-key="id" :caption="`Hasil asesmen ${nameOf(detail.person)}`" caption-hidden empty-text="Belum ada hasil asesmen.">
        <template #cell-competency="{ row }"><span class="ak-strong">{{ row.competency.name }}</span><span class="el-muted ak-small">{{ positionOf(row) }}</span></template>
        <template #cell-assessedOn="{ row }"><span class="ak-nowrap">{{ tanggal(row.assessedOn) }}</span></template>
        <template #cell-source="{ row }"><span class="ak-source">{{ ASSESSMENT_SOURCE_LABEL[row.source] ?? row.source }}</span><span v-if="row.assessor" class="el-muted ak-small">{{ row.assessor }}</span></template>
        <template #cell-tags="{ row }">
          <span class="ak-chips">
            <UiChip v-if="row.latest" tone="success">Terbaru</UiChip>
            <UiChip v-if="row.competency.retired">Pensiun</UiChip>
            <UiChip v-if="row.correctedAt" tone="review">Dikoreksi</UiChip>
          </span>
        </template>
        <template #cell-actions="{ row }">
          <span class="ak-nowrap">
            <UiButton variant="text" size="sm" :aria-label="`Koreksi ${row.competency.name}, ${tanggal(row.assessedOn)}`" @click="start('edit', row)">Koreksi</UiButton>
            <UiButton variant="text" size="sm" :aria-label="`Hapus ${row.competency.name}, ${tanggal(row.assessedOn)}`" @click="start('delete', row)">Hapus</UiButton>
          </span>
        </template>
      </UiDataTable>

      <UiDialog :open="open?.kind === 'edit'" title="Koreksi hasil asesmen" @close="dismiss">
        <form v-if="open" novalidate @submit.prevent="saveEdit(open.row, detail.person)">
          <UiErrorSummary :errors="formErrors" />
          <p>{{ nameOf(detail.person) }} · {{ open.row.competency.name }}</p>
          <fieldset class="ak-set">
            <legend>Skor</legend>
            <label v-for="n in [0, 1, 2, 3, 4]" :key="n"><input v-model="form.score" type="radio" name="koreksi-skor" :value="n" /> {{ n }}</label>
          </fieldset>
          <UiField id="koreksi-tanggal" v-slot="{ attrs }" label="Tanggal asesmen" hint="Tanggal WIB, paling akhir hari ini." :error="fieldError('koreksi-tanggal')">
            <input v-bind="attrs" v-model="form.assessedOn" class="el-input" type="date" :max="todayIso()" required />
          </UiField>
          <div class="ak-actions">
            <UiButton type="submit" :disabled="busy">Simpan koreksi</UiButton>
            <UiButton variant="text" :disabled="busy" @click="dismiss">Batal</UiButton>
          </div>
        </form>
      </UiDialog>

      <UiDialog :open="open?.kind === 'delete'" title="Hapus hasil asesmen" @close="dismiss">
        <form v-if="open" novalidate @submit.prevent="remove(open.row, detail.person)">
          <UiErrorSummary :errors="formErrors" />
          <p>{{ nameOf(detail.person) }} · {{ open.row.competency.name }} · {{ valueText(open.row) }}</p>
          <p class="el-muted ak-warn">Hasil ini hilang dari semua layar dan tidak bisa dipulihkan. Untuk memasukkannya lagi, impor ulang.</p>
          <fieldset class="ak-set ak-set--list">
            <legend>Alasan</legend>
            <label v-for="(label, key) in DELETE_REASONS" :key="key"><input :id="`hapus-alasan-${key}`" v-model="form.reason" type="radio" name="hapus-alasan" :value="key" /> {{ label }}</label>
          </fieldset>
          <div class="ak-actions">
            <UiButton type="submit" :disabled="busy">Hapus hasil ini</UiButton>
            <UiButton variant="text" :disabled="busy" @click="dismiss">Batal</UiButton>
          </div>
        </form>
      </UiDialog>
    </template>
  </AppShell>
</template>

<style scoped>
.ak-sub { margin: 0 0 16px; }
.ak-pick { display: flex; flex-wrap: wrap; align-items: end; gap: 12px; margin-bottom: 16px; }
.ak-pick .el-field { flex: 0 1 480px; min-width: 0; }
.ak-pick .el-btn { margin-bottom: 4px; }
.ak-log:not(:empty) { margin-bottom: 16px; }
.ak-log p { margin: 0 0 4px; }
.ak-link { font-weight: 500; text-decoration: underline; }
.ak-strong { font-weight: 500; }
.ak-nowrap { white-space: nowrap; }
.ak-small { display: block; font-size: 12px; line-height: 16px; }
.ak-source { display: inline-block; }
.ak-source::first-letter { text-transform: uppercase; }
.ak-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.ak-set { border: 0; margin: 16px 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: 8px 20px; }
.ak-set--list { flex-direction: column; gap: 4px; }
.ak-set legend { font-weight: 500; margin-bottom: 6px; padding: 0; }
.ak-set label { display: inline-flex; align-items: center; gap: 8px; min-height: 32px; cursor: pointer; }
.ak-set input { accent-color: var(--el-primary); width: 18px; height: 18px; margin: 0; }
.ak-warn { margin-top: 4px; }
.ak-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 20px; }
</style>
