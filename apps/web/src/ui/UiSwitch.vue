<script setup lang="ts">
// Sakelar mockup `.sw2` (POC30 B6, TEN-4): tombol `role="switch"` + `aria-checked` (pola APG switch).
// Bukan `<input type="checkbox" switch>`: atribut `switch` hanya didukung Safari (modern-web-guidance `switch`),
// sedangkan tiket meminta peran switch dan mockup memakai tombol. Spek: docs/designs/poc30-pb.md §3.6.
// `pending` (mis. sedang menyimpan): tidak bisa diubah tetapi tetap fokusable lewat `aria-disabled`, bukan `disabled`,
// supaya sakelar yang baru ditekan tidak kehilangan fokus (pola `pending` UiSegmented, B0 §4)
const props = defineProps<{ modelValue: boolean; label: string; disabled?: boolean; pending?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()
const flip = () => { if (!props.disabled && !props.pending) emit('update:modelValue', !props.modelValue) }
</script>

<template>
  <button
    type="button" role="switch" :aria-checked="modelValue ? 'true' : 'false'" :aria-label="label" :disabled="disabled" :aria-disabled="pending ? 'true' : undefined"
    :class="['el-switch', { 'is-on': modelValue }]" @click="flip"
  ><i aria-hidden="true" /></button>
</template>

<style>
.el-switch {
  position: relative; flex: none; inline-size: 40px; block-size: 22px; padding: 0; border: 0; border-radius: 11px;
  background: var(--el-surface-3); box-shadow: inset 0 0 0 1px var(--el-outline); cursor: pointer;
}
.el-switch i {
  position: absolute; inset-block-start: 3px; inset-inline-start: 3px; inline-size: 16px; block-size: 16px; border-radius: 50%;
  background: var(--el-outline); box-shadow: var(--el-shadow-sm);
}
/* WCAG 1.4.11: kenop mati = outline di atas surface-3, kenop menyala = on-primary di atas primary (kontras >= 3:1). */
.el-switch.is-on { background: var(--el-primary); box-shadow: none; }
.el-switch.is-on i { inset-inline-start: 21px; background: var(--el-on-primary); }
.el-switch:focus-visible { outline: 2px solid var(--el-primary); outline-offset: 2px; }
.el-switch:disabled { opacity: 0.38; cursor: not-allowed; }
.el-switch[aria-disabled="true"] { opacity: 0.6; cursor: progress; }
@media (prefers-reduced-motion: no-preference) { .el-switch i { transition: inset-inline-start 0.15s; } }
</style>
