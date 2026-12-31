<script setup lang="ts">
// PK-U1: dialog "Ambil dari katalog course" (docs/designs/pk-u1-katalog-rencana-belajar.md 3.3). HR memilih satu course
// dari katalog modul Pareto bila tidak ada course yang cocok otomatis. Memilih radio tidak menyimpan apa pun; course
// baru dipasang ke rencana saat HR menekan tombol utama kartu solusi (guide modern-web-guidance `forms`: tanpa auto-submit).
import { computed, ref, watch } from 'vue'
import { ApiError } from '@/api/client'
import { lna, type ReviewCatalogItem, type ReviewGapQuery } from '@/api/lna'
import { UiButton, UiChip, UiDialog, UiErrorSummary } from '@/ui'

/** `target`: temuan yang mendapat course ini, mis. "2 temuan: Komunikasi" */
const props = defineProps<{ open: boolean; gap: ReviewGapQuery | null; selectedId?: string | null; target?: string }>()
const emit = defineEmits<{ close: []; choose: [course: ReviewCatalogItem] }>()

const items = ref<ReviewCatalogItem[]>([])
const loading = ref(false)
const errors = ref<{ message: string }[]>([])
const query = ref('')
const selected = ref('')
// label sumber sama dengan Konfigurasi organisasi (ConfigView LMS_LABEL)
const SOURCE_LABEL: Record<string, string> = { elitementor: 'EliteMentor', moodle: 'Moodle' }

let seq = 0
async function load() {
  if (!props.gap) return
  const mine = ++seq
  loading.value = true; errors.value = []; items.value = []
  try {
    const res = await lna.reviewCatalog(props.gap)
    if (mine === seq) items.value = res.data
  } catch (e) {
    if (mine === seq) errors.value = [{ message: e instanceof ApiError ? e.message : 'Katalog tidak bisa dimuat' }]
  } finally { if (mine === seq) loading.value = false }
}
watch(() => props.open, (open) => { if (open) { query.value = ''; selected.value = props.selectedId ?? ''; load() } }, { immediate: true })

const norm = (s: string) => s.toLocaleLowerCase('id').trim()
const shown = computed(() => {
  const q = norm(query.value)
  return q ? items.value.filter((c) => norm(`${c.title} ${c.ref}`).includes(q)) : items.value
})
// hanya course yang terlihat bisa dipakai: pilihan yang tersembunyi oleh pencarian tidak terkirim diam-diam
const chosen = computed(() => shown.value.find((c) => c.id === selected.value) ?? null)

function submit() {
  if (!chosen.value) return
  emit('choose', chosen.value)
}
</script>

<template>
  <UiDialog :open="open" title="Ambil dari katalog course" @close="emit('close')">
    <form class="b7-chooser" @submit.prevent="submit">
      <search>
        <label for="b7-cari-course" class="b7-chooser__label">Cari course</label>
        <input
          id="b7-cari-course" v-model="query" type="search" class="el-input" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false"
          aria-describedby="b7-chooser-bantu"
        >
      </search>
      <p id="b7-chooser-bantu" class="el-muted b7-small b7-gap-s">
        Course dipasang saat Anda menekan tombol berikutnya.<template v-if="target"> Course ini untuk {{ target }}.</template>
      </p>
      <UiErrorSummary v-if="errors.length" :errors="errors" />
      <p v-if="loading" class="el-muted" aria-busy="true">Memuat…</p>
      <fieldset v-else class="b7-chooser__list">
        <legend class="b7-chooser__label">Course di katalog</legend>
        <p v-if="!shown.length && !errors.length" class="el-muted">Tidak ada course yang cocok dengan pencarian.</p>
        <div v-for="c in shown" :key="c.id" class="b7-chooser__item">
          <input :id="`b7-course-${c.id}`" v-model="selected" type="radio" name="b7-course" :value="c.id">
          <label :for="`b7-course-${c.id}`" class="b7-chooser__text">
            <span class="b7-mod__name">{{ c.title }}</span>
            <span class="el-muted b7-small"><span class="el-mono">{{ c.ref }}</span> · {{ SOURCE_LABEL[c.source] ?? c.source }}</span>
            <span v-if="c.modules.length" class="b7-row b7-gap-xs">
              <UiChip v-for="m in c.modules" :key="m.code" :tone="c.related ? 'training' : 'neutral'">Modul {{ m.code }}</UiChip>
            </span>
          </label>
        </div>
      </fieldset>
      <div class="b7-row b7-gap-m">
        <UiButton type="submit" :disabled="!chosen">Pakai course ini</UiButton>
        <UiButton variant="text" @click="emit('close')">Batal</UiButton>
      </div>
    </form>
  </UiDialog>
</template>
