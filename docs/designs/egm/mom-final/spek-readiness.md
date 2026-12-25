# Implementation readiness + pembaca naif, putaran 1

Verdict: BELUM SIAP (1 Blocker, 12 Major, 7 Nit). Bagian 1 paling siap.

Penanda: status=done ada di server (klien tidak mengirim); tombol LibraryView berbeda dari spek (Minta modul prioritas generik, Minta ke vendor, Kembangkan dengan ELGOS, Buka rancangan modul, tautan req; Tautkan/Lepas course = PATCH); job-roles tenant-admin tidak punya status sah; platform_log tidak ada, preseden INSERT audit_logs di register-lti-tool.js; pola skrip pg Client + search_path.

1. Blocker · Pareto memakai scope RG-3 tenant_admin (sama dengan design 1).
2. Major · ProgramView punya aksi HR (Minta semua modul generik, Kembangkan/Minta ke).
3. Major · daftar tombol LibraryView yang benar + predikat activeView.
4. Major · meta rute b13 bersama; menu server core/rbac/menu.js + roles.test.js.
5. Major · dictionaryApproved/pendingApproval belum didefinisikan; gerbang dna.development; UI JobsView.
6. Major · KelolaDataAdmin selalu ke cfg.
7. Major · ±10 teks "disahkan HR" lain + asersi e2e/regresi.
8. Major · approved_by tidak ada di ACTION_COLS.
9. Major · HR bisa jadi pemilik; aturan email untuk HR pemilik.
10. Major · INTERVIEW_LIMIT vs 200 saat assigned=0; batas tidak dikirim ke layar; teks lewati per alasan.
11. Major · restart() mengosongkan started_at; aturan hitung + matematika token.
12. Major · tidak ada jalur tulis settings; onboarding menimpa objek tna.
13. Major · perintah runbook butuh -p dan docker-entrypoint.sh; NODE_ENV staging.
14. Major · siklus ?lihat tidak didefinisikan; testid ganda.
15–20. Nit: test 6c/e2e ditulis ulang eksplisit; search_path; gerbang dash; chip vs hitungan involves_individual; onboarding sudah bisa set flag; penomoran 1a-4 vs UAT-1a.
Pembaca naif: banyak singkatan proyek (PK-U*, RG-3, D3, T7, etavm2, 5-x, 6c-2) tanpa definisi.
