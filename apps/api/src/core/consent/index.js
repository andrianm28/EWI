'use strict';
// PM-9 A (17 Nov): setiap persetujuan wawancara menyimpan kode versi teks yang disetujui.
// Teks v1.0 (draf, menunggu legal dan Pak Eji paling lambat 24 Nov) ada di dokumen legal & privasi POC ELGOS.
// Teks v1.0 hanya untuk wawancara TNA teks. DNA belum punya teks persetujuan sehingga persetujuan DNA ditolak
// sampai teksnya terbit (wawancara AI DNA di balik flag dna.ai_interview, mati untuk POC, C2).
// B10 tahap 2 (23 Nov, D-8): wawancara Core Competencies memakai draf cca-consent-id-v1.0 (turunan teks TNA v1.0,
// tujuan pemetaan pemahaman visi, misi, dan nilai; bukan penilaian kinerja), menunggu legal.
// B15 tahap 3 (23 Nov): wawancara ulang AI memakai draf lim-consent-id-v1.0 (turunan teks TNA v1.0, tujuan mengukur
// apakah hasil pelatihan masih terpakai untuk menilai dampak program; bukan dasar penilaian kinerja individu), menunggu legal.
// B9 (audit 23 Nov): verifikasi tindakan perbaikan oleh AI memakai draf ina-verifikasi-v1.0 (versi yang sudah dikirim web
// di apps/web/src/api/ina.ts), menunggu legal. Sebelumnya versi apa pun diterima tanpa dicek.
// DN-1 (8 Des): wawancara AI DNA memakai dua kunci terpisah agar `dna` (sesi POC /dna/sessions) tetap tertutup:
// dna_validasi (atasan memvalidasi kamus) dan dna_posisi (karyawan, posisi Basic/Intermediate/Advanced). Draf, menunggu legal.
// Uji ulang UAT (15 Des, persetujuan user): TNA v1.1 = teks v1.0 yang menyebut topik sesuai jenis gap (kompetensi atau
// target kerja OKR/KPI/SLA), bukan selalu KPI. v1.0 dicabut: karyawan setuju ulang dengan teks baru.
// Setiap perubahan isi menaikkan versi; versi lama dihapus dari daftar bila karyawan wajib setuju ulang.
const CONSENT_VERSIONS = Object.freeze({
  tna: Object.freeze(['tna-consent-id-v1.1']),
  dna: Object.freeze([]),
  cca: Object.freeze(['cca-consent-id-v1.0']),
  lim: Object.freeze(['lim-consent-id-v1.0']),
  ina: Object.freeze(['ina-verifikasi-v1.0']),
  dna_validasi: Object.freeze(['dna-validasi-consent-id-v1.0']),
  dna_posisi: Object.freeze(['dna-posisi-consent-id-v1.0']),
  // Kompetensi Pareto (31 Des): wawancara kompetensi utama jabatan. Draf, menunggu legal. Berbeda dari dna_posisi: teks
  // menyebut hasil yang disetujui HR dapat menjadi salah satu dasar rekomendasi promosi, yang tetap diputus atasan dan HR.
  dna_pareto: Object.freeze(['dna-pareto-consent-id-v1.0']),
});

// RV-1.14 (C-8, LEG-3, DK-15): versi teks persetujuan yang mengizinkan hasil wawancara dipakai untuk keputusan promosi.
// lim-consent-id-v1.0 menulis hasil wawancara ulang "tidak dipakai untuk sanksi atau keputusan promosi", jadi daftarnya
// kosong dan bukti promosi tidak memuat hasil itu. Teks final yang mengizinkan (RV-2.3, RV-3.21) cukup ditambah di sini.
const PROMOTION_USE_CONSENT_VERSIONS = Object.freeze({
  lim: Object.freeze([]),
  // Kompetensi Pareto: teks dna-pareto-consent-id-v1.0 menyebut pemakaian untuk promosi, tetapi masih draf menunggu
  // legal, jadi belum masuk daftar ini (aturan di atas: hanya teks final). Ditambah setelah legal mengesahkannya.
  dna_pareto: Object.freeze([]),
});
/** true bila teks persetujuan versi ini mengizinkan hasil wawancara submodul dipakai untuk keputusan promosi. */
const consentPermitsPromotionUse = (submodule, version) => (PROMOTION_USE_CONSENT_VERSIONS[submodule] || []).includes(version);

// B19 (7.1): persetujuan suara terpisah dari persetujuan utama. teks draf hanya untuk demo dan tenant uji; flag voice.realtime
// tetap mati untuk tenant sungguhan sampai teks v1.0 terbit dari legal (Fasha).
// v0.2 (25 Nov): teks menyebut wilayah pemrosesan Google Cloud Mumbai, India (VOICE_LOCATION asia-south1) dan bahwa suara
// tidak diproses Claude di Singapura. v0.1 hanya menulis "tidak dijamin di Indonesia", jadi dicabut (karyawan setuju ulang).
// v0.3 (11 Des, B19b/ADR 0005): Mumbai, atau AS bila Mumbai tidak tersedia (lokasi cadangan). v0.2 dicabut karena hanya
// menyebut Mumbai. Lokasi Vertex yang disebut tiap teks ada di VOICE_CONSENT_LOCATIONS dan dicek saat boot (env.js), jadi
// VOICE_LOCATION di luar cakupan teks gagal boot. Mengubah lokasi = teks PersetujuanTna.vue + versi + daftar ini.
const VOICE_CONSENT_VERSIONS = Object.freeze({
  tna: Object.freeze(['tna-voice-consent-id-v0.3']),
});
const VOICE_CONSENT_LOCATIONS = Object.freeze({
  'tna-voice-consent-id-v0.3': Object.freeze(['asia-south1', 'us-central1']),
});

const latest = (list) => (list && list.length ? list[list.length - 1] : null);
const currentVoiceConsentVersion = (submodule) => latest(VOICE_CONSENT_VERSIONS[submodule]);
const isAcceptedVoiceConsentVersion = (submodule, version) => (VOICE_CONSENT_VERSIONS[submodule] || []).includes(version);
/** B19b: persetujuan suara sesi berlaku bila sudah diberikan dan versinya masih diterima (versi lama = setuju ulang). */
const hasValidVoiceConsent = (submodule, s) => Boolean(s && s.voiceConsentAt && isAcceptedVoiceConsentVersion(submodule, s.voiceConsentVersion));
/** B19b: apakah teks persetujuan suara terbaru submodul menyebut wilayah lokasi Vertex ini. */
const voiceConsentCoversLocation = (submodule, location) => {
  const v = currentVoiceConsentVersion(submodule);
  return Boolean(v && (VOICE_CONSENT_LOCATIONS[v] || []).includes(location));
};

const currentConsentVersion = (submodule) => {
  const list = CONSENT_VERSIONS[submodule] || [];
  return list.length ? list[list.length - 1] : null;
};

const isAcceptedConsentVersion = (submodule, version) => (CONSENT_VERSIONS[submodule] || []).includes(version);

module.exports = { CONSENT_VERSIONS, PROMOTION_USE_CONSENT_VERSIONS, consentPermitsPromotionUse, VOICE_CONSENT_VERSIONS, currentConsentVersion, isAcceptedConsentVersion, currentVoiceConsentVersion, isAcceptedVoiceConsentVersion, voiceConsentCoversLocation, hasValidVoiceConsent, VOICE_CONSENT_LOCATIONS };
