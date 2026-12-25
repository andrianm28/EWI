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
