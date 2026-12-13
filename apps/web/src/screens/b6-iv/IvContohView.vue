<script setup lang="ts">
// Contoh wawancara akar masalah (mockup layar `iv` lewat tombol "Contoh wawancara" di kartu agen Training Needs).
// Regresi 8 Des T-04 (UAT HR-07): tombol itu dulu membuka daftar wawancara milik pengguna, yang kosong untuk HR.
// Percakapan di sini fiktif dan statis: tanpa API, tanpa data karyawan, tidak tersimpan, tidak bisa dijawab.
import { computed } from 'vue'
import AppShell from '@/components/AppShell.vue'
import { UiBreadcrumb, UiButton, UiNote } from '@/ui'
import { useSessionStore } from '@/stores/session'
import { menuContext, menuShows } from '@/shell/menu'
import PercakapanWawancara from './PercakapanWawancara.vue'
import type { Turn } from './api'
import './iv.css'
import '../b5-tna/tna.css'

const session = useSessionStore()
const tnaLinked = computed(() => menuShows('tna', menuContext(session)))
const crumbs = computed(() => [{ label: 'Training Needs', to: tnaLinked.value ? { name: 'tna' } : undefined }, { label: 'Contoh wawancara' }])

const CONTOH: Turn[] = [
  { speaker: 'ai', text: 'Terima kasih sudah meluangkan waktu. Data tim menunjukkan waktu eskalasi insiden P2 belum mencapai target 30 menit. Bisa ceritakan apa yang biasanya terjadi saat Anda menerima insiden P2?', at: '' },
  { speaker: 'human', text: 'Biasanya saya cek dulu di dasbor pemantauan, tapi aksesnya terbatas, jadi harus minta tolong rekan shift lain untuk melihat log servernya.', at: '' },
  { speaker: 'ai', text: 'Jadi ada waktu tunggu karena akses dasbor. Selain akses, apakah ada langkah dalam SOP eskalasi yang menurut Anda kurang jelas?', at: '' },
  { speaker: 'human', text: 'SOP-nya belum diperbarui sejak pindah ke sistem tiket baru, jadi saya kadang ragu kapan harus eskalasi ke L2.', at: '' },
  { speaker: 'ai', text: 'Bagaimana dengan teknik analisis akar masalah seperti 5 Whys? Seberapa sering Anda memakainya saat menulis laporan pasca-insiden?', at: '' },
  { speaker: 'human', text: 'Jarang. Saya belum pernah dapat pelatihannya, jadi laporan saya lebih banyak kronologi saja.', at: '' },
]
</script>

<template>
  <AppShell>
    <UiBreadcrumb :items="crumbs" />
    <h1 class="tna-h1">Contoh wawancara akar masalah</h1>
    <p class="el-muted">Seperti inilah AI mewawancarai karyawan tentang gap kinerja. Ringkasannya diperiksa karyawan, lalu HR mengklasifikasikan temuan ke Training Needs atau Improvement Needs.</p>
    <UiNote tone="info" data-testid="iv-contoh-catatan">Contoh tampilan dengan percakapan fiktif. Tidak memuat data karyawan dan tidak tersimpan.</UiNote>
    <PercakapanWawancara :turns="CONTOH" :can-answer="false" human-label="Karyawan" />
    <p class="el-muted">Dari contoh ini, AI akan menyarankan tiga temuan: akses dasbor dan SOP eskalasi (Improvement Needs), serta teknik 5 Whys (Training Needs).</p>
    <UiButton v-if="tnaLinked" variant="text" :to="{ name: 'tna' }">Kembali ke Training Needs</UiButton>
  </AppShell>
</template>
