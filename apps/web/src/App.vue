<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useSessionStore } from '@/stores/session'

// poc30-pa A1: layar dipasang ulang bila peran aktif berganti di rute yang sama (mis. HR → Atasan di /dashboard), supaya data
// dimuat ulang dengan token peran baru. Kunci diperbarui di router.afterEach (navigasi selesai, termasuk navigasi ke rute yang
// sama), bukan langsung saat peran berganti: kalau tidak, layar LAMA dipasang ulang dengan token baru sebelum pindah rute
// (mis. /dashboard dengan token learner = 403).
const session = useSessionStore()
const router = useRouter()
const current = () => `${session.activeView}:${session.access?.role ?? ''}`
const viewKey = ref(current())
router.afterEach(() => { viewKey.value = current() })
</script>

<template>
  <RouterView :key="viewKey" />
</template>
