<script setup lang="ts">
// Dashboard utama HR / Dashboard tim atasan (mockup Pak Eji, layar `dash`). Angka dari GET /api/dashboard.
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import AppShell from '@/components/AppShell.vue'
import KartuKaryawan from '@/components/KartuKaryawan.vue'
import { useRingkas } from '@/shell/ringkas'
import { EMPTY, formatNumber, formatPercent, UiButton, UiCard, UiChip, UiKpiCard, UiNote, UiProgressBar } from '@/ui'
import { ApiError } from '@/api/client'
import { routeOpen } from '@/router'
import { useSessionStore } from '@/stores/session'
import { fetchDashboard, type ActionKey, type DashboardModule, type DashboardSummary } from '@/api/dashboard'

const session = useSessionStore()
const data = ref<DashboardSummary | null>(null)
const loading = ref(true)
const error = ref('')

onMounted(async () => {
  try {
    data.value = await fetchDashboard(session.token)
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : 'Periksa koneksi lalu muat ulang halaman.'
  } finally {
    loading.value = false
  }
})

// Label dan kartu mengikuti cakupan data yang benar-benar dikirim API (peran utama), bukan tampilan aktif:
// pengguna multi-peran di tampilan Atasan bisa saja menerima data seluruh tenant (spek B3 bagian 4).
const isTeam = computed(() => (data.value ? data.value.scope === 'team' : session.activeView === 'atasan'))
// UAT 23 Des butir 8: dashboard dimulai dari karyawan bila API mengirim workforce (flag dashboard.people_first)
const workforce = computed(() => data.value?.workforce ?? null)
const ringkas = useRingkas()
const karyawanOpen = computed(() => session.hasFlag('tna.gap_board') && routeOpen('tna', session.activeView, session))
const OFF = 'Modul belum aktif'
const num = (n: number | null) => (n == null ? EMPTY : formatNumber(n))

// Definisi angka: spek bagian 3.3. null = modul sumber tertutup, kecuali disebut lain.
const kpis = computed(() => {
  const d = data.value
  if (!d) return []
  const k = d.kpis
  const tnaOn = k.okrGaps != null
  const gapNote = tnaOn ? `${k.competencyGaps == null ? '' : 'dan '}${k.okrGaps} target KPI/OKR meleset` : (k.competencyGaps == null ? OFF : 'kompetensi di bawah standar jabatan')
  const cards = [
    ...(workforce.value ? [] : [{ label: 'Pegawai dianalisis', value: num(k.employeesAnalyzed), note: k.employeesAnalyzed == null ? OFF : `dari ${num(d.people)} pegawai` }]),
    workforce.value
      // Satuannya kompetensi, bukan orang: angkanya bisa 0 walau ada karyawan yang punya gap
      ? { label: 'Kompetensi di bawah target', value: num(k.competencyGaps), note: [k.competencyGaps == null ? '' : 'dari rata-rata skor, bukan jumlah orang', tnaOn ? `${k.okrGaps} target KPI/OKR meleset` : ''].filter(Boolean).join(' · ') || OFF }
      : { label: 'Gap kompetensi aktif', value: num(k.competencyGaps), note: gapNote },
  ]
  if (isTeam.value) return cards
  const ag = k.aiHrAgreement
  const days = k.analysisDays
  return [
    ...cards,
    {
      // "Kesepakatan AI–HR" di CONTEXT.md; namanya di sini menyebut yang dihitung supaya tidak dibaca sebagai ketepatan AI (RV-1.19)
      label: 'Temuan AI disetujui HR',
      value: formatPercent(ag?.percent),
      note: !ag ? OFF : ag.percent == null ? 'Belum ada temuan yang ditinjau HR' : `tanpa diubah · target pilot ≥ ${ag.targetPercent}% · bukan ukuran ketepatan AI`,
    },
    {
      label: 'Waktu analisis',
      value: days ? `${formatNumber(days.median)} hari` : EMPTY,
      note: days ? `median ${days.sessions} sesi · target ≤ ${days.targetDays} hari` : tnaOn ? 'Belum ada sesi yang selesai ditinjau' : OFF,
    },
  ]
})

// Nama dan keterangan modul dari mockup; tombol Buka menuju layar pertama modul yang bisa dibuka.
// Keterangan dari mockup final (Main.dc.html, daftar modules). Nama vendor modul 2 tidak ditulis: datang dari
// konfigurasi tenant (K4), jadi diganti "permintaan modul baru".
const MODULE_INFO: Record<string, { name: string; desc: string; routes: string[] }> = {
  lna: { name: 'Learning Needs Analysis', desc: 'Core Competencies, Developmental, Training, dan Improvement Needs', routes: ['dna', 'tna', 'cc', 'ina'] },
  li: { name: 'Learning Intervention', desc: 'Library modul, program, dan permintaan modul baru', routes: ['lib', 'prog', 'req'] },
  ld: { name: 'Learning Delivery', desc: 'Pelaksanaan lewat EliteMentor/LMS', routes: ['ld'] },
  lim: { name: 'Learning Impact Measurement', desc: 'Penutupan gap dan OKR', routes: ['lim'] },
  cp: { name: 'Career & Promotion', desc: 'Kesiapan berbasis bukti', routes: ['cp'] },
}
const pct = (n: number) => Math.round(n * 100)
const paretoNote = computed(() => {
  const p = data.value?.pareto
  return p && p.total ? `${p.hotCount} dari ${p.total} kebutuhan menyumbang sekitar 80% total. Mulai dari yang ditandai Prioritas.` : ''
})

// Urutan, teks, dan tujuan butir "Perlu tindakan" (spek bagian 3.5). Tombol hanya muncul bila layarnya bisa dibuka.
// reminder: butir yang juga tampil sebagai pengingat melayang di kanan bawah, tepat di atas kartu ini
const ACTIONS: { key: ActionKey; text: (n: number) => string; desc: string; cta: string; routes: string[]; query?: Record<string, string>; reminder?: true }[] = [
  { key: 'review_pending', text: (n) => `${n} temuan menunggu tinjauan HR`, desc: 'Temuan belum terlihat atasan dan karyawan sebelum ditinjau.', cta: 'Tinjau', routes: ['tna-review'] }, // antrean seluruh tenant; layar `review` per gap butuh rujukan gap (paritas B7 web)
  { key: 'interviews_open', text: (n) => `${n} wawancara akar masalah belum selesai`, desc: 'Terjadwal atau sedang berjalan.', cta: 'Lihat', routes: ['tna'] },
  { key: 'plan_needs_module', text: (n) => `${n} rencana belajar butuh modul baru`, desc: 'Belum ada materi di katalog yang cocok.', cta: 'Lihat', routes: ['tna'] },
  { key: 'non_training_findings', text: (n) => `${n} temuan Improvement Needs (di luar pelatihan)`, desc: 'Untuk diketahui: ditindaklanjuti di luar program belajar.', cta: 'Lihat', routes: ['ina'] },
  { key: 'competencies_unapproved', text: (n) => `${n} kompetensi di kamus belum disetujui`, desc: 'Kamus kompetensi menunggu persetujuan HR.', cta: 'Lihat', routes: ['dna'] },
  // RV-1.19: teks, angka, dan tujuan sama dengan pengingat Improvement Needs (screens/b9-ina/ShellExtra.vue)
  { key: 'ina_assigned', text: (n) => `${n} tindakan perbaikan baru untuk Anda`, desc: 'Disetujui HR dan ditugaskan kepada Anda.', cta: 'Buka tindakan', routes: ['ina'], reminder: true },
  { key: 'ina_completed', text: (n) => `${n} tindakan perbaikan diselesaikan atasan`, desc: 'Laporan penyelesaiannya belum dibuka HR.', cta: 'Lihat', routes: ['ina'], query: { selesai: '1' }, reminder: true },
  { key: 'ina_verifications', text: (n) => `${n} verifikasi tindakan perbaikan menunggu jawaban Anda`, desc: 'Wawancara singkat AI tentang status tindakan Anda.', cta: 'Buka', routes: ['ina-verifikasi'], reminder: true },
]
// Urutan butir mengikuti API (spek 3.5); kunci yang belum dikenal layar dilewati
const actions = computed(() => (data.value?.actions ?? []).flatMap((item) => {
  const a = ACTIONS.find((x) => x.key === item.key)
  if (!a) return []
  const name = a.routes.find((r) => routeOpen(r, session.activeView, session))
  return [{ key: a.key, text: a.text(item.count), desc: a.desc, cta: a.cta, reminder: a.reminder, to: name && { name, query: a.query } }]
}))
// Banyaknya pengingat yang bisa menutupi bagian bawah halaman ini: beri ruang gulir sebanyak itu
const reminders = computed(() => actions.value.filter((a) => a.reminder).length)

// D1 paritas: baris kompetensi membuka Detail gap bila layarnya bisa dibuka; temuan tanpa kompetensi tetap teks
const gapOpen = computed(() => routeOpen('tna-gap', session.activeView, session))
const paretoTo = (r: { competencyId: string | null }) => (gapOpen.value && r.competencyId ? { name: 'tna-gap', query: { kind: 'competency', competencyId: r.competencyId, asal: 'dash' } } : undefined)

const PART_LABEL: Record<string, string> = { cca: 'CCA', dna: 'DNA', tna: 'TNA', ina: 'INA' }

// POC30 D4 (docs/designs/poc30-pb.md 3.7): batang hanya dari data nyata. Satu-satunya angka modul dari API adalah
// pegawai dianalisis (LNA); modul lain tanpa batang dan tanpa kalimat berangka. Ruang kosong, bukan batang 0%.
function moduleMetric(d: DashboardSummary, m: DashboardModule) {
  if (!m.active) return { bar: null, text: OFF }
  const n = d.kpis.employeesAnalyzed
  if (m.key === 'lna') {
    if (n != null && d.people > 0) return { bar: Math.min(100, Math.round((n / d.people) * 100)), text: `${formatNumber(n)} dari ${formatNumber(d.people)} pegawai dianalisis` }
    const parts = (m.parts ?? []).filter((p) => p.active).map((p) => PART_LABEL[p.key] ?? p.key).join(' · ')
    return { bar: null, text: parts || 'Belum ada bagian modul yang aktif' }
  }
  return { bar: null, text: 'Metrik modul belum tersedia di dashboard' }
}

const modules = computed(() => {
  const d = data.value
  if (!d) return []
  return d.modules.flatMap((m) => {
    const info = MODULE_INFO[m.key]
    if (!info) return [] // modul baru dari API sebelum layar mengenalnya
    return [{
      ...m,
      ...info,
      metric: moduleMetric(d, m),
      open: m.active ? info.routes.find((r) => routeOpen(r, session.activeView, session)) : undefined,
    }]
  })
})
</script>

<template>
  <AppShell>
    <h1 class="el-h1">{{ isTeam ? 'Dashboard tim' : 'Dashboard utama' }}</h1>
    <p v-if="!ringkas || isTeam" class="el-muted dash-sub">{{ isTeam ? 'Ringkasan tim Anda. Hanya bawahan langsung yang dihitung.' : 'Ringkasan seluruh modul ELGOS, dari analisis kebutuhan sampai dampak.' }}</p>
    <p v-if="loading" class="el-muted">Memuat…</p>
    <UiNote v-else-if="error" tone="critical" data-testid="dash-galat">Dashboard tidak bisa dimuat. {{ error }}</UiNote>
    <KartuKaryawan v-if="workforce" :workforce="workforce" :tautan="karyawanOpen" class="dash-orang" />
    <div v-if="data" :class="['el-grid', isTeam ? 'el-grid-2' : workforce ? 'el-grid-3' : 'el-grid-4']">
      <UiKpiCard v-for="k in kpis" :key="k.label" data-testid="kpi" :label="k.label" :value="k.value" :note="k.note" />
    </div>

    <template v-if="data">
      <!-- Menu alur modul sudah menampilkan modul mana yang terbuka dan terkunci -->
      <h2 v-if="!ringkas" class="el-h2 dash-section">Status modul</h2>
      <div v-if="!ringkas" class="el-grid el-grid-3 dash-mods">
        <UiCard v-for="m in modules" :key="m.key" data-testid="modul" class="dash-mod">
          <div class="dash-row">
            <UiChip :tone="m.active ? 'success' : 'neutral'">{{ m.active ? 'Aktif' : 'Belum aktif' }}</UiChip>
            <span class="el-muted el-mono dash-small">Modul {{ m.no }}</span>
          </div>
          <div>
            <h3 class="el-h3 dash-flat">{{ m.name }}</h3>
            <div class="el-muted">{{ m.desc }}</div>
          </div>
          <UiProgressBar v-if="m.metric.bar != null" :value="m.metric.bar" label="Pegawai dianalisis" />
          <div v-else class="dash-bar-space" aria-hidden="true" />
          <div class="dash-row dash-mod__foot">
            <span class="el-muted dash-small" data-testid="modul-metrik">{{ m.metric.text }}</span>
            <UiButton v-if="m.open" variant="text" size="sm" :to="{ name: m.open }" :aria-label="`Buka ${m.name}`">Buka</UiButton>
          </div>
        </UiCard>
      </div>

      <div :class="['el-grid el-grid-2 dash-section dash-top', { 'dash-reminded': reminders }]" :style="{ '--dash-reminders': reminders }">
        <UiCard data-testid="pareto">
          <h2 class="el-h2">Pareto 20/80: gap yang perlu diprioritaskan</h2>
          <p v-if="!data.pareto" class="el-muted">Modul Training Needs belum aktif.</p>
          <p v-else-if="!data.pareto.rows.length" class="el-muted">Belum ada temuan pelatihan yang disetujui HR.</p>
          <template v-else>
            <p class="el-muted dash-note">{{ paretoNote }}</p>
            <component
              :is="paretoTo(r) ? RouterLink : 'div'" v-for="r in data.pareto.rows" :key="r.key" :to="paretoTo(r)" data-testid="pareto-baris"
              :class="['dash-pareto', { 'dash-pareto--link': paretoTo(r) }]"
            >
              <!-- D2: label (+ chip Prioritas) kiri, angka mono kanan dalam satu baris; batang di bawah -->
              <div class="dash-row">
                <span class="dash-label"><span class="dash-strong">{{ r.label }}</span><UiChip v-if="r.hot" tone="critical" icon="warning">Prioritas</UiChip></span>
                <span class="el-muted el-mono dash-small dash-num">{{ r.people }} orang · kum. {{ pct(r.cumulativeShare) }}%</span>
              </div>
              <UiProgressBar :value="pct(r.cumulativeShare)" :tone="r.hot ? 'critical' : 'primary'" :label="`Kumulatif ${r.label}`" />
            </component>
          </template>
        </UiCard>

        <UiCard data-testid="tindakan">
          <h2 class="el-h2">Perlu tindakan</h2>
          <p v-if="!actions.length" class="el-muted">Tidak ada yang menunggu tindakan.</p>
          <div v-for="a in actions" :key="a.key" data-testid="tindakan-baris" class="dash-action">
            <div class="dash-action__text">
              <div class="dash-strong">{{ a.text }}</div>
              <div class="el-muted dash-small">{{ a.desc }}</div>
            </div>
            <UiButton v-if="a.to" variant="tonal" size="sm" :to="a.to">{{ a.cta }}</UiButton>
          </div>
        </UiCard>
      </div>
    </template>
  </AppShell>
</template>

<style>
.dash-orang { margin-bottom: 16px; }
.el-h1 + .el-grid { margin-top: 12px; }
.dash-sub { margin: 0 0 20px; }
.dash-section { margin-top: 28px; }
.dash-mods { grid-auto-rows: 1fr; }
.dash-mod { display: flex; flex-direction: column; gap: 10px; }
.dash-mod__foot { margin-top: auto; }
.dash-bar-space { height: 8px; }
.dash-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 32px; }
.dash-small { font-size: 12px; }
.dash-label { display: inline-flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; }
.dash-num { white-space: nowrap; text-align: right; }
.dash-flat { margin: 0; }
.dash-top { align-items: start; }
/* tombol asisten beserta jaraknya dan cincin fokus (88px) serta tiap pengingat (78px), lihat .el-app__extras di AppShell.vue */
.dash-reminded { --dash-clear: calc(88px + var(--dash-reminders) * 78px); padding-bottom: var(--dash-clear); }
.dash-reminded :is(.el-btn, .dash-pareto--link) { scroll-margin-bottom: var(--dash-clear); }
.dash-note { margin: -4px 0 12px; }
.dash-pareto { margin-bottom: 12px; display: flex; flex-direction: column; gap: 6px; }
.dash-pareto--link { color: inherit; text-decoration: none; border-radius: 8px; margin-left: -8px; margin-right: -8px; padding: 0 8px; }
.dash-pareto--link:hover { background: var(--el-surface-1); }
.dash-strong { font-weight: 500; }
.dash-action { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--el-outline-variant); }
.dash-action:last-child { border-bottom: 0; }
.dash-action__text { min-width: 0; }
</style>
