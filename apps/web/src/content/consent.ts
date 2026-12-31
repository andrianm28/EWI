// PM-9 A (17 Nov): kode versi teks persetujuan wawancara TNA. Harus sama dengan apps/api/src/core/consent.
// v1.1 (15 Des): teks v1.0 yang menyebut topik sesuai jenis gap (lihat PersetujuanTna.vue, b6-iv/topik.ts). Bila isinya berubah, versi dinaikkan
// di sini dan di API sekaligus.
export const TNA_CONSENT_VERSION = 'tna-consent-id-v1.1'

// B10 tahap 2 (D-8): draf teks persetujuan wawancara Core Competencies, menunggu legal. Harus sama dengan API.
export const CCA_CONSENT_VERSION = 'cca-consent-id-v1.0'

// B15 tahap 3: draf teks persetujuan wawancara ulang AI Learning Impact Measurement, menunggu legal. Harus sama dengan API.
export const LIM_CONSENT_VERSION = 'lim-consent-id-v1.0'

// DN-1 (8 Des): draf teks persetujuan wawancara AI Developmental Needs, menunggu legal. Harus sama dengan API
// (core/consent: dna_validasi untuk atasan, dna_posisi untuk karyawan).
export const DNA_VALIDASI_CONSENT_VERSION = 'dna-validasi-consent-id-v1.0'
export const DNA_POSISI_CONSENT_VERSION = 'dna-posisi-consent-id-v1.0'
// Kompetensi Pareto (31 Des): wawancara kompetensi utama jabatan, draf menunggu legal (core/consent dna_pareto)
export const DNA_PARETO_CONSENT_VERSION = 'dna-pareto-consent-id-v1.0'
