<script setup lang="ts">
// Tab Karyawan di Training Needs (flag dashboard.people_first): mulai dari orangnya, baru gap-nya.
// Spek: docs/designs/ui-alur-modul.md bagian 6.3.
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import KartuKaryawan from '@/components/KartuKaryawan.vue'
import { ApiError } from '@/api/client'
import { UiChip, UiDataTable, UiErrorSummary, UiSegmented, type ChipTone, type UiColumn } from '@/ui'
import { gaps, type EmployeeGap, type EmployeeStatus, type EmployeeGapBoard } from './api'

const LABEL: Record<EmployeeStatus, { text: string; tone: ChipTone }> = {
  gap: { text: 'Punya gap', tone: 'critical' },
  above: { text: 'Di atas target', tone: 'success' },
  met: { text: 'Sesuai target', tone: 'neutral' },
  incomplete: { text: 'Belum lengkap dinilai', tone: 'review' },
}
const STATUSES = Object.keys(LABEL) as EmployeeStatus[]

const route = useRoute()
const router = useRouter()
const board = ref<EmployeeGapBoard | null>(null)
const error = ref('')
onMounted(async () => {
  try { board.value = (await gaps.employees()).data } catch (e) { error.value = e instanceof ApiError ? e.message : 'Daftar karyawan tidak bisa dimuat' }
})

const competency = computed(() => board.value?.workforce.competency ?? null)
const status = computed({
  get: () => (competency.value && STATUSES.includes(route.query.status as EmployeeStatus) ? (route.query.status as string) : 'semua'),
  set: (v: string) => {
    const query = { ...route.query, tab: 'karyawan', status: v }
    if (v === 'semua') delete (query as Record<string, unknown>).status
    void router.replace({ query })
  },
})
const options = computed(() => [
  { key: 'semua', label: `Semua (${board.value?.workforce.total ?? 0})` },
  ...STATUSES.map((s) => ({ key: s as string, label: `${LABEL[s].text} (${competency.value?.[s] ?? 0})` })),
])
const rows = computed(() => (board.value?.rows ?? []).filter((r) => status.value === 'semua' || r.status === status.value))

const columns = computed<UiColumn[]>(() => [
  { key: 'name', label: 'Karyawan', sortable: true },
  { key: 'jobRoleName', label: 'Jabatan', sortable: true },
  ...(competency.value ? [
    { key: 'status', label: 'Status' },
    { key: 'below', label: 'Di bawah target', align: 'right', sortable: true },
    { key: 'above', label: 'Di atas target', align: 'right', sortable: true },
    { key: 'assessed', label: 'Dinilai', align: 'right' },
  ] satisfies UiColumn[] : []),
  { key: 'interviews', label: 'Wawancara selesai', align: 'right' },
])
const interviews = (r: EmployeeGap) => (r.interviews?.assigned ? `${r.interviews.completed} dari ${r.interviews.assigned}` : 'Belum ditugaskan')
</script>

<template>
  <UiErrorSummary :errors="error ? [{ message: error }] : []" />
  <p v-if="!board && !error" class="el-muted" role="status">Memuat…</p>
  <template v-if="board">
    <KartuKaryawan :workforce="board.workforce" />
    <UiSegmented v-if="competency" v-model="status" :options="options" label="Saring menurut status" variant="chips" class="tna-gap tna-gap-b" />
    <UiDataTable :class="{ 'tna-gap': !competency }" :columns="columns" :rows="rows" row-key="id" caption="Karyawan" caption-hidden empty-text="Tidak ada karyawan dengan status ini.">
      <template #cell-name="{ row }">{{ row.name ?? '(tanpa nama)' }}</template>
      <template #cell-jobRoleName="{ row }">{{ row.jobRoleName ?? 'Belum ada jabatan' }}</template>
      <template #cell-status="{ row }"><UiChip v-if="row.status" :tone="LABEL[row.status].tone">{{ LABEL[row.status].text }}</UiChip></template>
      <template #cell-assessed="{ row }">{{ row.assessed }} dari {{ row.required }}</template>
      <template #cell-interviews="{ row }">{{ interviews(row) }}</template>
    </UiDataTable>
  </template>
</template>
