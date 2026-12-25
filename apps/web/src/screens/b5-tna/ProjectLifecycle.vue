<script setup lang="ts">
// RV-3.17: HR membuat, menutup, membuka lagi, dan mengarsipkan proyek analisis di Kelola TNA (docs/designs/rv-3-17-koreksi-data.md
// bagian 7.5 dan 7.7). Tanpa dialog konfirmasi: setiap langkah bisa dibalik.
import { onMounted, ref, watch } from 'vue'
import { UiButton, UiCard, UiChip, UiErrorSummary, UiField, UiStatus } from '@/ui'
import { lna, type Project, type ProjectChange } from '@/api/lna'
import { focusIfLost } from '../b10-core-competencies/focus'

const props = defineProps<{
  /** Proyek yang tidak diarsipkan, dipakai bersama pilihan proyek di halaman yang sama. null = belum dimuat. */
  projects: Project[] | null
  reload: () => Promise<unknown>
}>()

interface Step { label: string; change: ProjectChange; done: string }
const CLOSE: Step = { label: 'Tutup', change: { status: 'closed' }, done: 'ditutup' }
const REOPEN: Step = { label: 'Buka lagi', change: { status: 'active' }, done: 'dibuka lagi' }
const ARCHIVE: Step = { label: 'Arsipkan', change: { archived: true }, done: 'diarsipkan' }
const RESTORE: Step = { label: 'Kembalikan', change: { archived: false }, done: 'dikembalikan dan masih ditutup' }
const stepsOf = (p: Project) => (p.status === 'closed' ? [REOPEN, ARCHIVE] : [CLOSE])

const archived = ref<Project[]>([])
const name = ref('')
const nameError = ref('')
const error = ref('')
const message = ref('')
const busy = ref(false)
const title = ref<HTMLElement | null>(null)
watch(name, () => { nameError.value = '' })

const loadArchived = async () => { archived.value = (await lna.archivedProjects()).data }
onMounted(() => loadArchived().catch((e: Error) => { error.value = e.message }))

/** Tombol tidak dimatikan selama menunggu, karena tombol yang mati kehilangan fokus; tekanan kedua diabaikan di sini. */
async function run(send: () => Promise<unknown>, done: string) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  message.value = ''
  try {
    await send()
    // finally: langkah yang sudah tersimpan tetap disebut walau daftarnya gagal dimuat ulang
    try { await Promise.all([props.reload(), loadArchived()]) } finally { message.value = done }
    await focusIfLost(() => title.value)
  } catch (e) { error.value = (e as Error).message } finally { busy.value = false }
}
const change = (p: Project, step: Step) => run(() => lna.changeProject(p.id, step.change), `${p.name} ${step.done}.`)
function create() {
  const newName = name.value.trim()
  if (!newName) {
    nameError.value = 'Isi nama proyek'
    document.getElementById('proyek-baru')?.focus()
    return
  }
  void run(async () => { await lna.createProject(newName); name.value = '' }, `${newName} dibuat.`)
}
</script>

<template>
  <UiCard as="section" aria-labelledby="proyek-judul">
    <h2 id="proyek-judul" ref="title" class="tna-h2" tabindex="-1">Proyek</h2>
    <p class="el-muted tna-small">Proyek yang ditutup menolak wawancara dan impor kinerja baru. Wawancara yang sudah ditugaskan tetap bisa diselesaikan.</p>
    <UiErrorSummary :errors="error ? [{ message: error }] : []" />
    <p role="status"><UiStatus v-if="message" tone="success">{{ message }}</UiStatus></p>

    <p v-if="projects && !projects.length" class="el-muted">Belum ada proyek.</p>
    <ul v-else-if="projects" class="tna-items">
      <li v-for="p in projects" :key="p.id">
        <span>{{ p.name }} <UiChip :tone="p.status === 'closed' ? 'neutral' : 'success'">{{ p.status === 'closed' ? 'Ditutup' : 'Aktif' }}</UiChip></span>
        <!-- key = urutan, bukan langkah: tombol pertama berganti isi di tempat sehingga fokusnya tidak hilang -->
        <span class="tna-steps">
          <UiButton v-for="(s, i) in stepsOf(p)" :key="i" variant="outlined" size="sm" :aria-label="`${s.label} ${p.name}`" @click="change(p, s)">{{ s.label }}</UiButton>
        </span>
      </li>
    </ul>
    <details v-if="archived.length">
      <summary class="tna-archive">Proyek yang diarsipkan ({{ archived.length }})</summary>
      <ul class="tna-items">
        <li v-for="p in archived" :key="p.id">
          <span>{{ p.name }}</span>
          <UiButton variant="outlined" size="sm" :aria-label="`${RESTORE.label} ${p.name}`" @click="change(p, RESTORE)">{{ RESTORE.label }}</UiButton>
        </li>
      </ul>
    </details>

    <form class="tna-new" novalidate @submit.prevent="create">
      <UiField id="proyek-baru" v-slot="{ attrs }" label="Nama proyek baru" :error="nameError">
        <input v-bind="attrs" v-model="name" class="el-input" required maxlength="255" autocomplete="off" />
      </UiField>
      <UiButton type="submit" variant="tonal">Buat proyek</UiButton>
    </form>
  </UiCard>
</template>

<style>
.tna-steps { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
.tna-archive { cursor: pointer; color: var(--el-primary); font-weight: 500; }
.tna-new { display: flex; flex-wrap: wrap; gap: 8px; align-items: flex-end; margin-top: 16px; }
.tna-new .el-field { flex: 1 1 240px; max-width: 360px; }
</style>
