<script setup lang="ts">
// Sesi wawancara akar masalah (mockup layar `iv`): Undangan → Persetujuan → Wawancara → Ringkasan → Selesai.
// Spek: docs/designs/b6-wawancara-akar-masalah.md bagian 4 (aturan A2–A12) dan 15 (kontrak layar).
import { computed, nextTick, onBeforeUnmount, onMounted, ref, toRef } from 'vue'
import { useRouter } from 'vue-router'
import AppShell from '@/components/AppShell.vue'
import DasarTemuan from '@/components/DasarTemuan.vue'
import { ApiError } from '@/api/client'
import { UiAuditLine, UiBreadcrumb, UiButton, UiCard, UiChip, UiDialog, UiErrorSummary, UiField, UiNote, UiStatus, UiStepper } from '@/ui'
import { useSessionStore } from '@/stores/session'
import PercakapanWawancara from './PercakapanWawancara.vue'
import PersetujuanTna from './PersetujuanTna.vue'
import PanelSuara from './PanelSuara.vue'
import { focusIfLost } from '../b10-core-competencies/focus'
import { CLASSIFICATION_LABEL } from '../b5-tna/labels'
import { AI_PRODUCT_LABEL } from '@/api/ai'
import { afterTurnIdOf, iv, stepOf, type AgreePayload, type Mode, type SessionView, type Step, type Summary, type Turn } from './api'
import { ivCrumbs } from './crumbs'
import './iv.css'
import '../b5-tna/tna.css'

const props = defineProps<{ id: string }>()
/** Tetap selama layar ini terpasang: wawancara lain mendapat pemasangannya sendiri (IvSessionPage.vue). */
const id = toRef(props, 'id')
const session = useSessionStore()
// Paritas P3/P8 R15 (mockup baris 549): induk jadi tautan hanya bila menu Training Needs ada (crumbs.ts)
const crumbs = computed(() => ivCrumbs(session))
const router = useRouter()
const summaryOn = computed(() => session.hasFlag('tna.interview_summary'))
// Ubah jawaban (V5) bagian dari B19, ikut flag voice.realtime (spek bagian 2)
const voiceFlagOn = computed(() => session.hasFlag('voice.realtime'))

const s = ref<SessionView | null>(null)
const turns = computed(() => s.value?.turns ?? [])
const step = computed<Step | null>(() => (s.value ? stepOf(s.value) : null))
const summary = ref<Summary | null>(null)
const aiDone = ref(false)
const busy = ref(false)
const working = ref('')
const error = ref('')
const noteOpen = ref(false)
const note = ref('')
const noteError = ref('')
/** Isi kotak jawaban di langkah Wawancara; tetap ada selama langkah Persetujuan tampil lagi. */
const answer = ref('')
const errors = computed(() => [
  ...(noteError.value ? [{ message: noteError.value, fieldId: 'iv-note' }] : []),
  ...(error.value ? [{ message: error.value }] : []),
])

// B19 wawancara suara
const mode = computed<Mode>(() => s.value?.mode ?? 'text')
const voiceStream = ref<MediaStream | null>(null)
const caption = ref<{ speaker: 'ai' | 'human'; text: string } | null>(null)
const voiceNotice = ref('')
const canReturnToVoice = ref(false)
const panelKey = ref(0)
const voiceElsewhere = ref(false)
/** Pindah ke mengetik yang ditolak karena persetujuannya perlu diperbarui; diulang setelah karyawan setuju. */
let switchAgain: (() => Promise<void>) | null = null
const voiceHere = () => { voiceElsewhere.value = false; panelKey.value += 1 }
const releaseMic = () => { voiceStream.value?.getTracks().forEach((t) => t.stop()); voiceStream.value = null }

async function load({ keepSummary = false } = {}) {
  const r = (await iv.session(id.value)).data
  s.value = r
  // Mikrofon hanya dipakai di langkah Wawancara
  if (stepOf(r) !== 'chat') releaseMic()
  const t = r.turns ?? []
  // Setelah muat ulang: mode suara memakai tanda server (ai_done_at); mode teks: AI selesai bila giliran terakhir milik
  // karyawan atau giliran AI melewati batas (penutup sesudah kuota). RV-1.17: pertanyaan ke-batas masih menunggu jawaban,
  // jadi kotak jawaban tetap ada dan pesan selesai baru tampil sesudah jawaban terakhir (server: index.js nextQuestion).
  aiDone.value = r.aiDone === true || (r.mode !== 'voice' && t.length > 0
    && (t[t.length - 1]!.speaker === 'human' || (!!r.questionLimit && t.filter((x) => x.speaker === 'ai' && !x.interrupted).length > r.questionLimit)))
  if (!keepSummary) summary.value = null
  // Ringkasan gagal dimuat tidak boleh mengosongkan layar: langkah sesi tetap tampil bersama galatnya
  if (!summary.value && stepOf(r) === 'summary' && summaryOn.value && r.transcriptVisible !== false) summary.value = (await iv.getSummary(id.value)).data
}
async function run(fn: () => Promise<void>, fallback: string) {
  busy.value = true; error.value = ''
  try { await fn() } catch (e) {
    error.value = e instanceof ApiError ? e.message : fallback
    // Sesi berubah di tempat lain (ringkasan sudah dibuat, diulang, atau ditutup): tampilkan keadaan terbaru
    if (e instanceof ApiError && e.status === 409) await load().catch(() => {})
  } finally { busy.value = false; working.value = '' }
}
onMounted(() => run(load, 'Sesi wawancara tidak bisa dimuat'))

const steps = computed(() => [
  { key: 'undangan', label: 'Undangan' }, { key: 'persetujuan', label: 'Persetujuan' }, { key: 'wawancara', label: 'Wawancara' },
  ...(summaryOn.value || step.value === 'summary' ? [{ key: 'ringkasan', label: 'Ringkasan' }] : []), { key: 'selesai', label: 'Selesai' },
])
const STEP_KEY: Record<Step, string> = { expired: 'undangan', consent: 'persetujuan', chat: 'wawancara', summary: 'ringkasan', done: 'selesai', closed: 'selesai' }

/** Setuju ulang: percakapan dan langkahnya tetap seperti di server, jadi sesinya dimuat ulang. */
const agreeAgain = (p: AgreePayload) => run(async () => {
  await iv.consent(id.value, p.consentVersion)
  const again = switchAgain
  switchAgain = null
  if (!again) return load()
  // Pindah ke mengetik memuat ulang sesinya sendiri, jadi panel suara tidak tampil dan meminta mikrofon lagi. Bila AI gagal,
  // modenya tetap suara (RV-1.19): panelnya tampil lagi, dan "Ketik saja" bisa diulang
  try { await again() } catch (e) { await load(); throw e }
}, 'Persetujuan gagal disimpan')
const consent = (p: AgreePayload) => run(async () => {
  const voice = p.mode === 'voice' && p.voiceConsentVersion ? { mode: 'voice' as const, voiceConsentVersion: p.voiceConsentVersion } : undefined
  // Mikrofon dipegang layar ini sejak sebelum persetujuannya dikirim, supaya ikut mati bila halamannya ditinggalkan
  voiceStream.value = p.stream ?? null
  let r
  try { r = (await iv.consent(id.value, p.consentVersion, voice)).data } catch (e) { releaseMic(); throw e }
  if (!s.value) return
  // Mode teks: pertanyaan pertama datang di respons persetujuan. Mode suara: AI menyapa lewat panel suara.
  s.value = { ...s.value, status: 'in_progress', step: s.value.step ? 'chat' : undefined, turns: r.question ? [r.question] : [], mode: voice ? 'voice' : 'text', hasVoiceConsent: Boolean(voice) || s.value.hasVoiceConsent }
  aiDone.value = false
}, 'Persetujuan gagal disimpan')

function onVoiceTurn(t: Turn) {
  const list = s.value?.turns ?? (s.value!.turns = [])
  if (t.id != null && list.some((x) => x.id === t.id)) return
  list.push(t)
  if (t.speaker === 'human' && s.value && typeof s.value.answerCount === 'number') s.value.answerCount += 1
}
async function switchToText(notice: string, allowBack: boolean) {
  const { done } = (await iv.switchMode(id.value, 'text')).data
  if (!s.value) return
  // RV-1.19: giliran yang terpotong saat panel ditutup (pertanyaan AI atau jawaban lisan) hanya tersimpan di server
  s.value = (await iv.session(id.value)).data
  // RV-1.19: pertanyaan AI sudah habis, jadi tidak ada yang perlu diketik lagi
  if (done) aiDone.value = true
  voiceNotice.value = done ? '' : notice
  canReturnToVoice.value = allowBack
}
let switching = false
/** Pindah ke teks: dari tombol Ketik saja atau otomatis saat sambungan suara gagal (7.3). */
async function toText(notice = '', allowBack = false) {
  // Ketukan kedua selagi AI menyusun pertanyaan akan meminta pertanyaan lain
  if (switching) return
  switching = true
  await run(async () => {
    releaseMic()
    caption.value = null
    try { await switchToText(notice, allowBack) } catch (e) {
      if (e instanceof ApiError && e.code === 'CONSENT_VERSION_OUTDATED') switchAgain = () => switchToText(notice, allowBack)
      throw e
    }
  }, 'Gagal pindah ke mode ketik')
  switching = false
}
const backToVoice = () => run(async () => {
  await iv.switchMode(id.value, 'voice')
  if (!s.value) return
  s.value.mode = 'voice'
  voiceNotice.value = ''
  canReturnToVoice.value = false
  panelKey.value += 1
}, 'Gagal kembali ke mode suara')
// Pesan dari gateway/API kadang sudah berakhir "Lanjutkan dengan mengetik."; buang dulu supaya ajakan mengetik tidak tampil dua kali
const withoutTypeHint = (m: string) => m.replace(/\s*(Lanjutkan|Anda bisa melanjutkan) dengan mengetik\.?\s*$/i, '').trim()
// MoM UAT 23 Des butir 6: sesudah jawaban terakhir (teks) atau AI menutup sesi suara, pesan selesai dan tombol langkah
// berikutnya digulir ke layar supaya tidak tertutup di laptop. Hanya di jalur sukses itu (review egm): saat memuat atau
// sesudah galat (ringkasan galat memegang fokus di atas) tidak digulir. Fokus tidak dipindah; pesan diumumkan wilayah status.
const nextAction = ref<HTMLElement | null>(null)
function revealNext() {
  nextTick(() => {
    const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches
    nextAction.value?.scrollIntoView({ block: 'nearest', behavior: motion ? 'smooth' : 'auto' })
  })
}
function onVoiceEnded(reason: string, message?: string) {
  caption.value = null
  releaseMic()
  if (reason === 'done') { aiDone.value = true; revealNext(); return }
  if (reason === 'time') return toText('Batas waktu wawancara suara habis. Lanjutkan dengan mengetik.', false)
  if (reason === 'provider') return toText(`${withoutTypeHint(message || '') || 'Sambungan suara terputus.'} Anda bisa melanjutkan dengan mengetik.`, true)
  if (reason === 'blocked') return toText(`${withoutTypeHint(message || '') || 'Wawancara suara tidak bisa dilanjutkan.'} Lanjutkan dengan mengetik.`, false)
  // Modenya tetap suara: setelah karyawan setuju ulang, panelnya tampil dan membuka suara itu lagi
  if (reason === 'outdated') return run(async () => { error.value = message || ''; await load() }, 'Sesi wawancara tidak bisa dimuat')
  // Tab lain yang sekarang memegang sesi suara: jangan pindah mode (akan menghentikan tab itu); tawarkan lanjut di sini
  if (reason === 'superseded') { voiceElsewhere.value = true; return undefined }
  if (reason === 'session_changed' || reason === 'withdrawn') return run(load, 'Sesi wawancara tidak bisa dimuat')
  return undefined
}
const editTurn = (t: Turn, text: string, done: (ok: boolean) => void) => run(async () => {
  try {
    const r = (await iv.correct(id.value, t.id!, text)).data
    Object.assign(t, r)
    done(true)
  } catch (e) { done(false); throw e }
}, 'Jawaban gagal diubah')
/** Karyawan sudah membuka halaman lain: langkah yang masih berjalan tidak memindahkannya, dan yang ditolak tidak diulang. */
let gone = false
onBeforeUnmount(() => { gone = true; switchAgain = null; releaseMic() })

function send(text: string) {
  if (!s.value) return
  const list = s.value.turns ?? (s.value.turns = [])
  const afterTurnId = afterTurnIdOf(list)
  list.push({ speaker: 'human', text, at: new Date().toISOString() })
  run(async () => {
    let r
    try { r = (await iv.answer(id.value, text, afterTurnId)).data } catch (e) {
      // AI gagal, langkahnya ditolak, atau pertanyaan sudah berganti: jawaban tidak tersimpan, kembalikan ke kotak teks untuk
      // dikirim ulang. RV-1.29: TURN_DUPLICATE berarti jawaban ini sudah tersimpan; jangan dikembalikan supaya tidak terkirim
      // dua kali. Penolakan 409 membuat run() memuat ulang percakapan.
      list.pop()
      if (!(e instanceof ApiError && e.code === 'TURN_DUPLICATE')) answer.value = text
      throw e
    }
    if (r.question) list.push(r.question)
    aiDone.value = r.done
    if (r.done) revealNext()
    if (s.value && typeof s.value.answerCount === 'number') s.value.answerCount += 1
  }, 'Jawaban gagal dikirim')
}
const hasAnswer = computed(() => turns.value.some((t) => t.speaker === 'human'))

async function makeSummary() {
  await run(async () => {
    working.value = 'AI sedang menyusun ringkasan…'
    summary.value = (await iv.makeSummary(id.value)).data
    await load({ keepSummary: true })
  }, 'Ringkasan gagal dibuat. Coba lagi.')
  await focusHeading()
}
const confirm = () => run(async () => { await iv.confirm(id.value, {}); await load() }, 'Ringkasan gagal dikirim')
const confirmWithNote = () => {
  const t = note.value.trim()
  noteError.value = t.length < 10 || t.length > 1000 ? 'Tulis catatan 10-1000 karakter untuk HR' : ''
  if (!noteError.value) askNote(t)
}
const sendNote = (t: string) => run(async () => {
  await iv.confirm(id.value, { accurate: false, note: t })
  await load()
}, 'Ringkasan gagal dikirim')
const restart = () => run(async () => { await iv.restart(id.value); noteOpen.value = false; answer.value = ''; await load() }, 'Wawancara gagal diulang')

// RV-1.17: aksi yang mengirim wawancara ke HR atau menghapus percakapan baru berjalan sesudah dikonfirmasi di dialog
interface Ask { title: string; body: string; action: string; run: () => unknown }
const ask = ref<Ask | null>(null)
/** Kirim final ke HR: isi dan tombol dialog sama, hanya judul dan aksinya yang beda. */
const askSend = (title: string, run: () => unknown) => {
  ask.value = { title, body: 'Sesudah dikirim, jawaban dan ringkasan tidak bisa diubah lagi.', action: 'Kirim ke HR', run }
}
const askConfirm = () => askSend('Kirim ringkasan ke HR?', confirm)
const askNote = (t: string) => askSend('Kirim ringkasan dengan catatan?', () => sendNote(t))
// Tanpa ringkasan (flag mati): HR melihat temuan dari analisis, bukan percakapan (teks persetujuan "Siapa melihat apa")
const askSendNoSummary = () => {
  ask.value = { title: 'Kirim hasil wawancara ke HR?', body: 'Sesudah dikirim, Anda tidak bisa mengubah jawaban. HR melihat temuan, bukan percakapan Anda.', action: 'Kirim ke HR', run: complete }
}
const askComplete = () => {
  if (aiDone.value) return askSendNoSummary()
  ask.value = { title: 'Akhiri wawancara sekarang?', body: 'AI belum selesai bertanya. Sesudah dikirim, Anda tidak bisa menjawab lagi.', action: 'Akhiri dan kirim', run: complete }
}
// Sisa ulangi tidak disebut: server juga bisa menolak karena batas wawancara per gap atau undangan yang lewat
const askRestart = () => {
  ask.value = { title: 'Ulangi wawancara?', action: 'Hapus dan ulangi', run: restart, body: 'Semua jawaban dan ringkasan di wawancara ini akan dihapus, lalu Anda mulai lagi dari persetujuan.' }
}
// Tombol pembuka nonaktif atau hilang selama aksi berjalan, jadi fokus yang dikembalikan <dialog> jatuh ke body.
// Sesudah aksi berhasil, fokus dipindah ke judul halaman supaya pembaca layar mulai dari langkah yang baru. Bila server
// menolak, ringkasan galat yang memegang fokus (PR97-2). Fokus yang sudah dipindah karyawan, misalnya ke Asisten ELGOS,
// tidak direbut.
const heading = ref<HTMLElement | null>(null)
const focusHeading = async () => { if (!error.value) await focusIfLost(() => heading.value) }
const askDescId = 'iv-konfirmasi-isi'
async function doAsk() {
  const a = ask.value
  ask.value = null
  await a?.run()
  await focusHeading()
}
const complete = () => run(async () => {
  await iv.complete(id.value)
  if (!gone) await router.push({ name: 'iv' })
}, 'Wawancara gagal dikirim')

const confidence = (c: number | null) => (c === null ? null : Math.round(c * 100))
const restartsLeft = computed(() => s.value?.restartsLeft ?? 0)
const STEP_STATUS: Record<Step, string> = { expired: 'Berakhir', consent: 'Belum mulai', chat: 'Berjalan', summary: 'Menunggu konfirmasi ringkasan', done: 'Selesai', closed: 'Dibatalkan' }
const audit = computed(() => {
  const v = s.value
  if (!v?.sessionCode) return []
  // IV-3: sebelum persetujuan diberikan, audit tidak boleh menyebut persetujuan tercatat
  const consent = v.reconsent ? 'persetujuan perlu diperbarui' : step.value === 'consent' ? 'persetujuan belum' : 'persetujuan tercatat'
  // P8 R18 (K-8): label produk untuk tenant seperti mockup "model ELGOS-AI (POC)"; ID model tidak pernah dikirim (A11)
  return [v.sessionCode, `model ${AI_PRODUCT_LABEL}`, `log audit: ${consent} · ${v.answerCount ?? 0} jawaban`]
})
</script>

<template>
  <AppShell>
    <UiBreadcrumb :items="crumbs" />
    <h1 ref="heading" class="tna-h1" tabindex="-1">Wawancara akar masalah</h1>
    <p v-if="s?.focusLabel" class="el-muted iv-sub">Topik: {{ s.focusLabel }}</p>
    <UiErrorSummary :errors="errors" />

    <UiCard v-if="s && s.transcriptVisible === false">
      <p data-testid="transcript-private">Percakapan wawancara hanya bisa dibaca karyawan yang bersangkutan.</p>
      <p v-if="step" class="el-muted">Status: {{ STEP_STATUS[step] }}</p>
    </UiCard>

    <div v-else-if="s && step" class="iv-layout">
      <UiCard tonal><UiStepper :steps="steps" :current="STEP_KEY[step]" label="Langkah wawancara" /></UiCard>
      <UiCard>
        <template v-if="step === 'expired'">
          <p>Undangan sudah berakhir. Minta HR memperpanjang undangan Anda.</p>
        </template>

        <!-- RV-1.4: di wawancara yang selesai, persetujuan diminta lagi bila analisisnya tertahan -->
        <PersetujuanTna
          v-else-if="step === 'consent' || s.reconsent" :text="s.consentText" :voice-text="s.voiceConsentText" :reconsent="s.reconsent" :busy="busy" :topik="step === 'consent' ? s : undefined"
          @agree="s.reconsent ? agreeAgain($event) : consent($event)" @later="router.push({ name: 'iv' })"
        />

        <template v-else-if="step === 'chat'">
          <PercakapanWawancara
            v-model:answer="answer" :turns="turns" :can-answer="!aiDone" :busy="busy" :mode="mode" :pending="caption" :can-edit="voiceFlagOn"
            @send="send" @edit="editTurn"
          >
            <template #masukan-suara>
              <div v-if="voiceElsewhere" class="iv-voice" data-testid="suara-di-tab-lain">
                <p role="status">Wawancara suara sedang dibuka di tab atau perangkat lain.</p>
                <div class="iv-actions"><UiButton variant="outlined" @click="voiceHere">Lanjutkan di sini</UiButton></div>
              </div>
              <PanelSuara
                v-else :key="panelKey" :session-id="id" :stream="voiceStream"
                @turn="onVoiceTurn" @caption="caption = $event" @ended="onVoiceEnded" @type="toText()"
              />
            </template>
          </PercakapanWawancara>
          <UiNote v-if="voiceNotice && mode === 'text'" tone="warning" class="iv-mt">{{ voiceNotice }}</UiNote>
          <!-- T10 (uat-11des-temuan): AI boleh menutup wawancara lebih cepat; kotak jawaban hilang, jadi beri tahu langkah
               berikutnya. Wilayah status selalu ada agar pesan diumumkan saat muncul (live region polite, bukan alert). -->
          <div role="status" class="iv-mt">
            <UiNote v-if="aiDone && hasAnswer" tone="info" data-testid="iv-ai-selesai">
              AI sudah selesai bertanya. <template v-if="summaryOn">Klik Lihat ringkasan temuan untuk memeriksa jawaban Anda, lalu kirim ke HR.</template><template v-else>Klik Selesai dan kirim untuk mengirim hasil wawancara ke HR.</template>
            </UiNote>
          </div>
          <div v-if="mode === 'text' && !aiDone && s.voiceAvailable && s.hasVoiceConsent && canReturnToVoice" class="iv-actions iv-mt">
            <UiButton variant="outlined" :disabled="busy" @click="backToVoice">Kembali ke suara</UiButton>
          </div>
          <div ref="nextAction" class="iv-actions iv-mt iv-next">
            <template v-if="summaryOn">
              <UiButton v-if="aiDone && hasAnswer" :disabled="busy" @click="makeSummary">Lihat ringkasan temuan</UiButton>
            </template>
            <UiButton v-else-if="hasAnswer" variant="outlined" :disabled="busy" @click="askComplete">{{ aiDone ? 'Selesai dan kirim' : 'Akhiri wawancara' }}</UiButton>
          </div>
          <UiStatus v-if="working" tone="info" role="status" class="iv-mt">{{ working }}</UiStatus>
        </template>

        <template v-else-if="step === 'summary' && !summaryOn">
          <UiNote tone="warning">Langkah ringkasan sedang dinonaktifkan. Kirim wawancara ke HR tanpa ringkasan.</UiNote>
          <div class="iv-actions iv-mt"><UiButton :disabled="busy" @click="askSendNoSummary">Selesai dan kirim</UiButton></div>
        </template>

        <template v-else-if="step === 'summary'">
          <h2 class="iv-h2">Ringkasan temuan AI</h2>
          <p class="el-muted">Periksa apakah ringkasan ini sesuai dengan yang Anda maksud sebelum dikirim ke HR.</p>
          <p v-if="summary && !summary.findings.length">Tidak ditemukan hambatan yang jelas.</p>
          <ul class="iv-findings">
            <li v-for="(f, i) in summary?.findings ?? []" :key="i" class="iv-finding">
              <div class="iv-finding__body">
                <div class="iv-finding__title">{{ f.title }}</div>
                <div v-if="f.detail" class="el-muted">{{ f.detail }}</div>
                <span v-if="confidence(f.confidence) !== null" class="el-muted iv-small">Keyakinan AI: {{ confidence(f.confidence) }}%</span>
                <DasarTemuan v-if="f.basis" :basis="f.basis" />
              </div>
              <div class="iv-finding__chips">
                <UiChip :tone="f.category === 'training' ? 'training' : 'improvement'">{{ CLASSIFICATION_LABEL[f.category] }}</UiChip>
                <UiChip v-if="f.confidence === null || f.confidence < 0.5" tone="review">Perlu ditinjau HR</UiChip>
              </div>
            </li>
          </ul>
          <div class="iv-actions iv-mt">
            <UiButton :disabled="busy" @click="askConfirm">Sesuai, kirim ke HR</UiButton>
            <UiButton variant="outlined" :disabled="busy || !restartsLeft" @click="askRestart">Ulangi wawancara<template v-if="restartsLeft"> ({{ restartsLeft }} kali lagi)</template></UiButton>
            <UiButton v-if="!restartsLeft && !noteOpen" variant="text" @click="noteOpen = true">Kirim dengan catatan</UiButton>
          </div>
          <form v-if="noteOpen" class="iv-note iv-mt" novalidate @submit.prevent="confirmWithNote">
            <UiField id="iv-note" :error="noteError || undefined" label="Catatan untuk HR" hint="Tulis bagian ringkasan yang tidak sesuai, 10-1000 karakter.">
              <template #default="{ attrs }"><textarea v-bind="attrs" v-model="note" rows="3" class="el-input" /></template>
            </UiField>
            <UiButton type="submit" :disabled="busy">Kirim ringkasan dengan catatan</UiButton>
          </form>
        </template>

        <p v-else-if="s.consentWithdrawnAt && (step === 'done' || step === 'closed')">Persetujuan Anda untuk wawancara ini sudah ditarik.</p>
        <template v-else-if="step === 'done'">
          <!-- PR97-2: pesan sukses diumumkan pembaca layar -->
          <div v-if="s.summaryState === 'confirmed' || s.summaryState === 'disputed'" role="status">
            <UiNote tone="success"><b>Terima kasih.</b> Ringkasan sudah dikirim ke HR untuk ditinjau. Anda akan menerima rencana belajar atau kabar tindak lanjut.</UiNote>
          </div>
          <p v-else>Wawancara ini sudah selesai.</p>
        </template>
        <p v-else>Sesi ini dibatalkan.</p>
        <!-- B8: transkrip read-only setelah sesi selesai/dibatalkan; API hanya mengirim turns ke yang diwawancarai (PO-6 A) -->
        <section v-if="(step === 'done' || step === 'closed') && turns.length" aria-label="Transkrip" class="iv-mt">
          <PercakapanWawancara :turns="turns" :can-answer="false" />
        </section>
        <!-- IV-4: baris audit di dalam kartu kanan, di bawah konten -->
        <UiAuditLine v-if="audit.length" :items="audit" />
      </UiCard>
    </div>
    <!-- RV-1.17: fokus awal di Batal (aksi aman); <dialog> mengembalikan fokus ke tombol pembuka saat ditutup -->
    <UiDialog :open="!!ask" :title="ask?.title ?? ''" :describedby="askDescId" @close="ask = null">
      <template v-if="ask">
        <p :id="askDescId">{{ ask.body }}</p>
        <div class="iv-actions iv-mt">
          <UiButton variant="outlined" autofocus @click="ask = null">Batal</UiButton>
          <UiButton @click="doAsk">{{ ask.action }}</UiButton>
        </div>
      </template>
    </UiDialog>
  </AppShell>
</template>
