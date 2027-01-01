<script setup lang="ts">
// Persetujuan wawancara TNA (PM-9) dengan perilaku mockup: tombol selalu aktif, tanpa centang muncul ringkasan galat.
// RV-1.4: teks dan kodenya datang dari katalog bersama jawaban sesi; layar ini hanya menambah topik sesinya dan cara menjawab.
// B19: bila teks persetujuan suara ada, fieldset "Cara menjawab" (Ketik bawaan / Suara) dengan persetujuan suara terpisah.
import { computed, onBeforeUnmount, ref } from 'vue'
import type { ConsentText } from '@/api/consent-texts'
import TeksPersetujuan from '@/components/TeksPersetujuan.vue'
import { UiButton, UiErrorSummary } from '@/ui'
import type { AgreePayload, Mode } from './api'
import { MIC_CONSTRAINTS } from './audio'
import { topikPersetujuan, type TopikSesi } from './topik'
import './iv.css'

const props = defineProps<{
  text?: ConsentText | null; voiceText?: ConsentText | null; reconsent?: boolean; busy?: boolean
  /** Tidak ada untuk wawancara yang sudah selesai: tidak ada lagi yang ditanyakan AI. */
  topik?: TopikSesi
}>()
const emit = defineEmits<{ agree: [payload: AgreePayload]; later: [] }>()
/** Kode teks yang dicentang; '' bila belum. */
const agreed = ref('')
const voiceAgreed = ref('')
const mode = ref<Mode>('text')
/** Pilihan Suara hanya berlaku selama teks persetujuannya ada; bila teksnya hilang setelah sesi dimuat ulang, kembali ke Ketik. */
const byVoice = computed(() => mode.value === 'voice' && Boolean(props.voiceText))
const checking = ref(false)
const errors = ref<{ message: string; fieldId?: string }[]>([])
/** Berganti saat "Lanjut" atau "Tidak sekarang" ditekan dan saat layar ini ditutup. */
let attempt = 0
onBeforeUnmount(() => { attempt += 1 })
function later() { attempt += 1; emit('later') }

/** Yang belum disetujui untuk teks dan cara menjawab yang sedang tampil. */
function unmet() {
  const list: { message: string; fieldId?: string }[] = []
  if (agreed.value !== props.text?.code) list.push({ message: 'Centang persetujuan untuk melanjutkan', fieldId: 'iv-consent' })
  if (byVoice.value && voiceAgreed.value !== props.voiceText?.code) list.push({ message: 'Centang persetujuan suara, atau pilih Ketik', fieldId: 'iv-voice-consent' })
  return list
}

async function next() {
  errors.value = unmet()
  // UiErrorSummary mengambil fokus dan dibacakan; tautannya membawa ke kotak centang
  if (errors.value.length) return
  const mine = (attempt += 1)
  if (!byVoice.value) return emit('agree', { mode: 'text', consentVersion: agreed.value })
  // Izin mikrofon diminta di sini; stream diteruskan ke panel suara supaya izin tidak diminta dua kali
  checking.value = true
  // Browser bisa lama menunggu jawaban izinnya. Selama itu karyawan bisa pindah ke Ketik, melepas centang, atau pergi;
  // yang terkirim hanya yang masih disetujui di layar
  const dropped = () => mine !== attempt || !byVoice.value
  try {
    const stream = await navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS)
    if (!dropped()) errors.value = unmet()
    if (dropped() || errors.value.length) return stream.getTracks().forEach((t) => t.stop())
    emit('agree', { mode: 'voice', consentVersion: agreed.value, voiceConsentVersion: voiceAgreed.value, stream })
  } catch {
    if (dropped()) return
    mode.value = 'text'
    errors.value = [{ message: 'Mikrofon tidak bisa dipakai (izin ditolak atau tidak ada mikrofon). Pilihan kembali ke Ketik; Anda bisa melanjutkan dengan mengetik.', fieldId: 'iv-mode-text' }]
  } finally { checking.value = false }
}
</script>

<template>
  <section class="iv-consent" data-testid="consent">
    <UiErrorSummary :errors="errors" />
    <p v-if="topik">{{ topikPersetujuan(topik) }}</p>
    <TeksPersetujuan id="iv-consent" v-model="agreed" :text="text" :reconsent="reconsent" title-class="iv-h2" data-testid="consent-check">
      <fieldset v-if="voiceText" class="iv-mode" data-testid="mode-jawab">
        <legend>Cara menjawab</legend>
        <div class="iv-mode__options">
          <label class="el-check"><input id="iv-mode-text" v-model="mode" type="radio" name="iv-mode" value="text"><span>Ketik</span></label>
          <label class="el-check"><input id="iv-mode-voice" v-model="mode" type="radio" name="iv-mode" value="voice"><span>Suara</span></label>
        </div>
        <TeksPersetujuan
          v-if="mode === 'voice'" id="iv-voice-consent" v-model="voiceAgreed" :text="voiceText"
          aria-describedby="iv-voice-consent-text" data-testid="voice-consent-check"
        />
      </fieldset>
      <div class="iv-actions">
        <UiButton :disabled="busy || (checking && byVoice)" @click="next">{{ reconsent ? 'Setujui dan lanjutkan' : 'Lanjut ke wawancara' }}</UiButton>
        <UiButton variant="outlined" @click="later">Tidak sekarang</UiButton>
      </div>
    </TeksPersetujuan>
  </section>
</template>

