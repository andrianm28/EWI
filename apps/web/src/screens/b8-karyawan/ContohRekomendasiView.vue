<script setup lang="ts">
// "Contoh rekomendasi" (P-C C5, keputusan user 30 Nov membalik R16; spek docs/designs/poc30-pc.md 6.5).
// Halaman statis tanpa panggilan API: bentuk kartu layar `li` mockup, isi ilustratif berlabel "Contoh".
import AppShell from '@/components/AppShell.vue'
import { UiBreadcrumb, UiButton, UiCard, UiChip, UiNote } from '@/ui'
import { CONTOH } from './contoh'
import { modeTone } from './view'
import './b8.css'

const crumbs = [{ label: 'Hasil saya', to: { name: 'my' } }, { label: 'Contoh rekomendasi' }]
</script>

<template>
  <AppShell>
    <UiBreadcrumb :items="crumbs" />
    <h1 class="el-h1">Contoh rekomendasi</h1>
    <p class="el-muted b8-sub">Modul dan course untuk Anda berdasarkan gap kompetensi dan hasil wawancara.</p>
    <UiNote class="b8-sub"><strong>Ini contoh ilustratif</strong>, bukan rencana belajar Anda dan bukan data karyawan lain. Rencana Anda muncul di Hasil saya setelah HR menyetujui hasil wawancara.</UiNote>
    <div class="b8-grid">
      <UiCard v-for="c in CONTOH" :key="c.code" data-testid="contoh-kartu" class="b8-card">
        <div class="b8-row">
          <UiChip tone="training">{{ c.level }}</UiChip>
          <UiChip :tone="modeTone(c.mode)">{{ c.mode }}</UiChip>
          <UiChip tone="neutral">Contoh</UiChip>
        </div>
        <h2>{{ c.title }}</h2>
        <p class="el-muted">{{ c.description }}</p>
        <p class="el-muted b8-small">{{ c.where }}</p>
        <span class="b8-mono">{{ c.code }}</span>
      </UiCard>
    </div>
    <UiButton variant="outlined" class="b8-gap" :to="{ name: 'my' }">Kembali ke Hasil saya</UiButton>
  </AppShell>
</template>
