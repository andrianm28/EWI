# Zoom out (simplicity and scope), putaran 1

Verdict: niat (a), (c), (d) benar; (b) salah baca MoM, (c) tidak membatasi biaya token, (a) dan (d) terlalu besar.

1. High · (b) memperluas "impor" ke halaman kelola data dan Sahkan kamus. Library/Program tidak punya panel impor lagi (PK-U4); Sahkan kamus adalah aksi HR. Saran: buang (b) atau tanya user; Sahkan tetap HR. File TnaTahapPanel.vue terlewat.
2. High · (c) per karyawan per gap per proyek + MAX_RESTARTS 2 per sesi = sampai 9 run AI per gap, tanpa batas lintas gap. Saran: satu unit hitung (run = sesi dimulai + ulangi) maks 3, atau tulis kasus terburuk sebagai DITERIMA.
3. Medium · pengaturan tenant tna.maxInterviewsPerGap tidak diminta; pakai konstanta di samping MAX_RESTARTS.
4. Medium · (a) berlebih: hr_notified_at tidak dibaca, index prematur, logika penyetuju-dulu tidak perlu (kirim ke semua HR aktif), ringkasan baca-saja menduplikasi blok penyelesaian.
5. Medium · (d) skrip baru padahal PUT /api/admin/flags/:key (core/flags/admin-routes.js) sudah idempoten dan diaudit; cukup runbook.
6. Medium · empat perubahan independen dibundel di minggu uji ulang; pecah atau urutkan (d) → (c) → (a) → (b).
7. Low · paruh kedua action item 3 ("tombol menu untuk halaman yang hanya lewat URL") tidak disebut; sudah ditutup PK-U4.
8. Low · bagian 5 (suara) bukan dari MoM; pindah ke Merge Danger.
9. Low · (a) tanpa flag baru: tulis pengecualian aturan 3 secara eksplisit.
