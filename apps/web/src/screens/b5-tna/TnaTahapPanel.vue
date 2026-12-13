<script setup lang="ts">
// B5b (docs/designs/b5b-gap-per-tahap.md bagian 7): Competency Lag per tahap Plan-Evaluate, tahap gap terbesar per
// karyawan, dan Curriculum Mismatch di tab Ringkasan Training Needs. Hanya dirender bila flag tna.stage_lag menyala
// (dicek pemanggil). Data dimuat sendiri, terpisah dari papan gap, supaya galat di sini tidak menggagalkan papan.
import { computed, onMounted, ref } from 'vue'
import { ApiError } from '@/api/client'
import { UiCard, UiChip, UiDataTable, UiErrorSummary, UiNote, UiProgressBar, formatScore, type UiColumn } from '@/ui'
import { gaps, type MismatchRow, type Stage, type StageBoard } from './api'
import { gapScore } from './labels'

const STAGE_LABEL: Record<Stage, string> = { plan: 'Plan', organize: 'Organize', implement: 'Implement', monitor: 'Monitor', evaluate: 'Evaluate' }
const board = ref<StageBoard | null>(null)
const mismatch = ref<MismatchRow[]>([])
const error = ref('')
const loaded = ref(false)

onMounted(async () => {
  try {
    const [s, m] = await Promise.all([gaps.stages(), gaps.curriculumMismatch()])
    board.value = s.data
    mismatch.value = m.data.rows
  } catch (e) { error.value = e instanceof ApiError ? e.message : 'Gap per tahap tidak bisa dimuat' }
  loaded.value = true
})

const hasStages = computed(() => (board.value?.stages ?? []).some((x) => x.competencies > 0))
// Kamus sudah bertahap tetapi belum ada baris dihitung: menunggu pengesahan ulang (A7) atau penilaian, bukan impor ulang
const waitingRows = computed(() => !hasStages.value && (board.value?.taggedCompetencies ?? 0) > 0)
// Lebar batang relatif terhadap skala skor 0-4 (SCORE_MAX di modules/tna/gaps.js); lag = selisih skor rata-rata
const STAGES = Object.keys(STAGE_LABEL) as Stage[]
const width = (lag: number | null) => ((lag ?? 0) / 4) * 100
const lagText = (lag: number | null) => (lag === null ? '–' : formatScore(lag))

const learnerCols: UiColumn[] = [
  { key: 'name', label: 'Karyawan', sortable: true },
  { key: 'largestStage', label: 'Tahap gap terbesar' },
  ...STAGES.map((st) => ({ key: st, label: STAGE_LABEL[st], align: 'right' as const, mono: true })),
]
const learnerRows = computed(() => board.value?.learners ?? [])
</script>

<template>
  <section aria-label="Gap per tahap Plan sampai Evaluate" :aria-busy="!loaded" class="tna-gap" data-testid="tna-tahap">
    <UiErrorSummary :errors="error ? [{ message: error }] : []" />
    <div v-if="loaded && !error" class="el-grid el-grid-2">
      <UiCard>
        <h2 class="tna-h2">Competency Lag per tahap</h2>
        <p class="el-muted tna-small">Rata-rata gap kompetensi di tiap tahap alur kerja terhadap standar DACUM (skala skor 0–4).</p>
        <template v-if="hasStages">
          <ul class="tna-tahap" role="list">
            <li v-for="s in board!.stages" :key="s.stage" class="tna-dist" :data-testid="`tahap-${s.stage}`">
              <div class="tna-row">
                <span>{{ STAGE_LABEL[s.stage] }}<UiChip v-if="board!.largestStage === s.stage" tone="critical" class="tna-tahap__tanda">Gap terbesar</UiChip></span>
                <span class="el-mono">{{ lagText(s.lag) }}</span>
              </div>
              <UiProgressBar :value="width(s.lag)" :tone="board!.largestStage === s.stage ? 'critical' : 'primary'" :label="`Lag ${STAGE_LABEL[s.stage]}: ${lagText(s.lag)}`" />
            </li>
          </ul>
          <UiNote v-if="board!.untaggedCompetencies" class="tna-gap">{{ board!.untaggedCompetencies }} kompetensi belum punya tahap dan tidak dihitung di sini.</UiNote>
        </template>
        <p v-else-if="waitingRows" class="el-muted" data-testid="tahap-menunggu">Kamus sudah punya data tahap, tetapi belum ada kompetensi bertahap yang disahkan dan dinilai. Sahkan kamus dan lengkapi hasil asesmen.</p>
        <p v-else class="el-muted" data-testid="tahap-kosong">Kamus belum punya data tahap. Impor kolom Tahap di kamus kompetensi.</p>
      </UiCard>

      <UiCard>
        <h2 class="tna-h2">Curriculum Mismatch</h2>
        <template v-if="mismatch.length">
          <p class="el-muted tna-small">Gap ini belum punya materi di katalog. Siapkan materi baru atau pilih vendor.</p>
          <ul class="tna-iconlist" role="list" data-testid="tna-mismatch">
            <li v-for="m in mismatch" :key="m.competencyId">
              <span class="el-mono">{{ m.code ?? '–' }}</span> {{ m.name }}
              <span class="el-muted">· {{ m.stage ? STAGE_LABEL[m.stage] : 'tanpa tahap' }} · gap {{ gapScore(m.gapPct) }} · {{ m.peopleWithGap }} orang</span>
            </li>
          </ul>
        </template>
        <p v-else class="el-muted" data-testid="tna-mismatch-kosong">Semua gap sudah punya materi di katalog.</p>
      </UiCard>
    </div>

    <UiCard v-if="loaded && !error && learnerRows.length" class="tna-gap">
      <h2 class="tna-h2">Tahap gap terbesar per karyawan</h2>
      <UiDataTable :columns="learnerCols" :rows="learnerRows" row-key="id" caption="Tahap gap terbesar per karyawan" caption-hidden empty-text="Belum ada penilaian bertahap.">
        <template #cell-name="{ row }">{{ row.name }}<template v-if="row.self"> (saya)</template></template>
        <template #cell-largestStage="{ row }">{{ row.largestStage ? STAGE_LABEL[row.largestStage as Stage] : '–' }}</template>
        <template v-for="st in STAGES" :key="st" #[`cell-${st}`]="{ row }">{{ lagText(row.lags[st]) }}</template>
      </UiDataTable>
    </UiCard>
  </section>
</template>

<style>
.tna-tahap { list-style: none; margin: 0; padding: 0; }
.tna-tahap__tanda { margin-left: 8px; }
</style>
