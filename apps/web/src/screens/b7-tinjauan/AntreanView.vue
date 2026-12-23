<script setup lang="ts">
// PK-14: antrean review hasil AI lintas karyawan untuk HR (PD-14 ★A, PM-3 ★A, PM-5 ★A).
// Temuan AI berstatus draf: tidak terlihat atasan dan karyawan, dan tidak dihitung di dashboard,
// sampai HR menyetujui, mengubah, atau menolaknya. Transkrip mentah tidak ditampilkan di sini (PO-6 ★A).
// Paritas B7 web: layar mockup "Tinjauan temuan AI" per gap ada di TinjauanView.vue; antrean ini tetap untuk
// mengubah teks, menolak, dan riwayat (dirujuk banner Pengelolaan TNA dan dashboard).
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import AppShell from '@/components/AppShell.vue'
import { UiBreadcrumb, UiButton, UiCard, UiChip, UiErrorSummary, UiField, UiStatus, UiTabs, UiToggletip } from '@/ui'
import { useSessionStore } from '@/stores/session'
import { confidenceLabel, confidenceLevel, lna, REVIEW_STATUS_LABEL, type ReviewCounts, type ReviewItem } from '@/api/lna'
import './b7.css'

// UI ringkas versi D (flag ui.ringkas, docs/designs/ui-ringkas-versi-d.md 3.3): daftar kiri, detail kanan
const session = useSessionStore()
const ringkas = computed(() => session.hasFlag('ui.ringkas'))
const selectedId = ref<string | null>(null)
const settling = ref(false)
const detailTitle = ref<HTMLElement | null>(null)
const pageTitle = ref<HTMLElement | null>(null)
const tab = ref<'draft' | 'reviewed'>('draft')
const items = ref<ReviewItem[]>([])
const counts = ref<ReviewCounts | null>(null)
const error = ref('')
const notice = ref('')
const busy = ref(false)
// Satu formulir terbuka sekaligus: ubah atau tolak
const form = reactive<{ id: string; mode: 'edit' | 'reject' | ''; title: string; detail: string; category: 'training' | 'non_training'; note: string }>({
  id: '', mode: '', title: '', detail: '', category: 'training', note: '',
})

const CATEGORY_LABEL = { training: 'Training', non_training: 'Non-training' } as const
const TONE = { ok: 'success', warn: 'review', low: 'critical' } as const
const pending = computed(() => counts.value?.draft ?? 0)
const reviewed = computed(() => (counts.value ? counts.value.approved + counts.value.edited + counts.value.rejected : 0))
const tabs = computed(() => [
  { key: 'draft', label: ringkas.value ? `Menunggu (${pending.value})` : `Menunggu review (${pending.value})` },
  { key: 'reviewed', label: ringkas.value ? `Ditinjau (${reviewed.value})` : `Sudah direview (${reviewed.value})` },
])
const tabModel = computed({ get: () => tab.value, set: (t: string) => show(t as 'draft' | 'reviewed') })

async function load() {
  error.value = ''
  try {
    const r = await lna.reviewQueue(tab.value)
    items.value = r.data
    counts.value = r.counts
    if (!r.data.some((f) => f.id === selectedId.value)) selectedId.value = r.data[0]?.id ?? null
  } catch (e) { error.value = (e as Error).message }
}
onMounted(load)

function show(t: 'draft' | 'reviewed') { tab.value = t; closeForm(); load() }
function openForm(f: ReviewItem, mode: 'edit' | 'reject') {
  Object.assign(form, { id: f.id, mode, title: f.title, detail: f.detail ?? '', category: f.category, note: '' })
}
function closeForm() { Object.assign(form, { id: '', mode: '', note: '' }) }

async function decide(f: ReviewItem, decision: 'approve' | 'edit' | 'reject'): Promise<boolean> {
  error.value = ''; notice.value = ''; busy.value = true
  let ok = false
  try {
    if (decision === 'reject' && !form.note.trim()) throw new Error('Tulis alasan penolakan.')
    const body = decision === 'edit'
      ? { decision, title: form.title.trim(), detail: form.detail.trim(), category: form.category, note: form.note.trim() || undefined }
      : decision === 'reject' ? { decision, note: form.note.trim() } : { decision }
    await lna.reviewFinding(f.id, body)
    notice.value = ringkas.value
      ? (decision === 'reject' ? 'Ditolak. Tidak ditampilkan.' : 'Disetujui. Kini tampil ke atasan dan karyawan.')
      : decision === 'reject' ? 'Temuan ditolak dan tidak akan ditampilkan.' : 'Temuan disetujui dan sekarang tampil untuk karyawan, atasan, dan dashboard.'
    closeForm()
    await load()
    ok = true
  } catch (e) { error.value = (e as Error).message } finally { busy.value = false }
  return ok
}

// Versi D: setelah keputusan pilih butir pada indeks yang sama (atau sebelumnya bila tadi terakhir), fokus ke judul
// detail; tombol tetap nonaktif sampai detail baru dirender supaya klik ganda tidak memutus butir berikutnya.
const selected = computed(() => items.value.find((f) => f.id === selectedId.value) ?? null)
async function decideD(f: ReviewItem, decision: 'approve' | 'edit' | 'reject') {
  if (settling.value) return
  settling.value = true
  const index = items.value.findIndex((x) => x.id === f.id)
  try {
    if (!(await decide(f, decision))) return
    const next = items.value[Math.min(index, items.value.length - 1)]
    selectedId.value = next?.id ?? null
    await nextTick()
    // Daftar habis: fokus ke judul halaman supaya tidak jatuh ke <body>
    ;(detailTitle.value ?? pageTitle.value)?.focus()
  } finally { settling.value = false }
}
function pick(f: ReviewItem) { selectedId.value = f.id; closeForm() }
const evidenceOpen = (f: ReviewItem) => confidenceLevel(f.confidence).low || f.scoringAgreement === false
const pctText = (c: number | null) => (c == null ? '' : ` Skor kesepakatan ${Math.round(c * 100)}%.`)
const target = (f: ReviewItem) => (f.metricName ? `${f.metricName}: target ${f.target}, realisasi ${f.actual}` : '')
</script>

<template>
  <AppShell v-if="ringkas">
    <UiBreadcrumb :items="[{ label: 'Training Needs', to: { name: 'tna' } }, { label: 'Tinjau hasil AI' }]" />
    <h1 ref="pageTitle" class="el-h1 b7-h1" tabindex="-1">Tinjau hasil AI</h1>
    <p class="b7-sub">Temuan tampil ke atasan dan karyawan setelah Anda setujui.</p>
    <UiErrorSummary :errors="error ? [{ message: error }] : []" />
    <p class="b7-notice" role="status">{{ notice }}</p>

    <UiTabs id="b7-antrean" v-model="tabModel" :tabs="tabs" label="Antrean tinjauan" />
    <div :id="`b7-antrean-panel-${tab}`" role="tabpanel" :aria-labelledby="`b7-antrean-tab-${tab}`" class="b7-d-panel">
      <UiCard v-if="!items.length" class="b7-d-empty" data-testid="review-empty">
        <p class="b7-flat">{{ tab === 'draft' ? 'Semua beres.' : 'Belum ada temuan yang ditinjau.' }}</p>
      </UiCard>
      <div v-else class="b7-d">
        <ul class="b7-d-list" aria-label="Temuan">
          <li v-for="f in items" :key="f.id">
            <button type="button" :class="['b7-d-item', { 'b7-d-item--on': f.id === selectedId }]" :aria-current="f.id === selectedId ? 'true' : undefined" @click="pick(f)">
              <b>{{ f.userName ?? 'Karyawan' }}</b>
              <span class="el-muted b7-d-clip">{{ f.title }}</span>
              <span class="b7-row"><UiChip>{{ CATEGORY_LABEL[f.category] }}</UiChip><UiChip :tone="TONE[confidenceLevel(f.confidence).tone]">{{ confidenceLevel(f.confidence).text }}</UiChip></span>
            </button>
          </li>
        </ul>
        <UiCard v-if="selected" as="section" class="b7-d-detail" data-testid="tinjau-detail" aria-label="Detail temuan">
          <div class="b7-row">
            <b>{{ selected.userName ?? 'Karyawan' }}</b>
            <UiChip>{{ CATEGORY_LABEL[selected.category] }}</UiChip>
            <UiChip :tone="TONE[confidenceLevel(selected.confidence).tone]">{{ confidenceLevel(selected.confidence).text }}</UiChip>
            <UiToggletip label="Arti keyakinan">AI menilai dua kali.{{ pctText(selected.confidence) }}</UiToggletip>
            <UiChip v-if="selected.scoringAgreement === false" tone="critical">Dua penilaian AI berbeda</UiChip>
          </div>
          <h2 ref="detailTitle" class="el-h3 b7-d-title" tabindex="-1">{{ selected.title }}</h2>
          <p v-if="selected.reviewStatus !== 'draft'" class="el-muted b7-small b7-flat">
            {{ REVIEW_STATUS_LABEL[selected.reviewStatus] }}<template v-if="selected.reviewedByName"> oleh {{ selected.reviewedByName }}</template>
            <template v-if="selected.reviewedAt"> · {{ new Date(selected.reviewedAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) }}</template>
          </p>
          <details :key="selected.id" class="b7-d-evidence" :open="evidenceOpen(selected)">
            <summary>Lihat bukti</summary>
            <p v-if="selected.detail" class="b7-gap-xs">{{ selected.detail }}</p>
            <p class="el-muted b7-small b7-gap-xs">{{ selected.competencyName ?? 'Kompetensi belum terpetakan' }}<template v-if="target(selected)"> · {{ target(selected) }}</template></p>
            <p v-if="selected.originalTitle" class="el-muted b7-small b7-gap-xs">Versi AI: {{ selected.originalTitle }}</p>
            <p v-if="selected.reviewNote" class="el-muted b7-small b7-gap-xs">Catatan: {{ selected.reviewNote }}</p>
          </details>
          <template v-if="selected.reviewStatus === 'draft'">
            <div v-if="form.id !== selected.id" class="b7-row b7-gap-m">
              <UiButton size="sm" icon="check" :disabled="busy || settling" @click="decideD(selected, 'approve')">Setujui</UiButton>
              <UiButton variant="outlined" size="sm" :disabled="busy || settling" @click="openForm(selected, 'edit')">Ubah</UiButton>
              <UiButton variant="text" size="sm" :disabled="busy || settling" @click="openForm(selected, 'reject')">Tolak</UiButton>
            </div>
            <form v-else-if="form.mode === 'edit'" class="b7-form" @submit.prevent="decideD(selected, 'edit')">
              <UiField :id="`b7-judul-${selected.id}`" v-slot="{ attrs }" label="Judul"><input v-bind="attrs" v-model="form.title" required maxlength="255" class="el-input" /></UiField>
              <UiField :id="`b7-rincian-${selected.id}`" v-slot="{ attrs }" label="Rincian"><textarea v-bind="attrs" v-model="form.detail" rows="3" class="el-input" /></UiField>
              <UiField :id="`b7-kategori-${selected.id}`" v-slot="{ attrs }" label="Kategori">
                <select v-bind="attrs" v-model="form.category" class="el-input">
                  <option value="training">Training</option>
                  <option value="non_training">Non-training</option>
                </select>
              </UiField>
              <UiField :id="`b7-catatan-${selected.id}`" v-slot="{ attrs }" label="Catatan (opsional)"><input v-bind="attrs" v-model="form.note" class="el-input" /></UiField>
              <div class="b7-row">
                <UiButton type="submit" size="sm" :disabled="busy || settling">Simpan dan setujui</UiButton>
                <UiButton variant="text" size="sm" @click="closeForm">Batal</UiButton>
              </div>
            </form>
            <form v-else class="b7-form" @submit.prevent="decideD(selected, 'reject')">
              <UiField :id="`b7-alasan-${selected.id}`" v-slot="{ attrs }" label="Alasan penolakan"><input v-bind="attrs" v-model="form.note" required class="el-input" /></UiField>
              <div class="b7-row">
                <UiButton type="submit" size="sm" :disabled="busy || settling">Tolak temuan</UiButton>
                <UiButton variant="text" size="sm" @click="closeForm">Batal</UiButton>
              </div>
            </form>
          </template>
        </UiCard>
      </div>
    </div>
  </AppShell>
  <AppShell v-else>
    <UiBreadcrumb :items="[{ label: 'Training Needs', to: { name: 'tna' } }, { label: 'Tinjauan hasil AI' }]" />
    <h1 class="el-h1">Review hasil AI</h1>
    <p class="el-muted b7-sub">
      Temuan AI baru tampil ke atasan dan karyawan, dan baru dihitung di dashboard, setelah Anda setujui.
      AI menilai setiap wawancara dua kali; keyakinan rendah berarti kedua penilaian tidak sepakat, jadi periksa lebih teliti.
    </p>
    <UiErrorSummary :errors="error ? [{ message: error }] : []" />
    <UiStatus v-if="notice" tone="success" role="status">{{ notice }}</UiStatus>

    <UiTabs id="b7-antrean" v-model="tabModel" :tabs="tabs" label="Antrean review" />
    <div :id="`b7-antrean-panel-${tab}`" role="tabpanel" :aria-labelledby="`b7-antrean-tab-${tab}`">
      <p v-if="!items.length" class="el-muted" data-testid="review-empty">
        {{ tab === 'draft' ? 'Tidak ada temuan yang menunggu review.' : 'Belum ada temuan yang direview.' }}
      </p>

      <ul class="b7-queue" data-testid="review-queue">
        <UiCard v-for="f in items" :key="f.id" as="li" :data-testid="`review-item-${f.id}`">
          <div class="b7-row">
            <b>{{ f.userName ?? 'Karyawan' }}</b>
            <UiChip>{{ CATEGORY_LABEL[f.category] }}</UiChip>
            <UiChip :tone="TONE[confidenceLabel(f.confidence).tone]">{{ confidenceLabel(f.confidence).text }}</UiChip>
            <span v-if="f.scoringAgreement === false" class="b7-small">Dua penilaian AI berbeda</span>
            <span v-if="f.reviewStatus !== 'draft'" class="el-muted b7-small b7-end">
              {{ REVIEW_STATUS_LABEL[f.reviewStatus] }}<template v-if="f.reviewedByName"> oleh {{ f.reviewedByName }}</template>
              <template v-if="f.reviewedAt"> · {{ new Date(f.reviewedAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) }}</template>
            </span>
          </div>
          <div class="b7-gap-s">{{ f.title }}</div>
          <div v-if="f.detail" class="el-muted b7-gap-xs">{{ f.detail }}</div>
          <div class="el-muted b7-small b7-gap-xs">{{ f.competencyName ?? 'Kompetensi belum terpetakan' }}<template v-if="target(f)"> · {{ target(f) }}</template></div>
          <div v-if="f.originalTitle" class="el-muted b7-small b7-gap-xs">Versi AI: {{ f.originalTitle }}</div>
          <div v-if="f.reviewNote" class="el-muted b7-small b7-gap-xs">Catatan: {{ f.reviewNote }}</div>

          <template v-if="f.reviewStatus === 'draft'">
            <div v-if="form.id !== f.id" class="b7-row b7-gap-m">
              <UiButton variant="outlined" size="sm" :disabled="busy" @click="openForm(f, 'edit')">Ubah</UiButton>
              <UiButton variant="outlined" size="sm" :disabled="busy" @click="openForm(f, 'reject')">Tolak</UiButton>
              <UiButton size="sm" :disabled="busy" @click="decide(f, 'approve')">Setujui</UiButton>
            </div>
            <form v-else-if="form.mode === 'edit'" class="b7-form" @submit.prevent="decide(f, 'edit')">
              <UiField :id="`b7-judul-${f.id}`" v-slot="{ attrs }" label="Judul"><input v-bind="attrs" v-model="form.title" required maxlength="255" class="el-input" /></UiField>
              <UiField :id="`b7-rincian-${f.id}`" v-slot="{ attrs }" label="Rincian"><textarea v-bind="attrs" v-model="form.detail" rows="3" class="el-input" /></UiField>
              <UiField :id="`b7-kategori-${f.id}`" v-slot="{ attrs }" label="Kategori">
                <select v-bind="attrs" v-model="form.category" class="el-input">
                  <option value="training">Training</option>
                  <option value="non_training">Non-training</option>
                </select>
              </UiField>
              <UiField :id="`b7-catatan-${f.id}`" v-slot="{ attrs }" label="Catatan (opsional)"><input v-bind="attrs" v-model="form.note" class="el-input" /></UiField>
              <div class="b7-row">
                <UiButton type="submit" size="sm" :disabled="busy">Simpan dan setujui</UiButton>
                <UiButton variant="text" size="sm" @click="closeForm">Batal</UiButton>
              </div>
            </form>
            <form v-else class="b7-form" @submit.prevent="decide(f, 'reject')">
              <UiField :id="`b7-alasan-${f.id}`" v-slot="{ attrs }" label="Alasan penolakan"><input v-bind="attrs" v-model="form.note" required class="el-input" /></UiField>
              <div class="b7-row">
                <UiButton type="submit" size="sm" :disabled="busy">Tolak temuan</UiButton>
                <UiButton variant="text" size="sm" @click="closeForm">Batal</UiButton>
              </div>
            </form>
          </template>
        </UiCard>
      </ul>
    </div>
  </AppShell>
</template>
