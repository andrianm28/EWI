<script setup lang="ts">
// Top app bar: judul layar, tenant, pil audit, ganti tampilan, identitas, keluar (urutan mockup Pak Eji).
// Tombol tema ada di kaki drawer supaya bar tetap satu baris 64px di lebar 1280 (paritas S2).
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useSessionStore } from '@/stores/session'
import { homeFor } from '@/router'
import { lockableName, menuLabel } from '@/shell/menu'
import { VIEW_LABEL, type ViewKey } from '@/shell/views'
import { UiButton, UiIcon, UiSegmented } from '@/ui'

defineProps<{ drawerOpen: boolean }>()
const emit = defineEmits<{ toggleDrawer: [] }>()

const session = useSessionStore()
const route = useRoute()
const router = useRouter()

const title = computed(() => {
  if (route.meta.title) return route.meta.title
  if (route.name === 'modul-terkunci') return lockableName(String(route.params.key)) ?? 'ELGOS'
  const key = route.meta.menuKey ?? String(route.name ?? '')
  return menuLabel(key, session.activeView) ?? 'ELGOS'
})

const tenantLine = computed(() => (session.activeView === 'super' ? 'Konsol platform ELGOS · semua organisasi' : session.user?.tenantName ?? ''))

// Akun multi-peran melihat tampilan karyawannya sebagai "Karyawan (saya)", seperti di mockup
const viewOptions = computed(() => session.views.map((v) => ({
  key: v,
  label: v === 'karyawan' && session.views.length > 1 ? 'Karyawan (saya)' : VIEW_LABEL[v],
})))

const view = computed({
  get: () => session.activeView as string,
  set: (v: string) => {
    session.setView(v as ViewKey)
      .then(() => router.push({ name: homeFor(session.activeView, session) }))
      .catch(() => { /* sesi berubah di tab lain atau dicabut: penangan 401 membawa ke login */ })
  },
})

function logout() {
  session.logout()
  router.push({ name: 'login' })
}
</script>

<template>
  <header class="el-top">
    <button id="tombol-menu" type="button" class="el-top__menu" aria-controls="navigasi-utama" :aria-expanded="drawerOpen" @click="emit('toggleDrawer')">
      <UiIcon :name="drawerOpen ? 'close' : 'menu'" /><span class="el-sr-only">Menu</span>
    </button>
    <div class="el-top__title">
      <div data-testid="judul-layar">{{ title }}</div>
      <div v-if="tenantLine" class="el-top__tenant">{{ tenantLine }}</div>
    </div>
    <span class="el-pill"><UiIcon name="verified_user" :size="16" />Log audit aktif</span>
    <div v-if="viewOptions.length > 1" class="el-top__views">
      <span class="el-top__tenant el-top__views-label">Tampilan:</span>
      <UiSegmented v-model="view" :options="viewOptions" label="Tampilan" />
    </div>
    <span v-if="session.user" class="el-pill" data-testid="identitas"><UiIcon name="person" :size="16" />{{ VIEW_LABEL[session.activeView] }} · {{ session.user.email }}</span>
    <UiButton variant="outlined" size="sm" icon="logout" @click="logout">Keluar</UiButton>
  </header>
</template>

<style>
.el-top {
  min-height: 64px; background: var(--el-surface-card); border-bottom: 1px solid var(--el-outline-variant);
  display: flex; align-items: center; gap: 12px 16px; padding: 8px 24px; flex-wrap: wrap;
}
/* Basis 160px (mockup 200px): mockup sendiri hanya menyisakan ±1px di 1280 untuk akun dua tampilan, sehingga
   perbedaan render font di CI membuat bar membungkus. Saat satu baris, judul tetap melebar mengisi ruang. */
.el-top__title { flex: 1 1 160px; font-weight: 500; min-width: 0; }
.el-top__tenant { font-size: 12px; font-weight: 400; color: var(--el-on-surface-variant); }
.el-top__views { display: flex; align-items: center; gap: 6px; max-width: 100%; min-width: 0; }
.el-top__menu {
  width: 40px; height: 40px; border-radius: 20px; border: 0; background: transparent; color: var(--el-on-surface-variant);
  display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
}
.el-top__menu:hover { background: var(--el-surface-2); }
.el-top__menu { display: none; }
@media (max-width: 900px) {
  .el-top { padding: 8px 16px; }
  .el-top__menu { display: inline-flex; }
}
/* UAT NFR-01 (E-10): di ponsel, pengalih tiga tampilan (Admin Tenant, HR / L&D, Karyawan (saya)) tidak muat bersama label.
   Label disembunyikan secara visual; grup tetap bernama "Tampilan" untuk pembaca layar. */
@media (max-width: 480px) {
  .el-top__views-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  /* Label "Admin Organisasi" (13 Des) lebih panjang dari "Admin": padding tombol dikecilkan agar tiga tampilan tetap muat 390 px. */
  .el-top__views .el-seg button { padding: 0 10px; }
}
</style>
