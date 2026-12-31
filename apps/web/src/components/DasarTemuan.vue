<script setup lang="ts">
// UAT 11 (MoM 23 Des 4.5): dasar temuan AI. Kesimpulan konkret, rujukan model kompetensi, dan alasan keyakinan.
// Dipakai di ringkasan karyawan (B6), antrean HR, dan tinjauan per gap (B7). Tampil hanya bila API mengirim `basis`
// (flag tna.finding_basis). Spek: docs/designs/uat11-kesimpulan-rujukan-keyakinan.md
import { computed } from 'vue'
import UiNote from '@/ui/UiNote.vue'
import type { FindingBasis } from '@/api/lna'

const props = defineProps<{ basis: FindingBasis; confidenceMin?: number; belowConfidenceMin?: boolean }>()

const refText = (r: FindingBasis['references'][number]) => (r.indicator ? `${r.name}: ${r.indicator}` : r.name)
const reason = computed(() => [props.basis.confidenceReason, props.basis.combinedNote].filter(Boolean).join(' '))
const showRefs = computed(() => props.basis.references.length > 0 || props.basis.noModelBasis)
</script>

<template>
  <div role="group" aria-label="Dasar temuan AI" class="el-basis">
    <dl class="el-basis__list">
      <template v-if="basis.conclusion">
        <dt>Kesimpulan</dt>
        <dd>{{ basis.conclusion }}</dd>
      </template>
      <template v-if="showRefs">
        <dt>Rujukan model kompetensi</dt>
        <dd v-if="basis.references.length">
          <template v-for="(r, i) in basis.references" :key="i"><template v-if="i">; </template>{{ refText(r) }}</template>
        </dd>
        <dd v-else>Tidak ada dasar di model kompetensi</dd>
      </template>
      <template v-if="reason">
        <dt>Alasan keyakinan</dt>
        <dd>{{ reason }}</dd>
      </template>
    </dl>
    <UiNote v-if="belowConfidenceMin && confidenceMin" tone="warning" class="el-basis__note">
      Di bawah batas keyakinan {{ Math.round(confidenceMin * 100) }}%: periksa lebih teliti.
    </UiNote>
  </div>
</template>

<style>
.el-basis { margin-top: 8px; font-size: 0.875rem; }
.el-basis__list { display: grid; grid-template-columns: max-content 1fr; gap: 4px 12px; margin: 0; }
.el-basis__list dt { color: var(--el-on-surface-variant); }
.el-basis__list dd { margin: 0; }
.el-basis__note { margin-top: 8px; }
</style>
