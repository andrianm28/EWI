// P-C C5 (docs/designs/poc30-pc.md 6.5): isi statis halaman "Contoh rekomendasi". Lintas industri dengan kode netral,
// bukan katalog tenant dan bukan data karyawan mana pun (K-P5-6).
export interface ContohKartu { code: string; title: string; level: string; mode: 'Online' | 'Offline'; description: string; where: string }

export const CONTOH: readonly ContohKartu[] = [
  { code: 'CONTOH-1', title: 'Komunikasi dengan pelanggan', level: 'Basic', mode: 'Online', description: 'Menyampaikan informasi dan menangani keluhan dengan jelas dan sopan.', where: 'Online · dipelajari kapan saja' },
  { code: 'CONTOH-2', title: 'Analisis akar masalah', level: 'Intermediate', mode: 'Offline', description: 'Menelusuri penyebab masalah berulang sampai akarnya.', where: 'Workshop offline · jadwal dan lokasi dari HR' },
  { code: 'CONTOH-3', title: 'Perencanaan dan prioritas kerja', level: 'Intermediate', mode: 'Online', description: 'Menyusun prioritas mingguan dan mengelola tenggat.', where: 'Online · dipelajari kapan saja' },
]
