<script setup lang="ts">
import { computed } from 'vue'
import { useSessionStore } from '@/stores/session'

// poc30-pa A1: layar dipasang ulang saat peran aktif atau tampilan berganti di rute yang sama (mis. HR → Atasan di
// /dashboard), supaya data dimuat ulang dengan token peran baru dan tidak menampilkan angka peran sebelumnya.
const session = useSessionStore()
const viewKey = computed(() => `${session.activeView}:${session.access?.role ?? ''}`)
</script>

<template>
  <RouterView :key="viewKey" />
</template>
