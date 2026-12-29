<script setup lang="ts">
// Rute `iv-session`. Tiap wawancara mendapat pemasangan layarnya sendiri, seperti layar wawancara DNA, CCA, dan LIM: bila
// karyawan membuka wawancara lain, balasan server yang terlambat dan isi layar lama tidak ikut ke sana.
import IvSessionView from './IvSessionView.vue'

defineProps<{ id: string }>()
</script>

<template>
  <IvSessionView :id="id" :key="id" />
</template>
