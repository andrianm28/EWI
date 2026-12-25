// RV-1.4: teks persetujuan yang datang bersama jawaban sesi di langkah persetujuan. Isinya dari katalog di server.
// Spek: docs/designs/rv-1-4-pr2-layar-persetujuan.md 3.4 dan 3.8.
export type ConsentBlock =
  | { type: 'heading' | 'subheading' | 'paragraph' | 'ai_location'; text: string }
  | { type: 'list'; items: string[] }

export interface ConsentText {
  /** Kode teks yang dibaca karyawan, misalnya `tna-v1.1`. Kode inilah yang dikirim saat setuju. */
  code: string
  kind: string
  /** Potongan di antara dua `**` dicetak tebal; selebihnya teks biasa. */
  blocks: ConsentBlock[]
  /** Pernyataan di samping kotak centang. */
  statement: string
  textHash: string
}

/** Persetujuan di jawaban sesi. Hanya ada selama karyawan yang diwawancarai diminta setuju. */
export interface SessionConsent {
  /** null = belum ada teks yang berlaku. */
  consentText?: ConsentText | null
  /** Teks yang disetujui karyawan tidak berlaku lagi, jadi ia diminta setuju ulang. Bisa juga di wawancara yang sudah selesai. */
  reconsent?: boolean
}
