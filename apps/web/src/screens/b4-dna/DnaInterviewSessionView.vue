<script setup lang="ts">
// DN-1 rute `dna-aiv-sesi`: halaman sesi wawancara peserta. Kembali ke daftar wawancara setelah selesai.
import { useRouter } from 'vue-router'
import AppShell from '@/components/AppShell.vue'
import { UiBreadcrumb, UiCard } from '@/ui'
import DnaInterviewSession from './DnaInterviewSession.vue'

defineProps<{ id: string }>()
const router = useRouter()
const back = () => router.push({ name: 'dna-aiv' })
</script>

<template>
  <AppShell>
    <UiBreadcrumb :items="[{ label: 'Learning Needs Analysis' }, { label: 'Developmental Needs' }, { label: 'Wawancara AI', to: { name: 'dna-aiv' } }, { label: 'Sesi' }]" />
    <h1 class="el-h1">Wawancara AI · Developmental Needs</h1>
    <UiCard><DnaInterviewSession :key="id" :assignment-id="id" @close="back" /></UiCard>
  </AppShell>
</template>
