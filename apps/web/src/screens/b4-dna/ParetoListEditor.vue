<script setup lang="ts">
// Kompetensi Pareto §7: HR memilih paling banyak 10 kompetensi berlevel sebagai modul Pareto jabatan (urutan centang = peringkat).
// Atasan melihat daftarnya saja. Isi daftar tidak pernah diisi otomatis (PE-14 belum disetujui).
import { computed, onMounted, ref, watch } from 'vue'
import { ApiError } from '@/api/client'
import { UiButton, UiCard, UiChip, UiErrorSummary } from '@/ui'
import { paretoApi, type JobCompetency, type ParetoItem } from './pareto-api'

const MAX = 10
const props = defineProps<{ jobRoleId: string; editable: boolean }>()
const enabled = ref(true)
const list = ref<ParetoItem[]>([])
const comps = ref<JobCompetency[]>([])
const chosen = ref<string[]>([])
const busy = ref(false)
// daftar kompetensi belum termuat: simpan dinonaktifkan supaya daftar tidak tersimpan kosong
const loaded = ref(false)
const errors = ref<{ message: string }[]>([])
const notice = ref('')

async function load() {
  // jabatan berganti: keadaan lama dibuang dan jawaban jabatan sebelumnya yang datang terlambat diabaikan
  const jobRoleId = props.jobRoleId
  errors.value = []; notice.value = ''; loaded.value = false; enabled.value = true; chosen.value = []
  try {
    const [l, c] = await Promise.all([paretoApi.list(jobRoleId), props.editable ? paretoApi.competencies(jobRoleId) : Promise.resolve([])])
    if (jobRoleId !== props.jobRoleId) return
    list.value = l
    comps.value = c.filter((x) => x.kind === 'job' && x.programTier)
    chosen.value = l.map((x) => x.competencyId)
    loaded.value = true
  } catch (e) {
    if (jobRoleId !== props.jobRoleId) return
    if (e instanceof ApiError && [403, 404].includes(e.status)) enabled.value = false
    else errors.value = [{ message: (e as Error).message }]
  }
}
onMounted(load)
watch(() => props.jobRoleId, load)

const full = computed(() => chosen.value.length >= MAX)
function toggle(id: string, on: boolean) {
  chosen.value = on ? [...chosen.value.filter((x) => x !== id), id] : chosen.value.filter((x) => x !== id)
}
const rankOf = (id: string) => chosen.value.indexOf(id) + 1
async function save() {
  errors.value = []; notice.value = ''; busy.value = true
  try {
    list.value = await paretoApi.save(props.jobRoleId, chosen.value)
    notice.value = `Daftar Pareto disimpan: ${list.value.length} modul.`
  } catch (e) { errors.value = [{ message: (e as Error).message }] } finally { busy.value = false }
}
</script>

<template>
  <UiCard v-if="enabled" data-testid="dn-pareto-list">
    <div class="cc-row cc-cardhead">
      <h2 class="el-h3">Modul Pareto</h2>
      <UiChip v-if="editable" tone="neutral">{{ chosen.length }} dari {{ MAX }}</UiChip>
    </div>
    <UiErrorSummary v-if="errors.length" :errors="errors" />
    <p role="status" class="el-muted" :class="{ 'el-sr-only': !notice }">{{ notice }}</p>
    <template v-if="editable">
      <p class="el-muted cc-cardsub">Pilih modul utama jabatan ini. Urutan centang menjadi peringkat. Hanya modul yang punya Level Program yang bisa dipilih.</p>
      <fieldset class="dn-pareto-set">
        <legend class="el-sr-only">Modul Pareto jabatan</legend>
        <label v-for="c in comps" :key="c.id" class="el-check">
          <input type="checkbox" :checked="chosen.includes(c.id)" :disabled="busy || (full && !chosen.includes(c.id))" @change="toggle(c.id, ($event.target as HTMLInputElement).checked)">
          <span><span class="el-mono el-muted">{{ c.code ?? '–' }}</span> {{ c.name }}<span v-if="rankOf(c.id) > 0" class="el-muted"> · peringkat {{ rankOf(c.id) }}</span></span>
        </label>
      </fieldset>
      <p v-if="!comps.length" class="el-muted">Belum ada modul berlevel di kamus jabatan ini.</p>
      <div class="cc-actions"><UiButton size="sm" :disabled="busy || !loaded" @click="save">Simpan daftar Pareto</UiButton></div>
    </template>
    <template v-else>
      <ol v-if="list.length" class="cc-list"><li v-for="c in list" :key="c.competencyId">{{ c.name }}</li></ol>
      <p v-else class="el-muted">HR belum mengatur modul Pareto jabatan ini.</p>
    </template>
  </UiCard>
</template>

<style scoped>
.dn-pareto-set { border: 0; padding: 0; margin: 8px 0; display: grid; gap: 6px; }
</style>
