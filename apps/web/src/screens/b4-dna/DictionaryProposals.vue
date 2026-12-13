<script setup lang="ts">
// DN-1 (K3): usulan perubahan kamus dari wawancara atasan, diputus HR per butir di tab Kamus kompetensi B4.
// Terima mengubah kamus (dan mereset pengesahan seluruh kamus jabatan); tolak hanya menutup usulan.
import { onMounted, ref, watch } from 'vue'
import { dnaInterview, PROPOSAL_KIND_LABEL, type DictionaryProposal } from '@/api/dna-interview'
import { UiButton, UiChip, UiNote } from '@/ui'
import { TIER_LABEL, type Tier } from './api'

const props = defineProps<{ jobRoleId: string }>()
const emit = defineEmits<{ changed: [] }>()
const rows = ref<DictionaryProposal[]>([])
const busy = ref(false)
const status = ref('')
const error = ref('')

async function load() {
  try { rows.value = await dnaInterview.dictionaryProposals(props.jobRoleId) } catch (e) { error.value = (e as Error).message }
}
onMounted(load)
watch(() => props.jobRoleId, load)

const show = (v: { name?: string | null; programTier?: Tier | null; requiredScore?: number | null } | null) => {
  if (!v) return '–'
  return [v.name, v.programTier ? TIER_LABEL[v.programTier] : null, v.requiredScore !== null && v.requiredScore !== undefined ? `target ${v.requiredScore}` : null].filter(Boolean).join(' · ') || '–'
}
const proposed = (p: DictionaryProposal) => (p.kind === 'retire' ? 'Pensiunkan (tidak dipakai lagi)' : show(p.proposed))

async function decide(p: DictionaryProposal, decision: 'accept' | 'reject') {
  busy.value = true; error.value = ''; status.value = ''
  try {
    await dnaInterview.decideDictionary(p.id, decision)
    status.value = `Usulan ${p.competencyName} ${decision === 'accept' ? 'diterima. Kamus berubah dan perlu disahkan ulang.' : 'ditolak.'}`
    emit('changed')
  } catch (e) { error.value = (e as Error).message } finally { busy.value = false; await load() }
}
</script>

<template>
  <section v-if="rows.length || status || error" class="dn-proposals" data-testid="dn-usulan-kamus" aria-labelledby="dn-usulan-kamus-h">
    <UiNote tone="info">
      <h2 id="dn-usulan-kamus-h" class="dn-proposals__h">{{ rows.length }} usulan dari wawancara atasan</h2>
      Periksa setiap usulan. Kamus berubah hanya untuk usulan yang Anda terima.
    </UiNote>
    <p v-if="error" class="dn-proposals__err" role="alert">{{ error }}</p>
    <p class="el-sr-only" role="status">{{ status }}</p>
    <p v-if="status" class="el-muted" aria-hidden="true">{{ status }}</p>
    <ul class="dn-proposals__list">
      <li v-for="p in rows" :key="p.id" class="dn-mod">
        <span class="dn-between">
          <span><UiChip>{{ PROPOSAL_KIND_LABEL[p.kind] }}</UiChip> <b>{{ p.competencyName }}</b></span>
          <span class="dn-proposals__act">
            <UiButton size="sm" :disabled="busy" :aria-label="`Terima usulan ${p.competencyName}`" @click="decide(p, 'accept')">Terima</UiButton>
            <UiButton size="sm" variant="outlined" :disabled="busy" :aria-label="`Tolak usulan ${p.competencyName}`" @click="decide(p, 'reject')">Tolak</UiButton>
          </span>
        </span>
        <span>{{ p.kind === 'add' ? proposed(p) : `${show(p.current)} → ${proposed(p)}` }}</span>
        <span v-if="p.reason" class="el-muted" style="font-size:13px">{{ p.reason }}</span>
        <span class="el-muted" style="font-size:12px">Diusulkan {{ p.proposer.name ?? 'atasan' }}</span>
      </li>
    </ul>
  </section>
</template>

<style>
.dn-proposals { margin-bottom: 16px; }
.dn-proposals__h { font-size: inherit; font-weight: 600; margin: 0 0 4px; }
.dn-proposals__list { list-style: none; margin: 12px 0 0; padding: 0; }
.dn-proposals__act { display: inline-flex; gap: 8px; }
.dn-proposals__err { color: var(--el-critical); }
</style>
