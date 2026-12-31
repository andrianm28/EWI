<script setup lang="ts">
// Penjelasan tetap sebuah halaman. Tampilan ringkas menutupnya di <details> supaya data langsung terlihat; selain itu
// isinya tampil apa adanya. Jangan membungkus data, status, peringatan, atau aturan keputusan.
import { injectRingkas } from './ringkas'

withDefaults(defineProps<{ judul?: string }>(), { judul: 'Tentang halaman ini' })
const ringkas = injectRingkas()
</script>

<template>
  <details v-if="ringkas" class="tentang"><summary>{{ judul }}</summary><slot /></details>
  <slot v-else />
</template>

<style>
.tentang { margin: 0 0 12px; }
.tentang > summary {
  width: fit-content; min-height: 44px; display: list-item; align-content: center; cursor: pointer; color: var(--el-primary); font-weight: 500;
}
</style>
