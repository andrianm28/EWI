## rv-1-4-persetujuan.md

Dicek setelah review perubahan, terhadap `core/consent-texts/*`, migrasi `20261225010400-consent-texts.js`, `db/app-role.js`, `db/stores.js`, `app.js`, `modules/platform/routes.js`, `PlatformView.vue`, semua test di bagian 6, `CONTEXT.md`, ADR 0006, dan `docs/ewi/teks-persetujuan.md`.

- Drift yang ditemukan dan sudah diselaraskan di spek:
  - `locationFor`, `codeOf`, dan `resolveText` di rancangan menjadi satu fungsi `textsOf` yang memberi semua teks satu versi (3.6, 6.1).
  - Bunyi peringatan nomor yang melompat: `sequence: melompat dari 2 ke 5` (3.6).
  - Test tabel ada di berkas sendiri, `consent-texts-table.test.js` (6.2 butir 9, bagian 7).
  - Organisasi uji memakai stempel acak, bukan waktu (6.2).
  - Rute platform dipasang tanpa syarat, karena router itu hanya dirakit bila katalognya ada (3.6).
  - `textHash` bisa sama untuk dua versi yang teksnya sama persis (3.2).
  - Langkah periksa, pasang, dan pemulihan mengikuti prosedur yang sudah dicoba (3.10).
  - Test yang ditambahkan setelah review perubahan (6.1, 6.2).
- Sisa: tidak ada drift.

## rv-1-4-pr2-layar-persetujuan.md

Dicek setelah ulangan review perubahan, terhadap semua berkas di bagian 7: `core/consent-texts/*`, migrasi `20261225010410-consent-text-drafts.js` dan delapan berkasnya, `db/undo-guard.js`, modul `interviews`, `cca`, `dna`, `lim`, `my`, dan `voice`, `server.js`, `config/env.js`, `TeksPersetujuan.vue`, keempat layar, `topik.ts`, `PanelSuara.vue`, test di bagian 6, dan dokumen di fase 4. Daftar berkas di bagian 7 dicocokkan dua arah dengan `git diff`.

- Drift yang ditemukan dan sudah diselaraskan di spek:
  - `GET /api/tna/findings/non-training` dan `GET …/sessions/:id` disamakan dengan kalimat "siapa melihat apa" (3.4), beserta test-nya (6.2) dan berkasnya (bagian 7). Semula tidak ada di rancangan.
  - Mikrofon mati di semua keadaan karyawan meninggalkan wawancaranya, dan pilihan "Ketik" tidak menunggu izin mikrofon (3.8, 6.3). Rancangan awal hanya menyebut tombol "Tidak sekarang", pilihan "Ketik", dan centang suara.
  - `CONTEXT.md` belum ada di daftar berkas (bagian 7).
  - Bagian 9 disusun ulang menurut pemanggil AI yang ada di kode.
- Drift di dokumen lain: spek B6 A11 menulis bahwa peran selain karyawan mendapat `summaryState`. Sudah disamakan.
- Sisa: tidak ada drift.

## rv-1-4-pr3-setuju-ulang.md

Dicek 26 Des 2026 setelah ulangan review perubahan, terhadap semua berkas di bagian 7: `core/consent-texts/*`, `db/renew-consent.js` dan keempat store, `app.js`, modul `interviews`, `cca`, `dna`, `lim`, dan `voice`, `scripts/run-analysis.js`, `ai/prompts.js`, `TeksPersetujuan.vue`, keempat layar dan `PanelSuara.vue`, test di bagian 6 beserta `pemeriksa-janji.js`, dan dokumen di fase 3 dan 4. Daftar berkas di bagian 7 dicocokkan dua arah dengan `git diff`.

- Drift yang ditemukan dan sudah diselaraskan di spek:
  - `PanelSuara.vue` belum ada di daftar berkas, dan panduan operator masih disebut memuat satu tabel "Mengganti pengaturan AI server". Isinya sekarang empat bagian (bagian 7).
  - Layar Training Needs mengabaikan jawaban server untuk wawancara yang sudah ditinggalkan. Semula tidak ada di rancangan (3.3). Batasnya ditulis di bagian 5.
  - Pemeriksa tabel janji juga menolak nomor kembar, dan menganggap berkas yang memuat kelompok test yang dilewati tidak menjalankan apa pun (3.8).
  - Kalimat tujuan di prompt suara ikut diperbaiki bersama prompt mengetiknya (6.3).
- Drift di dokumen lain: baris "Setuju ulang" di `docs/ewi/privasi-audit-pk15.md` hanya menyebut langkah yang mengirim jawaban ke AI. Langkah yang mengirim hasilnya ke HR juga diperiksa. Sudah disamakan.
- Sisa: tidak ada drift.
