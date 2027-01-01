<script setup lang="ts">
// Modul yang tertutup tetap tampil di menu dan membuka layar ini. Statusnya diturunkan dari plan (entitlement) dan flag,
// jadi begitu plan di-upgrade modul langsung terbuka: hak akses dimuat ulang setiap layar ini dibuka.
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppShell from '@/components/AppShell.vue'
import { UiCard, UiIcon } from '@/ui'
import { homeFor, routeGate } from '@/router'
import { useSessionStore } from '@/stores/session'
import { lockableName } from '@/shell/menu'
import { KEGUNAAN } from './modul'

const session = useSessionStore()
const route = useRoute()
const router = useRouter()

const key = computed(() => String(route.params.key))
const nama = computed(() => lockableName(key.value))
const gate = computed(() => (nama.value ? routeGate(key.value, session.activeView, session) : 'hidden'))
const checking = ref(true)

watch(key, async (k) => {
  checking.value = true
  try { await session.loadAccess() } catch { /* tetap tampilkan status terakhir yang diketahui */ }
  // Sesi habis: loadAccess sudah mengarahkan ke login dengan alasannya, jangan ditimpa
  if (!session.isAuthenticated || k !== key.value || route.name !== 'modul-terkunci') return
  if (gate.value === 'open') await router.replace({ name: k })
  else if (gate.value === 'hidden') await router.replace({ name: homeFor(session.activeView, session) })
  checking.value = false
}, { immediate: true })
</script>

<template>
  <AppShell>
    <p v-if="checking" class="el-muted" role="status">Memeriksa akses modul…</p>
    <UiCard v-else-if="nama" class="kunci" data-testid="modul-terkunci">
      <span class="kunci__ikon" aria-hidden="true"><UiIcon name="lock" :size="32" /></span>
      <h1 class="el-h1 kunci__judul">{{ nama }}</h1>
      <p class="el-muted">{{ KEGUNAAN[key] }}</p>
      <p v-if="gate === 'plan' || gate === 'plan_off'" class="kunci__sebab">
        Belum termasuk plan organisasi Anda.<template v-if="gate === 'plan'"> Modul ini langsung terbuka setelah plan di-upgrade.</template>
      </p>
      <template v-else-if="gate === 'uji'">
        <p class="kunci__sebab">Tidak dipakai di uji ini.</p>
        <p>Menu ini dibuka lagi setelah uji selesai.</p>
      </template>
      <template v-else>
        <p class="kunci__sebab">Belum aktif untuk organisasi Anda.</p>
        <p>Hubungi Admin Platform ELGOS.</p>
      </template>
    </UiCard>
  </AppShell>
</template>

<style>
.kunci { max-width: 560px; margin: 32px auto 0; padding: 32px 24px; display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center; }
.kunci p { margin: 0; }
.kunci__ikon {
  width: 64px; height: 64px; border-radius: 32px; display: inline-flex; align-items: center; justify-content: center;
  background: var(--el-surface-3); color: var(--el-on-surface-variant);
}
.kunci__judul { margin: 8px 0 0; }
.kunci .kunci__sebab { margin-top: 12px; font-weight: 500; }
</style>
