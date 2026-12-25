## pk-u6-tinjauan-per-karyawan.md
Dicek ulang setelah perbaikan review diff (head kerja 14 Des), terhadap `TinjauanView.vue`, `per-karyawan.ts`, `TnaGapView.vue`, `flags/index.js`, `CONTEXT.md`, `b7-tinjauan-per-karyawan.spec.ts`.
- Drift yang ditemukan dan sudah diselaraskan di spek: "salinan" → turunkan ulang dari `userId` (4.2); tanda tangan `cardState(scoped, solutions)` + `unconfirmedOf` (8); fokus/pengumuman juga untuk "Semua karyawan" (4.2, 4.4); dua perubahan saat flag mati (3); istilah ditambahkan ke `CONTEXT.md`.
- Sisa: tidak ada drift. Pengecualian yang tercatat sebagai `[⏳ DITERIMA]` di spek: tanpa e2e untuk 409/orang hilang/ganti gap; kartu perbaikan memakai logika setara, bukan `cardState` langsung.
