<script setup lang="ts">
// Pilihan jawaban mockup `.ac` (POC30 B4, T3): tombol berbingkai radius 8 dalam grup berlabel. Satu klik = satu jawaban.
// Gaya disalin dari screens/b6-iv/iv.css (P8 R13, AIV-8).
//   <UiChoiceGroup :options="['Ya', 'Tidak']" label="Pilihan jawaban" @choose="jawab" />
defineProps<{ options: string[]; label: string; disabled?: boolean }>()
const emit = defineEmits<{ choose: [option: string] }>()
</script>

<template>
  <div class="el-acs" role="group" :aria-label="label">
    <button v-for="(o, i) in options" :key="`${i}-${o}`" type="button" class="el-ac" :disabled="disabled" @click="emit('choose', o)">{{ o }}</button>
  </div>
</template>

<style>
.el-acs { display: flex; flex-wrap: wrap; gap: 8px; margin: 16px 0 8px; }
.el-ac {
  display: inline-flex; align-items: center; min-height: 36px; padding: 8px 14px; border-radius: 8px; text-align: left;
  border: 1px solid var(--el-outline); background: var(--el-surface-card); color: var(--el-on-surface); font: inherit; cursor: pointer;
}
.el-ac:hover:not(:disabled) { background: var(--el-surface-2); }
.el-ac:disabled { color: var(--el-outline); cursor: not-allowed; }
/* Isian jawaban wawancara (`.iv-answer`, iv.css) langsung setelah grup: jarak 8px dari margin bawah grup saja,
   sama seperti `.iv-acs + .iv-answer` di iv.css. Satu tempat untuk CC dan LIM (POC30 B4). */
.el-acs + .iv-answer { margin-top: 0; }
.el-ac:focus-visible { outline: 2px solid var(--el-primary); outline-offset: 2px; }
</style>
