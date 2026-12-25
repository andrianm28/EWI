import type { ConsentText } from '../../src/api/consent-texts'
import { cocok, responsData as data, type Penangan, type ResponsApi, type Terkirim } from './api'
import { akhirHariWib } from './tanggal'
import { persetujuanTiruan, teksPersetujuan } from './teks-persetujuan'

// B6 Wawancara akar masalah: mock berstate untuk sesi s1, dipakai iv.spec.ts dan alur/jalur-utama.spec.ts.
// Data karangan tangan mengikuti kontrak di docs/designs/b6-wawancara-akar-masalah.md, bukan fixture tangkapan;
// alur yang sama terhadap API sungguhan: apps/api/tests/integration/alur-gap-wawancara.test.js.

export interface StateSesi {
  status: string; summaryAt: string | null; restartCount: number; summaryConfirmedAt: string | null; summaryDisputed: boolean
  turns: { speaker: 'ai' | 'human'; text: string; at: string; id?: string }[]
}

export interface OpsiSesiWawancara {
  /** ID pengguna yang diwawancarai di daftar sesi. */
  pemilik: string
  state?: Partial<StateSesi>
  /** false: sesi dibuka orang lain, API menyembunyikan percakapan. */
  interviewee?: boolean
  /** Ganti respons GET ringkasan, mis. untuk galat. */
  summary?: ResponsApi
  /** B8: waktu persetujuan ditarik (consentWithdrawnAt di detail sesi). */
  withdrawnAt?: string
  /** INA 11.2: sesi s1 adalah wawancara ulang ukur dampak (label berakhiran "(ukur dampak)", focusImpact true). */
  ukurDampak?: boolean
  /**
   * RV-1.29: jawaban pertama ditolak 409 dengan kode ini. TURN_DUPLICATE meniru kiriman ulang yang sudah tersimpan
   * (jawaban ikut masuk ke percakapan server); TURN_STALE meniru pertanyaan yang sudah berganti.
   */
  tolakJawaban?: 'TURN_DUPLICATE' | 'TURN_STALE'
  /** Tinjauan PR #97 (PR97-2): konfirmasi ringkasan ditolak 409 karena sesi berubah di tempat lain. */
  tolakKonfirmasi?: boolean
  /** Timpa bidang detail sesi s1, mis. fokus dan triggerRecordIds (catatan target yang meleset). */
  detail?: Record<string, unknown>
  /** RV-1.4: teks persetujuan yang berlaku saat itu (null = belum terbit). Bawaan: teks awal jenisnya, lokasi AI Singapura. */
  teks?: () => ConsentText | null
  /** RV-1.4: hasil wawancara yang selesai menunggu setuju ulang selama teks yang berlaku bukan teks awal lokasi Singapura. */
  tertahan?: boolean
  /** Banyaknya pertanyaan AI sebelum ia selesai bertanya. Bawaan: 1. */
  pertanyaan?: number
}

const TEMUAN_RINGKASAN = [
  { title: 'Belum paham langkah eskalasi insiden', detail: 'Mengaku belum pernah dilatih eskalasi.', category: 'training', confidence: 0.8 },
  { title: 'Alat pemantauan sering lambat', detail: 'Dasbor butuh 5 menit untuk dimuat.', category: 'non_training', confidence: null },
]

function stepOf(s: StateSesi) {
  if (s.status === 'scheduled') return 'consent'
  if (s.status === 'in_progress') return s.summaryAt ? 'summary' : 'chat'
  return s.status === 'completed' ? 'done' : 'closed'
}
function summaryStateOf(s: StateSesi) {
  if (s.summaryConfirmedAt) return s.summaryDisputed ? 'disputed' : 'confirmed'
  if (s.status === 'completed') return 'unchecked'
  return s.summaryAt ? 'pending' : 'not_applicable'
}

/** Penangan untuk daftar sesi (s1 terbuka, s0 riwayat) dan seluruh langkah sesi s1, dengan state antar-permintaan. */
export function sesiWawancara(o: OpsiSesiWawancara): { penangan: Penangan; terkirim: Terkirim[]; persetujuan: ReturnType<typeof persetujuanTiruan> } {
  const terkirim: Terkirim[] = []
  // Percakapan disalin: langkah sesi menambahinya, sedangkan state awalnya bisa dipakai beberapa test
  const s: StateSesi = { status: 'scheduled', summaryAt: null, restartCount: 0, summaryConfirmedAt: null, summaryDisputed: false, ...o.state, turns: [...(o.state?.turns ?? [])] }
  const ringkasan = () => ({ findings: TEMUAN_RINGKASAN, createdAt: s.summaryAt, confirmedAt: null, state: 'pending' })
  const teksAwal = teksPersetujuan(o.ukurDampak ? 'tna-dampak' : 'tna')
  // Wawancara yang sudah berjalan saat test mulai disetujui dengan teks awal
  const persetujuan = persetujuanTiruan(o.teks ?? (() => teksAwal), s.status === 'scheduled' ? null : teksAwal)
  const penangan: Penangan = (req) => {
    if (cocok(req, 'GET /tna/sessions')) return data([
      { id: 's1', projectId: 'p1', intervieweeId: o.pemilik, intervieweeName: 'Dimas', status: s.status, triggerCount: 0, focusKind: 'competency', focusLabel: 'Analisis insiden', durationMinutes: 15, inviteExpiresAt: akhirHariWib(7) },
      { id: 's0', projectId: 'p1', intervieweeId: o.pemilik, intervieweeName: 'Dimas', status: 'completed', triggerCount: 1, focusKind: null, focusLabel: null, durationMinutes: null, inviteExpiresAt: '2026-11-10T16:59:59.000Z' },
    ])
    if (cocok(req, 'GET /tna/sessions/s1')) {
      const base = { id: 's1abcdef-0000-4000-8000-000000000000', status: s.status, ...persetujuan.sesi(stepOf(s), o.tertahan), summaryState: summaryStateOf(s), focusKind: 'competency', focusLabel: o.ukurDampak ? 'Analisis insiden (ukur dampak)' : 'Analisis insiden', focusImpact: Boolean(o.ukurDampak), triggerRecordIds: [], durationMinutes: 15, ...o.detail }
      if (o.interviewee === false) return data({ ...base, transcriptVisible: false })
      return data({
        ...base, transcriptVisible: true, turns: s.turns, ...('consentText' in base && { voiceConsentText: null }),
        answerCount: s.turns.filter((t) => t.speaker === 'human').length, questionLimit: 5, restartCount: s.restartCount, restartsLeft: 2 - s.restartCount,
        summaryAt: s.summaryAt, summaryConfirmedAt: s.summaryConfirmedAt, aiLabel: 'bedrock · penyedia-model-uji', sessionCode: 'S1ABCDEF', consentWithdrawnAt: o.withdrawnAt ?? null,
      })
    }
    if (cocok(req, 'POST /tna/sessions/s1/consent')) {
      terkirim.push({ path: 'consent', body: req.body })
      const { consentVersion } = req.body as { consentVersion?: string }
      const ditolak = persetujuan.setuju(consentVersion)
      if (ditolak) return ditolak
      if (s.status !== 'scheduled') return data({ status: s.status, consentVersion, question: null })
      s.status = 'in_progress'
      const q = { speaker: 'ai' as const, text: 'Ceritakan analisis insiden terakhir yang Anda kerjakan.', at: '', id: '101' }
      s.turns.push(q)
      return data({ status: 'in_progress', consentVersion, question: q })
    }
    if (cocok(req, 'POST /tna/sessions/s1/turns')) {
      const body = req.body as { text: string; afterTurnId?: string | null }
      terkirim.push({ path: 'turns', body })
      if (s.summaryAt) return { status: 409, json: { error: { code: 'SUMMARY_PENDING', message: 'Ringkasan sudah dibuat. Kirim ke HR atau ulangi wawancara.' } } }
      if (o.tolakJawaban && terkirim.filter((x) => x.path === 'turns').length === 1) {
        if (o.tolakJawaban === 'TURN_DUPLICATE') s.turns.push({ speaker: 'human', text: body.text, at: '', id: '102' }, { speaker: 'ai', text: 'Pertanyaan berikutnya dari AI.', at: '', id: '103' })
        else s.turns.push({ speaker: 'ai', text: 'Pertanyaan baru setelah pindah mode.', at: '', id: '103' })
        return { status: 409, json: { error: { code: o.tolakJawaban, message: o.tolakJawaban === 'TURN_DUPLICATE' ? 'Jawaban ini sudah tersimpan.' : 'Pertanyaan sudah berganti sebelum jawaban ini terkirim.' } } }
      }
      // Urutannya seperti di API: kiriman ulang dikenali lebih dulu, baru persetujuannya diperiksa
      const ditolak = persetujuan.tolakLangkah()
      if (ditolak) return ditolak
      s.turns.push({ speaker: 'human', text: body.text, at: '' })
      const dijawab = s.turns.filter((t) => t.speaker === 'human').length
      if (dijawab >= (o.pertanyaan ?? 1)) return data({ question: null, done: true })
      const q = { speaker: 'ai' as const, text: `Pertanyaan ke-${dijawab + 1} dari AI.`, at: '' }
      s.turns.push(q)
      return data({ question: q, done: false })
    }
    if (cocok(req, 'GET /tna/sessions/s1/summary')) return o.summary ?? data(ringkasan())
    if (cocok(req, 'POST /tna/sessions/s1/summary')) {
      terkirim.push({ path: 'summary', body: null })
      const ditolak = persetujuan.tolakLangkah()
      if (ditolak) return ditolak
      s.summaryAt = s.summaryAt ?? '2026-11-20T03:00:00.000Z'
      return data(ringkasan(), 201)
    }
    if (cocok(req, 'POST /tna/sessions/s1/summary/confirm')) {
      terkirim.push({ path: 'confirm', body: req.body })
      const ditolak = persetujuan.tolakLangkah()
      if (ditolak) return ditolak
      if (o.tolakKonfirmasi) return { status: 409, json: { error: { code: 'INVALID_STATE', message: 'Sesi sudah berubah. Muat ulang halaman ini.' } } }
      s.status = 'completed'; s.summaryConfirmedAt = '2026-11-20T03:05:00.000Z'; s.summaryDisputed = (req.body as { accurate?: boolean }).accurate === false
      return data({ status: 'completed', analysis: { status: 'queued' }, summaryState: summaryStateOf(s) }, 202)
    }
    if (cocok(req, 'POST /tna/sessions/s1/restart')) {
      terkirim.push({ path: 'restart', body: null })
      s.status = 'scheduled'; s.summaryAt = null; s.turns = []; s.restartCount += 1
      return data({ status: 'scheduled', restartCount: s.restartCount, restartsLeft: 2 - s.restartCount })
    }
    if (cocok(req, 'POST /tna/sessions/s1/complete')) {
      terkirim.push({ path: 'complete', body: null })
      const ditolak = persetujuan.tolakLangkah()
      if (ditolak) return ditolak
      s.status = 'completed'
      return data({ status: 'completed', analysis: { status: 'queued' } }, 202)
    }
    return undefined
  }
  return { penangan, terkirim, persetujuan }
}
