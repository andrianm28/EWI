# Comprehension Report: PK-U6 Tinjauan HR per karyawan

Reviewer: egm-comprehension (subagent baru, hanya membaca spek). Disalin oleh thread karena persona read-only.

## What this proposes
Layar tinjauan HR per gap (`TinjauanView.vue`, rute `review`) mendapat flag baru `tna.review_per_employee` (default mati). Flag menyala: pemilih karyawan di atas tiga kartu (≥2 karyawan: select native "nama · status" + tombol "Berikutnya"; 1 karyawan: teks nama; 0: tidak ada). Ketiga kartu disaring lokal ke karyawan terpilih, termasuk aksi "Tugaskan di EliteMentor" dan "Buat tindakan di Improvement Needs". Karyawan terpilih di query `userId`. Tabel detail gap mendapat tautan "Tinjau" per karyawan. Tanpa API/migrasi baru.

## How the existing system works, per this document
HR membuka tinjauan dari detail gap; dua panggilan (`GET /tna/review?status=all&<gap>`, `GET /tna/review/solutions?<gap>`) memuat semua temuan gap dalam satu daftar tanpa nama (keputusan 24 Nov). Satu kartu solusi pelatihan dan satu kartu perbaikan menjalankan `runTraining()`/`handoff()` atas semua karyawan sekaligus. Antrean lintas karyawan `/m/tna/review` dan ekspor CSV per gap tidak berubah.

## Findings
- **F1 (Major)** "gap" tidak didefinisikan, begitu pula hubungan karyawan–gap.
- **F2 (Major)** status temuan (draf, diputus, ditahan, ditolak, rencana, diteruskan, `current(f)`, `inaEnabled`) tidak didefinisikan; karyawan yang semua temuannya ditahan menjadi "Selesai" — disengaja?; cakupan "(hanya bila inaEnabled)" ambigu.
- **F3 (Major)** daftar yang disaring ditulis sebagai identifier kode; efek samping "konfirmasi saran AI" saat Tugaskan tidak dijelaskan.
- **F4 (Major)** aturan "Berikutnya" (urutan, putar balik, karyawan saat ini, kapan hilang) tidak konsisten antara baris 37 dan 59; test 6 hanya menguji "semua selesai".
- **F5–F11 (Nit)** EliteMentor/Improvement Needs/TNA/B7 tidak dijelaskan; "keputusan user 24 Nov"/PO-6 tanpa tautan; `tna.review_workspace`, thread infra, aturan 11 Des tanpa tautan; riset UI ringkas & modern-web-guidance tanpa tautan; `catalog.match`/"puluhan baris" kabur; fixture hanya disebut jumlah; simulasi wawancara dan syarat CONTEXT.md bersyarat.
