<script setup lang="ts">
// Tag saring pilih-satu (UI ringkas versi D, spek bagian 4): pengganti kartu angka. Tombol aria-pressed dalam grup berlabel.
defineProps<{ items: { key: string; label: string; count: number }[]; label: string }>()
const model = defineModel<string>({ required: true })
</script>

<template>
  <div class="el-ftags" role="group" :aria-label="label">
    <button v-for="t in items" :key="t.key" type="button" :class="['el-ftag', { 'el-ftag--on': model === t.key }]" :aria-pressed="model === t.key" @click="model = t.key">
      {{ t.label }} <b class="el-mono">{{ t.count }}</b>
    </button>
  </div>
</template>

<style>
.el-ftags { display: flex; flex-wrap: wrap; gap: 8px; }
.el-ftag {
  display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 12px; border-radius: 16px;
  border: 1px solid var(--el-outline); background: var(--el-surface-card, var(--el-surface)); color: var(--el-on-surface);
  font: inherit; font-size: 13px; cursor: pointer;
}
.el-ftag:hover { background: var(--el-surface-2); }
.el-ftag--on { background: var(--el-secondary-container, var(--el-primary-container)); border-color: var(--el-primary); font-weight: 500; }
</style>
