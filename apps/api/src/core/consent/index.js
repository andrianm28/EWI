'use strict';
// Kode teks persetujuan yang ditulis di layar, untuk alur AI yang belum memakai katalog (RV-1.4, ADR 0006). Tersisa verifikasi
// tindakan Improvement Needs: teksnya di apps/web/src/screens/b9-ina/ActionVerificationView.vue dan kodenya di
// apps/web/src/api/ina.ts. Draf menunggu legal, pindah ke katalog di RV-3.26.
// Setiap perubahan isi menaikkan versi; versi lama dihapus dari daftar bila karyawan wajib setuju ulang.
const CONSENT_VERSIONS = Object.freeze({
  ina: Object.freeze(['ina-verifikasi-v1.0']),
});

const isAcceptedConsentVersion = (submodule, version) => (CONSENT_VERSIONS[submodule] || []).includes(version);

// RV-1.14 (C-8, LEG-3, DK-15): kode teks persetujuan yang mengizinkan hasil wawancara dipakai untuk keputusan promosi.
// Teks lim (lim-consent-id-v1.0, dan lim-v1.x di katalog) menulis hasil wawancara ulang "tidak dipakai untuk sanksi atau keputusan
// promosi", jadi daftarnya kosong dan bukti promosi tidak memuat hasil itu. Bila teks final mengizinkannya (RV-2.3, RV-3.21),
// daftarkan setiap kodenya di sini, satu per kalimat lokasi AI, misalnya lim-v2.1 dan lim-v2.2.
const PROMOTION_USE_CONSENT_VERSIONS = Object.freeze({
  lim: Object.freeze([]),
  // Teks dna-pareto-v1 (katalog) menulis bahwa hasil yang disetujui HR dapat menjadi salah satu dasar rekomendasi promosi, tetapi
  // masih draf menunggu legal, jadi daftarnya kosong (hanya teks final). Kode dna-pareto-v1.1 dan seterusnya ditambah setelah disahkan.
  'dna-pareto': Object.freeze([]),
});
/** true bila teks persetujuan versi ini mengizinkan hasil wawancara submodul dipakai untuk keputusan promosi. */
const consentPermitsPromotionUse = (submodule, version) => (PROMOTION_USE_CONSENT_VERSIONS[submodule] || []).includes(version);

module.exports = { isAcceptedConsentVersion, PROMOTION_USE_CONSENT_VERSIONS, consentPermitsPromotionUse };
