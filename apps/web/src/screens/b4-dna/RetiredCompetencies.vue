<script setup lang="ts">
// RV-3.17: kompetensi pensiun di tab Kamus kompetensi, dengan tombol mengaktifkannya lagi (docs/designs/rv-3-17-koreksi-data.md
// bagian 7.4 dan 7.7). Hanya untuk HR; API tidak mengirim daftarnya ke peran lain.
import { nextTick, ref, watch } from 'vue'
import { UiButton, UiDialog, UiErrorSummary, UiStatus } from '@/ui'
import { focusIfLost } from '../b10-core-competencies/focus'
import { dnaApi, type RetiredCompetency } from './api'

const props = defineProps<{
  items: RetiredCompetency[]
  jobRoleName: string
  /** Kamus jabatan ini sudah disahkan. */
  approved: boolean
  /** Memuat ulang kamus; ditunggu sebelum dialog ditutup. */
  reload: () => Promise<unknown>
}>()

const picked = ref<RetiredCompetency | null>(null)
const busy = ref(false)
const error = ref('')
const message = ref('')
const messageEl = ref<HTMLElement | null>(null)
// pesannya meminta HR mengesahkan kamus, jadi selesai begitu kamusnya disahkan
watch(() => props.approved, (approved) => { if (approved) message.value = '' })
const labelOf = (c: RetiredCompetency) => [c.name, c.code, c.careerLevelName].filter(Boolean).join(', ')

function ask(c: RetiredCompetency) { error.value = ''; picked.value = c }
function dismiss() { if (!busy.value) picked.value = null }

/** Tombol barisnya hilang bersama barisnya, jadi sesudah dialog tertutup fokus pindah ke pesan hasil. */
async function reactivate(c: RetiredCompetency) {
  error.value = ''
  busy.value = true
  try {
    await dnaApi.reactivateCompetency(c.id)
    await props.reload()
    message.value = `${c.name} aktif lagi. Sahkan kamus supaya ikut dihitung di Training Needs.`
    picked.value = null
    await nextTick()
    await focusIfLost(() => messageEl.value)
  } catch (e) { error.value = e instanceof Error ? e.message : 'Terjadi kesalahan' } finally { busy.value = false }
}
</script>

<template>
  <section v-if="items.length || message" class="dn-retired" aria-label="Kompetensi pensiun">
    <p v-if="message" ref="messageEl" class="dn-retired__done" tabindex="-1"><UiStatus tone="success">{{ message }}</UiStatus></p>
    <details v-if="items.length">
      <summary>Kompetensi pensiun ({{ items.length }})</summary>
      <p class="el-muted dn-retired__note">Tidak dihitung lagi dan ditolak saat impor. Riwayat asesmennya tetap tersimpan.</p>
      <ul class="dn-retired__list">
        <li v-for="c in items" :key="c.id" class="dn-mod">
          <span class="dn-between">
            <span><b>{{ c.name }}</b> <span class="el-muted">{{ [c.code, c.careerLevelName].filter(Boolean).join(' · ') }}</span></span>
            <UiButton variant="outlined" size="sm" :aria-label="`Aktifkan lagi ${labelOf(c)}`" @click="ask(c)">Aktifkan lagi</UiButton>
          </span>
        </li>
      </ul>
    </details>

    <UiDialog :open="Boolean(picked)" :title="`Aktifkan lagi ${picked?.name}?`" @close="dismiss">
      <template v-if="picked">
        <UiErrorSummary :errors="error ? [{ message: error }] : []" />
        <ul id="dn-retired-akibat" class="dn-retired__effects">
          <li>Kompetensi ini kembali ke kamus {{ jobRoleName }} dan skor lamanya dihitung lagi.</li>
          <li>Tekan "Sahkan kamus" sesudahnya supaya kompetensi ini ikut dihitung di Training Needs.</li>
          <li>Modul dan course yang diimpor ulang selama kompetensi ini pensiun perlu diimpor lagi.</li>
          <li>Memensiunkannya lagi hanya bisa lewat usulan atasan.</li>
        </ul>
        <div class="dn-retired__act">
          <UiButton :disabled="busy" @click="reactivate(picked)">Aktifkan lagi</UiButton>
          <UiButton variant="text" :disabled="busy" autofocus aria-describedby="dn-retired-akibat" @click="dismiss">Batal</UiButton>
        </div>
      </template>
    </UiDialog>
  </section>
</template>

<style>
.dn-retired { grid-column: 1 / -1; }
.dn-retired__done { margin: 0 0 8px; }
.dn-retired summary { cursor: pointer; color: var(--el-primary); font-weight: 500; }
.dn-retired__note { margin: 8px 0; }
.dn-retired__list { list-style: none; margin: 0; padding: 0; }
.dn-retired__effects { margin: 0; padding-left: 20px; list-style: disc; }
.dn-retired__effects li { margin-bottom: 6px; }
.dn-retired__act { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 20px; }
</style>
