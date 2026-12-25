'use strict';
// Data acuan TNA v1: matriks DACUM kecil + skor learner + kinerja, dengan nilai harapan yang DIHITUNG TANGAN
// (bukan disalin dari keluaran kode). Spek: docs/designs/uji-tna-brd.md bagian 3. Ubah data = hitung ulang
// tabel di spek dan objek HARAPAN di bawah, jangan menjalankan engine lalu menyalin hasilnya.
//
// Bentuk data mengikuti template impor ELGOS (kamus DACUM, hasil DNA, kinerja), jadi uji integrasi memakai
// jalur impor yang sama dengan HR. Kolom `tahap` (POIME) belum ada di kamus ELGOS: hanya dipakai uji tertunda
// Competency Lag per tahap (BRD TNA butir 4, belum dibangun).

const JOB_ROLE = 'Service Delivery L1';
const PERIOD = '2026-11';

/** Matriks DACUM (kamus kompetensi jabatan). `disahkan: false` = belum disetujui HR, tidak boleh jadi target. */
const KOMPETENSI = Object.freeze([
  { kode: 'ST-A1', nama: 'Klasifikasi prioritas insiden', skorMinimal: 3, kepentingan: 4, tahap: 'Plan', disahkan: true },
  { kode: 'ST-B3', nama: 'Koordinasi shift', skorMinimal: 3, kepentingan: 2, tahap: 'Organize', disahkan: true },
  { kode: 'ST-A2', nama: 'Eskalasi insiden P2 sesuai SOP', skorMinimal: 3, kepentingan: 5, tahap: 'Implement', disahkan: true },
  { kode: 'ST-B2', nama: 'Pemantauan antrean tiket', skorMinimal: 2, kepentingan: 3, tahap: 'Monitor', disahkan: true },
  { kode: 'ST-B1', nama: 'Analisis akar masalah (5 Whys)', skorMinimal: 3, kepentingan: 5, tahap: 'Evaluate', disahkan: true },
  { kode: 'ST-X9', nama: 'Kompetensi draf belum disahkan', skorMinimal: 3, kepentingan: 1, tahap: 'Plan', disahkan: false },
]);

/** Karyawan. Atasan tidak punya jabatan L1 (tanpa kompetensi), jadi tidak ikut dihitung. */
const KARYAWAN = Object.freeze([
  { id: 'L1-01', atasan: 'SPV-A' }, { id: 'L1-02', atasan: 'SPV-A' }, { id: 'L1-03', atasan: 'SPV-A' }, { id: 'L1-04', atasan: 'SPV-A' },
  { id: 'L1-05', atasan: 'SPV-B' },
  { id: 'L1-06', atasan: 'SPV-B' }, // belum pernah dinilai: masuk peopleTotal, tidak masuk assessed
]);

/**
 * Hasil asesmen [karyawan, kode, skor, tanggal]. Dua baris lama (2026-10-01) sengaja lebih rendah/tinggi dari
 * skor terbaru dan ditulis SESUDAH baris terbaru, supaya implementasi "baris terakhir menang" gagal; engine harus
 * memilih menurut tanggal asesmen. L1-03 tidak dinilai pada ST-B3.
 */
const ASESMEN = Object.freeze([
  ['L1-01', 'ST-A1', 3, '2026-11-10'], ['L1-01', 'ST-A2', 2, '2026-11-10'], ['L1-01', 'ST-A2', 0, '2026-10-01'],
  ['L1-01', 'ST-B1', 1, '2026-11-10'], ['L1-01', 'ST-B2', 2, '2026-11-10'], ['L1-01', 'ST-B3', 3, '2026-11-10'],
  ['L1-02', 'ST-A1', 2, '2026-11-10'], ['L1-02', 'ST-A1', 4, '2026-10-01'], ['L1-02', 'ST-A2', 2, '2026-11-10'],
  ['L1-02', 'ST-B1', 1, '2026-11-10'], ['L1-02', 'ST-B2', 3, '2026-11-10'], ['L1-02', 'ST-B3', 3, '2026-11-10'],
  ['L1-03', 'ST-A1', 3, '2026-11-10'], ['L1-03', 'ST-A2', 1, '2026-11-10'], ['L1-03', 'ST-B1', 2, '2026-11-10'],
  ['L1-03', 'ST-B2', 2, '2026-11-10'],
  ['L1-04', 'ST-A1', 4, '2026-11-10'], ['L1-04', 'ST-A2', 3, '2026-11-10'], ['L1-04', 'ST-B1', 1, '2026-11-10'],
  ['L1-04', 'ST-B2', 1, '2026-11-10'], ['L1-04', 'ST-B3', 3, '2026-11-10'],
  ['L1-05', 'ST-A1', 2, '2026-11-10'], ['L1-05', 'ST-A2', 1, '2026-11-10'], ['L1-05', 'ST-B1', 2, '2026-11-10'],
  ['L1-05', 'ST-B2', 2, '2026-11-10'], ['L1-05', 'ST-B3', 2, '2026-11-10'],
  ['L1-01', 'ST-X9', 0, '2026-11-10'], // kompetensi belum disahkan: harus diabaikan
]);

/** Data kinerja periode PERIOD [karyawan, jenis, nama, tipe, target, realisasi, arah, satuan]. */
const KINERJA = Object.freeze([
  ['L1-01', 'sla', 'Waktu eskalasi P2', 'angka', 30, 45, 'lower', 'menit'],
  ['L1-02', 'sla', 'Waktu eskalasi P2', 'angka', 30, 25, 'lower', 'menit'],
  ['L1-03', 'sla', 'Waktu eskalasi P2', 'angka', 30, 40, 'lower', 'menit'],
  ['L1-04', 'sla', 'Waktu eskalasi P2', 'angka', 30, 28, 'lower', 'menit'],
  ['L1-05', 'sla', 'Waktu eskalasi P2', 'angka', 30, 35, 'lower', 'menit'],
  ['L1-01', 'kpi', 'Laporan pasca-insiden tepat waktu', 'persen', 95, 80, 'higher', '%'],
  ['L1-02', 'kpi', 'Laporan pasca-insiden tepat waktu', 'persen', 95, 100, 'higher', '%'],
  ['L1-04', 'kpi', 'Laporan pasca-insiden tepat waktu', 'persen', 95, 95, 'higher', '%'], // sama persis = tercapai
  ['L1-05', 'kpi', 'Laporan pasca-insiden tepat waktu', 'persen', 95, 90, 'higher', '%'],
  ['L1-01', 'kpi', 'CSAT', 'persen', 90, 95, 'higher', '%'], // semua tercapai: tidak boleh muncul sebagai gap
  ['L1-02', 'kpi', 'CSAT', 'persen', 90, 92, 'higher', '%'],
]);

/** Periode lama: tidak boleh ikut dihitung saat papan memakai periode terbaru (default). */
const PERIOD_LAMA = '2026-10';
const KINERJA_LAMA = Object.freeze([
  ['L1-02', 'sla', 'Waktu eskalasi P2', 'angka', 30, 60, 'lower', 'menit'],
  ['L1-04', 'sla', 'Waktu eskalasi P2', 'angka', 30, 55, 'lower', 'menit'],
]);

/**
 * Temuan training yang sudah disetujui HR [karyawan, kode kompetensi, target kinerja yang meleset] untuk UJI-TNA-11.
 * Target dan realisasinya dibaca dari KINERJA; null = temuan dari gap asesmen, tanpa target kinerja.
 */
const TEMUAN = Object.freeze([
  ['L1-01', 'ST-A2', 'Waktu eskalasi P2'], ['L1-03', 'ST-A2', 'Waktu eskalasi P2'], ['L1-05', 'ST-A2', 'Waktu eskalasi P2'],
  ['L1-01', 'ST-B1', 'Laporan pasca-insiden tepat waktu'], ['L1-05', 'ST-B1', 'Laporan pasca-insiden tepat waktu'],
  ['L1-02', 'ST-A1', null], ['L1-05', 'ST-A1', null], ['L1-05', 'ST-B3', null],
]);

/**
 * Nilai harapan, dihitung tangan di docs/designs/uji-tna-brd.md tabel 3.3-3.7. Skala skor 0-4; persen = skor/4*100
 * dibulatkan. Pareto: urut gap menurun, kontribusi kumulatif = jumlah gap s.d. baris itu / total gap, 2 desimal.
 */
const HARAPAN = Object.freeze({
  // Cakupan HR: semua karyawan L1 (6 orang)
  hrKompetensi: [
    { code: 'ST-B1', target: 3, actual: 1.4, gap: 1.6, targetPct: 75, actualPct: 35, gapPct: 40, assessed: 5, peopleWithGap: 5, peopleTotal: 6, cumulativeShare: 0.49 },
    { code: 'ST-A2', target: 3, actual: 1.8, gap: 1.2, targetPct: 75, actualPct: 45, gapPct: 30, assessed: 5, peopleWithGap: 4, peopleTotal: 6, cumulativeShare: 0.86 },
    { code: 'ST-B3', target: 3, actual: 2.75, gap: 0.25, targetPct: 75, actualPct: 69, gapPct: 6, assessed: 4, peopleWithGap: 1, peopleTotal: 6, cumulativeShare: 0.94 },
    { code: 'ST-A1', target: 3, actual: 2.8, gap: 0.2, targetPct: 75, actualPct: 70, gapPct: 5, assessed: 5, peopleWithGap: 2, peopleTotal: 6, cumulativeShare: 1 },
    { code: 'ST-B2', target: 2, actual: 2, gap: 0, targetPct: 50, actualPct: 50, gapPct: 0, assessed: 5, peopleWithGap: 1, peopleTotal: 6, cumulativeShare: null },
  ],
  // Cakupan atasan SPV-A: hanya L1-01..L1-04 (4 orang). Baris gap 0 diurutkan menurut nama (locale id).
  spvAKompetensi: [
    { code: 'ST-B1', target: 3, actual: 1.25, gap: 1.75, actualPct: 31, gapPct: 44, assessed: 4, peopleWithGap: 4, peopleTotal: 4, cumulativeShare: 0.64 },
    { code: 'ST-A2', target: 3, actual: 2, gap: 1, actualPct: 50, gapPct: 25, assessed: 4, peopleWithGap: 3, peopleTotal: 4, cumulativeShare: 1 },
    { code: 'ST-A1', target: 3, actual: 3, gap: 0, actualPct: 75, gapPct: 0, assessed: 4, peopleWithGap: 1, peopleTotal: 4, cumulativeShare: null },
    { code: 'ST-B3', target: 3, actual: 3, gap: 0, actualPct: 75, gapPct: 0, assessed: 3, peopleWithGap: 0, peopleTotal: 4, cumulativeShare: null },
    { code: 'ST-B2', target: 2, actual: 2, gap: 0, actualPct: 50, gapPct: 0, assessed: 4, peopleWithGap: 1, peopleTotal: 4, cumulativeShare: null },
  ],
  hrOkr: [
    { name: 'Waktu eskalasi P2', target: 30, actual: 34.6, diff: 4.6, peopleMissed: 3, peopleTotal: 5 },
    { name: 'Laporan pasca-insiden tepat waktu', target: 95, actual: 91.25, diff: -3.75, peopleMissed: 2, peopleTotal: 4 },
  ],
  spvAOkr: [
    { name: 'Waktu eskalasi P2', target: 30, actual: 34.5, diff: 4.5, peopleMissed: 2, peopleTotal: 4 },
    { name: 'Laporan pasca-insiden tepat waktu', target: 95, actual: 91.67, diff: -3.33, peopleMissed: 1, peopleTotal: 3 },
  ],
  // Kartu Ringkasan HR: 4 gap kompetensi + 2 gap OKR; top4Share = kumulatif baris ke-4 = 1
  hrRingkasan: { competencyGaps: 4, okrGaps: 2, totalGaps: 6, interviewed: 0, top4Share: 1 },
  unapprovedCompetencies: 1,
  // Prioritas kebutuhan training (BT-30, UJI-TNA-11), tabel 3.7: besar meleset x jumlah orang x kepentingan, total skor 8,55
  prioritas: [
    { code: 'ST-A2', people: 3, score: 5, share: 0.58, cumulativeShare: 0.58 },
    { code: 'ST-A1', people: 2, score: 2, share: 0.23, cumulativeShare: 0.82 },
    { code: 'ST-B1', people: 2, score: 1.05, share: 0.12, cumulativeShare: 0.94 },
    { code: 'ST-B3', people: 1, score: 0.5, share: 0.06, cumulativeShare: 1 },
  ],

  // --- Harapan BRD yang BELUM dibangun (uji tertunda) ---
  // Usulan BRD butir 4 (BT-8): Competency Lag per tahap POIME (× Job Function). Di data ini satu kompetensi per tahap,
  // jadi lag tahap = gap kompetensinya; aturan agregasi beberapa task/kompetensi per tahap belum diputuskan (spek 8). Tahap gap terbesar tim = Evaluate (AC TNA, BT-4).
  lagPerTahapHr: { Plan: 0.2, Organize: 0.25, Implement: 1.2, Monitor: 0, Evaluate: 1.6 },
  tahapGapTerbesarHr: 'Evaluate',
  // Tahap gap terbesar per learner (selisih skorMinimal - skor, 0 bila memenuhi). Data dibuat tanpa seri supaya
  // aturan seri tidak ikut diuji sebelum diputuskan. Dipakai pembanding rescoring ETA (AC ≥85%).
  tahapGapTerbesarPerLearner: { 'L1-01': 'Evaluate', 'L1-02': 'Evaluate', 'L1-03': 'Implement', 'L1-04': 'Evaluate', 'L1-05': 'Implement' },
  // Usulan BRD butir 6 (BT-3 + BT-10): Curriculum Mismatch. Katalog hanya punya materi untuk ST-A2 dan ST-B3, jadi gap tanpa
  // materi = ST-B1 dan ST-A1 (dilaporkan ke HR sebagai kebutuhan materi baru).
  katalogKode: ['ST-A2', 'ST-B3'],
  curriculumMismatch: ['ST-B1', 'ST-A1'],
});

module.exports = { JOB_ROLE, PERIOD, PERIOD_LAMA, KOMPETENSI, KARYAWAN, ASESMEN, KINERJA, KINERJA_LAMA, TEMUAN, HARAPAN };
