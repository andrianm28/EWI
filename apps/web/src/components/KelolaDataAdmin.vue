<script setup lang="ts">
// PK-U4 (D4, UAT 11 Des): impor data tidak lagi di halaman HR. Akun yang juga Admin tenant mendapat tombol ke
// Admin › Impor data & integrasi (ganti tampilan lalu buka langkahnya); HR lain mendapat catatan siapa yang mengimpor.
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useSessionStore } from '@/stores/session'
import { UiButton, UiNote } from '@/ui'

/** target: id kartu atau langkah di layar Admin, mis. `cfg-kpi` atau `impor-cca_program_results`. */
const props = defineProps<{ target: string }>()
const session = useSessionStore()
const router = useRouter()
const busy = ref(false)
const error = ref('')
const isAdmin = computed(() => session.hasAnyRole(['tenant_admin']))
const adminOn = computed(() => session.hasFlag('admin.tenant'))

async function go() {
  error.value = ''
  busy.value = true
  try {
    await session.setView('admin')
    await router.push({ name: 'cfg', hash: `#${props.target}` })
  } catch {
    error.value = 'Tampilan Admin Organisasi tidak bisa dibuka. Coba lagi.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="kda" data-testid="kelola-data-admin">
    <template v-if="isAdmin && adminOn">
      <UiButton variant="outlined" size="sm" icon="upload_file" :disabled="busy" @click="go">Kelola data di Admin Organisasi</UiButton>
      <span class="el-muted kda__hint">Impor data ada di Admin Organisasi › Impor data &amp; integrasi.</span>
      <p v-if="error" role="alert" class="kda__error">{{ error }}</p>
    </template>
    <UiNote v-else>
      Data diimpor oleh Admin Organisasi di menu Admin Organisasi › Impor data &amp; integrasi.<template v-if="!adminOn"> Minta ETA menyalakan menu Admin Organisasi untuk organisasi Anda.</template>
    </UiNote>
  </div>
</template>

<style scoped>
.kda { display: flex; gap: 8px 12px; align-items: center; flex-wrap: wrap; margin: 12px 0; }
.kda__hint { font-size: 13px; }
.kda__error { color: var(--el-error, #b3261e); margin: 0; width: 100%; }
</style>
