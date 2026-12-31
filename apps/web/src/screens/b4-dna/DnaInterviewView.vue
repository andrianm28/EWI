<script setup lang="ts">
// DN-1 rute `dna-aiv`: wawancara AI Developmental Needs (spek docs/designs/dn1-wawancara-ai-dna.md §9).
// HR: menugaskan atasan pemilik jabatan (validasi kamus), memantau KPI, menilai ulang yang gagal dinilai AI.
// Atasan: menjalankan wawancara validasi kamus, lalu menugaskan tim setelah HR memutus semua usulan (K6).
// Karyawan: menjalankan wawancara posisi pengembangan. Atasan hanya melihat status tim, tidak pernah isi jawaban.
import { computed, onMounted, ref } from 'vue'
import { ApiError } from '@/api/client'
import AppShell from '@/components/AppShell.vue'
import { useSessionStore } from '@/stores/session'
import { fmtDate } from '@/api/cca'
import {
  dnaInterview, DNA_STATUS_LABEL, type BlockedBy, type DnaTier, type ParetoBlockedBy, type ParetoMember, type DnaAssignment, type DnaAssignments, type DnaStatus, type LeaderJob, type LeaderRow, type TeamMember, type Unscored,
} from '@/api/dna-interview'
import { UiBreadcrumb, UiButton, UiCard, UiChip, UiDataTable, UiErrorSummary, UiKpiCard, UiNote, type UiColumn } from '@/ui'
import AssignDueDialog from '../b10-core-competencies/AssignDueDialog.vue'
import { focusIfLost } from '../b10-core-competencies/focus'
import { dnaApi, type JobOption } from './api'
import '../b10-core-competencies/cc.css'

const session = useSessionStore()
const data = ref<DnaAssignments | null>(null)
const jobs = ref<JobOption[]>([])
const jobId = ref<string | null>(null)
const unscored = ref<Unscored[]>([])
const loading = ref(true)
const disabled = ref(false)
const errors = ref<{ message: string }[]>([])
const notice = ref('')
const noticeEl = ref<HTMLElement | null>(null)
const busy = ref(false)
const dialogErrors = ref<{ message: string }[]>([])
/** Penugasan yang menunggu tenggat di dialog: tier, jabatan, orang. */
const pending = ref<{ tier: DnaTier; jobRoleId: string; people: { userId: string; name: string | null }[] } | null>(null)

const isHrView = computed(() => session.activeView === 'hr' && data.value?.role === 'hr')
const hr = computed(() => (data.value?.role === 'hr' ? data.value : null))
const leader = computed(() => (data.value?.role === 'leader' ? data.value : null))
const mineEmployee = computed(() => (data.value?.mine ?? []).filter((a) => a.tier === 'employee' && a.status !== 'cancelled'))
// Kompetensi Pareto: wawancara kompetensi utama jabatan milik karyawan
const minePareto = computed(() => (data.value?.mine ?? []).filter((a) => a.tier === 'pareto' && a.status !== 'cancelled'))

async function load() {
  errors.value = []
  try {
    if (session.activeView === 'hr') {
      if (!jobs.value.length) {
        const o = await dnaApi.overview()
        jobs.value = o.jobs.filter((j) => j.dictionary === 'available')
        jobId.value = o.selectedJobRoleId
      }
      if (!jobId.value) { data.value = null; return }
      const id = jobId.value
      const [d, u] = await Promise.all([dnaInterview.assignments(id), dnaInterview.unscored(id)])
      data.value = d; unscored.value = u
    } else {
      data.value = await dnaInterview.assignments()
    }
  } catch (e) {
    if (e instanceof ApiError && e.code === 'FEATURE_DISABLED') disabled.value = true
    else errors.value = [{ message: (e as Error).message }]
  } finally { loading.value = false }
}
onMounted(load)
async function pickJob(id: string) { if (id !== jobId.value) { jobId.value = id; notice.value = ''; await load() } }

const TONE: Record<DnaStatus | 'none', 'neutral' | 'review' | 'success'> = { none: 'neutral', assigned: 'review', in_progress: 'review', completed: 'success', cancelled: 'neutral' }
const ACTION: Partial<Record<DnaStatus, string>> = { assigned: 'Mulai wawancara', in_progress: 'Lanjutkan wawancara', completed: 'Lihat ringkasan' }
const openable = (s: DnaStatus | undefined) => !s || s === 'cancelled'
const BLOCKED: Record<Exclude<BlockedBy, null>, string> = {
  LEADER_INTERVIEW_REQUIRED: 'Selesaikan wawancara validasi kamus jabatan ini dulu.',
  DICTIONARY_REVIEW_PENDING: 'Menunggu HR memutus usulan kamus.',
}
const sessionTo = (a: DnaAssignment) => ({ name: 'dna-aiv-sesi', params: { id: a.id } })

const LEADER_COLUMNS: UiColumn[] = [
  { key: 'name', label: 'Atasan pemilik jabatan', sortable: true },
  { key: 'teamTotal', label: 'Tim jabatan ini', align: 'right', mono: true },
  { key: 'status', label: 'Status' },
  { key: 'team', label: 'Tim selesai', mono: true },
  { key: 'aksi', label: 'Tindakan' },
]
const TEAM_COLUMNS: UiColumn[] = [
  { key: 'name', label: 'Anggota tim', sortable: true },
  { key: 'status', label: 'Status' },
  { key: 'aksi', label: 'Tindakan' },
]
const asLeader = (r: Record<string, unknown>) => r as unknown as LeaderRow
const asMember = (r: Record<string, unknown>) => r as unknown as TeamMember
const leaderStatus = (r: LeaderRow): DnaStatus | 'none' => r.assignment?.status ?? 'none'
const memberStatus = (m: TeamMember): DnaStatus | 'none' => m.assignment?.status ?? 'none'
const unassignedLeaders = computed(() => (hr.value?.leaders ?? []).filter((l) => openable(l.assignment?.status)))
const unassignedTeam = (j: LeaderJob) => (j.team ?? []).filter((m) => openable(m.assignment?.status))
// Kompetensi Pareto
const PARETO_COLUMNS: UiColumn[] = [
  { key: 'name', label: 'Karyawan', sortable: true },
  { key: 'status', label: 'Status' },
  { key: 'aksi', label: 'Tindakan' },
]
const asPareto = (r: Record<string, unknown>) => r as unknown as ParetoMember
const paretoStatus = (m: ParetoMember): DnaStatus | 'none' => m.assignment?.status ?? 'none'
const unassignedPareto = (rows: ParetoMember[]) => rows.filter((m) => openable(m.assignment?.status))
const PARETO_BLOCKED: Record<Exclude<ParetoBlockedBy, null>, string> = {
  PARETO_EMPTY: 'Daftar Pareto jabatan ini belum diatur HR.',
  DICTIONARY_NOT_APPROVED: 'Kamus kompetensi jabatan ini belum disahkan HR.',
  LEADER_INTERVIEW_REQUIRED: 'Selesaikan wawancara validasi kamus jabatan ini dulu.',
  DICTIONARY_REVIEW_PENDING: 'Menunggu HR memutus usulan kamus.',
}
const hrParetoBlocked = computed(() => {
  const p = hr.value?.pareto
  if (!p) return null
  if (!p.list.length) return PARETO_BLOCKED.PARETO_EMPTY
  if (!p.dictionaryApproved) return PARETO_BLOCKED.DICTIONARY_NOT_APPROVED
  if (p.assignBy !== 'hr_or_leader') return 'Wawancara Pareto ditugaskan atasan langsung setelah validasi kamus.'
  return null
})

function openDialog(tier: DnaTier, jobRoleId: string, people: { userId: string; name: string | null }[]) {
  dialogErrors.value = []; pending.value = { tier, jobRoleId, people }
}
async function assign(dueDate: string) {
  const p = pending.value
  if (!p) return
  errors.value = []; dialogErrors.value = []; notice.value = ''; busy.value = true
  try {
    const res = await dnaInterview.assign(p.tier, p.jobRoleId, p.people.map((x) => x.userId), dueDate)
    pending.value = null
    await load()
    const left = res.skipped.length + res.rejected.length
    notice.value = `${res.assigned.length} orang ditugaskan${left ? `, ${left} dilewati` : ''}.`
    await focusIfLost(() => noticeEl.value)
  } catch (e) { dialogErrors.value = [{ message: (e as Error).message }] } finally { busy.value = false }
}
async function rescore(u: Unscored) {
  errors.value = []; notice.value = ''; busy.value = true
  try {
    await dnaInterview.rescore(u.id)
    notice.value = `Penilaian ulang ${u.user.name ?? 'karyawan'} dijalankan. Muat ulang beberapa saat lagi.`
    await load()
    await focusIfLost(() => noticeEl.value)
  } catch (e) { errors.value = [{ message: (e as Error).message }] } finally { busy.value = false }
}
const dialogWho = computed(() => (pending.value?.people.length === 1 ? pending.value.people[0]!.name ?? '1 orang' : `${pending.value?.people.length ?? 0} orang`))

const FLOW = [
  { t: 'HR menugaskan', d: 'Wawancara validasi kamus ke atasan pemilik jabatan' },
  { t: 'Atasan diwawancarai', d: 'AI memvalidasi kompetensi, tingkat BIA, dan target' },
  { t: 'HR memutus usulan, atasan menugaskan tim', d: 'Karyawan menceritakan posisinya pada modul BIA' },
  { t: 'HR menyetujui skor', d: 'Skor yang disetujui masuk rencana pengembangan' },
]
const flowActive = computed(() => (isHrView.value ? 1 : leader.value ? 2 : 3))
// Kompetensi Pareto: tanpa dna.interview (DN-1) hanya wawancara Pareto yang menyala; teks dan langkah validasi kamus disembunyikan
const paretoOnly = computed(() => !session.hasFlag('dna.interview') && session.hasFlag('dna.pareto'))
</script>

<template>
  <AppShell>
    <UiBreadcrumb :items="[{ label: 'Learning Needs Analysis' }, { label: 'Developmental Needs', to: session.activeView === 'karyawan' ? undefined : { name: 'dna' } }, { label: 'Wawancara AI' }]" />
    <div class="cc-stack" data-testid="dn-wawancara">
      <div class="cc-row">
        <h1 class="el-h1">Wawancara AI · Developmental Needs</h1>
        <UiChip tone="review">Pilot</UiChip>
      </div>
      <p class="el-muted cc-sub">
        <template v-if="paretoOnly && session.activeView !== 'karyawan'">AI mewawancarai karyawan tentang cara mereka menjalankan setiap modul Pareto jabatannya. Skor diusulkan ke HR, lalu gap per modul menjadi dasar penugasan modul.</template>
        <template v-else-if="session.activeView === 'hr'">AI mewawancarai atasan pemilik jabatan untuk memvalidasi kamus kompetensi, lalu karyawan jabatan itu untuk memetakan posisi Basic, Intermediate, Advanced.</template>
        <template v-else-if="session.activeView === 'atasan'">Anda memvalidasi kamus kompetensi jabatan tim Anda bersama AI, lalu menugaskan wawancara ke anggota tim.</template>
        <template v-else>AI menanyakan pengalaman Anda pada modul jabatan untuk menyusun rencana belajar. Ditugaskan oleh atasan Anda.</template>
      </p>
      <UiErrorSummary v-if="errors.length" :errors="errors" />
      <!-- live region dirender sejak awal supaya pengumuman pertama terbaca (modern-web-guidance: accessibility §8) -->
      <p ref="noticeEl" role="status" tabindex="-1" class="el-muted" :class="{ 'el-sr-only': !notice }" data-testid="dn-aiv-notice">{{ notice }}</p>
      <p v-if="loading" class="el-muted">Memuat…</p>
      <UiNote v-else-if="disabled" tone="warning">Wawancara AI Developmental Needs belum diaktifkan untuk organisasi Anda.</UiNote>

      <template v-else>
        <ol v-if="!paretoOnly" class="el-grid el-grid-4 cc-flow" aria-label="Alur wawancara AI Developmental Needs">
          <UiCard v-for="(s, i) in FLOW" :key="s.t" as="li" :tonal="i + 1 !== flowActive" :aria-current="i + 1 === flowActive ? 'step' : undefined">
            <UiChip :tone="i + 1 === flowActive ? 'training' : 'neutral'">Langkah {{ i + 1 }}</UiChip>
            <div style="font-weight: 500; margin-top: 8px">{{ s.t }}</div>
            <div class="el-muted cc-small">{{ s.d }}</div>
          </UiCard>
        </ol>

        <!-- HR -->
        <template v-if="session.activeView === 'hr'">
          <div class="dn-jobs" role="group" aria-label="Jabatan" data-testid="dn-aiv-jobs">
            <span class="el-muted" style="font-weight:500">Jabatan:</span>
            <button v-for="j in jobs" :key="j.id" type="button" class="dn-job" :class="{ 'dn-job--on': j.id === jobId }" :aria-pressed="j.id === jobId" @click="pickJob(j.id)">{{ j.name }}</button>
          </div>
          <UiNote v-if="!jobId" tone="info">Belum ada jabatan yang punya kamus kompetensi.</UiNote>
          <template v-else-if="hr">
            <UiCard v-if="hr.pareto" data-testid="dn-aiv-pareto-hr">
              <div class="cc-row cc-cardhead">
                <h2 class="el-h3">Wawancara kompetensi Pareto · {{ hr.jobRole.name }}</h2>
                <UiButton size="sm" :disabled="busy || !!hrParetoBlocked || !unassignedPareto(hr.pareto.employees).length" :aria-describedby="hrParetoBlocked ? 'dn-pareto-blocked' : undefined" @click="openDialog('pareto', hr.jobRole.id, unassignedPareto(hr.pareto.employees))">Tugaskan semua</UiButton>
              </div>
              <p class="el-muted cc-cardsub">AI menanyakan cara karyawan menjalankan setiap modul Pareto jabatan ini. Skor diusulkan ke HR, lalu gap per modul tampil di rencana pengembangan.</p>
              <p v-if="hrParetoBlocked" id="dn-pareto-blocked" class="dn-blocked">{{ hrParetoBlocked }}</p>
              <p v-if="hr.pareto.list.length" class="el-muted cc-small">Modul Pareto: {{ hr.pareto.list.map((c) => `${c.rank}. ${c.name}`).join(' · ') }}</p>
              <UiDataTable :columns="PARETO_COLUMNS" :rows="hr.pareto.employees" row-key="userId" :caption="`Karyawan ${hr.jobRole.name}`" caption-hidden empty-text="Belum ada karyawan berjabatan ini.">
                <template #cell-status="{ row }"><UiChip :tone="TONE[paretoStatus(asPareto(row))]">{{ DNA_STATUS_LABEL[paretoStatus(asPareto(row))] }}</UiChip></template>
                <template #cell-aksi="{ row }">
                  <UiButton v-if="openable(asPareto(row).assignment?.status)" variant="tonal" size="sm" :disabled="busy || !!hrParetoBlocked" :aria-describedby="hrParetoBlocked ? 'dn-pareto-blocked' : undefined" @click="openDialog('pareto', hr.jobRole.id, [asPareto(row)])">Tugaskan<span class="el-sr-only"> {{ row.name }}</span></UiButton>
                  <span v-else class="el-muted">{{ asPareto(row).assignment?.status === 'completed' ? 'Selesai' : 'Menunggu karyawan' }}</span>
                </template>
              </UiDataTable>
            </UiCard>
            <template v-if="hr.kpis && hr.leaders">
            <div class="el-grid dn-kpi5" data-testid="dn-aiv-kpi">
              <UiKpiCard label="Atasan ditugaskan" :value="`${hr.kpis.leadersAssigned} / ${hr.kpis.leadersEligible}`" note="Atasan pemilik jabatan" />
              <UiKpiCard label="Atasan selesai" :value="hr.kpis.leadersCompleted" />
              <UiKpiCard label="Karyawan selesai" :value="hr.kpis.employeesCompleted" />
              <UiKpiCard label="Usulan kamus menunggu" :value="hr.kpis.dictionaryProposalsPending" />
              <UiKpiCard label="Usulan skor menunggu" :value="hr.kpis.scoreProposalsPending" />
            </div>
            <UiCard>
              <div class="cc-row cc-cardhead">
                <h2 class="el-h3">Atasan pemilik jabatan {{ hr.jobRole.name }}</h2>
                <UiButton size="sm" :disabled="busy || !unassignedLeaders.length" @click="openDialog('leader', hr.jobRole.id, unassignedLeaders)">Tugaskan semua</UiButton>
              </div>
              <p class="el-muted cc-cardsub">Atasan langsung karyawan berjabatan {{ hr.jobRole.name }}. Usulan perubahan kamus dari wawancara mereka masuk ke tab Kamus kompetensi.</p>
              <UiDataTable :columns="LEADER_COLUMNS" :rows="hr.leaders" row-key="userId" caption="Atasan pemilik jabatan" caption-hidden empty-text="Belum ada atasan yang punya bawahan langsung berjabatan ini.">
                <template #cell-status="{ row }"><UiChip :tone="TONE[leaderStatus(asLeader(row))]">{{ DNA_STATUS_LABEL[leaderStatus(asLeader(row))] }}</UiChip></template>
                <template #cell-team="{ row }">{{ asLeader(row).teamDone }} / {{ asLeader(row).teamAssigned }}</template>
                <template #cell-aksi="{ row }">
                  <UiButton v-if="openable(asLeader(row).assignment?.status)" variant="tonal" size="sm" :disabled="busy" @click="openDialog('leader', hr.jobRole.id, [asLeader(row)])">Tugaskan<span class="el-sr-only"> {{ row.name }}</span></UiButton>
                  <span v-else class="el-muted">{{ asLeader(row).assignment?.dueDate ? `Batas ${fmtDate(asLeader(row).assignment!.dueDate, 'short')}` : '' }}</span>
                </template>
              </UiDataTable>
            </UiCard>
            </template>
            <!-- di luar blok DN-1: wawancara Pareto yang gagal dinilai AI juga dinilai ulang di sini (dna.interview boleh mati) -->
            <UiCard v-if="unscored.length" data-testid="dn-aiv-unscored">
              <h2 class="el-h3">Belum dinilai AI</h2>
              <p class="el-muted cc-cardsub">Wawancara karyawan yang sudah selesai tetapi penilaian AI-nya gagal. Jalankan ulang penilaiannya.</p>
              <ul class="dn-list">
                <li v-for="u in unscored" :key="u.id" class="cc-row">
                  <span>{{ u.user.name ?? '(tanpa nama)' }} <span class="el-muted cc-small">selesai {{ fmtDate(u.completedAt, 'short') }}</span></span>
                  <UiButton variant="tonal" size="sm" :disabled="busy" @click="rescore(u)">Nilai ulang<span class="el-sr-only"> {{ u.user.name }}</span></UiButton>
                </li>
              </ul>
            </UiCard>
            <div class="cc-actions">
              <UiButton v-if="!paretoOnly" variant="outlined" :to="{ name: 'dna', query: { tab: 'kamus' } }">Tinjau usulan kamus</UiButton>
              <UiButton variant="outlined" :to="{ name: 'dna', query: { tab: 'peg' } }">Tinjau usulan skor</UiButton>
            </div>
          </template>
        </template>

        <!-- Atasan -->
        <template v-else-if="leader">
          <p v-if="!leader.jobs.length" class="el-muted">Anda belum tercatat sebagai atasan langsung karyawan dengan jabatan yang punya kamus.</p>
          <template v-for="j in leader.jobs" :key="j.jobRoleId">
            <UiCard v-if="j.pareto" :data-testid="`dn-aiv-pareto-${j.jobRoleId}`">
              <div class="cc-row cc-cardhead">
                <h3 class="el-h3">Wawancara kompetensi Pareto tim · {{ j.jobRoleName }}</h3>
                <UiButton size="sm" :disabled="busy || !j.pareto.canAssign || !unassignedPareto(j.pareto.team).length" @click="openDialog('pareto', j.jobRoleId, unassignedPareto(j.pareto.team))">Tugaskan semua</UiButton>
              </div>
              <p v-if="j.pareto.blockedBy" :id="`dn-pareto-blocked-${j.jobRoleId}`" class="dn-blocked">{{ PARETO_BLOCKED[j.pareto.blockedBy] }}</p>
              <UiDataTable :columns="TEAM_COLUMNS" :rows="j.pareto.team" row-key="userId" :caption="`Anggota tim ${j.jobRoleName}`" caption-hidden empty-text="Belum ada anggota tim berjabatan ini.">
                <template #cell-status="{ row }"><UiChip :tone="TONE[paretoStatus(asPareto(row))]">{{ DNA_STATUS_LABEL[paretoStatus(asPareto(row))] }}</UiChip></template>
                <template #cell-aksi="{ row }">
                  <UiButton v-if="openable(asPareto(row).assignment?.status)" variant="tonal" size="sm" :disabled="busy || !j.pareto.canAssign" :aria-describedby="j.pareto.blockedBy ? `dn-pareto-blocked-${j.jobRoleId}` : undefined" @click="openDialog('pareto', j.jobRoleId, [asPareto(row)])">Tugaskan<span class="el-sr-only"> {{ row.name }}</span></UiButton>
                  <span v-else class="el-muted">{{ asPareto(row).assignment?.status === 'completed' ? 'Selesai' : 'Menunggu karyawan' }}</span>
                </template>
              </UiDataTable>
            </UiCard>
            <template v-if="j.team">
            <UiCard :data-testid="`dn-aiv-job-${j.jobRoleId}`">
              <div class="cc-leadcard">
                <div style="min-width: 0">
                  <UiChip :tone="TONE[j.leaderAssignment?.status ?? 'none']">{{ j.leaderAssignment ? DNA_STATUS_LABEL[j.leaderAssignment.status] : 'Belum ditugaskan' }}</UiChip>
                  <h2 class="el-h3" style="margin: 8px 0 4px">Wawancara validasi kamus dari HR · {{ j.jobRoleName }}</h2>
                  <p v-if="j.leaderAssignment" class="el-muted" style="margin: 0">
                    Kompetensi, tingkat Basic, Intermediate, Advanced, dan target tiap modul. Batas waktu {{ fmtDate(j.leaderAssignment.dueDate, 'short') }}. Sekitar {{ j.leaderAssignment.durationMinutes }} menit.
                  </p>
                  <p v-else class="el-muted" style="margin: 0">HR belum menugaskan wawancara validasi kamus jabatan ini kepada Anda.</p>
                </div>
                <UiButton v-if="j.leaderAssignment && ACTION[j.leaderAssignment.status]" :to="sessionTo(j.leaderAssignment)">{{ ACTION[j.leaderAssignment.status] }}</UiButton>
              </div>
            </UiCard>
            <UiCard>
              <div class="cc-row cc-cardhead">
                <h3 class="el-h3">Wawancara posisi pengembangan tim · {{ j.jobRoleName }}</h3>
                <UiButton size="sm" :disabled="busy || !j.canAssign || !unassignedTeam(j).length" @click="openDialog('employee', j.jobRoleId, unassignedTeam(j))">Tugaskan semua</UiButton>
              </div>
              <p v-if="j.blockedBy" :id="`dn-aiv-blocked-${j.jobRoleId}`" class="dn-blocked" :data-testid="`dn-aiv-blocked-${j.jobRoleId}`">{{ BLOCKED[j.blockedBy] }}</p>
              <UiDataTable :columns="TEAM_COLUMNS" :rows="j.team" row-key="userId" :caption="`Anggota tim ${j.jobRoleName}`" caption-hidden empty-text="Belum ada anggota tim berjabatan ini.">
                <template #cell-status="{ row }"><UiChip :tone="TONE[memberStatus(asMember(row))]">{{ DNA_STATUS_LABEL[memberStatus(asMember(row))] }}</UiChip></template>
                <template #cell-aksi="{ row }">
                  <UiButton v-if="openable(asMember(row).assignment?.status)" variant="tonal" size="sm" :disabled="busy || !j.canAssign" :aria-describedby="j.blockedBy ? `dn-aiv-blocked-${j.jobRoleId}` : undefined" @click="openDialog('employee', j.jobRoleId, [asMember(row)])">Tugaskan<span class="el-sr-only"> {{ row.name }}</span></UiButton>
                  <span v-else class="el-muted">{{ asMember(row).assignment?.status === 'completed' ? 'Selesai' : 'Menunggu karyawan' }}</span>
                </template>
              </UiDataTable>
              <UiNote style="margin-top: 12px">Atasan hanya melihat status tim. Skor yang disetujui HR tampil di rencana pengembangan tim Anda.</UiNote>
            </UiCard>
            </template>
          </template>
        </template>

        <!-- Karyawan (juga atasan yang ditugaskan sebagai pemegang jabatan) -->
        <template v-if="session.activeView !== 'hr'">
          <UiCard v-for="a in mineEmployee" :key="a.id" data-testid="dn-aiv-karyawan">
            <UiChip :tone="TONE[a.status]">{{ a.status === 'assigned' ? 'Perlu wawancara' : DNA_STATUS_LABEL[a.status] }}</UiChip>
            <h2 class="el-h2" style="margin: 8px 0 4px">Wawancara posisi pengembangan · {{ a.jobRoleName }}</h2>
            <ul class="cc-list">
              <li>Sekitar {{ a.durationMinutes }} menit, 4 pertanyaan. Batas waktu {{ fmtDate(a.dueDate) }}.</li>
              <li>Dipakai untuk rencana belajar, bukan penilaian kinerja.</li>
              <li>Skor yang disetujui HR masuk rencana pengembangan Anda dan dapat dilihat atasan langsung.</li>
            </ul>
            <UiButton v-if="ACTION[a.status]" :to="sessionTo(a)">{{ ACTION[a.status] }}</UiButton>
          </UiCard>
          <UiCard v-for="a in minePareto" :key="a.id" data-testid="dn-aiv-pareto">
            <UiChip :tone="TONE[a.status]">{{ a.status === 'assigned' ? 'Perlu wawancara' : DNA_STATUS_LABEL[a.status] }}</UiChip>
            <h2 class="el-h2" style="margin: 8px 0 4px">Wawancara kompetensi · {{ a.jobRoleName }}</h2>
            <ul class="cc-list">
              <li>Ceritakan cara Anda menjalankan pekerjaan sehari-hari, sekitar {{ a.durationMinutes }} menit. Batas waktu {{ fmtDate(a.dueDate) }}.</li>
              <li>Dipakai untuk rencana belajar. Skor yang disetujui HR juga dapat menjadi salah satu dasar rekomendasi promosi, yang tetap diputus atasan dan HR.</li>
            </ul>
            <UiButton v-if="ACTION[a.status]" :to="sessionTo(a)">{{ ACTION[a.status] }}</UiButton>
          </UiCard>
          <UiCard v-if="!mineEmployee.length && !minePareto.length && !leader" data-testid="dn-aiv-kosong">
            <p style="margin:0">Atasan Anda belum menugaskan wawancara posisi pengembangan.</p>
          </UiCard>
        </template>

        <AssignDueDialog
          :open="!!pending" :title="pending?.tier === 'leader' ? 'Tugaskan wawancara validasi kamus' : pending?.tier === 'pareto' ? 'Tugaskan wawancara kompetensi Pareto' : 'Tugaskan wawancara posisi pengembangan'"
          :busy="busy" :errors="dialogErrors" :who="dialogWho" @close="pending = null" @confirm="assign"
        />
      </template>
    </div>
  </AppShell>
</template>

<style>
.dn-jobs { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.dn-job {
  display: inline-flex; align-items: center; gap: 8px; min-height: 40px; padding: 4px 12px; border-radius: 12px; cursor: pointer;
  border: 1px solid var(--el-outline-variant); background: var(--el-surface-card); color: inherit; font: inherit;
}
.dn-job--on { border-color: var(--el-primary); box-shadow: inset 0 0 0 1px var(--el-primary); }
.dn-job:focus-visible { outline: 2px solid var(--el-primary); outline-offset: 2px; }
.dn-kpi5 { grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); }
.dn-list { list-style: none; margin: 0; padding: 0; }
.dn-list li + li { margin-top: 8px; }
.dn-blocked { margin: 8px 0 12px; color: var(--el-on-surface-variant); font-weight: 500; }
</style>
