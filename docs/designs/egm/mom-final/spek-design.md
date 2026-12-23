# Design critic, putaran 1

High
1. Library/Program di tampilan Admin: loadPareto memakai scopeFor (RG-3) → tenant_admin hanya datanya sendiri; prioritas Pareto kosong/salah. Klaim "tanpa data karyawan" keliru. Opsi A: lewati Pareto untuk tenant_admin + catatan; opsi B: keputusan pengecualian RG-3.
2. Batas wawancara bisa diakali: restart() mengosongkan started_at; sesi diulang lalu dibatalkan tidak terhitung. 3 sesi × (1+2 ulangi) = 9 run. Hitung run secara tahan lama; tentukan unit dengan user; tambah test.
3. Sahkan kamus di Admin bisa mengunci tester HR tanpa tenant_admin (setView mengganti peran aktif API); tombol JobsView perlu gerbang dna.development + submodul.
4. Runbook langkah 3 gagal: kontainer api staging NODE_ENV=production; skrip harus lewat flags.setTenantFlag dan selalu audit.

Medium
5. Ringkasan baca-saja memaksa buka ulang yang menghapus laporan pemilik; sediakan tautan sekunder "Ubah tindakan" (PATCH tanpa status mempertahankan penyelesaian).
6. Aturan flag (CLAUDE.md 3) untuk (a) dan (c) tidak dibahas.
7. Penerima email: approved_by NULL untuk baris lama; penyelesai bisa ikut menerima; "sudah dilihat" dibagi semua HR.
8. Tombol aksi Program & Course di Admin tidak ditangani.
9. Migrasi tanpa SET search_path; backfill membuat 6c-2 di staging butuh penyelesaian baru sesudah deploy.
10. Bawaan VOICE_LOCATION kode memuat us-central1; env tanpa variabel itu mengaktifkan transfer AS diam-diam.

Low
11. completedForHr ikut gerbang dash && MANAGE && wf. 12. ?status=done sudah ada di server. 13. markHrNotified tanpa syarat; kirim email paralel/setelah respons. 14. Menu server core/rbac/menu.js juga memuat lib/prog. 15. Test: completion-seen lintas tenant 404, non-HR 403, siklus ?lihat. 16. Identitas gap OKR memuat metricType. 17. Pengaturan read-only, tidak ada jalur ubah. 18. Action item 3 paruh kedua. 19. Nama penyelesai di email perlu alasan.
