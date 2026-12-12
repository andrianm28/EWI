# ADR 0005 · ELGOS meluncurkan course Moodle, bukan EliteMentor

- Status: **Diusulkan** (13 Des 2026; arsitektur disetujui user 12 Des 11.26 WIB; menunggu review Andrian)
- Mengubah sebagian: ADR 0003

EliteMentor adalah Tool LTI **di dalam Moodle**: konteks user dan course-nya berasal dari Moodle. ADR 0003 membuat ELGOS meluncurkan EliteMentor langsung, sehingga EliteMentor membuat organisasi ELGOS tersendiri dengan user dan course salinan, terpisah dari data Moodle yang asli (koreksi user 12 Des 11.18 WIB). Kami memutuskan:

1. ELGOS tetap LTI 1.3 Platform, tetapi tool-nya **course Moodle** lewat fitur bawaan Moodle "Publish as LTI tool" (enrol_lti). Moodle meluncurkan EliteMentor di dalam course seperti biasa. Flag baru `lms.lti`.
2. ELGOS membaca course dan progres kuis dari **API EliteMentor** (OAuth2 client credentials, scope `elgos.read`, organisasi EliteMentor = UUID) dan menerima webhook `learning.progress` bertanda tangan HMAC, sesuai ADR 0001. Sinkron tarik di balik flag `em.api_sync`.
3. Definisi selesai = aturan kuis per modul EliteMentor (semua modul terlihat punya kuis selesai, lulus ≥ 70) (user 12 Des 11.41 WIB). Nilai Moodle lewat AGS hanya data tambahan.
4. Satu organisasi EliteMentor dipetakan ke tepat satu tenant aktif; pemetaan ambigu ditolak di webhook dan sinkron tarik.

## Pilihan yang ditimbang

- **Tetap meluncurkan EliteMentor (ADR 0003)**: konteks Moodle hilang. Ditolak user.
- **LMS di dalam ELGOS**: ditolak (12 Des); Moodle sudah matang dan sudah dipakai klien.
- **ELGOS membaca Moodle WS langsung**: masih keputusan terbuka di spek induk; tidak diambil sekarang (ELGOS tidak memegang token Moodle).

## Konsekuensi

- Kode Platform ADR 0003 dipakai ulang; `lti_tools.target` membedakan `moodle` dan `elitementor`. Penghapusan jalur EliteMentor (`em.lti`) masih keputusan terbuka; sampai itu, bila `lms.lti` menyala tombol EliteMentor rencana disembunyikan dan AGS EliteMentor tidak memajukan rencana.
- Data pribadi baru ke Moodle klien (nama, email, sub acak) dan dari EliteMentor (email, skor kuis) harus dicatat di DPIA/DPA.
- Spek: `docs/designs/em-api-moodle-lti.md`.
