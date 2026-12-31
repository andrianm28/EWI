# RV-1.32 Tampilan modul Pareto di Development Needs

Sumber: MoM UAT 23 Des butir 7, rencana perbaikan 25 Des paket RV-1.32. Dibangun di atas PR #108
(`docs/designs/pareto-wawancara-kompetensi.md`, API §6.1 `GET /dna/job-roles/:id/pareto`).

## Perilaku

- Flag `dna.pareto` (dari PR #108; mati di tahap-ukur, menyala di uji-ulang). Tidak ada flag baru.
- Tab "Kebutuhan pengembangan pegawai": bila flag menyala dan daftar Pareto jabatan terisi, kartu rencana pegawai
  membuka bagian **Modul Pareto** lebih dulu: "n dari N modul Pareto terpenuhi, m belum dinilai", lalu daftar modul
  Pareto urut peringkat dengan chip status (Tercapai, Perlu dikembangkan, Belum dinilai) dan skor/target. Modul yang di
  kurikulum "Belum dibuka" (status `locked`, tingkat di atas tahap karyawan) ditulis "Perlu dikembangkan" di bagian ini,
  karena Penugasan modul Pareto (PR #108) tidak menunggu urutan tingkat (review gabungan 31 Des). Kurikulum lengkap
  tetap menulis "Belum dibuka".
- Kurikulum lengkap (kartu Basic, Intermediate, Advanced) disembunyikan dan dibuka lewat satu tombol
  "Tampilkan kurikulum lengkap" (`aria-expanded`, `aria-controls`) di halaman yang sama.
- Kolom tabel "Modul tercapai" menjadi "Kompetensi terpenuhi (yang dinilai)" bila tampilan Pareto aktif, supaya
  "4 / 6" tidak dibaca sebagai modul Pareto. Tanpa daftar Pareto, label mockup tetap.
- Hitungan dibuat di layar dari modul rencana yang sudah ada (`tiers[].modules[]`): terpenuhi = status `met`;
  belum dinilai = modul tanpa skor. Kompetensi Pareto yang tidak ada di rencana (mis. pensiun sesudah daftar disimpan)
  dihitung dan ditulis terpisah: "Tidak ada di rencana" (review egm).
- Daftar Pareto tidak ditulis di kode (PE-14 / KP-17 f belum disahkan). Dimuat saat flag, jabatan, atau tab berubah
  (hak akses bisa tiba sesudah layar dipasang).
- Daftar kosong, flag mati, atau API menolak: layar sama seperti sebelumnya, tanpa galat halaman. Kurikulum lengkap
  tertutup lagi setiap pegawai lain dibuka.

## Test

`apps/web/e2e/b4-dna.spec.ts`: "RV-1.32: rencana pegawai membuka modul Pareto dulu ..." dan "RV-1.32: daftar Pareto
kosong atau flag mati ...".

## Belum

- Hitungan di API (§6.3 `pareto: { total, met, assessed }`) bila nanti dibuat thread Pareto; layar bisa beralih ke sana.
- Tampilan untuk atasan memakai rute yang sama (GET Pareto boleh untuk atasan).
