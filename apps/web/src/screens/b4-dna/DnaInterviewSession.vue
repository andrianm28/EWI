<script setup lang="ts">
// DN-1: sesi wawancara AI Developmental Needs untuk peserta (atasan: validasi kamus, karyawan: posisi BIA).
// Alur sama dengan sesi CCA (persetujuan -> 4 pertanyaan -> ringkasan -> "Sesuai, kirim"), teks milik DNA.
// Komponen CCA tidak diubah (spek DN-1 §11 A1). Transkrip hanya tampil di sini, untuk peserta sendiri.
import { computed, onMounted, ref } from 'vue'
import { ApiError } from '@/api/client'
import { dnaInterview, DNA_THEME_LABEL, PROPOSAL_KIND_LABEL, type DnaSession, type SummaryProposal } from '@/api/dna-interview'
import { DNA_PARETO_CONSENT_VERSION, DNA_POSISI_CONSENT_VERSION, DNA_VALIDASI_CONSENT_VERSION } from '@/content/consent'
import { UiAuditLine, UiButton, UiChip, UiErrorSummary, UiNote } from '@/ui'
import { AI_NAME, AI_PRODUCT_LABEL } from '@/api/ai'
import { TIER_LABEL } from './api'
import '../b6-iv/iv.css'
import '../b10-core-competencies/cc.css'

const props = defineProps<{ assignmentId: string }>()
const emit = defineEmits<{ finished: []; close: [] }>()

const s = ref<DnaSession | null>(null)
const busy = ref(false)
const errors = ref<{ message: string; fieldId?: string }[]>([])
const agreed = ref(false)
const text = ref('')

async function load() {
  try { s.value = await dnaInterview.session(props.assignmentId) } catch (e) { errors.value = [{ message: (e as Error).message }] }
}
onMounted(load)

async function act(fn: () => Promise<unknown>, onError?: (e: unknown) => string | void) {
  errors.value = []; busy.value = true
  try { await fn() } catch (e) {
    errors.value = [{ message: onError?.(e) || (e as Error).message }]
  } finally { await load(); busy.value = false }
}

const isLeader = computed(() => s.value?.assignment.tier === 'leader')
const isPareto = computed(() => s.value?.assignment.tier === 'pareto')
const consentVersion = computed(() => (isLeader.value ? DNA_VALIDASI_CONSENT_VERSION : isPareto.value ? DNA_PARETO_CONSENT_VERSION : DNA_POSISI_CONSENT_VERSION))
/** Label tema: nama kompetensi untuk wawancara Pareto, label tetap DN-1 untuk tier lain. */
const themeLabel = (theme: string) => (isPareto.value
  ? s.value?.themes?.find((t) => t.theme === theme)?.label || 'Kompetensi'
  : DNA_THEME_LABEL[theme as keyof typeof DNA_THEME_LABEL])
const last = computed(() => (s.value?.turns.length ? s.value.turns[s.value.turns.length - 1] : null))
const pending = computed(() => (s.value && last.value?.role === 'ai' && s.value.answerCount < s.value.questionCount ? last.value : null))
const needQuestion = computed(() => !!s.value && s.value.step === 'chat' && !pending.value && s.value.answerCount < s.value.questionCount)
const allAnswered = computed(() => !!s.value && s.value.answerCount >= s.value.questionCount)
const partial = computed(() => !!s.value && s.value.competencies.covered < s.value.competencies.total)

function agree() {
  if (!agreed.value) { errors.value = [{ message: 'Centang persetujuan untuk melanjutkan', fieldId: 'dn-consent' }]; return }
  act(() => dnaInterview.consent(props.assignmentId, consentVersion.value))
}
function answer(value: string) {
  const v = value.trim()
  if (!v) { errors.value = [{ message: 'Tulis jawaban atau pilih salah satu pilihan', fieldId: 'dn-answer' }]; return }
  text.value = ''
  act(() => dnaInterview.turn(props.assignmentId, v), (e) => {
    if (e instanceof ApiError && e.code === 'AI_UNAVAILABLE') return `${e.message} Jawaban Anda sudah tersimpan.`
    text.value = v
  })
}
const restart = () => act(async () => { await dnaInterview.restart(props.assignmentId); await dnaInterview.turn(props.assignmentId) })
const confirm = () => act(async () => { await dnaInterview.confirm(props.assignmentId); emit('finished') })

const valueText = (v: { programTier?: string | null; requiredScore?: number | null; name?: string | null } | null) => {
  if (!v) return '–'
  const parts = [v.name, v.programTier ? TIER_LABEL[v.programTier as keyof typeof TIER_LABEL] : null, v.requiredScore !== undefined && v.requiredScore !== null ? `target ${v.requiredScore}` : null]
  return parts.filter(Boolean).join(' · ') || '–'
}
const proposedText = (p: SummaryProposal) => (p.kind === 'retire' ? 'Tidak dipakai lagi' : valueText(p.proposed))
</script>

<template>
  <section class="cc-stack" data-testid="dn-sesi">
    <UiErrorSummary :errors="errors" />
    <p v-if="!s" class="el-muted">Memuat…</p>

    <div v-else-if="s.step === 'consent'" class="iv-consent" data-testid="dn-persetujuan">
      <h2 class="iv-h3">Sebelum mulai: tentang wawancara ini</h2>
      <p v-if="isLeader">
        Wawancara ini memvalidasi kamus kompetensi jabatan {{ s.assignment.jobRoleName }}: kompetensi, tingkat Basic, Intermediate, Advanced, dan target tiap modul.
        Wawancara ini <strong>bukan penilaian kinerja Anda</strong>.
      </p>
      <p v-else-if="isPareto">
        Ceritakan cara Anda menjalankan pekerjaan sehari-hari sebagai {{ s.assignment.jobRoleName }}, satu kompetensi utama per pertanyaan.
        Hasilnya dipakai untuk rencana belajar Anda.
      </p>
      <p v-else>
        Wawancara ini memetakan posisi pengembangan Anda pada tingkat Basic, Intermediate, dan Advanced jabatan {{ s.assignment.jobRoleName }} untuk rencana belajar.
        Wawancara ini <strong>bukan penilaian kinerja</strong>.
      </p>
      <h3 class="iv-h3">Yang akan terjadi</h3>
      <ul class="iv-bullets">
        <li v-if="isPareto">Asisten AI menanyakan contoh nyata pekerjaan Anda, sekitar {{ s.assignment.durationMinutes }} menit. Jawab dengan kata-kata Anda sendiri.</li>
        <li v-else>Asisten AI mengajukan {{ s.questionCount }} pertanyaan, sekitar {{ s.assignment.durationMinutes }} menit. Anda bisa memilih jawaban yang disarankan atau menulis sendiri.</li>
        <li>Setelah itu AI meringkas jawaban Anda. Anda memeriksa ringkasan sebelum dikirim, dan bisa mengulang wawancara satu kali.</li>
        <li v-if="partial">Kamus jabatan ini punya {{ s.competencies.total }} modul; {{ s.competencies.covered }} dari {{ s.competencies.total }} modul dibahas.</li>
      </ul>
      <h3 class="iv-h3">Siapa melihat apa</h3>
      <ul class="iv-bullets">
        <li><strong>Anda:</strong> seluruh percakapan dan ringkasan.</li>
        <li v-if="isLeader"><strong>HR:</strong> usulan perubahan kamus beserta alasan singkat yang diringkas AI dari jawaban Anda, bukan percakapan lengkap.</li>
        <template v-else>
          <li><strong>HR:</strong> usulan skor per kompetensi dan alasan singkatnya, bukan percakapan lengkap.</li>
          <li><strong>Atasan langsung:</strong> status selesai atau belum. Skor yang disetujui HR masuk rencana pengembangan Anda dan dapat dilihat atasan langsung.</li>
          <li v-if="isPareto">Skor yang disetujui HR dapat menjadi salah satu dasar rekomendasi promosi. Keputusannya tetap di tangan atasan dan HR.</li>
        </template>
      </ul>
      <p>Percakapan diproses oleh model AI Claude melalui Amazon Web Services di Singapura, disimpan terenkripsi, dan tidak dipakai untuk melatih model AI.</p>
      <ul class="iv-bullets">
        <li>Ikut wawancara ini sukarela. Menolak atau berhenti tidak berdampak pada penilaian atau status kerja Anda.</li>
        <li>Mohon tidak menuliskan informasi kesehatan, keyakinan, atau data pribadi orang lain.</li>
      </ul>
      <label class="el-check">
        <input id="dn-consent" v-model="agreed" type="checkbox">
        <span>Saya sudah membaca keterangan di atas dan setuju mengikuti wawancara.</span>
      </label>
      <div class="iv-actions"><UiButton :disabled="busy" @click="agree">Mulai wawancara</UiButton></div>
      <p class="el-muted iv-small">{{ consentVersion }}</p>
    </div>

    <template v-else-if="s.step === 'chat'">
      <div class="iv-chat-head">
        <h2 class="iv-h2">Percakapan</h2>
        <!-- MoM UAT butir 6: wawancara Pareto tidak menampilkan penanda jumlah pertanyaan -->
        <UiChip v-if="!isPareto">Pertanyaan {{ Math.min(s.answerCount + 1, s.questionCount) }} dari {{ s.questionCount }}</UiChip>
      </div>
      <div class="iv-chat" role="log" aria-live="polite" aria-label="Percakapan wawancara">
        <div v-for="(t, i) in s.turns" :key="i" :class="['iv-msg', t.role === 'ai' ? 'iv-msg--ai' : 'iv-msg--me']" :data-testid="`dn-turn-${t.role}`">
          <small>{{ t.role === 'ai' ? `${AI_NAME} · ${themeLabel(t.theme)}` : 'Anda' }}</small>{{ t.text }}
        </div>
      </div>
      <template v-if="pending">
        <div v-if="pending.options?.length" class="iv-acs" role="group" aria-label="Pilihan jawaban">
          <button v-for="o in pending.options" :key="o" type="button" class="iv-ac" :disabled="busy" @click="answer(o)">{{ o }}</button>
        </div>
        <p v-if="isPareto" id="dn-topic" class="el-muted iv-small">Topik: {{ themeLabel(pending.theme) }}</p>
        <form class="iv-answer" @submit.prevent="answer(text)">
          <label class="el-sr-only" for="dn-answer">Jawaban</label>
          <input id="dn-answer" :aria-describedby="isPareto ? 'dn-topic' : undefined" v-model="text" type="text" autocomplete="off" maxlength="2000" class="el-input iv-grow" :placeholder="pending.options?.length ? 'Atau ketik jawaban Anda sendiri' : 'Ketik jawaban Anda'" />
          <UiButton type="submit" :disabled="busy">Kirim</UiButton>
        </form>
      </template>
      <UiNote v-else-if="needQuestion" tone="warning">
        Pertanyaan berikutnya belum termuat.
        <UiButton variant="text" size="sm" :disabled="busy" @click="act(() => dnaInterview.turn(assignmentId))">Muat pertanyaan</UiButton>
      </UiNote>
      <div v-else-if="allAnswered" class="iv-actions">
        <UiButton :disabled="busy" @click="act(() => dnaInterview.summarize(assignmentId))">Buat ringkasan</UiButton>
      </div>
      <!-- MoM UAT butir 6: pesan penutup wawancara Pareto (seperti Training Needs). Wilayah status selalu ada supaya diumumkan. -->
      <div v-if="isPareto" role="status" class="iv-mt">
        <UiNote v-if="allAnswered && !needQuestion" tone="info" data-testid="dn-ai-selesai">
          AI sudah selesai bertanya. Klik Buat ringkasan untuk memeriksa jawaban Anda, lalu kirim ke HR.
        </UiNote>
      </div>
      <UiAuditLine :items="[AI_PRODUCT_LABEL, `log audit: ${s.answerCount} jawaban`]" />
    </template>

    <template v-else-if="s.summary">
      <h2 class="iv-h2">Ringkasan AI</h2>
      <UiNote v-if="s.step === 'summary'">Periksa ringkasan ini sebelum dianggap final.</UiNote>
      <div data-testid="dn-ringkasan">
        <div v-for="(t, i) in s.summary.themes" :key="i" class="cc-mod">
          <div class="cc-mod__q">{{ themeLabel(t.theme) }}</div>
          <div class="cc-mod__a">{{ t.answer ?? 'Tidak ada ringkasan untuk tema ini.' }}</div>
        </div>
      </div>
      <template v-if="isLeader">
        <h3 class="iv-h3">Usulan perubahan kamus</h3>
        <p v-if="!s.summary.proposals?.length" class="el-muted">Tidak ada usulan perubahan. Kamus dianggap sudah sesuai.</p>
        <ul v-else class="dn-props" data-testid="dn-usulan">
          <li v-for="(p, i) in s.summary.proposals" :key="i" class="cc-mod">
            <div class="cc-mod__q"><UiChip>{{ PROPOSAL_KIND_LABEL[p.kind] }}</UiChip> {{ p.competencyName ?? '(kompetensi sudah tidak ada)' }}</div>
            <div class="cc-mod__a">{{ p.kind === 'add' ? proposedText(p) : `${valueText(p.current)} → ${proposedText(p)}` }}</div>
            <div v-if="p.reason" class="el-muted cc-small">{{ p.reason }}</div>
          </li>
        </ul>
        <p class="el-muted iv-small">HR memutus setiap usulan. Kamus baru berubah setelah HR menerimanya.</p>
      </template>
      <template v-if="s.step === 'done'">
        <UiNote tone="success">
          <b>Terkirim.</b>
          {{ isLeader ? 'Usulan dikirim ke HR. Anda bisa menugaskan wawancara ke tim setelah HR memutus semua usulan.' : 'Skor usulan AI ditinjau HR dulu sebelum masuk rencana pengembangan Anda.' }}
        </UiNote>
        <div class="iv-actions"><UiButton @click="emit('close')">Kembali ke penugasan</UiButton></div>
      </template>
      <div v-if="s.step === 'summary'" class="iv-actions">
        <UiButton :disabled="busy" @click="confirm">Sesuai, kirim</UiButton>
        <UiButton v-if="s.assignment.restartsLeft > 0" variant="outlined" :disabled="busy" @click="restart">Ulangi wawancara</UiButton>
      </div>
      <p v-if="s.step === 'summary' && s.assignment.restartsLeft > 0" class="el-muted iv-small">Mengulang menghapus percakapan dan ringkasan ini. Hanya bisa sekali.</p>
    </template>

    <template v-else-if="s.step === 'done'">
      <h2 class="iv-h2">Terkirim</h2>
      <p class="el-muted">Wawancara ini sudah selesai.</p>
      <div class="iv-actions"><UiButton @click="emit('close')">Kembali ke penugasan</UiButton></div>
    </template>

    <UiNote v-else tone="warning">Penugasan ini sudah dibatalkan.</UiNote>
  </section>
</template>

<style>
.dn-props { list-style: none; margin: 0; padding: 0; }
</style>
