// Format angka bersama (paritas P8, R4): locale id-ID, titik pemisah ribuan, desimal koma, dibulatkan ke paling banyak
// dua angka di belakang koma. Skor (target, aktual, gap) memakai skala 0–100 tanpa "%"; persentase sungguhan
// (kesiapan, progres) menambah "%" sendiri. Tanda negatif selalu tanda minus "−" (U+2212), tidak pernah "-0".
const NUMBER = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 })
const MINUS = '−'
/** Glyph nilai kosong yang seragam di semua layar (P9 CD-7): tanda pisah en "–". */
export const EMPTY = '–'

/** Angka dengan koma desimal, mis. 93.4 → "93,4", 1234 → "1.234", -5 → "−5". NaN/Infinity → `empty`. */
export function formatNumber(n: number, empty = EMPTY): string {
  if (!Number.isFinite(n)) return empty
  const text = NUMBER.format(n)
  // -0 dan nilai yang membulat ke 0 (mis. -0,001) tampil "0"
  if (/^-?0$/.test(text)) return '0'
  return text.startsWith('-') ? MINUS + text.slice(1) : text
}

/** Skor 0–100 tanpa satuan; nilai kosong atau bukan angka hingga memakai `empty`. */
export const formatScore = (n: number | null | undefined, empty = EMPTY) => (n === null || n === undefined ? empty : formatNumber(n, empty))

// Intl.ListFormat: Baseline luas sejak 2021; lib TypeScript proyek belum memuat tipenya (ES2021.Intl)
type ListFormatCtor = new (locale: string, o: { type: 'conjunction' }) => { format(items: string[]): string }
const LIST = new (Intl as typeof Intl & { ListFormat: ListFormatCtor }).ListFormat('id', { type: 'conjunction' })
/** Daftar nama dalam satu kalimat, mis. "A dan B" atau "A, B, dan C". */
export const formatList = (items: string[]) => LIST.format(items)

/** Persentase sungguhan (sudah 0–100) dengan "%", mis. 87.5 → "87,5%"; null → `empty`. */
export const formatPercent = (n: number | null | undefined, empty = EMPTY) => (n === null || n === undefined || !Number.isFinite(n) ? empty : `${formatNumber(n)}%`)

/**
 * RV-1.18: isi batang gap pada skala skor tetap 0 sampai 100. Batang penuh = kompetensi terpenuhi, bagian kosong = gap
 * (UAT 23 Des [113:28]). Skala tetap, bukan aktual/target, supaya urutan panjang batang sama dengan urutan gap.
 * `null` berarti belum ada nilai: pemanggil tidak menggambar batang.
 */
export const gapFill = (gap: number | null | undefined): number | null =>
  gap === null || gap === undefined || !Number.isFinite(gap) ? null : Math.min(100, Math.max(0, 100 - gap))

/** Gap bernada merah (aturan `hot` mockup): gap 20 atau lebih. Dipakai batang gap TNA dan Core Competencies. */
export const GAP_CRITICAL = 20

/** Warna batang gap: merah hanya bila gap GAP_CRITICAL atau lebih. */
export const gapTone = (gap: number | null | undefined): 'critical' | 'primary' => (gap != null && gap >= GAP_CRITICAL ? 'critical' : 'primary')
