<script setup lang="ts">
// B11 · Impor data & integrasi. Admin tenant menyiapkan model kompetensi per jabatan dan data kinerja per periode.
import { computed, onMounted, ref } from 'vue'
import AppShell from '@/components/AppShell.vue'
import { ApiError } from '@/api/client'
import { tenantAdmin, SOURCE_LABEL, type ImportSummary, type LastImport } from '@/api/tenantAdmin'
import { UiCard, UiChip, UiField, UiIcon, UiNote } from '@/ui'
import AdminLinks from './AdminLinks.vue'
import ImportFlow from './ImportFlow.vue'
import DacumPackagePanel from '@/components/DacumPackagePanel.vue'

const summary = ref<ImportSummary | null>(null)
const loading = ref(true)
const loadError = ref('')
const jobRoleId = ref('')
const period = ref('')
const kpiSource = ref('berkas')
const KPI_SOURCES = ['berkas', 'hris', 'okr']

async function load() {
  loadError.value = ''
  try {
    summary.value = (await tenantAdmin.importSummary()).data
    if (!jobRoleId.value) jobRoleId.value = summary.value.competencyModel[0]?.jobRoleId ?? ''
  } catch (e) {
    loadError.value = e instanceof ApiError ? e.message : 'Terjadi kesalahan. Coba lagi.'
  } finally {
    loading.value = false
  }
}
onMounted(load)

// kamus dari layar ini selalu untuk satu jabatan, dengan sumber DACUM (spek 6.3)
const dnaOptions = computed(() => ({ jobRoleId: jobRoleId.value, source: 'dacum' }))
const tnaOptions = computed(() => ({ period: period.value.trim(), source: kpiSource.value }))
const when = (s: string) => new Date(s).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' })
const fileLine = (i: LastImport) => `${i.source ? `${SOURCE_LABEL[i.source] ?? i.source} · ` : ''}${i.filename} · ${when(i.uploadedAt)}${i.uploadedByName ? ` · ${i.uploadedByName}` : ''}`
const LMS_LABEL: Record<string, string> = { elitementor: 'EliteMentor', moodle: 'Moodle' }
const em = computed(() => summary.value?.integrations.elitementor)
const emDetail = computed(() => {
  const e = em.value
  if (!e) return ''
  // status ini hanya berarti konfigurasi lengkap, bukan uji koneksi langsung
  const parts = [e.sso ? 'SSO' : '', e.webhookSync ? 'sync-back' : ''].filter(Boolean)
  if (e.status !== 'terkonfigurasi') return 'Belum dikonfigurasi'
  // CFG-2 tidak dikerjakan: B11 §7/§13 mewajibkan "Terkonfigurasi", karena belum ada uji koneksi langsung
  return parts.length ? `Terkonfigurasi (${parts.join(' · ')})` : 'Terkonfigurasi'
})
</script>

<template>
  <AppShell>
    <AdminLinks current="cfg" />
    <h1 class="el-h1">Impor data &amp; integrasi</h1>
    <p class="el-muted adm__lead">Admin menyiapkan model kompetensi dan data kinerja perusahaan.</p>

    <UiNote v-if="loadError" tone="critical">{{ loadError }}</UiNote>
    <p v-else-if="loading" class="el-muted">Memuat ringkasan impor…</p>
    <template v-else-if="summary">
      <div class="el-grid el-grid-2 adm__start">
        <UiCard data-testid="cfg-kamus">
          <h2 class="el-h3">1. Model kompetensi</h2>
          <p class="el-muted">Hasil DACUM Tool 1 sampai 3 (xlsx), per jabatan.</p>
          <!-- P-D CFG-1: tiap berkas di kotak berbingkai dengan ikon dan chip kanan (mockup .mod) -->
          <ul class="adm__list">
            <li v-for="m in summary.competencyModel" :key="m.jobRoleId" class="adm__file">
              <UiIcon name="table_chart" :size="20" />
              <span class="adm__file-text"><b>{{ m.jobRoleName }}</b><br /><span class="el-muted">{{ m.lastImport ? fileLine(m.lastImport) : 'Belum ada berkas yang diimpor' }}</span></span>
              <UiChip :tone="m.status === 'terimpor' ? 'success' : 'neutral'">{{ m.status === 'terimpor' ? `Terimpor · ${m.competencyCount} kompetensi` : 'Belum diimpor' }}</UiChip>
            </li>
          </ul>
          <p v-if="!summary.competencyModel.length" class="el-muted">Belum ada jabatan. <template v-if="summary.dacumPackage">Unggah Paket DACUM di bawah, atau </template><RouterLink :to="{ name: 'jobs' }">{{ summary.dacumPackage ? 'tambah jabatan' : 'Tambah jabatan' }}</RouterLink> lebih dulu.</p>
          <!-- P-D CFG-3: formulir impor dilipat (kartu mockup ringkas); isi tidak di-unmount saat ditutup -->
          <details v-else class="adm__fold">
            <summary>Impor berkas <span class="el-sr-only">model kompetensi</span></summary>
            <UiField id="cfg-jabatan" v-slot="{ attrs }" label="Impor kamus untuk jabatan" class="adm__section">
              <select v-bind="attrs" v-model="jobRoleId" class="el-input">
                <option v-for="m in summary.competencyModel" :key="m.jobRoleId" :value="m.jobRoleId">{{ m.jobRoleName }}</option>
              </select>
            </UiField>
            <ImportFlow area="dna" :options="dnaOptions" @imported="load" />
          </details>
          <!-- PK-U3: Paket DACUM (satu berkas DACUM mengisi jabatan sampai modul); tampil juga saat belum ada jabatan -->
          <DacumPackagePanel v-if="summary.dacumPackage" :job-roles="summary.competencyModel.map((m) => m.jobRoleName)" @saved="load" />
        </UiCard>

        <UiCard data-testid="cfg-kpi">
          <h2 class="el-h3">2. KPI dan OKR</h2>
          <p class="el-muted">Data kinerja per periode dari HRIS atau berkas.</p>
          <ul class="adm__list">
            <li v-for="p in summary.performance" :key="p.period" class="adm__file">
              <UiIcon name="upload_file" :size="20" />
              <span class="adm__file-text"><b>{{ p.period }}</b><br /><span class="el-muted">{{ p.lastImport ? fileLine(p.lastImport) : 'Diisi tanpa berkas' }}{{ p.missed ? ` · ${p.missed} belum tercapai` : '' }}</span></span>
              <!-- P-D CFG-4: chip sukses jumlah key result (1 baris target = 1 key result); belum tercapai di teks -->
              <UiChip :tone="p.records ? 'success' : 'neutral'">{{ p.records }} key result</UiChip>
            </li>
          </ul>
          <p v-if="!summary.performance.length" class="el-muted">Belum ada data kinerja.</p>
          <details class="adm__fold">
            <summary>Impor berkas <span class="el-sr-only">KPI dan OKR</span></summary>
            <UiField id="cfg-periode" v-slot="{ attrs }" label="Periode" hint="Misalnya 2026-Q4. Dipakai untuk baris yang kolom Periode-nya kosong." class="adm__section">
              <input v-bind="attrs" v-model="period" class="el-input" type="text" maxlength="32" />
            </UiField>
            <UiField id="cfg-sumber-kpi" v-slot="{ attrs }" label="Sumber data kinerja" class="adm__section">
              <select v-bind="attrs" v-model="kpiSource" class="el-input">
                <option v-for="k in KPI_SOURCES" :key="k" :value="k">{{ SOURCE_LABEL[k] }}</option>
              </select>
            </UiField>
            <ImportFlow area="tna" :options="tnaOptions" @imported="load" />
          </details>
        </UiCard>
      </div>

      <UiCard class="adm__section" data-testid="cfg-integrasi">
        <h2 class="el-h3">Integrasi pembelajaran</h2>
        <div class="adm__row">
          <UiChip :tone="em?.status === 'terkonfigurasi' ? 'success' : 'neutral'">EliteMentor: {{ emDetail }}</UiChip>
          <UiChip>Tujuan pembelajaran: {{ summary.integrations.lms.targets.map((t) => LMS_LABEL[t] ?? t).join(', ') || 'belum dipilih' }}</UiChip>
          <UiChip v-if="summary.integrations.lms.gapExport">LMS perusahaan: ekspor gap bila EliteMentor tidak dipakai</UiChip>
        </div>
        <p v-if="em && !em.organizationMapped" class="el-muted adm__section">Perusahaan Anda belum disambungkan ke EliteMentor. Hubungi ETA untuk menyambungkannya.</p>
      </UiCard>
    </template>
  </AppShell>
</template>

<style scoped>
.adm__lead { margin: 0 0 16px; }
.adm__section { margin-top: 16px; }
.adm__start { align-items: start; }
.adm__row { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; }
.adm__list { list-style: none; margin: 12px 0 0; padding: 0; }
.adm__file { display: flex; gap: 8px; align-items: center; padding: 12px 14px; margin-bottom: 8px; border: 1px solid var(--el-outline-variant); border-radius: 12px; background: var(--el-surface-card); }
.adm__file-text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.adm__fold { margin-top: 8px; }
.adm__fold summary { cursor: pointer; color: var(--el-primary); font-weight: 500; font-size: 14px; }
</style>
