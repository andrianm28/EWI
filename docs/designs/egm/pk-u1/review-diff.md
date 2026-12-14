# PK-U1 review diff (14 Des 2026)

Diff `origin/claude/project-thread-scbrmb...6140162`. Tiga subagent baru tanpa riwayat percakapan. Triase di spek 10.2.

## mattpocock-skills:code-review — Standards

Tidak ada pelanggaran keras aturan CLAUDE.md 1–7 (tenant di semua query dan join, flag baru default mati, scope
`inScope` sebelum PATCH, tanpa migrasi, teks Indonesia, test merah lalu hijau). Satu pelanggaran glosarium: chip
"Modul Pareto <kode>" untuk modul Library. Bau (penilaian): regex UUID dan normalisasi nama kompetensi diduplikasi,
peta label sumber ketiga, cek flag + `allowedSources` di dua rute, `COMPETENCY_KEY` bernama seperti konstanta, triple
course dengan tiga set nama, `fallback.value` dipakai sebagai "flag menyala" di beberapa tempat, `<template v-if="noModule" />`
kosong, PATCH dengan dua kontrak.

## mattpocock-skills:code-review — Spec

Hampir seluruh bagian 3, 4, 5, 7 terimplementasi dan teruji. Kurang: `related` untuk gap OKR; letak test dan kontrak
adapter beda dengan teks spek. Di luar spek: PATCH `catalogItemId` 403 saat flag mati, `status` ikut ditolak, chip
"Modul Pareto". Tampak salah: 409 `COURSE_ALREADY_SET` lalu tetap `assign`; jalur lama `setPlanCourse` dipakai bila
rekomendasi tanpa id; bentuk respons PATCH baru (`id, status`).

## egm:egm-codebase-details (pemburu bug)

Tidak ada galat SQL atau kebocoran tenant. Temuan: (1, berat) course pilihan HR tidak terpasang bila tanpa penugasan
langsung dan semua rencana sudah ada; (2) fokus jatuh ke body setelah "Pakai course ini"; (3) rekomendasi Moodle
membawa `catalogItemId` lalu 400; (4) `related` gap OKR; (5) pilihan tersembunyi pencarian terkirim; (6) galat katalog
tampil seperti hasil kosong; (7) "Ganti course" tanpa pilihan tercentang; (8) 409 lalu tetap ditugaskan; (9) PATCH
saat flag mati tidak identik. Catatan kecil: tautan vendor bisa diklik saat solusi berjalan.
