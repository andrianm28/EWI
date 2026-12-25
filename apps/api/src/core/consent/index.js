'use strict';
// Kode teks persetujuan yang ditulis di layar, untuk alur AI yang belum memakai katalog (RV-1.4, ADR 0006). Tersisa verifikasi
// tindakan Improvement Needs: teksnya di apps/web/src/screens/b9-ina/ActionVerificationView.vue dan kodenya di
// apps/web/src/api/ina.ts. Draf menunggu legal, pindah ke katalog di RV-3.26.
// Setiap perubahan isi menaikkan versi; versi lama dihapus dari daftar bila karyawan wajib setuju ulang.
const CONSENT_VERSIONS = Object.freeze({
  ina: Object.freeze(['ina-verifikasi-v1.0']),
});

const isAcceptedConsentVersion = (submodule, version) => (CONSENT_VERSIONS[submodule] || []).includes(version);

// RV-1.14 (C-8, LEG-3, DK-15): versi teks persetujuan yang mengizinkan hasil wawancara dipakai untuk keputusan promosi.
// Teks lim (lim-consent-id-v1.0, dan lim-v1.x di katalog) menulis hasil wawancara ulang "tidak dipakai untuk sanksi atau keputusan
// promosi", jadi daftarnya kosong dan bukti promosi tidak memuat hasil itu. Teks final yang mengizinkan (RV-2.3, RV-3.21) cukup
// ditambah di sini.
const PROMOTION_USE_CONSENT_VERSIONS = Object.freeze({
  lim: Object.freeze([]),
});
/** true bila teks persetujuan versi ini mengizinkan hasil wawancara submodul dipakai untuk keputusan promosi. */
const consentPermitsPromotionUse = (submodule, version) => (PROMOTION_USE_CONSENT_VERSIONS[submodule] || []).includes(version);

module.exports = { isAcceptedConsentVersion, PROMOTION_USE_CONSENT_VERSIONS, consentPermitsPromotionUse };
