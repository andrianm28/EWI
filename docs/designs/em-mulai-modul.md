# EliteMentor: mendarat di modul tugas dan mentor mulai mengajar (sisi ELGOS)

Status: draf 25 Des 2026. Spek utama ada di `elitery/lti-dashboard-backend` `docs/designs/elgos-mulai-modul.md` (branch `claude/project-thread-zxhi81`). Bagian ini hanya mencatat perubahan di ELGOS.

## Perubahan

- Flag baru `em.module_start` (default mati, aturan 3 CLAUDE.md; butuh `em.lti`). Bila menyala untuk tenant, `apps/api/src/modules/lti/index.js` `authorize` meneruskan `moduleStart` ke `buildIdToken`.
- `apps/api/src/modules/lti/domain.js` `buildIdToken`: launch **online** dengan `moduleStart` menambah `custom.em_start = 'next_module'`. EliteMentor lalu mendaratkan karyawan di modul berikutnya yang belum ia kuasai (nilai kuis terbaik < 70) dan mentor membuka pelajaran tanpa menunggu karyawan mengetik. Bila karyawan sudah punya percakapan di modul itu, percakapan itu yang dibuka.
- Launch **offline** (ujian dengan check-in) tidak berubah.
- Tidak ada migrasi, env, atau perubahan layar. Menyalakan flag untuk tenant cukup lewat konsol Admin Platform (atau SQL `feature_flags` yang tercatat audit, seperti flag lain di staging). EliteMentor versi lama mengabaikan klaim yang tidak dikenalnya, jadi urutan deploy kedua sisi bebas.

## Aturan selesai

Tidak berubah: item rencana belajar = satu course EliteMentor; selesai bila semua modul terlihat punya kuis dan rata-rata nilai terbaik ≥ 70 (keputusan user 12 Des, `PASSING_SCORE`).

## Di luar cakupan (keputusan lanjutan)

Mengirim `custom.em_module` (modul tertentu per item katalog). Butuh kolom katalog baru (`lna_catalog_items`) dan keputusan apakah tugas ELGOS per course atau per modul. EliteMentor sudah menerimanya (spek utama §3.1, §3.5).

## Jalur Moodle (`lms.lti`, PR #83)

Tidak ada kode ELGOS. Admin Moodle mengisi Custom parameters aktivitas EliteMentor dengan `em_start=next_module`.

## Test

- Unit `tests/unit/lti-domain.test.js`: `moduleStart` online memuat `custom.em_start = 'next_module'`; tanpa `moduleStart` dan offline tidak.
- Integrasi `tests/integration/lti.test.js`: id_token memuat `em_start` hanya saat flag `em.module_start` menyala.

## Triase review egm

Spek bersama ditinjau di repo EliteMentor (`docs/designs/elgos-mulai-modul.md` §8). Temuan M3 (fitur baru tanpa flag melanggar aturan 3) diperbaiki dengan flag `em.module_start`.
