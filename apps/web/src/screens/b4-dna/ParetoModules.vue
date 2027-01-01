<script setup lang="ts">
// Kompetensi Pareto §7: blok "Modul Pareto" di detail karyawan. Atasan atau HR menugaskan modul EliteMentor untuk
// kompetensi Pareto yang masih gap; modul yang belum tersedia tidak bisa ditugaskan (pesan atau kembangkan dulu).
import { computed, onMounted, ref, watch } from 'vue'
import { ApiError } from '@/api/client'
import { routeOpen } from '@/router'
import { useSessionStore } from '@/stores/session'
import { UiButton, UiChip, UiErrorSummary } from '@/ui'
import { paretoApi, type ParetoPlanRow } from './pareto-api'

const props = defineProps<{ userId: string; canOrder: boolean }>()
const session = useSessionStore()
// Tautannya hanya ditawarkan bila Library memang bisa dibuka: modulnya menyala dan tidak terkunci (RV-1.31: terkunci selama uji)
const orderOpen = computed(() => props.canOrder && routeOpen('lib', session.activeView, session))
const rows = ref<ParetoPlanRow[] | null>(null)
const enabled = ref(true)
const busy = ref(false)
const errors = ref<{ message: string }[]>([])
const notice = ref('')

async function load() {
  const userId = props.userId
  try {
    const data = await paretoApi.plan(userId)
    if (userId === props.userId) { rows.value = data.competencies; enabled.value = true }
  } catch (e) {
    if (userId !== props.userId) return
    if (e instanceof ApiError && [403, 404].includes(e.status)) enabled.value = false
    else errors.value = [{ message: (e as Error).message }]
  }
}
onMounted(load)
watch(() => props.userId, () => { rows.value = null; notice.value = ''; errors.value = []; load() })

const STATUS: Record<ParetoPlanRow['status'], { label: string; tone: 'success' | 'training' | 'neutral' }> = {
  met: { label: 'Terpenuhi', tone: 'success' }, gap: { label: 'Gap', tone: 'training' }, not_assessed: { label: 'Belum dinilai', tone: 'neutral' },
}
async function run(fn: () => Promise<{ assignment: { status: string; message?: string } }>, name: string) {
  errors.value = []; notice.value = ''; busy.value = true
  try {
    const out = await fn()
    notice.value = out.assignment.status === 'sent' ? `Modul ${name} ditugaskan di EliteMentor.` : `Modul ${name} tercatat, tetapi belum terkirim ke EliteMentor. ${out.assignment.message ?? ''}`
  } catch (e) { errors.value = [{ message: (e as Error).message }] } finally { busy.value = false; await load() }
}
const assign = (r: ParetoPlanRow) => run(() => paretoApi.assign(props.userId, r.competencyId), r.name)
const resend = (r: ParetoPlanRow) => run(() => paretoApi.resend(props.userId, r.plan!.id), r.name)
</script>

<template>
  <section v-if="enabled && rows && rows.length" class="dn-pareto" data-testid="dn-pareto-modules" aria-labelledby="dn-pareto-tugas-h">
    <h3 id="dn-pareto-tugas-h" class="el-h3">Penugasan modul Pareto</h3>
    <UiErrorSummary v-if="errors.length" :errors="errors" />
    <p role="status" class="el-muted" :class="{ 'el-sr-only': !notice }">{{ notice }}</p>
    <ul class="dn-pareto-list">
      <li v-for="r in rows" :key="r.competencyId" class="dn-pareto-row">
        <span><span class="el-mono el-muted">{{ r.rank }}.</span> <span style="font-weight:500">{{ r.name }}</span>
          {{ ' ' }}<span class="el-mono el-muted">{{ r.score ?? '–' }} / {{ r.target }}<template v-if="r.gapPercent != null"> · gap {{ r.gapPercent }}%</template></span></span>
        <span class="dn-pareto-act">
          <UiChip :tone="STATUS[r.status].tone">{{ STATUS[r.status].label }}</UiChip>
          <template v-if="r.status === 'gap'">
            <template v-if="r.plan">
              <span v-if="r.plan.assignmentStatus === 'sent'" class="el-muted">Sudah ditugaskan</span>
              <UiButton v-else variant="tonal" size="sm" :disabled="busy" @click="resend(r)">Kirim ulang<span class="el-sr-only"> {{ r.name }}</span></UiButton>
            </template>
            <UiButton v-else-if="r.course" size="sm" :disabled="busy" @click="assign(r)">Tugaskan modul<span class="el-sr-only"> {{ r.name }}</span></UiButton>
            <template v-else>
              <span class="el-muted">Modul belum tersedia</span>
              <UiButton v-if="orderOpen" variant="text" size="sm" :to="{ name: 'lib' }">Pesan atau kembangkan<span class="el-sr-only"> {{ r.name }}</span></UiButton>
            </template>
          </template>
        </span>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.dn-pareto { margin-top: 16px; display: grid; gap: 8px; }
.dn-pareto-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.dn-pareto-row { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; align-items: center; }
.dn-pareto-act { display: inline-flex; gap: 8px; align-items: center; flex-wrap: wrap; }
</style>
