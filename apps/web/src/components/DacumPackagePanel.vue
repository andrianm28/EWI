<script setup lang="ts">
// PK-U3 Paket DACUM (docs/designs/pk-u3-paket-dacum.md bagian 8): unggah satu workbook atau ubah DACUM mentah,
// periksa pratinjau, lalu simpan. Komponen mandiri (tanpa props wajib) supaya mudah dipindah; emit `saved`.
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { ApiError } from '@/api/client'
import { dacum, type PackageBatch, type PackagePreview, type SheetMessage } from '@/api/dacum'
import { UiButton, UiErrorSummary } from '@/ui'

const props = withDefaults(defineProps<{ jobRoles?: string[] }>(), { jobRoles: () => [] })
const emit = defineEmits<{ saved: [] }>()

const batch = ref<PackageBatch | null>(null)
const preview = ref<PackagePreview | null>(null)
const errors = ref<{ message: string }[]>([])
const notice = ref('')
const busy = ref('')
const jobRole = ref('')
const converting = ref(false)
const packageInput = ref<HTMLInputElement | null>(null)
const rawInput = ref<HTMLInputElement | null>(null)
const heading = ref<HTMLElement | null>(null)
let timer: ReturnType<typeof setTimeout> | null = null
let gone = false
onBeforeUnmount(() => { gone = true; if (timer) clearTimeout(timer) })

const fail = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan. Coba lagi.')
const where = (m: SheetMessage) => `Lembar ${m.sheet}${m.row ? ` baris ${m.row}` : ''}: ${m.message}`
const packageErrors = computed(() => (preview.value?.errors ?? []).map((m) => ({ message: where(m) })))
const SOURCE: Record<string, string> = { paket: 'Paket DACUM', eta: 'Dikenali sebagai form DACUM ETA', ai: 'Diubah oleh AI, periksa setiap lembar sebelum menyimpan' }
const ROWS = [['levels', 'Jenjang'], ['jobFunctions', 'Job function'], ['competencies', 'Kompetensi'], ['modules', 'Modul']] as const

async function run(label: string, fn: () => Promise<void>) {
  errors.value = []
  busy.value = label
  try { await fn() } catch (e) { errors.value = [{ message: fail(e) }] } finally { busy.value = '' }
}
async function show(b: PackageBatch, p: PackagePreview | null) {
  batch.value = b
  preview.value = p
  await nextTick()
  heading.value?.focus()
}
function reset() {
  batch.value = null
  preview.value = null
  for (const el of [packageInput.value, rawInput.value]) if (el) el.value = ''
}
/** Ambil berkas lalu kosongkan input, supaya memilih berkas yang sama lagi (setelah galat) tetap memicu change. */
const pick = (ev: Event) => {
  const input = ev.target as HTMLInputElement
  const file = input.files?.[0] ?? null
  input.value = ''
  return file
}

const onPackage = (ev: Event) => run('Membaca Paket DACUM', async () => {
  const file = pick(ev)
  if (!file) return
  notice.value = ''
  const { data } = await dacum.upload(file)
  await show(data.batch, data.preview)
})

function startConvert() {
  if (!jobRole.value.trim()) { errors.value = [{ message: 'Pilih atau ketik jabatan tujuan sebelum memilih berkas DACUM' }]; return }
  rawInput.value?.click()
}
const onRaw = (ev: Event) => run('Mengubah DACUM', async () => {
  const file = pick(ev)
  if (!file) return
  notice.value = ''
  reset()
  const { data } = await dacum.convert(file, jobRole.value.trim())
  converting.value = true
  try {
    // tugas berjalan di latar; status diperiksa tiap 3 detik sampai selesai
    while (!gone) {
      const job = (await dacum.job(data.id)).data
      if (job.status === 'failed') throw new ApiError(422, 'CONVERT_FAILED', job.error ?? 'Gagal mengubah DACUM')
      if (job.status === 'done' && job.batchId) {
        const b = (await dacum.get(job.batchId)).data
        await show(b.batch, b.preview)
        return
      }
      await new Promise((r) => { timer = setTimeout(r, 3000) })
    }
  } finally { converting.value = false }
})

const save = () => run('Menyimpan paket', async () => {
  try {
    const { data } = await dacum.commit(batch.value!.id)
    const s = data.summary
    const total = s.competencies.created + s.competencies.updated + s.competencies.unchanged
    notice.value = `Paket DACUM tersimpan: ${total} kompetensi, ${s.modules.created + s.modules.updated + s.modules.unchanged} modul.${s.pendingApproval ? ` ${s.pendingApproval} kompetensi menunggu Sahkan HR di layar kamus.` : ''}`
    reset()
    emit('saved')
  } catch (e) {
    // data berubah sejak pratinjau: tampilkan pratinjau terbaru dengan galatnya
    if (e instanceof ApiError && e.code === 'PACKAGE_INVALID' && batch.value) {
      const b = (await dacum.get(batch.value.id)).data
      await show(b.batch, b.preview)
    }
    throw e
  }
})
const downloadWorkbook = () => run('Mengunduh workbook', () => dacum.workbook(batch.value!.id))
const downloadTemplate = () => run('Mengunduh template', () => dacum.template())
</script>

<template>
  <section class="dpk" aria-labelledby="dpk-judul" data-testid="dacum-paket">
    <h3 id="dpk-judul" class="el-h3">Paket DACUM</h3>
    <p class="el-muted dpk__lead">Satu berkas mengisi jabatan, jenjang, job function, kamus kompetensi, dan library modul.</p>
    <UiErrorSummary :errors="errors" />
    <!-- wilayah status selalu ada (kosong lebih dulu) supaya pembaca layar mengumumkan pesan yang masuk -->
    <p class="dpk__notice" role="status">{{ notice }}</p>

    <div class="dpk__row">
      <UiButton size="sm" :disabled="!!busy" @click="packageInput?.click()">Unggah Paket DACUM</UiButton>
      <UiButton variant="text" size="sm" :disabled="!!busy" @click="downloadTemplate">Unduh template Paket DACUM</UiButton>
      <input ref="packageInput" type="file" accept=".xlsx" hidden data-testid="dacum-paket-berkas" @change="onPackage" />
    </div>

    <details class="dpk__fold">
      <summary>Ubah DACUM mentah</summary>
      <label class="el-label" for="dpk-jabatan">Jabatan tujuan</label>
      <input id="dpk-jabatan" v-model="jobRole" class="el-input" list="dpk-jabatan-daftar" maxlength="255" autocomplete="off" aria-describedby="dpk-jabatan-bantu" />
      <datalist id="dpk-jabatan-daftar"><option v-for="n in props.jobRoles" :key="n" :value="n" /></datalist>
      <p id="dpk-jabatan-bantu" class="el-muted dpk__hint">Pilih jabatan yang ada atau ketik jabatan baru. Form DACUM ETA dikenali langsung tanpa AI. Format lain hanya bisa diubah bila ETA mengaktifkan pengubah AI; isi berkas, termasuk nama yang tertulis di dalamnya, lalu dikirim ke layanan AI (Amazon Bedrock).</p>
      <UiButton variant="tonal" size="sm" :disabled="!!busy" @click="startConvert">Pilih berkas DACUM</UiButton>
      <input ref="rawInput" type="file" accept=".xlsx" hidden data-testid="dacum-mentah-berkas" @change="onRaw" />
    </details>

    <div v-if="busy" class="dpk__busy">
      <label for="dpk-proses">{{ busy }}{{ converting ? ' (bisa beberapa menit)' : '' }}</label>
      <progress id="dpk-proses" />
    </div>

    <div v-if="batch && preview" class="dpk__preview" data-testid="dacum-pratinjau">
      <h4 ref="heading" class="el-h3" tabindex="-1">Pratinjau: {{ preview.jobRole || batch.filename }}</h4>
      <p class="el-muted">{{ SOURCE[batch.source] }} · {{ batch.filename }}<span v-if="preview.isNewJobRole !== null"> · {{ preview.isNewJobRole ? 'jabatan baru' : 'jabatan yang sudah ada' }}</span></p>
      <UiErrorSummary title="Paket belum bisa disimpan" :errors="packageErrors" />
      <table v-if="preview.summary" class="dpk__table">
        <caption class="el-sr-only">Ringkasan perubahan paket</caption>
        <thead><tr><th scope="col">Isi</th><th scope="col">Baru</th><th scope="col">Diubah</th><th scope="col">Sama</th></tr></thead>
        <tbody>
          <tr v-for="[k, label] in ROWS" :key="k">
            <th scope="row">{{ label }}</th>
            <td>{{ preview.summary[k].created }}</td><td>{{ preview.summary[k].updated }}</td><td>{{ preview.summary[k].unchanged }}</td>
          </tr>
        </tbody>
      </table>
      <p v-if="preview.summary">{{ preview.summary.items }} butir K/S/A. {{ preview.summary.pendingApproval }} kompetensi akan menunggu Sahkan HR.</p>
      <div v-if="preview.warnings.length" class="dpk__warn">
        <h5 class="el-label">Perlu diperhatikan</h5>
        <ul><li v-for="(w, i) in preview.warnings" :key="i">{{ where(w) }}</li></ul>
      </div>
      <details v-if="preview.sample.length" class="dpk__fold">
        <summary>Contoh kompetensi ({{ preview.sample.length }})</summary>
        <ul><li v-for="c in preview.sample" :key="c.code">{{ c.code }} · {{ c.name }}<span v-if="c.programTier"> · {{ c.programTier }}</span> · {{ c.status }}</li></ul>
      </details>
      <div class="dpk__row">
        <UiButton size="sm" :disabled="!!busy || !preview.canCommit" :aria-describedby="preview.canCommit ? undefined : 'dpk-alasan'" @click="save">Simpan paket</UiButton>
        <UiButton v-if="batch.source !== 'paket'" variant="tonal" size="sm" :disabled="!!busy" @click="downloadWorkbook">Unduh workbook</UiButton>
        <UiButton variant="text" size="sm" :disabled="!!busy" @click="reset">Batal</UiButton>
      </div>
      <p v-if="!preview.canCommit" id="dpk-alasan" class="el-muted">Simpan nonaktif karena paket masih punya galat. Perbaiki berkas lalu unggah ulang.</p>
    </div>
  </section>
</template>

<style scoped>
.dpk { margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--el-outline-variant); }
.dpk__lead { margin: 4px 0 8px; }
.dpk__row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-top: 8px; }
.dpk__fold { margin-top: 12px; }
.dpk__fold .el-input { margin: 4px 0; max-width: 360px; }
.dpk__hint { margin: 0 0 8px; }
.dpk__busy { display: grid; gap: 4px; margin-top: 12px; }
.dpk__busy progress { width: 100%; max-width: 360px; }
.dpk__notice { color: var(--el-success); font-weight: 500; margin: 8px 0; }
.dpk__notice:empty { margin: 0; }
.dpk__preview { margin-top: 16px; }
.dpk__table { border-collapse: collapse; margin: 8px 0; }
.dpk__table th, .dpk__table td { padding: 4px 12px 4px 0; text-align: left; }
.dpk__warn ul { margin: 4px 0; padding-left: 20px; color: var(--el-warning); }
</style>
