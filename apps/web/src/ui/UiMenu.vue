<script setup lang="ts">
// Menu tombol (POC30 B5, IN-8): pemicu + daftar perintah di popover, pola menu button WAI-ARIA.
// modern-web-guidance `menu`: popover="auto" tepat setelah pemicu, fokus dipindah di event `toggle`, Esc dan klik luar
// ditangani light dismiss bawaan. `focusgroup` baru di Chrome 150, jadi jalur cadangan panduan dipakai untuk semua
// peramban: peran menu/menuitem eksplisit dan skrip panah/Home/End. Pemicu memakai `popovertarget` (cadangan panduan
// untuk invoker command, dukungan lebih panjang). Spek: docs/designs/poc30-pb.md §3.5.
//   <UiMenu :items="[{ value: 'done', label: 'Selesai' }]" label="Ubah status" chip="review" @select="pilih">Berjalan</UiMenu>
import { computed, nextTick, onBeforeUnmount, ref, useId } from 'vue'
import UiIcon from './UiIcon.vue'
import type { ChipTone } from './tones'

const props = defineProps<{
  items: { value: string; label: string }[]
  /** Nama aksesibel tombol pemicu; juga menamai menu. */
  label: string
  /** Pemicu tampil sebagai chip terisi bernada ini + ikon panah (chip status yang bisa diubah, IN-8). */
  chip?: ChipTone
  disabled?: boolean
  /** Sedang menyimpan: menu tidak dibuka, pemicu tetap fokusable (`aria-disabled`, pola `pending` B0 §4). */
  pending?: boolean
}>()
const emit = defineEmits<{ select: [value: string] }>()
// Komponen berakar ganda (pemicu + popover): atribut pemakai (class, data-testid) diteruskan ke pemicu
defineOptions({ inheritAttrs: false })

const uid = useId()
const triggerId = `${uid}-pemicu`
const menuId = `${uid}-menu`
const anchor = computed(() => `--el-menu-${uid.replace(/[^a-zA-Z0-9_-]/g, '')}`)
const triggerEl = ref<HTMLButtonElement | null>(null)
const menuEl = ref<HTMLElement | null>(null)
const open = ref(false)
let enterOnOpen = false
const anchored = typeof CSS !== 'undefined' && CSS.supports('position-area: block-end')

const menuItems = () => [...(menuEl.value?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])]
const focusAt = (i: number) => { const list = menuItems(); list[(i + list.length) % list.length]?.focus({ preventScroll: true }) }

// Klik dari Enter/Space punya detail 0: buka lewat papan ketik masuk ke menu; klik penunjuk tidak
function onTriggerClick(e: MouseEvent) {
  if (props.pending) { e.preventDefault(); return } // mencegah popovertarget membuka
  enterOnOpen = e.detail === 0
}
function onTriggerKeydown(e: KeyboardEvent) {
  // Menu yang dibuka klik penunjuk tidak memindah fokus; Tab dari pemicu menutupnya dan fokus lanjut seperti biasa.
  // Bukan focusout: klik padding menu di dalam baris tabel memindah fokus ke baris (leluhur) dan akan menutup menu.
  if (e.key === 'Tab') { if (menuEl.value?.matches(':popover-open')) menuEl.value.hidePopover(); return }
  if (e.key !== 'ArrowDown' || props.disabled || props.pending) return
  e.preventDefault()
  if (open.value) { focusAt(0); return }
  enterOnOpen = true
  triggerEl.value?.click()
}

// Tanpa anchor positioning: letakkan di bawah pemicu, dijepit ke viewport
function placeFallback() {
  const t = triggerEl.value, m = menuEl.value
  if (!t || !m || anchored) return
  const r = t.getBoundingClientRect()
  const w = m.offsetWidth, h = m.offsetHeight
  const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8))
  const top = r.bottom + 4 + h > window.innerHeight && r.top - 4 - h > 0 ? r.top - 4 - h : r.bottom + 4
  m.style.left = `${left}px`
  m.style.top = `${top}px`
}

// Posisi cadangan `fixed` tidak ikut gulir: tutup menu saat halaman digulir
const closeOnScroll = () => menuEl.value?.hidePopover()
const unwatchScroll = () => window.removeEventListener('scroll', closeOnScroll, true)
onBeforeUnmount(unwatchScroll)

async function onToggle(e: Event) {
  const state = (e as ToggleEvent).newState
  open.value = state === 'open'
  if (!open.value) { enterOnOpen = false; unwatchScroll(); return }
  placeFallback()
  if (!anchored) window.addEventListener('scroll', closeOnScroll, { capture: true, passive: true })
  if (enterOnOpen) { enterOnOpen = false; await nextTick(); focusAt(0) }
}

function onMenuKeydown(e: KeyboardEvent) {
  const list = menuItems()
  const i = list.indexOf(document.activeElement as HTMLButtonElement)
  if (e.key === 'ArrowDown') focusAt(i < 0 ? 0 : i + 1)
  else if (e.key === 'ArrowUp') focusAt(i < 0 ? -1 : i - 1)
  else if (e.key === 'Home') focusAt(0)
  else if (e.key === 'End') focusAt(-1)
  else if (e.key === 'Tab') { menuEl.value?.hidePopover(); return }
  else return
  e.preventDefault()
}

// Fokus pindah ke luar menu (bukan ke pemicu): tutup supaya fokus tidak tertinggal di konten tersembunyi
function onFocusOut(e: FocusEvent) {
  const to = e.relatedTarget as Node | null
  if (!to || menuEl.value?.contains(to) || to === triggerEl.value) return
  menuEl.value?.hidePopover()
}

function choose(value: string) {
  emit('select', value)
  menuEl.value?.hidePopover()
  triggerEl.value?.focus({ preventScroll: true })
}
</script>

<template>
  <button
    :id="triggerId" ref="triggerEl" type="button" :class="['el-menu__trigger', chip && ['el-chip', `el-chip--${chip}`]]" :aria-label="label" aria-haspopup="menu"
    :aria-expanded="open ? 'true' : 'false'" :aria-controls="menuId" :popovertarget="menuId" :disabled="disabled"
    :aria-disabled="pending ? 'true' : undefined" :style="{ anchorName: anchor }" v-bind="$attrs" @click="onTriggerClick" @keydown="onTriggerKeydown"
  ><slot /><UiIcon v-if="chip" name="expand_more" :size="16" /></button>
  <div
    :id="menuId" ref="menuEl" popover="auto" role="menu" :aria-labelledby="triggerId" class="el-menu"
    :style="{ positionAnchor: anchor }" @toggle="onToggle" @keydown="onMenuKeydown" @focusout="onFocusOut"
  >
    <button
      v-for="it in items" :key="it.value" type="button" role="menuitem" tabindex="-1" class="el-menu__item"
      @click="choose(it.value)" @pointermove="($event.currentTarget as HTMLElement).focus({ preventScroll: true })"
    >{{ it.label }}</button>
  </div>
</template>

<style>
.el-menu__trigger { border: 0; cursor: pointer; }
/* Pemicu chip memakai huruf chip (12px/500); pemicu lain mewarisi huruf sekitarnya */
.el-menu__trigger:not(.el-chip) { font: inherit; }
.el-menu__trigger.el-chip { font-family: inherit; }
.el-menu__trigger:disabled { cursor: not-allowed; opacity: 0.6; }
.el-menu__trigger[aria-disabled="true"] { cursor: progress; opacity: 0.6; }
.el-menu__trigger:focus-visible { outline: 2px solid var(--el-primary); outline-offset: 2px; }
.el-menu {
  position: fixed; inset: auto; margin: 0; min-inline-size: 160px; padding: 4px 0;
  border: 1px solid var(--el-outline-variant); border-radius: 8px; background: var(--el-surface-card); color: var(--el-on-surface);
  box-shadow: var(--el-shadow);
}
@supports (position-area: block-end) {
  .el-menu { margin-block-start: 4px; position-area: block-end span-inline-end; position-try-fallbacks: flip-block, flip-inline, flip-block flip-inline; }
}
.el-menu__item {
  display: flex; align-items: center; inline-size: 100%; min-block-size: 36px; padding: 6px 12px; border: 0; background: none;
  color: inherit; font: inherit; font-size: 14px; text-align: start; cursor: pointer;
}
.el-menu__item:hover, .el-menu__item:focus { background: var(--el-surface-2); outline: none; }
.el-menu__item:focus-visible { outline: 2px solid var(--el-primary); outline-offset: -2px; }
</style>
