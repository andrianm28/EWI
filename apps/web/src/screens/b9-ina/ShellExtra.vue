<script setup lang="ts">
// B9: pengingat melayang untuk pemilik tindakan yang punya verifikasi AI menunggu. Pemilik bisa berperan apa pun
// (termasuk karyawan, yang tidak punya butir menu Improvement Needs), jadi pintu masuknya ada di sini.
// PK-U5 (keputusan D3): pengingat kedua untuk tindakan perbaikan yang baru disetujui HR dan ditugaskan ke pemanggil
// (notifikasi di aplikasi; email dikirim API saat HR menyetujui).
// MoM final (action item 4): pengingat ketiga untuk HR, laporan penyelesaian dari atasan yang belum dibuka.
import { onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ina } from '@/api/ina'
import { useSessionStore } from '@/stores/session'
import { UiButton } from '@/ui'

const session = useSessionStore()
const route = useRoute()
const pending = ref(0)
const assigned = ref(0)
const reported = ref(0)

async function refresh() {
  pending.value = 0
  assigned.value = 0
  reported.value = 0
  // Super Admin tidak membuka isi data karyawan (API: denyEmployeeContent), jadi tidak bertanya ke /ina sama sekali
  if (session.activeView === 'super') return
  const flags = session.access?.flags ?? {}
  if (!session.canOpen('ina') || (flags['ina.ai_verification'] !== true && flags['ina.workflow'] !== true)) return
  try {
    const me = (await ina.me()).data
    pending.value = flags['ina.ai_verification'] === true ? me.pendingVerifications : 0
    assigned.value = flags['ina.workflow'] === true ? me.assignedActions ?? 0 : 0
    reported.value = flags['ina.workflow'] === true ? me.completedForHr ?? 0 : 0
  } catch { /* pengingat bersifat tambahan */ }
}
onMounted(refresh)
watch(() => route.name, refresh)
</script>

<template>
  <aside v-if="assigned > 0 && route.name !== 'ina'" class="ina-extra" aria-label="Tindakan perbaikan untuk Anda" data-testid="ina-tugas">
    <span>{{ assigned }} tindakan perbaikan baru untuk Anda.</span>
    <UiButton size="sm" :to="{ name: 'ina' }">Buka tindakan</UiButton>
  </aside>
  <aside v-if="reported > 0 && route.name !== 'ina'" class="ina-extra" aria-label="Laporan penyelesaian tindakan perbaikan" data-testid="ina-laporan">
    <span>{{ reported }} tindakan perbaikan diselesaikan atasan.</span>
    <UiButton size="sm" :to="{ name: 'ina', query: { selesai: '1' } }">Lihat</UiButton>
  </aside>
  <aside v-if="pending > 0 && route.name !== 'ina-verifikasi'" class="ina-extra" aria-label="Verifikasi tindakan perbaikan" data-testid="ina-pengingat">
    <span>{{ pending }} verifikasi tindakan perbaikan menunggu jawaban Anda.</span>
    <UiButton size="sm" :to="{ name: 'ina-verifikasi' }">Buka</UiButton>
  </aside>
</template>

<style scoped>
.ina-extra {
  /* posisi diatur kolom tambahan shell di AppShell (P9 CD-2) */
  display: flex; gap: 12px; align-items: center; max-width: 360px;
  padding: 12px 16px; border-radius: 16px; background: var(--el-surface); color: var(--el-on-surface);
  border: 1px solid var(--el-outline-variant); box-shadow: 0 4px 16px rgb(0 0 0 / 0.18);
}
</style>
