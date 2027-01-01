<script setup lang="ts">
// Persetujuan sertifikat (spek docs/designs/sertifikat-kompetensi.md 8.4; MoM UAT 23 Des butir 10 + cadence 30 Des).
// Atasan dan HR memutus saran kompetensi dari AI. Aturan bawaan: atasan DAN HR (keputusan pengguna 31 Des);
// HR bisa menggantinya ke atasan ATAU HR. Penolakan wajib beralasan; kompetensi itu lalu dinilai lewat wawancara.
import { computed, onMounted, ref } from 'vue'
import AppShell from '@/components/AppShell.vue'
import { ApiError } from '@/api/client'
import {
  certificationsApi, claimStatusText, isExpired, POLICY_TEXT, type ApprovalPolicy, type QueueItem,
} from '@/api/certifications'
import { UiButton, UiCard, UiChip, UiDataTable, UiDialog, UiErrorSummary, UiField, UiNote, type UiColumn } from '@/ui'
import { useSessionStore } from '@/stores/session'

const session = useSessionStore()
const isHr = computed(() => session.hasActiveRole(['hr_admin']))

const pending = ref<QueueItem[]>([])
const recent = ref<QueueItem[]>([])
const approval = ref<ApprovalPolicy>('supervisor_and_hr')
const policyDraft = ref<ApprovalPolicy>('supervisor_and_hr')
const loadError = ref('')
const loading = ref(true)
const status = ref('')
const busy = ref(false)

const msg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback)

async function load() {
  loading.value = true; loadError.value = ''
  try {
    const q = await certificationsApi.queue()
    pending.value = q.pending; recent.value = q.recent; approval.value = q.approval; policyDraft.value = q.approval
  } catch (e) { loadError.value = msg(e, 'Antrean persetujuan tidak bisa dimuat') } finally { loading.value = false }
}
onMounted(load)

const decisionText = (k: QueueItem) => {
  const part = (who: string, d: string | null) => (d ? `${who} ${d === 'approve' ? 'setuju' : 'menolak'}` : `${who} belum`)
  return `${part('Atasan', k.supervisorDecision)}, ${part('HR', k.hrDecision)}`
}

const columns: UiColumn[] = [
  { key: 'employeeName', label: 'Karyawan', sortable: true },
  { key: 'certificationTitle', label: 'Sertifikat' },
  { key: 'competencyName', label: 'Kompetensi yang disarankan', sortable: true },
  { key: 'reason', label: 'Alasan AI' },
  { key: 'decisions', label: 'Keputusan' },
  { key: 'actions', label: 'Aksi' },
]
const rows = computed(() => pending.value.map((k) => ({ ...k, decisions: decisionText(k), actions: '' })) as unknown as Record<string, unknown>[])
const recentColumns: UiColumn[] = [
  { key: 'employeeName', label: 'Karyawan' },
  { key: 'certificationTitle', label: 'Sertifikat' },
  { key: 'competencyName', label: 'Kompetensi' },
  { key: 'status', label: 'Status' },
  { key: 'actions', label: 'Aksi' },
]
const recentRows = computed(() => recent.value.map((k) => ({ ...k, actions: '' })) as unknown as Record<string, unknown>[])
const asItem = (row: Record<string, unknown>) => row as unknown as QueueItem

async function download(k: QueueItem) {
  try { await certificationsApi.downloadFile(k.certificationId, k.fileName || k.certificationTitle) } catch (e) { status.value = msg(e, 'Berkas tidak bisa diunduh') }
}

async function approve(k: QueueItem) {
  busy.value = true; status.value = ''
  try {
    const saved = await certificationsApi.decide(k.id, 'approve')
    status.value = saved.status === 'approved'
      ? `${k.competencyName} untuk ${k.employeeName} disetujui dan dianggap terpenuhi.`
      : `Persetujuan Anda tercatat. ${k.competencyName} untuk ${k.employeeName} masih menunggu persetujuan lain.`
    await load()
  } catch (e) { status.value = msg(e, 'Keputusan belum tersimpan') } finally { busy.value = false }
}

// Dialog tolak: alasan wajib 10-500 karakter
const rejecting = ref<QueueItem | null>(null)
const note = ref('')
const noteError = ref('')
const rejectError = ref('')
function openReject(k: QueueItem) { rejecting.value = k; note.value = ''; noteError.value = ''; rejectError.value = '' }
async function submitReject() {
  const k = rejecting.value
  if (!k || busy.value) return
  const text = note.value.trim()
  if (text.length < 10) { noteError.value = 'Tulis alasan paling sedikit 10 karakter'; return }
  busy.value = true; rejectError.value = ''
  try {
    await certificationsApi.decide(k.id, 'reject', text)
    rejecting.value = null
    status.value = `${k.competencyName} untuk ${k.employeeName} ditolak. Kompetensi ini dinilai lewat wawancara.`
    await load()
  } catch (e) { rejectError.value = msg(e, 'Penolakan belum tersimpan') } finally { busy.value = false }
}

async function reopen(k: QueueItem) {
  busy.value = true; status.value = ''
  try { await certificationsApi.reopen(k.id); status.value = `Saran ${k.competencyName} untuk ${k.employeeName} dibuka lagi.`; await load() } catch (e) { status.value = msg(e, 'Saran belum bisa dibuka lagi') } finally { busy.value = false }
}

async function savePolicy() {
  busy.value = true; status.value = ''
  try {
    const r = await certificationsApi.saveSettings(policyDraft.value)
    approval.value = r.approval
    status.value = `Aturan persetujuan disimpan: ${POLICY_TEXT[r.approval].label}.${r.reevaluated ? ` ${r.reevaluated} saran kini disetujui.` : ''}`
    await load()
  } catch (e) { status.value = msg(e, 'Aturan belum tersimpan') } finally { busy.value = false }
}

async function suggestImports() {
  busy.value = true; status.value = ''
  try {
    const r = await certificationsApi.suggestPending()
    status.value = r.processed
      ? `Saran AI dibuat untuk ${r.processed} sertifikat impor.${r.remaining ? ` Masih ada ${r.remaining}; tekan lagi untuk melanjutkan.` : ''}`
      : 'Tidak ada sertifikat impor yang menunggu saran.'
    await load()
  } catch (e) { status.value = msg(e, 'Saran AI belum bisa dibuat. Coba lagi nanti.') } finally { busy.value = false }
}
</script>

<template>
  <AppShell>
    <h1 class="el-h1">Persetujuan sertifikat</h1>
    <p class="el-muted">AI menyarankan kompetensi dari judul dan penyelenggara sertifikat. Kompetensi baru dianggap terpenuhi setelah disetujui menurut aturan di bawah.</p>
    <p class="cert-status" role="status" aria-live="polite">{{ status }}</p>
    <p v-if="loading && !pending.length && !loadError" class="el-muted" role="status">Memuat antrean…</p>
    <template v-if="loadError">
      <UiErrorSummary :errors="[{ message: loadError }]" />
      <UiButton variant="outlined" size="sm" :disabled="loading" @click="load">Coba lagi</UiButton>
    </template>

    <UiCard class="cert-gap" data-testid="cert-policy">
      <template v-if="isHr">
        <form @submit.prevent="savePolicy">
          <fieldset class="cert-fieldset">
            <legend class="cert-legend">Aturan persetujuan</legend>
            <label v-for="(t, key) in POLICY_TEXT" :key="key" class="cert-radio">
              <input v-model="policyDraft" type="radio" name="cert-policy" :value="key" />
              <span><b>{{ t.label }}</b><span class="el-muted cert-small"> · {{ t.hint }}</span></span>
            </label>
          </fieldset>
          <UiButton type="submit" size="sm" variant="outlined" :disabled="busy || policyDraft === approval">Simpan aturan</UiButton>
        </form>
      </template>
      <p v-else><b>Aturan persetujuan:</b> {{ POLICY_TEXT[approval].label }}. {{ POLICY_TEXT[approval].hint }}</p>
    </UiCard>

    <UiNote v-if="isHr" class="cert-gap">
      Sertifikat dari impor data belum punya saran sampai dimintakan.
      <UiButton size="sm" variant="text" :disabled="busy" @click="suggestImports">Minta saran AI untuk sertifikat impor</UiButton>
    </UiNote>

    <h2 class="cert-h2">Menunggu keputusan Anda</h2>
    <UiDataTable :columns="columns" :rows="rows" row-key="id" caption="Saran kompetensi yang menunggu keputusan Anda" caption-hidden
      empty-text="Tidak ada saran yang menunggu keputusan Anda.">
      <template #cell-certificationTitle="{ row }">
        {{ asItem(row).certificationTitle }} <span class="el-muted cert-small">· {{ asItem(row).certificationIssuer }}</span>
        <div v-if="asItem(row).hasFile">
          <UiButton size="sm" variant="text" icon="download" :aria-label="`Unduh berkas ${asItem(row).certificationTitle} milik ${asItem(row).employeeName}`"
            @click="download(asItem(row))">Berkas</UiButton>
        </div>
        <UiChip v-if="isExpired(asItem(row))" tone="critical">Kedaluwarsa</UiChip>
      </template>
      <template #cell-actions="{ row }">
        <div class="cert-actions">
          <UiButton size="sm" :disabled="busy || isExpired(asItem(row))" :aria-label="`Setujui ${asItem(row).competencyName} untuk ${asItem(row).employeeName}`" @click="approve(asItem(row))">Setujui</UiButton>
          <UiButton size="sm" variant="outlined" :disabled="busy" :aria-label="`Tolak ${asItem(row).competencyName} untuk ${asItem(row).employeeName}`" @click="openReject(asItem(row))">Tolak</UiButton>
        </div>
      </template>
    </UiDataTable>

    <h2 class="cert-h2">Keputusan terakhir</h2>
    <UiDataTable :columns="recentColumns" :rows="recentRows" row-key="id" caption="Keputusan terakhir" caption-hidden empty-text="Belum ada keputusan.">
      <template #cell-status="{ row }">
        <UiChip :tone="asItem(row).status === 'approved' ? 'success' : asItem(row).status === 'rejected' ? 'critical' : 'review'">{{ claimStatusText(asItem(row).status) }}</UiChip>
        <div class="el-muted cert-small">{{ decisionText(asItem(row)) }}</div>
      </template>
      <template #cell-actions="{ row }">
        <UiButton v-if="isHr && asItem(row).status === 'rejected'" size="sm" variant="text" :disabled="busy"
          :aria-label="`Buka lagi ${asItem(row).competencyName} untuk ${asItem(row).employeeName}`" @click="reopen(asItem(row))">Buka lagi</UiButton>
        <UiButton v-else-if="asItem(row).status === 'approved'" size="sm" variant="text" :disabled="busy"
          :aria-label="`Tolak ${asItem(row).competencyName} untuk ${asItem(row).employeeName}`" @click="openReject(asItem(row))">Tolak</UiButton>
      </template>
    </UiDataTable>

    <UiDialog :open="!!rejecting" title="Tolak saran kompetensi" @close="rejecting = null">
      <form class="cert-form" novalidate @submit.prevent="submitReject">
        <UiErrorSummary v-if="rejectError" :errors="[{ message: rejectError }]" />
        <p v-if="rejecting" class="el-muted cert-flush">{{ rejecting.competencyName }} untuk {{ rejecting.employeeName }} ({{ rejecting.certificationTitle }}). Karyawan akan melihat alasan ini, dan kompetensinya dinilai lewat wawancara.</p>
        <UiField id="cert-alasan" v-slot="{ attrs }" label="Alasan penolakan (wajib)" hint="10 sampai 500 karakter." :error="noteError || undefined">
          <textarea v-bind="attrs" v-model="note" class="el-input" rows="4" minlength="10" maxlength="500" required @input="noteError = ''" />
        </UiField>
        <div class="cert-actions">
          <UiButton type="submit" :disabled="busy">Tolak</UiButton>
          <UiButton variant="text" @click="rejecting = null">Batal</UiButton>
        </div>
      </form>
    </UiDialog>
  </AppShell>
</template>

<style scoped>
.cert-gap { margin: 16px 0; }
.cert-h2 { font-size: 16px; font-weight: 500; margin: 24px 0 8px; }
.cert-small { font-size: 12px; }
.cert-status { color: var(--el-success); font-weight: 500; margin: 8px 0 0; }
.cert-status:empty { display: none; }
.cert-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.cert-form { display: grid; gap: 12px; }
.cert-flush { margin: 0; }
.cert-fieldset { border: 0; padding: 0; margin: 0 0 12px; display: grid; gap: 8px; }
.cert-legend { font-weight: 500; margin-bottom: 4px; }
.cert-radio { display: flex; gap: 8px; align-items: flex-start; cursor: pointer; }
</style>
