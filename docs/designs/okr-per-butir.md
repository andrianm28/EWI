# Unggahan OKR wajib rinci per butir

Status: draf · Asal: cadence 30 Des 2026 (keputusan 7, action item 7) · Basis: PR #91 (`claude/project-thread-98jn1k`)

## Masalah

Menurut HR, ekspor HappyFive yang ada hanya berisi **satu nilai per orang**, tanpa butir OKR. Pak Eji meminta unggahan OKR
menjabarkan setiap butir, sehingga terlihat butir mana yang tercapai dan mana yang belum. OKR tetap masukan TNA, terpisah dari
penilaian kompetensi.

## Yang sudah ada (tidak diubah)

- Impor Kinerja KPI/OKR/SLA (PK-U7, PR #78 di scbrmb) sudah satu baris per butir per karyawan: Nama OKR, Target, Realisasi,
  Periode. Setiap baris dinilai tercapai atau belum (`is_met`) dengan arah dan toleransi.
- Layar Gap OKR di TNA sudah menampilkan per butir "nilai / target · Tercapai | Belum tercapai".
- PR #91: sel persen, periode tanggal, sinonim "Current", pecahan 0,72 (I-9).

## Yang ditambah

| Kode | Aturan | Pesan |
|---|---|---|
| OB-1 | Kolom wajib Nama OKR tidak bisa dipetakan (berkas tanpa kolom butir) | "Unggahan OKR wajib rinci per butir…" di depan, kolom yang kurang tetap disebut dalam kurung |
| OB-2 | Baris OKR (Jenis Metrik okr atau kosong) yang Nama OKR-nya hanya berisi kata ringkasan dan penanda periode (daftar tetap `SUMMARY_WORDS`/`PERIOD_WORD` di `kinds/performance.js`), mis. "Nilai OKR", "Skor", "Overall", "Rata-rata", "OKR Q4-2026" | baris ditolak: bukan nama butir |
| OB-3 | Semua karyawan di berkas (minimal dua) hanya punya satu butir per periode, dihitung dari baris yang lolos | peringatan di ringkasan pratinjau (bukan penolakan) |
| OB-4 | Pratinjau menyebut jumlah butir, karyawan, tercapai, dan belum tercapai ("butir OKR", atau "butir target kerja" bila ada KPI/SLA), dan kolom Status per contoh baris | – |

- OB-2 tidak berlaku untuk KPI/SLA: satu KPI per orang (mis. "Rating kinerja") memang sah.
- Butir bernomor ("OKR 1", "KR II") diterima: angka tunggal dan angka Romawi bukan penanda periode.
- OB-3 sengaja hanya peringatan: berkas sah dengan satu KPI tim yang sama untuk semua orang (mis. "SLA respons", dipakai tes
  lama) akan tertolak bila aturan ini menjadi penolakan.
- Teks template (deskripsi jenis impor dan bantuan kolom Nama OKR) tidak lagi menyebut "mis. ekspor HappyFive".

## Di luar lingkup

- Pemindahan unggahan OKR ke menu TNA dan penjelasan unggahan DNA manual: thread "Siapkan enam perbaikan sebelum uji ulang".
- Penilaian kompetensi: OKR tidak dipakai untuk skor kompetensi.

## Hal terbuka

- **Sumber data per butir.** Ekspor HappyFive yang ada belum memuat butir. Perlu ditentukan: ekspor HappyFive per Key Result
  (bila ada), rekap manual HR, atau sistem lain. Sampai diputuskan, HR mengisi template ELGOS.
- **Flag.** Aturan baru ini menolak berkas yang dulu diterima. Diperlakukan sebagai validasi impor tanpa flag (sama dengan perbaikan impor lain di PR #91); Andrian memutuskan apakah perlu flag (aturan 3) dan meninjau `imports/index.js` sebagai kode bersama (aturan 7).

## Seam uji

- `kind.validate` / `kind.mappingHint` / `kind.previewSummary` (unit).
- Rute unggah → pratinjau dengan Postgres (integrasi).
