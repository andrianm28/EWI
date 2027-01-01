<script setup lang="ts">
// "Sertifikat saya" di Hasil saya (spek docs/designs/sertifikat-kompetensi.md 8.4, MoM UAT 23 Des butir 10).
// Karyawan menambah sertifikat + berkas, AI menyarankan kompetensi, atasan dan HR memutuskan. Berkas tidak dikirim ke AI.
import { onMounted, ref, watch } from 'vue'
import { ApiError } from '@/api/client'
import {
  certificationsApi, claimStatusText, FILE_ACCEPT, isExpired, MAX_FILE_BYTES, todayWib, type Certification,
} from '@/api/certifications'
import { UiButton, UiCard, UiChip, UiDialog, UiErrorSummary, UiField, UiNote } from '@/ui'

const certs = ref<Certification[]>([])
const loadError = ref('')
const status = ref('')
const busy = ref(false)

const open = ref(false)
const form = ref({ title: '', issuer: '', passedAt: '', expiresAt: '' })
const file = ref<File | null>(null)
const fieldErrors = ref<Record<string, string>>({})
const formError = ref('')

const msg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback)
const dateText = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '')

async function load() {
  loadError.value = ''
  try { certs.value = await certificationsApi.list() } catch (e) { loadError.value = msg(e, 'Sertifikat Anda tidak bisa dimuat') }
}
onMounted(load)

function openForm() {
  if (busy.value) return
  form.value = { title: '', issuer: '', passedAt: '', expiresAt: '' }
  file.value = null; fieldErrors.value = {}; formError.value = ''
  open.value = true
}
// Galat isian dihapus begitu isiannya diubah, bukan divalidasi tiap ketukan
watch(form, () => { fieldErrors.value = {} }, { deep: true })
function pickFile(e: Event) {
  file.value = (e.target as HTMLInputElement).files?.[0] ?? null
  fieldErrors.value = {}
}

function validate(): boolean {
  const f = form.value
  const err: Record<string, string> = {}
  if (!f.title.trim()) err.title = 'Isi judul sertifikat'
  if (!f.issuer.trim()) err.issuer = 'Isi penyelenggara'
  if (!f.passedAt) err.passedAt = 'Pilih tanggal lulus'
  else if (f.passedAt > todayWib()) err.passedAt = 'Tanggal lulus tidak boleh di masa depan'
  if (f.expiresAt && f.passedAt && f.expiresAt < f.passedAt) err.expiresAt = 'Tanggal kedaluwarsa tidak boleh sebelum tanggal lulus'
  if (!file.value) err.file = 'Pilih berkas sertifikat'
  else if (file.value.size > MAX_FILE_BYTES) err.file = 'Berkas paling besar 10 MB'
  fieldErrors.value = err
  return !Object.keys(err).length
}

async function submit() {
  if (busy.value || !validate()) return
  busy.value = true; formError.value = ''; status.value = ''
  let created: Certification | null = null
  try {
    const f = form.value
    created = await certificationsApi.create({ title: f.title.trim(), issuer: f.issuer.trim(), passedAt: f.passedAt, expiresAt: f.expiresAt || null })
    await certificationsApi.uploadFile(created.id, file.value as File)
  } catch (e) {
    // Sertifikat tanpa berkas dihapus lagi supaya karyawan bisa mencoba ulang dengan isian yang sama
    if (created) await certificationsApi.remove(created.id).catch(() => undefined)
    formError.value = msg(e, 'Sertifikat belum tersimpan. Coba lagi.')
    busy.value = false
    return
  }
  open.value = false
  try {
    const saved = await certificationsApi.suggest(created.id)
    status.value = saved.claims.length
      ? `Sertifikat tersimpan. AI menyarankan ${saved.claims.length} kompetensi untuk disetujui atasan dan HR.`
      : 'Sertifikat tersimpan. AI tidak menemukan kompetensi jabatan Anda yang cocok.'
  } catch (e) {
    status.value = `Sertifikat tersimpan, tetapi saran kompetensi belum dibuat: ${msg(e, 'coba lagi nanti')}`
  }
  busy.value = false
  await load()
}

async function retrySuggest(c: Certification) {
  busy.value = true; status.value = ''
  try {
    const saved = await certificationsApi.suggest(c.id)
    status.value = `Saran diperbarui untuk ${c.title}: ${saved.claims.length} kompetensi.`
    await load()
  } catch (e) { status.value = msg(e, 'Saran AI belum bisa dibuat. Coba lagi nanti.') } finally { busy.value = false }
}

async function remove(c: Certification) {
  busy.value = true; status.value = ''
  try { await certificationsApi.remove(c.id); status.value = `Sertifikat ${c.title} dihapus.`; await load() } catch (e) { status.value = msg(e, 'Sertifikat belum terhapus') } finally { busy.value = false }
}
const canDelete = (c: Certification) => !c.claims.some((k) => k.status === 'approved')
const tone = (s: string) => (s === 'approved' ? 'success' : s === 'rejected' ? 'critical' : 'review')
</script>

<template>
  <UiCard data-testid="my-certifications" class="b8-gap">
    <div class="b8-row b8-between">
      <h2 class="b8-h2">Sertifikat saya</h2>
      <!-- tidak dinonaktifkan saat sibuk: tombol ini menerima fokus kembali saat dialog ditutup -->
      <UiButton size="sm" variant="outlined" @click="openForm">Tambah sertifikat</UiButton>
    </div>
    <p class="el-muted b8-small">AI hanya menyarankan kompetensi dari judul dan penyelenggara sertifikat. Atasan dan HR yang memutuskan, sesuai aturan organisasi.</p>
    <p class="b8-status" role="status" aria-live="polite">{{ status }}</p>
    <UiErrorSummary v-if="loadError" :errors="[{ message: loadError }]" />
    <p v-else-if="!certs.length" class="el-muted">Belum ada sertifikat.</p>
    <ul v-else class="b8-list">
      <li v-for="c in certs" :key="c.id" class="cert-item">
        <div class="b8-row b8-between">
          <div>
            <b>{{ c.title }}</b> · {{ c.issuer }}
            <div class="el-muted b8-small">
              Lulus {{ dateText(c.passedAt) }}<template v-if="c.expiresAt">, berlaku sampai {{ dateText(c.expiresAt) }}</template>
              <UiChip v-if="isExpired(c)" tone="critical">Kedaluwarsa</UiChip>
            </div>
          </div>
          <div class="b8-row">
            <UiButton v-if="c.hasFile" size="sm" variant="text" icon="download" @click="certificationsApi.downloadFile(c.id, c.fileName || 'sertifikat')">Berkas</UiButton>
            <UiButton v-if="c.hasFile && !c.claims.length && !isExpired(c)" size="sm" variant="text" :disabled="busy" @click="retrySuggest(c)">Minta saran AI</UiButton>
            <UiButton v-if="canDelete(c)" size="sm" variant="text" :disabled="busy" :aria-label="`Hapus sertifikat ${c.title}`" @click="remove(c)">Hapus</UiButton>
          </div>
        </div>
        <ul v-if="c.claims.length" class="cert-claims" :aria-label="`Saran kompetensi untuk ${c.title}`">
          <li v-for="k in c.claims" :key="k.id">
            {{ k.competencyName }} <UiChip :tone="tone(k.status)">{{ claimStatusText(k.status) }}</UiChip>
            <div v-if="k.status === 'rejected'" class="el-muted b8-small">
              Kompetensi ini dinilai lewat wawancara.<template v-if="k.rejectNote"> Alasan: {{ k.rejectNote }}</template>
            </div>
          </li>
        </ul>
      </li>
    </ul>
  </UiCard>

  <UiDialog :open="open" title="Tambah sertifikat" @close="open = false">
    <form class="b8-form" novalidate @submit.prevent="submit">
      <UiErrorSummary v-if="formError" :errors="[{ message: formError }]" />
      <UiField id="cert-judul" v-slot="{ attrs }" label="Judul sertifikat (wajib)" :error="fieldErrors.title">
        <input v-bind="attrs" v-model="form.title" class="el-input" maxlength="200" required autocomplete="off" />
      </UiField>
      <UiField id="cert-penyelenggara" v-slot="{ attrs }" label="Penyelenggara (wajib)" hint="Lembaga yang mengeluarkan sertifikat." :error="fieldErrors.issuer">
        <input v-bind="attrs" v-model="form.issuer" class="el-input" maxlength="200" required autocomplete="organization" />
      </UiField>
      <UiField id="cert-lulus" v-slot="{ attrs }" label="Tanggal lulus (wajib)" :error="fieldErrors.passedAt">
        <input v-bind="attrs" v-model="form.passedAt" class="el-input" type="date" :max="todayWib()" required />
      </UiField>
      <UiField id="cert-kedaluwarsa" v-slot="{ attrs }" label="Tanggal kedaluwarsa" hint="Kosongkan bila sertifikat tidak kedaluwarsa." :error="fieldErrors.expiresAt">
        <input v-bind="attrs" v-model="form.expiresAt" class="el-input" type="date" :min="form.passedAt || undefined" />
      </UiField>
      <UiField id="cert-berkas" v-slot="{ attrs }" label="Berkas sertifikat (wajib)" hint="PDF atau gambar (JPEG, PNG, WebP), paling besar 10 MB. Hanya Anda, atasan langsung Anda, dan HR yang bisa membukanya." :error="fieldErrors.file">
        <input v-bind="attrs" class="el-input" type="file" :accept="FILE_ACCEPT" required @change="pickFile" />
      </UiField>
      <UiNote>Setelah disimpan, AI menyarankan kompetensi jabatan Anda yang cocok. Kompetensi baru dianggap terpenuhi setelah disetujui.</UiNote>
      <div class="b8-row">
        <UiButton type="submit" :disabled="busy">{{ busy ? 'Menyimpan…' : 'Simpan' }}</UiButton>
        <UiButton variant="text" @click="open = false">Batal</UiButton>
      </div>
    </form>
  </UiDialog>
</template>

<style scoped>
.cert-item { padding: 12px 0; border-top: 1px solid var(--el-outline-variant, #e0e3eb); }
.cert-item:first-child { border-top: 0; }
.cert-claims { margin: 8px 0 0; padding-left: 18px; display: grid; gap: 6px; }
</style>
