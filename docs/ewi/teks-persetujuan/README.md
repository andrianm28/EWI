# Teks persetujuan versi 2 dan seterusnya

Folder ini memuat satu berkas JSON untuk tiap versi, misalnya `tna-v2.json`. Teksnya dipasang ke server dari berkas di sini, menurut bagian 3 [panduan operator](../teks-persetujuan.md), jadi folder ini sekaligus arsip isinya. Dokumen pengesahannya, yang memuat hash teksnya, disimpan legal.

- **Versi 1 tidak ada di sini.** Berkasnya ikut migrasi basis data, di `apps/api/migrations/20261225010410-consent-text-drafts/`, dan untuk `dna-pareto` di `apps/api/migrations/20261231000400-teks-persetujuan-dna-pareto/`.
- **Berkas yang sudah terpasang di server mana pun tidak diubah dan tidak dihapus.** Perbaikannya menjadi versi baru.
- **Tiap kalimatnya punya baris di [tabel janji](../janji-persetujuan.md).** `npm test` gagal bila ada yang belum.
- **Teks latihan** (`uji`, `uji-suara`) tidak disimpan di sini, karena tidak dibaca karyawan.

## Catatan pemasangan

Satu baris untuk tiap versi di tiap server, ditulis pada hari teksnya dipasang. Catatan ini dipakai saat basis data dipulihkan dari backup (bagian 5 panduan operator), karena versi yang dipasang setelah backup itu ikut hilang.

| Versi | Hash | Server | Dipasang | Rujukan legal |
| --- | --- | --- | --- | --- |

Belum ada versi yang dipasang dari folder ini.
