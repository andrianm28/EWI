// Label tampilan B15. Teks statis mockup (jebakan, prinsip pelaporan) ada di sini, bukan di API (spek bagian 3).
import { EMPTY, formatNumber, formatScore } from '@/ui/format'
import type { ChipTone } from '@/ui/tones'
import type { Application, Confidence, Coverage, Indicator, QueueRow, Retention, Strength, Verdict } from './api'

// POC30 B2 (X-2): status LIM berupa chip terisi; nada dari data mockup (Main.dc.html 1550-1588), tabel spek poc30-pb §3.2
type Tone = ChipTone
export const COVERAGE: Record<Coverage, { text: string; tone: Tone }> = {
  measured: { text: 'Terukur', tone: 'success' }, partial: { text: 'Sebagian', tone: 'review' }, missing: { text: 'Belum ada data', tone: 'neutral' },
}
export const VERDICT: Record<Verdict, { text: string; tone: Tone }> = {
  terkonfirmasi: { text: 'Terkonfirmasi', tone: 'success' }, retensi_turun: { text: 'Retensi turun, perlu penguatan', tone: 'critical' }, belum_diukur: { text: 'Belum diukur', tone: 'neutral' },
}
export const STRENGTH: Record<Strength, { text: string; tone: Tone }> = {
  strong: { text: 'Indikasi kuat', tone: 'success' }, moderate: { text: 'Indikasi sedang', tone: 'review' },
  weak: { text: 'Indikasi lemah', tone: 'review' }, no_data: { text: 'Belum ada data', tone: 'neutral' },
}
export const QUEUE_STATUS: Record<QueueRow['status'], { text: string; tone: Tone }> = {
  none: { text: 'Belum dijadwalkan', tone: 'neutral' }, scheduled: { text: 'Dijadwalkan', tone: 'review' }, done: { text: 'Selesai', tone: 'success' },
}
// Tahap 3: temuan benchmark (mockup Pak Eji, fungsi limFind) dan tingkat keyakinan
export const RETENTION: Record<Retention, { title: string; text: string; tone: Tone }> = {
  retention_drop: { title: 'Hasil belajar tidak bertahan', text: 'Perlu penguatan', tone: 'critical' },
  confirmed: { title: 'Hasil belajar terkonfirmasi', text: 'Terkonfirmasi', tone: 'success' },
  missing: { title: 'Skor post atau wawancara ulang belum ada', text: 'Data belum lengkap', tone: 'neutral' },
}
export const APPLICATION: Record<Application, { title: string; text: string; tone: Tone }> = {
  application_gap: { title: 'Belum diterapkan penuh di pekerjaan', text: 'Cek Improvement Needs', tone: 'review' },
  applied: { title: 'Kemampuan terlihat di kinerja', text: 'Terapan baik', tone: 'success' },
  missing: { title: 'Skor kinerja belum diisi atasan', text: 'Data belum lengkap', tone: 'neutral' },
}
export const CONFIDENCE: Record<Confidence, string> = { low: 'Rendah', medium: 'Sedang', high: 'Tinggi' }
export const WINDOW: Record<NonNullable<QueueRow['window']>, string> = { early: 'Belum waktunya', due: 'Waktunya sekarang', late: 'Lewat jendela 6 pekan' }
export const QUESTIONS = [
  { key: 'businessProblem', label: 'Masalah bisnis' },
  { key: 'desiredBehavior', label: 'Perubahan perilaku yang diinginkan' },
  { key: 'priorityCapabilities', label: 'Kapabilitas yang digeser lebih dulu' },
  { key: 'evidencePlan', label: 'Bukti perubahan' },
  { key: 'existingMetrics', label: 'Metrik bisnis yang sudah ada' },
] as const
export const PITFALLS = 'Jangan hanya mengukur yang mudah dikumpulkan seperti penyelesaian kursus, dan jangan menganggap semua program perlu ROI finansial. Pengukuran disesuaikan dengan ukuran dan pentingnya program.'
export const PRINCIPLE = 'Hubungan belajar dan hasil bukan bukti sebab-akibat otomatis; harga, musim, atau perubahan produk juga memengaruhi. ELGOS menampilkan garis bukti dan faktor lain yang perlu dicek.'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
export const tanggal = (d: string | null) => (d ? `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}` : EMPTY)
export const score = (v: number | null) => formatScore(v)
/** Nilai indikator dengan satuan: "92 mnt", "11%". */
export function withUnit(v: number | null, unit: string | null) {
  if (v === null) return EMPTY
  const n = formatNumber(v)
  if (!unit) return n
  return unit === '%' ? `${n}%` : `${n} ${unit}`
}
export const targetText = (i: Indicator) => (i.target === null ? EMPTY : `${i.direction === 'lower_better' ? '≤' : '≥'} ${withUnit(i.target, i.unit)}`)
/** Tanggal hari ini (YYYY-MM-DD) di Asia/Jakarta, sama dengan todayJakarta di API. */
export const todayJakarta = (now = new Date()) => new Date(now.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10)
