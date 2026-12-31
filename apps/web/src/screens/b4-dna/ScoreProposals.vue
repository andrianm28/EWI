<script setup lang="ts">
// DN-1 (K4): usulan skor dari wawancara karyawan. Skor baru masuk rencana pengembangan setelah HR setujui.
// Pilih banyak lalu Setujui atau Tolak; hasil diumumkan lewat role="status".
import { computed, onMounted, ref, watch } from 'vue'
import { dnaInterview, type ScoreProposal } from '@/api/dna-interview'
import { UiButton, UiChip, UiNote } from '@/ui'
import { TIER_LABEL } from './api'

const props = defineProps<{ jobRoleId: string }>()
const emit = defineEmits<{ changed: [] }>()
const rows = ref<ScoreProposal[]>([])
// Kompetensi Pareto §6.3: kolom gap hanya bila API mengirim gapPercent (flag dna.pareto menyala)
const withGap = computed(() => rows.value.some((r) => r.gapPercent !== undefined))
const picked = ref<string[]>([])
const busy = ref(false)
const status = ref('')
const error = ref('')

async function load() {
  try { rows.value = await dnaInterview.scoreProposals(props.jobRoleId); picked.value = picked.value.filter((id) => rows.value.some((r) => r.id === id)) }
  catch (e) { error.value = (e as Error).message }
}
onMounted(load)
watch(() => props.jobRoleId, () => { picked.value = []; load() })

const allPicked = computed({
  get: () => rows.value.length > 0 && picked.value.length === rows.value.length,
  set: (on: boolean) => { picked.value = on ? rows.value.map((r) => r.id) : [] },
})

async function decide(decision: 'approve' | 'reject') {
  if (!picked.value.length) { error.value = 'Pilih minimal satu usulan skor'; return }
  busy.value = true; error.value = ''; status.value = ''
  try {
    const res = await dnaInterview.decideScores(picked.value, decision)
    const done = (decision === 'approve' ? res.approved : res.rejected)?.length ?? 0
    status.value = `${done} usulan skor ${decision === 'approve' ? 'disetujui dan masuk rencana pengembangan' : 'ditolak'}${res.skipped.length ? `, ${res.skipped.length} dilewati (${res.skipped[0]!.reason})` : ''}.`
    picked.value = []
    emit('changed')
  } catch (e) { error.value = (e as Error).message } finally { busy.value = false; await load() }
}
</script>

<template>
  <section v-if="rows.length || status || error" class="dn-proposals" data-testid="dn-usulan-skor" aria-labelledby="dn-usulan-skor-h">
    <UiNote tone="info">
      <h2 id="dn-usulan-skor-h" class="dn-proposals__h">{{ rows.length }} usulan skor menunggu</h2>
      Skor dari wawancara AI karyawan. AI menilai dua kali; "Tidak sepakat" berarti dua penilaian berbeda, periksa alasannya.
    </UiNote>
    <p v-if="error" class="dn-proposals__err" role="alert">{{ error }}</p>
    <p class="el-sr-only" role="status">{{ status }}</p>
    <p v-if="status" class="el-muted" aria-hidden="true">{{ status }}</p>
    <div v-if="rows.length" class="el-table"><div class="el-table__scroll" tabindex="0" role="region" aria-labelledby="dn-skor-caption">
      <table>
        <caption id="dn-skor-caption" class="el-sr-only">Usulan skor dari wawancara AI karyawan</caption>
        <thead>
          <tr>
            <th scope="col"><input id="dn-skor-semua" v-model="allPicked" type="checkbox"><label class="el-sr-only" for="dn-skor-semua">Pilih semua usulan skor</label></th>
            <th scope="col">Pegawai</th><th scope="col">Kompetensi</th><th scope="col">Skor sekarang → usulan</th><th v-if="withGap" scope="col">Gap (perkiraan)</th><th scope="col">Dua penilaian</th><th scope="col">Alasan</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in rows" :key="r.id">
            <td><input :id="`dn-skor-${r.id}`" v-model="picked" type="checkbox" :value="r.id"><label class="el-sr-only" :for="`dn-skor-${r.id}`">Pilih usulan {{ r.user.name }} untuk {{ r.competency.name }}</label></td>
            <th scope="row" class="dn-rowh">{{ r.user.name ?? '(tanpa nama)' }}</th>
            <td>{{ r.competency.name }} <span v-if="r.competency.programTier" class="el-muted" style="font-size:12px">{{ TIER_LABEL[r.competency.programTier] }}</span>
              <UiChip v-if="r.paretoRank" tone="neutral">Pareto</UiChip></td>
            <td class="el-mono">{{ r.current ? r.current.score : '–' }} → {{ r.score }}</td>
            <td v-if="withGap" class="el-mono">{{ r.gapPercent == null ? '–' : `${r.gapPercent}%` }}</td>
            <td><UiChip :tone="r.agreement ? 'success' : 'review'">{{ r.agreement ? 'Sepakat' : `Tidak sepakat (${r.scoreSecond ?? '–'})` }}</UiChip></td>
            <td class="el-muted" style="font-size:13px">{{ r.evidence ?? '–' }}</td>
          </tr>
        </tbody>
      </table>
    </div></div>
    <div v-if="rows.length" class="dn-proposals__act" style="margin-top:12px">
      <UiButton size="sm" :disabled="busy" @click="decide('approve')">Setujui terpilih</UiButton>
      <UiButton size="sm" variant="outlined" :disabled="busy" @click="decide('reject')">Tolak terpilih</UiButton>
    </div>
  </section>
</template>

<style>
.el-table th.dn-rowh { text-transform: none; letter-spacing: 0; font-size: inherit; color: inherit; background: none; font-weight: 500; white-space: normal; }
</style>
