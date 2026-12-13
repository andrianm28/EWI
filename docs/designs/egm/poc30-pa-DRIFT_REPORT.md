# Drift report poc30-pa (egm-drift-report, langkah 6), 30 Nov 2026

Cakupan: `docs/designs/poc30-pa.md` terhadap kode di branch `poc30/pa` (head saat laporan ditulis, lihat -pr.md), plus kontrak
`docs/designs/b2-peran.md` "Menu per peran" yang disentuh A1. Dibaca ulang: `core/rbac/roles.js`, `stores/session.ts`,
`router/index.ts`, `App.vue`, `screens/b6-iv/turns.ts`, `PercakapanWawancara.vue`, `scripts/seed-dev.js`, test terkait.

## poc30-pa.md
- Ditemukan dan diperbaiki sebelum laporan ini: spek A1 menyebut kunci `RouterView` = tampilan + peran aktif; kode akhir
  memperbarui kunci di `router.afterEach` (review diff S1). Spek sudah diperbarui (`f059b1d`).
- Ditemukan dan diperbaiki: spek A5 menyebut upsert jabatan "divisi disamakan"; kode akhir tidak menimpa divisi
  (`SET name = EXCLUDED.name`). Spek sudah diperbarui.
- Tersisa (bukan drift spek, celah sejenis A1 di luar cakupan): `screens/b4-dna/routes.ts` `b4Open` memakai `session.roles`
  (semua peran akun) untuk memilih layar Developmental Needs B4, sehingga sesi aktif `pimpinan` di tampilan Atasan masih
  memilih layar B4 yang memanggil API khusus supervisor. Berkas layar LNA (paket P-C); dicatat di -pr.md sebagai tindak lanjut.
- Selain itu: No drift detected.

## b2-peran.md
- Diperbarui di PR ini: `/me/access.roles` dan `GET /users/:id/roles` urut `ROLE_ORDER` dan membawa `viewDefault`. No drift
  detected setelah pembaruan.
