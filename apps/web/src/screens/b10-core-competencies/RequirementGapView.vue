<script setup lang="ts">
// Detail gap persyaratan Core Competencies (P-C TD-1, spek docs/designs/poc30-pc.md 6.1; mockup cabang `vg` M:1882-1885).
// Data dari GET /api/cca/overview yang sudah ada (HR saja, tenant dari sesi); persyaratan bukan data per karyawan.
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { cca, CLASS_LABEL, CLASS_TONE, fmt, GAP_CRITICAL, type GroupKey, type OverviewGroup, type OverviewRow } from '@/api/cca'
import AppShell from '@/components/AppShell.vue'
import { EMPTY, UiBreadcrumb, UiButton, UiCard, UiChip, UiErrorSummary, UiIcon, UiKpiCard } from '@/ui'
import '../b5-tna/tna.css'

const route = useRoute()
const GROUP_CRUMB: Record<GroupKey, { label: string; to: { name: string; query?: Record<string, string> } }> = {
  vm: { label: 'Corporate Vision & Mission', to: { name: 'cc' } },
  values: { label: 'Corporate Values', to: { name: 'cc', query: { tab: 'val' } } },
}
const HYPOTHESES = [
  'Pengetahuan atau keterampilan belum cukup (kandidat pelatihan).',
  'Panduan, template, atau alat belum memadai (kandidat perbaikan).',
  'Beban kerja atau proses menghambat penerapan (kandidat perbaikan).',
]

const found = ref<{ group: GroupKey; source: OverviewGroup; row: OverviewRow } | null>(null)
const loading = ref(true)
const errors = ref<{ message: string }[]>([])

// Penanda permintaan: hasil yang tiba setelah id/asal berganti diabaikan (review diff P-C)
let seq = 0
async function load() {
  const mine = ++seq
  loading.value = true; errors.value = []; found.value = null
  const id = typeof route.query.id === 'string' ? route.query.id : ''
  // Grup pertama dari asal; bila baris tidak ada di sana, grup lain juga dicari
  const order: GroupKey[] = route.query.asal === 'ccval' ? ['values', 'vm'] : ['vm', 'values']
  try {
    for (const group of order) {
      const data = await cca.overview(group)
      if (mine !== seq) return
      for (const source of data.groups) {
        const row = source.rows.find((r) => r.id === id)
        if (row) { found.value = { group, source, row }; return }
      }
    }
    errors.value = [{ message: 'Persyaratan tidak ditemukan. Buka dari tabel Core Competencies.' }]
  } catch (e) { if (mine === seq) errors.value = [{ message: (e as Error).message }] } finally { if (mine === seq) loading.value = false }
}
onMounted(load)
// Hanya selama masih di layar ini: saat pindah ke /cc (Ubah persyaratan, breadcrumb) query berubah tanpa perlu memuat ulang
watch(() => [route.query.id, route.query.asal], () => { if (route.name === 'cc-gap') void load() })

const crumbs = computed(() => [
  found.value ? GROUP_CRUMB[found.value.group] : GROUP_CRUMB[route.query.asal === 'ccval' ? 'values' : 'vm'],
  { label: 'Detail gap' },
])
const sub = computed(() => {
  const s = found.value?.source
  if (!s) return ''
  return s.kind === 'value' ? `Nilai: ${s.title}` : s.kind === 'vision' ? 'Corporate Vision' : 'Corporate Mission'
})
const kpis = computed(() => {
  const r = found.value?.row
  if (!r) return []
  const gap = r.gap === null ? EMPTY : r.gap > 0 ? `−${fmt(r.gap)}` : '0'
  return [
    { l: 'Target', v: fmt(r.targetScore), critical: false },
    { l: 'Aktual', v: fmt(r.actualScore), critical: false },
    { l: 'Gap', v: gap, critical: (r.gap ?? 0) >= GAP_CRITICAL },
  ]
})
const evidence = computed(() => {
  const r = found.value?.row
  if (!r) return ''
  return r.actualScore === null ? 'Nilai aktual belum diisi.' : `Skor asesmen ${fmt(r.actualScore)} dari target ${fmt(r.targetScore)}.`
})
const editTo = computed(() => {
  const f = found.value
  if (!f) return { name: 'cc' }
  return { name: 'cc', query: f.group === 'values' ? { tab: 'val', ubah: f.row.id } : { ubah: f.row.id } }
})
</script>

<template>
  <AppShell>
    <UiBreadcrumb :items="crumbs" />
    <p v-if="loading && !found" class="el-muted" role="status">Memuat detail gap…</p>
    <UiErrorSummary :errors="errors" />
    <template v-if="found">
      <div class="tna-row tna-head">
        <div>
          <UiChip>{{ found.group === 'values' ? 'Gap nilai korporasi' : 'Gap visi & misi' }}</UiChip>
          <h1 class="tna-h1">{{ found.row.name }}</h1>
          <p class="el-muted">{{ sub }}</p>
        </div>
        <UiChip :tone="CLASS_TONE[found.row.classification]">{{ CLASS_LABEL[found.row.classification] }}</UiChip>
      </div>
      <div class="el-grid el-grid-3 tna-gap" data-testid="cc-gap-kpi">
        <UiKpiCard v-for="k in kpis" :key="k.l" :label="k.l" :value="k.v" :tone="k.critical ? 'critical' : undefined" />
      </div>
      <div class="el-grid el-grid-2 tna-gap">
        <UiCard>
          <h2 id="cc-gap-bukti" class="tna-h2">Bukti yang terdeteksi</h2>
          <ul class="tna-iconlist" aria-labelledby="cc-gap-bukti">
            <li><UiIcon name="insights" class="tna-iconlist__ikon tna-iconlist__ikon--bukti" />{{ evidence }}</li>
          </ul>
        </UiCard>
        <UiCard>
          <h2 id="cc-gap-hipotesis" class="tna-h2">Hipotesis awal (belum terverifikasi)</h2>
          <ul class="tna-iconlist" aria-labelledby="cc-gap-hipotesis">
            <li v-for="h in HYPOTHESES" :key="h"><UiIcon name="help" class="tna-iconlist__ikon tna-iconlist__ikon--hipotesis" />{{ h }}</li>
          </ul>
          <p class="el-muted tna-small">Gap hanya menunjukkan adanya masalah. Penyebabnya dicari lewat wawancara.</p>
        </UiCard>
      </div>
      <UiButton variant="outlined" class="tna-gap" :to="editTo">Ubah persyaratan</UiButton>
    </template>
  </AppShell>
</template>
