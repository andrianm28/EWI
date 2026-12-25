<script setup lang="ts">
// B11 · Impor data & integrasi. PK-U4 (D4, UAT 11 Des): SEMUA impor ada di sini, berurutan, dengan prasyarat tertulis per
// langkah. Spek docs/designs/pk-u4-impor-di-admin.md bagian 2 dan 4. Kartu 1 (model kompetensi) dan 4 (KPI dan OKR)
// mempertahankan ringkasan mockup; langkah datang dari API (`summary.steps`), kartu dan prasyarat dari importSteps.ts.
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppShell from '@/components/AppShell.vue'
import { ApiError } from '@/api/client'
import { tenantAdmin, SOURCE_LABEL, type ImportChoices, type ImportStep, type ImportSummary, type LastImport } from '@/api/tenantAdmin'
import { UiButton, UiCard, UiChip, UiField, UiIcon, UiNote } from '@/ui'
import AdminLinks from './AdminLinks.vue'
import ImportStepBlock from './ImportStepBlock.vue'
import { IMPORT_CARDS, missingPrerequisites, prerequisiteText, skippedOrder, stepNames } from './importSteps'
import DacumPackagePanel from '@/components/DacumPackagePanel.vue'


const route = useRoute()
const router = useRouter()
const summary = ref<ImportSummary | null>(null)
const choices = ref<ImportChoices | null>(null)
const loading = ref(true)
const loadError = ref('')
const jobRoleId = ref('')
const period = ref('')
const kpiSource = ref('berkas')
const KPI_SOURCES = ['berkas', 'hris', 'okr']
const inviteNotice = ref('')
const inviteError = ref('')
const inviting = ref(false)
let jobPicked = false

async function load() {
  loadError.value = ''
  try {
    summary.value = (await tenantAdmin.importSummary()).data
    // pilihan awal jabatan sekali saja; setelah itu pilihan admin (termasuk "Kompetensi inti") dipertahankan
    if (!jobPicked) { jobRoleId.value = summary.value.competencyModel[0]?.jobRoleId ?? ''; jobPicked = summary.value.competencyModel.length > 0 }
  } catch (e) {
    loadError.value = e instanceof ApiError ? e.message : 'Terjadi kesalahan. Coba lagi.'
  } finally {
    loading.value = false
  }
}

async function loadChoices() {
  try { choices.value = (await tenantAdmin.importChoices()).data } catch { choices.value = { projects: [], programs: [], plans: [] } }
}
onMounted(async () => {
  await Promise.all([load(), loadChoices()])
  await nextTick()
  openFromHash(route.hash)
})
watch(() => route.hash, (h) => openFromHash(h))

const steps = computed<ImportStep[]>(() => summary.value?.steps ?? [])
const stepOf = (key: string) => steps.value.find((s) => s.key === key)
const cards = computed(() => IMPORT_CARDS.map((c) => ({ ...c, steps: c.keys.map(stepOf).filter((s): s is ImportStep => !!s) })))
const prereq = (key: string) => prerequisiteText(key, steps.value)
const missing = (key: string) => stepNames(missingPrerequisites(key, steps.value))
const skipped = computed(() => skippedOrder(steps.value)
  .map((x) => `${stepNames([x.missing])} belum diimpor, padahal ${stepNames(x.imported)} sudah.`).join(' '))

/** Hash #impor-<jenis> atau #cfg-<kartu>: buka lipatan langkah, gulir, dan fokus judulnya (dari tautan HR atau daftar urutan). */
function openFromHash(hash: string) {
  const id = hash.replace(/^#/, '')
  if (!id) return
  const el = document.getElementById(id)
  if (!el) return
  // hanya #impor-<jenis> membuka lipatan; #cfg-<kartu> cukup gulir dan fokus judul kartu
  if (el instanceof HTMLDetailsElement) el.open = true
  const heading = (el instanceof HTMLDetailsElement ? el.closest('section') : el)?.querySelector<HTMLElement>('h2, h3')
  el.scrollIntoView({ block: 'start' })
  heading?.focus({ preventScroll: true })
}
const goTo = (key: string) => {
  if (route.hash === `#impor-${key}`) openFromHash(route.hash)
  else router.replace({ hash: `#impor-${key}` })
}

// kamus dari layar ini untuk satu jabatan (sumber DACUM), atau kompetensi inti bila jabatan kosong (PK-U4 DC-F12)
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
  const parts = [e.lti ? 'LTI' : '', e.sso ? 'SSO' : '', e.webhookSync ? 'sync-back' : ''].filter(Boolean)
  if (e.status !== 'terkonfigurasi') return 'Belum dikonfigurasi'
  // CFG-2 tidak dikerjakan: B11 §7/§13 mewajibkan "Terkonfigurasi", karena belum ada uji koneksi langsung
  return parts.length ? `Terkonfigurasi (${parts.join(' · ')})` : 'Terkonfigurasi'
})

async function invite() {
  inviteNotice.value = ''
  inviteError.value = ''
  inviting.value = true
  try {
    const r = (await tenantAdmin.invitePending()).data
    inviteNotice.value = r.sent ? `Undangan masuk dikirim ke ${r.sent} karyawan.` : 'Semua karyawan sudah pernah masuk; tidak ada undangan baru.'
  } catch (e) {
    inviteError.value = e instanceof ApiError ? e.message : 'Terjadi kesalahan. Coba lagi.'
  } finally {
    inviting.value = false
  }
}
</script>

<template>
  <AppShell>
    <AdminLinks current="cfg" />
    <h1 class="el-h1">Impor data &amp; integrasi</h1>
    <p class="el-muted adm__lead">Admin Organisasi menyiapkan model kompetensi, katalog, karyawan, dan data kinerja perusahaan.</p>

    <UiNote v-if="loadError" tone="critical">{{ loadError }}</UiNote>
    <p v-else-if="loading" class="el-muted">Memuat ringkasan impor…</p>
    <template v-else-if="summary">
      <!-- PK-U4 (UAT 11 Des AI-3): urutan impor terlihat di satu tempat -->
      <UiCard v-if="steps.length" class="adm__order" data-testid="cfg-urutan">
        <h2 class="el-h3">Urutan impor</h2>
        <p class="el-muted">Impor berurutan dari atas. Tiap langkah menulis prasyaratnya; baris yang merujuk data yang belum ada di ELGOS ditolak saat diperiksa.</p>
        <UiNote v-if="skipped" tone="warning" class="adm__section"><b>Urutan terlewat.</b> {{ skipped }} Hasilnya bisa tidak tampil sampai langkah itu diimpor.</UiNote>
        <ol class="adm__steps" role="list">
          <li v-for="s in steps" :key="s.key">
            <a :href="`#impor-${s.key}`" @click.prevent="goTo(s.key)">{{ s.no }} {{ s.label }}</a>
            <UiChip :tone="s.lastImport ? 'success' : 'neutral'">{{ s.lastImport ? 'Terimpor' : 'Belum' }}</UiChip>
          </li>
        </ol>
      </UiCard>

      <UiNote v-if="!steps.length">Belum ada modul langganan yang datanya diimpor dari layar ini. Hubungi ETA untuk mengaktifkan modul.</UiNote>
      <div class="el-grid el-grid-2 adm__start adm__section">
        <template v-for="c in cards" :key="c.id">
          <UiCard v-if="c.steps.length || c.id === 'cfg-kamus' || c.id === 'cfg-kpi'" :id="c.id" :data-testid="c.id">
            <h2 class="el-h3 adm__card-title" tabindex="-1">{{ c.title }}</h2>
            <p class="el-muted">{{ c.lead }}</p>

            <template v-if="c.id === 'cfg-kamus'">
              <!-- P-D CFG-1: tiap berkas di kotak berbingkai dengan ikon dan chip kanan (mockup .mod) -->
              <ul class="adm__list">
                <li v-for="m in summary.competencyModel" :key="m.jobRoleId" class="adm__file">
                  <UiIcon name="table_chart" :size="20" />
                  <span class="adm__file-text"><b>{{ m.jobRoleName }}</b><br /><span class="el-muted">{{ m.lastImport ? fileLine(m.lastImport) : 'Belum ada berkas yang diimpor' }}</span></span>
                  <UiChip :tone="m.status === 'terimpor' ? 'success' : 'neutral'">{{ m.status === 'terimpor' ? `Terimpor · ${m.competencyCount} kompetensi` : 'Belum diimpor' }}</UiChip>
                </li>
              </ul>
              <p v-if="!summary.competencyModel.length" class="el-muted">Belum ada jabatan.<template v-if="summary.dacumPackage"> Unggah Paket DACUM di bawah<template v-if="stepOf('dna_job_levels')">, atau mulai dari langkah {{ stepOf('dna_job_levels')!.no }} {{ stepOf('dna_job_levels')!.label }}</template>.</template><template v-else-if="stepOf('dna_job_levels')"> Mulai dari langkah {{ stepOf('dna_job_levels')!.no }} {{ stepOf('dna_job_levels')!.label }}.</template></p>
              <section v-if="summary.dacumPackage" class="adm__section" aria-label="Paket DACUM">
                <p class="el-muted">Cara cepat: satu berkas Paket DACUM mengisi jabatan, jenjang, job function, kamus, dan modul sekaligus. Langkah terpisah di bawah tetap bisa dipakai.</p>
                <DacumPackagePanel :job-roles="summary.competencyModel.map((m) => m.jobRoleName)" @saved="load" />
              </section>
            </template>

            <template v-if="c.id === 'cfg-kpi'">
              <ul class="adm__list">
                <li v-for="p in summary.performance" :key="p.period" class="adm__file">
                  <UiIcon name="upload_file" :size="20" />
                  <span class="adm__file-text"><b>{{ p.period }}</b><br /><span class="el-muted">{{ p.lastImport ? fileLine(p.lastImport) : 'Diisi tanpa berkas' }}{{ p.missed ? ` · ${p.missed} belum tercapai` : '' }}</span></span>
                  <!-- P-D CFG-4: chip sukses jumlah key result (1 baris target = 1 key result); belum tercapai di teks -->
                  <UiChip :tone="p.records ? 'success' : 'neutral'">{{ p.records }} key result</UiChip>
                </li>
              </ul>
              <p v-if="!summary.performance.length" class="el-muted">Belum ada data kinerja.</p>
            </template>

            <ImportStepBlock v-for="s in c.steps" :key="s.key" :step="s" :prerequisite="prereq(s.key)" :missing="missing(s.key)" :choices="choices"
              :options="s.key === 'dna_competencies' ? dnaOptions : s.key === 'tna_performance' ? tnaOptions : undefined" @imported="load">
              <UiField v-if="s.key === 'dna_competencies'" id="cfg-jabatan" v-slot="{ attrs }" label="Impor kamus untuk jabatan" class="adm__section">
                <select v-bind="attrs" v-model="jobRoleId" class="el-input">
                  <option v-for="m in summary.competencyModel" :key="m.jobRoleId" :value="m.jobRoleId">{{ m.jobRoleName }}</option>
                  <option value="">Kompetensi inti (semua jabatan)</option>
                </select>
              </UiField>
              <template v-if="s.key === 'tna_performance'">
                <UiField id="cfg-periode" v-slot="{ attrs }" label="Periode" hint="Misalnya 2026-Q4. Dipakai untuk baris yang kolom Periode-nya kosong." class="adm__section">
                  <input v-bind="attrs" v-model="period" class="el-input" type="text" maxlength="32" />
                </UiField>
                <UiField id="cfg-sumber-kpi" v-slot="{ attrs }" label="Sumber data kinerja" class="adm__section">
                  <select v-bind="attrs" v-model="kpiSource" class="el-input">
                    <option v-for="k in KPI_SOURCES" :key="k" :value="k">{{ SOURCE_LABEL[k] }}</option>
                  </select>
                </UiField>
              </template>
            </ImportStepBlock>

            <div v-if="c.id === 'cfg-karyawan' && c.steps.length" class="adm__section" data-testid="cfg-undangan">
              <UiButton variant="tonal" size="sm" icon="person_add" :disabled="inviting" @click="invite">Kirim undangan masuk ke karyawan yang belum pernah masuk</UiButton>
              <p class="el-muted adm__small">Karyawan masuk lewat link di email (tanpa password). Link undangan berlaku 7 hari.</p>
              <p class="adm__notice" role="status">{{ inviteNotice }}</p>
              <p v-if="inviteError" class="adm__error" role="alert">{{ inviteError }}</p>
            </div>
          </UiCard>
        </template>
      </div>

      <UiCard class="adm__section" data-testid="cfg-integrasi">
        <h2 class="el-h3">Integrasi pembelajaran</h2>
        <div class="adm__row">
          <UiChip :tone="em?.status === 'terkonfigurasi' ? 'success' : 'neutral'">EliteMentor: {{ emDetail }}</UiChip>
          <UiChip>Tujuan pembelajaran: {{ summary.integrations.lms.targets.map((t) => LMS_LABEL[t] ?? t).join(', ') || 'belum dipilih' }}</UiChip>
          <UiChip v-if="summary.integrations.lms.gapExport">LMS perusahaan: ekspor gap bila EliteMentor tidak dipakai</UiChip>
        </div>
        <p v-if="em && !em.organizationMapped && !em.lti" class="el-muted adm__section">Perusahaan Anda belum disambungkan ke EliteMentor. Hubungi ETA untuk menyambungkannya.</p>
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
.adm__steps { margin: 12px 0 0; padding-left: 0; list-style: none; display: grid; gap: 8px; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); }
.adm__steps li { display: flex; gap: 8px; align-items: center; justify-content: space-between; }
.adm__steps a { color: var(--el-primary); }
.adm__small { font-size: 13px; margin: 4px 0 0; }
.adm__notice { color: var(--el-success); font-weight: 500; margin: 4px 0 0; }
.adm__notice:empty { display: none; }
.adm__error { color: var(--el-error, #b3261e); margin: 4px 0 0; }
.adm__card-title:focus { outline: 2px solid var(--el-primary); outline-offset: 2px; }
</style>
