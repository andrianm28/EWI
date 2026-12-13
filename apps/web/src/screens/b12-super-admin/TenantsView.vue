<script setup lang="ts">
// B12 · Tenant. Super Admin melihat semua tenant, membuat tenant baru, mengirim ulang undangan Admin Tenant,
// dan menyalakan modul per tenant. Hanya metadata dan angka; isi wawancara tidak pernah tampil di sini.
import { computed, onMounted, reactive, ref } from 'vue'
import AppShell from '@/components/AppShell.vue'
import { ApiError } from '@/api/client'
import { platform, TENANT_STATUS, type PlatformTenant, type TenantList, type TenantModule } from '@/api/platform'
import { UiButton, UiCard, UiChip, UiDataTable, UiErrorSummary, UiField, UiKpiCard, UiNote, UiStatus, UiSwitch, type UiColumn, type UiSortState } from '@/ui'

// P8 R3: nada TENANT_STATUS (UiStatus) dipetakan ke nada chip
const CHIP_TONE = { success: 'success', info: 'training', neutral: 'neutral', warning: 'review' } as const
const list = ref<TenantList | null>(null)
const encryption = ref<'local' | 'kms'>('local')
const loading = ref(true)
const loadError = ref('')
const notice = ref('')
const noticeTone = ref<'success' | 'warning'>('success')
// Galat aksi tabel (kirim ulang undangan) dan galat formulir Buat tenant dipisah: keduanya kini tampil bersamaan (POC30 TEN-3)
const errors = ref<{ message: string; fieldId?: string }[]>([])
const formErrors = ref<{ message: string; fieldId?: string }[]>([])
const sort = ref<UiSortState | null>(null)
const fail = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan. Coba lagi.')
let autoOpened = false

async function load() {
  loadError.value = ''
  try {
    const [t, s] = await Promise.all([platform.tenants(), platform.settings()])
    list.value = t.data
    encryption.value = s.data.encryptionProvider
    // Gap C8 (mockup super--tenants): kartu modul selalu tampil untuk satu tenant. Dibuka sekali untuk tenant pertama
    // (urutan API); setelah itu pilihan HR/Super Admin tidak ditimpa saat daftar dimuat ulang.
    if (!autoOpened && !selected.value && t.data.tenants[0]) { autoOpened = true; openModules(t.data.tenants[0]) }
  } catch (e) {
    loadError.value = fail(e)
  } finally {
    loading.value = false
  }
}
onMounted(load)

const COLUMNS: UiColumn[] = [
  { key: 'name', label: 'Organisasi', sortable: true },
  { key: 'status', label: 'Status', sortable: true },
  { key: 'adminEmail', label: 'Admin Organisasi', mono: true },
  { key: 'users', label: 'Pengguna', sortable: true, align: 'right' },
  { key: 'activeModules', label: 'Modul aktif', sortable: true, align: 'right' },
  { key: 'aksi', label: 'Aksi' },
]
const rows = computed(() => (list.value?.tenants ?? []) as unknown as Record<string, unknown>[])
const asTenant = (row: Record<string, unknown>) => row as unknown as PlatformTenant

async function act(fn: () => Promise<string>) {
  errors.value = []
  notice.value = ''; noticeTone.value = 'success'
  try { notice.value = await fn(); await load() } catch (e) { errors.value = [{ message: fail(e) }] }
}
const reinvite = (t: PlatformTenant) => act(async () => { await platform.reinvite(t.id); return `Undangan dikirim ulang ke admin ${t.name}.` })

// ---------- buat tenant ----------
// POC30 TEN-3 (mockup super--tenants): formulir selalu tampil di kartu kanan bawah tabel, dikosongkan setelah berhasil
const busy = ref(false)
const form = reactive({ name: '', adminEmail: '', adminName: '', id: '' })
const checked = ref<{ slug: string; exists: boolean; for: string } | null>(null)
const formKey = () => `${form.name.trim()}|${form.adminEmail.trim()}|${form.id.trim()}`

function resetForm() {
  Object.assign(form, { name: '', adminEmail: '', adminName: '', id: '' })
  checked.value = null
  formErrors.value = []
}

function validate() {
  const errs: { message: string; fieldId?: string }[] = []
  if (!form.name.trim()) errs.push({ message: 'Isi nama perusahaan.', fieldId: 'tn-nama' })
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.adminEmail.trim())) errs.push({ message: 'Isi email Admin Organisasi yang benar, misalnya admin@perusahaan.co.id.', fieldId: 'tn-email' })
  if (encryption.value === 'kms' && !form.id.trim()) errs.push({ message: 'Isi ID organisasi dari infra (tenant UUID di Terraform).', fieldId: 'tn-id' })
  formErrors.value = errs
  return errs.length === 0
}
const input = () => ({ name: form.name.trim(), adminEmail: form.adminEmail.trim(), adminName: form.adminName.trim() || undefined, id: form.id.trim() || undefined })

async function check() {
  if (!validate()) return
  busy.value = true
  try {
    const res = await platform.checkTenant(input())
    checked.value = { slug: res.data.slug, exists: res.data.exists, for: formKey() }
  } catch (e) {
    formErrors.value = [{ message: fail(e) }]
  } finally { busy.value = false }
}
const canCreate = computed(() => !!checked.value && checked.value.for === formKey() && !checked.value.exists)

async function create() {
  if (!validate() || !canCreate.value) return
  busy.value = true
  try {
    const res = await platform.createTenant(input())
    noticeTone.value = res.data.invitation === 'sent' ? 'success' : 'warning'
    notice.value = res.data.invitation === 'sent'
      ? `Organisasi ${res.data.tenant.name} dibuat. Undangan dikirim ke ${form.adminEmail.trim()} (berlaku 7 hari).`
      : `Organisasi ${res.data.tenant.name} dibuat, tetapi email undangan gagal terkirim. Kirim ulang dari tabel.`
    resetForm()
    await load()
    // modul tenant baru langsung bisa dinyalakan (gap C8)
    const created = list.value?.tenants.find((x) => x.id === res.data.tenant.id)
    if (created) openModules(created)
  } catch (e) {
    formErrors.value = [{ message: fail(e) }]
  } finally { busy.value = false }
}

// ---------- panel modul ----------
const selected = ref<PlatformTenant | null>(null)
const modules = ref<TenantModule[]>([])
const moduleError = ref('')
const modulesLoading = ref(false)
// Token permintaan: jawaban tenant yang sudah ditinggalkan (pindah tenant cepat) dibuang
let moduleRequest = 0
async function openModules(t: PlatformTenant) {
  const req = ++moduleRequest
  selected.value = t
  moduleError.value = ''
  modules.value = []
  modulesLoading.value = true
  try {
    const rows = (await platform.modules(t.id)).data
    if (req === moduleRequest) modules.value = rows
  } catch (e) {
    if (req === moduleRequest) moduleError.value = fail(e)
  } finally {
    if (req === moduleRequest) modulesLoading.value = false
  }
}
// Sakelar tidak optimis: nonaktif selama PUT berjalan, nilai baru dari jawaban API; bila gagal nilai lama tetap dan galat tampil
const saving = ref<string | null>(null)
async function toggle(m: TenantModule, enabled: boolean) {
  if (!selected.value || saving.value) return
  moduleError.value = ''
  saving.value = m.key
  // Token permintaan (review egm): bila pengguna pindah tenant sebelum jawaban datang, jawaban tenant lama tidak menimpa panel
  const req = moduleRequest
  try {
    const row = (await platform.setModule(selected.value.id, m.key, enabled)).data
    if (req === moduleRequest) modules.value = modules.value.map((x) => (x.key === row.key ? row : x))
    await load()
  } catch (e) { if (req === moduleRequest) moduleError.value = fail(e) } finally { saving.value = null }
}
function moduleStatus(m: TenantModule): { label: string; tone: 'success' | 'warning' | 'neutral' | 'info' } {
  if (m.killSwitch) return { label: 'Dimatikan darurat', tone: 'warning' }
  if (m.effective) return { label: 'Aktif', tone: 'success' }
  if (m.flagOn && m.entitled === false) return { label: 'Menyala, menunggu langganan', tone: 'info' }
  return { label: 'Mati', tone: 'neutral' }
}
const accessLabel = (m: TenantModule) => (m.entitled === null ? 'Tidak perlu langganan' : m.entitled ? 'Berlangganan' : 'Belum berlangganan')
</script>

<template>
  <AppShell>
    <h1 class="el-h1">Organisasi</h1>
    <p class="el-muted sa__lead">Admin Platform mengelola organisasi klien: satu organisasi adalah satu perusahaan dengan datanya sendiri. Transkrip wawancara tidak pernah tampil di konsol ini.</p>

    <UiNote v-if="loadError" tone="critical">{{ loadError }}</UiNote>
    <p v-else-if="loading" class="el-muted">Memuat organisasi…</p>
    <template v-else-if="list">
      <div class="el-grid el-grid-3">
        <UiKpiCard data-testid="kpi-tenant" label="Organisasi aktif" :value="list.kpis.activeTenants" :note="`dari ${list.kpis.tenants} organisasi terdaftar`" />
        <UiKpiCard label="Total pengguna" :value="list.kpis.users" note="seluruh organisasi" />
        <UiKpiCard label="Modul tersedia" :value="list.kpis.modulesAvailable" note="dapat diaktifkan per organisasi" />
      </div>

      <div v-if="notice" class="sa__notice sa__section" role="status"><UiNote :tone="noticeTone">{{ notice }}</UiNote></div>
      <UiErrorSummary :errors="errors" />

      <!-- POC30 TEN-3: baris bisa dipilih (latar baris terpilih mockup); tombol Modul tetap untuk papan ketik -->
      <UiDataTable
        v-model:sort="sort" :columns="COLUMNS" :rows="rows" row-key="id" caption="Daftar organisasi" caption-hidden empty-text="Belum ada organisasi."
        class="sa__section" :selected-key="selected?.id ?? null" @select="(row) => openModules(asTenant(row))"
      >
        <template #toolbar>
          <UiChip>{{ list.kpis.tenants }} organisasi</UiChip>
        </template>
        <template #cell-name="{ row }"><b>{{ asTenant(row).name }}</b><br /><span class="el-muted sa__mono">{{ asTenant(row).slug }}</span></template>
        <!-- P8 R3 (K-3): status tenant berupa chip terisi seperti mockup -->
        <template #cell-status="{ row }"><UiChip :tone="CHIP_TONE[TENANT_STATUS[asTenant(row).status].tone]">{{ TENANT_STATUS[asTenant(row).status].label }}</UiChip></template>
        <!-- TEN-5: "{aktif} / {tersedia}" -->
        <template #cell-activeModules="{ row }"><span class="el-mono">{{ asTenant(row).activeModules }} / {{ list.kpis.modulesAvailable }}</span></template>
        <template #cell-adminEmail="{ row }">{{ asTenant(row).adminEmail ?? 'Belum ada' }}</template>
        <template #cell-aksi="{ row }">
          <div class="sa__row">
            <UiButton variant="text" size="sm" :aria-pressed="selected?.id === asTenant(row).id ? 'true' : 'false'" @click="openModules(asTenant(row))">Modul</UiButton>
            <UiButton v-if="asTenant(row).status === 'pending_admin'" variant="text" size="sm" @click="reinvite(asTenant(row))">Kirim ulang undangan</UiButton>
          </div>
        </template>
      </UiDataTable>

      <!-- Wilayah live selalu ada (review egm): pilihan tenant pertama dan tenant baru ikut diumumkan -->
      <p class="el-sr-only" aria-live="polite" data-testid="tn-terpilih">{{ selected ? `Modul untuk ${selected.name}` : '' }}</p>
      <!-- POC30 TEN-3/TEN-4 (mockup super--tenants): dua kartu berdampingan di bawah tabel -->
      <div class="el-grid el-grid-2 sa__section sa__cards">
        <UiCard v-if="selected" as="section" :aria-label="`Modul untuk ${selected.name}`">
          <h2 class="el-h3">Modul untuk {{ selected.name }}</h2>
          <UiNote v-if="moduleError" tone="critical">{{ moduleError }}</UiNote>
          <p v-if="modulesLoading" class="el-muted">Memuat modul…</p>
          <p v-else-if="!moduleError && modules.length === 0" class="el-muted">Belum ada modul untuk organisasi ini.</p>
          <ul v-else-if="modules.length" class="sa__mods">
            <li v-for="m in modules" :key="m.key" class="sa__mod">
              <div class="sa__mod-text">
                <span class="sa__mod-name">{{ m.name }} <UiChip v-if="m.earlyAccess" tone="review">Akses awal</UiChip></span>
                <span :id="`mod-${m.key}-info`" class="sa__mod-meta"><span class="el-muted">{{ accessLabel(m) }} ·</span> <UiStatus :tone="moduleStatus(m).tone">{{ moduleStatus(m).label }}</UiStatus></span>
              </div>
              <UiSwitch
                :model-value="m.flagOn" :label="`Aktifkan ${m.name}`" :aria-describedby="`mod-${m.key}-info`" :disabled="!m.available" :pending="saving !== null"
                @update:model-value="(on) => toggle(m, on)"
              />
            </li>
          </ul>
          <UiNote class="sa__section">Menyalakan modul berlangganan menambah akses untuk organisasi ini. Setiap perubahan dicatat di log audit organisasi dan log audit platform.</UiNote>
        </UiCard>
        <UiCard v-else as="section" aria-label="Modul organisasi">
          <h2 class="el-h3">Modul organisasi</h2>
          <p class="el-muted">Pilih organisasi di tabel untuk melihat modulnya.</p>
        </UiCard>

        <UiCard as="section" aria-label="Buat organisasi baru" data-testid="tn-form">
          <h2 class="el-h3">Buat organisasi baru</h2>
          <form novalidate @submit.prevent="create">
            <UiErrorSummary :errors="formErrors" />
            <UiField id="tn-nama" v-slot="{ attrs }" label="Nama perusahaan" hint="Slug dibuat dari nama ini dan tidak bisa diganti setelah organisasi dibuat.">
              <input v-bind="attrs" v-model="form.name" class="el-input" type="text" maxlength="255" autocomplete="off" placeholder="PT Contoh Sejahtera" />
            </UiField>
            <UiField id="tn-email" v-slot="{ attrs }" label="Email Admin Organisasi" hint="Link undangan dikirim ke alamat ini dan berlaku 7 hari.">
              <input v-bind="attrs" v-model="form.adminEmail" class="el-input" type="email" maxlength="320" autocomplete="off" placeholder="admin@contoh.co.id" />
            </UiField>
            <UiField id="tn-admin" v-slot="{ attrs }" label="Nama Admin Organisasi" hint="Opsional.">
              <input v-bind="attrs" v-model="form.adminName" class="el-input" type="text" maxlength="255" autocomplete="off" />
            </UiField>
            <UiField v-if="encryption === 'kms'" id="tn-id" v-slot="{ attrs }" label="ID organisasi (tenant UUID dari infra)" hint="UUID yang sudah dibuat di Terraform (tenant_ids).">
              <input v-bind="attrs" v-model="form.id" class="el-input sa__mono" type="text" maxlength="36" autocomplete="off" />
            </UiField>
            <p v-if="checked && checked.for === formKey()" class="sa__slug" data-testid="slug-hasil">
              Slug: <code>{{ checked.slug }}</code>
              <UiStatus v-if="checked.exists" tone="warning">Slug ini sudah dipakai organisasi lain. Ganti nama perusahaan.</UiStatus>
              <UiStatus v-else tone="success">Slug tersedia</UiStatus>
            </p>
            <div class="sa__row sa__section">
              <UiButton variant="outlined" :disabled="busy" @click="check">Periksa</UiButton>
              <UiButton type="submit" :disabled="busy || !canCreate">Buat organisasi</UiButton>
            </div>
            <p class="el-muted sa__small">Admin Organisasi menerima undangan dan menyiapkan pengguna, jabatan, dan data sendiri.</p>
          </form>
        </UiCard>
      </div>
    </template>
  </AppShell>
</template>

<style scoped>
.sa__lead { margin: 0 0 16px; }
.sa__section { margin-top: 16px; }
.sa__row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.sa__notice { margin: 0 0 12px; }
.sa__mono { font-family: var(--el-font-mono, monospace); font-size: 0.875rem; }
.sa__slug { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin: 12px 0 0; }
/* POC30 TEN-3/TEN-4: dua kartu rata atas; satu baris per modul (mockup: padding 8px 0, garis bawah) */
.sa__cards { align-items: start; }
.sa__mods { list-style: none; margin: 0; padding: 0; }
.sa__mod { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 8px 0; border-bottom: 1px solid var(--el-outline-variant); }
.sa__mod-text { display: grid; gap: 2px; min-width: 0; }
.sa__mod-name { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.sa__mod-meta { font-size: 12px; display: inline-flex; gap: 4px; align-items: center; flex-wrap: wrap; }
.sa__small { font-size: 12px; margin: 8px 0 0; }
</style>
