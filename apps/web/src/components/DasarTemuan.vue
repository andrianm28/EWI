<script setup lang="ts">
// UAT 11 (MoM 23 Des 4.5): dasar temuan AI. Kesimpulan konkret, rujukan model kompetensi, dan alasan keyakinan.
// Dipakai di ringkasan karyawan (B6), antrean HR, dan tinjauan per gap (B7). Tampil hanya bila API mengirim `basis`
// (flag tna.finding_basis). Keputusan pengguna 31 Des: di bawah batas, hasil ditandai belum cukup yakin dan HR memilih
// meminta wawancara ulang atau menerimanya setelah diperiksa. Spek: docs/designs/uat11-kesimpulan-rujukan-keyakinan.md
import { computed } from 'vue'
import UiNote from '@/ui/UiNote.vue'
import UiButton from '@/ui/UiButton.vue'
import type { FindingBasis, ReinterviewInfo } from '@/api/lna'

const props = defineProps<{
  basis: FindingBasis; confidenceMin?: number; belowConfidenceMin?: boolean
  /** Hanya untuk HR: ada bila temuan draf di bawah batas dan berasal dari wawancara satu gap */
  reinterview?: ReinterviewInfo; busy?: boolean
  /** Temuan sudah diputus HR: tanda di bawah batas jadi keterangan saja, tanpa ajakan */
  decided?: boolean
}>()
defineEmits<{ reinterview: [] }>()

const refText = (r: FindingBasis['references'][number]) => (r.indicator ? `${r.name}: ${r.indicator}` : r.name)
const showRefs = computed(() => props.basis.references.length > 0 || props.basis.noModelBasis)
const reason = computed(() => [props.basis.confidenceReason, props.basis.combinedNote].filter(Boolean).join(' '))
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
      <template v-if="basis.confidenceReason">
        <dt>Alasan keyakinan</dt>
        <dd>{{ reason }}</dd>
      </template>
      <!-- Layar per gap tidak menerima alasan keyakinan (PO-6 A); kalimat gabungan tidak memuat isi jawaban -->
      <template v-else-if="basis.combinedNote">
        <dt>Catatan keyakinan</dt>
        <dd>{{ basis.combinedNote }}</dd>
      </template>
    </dl>
    <UiNote v-if="belowConfidenceMin && confidenceMin" tone="warning" class="el-basis__note">
      <template v-if="decided">Keyakinan AI di bawah batas {{ Math.round(confidenceMin * 100) }}%.</template>
      <template v-else>Belum cukup yakin: keyakinan AI di bawah batas {{ Math.round(confidenceMin * 100) }}%. Minta wawancara ulang, atau terima setelah diperiksa.</template>
    </UiNote>
    <template v-if="reinterview">
      <div v-if="reinterview.runsLeft > 0" class="el-basis__actions">
        <UiButton variant="outlined" size="sm" :disabled="busy" @click="$emit('reinterview')">Minta wawancara ulang (sisa {{ reinterview.runsLeft }})</UiButton>
      </div>
      <p v-else class="el-muted el-basis__limit">
        Batas {{ reinterview.limit }} wawancara untuk gap ini sudah habis. Periksa temuan ini lalu setujui, ubah, atau tolak.
      </p>
    </template>
  </div>
</template>

<style>
.el-basis { margin-top: 8px; font-size: 0.875rem; }
.el-basis__list { display: grid; grid-template-columns: max-content 1fr; gap: 4px 12px; margin: 0; }
.el-basis__list dt { color: var(--el-on-surface-variant); }
.el-basis__list dd { margin: 0; }
.el-basis__note, .el-basis__actions, .el-basis__limit { margin-top: 8px; margin-bottom: 0; }
</style>
