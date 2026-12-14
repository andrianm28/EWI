<script setup lang="ts">
// Toggletip (UI ringkas versi D, docs/designs/ui-ringkas-versi-d.md bagian 4): penjelasan singkat yang dibuka dengan klik.
// modern-web-guidance `tooltip` (bagian Toggletips + Accessibility): tombol bernama dengan aria-expanded,
// penjelasan role="tooltip" tepat setelah tombol di DOM, tanpa live region. Dibuka dengan klik/Enter (bukan hover:
// interestfor/popover="hint" belum Baseline). Esc dan klik di luar menutup; fokus tetap di tombol.
import { onBeforeUnmount, ref, useId, watch } from 'vue'
import UiIcon from './UiIcon.vue'
import type { IconName } from './icons'

withDefaults(defineProps<{ label: string; icon?: IconName }>(), { icon: 'info' })
const open = ref(false)
const root = ref<HTMLElement | null>(null)
const id = useId()

function onDoc(e: Event) { if (root.value && !root.value.contains(e.target as Node)) open.value = false }
function onKey(e: KeyboardEvent) { if (e.key === 'Escape' && open.value) { open.value = false; e.stopPropagation() } }
watch(open, (v) => {
  if (v) document.addEventListener('pointerdown', onDoc, true)
  else document.removeEventListener('pointerdown', onDoc, true)
})
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDoc, true))
</script>

<template>
  <span ref="root" class="el-tt" @keydown="onKey">
    <button type="button" class="el-tt__btn" :aria-label="label" :aria-expanded="open" :aria-controls="open ? id : undefined" @click="open = !open">
      <UiIcon :name="icon" :size="20" />
    </button>
    <span v-if="open" :id="id" role="tooltip" class="el-tt__pop"><slot /></span>
  </span>
</template>

<style>
.el-tt { position: relative; display: inline-flex; vertical-align: middle; }
.el-tt__btn {
  display: inline-grid; place-items: center; width: 32px; height: 32px; border: 0; border-radius: 50%;
  background: transparent; color: var(--el-on-surface-variant); cursor: pointer;
}
.el-tt__btn:hover { background: var(--el-surface-2); }
.el-tt__btn[aria-expanded='true'] { background: var(--el-surface-3); color: var(--el-on-surface); }
.el-tt__pop {
  position: absolute; top: calc(100% + 6px); left: 0; z-index: 10; width: max-content; max-width: 300px;
  padding: 8px 12px; border-radius: 8px; background: var(--el-inverse-surface, #2e3036); color: var(--el-inverse-on-surface, #fff);
  font-size: 13px; font-weight: 400; line-height: 1.45; box-shadow: 0 4px 12px rgb(0 0 0 / 25%);
}
</style>
