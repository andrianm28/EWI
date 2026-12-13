import type { Turn } from './api'

/**
 * Jumlah giliran pertanyaan AI untuk chip "Pertanyaan n dari batas" (poc30-pa A2, UAT E-12). Satu giliran pertanyaan =
 * rangkaian giliran AI berturut-turut sebelum jawaban karyawan berikutnya, termasuk giliran AI yang disela ("(disela)")
 * di mode suara. Mode teks: AI tidak pernah disela dan selalu berselang dengan jawaban, jadi sama dengan jumlah giliran AI.
 * Hanya untuk tampilan; kuota server tetap menghitung giliran AI yang tidak disela (B19 §6). Angka mentah: pemanggil
 * yang membatasi dengan `min(…, batas)`.
 */
export function questionTurnCount(turns: readonly Pick<Turn, 'speaker'>[]): number {
  let n = 0
  let prev: string | null = null
  for (const t of turns) {
    if (t.speaker === 'ai' && prev !== 'ai') n += 1
    prev = t.speaker
  }
  return n
}
