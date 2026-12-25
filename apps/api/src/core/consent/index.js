'use strict';
// Kode teks persetujuan yang ditulis di layar, untuk alur AI yang belum memakai katalog (RV-1.4, ADR 0006). Tersisa verifikasi
// tindakan Improvement Needs: teksnya di apps/web/src/screens/b9-ina/ActionVerificationView.vue dan kodenya di
// apps/web/src/api/ina.ts. Draf menunggu legal, pindah ke katalog di RV-3.26.
// Setiap perubahan isi menaikkan versi; versi lama dihapus dari daftar bila karyawan wajib setuju ulang.
const CONSENT_VERSIONS = Object.freeze({
  ina: Object.freeze(['ina-verifikasi-v1.0']),
});

const isAcceptedConsentVersion = (submodule, version) => (CONSENT_VERSIONS[submodule] || []).includes(version);

module.exports = { isAcceptedConsentVersion };
