# PK-U1 review spek oleh ikan mas (14 Des 2026)

Spek yang direview: `docs/designs/pk-u1-katalog-rencana-belajar.md` commit b9d66de. Dua subagent baru, input hanya
path spek, kode yang dirujuk, `CLAUDE.md`, analisa UAT U-18 dan transkrip 2:29–2:33. Ringkasan laporan (teks asli
Inggris, dipadatkan); triase di spek bagian 10.1.

## egm:egm-design (empat lensa)

Vonis: arah benar dan di balik flag; empat temuan berat harus selesai sebelum membangun.

1. Tinggi. Pencocokan lewat ID kompetensi, padahal Library dan Pareto memakai nama dinormalisasi
   (`li-stores.js:44-46`, `li/domain.js:62`); Paket DACUM menautkan modul ke kompetensi satu jabatan (`dacum/apply.js:52-54`).
2. Tinggi (privasi). CSV gap berisi ID, nama, email karyawan (`review-workspace.js:24`) tetapi teks menyarankan untuk vendor.
3. Tinggi. "Ambil dari modul Pareto" menampilkan seluruh katalog; "Pareto" di Library berarti modul prioritas.
4. Tinggi. Course pilihan dipasang lewat PATCH tanpa validasi server (`tna/index.js:376-382`).
5. Sedang. Keadaan kartu belum lengkap (allPlanned, saran belum dikonfirmasi, assignAvailable).
6. Sedang. Tombol unduh juga menulis; gagal sebagian tidak diatur.
7. Sedang. `vendor.enabled` hanya cek flag, rute LI butuh entitlement (`core/entitlement/guard.js:14-18`).
8. Sedang. Letak `viaModules` tidak jelas; `programTier` tidak dibawa adapter (`integrations/catalog/index.js:29,57`).
9. Sedang. `rematchNeedsModule` tidak memakai jalur modul (`lna-stores.js:1472-1489`).
10. Sedang. Duplikasi `/api/li/catalog`.
11. Sedang. Tanpa kriteria keberhasilan di data UAT.
12. Rendah. Gap OKR: satu course untuk semua rencana.
13. Rendah. Banyak modul terkait → tautan kehilangan konteks.
14. Rendah. Query berulang per temuan.
15. Rendah. `POST /findings/:id/plan` bukan di router tinjauan.

## egm:egm-implementation-readiness

Vonis: belum siap (1 Blocker, 7 Major). Klaim kode lain terverifikasi benar (NEEDS_MODULE, ALREADY_ASSIGNED,
COURSE_NOT_IN_TARGET, `/lib?modul=`, `setPlanCourse`, UiDialog).

1. Blocker. `requireFlag` memberi 403 `FEATURE_DISABLED`, bukan 404 (`core/flags/index.js:125-133`).
2. Major. `vendor.enabled` harus `submoduleActive` (entitlement full_suite + flag).
3. Major. Klaim `programTier` salah; `tier` tidak pernah dikirim.
4. Major. Jalur modul memakai `targets` (moodle juga) padahal penugasan EM menolak course Moodle.
5. Major. Rencana tanpa course tidak pernah mendapat rekomendasi (`review-workspace.js:155`).
6. Major. PATCH memercayai course dari klien.
7. Major. Balapan: pilihan HR menimpa course yang baru diisi.
8. Major. Urutan unduh saat gagal sebagian.
9. Major. Istilah "Modul Pareto" ambigu.
10. Major. Bagian 4 salah menyebut semua di router tinjauan.
11. Nit. Kompetensi pensiun.
12. Nit. Rincian SQL (DISTINCT, count tanpa batas).
13. Nit. Keadaan sebagian rencana punya course.
14. Major. Rencana test kurang dan wiring katalog sungguhan di test.
15. Nit. Keputusan audit `/review/catalog`.
