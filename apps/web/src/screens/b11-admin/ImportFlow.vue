<script setup lang="ts">
// B11 + PK-U4: alur impor satu jenis untuk layar Admin (unggah, petakan kolom, periksa, simpan). Semua jenis impor ada di
// layar Admin sejak D4 (spek docs/designs/pk-u4-impor-di-admin.md bagian 4); perilaku ImportPanel HR lama dipindah ke sini:
// deskripsi dan templat jenis, isian opsi jenis, satu pilihan langsung terpilih, ubah pemetaan/isian membatalkan pratinjau.
// U-03 (UAT 11 Des): tombol "Pilih berkas" berlabel, nama berkas terpilih tampil, bukan input file mentah.
import { computed, onMounted, ref, watch } from 'vue'
import { ApiError } from '@/api/client'
import type { ImportBatch, ImportKind, ImportOption, ImportPreview, Mapping } from '@/api/imports'
import { tenantAdmin, type ImportArea, type ImportChoices } from '@/api/tenantAdmin'
import { useSessionStore } from '@/stores/session'
import { UiButton, UiErrorSummary, UiNote } from '@/ui'

const props = defineProps<{
  area: ImportArea
  kind: string
  /** isian khusus dari induk (mis. jabatan + sumber untuk kamus, periode + sumber untuk kinerja) */
  options?: Record<string, string>
  choices?: ImportChoices | null
  /** id teks prasyarat langkah, dihubungkan ke tombol Pilih berkas */
  describedBy?: string
  disabledReason?: string
  /** nama langkah, ditambahkan tersembunyi ke tombol yang berulang di tiap langkah (Pilih berkas, Unduh) */
  label?: string
}>()
const emit = defineEmits<{ imported: [] }>()

const meta = ref<ImportKind | null>(null)
const batch = ref<ImportBatch | null>(null)
const picked = ref('')
const mapping = ref<Mapping>({})
const own = ref<Record<string, string>>({})
const preview = ref<ImportPreview | null>(null)
const errors = ref<{ message: string }[]>([])
const notice = ref('')
const unused = ref('')
const busy = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)
const inputId = computed(() => `impor-berkas-${props.kind}`)
const fail = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan. Muat ulang halaman lalu coba lagi.')
// isian jenis yang diisi di layar ini (yang `internal` diisi induk lewat props.options)
const ownOptions = computed<ImportOption[]>(() => (meta.value?.options ?? []).filter((o) => !(props.options && o.key in props.options)))
const allOptions = computed(() => ({ ...own.value, ...(props.options ?? {}) }))

function listFor(o: ImportOption): { value: string; label: string }[] | null {
  const c = props.choices
  if (o.type === 'project') return (c?.projects ?? []).map((p) => ({ value: p.id, label: p.name }))
  if (o.type === 'lim_plan') return (c?.plans ?? []).map((p) => ({ value: p.id, label: p.name }))
  if (o.key === 'programKey') return (c?.programs ?? []).map((p) => ({ value: p.key, label: p.name }))
  return null
}
/** Satu pilihan program/rencana = langsung terpilih (perilaku ImportPanel presetOptions). Proyek boleh kosong. */
function preset() {
  const out: Record<string, string> = {}
  for (const o of ownOptions.value) {
    const list = listFor(o)
    // isian yang sudah diketik admin tidak ditimpa saat daftar pilihan datang belakangan
    out[o.key] = own.value[o.key] || (list && list.length === 1 && o.type !== 'project' ? list[0]!.value : '')
  }
  own.value = out
}

// proses yang sedang berjalan diumumkan lewat role="status" yang sama dengan hasil (modern-web-guidance: forms)
const working = ref('')
async function run(fn: () => Promise<void>, label = '') {
  errors.value = []
  busy.value = true
  working.value = label
  try { await fn() } catch (e) { errors.value = [{ message: fail(e) }] } finally { busy.value = false; working.value = '' }
}
async function loadMeta() {
  meta.value = (await tenantAdmin.importKinds(props.area)).data.find((k) => k.key === props.kind) ?? null
  preset()
}
onMounted(() => run(loadMeta))
watch(() => props.choices, preset)

function reset() {
  batch.value = null
  preview.value = null
  mapping.value = {}
  picked.value = ''
  if (fileInput.value) fileInput.value.value = ''
}
// mengganti jabatan, periode, isian, atau pemetaan membatalkan pratinjau lama
watch([() => props.options, own, mapping], () => { preview.value = null }, { deep: true })

const choose = () => fileInput.value?.click()
const onFile = (ev: Event) => run(async () => {
  const file = (ev.target as HTMLInputElement).files?.[0]
  if (!file) return
  notice.value = ''
  unused.value = ''
  preview.value = null
  picked.value = file.name
  if (!meta.value) await loadMeta()
  if (!meta.value) throw new Error('jenis tidak tersedia')
  batch.value = (await tenantAdmin.upload(props.area, props.kind, file)).data
  mapping.value = { ...batch.value.mapping }
}, 'Mengunggah dan membaca berkas…')
// RV-3.17: baris hasil DNA yang tersimpan tetapi kalah dari hasil lama bertanggal lebih akhir. Tanpa ini "1 baris disimpan"
// terbaca seolah skornya sudah berganti.
const session = useSessionStore()
function unusedText(rows: number[] = []) {
  if (!rows.length) return ''
  const more = rows.length - 10
  const correctable = session.hasFlag('dna.development') && session.hasFlag('dna.assessment_correction')
  return `Baris ${rows.slice(0, 10).join(', ')}${more > 0 ? ` dan ${more} baris lain` : ''} belum dipakai karena sudah ada hasil yang lebih baru.`
    + (correctable ? ' Bila tanggal hasil itu salah, minta HR mengoreksinya di Developmental Needs.' : '')
}
const check = () => run(async () => { preview.value = (await tenantAdmin.preview(props.area, batch.value!.id, mapping.value, allOptions.value)).data }, 'Memeriksa baris…')
const save = () => run(async () => {
  const saved = (await tenantAdmin.commit(props.area, batch.value!.id, mapping.value, allOptions.value)).data
  const r = saved.result
  notice.value = `${r?.imported ?? 0} baris disimpan dari ${saved.filename}${r?.rejectedCount ? `, ${r.rejectedCount} baris dilewati` : ''}.`
  unused.value = unusedText(r?.older)
  reset()
  emit('imported')
}, 'Menyimpan…')
const mappedFields = computed(() => (meta.value?.fields ?? []).filter((f) => mapping.value[f.key]))
const cell = (v: unknown) => (v === null || v === undefined || v === '' ? '–' : String(v))
const download = (format: 'xlsx' | 'csv') => run(() => tenantAdmin.downloadTemplate(props.area, props.kind, format))
</script>

<template>
  <div class="imp">
    <UiErrorSummary :errors="errors" />
    <!-- wadah status selalu ada: wilayah yang baru muncul bersama teksnya tidak selalu dibacakan (modern-web-guidance) -->
    <div role="status">
      <p class="imp__notice" :class="{ 'imp__notice--busy': working }">{{ working || notice }}</p>
      <p v-if="unused" class="imp__unused">{{ unused }}</p>
    </div>
    <UiNote v-if="disabledReason" tone="warning">{{ disabledReason }}</UiNote>
    <template v-else>
      <div class="imp__row imp__tpl">
        <span class="el-muted">Templat:</span>
        <UiButton variant="text" size="sm" icon="download" :disabled="busy" @click="download('xlsx')">Unduh XLSX<span v-if="label" class="el-sr-only"> {{ label }}</span></UiButton>
        <UiButton variant="text" size="sm" icon="download" :disabled="busy" @click="download('csv')">Unduh CSV<span v-if="label" class="el-sr-only"> {{ label }}</span></UiButton>
      </div>

      <div v-if="ownOptions.length" class="imp__opts">
        <div v-for="o in ownOptions" :key="o.key" class="imp__opt">
          <label class="el-label" :for="`opt-${kind}-${o.key}`">{{ o.label }}{{ o.required ? ' *' : '' }}</label>
          <select v-if="listFor(o)" :id="`opt-${kind}-${o.key}`" v-model="own[o.key]" class="el-input">
            <option value="">{{ o.type === 'project' ? 'Tanpa proyek' : 'Pilih' }}</option>
            <option v-for="c in listFor(o)!" :key="c.value" :value="c.value">{{ c.label }}</option>
          </select>
          <input v-else :id="`opt-${kind}-${o.key}`" v-model="own[o.key]" class="el-input" :type="o.type === 'date' ? 'date' : 'text'" />
        </div>
      </div>

      <!-- U-03: input file disembunyikan visual tetapi tetap berlabel; tombol yang jelas memicunya -->
      <label class="el-label" :for="inputId">Berkas (.xlsx atau .csv)</label>
      <input :id="inputId" ref="fileInput" class="el-sr-only" tabindex="-1" type="file" accept=".xlsx,.csv" :disabled="busy" @change="onFile" />
      <div class="imp__row">
        <UiButton variant="outlined" size="sm" icon="upload_file" :disabled="busy" :aria-describedby="describedBy" @click="choose">Pilih berkas<span v-if="label" class="el-sr-only"> {{ label }}</span></UiButton>
        <span class="el-muted imp__file">{{ picked || 'Belum ada berkas dipilih' }}</span>
      </div>

      <div v-if="batch && meta" class="imp__gap" :data-testid="`impor-pemetaan-${kind}`">
        <p class="el-muted">{{ batch.filename }} · {{ batch.rowCount }} baris. Cocokkan kolom berkas dengan isian ELGOS; yang bertanda * wajib.</p>
        <div class="imp__map">
          <template v-for="f in meta.fields" :key="f.key">
            <label :for="`map-${kind}-${f.key}`">{{ f.header }}{{ f.required ? ' *' : '' }}<span v-if="f.oneOf" class="el-muted"> (salah satu)</span></label>
            <select :id="`map-${kind}-${f.key}`" v-model="mapping[f.key]" class="el-input">
              <option :value="null">Tidak dipakai</option>
              <option v-for="h in batch.headers" :key="h" :value="h">{{ h }}</option>
            </select>
          </template>
        </div>
        <div class="imp__row imp__gap">
          <UiButton variant="tonal" size="sm" :disabled="busy" @click="check">Periksa</UiButton>
          <UiButton v-if="preview && preview.valid" size="sm" :disabled="busy" @click="save">Simpan {{ preview.valid }} baris</UiButton>
          <UiButton variant="text" size="sm" :disabled="busy" @click="reset">Batal</UiButton>
        </div>
        <div v-if="preview" class="imp__gap" :data-testid="`impor-pratinjau-${kind}`">
          <p>{{ preview.valid }} baris valid<span v-if="preview.rejectedCount">, {{ preview.rejectedCount }} baris akan dilewati</span>.</p>
          <ul v-if="preview.rejected.length" class="imp__rejected">
            <li v-for="r in preview.rejected" :key="r.row">Baris {{ r.row }}: {{ r.reason }}</li>
          </ul>
          <div v-if="preview.sample.length && meta" class="imp__sample" tabindex="0" role="region" aria-label="Contoh baris valid">
            <table>
              <caption class="el-sr-only">Contoh baris valid</caption>
              <thead><tr><th scope="col">Baris</th><th v-for="f in mappedFields" :key="f.key" scope="col">{{ f.header }}</th></tr></thead>
              <tbody>
                <tr v-for="r in preview.sample.slice(0, 5)" :key="r.row">
                  <td>{{ r.row }}</td>
                  <td v-for="f in mappedFields" :key="f.key">{{ cell(r.values[f.key]) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.imp { margin-top: 12px; }
.imp__gap { margin-top: 12px; }
.imp__row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.imp__tpl { margin-bottom: 8px; }
.imp__file { overflow-wrap: anywhere; }
.imp__notice { color: var(--el-success); font-weight: 500; margin: 0 0 8px; }
.imp__notice:empty { display: none; }
.imp__unused { color: var(--el-warning); margin: 0 0 8px; }
.imp__notice--busy { color: var(--el-on-surface-variant); font-weight: 400; }
.imp__opts { display: grid; gap: 8px 12px; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); margin-bottom: 12px; }
.imp__map { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px 12px; align-items: center; margin-top: 8px; }
.imp__map .el-input, .imp__opt .el-input { height: 40px; width: 100%; }
.imp__sample { margin-top: 8px; overflow-x: auto; font-size: 13px; }
.imp__sample table { border-collapse: collapse; width: 100%; }
.imp__sample th, .imp__sample td { padding: 4px 8px; text-align: left; border-top: 1px solid var(--el-outline-variant); }
.imp__sample th { color: var(--el-on-surface-variant); font-weight: 500; }
.imp__rejected { margin: 4px 0 0; padding-left: 20px; max-height: 160px; overflow-y: auto; color: var(--el-warning); }
</style>
