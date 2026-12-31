<script setup lang="ts">
// Empat angka yang dimulai dari karyawan (UAT 23 Des butir 8 dan 9), sama di dashboard dan Training Needs.
// null = modul sumbernya tertutup: tampil kosong dengan sebabnya, bukan nol.
import { computed } from 'vue'
import type { Workforce } from '@/api/dashboard'
import { EMPTY, formatNumber } from '@/ui'

const props = defineProps<{ workforce: Workforce; tautan?: boolean }>()
const OFF = 'Modul belum aktif'
const cards = computed(() => {
  const { total, competency: c, interviews: i } = props.workforce
  return [
    { label: 'Total karyawan', value: formatNumber(total), note: 'dalam cakupan Anda', status: '' },
    { label: 'Punya gap kompetensi', value: c ? formatNumber(c.gap) : EMPTY, note: c ? 'orang di bawah target jabatan' : OFF, status: c ? 'gap' : null },
    { label: 'Di atas target', value: c ? formatNumber(c.above) : EMPTY, note: c ? 'orang melebihi target jabatan' : OFF, status: c ? 'above' : null },
    { label: 'Wawancara selesai', value: i ? formatNumber(i.completed) : EMPTY, note: i ? `dari ${formatNumber(i.assigned)} ditugaskan` : OFF, status: null },
  ]
})
</script>

<template>
  <div class="el-grid el-grid-4">
    <div v-for="k in cards" :key="k.label" class="el-card el-kpi orang-kpi" data-testid="kpi-karyawan">
      <div class="el-kpi__label">
        <RouterLink v-if="tautan && k.status !== null" class="orang-kpi__tautan" :to="{ name: 'tna', query: { tab: 'karyawan', ...(k.status ? { status: k.status } : {}) } }">{{ k.label }}</RouterLink>
        <template v-else>{{ k.label }}</template>
      </div>
      <div class="el-kpi__value">{{ k.value }}</div>
      <div class="el-kpi__note">{{ k.note }}</div>
    </div>
  </div>
</template>

<style>
.orang-kpi { position: relative; }
.orang-kpi__tautan { color: inherit; }
/* Seluruh kartu bisa ditekan, tetapi nama tautannya tetap hanya label kartu */
.orang-kpi__tautan::after { content: ''; position: absolute; inset: 0; border-radius: inherit; }
.orang-kpi:has(.orang-kpi__tautan):hover { background: var(--el-surface-1); }
</style>
