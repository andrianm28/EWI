# Impor data karyawan dan OKR asli (UAT 23 Des 2026)

Status: siap review · Basis: `claude/project-thread-p20chx` (e379928) · API saja, tanpa migrasi, tanpa flag, tanpa perubahan layar.

## Latar

Data karyawan dan OKR asli diminta ke HR (Abdan) saat UAT 23 Des 13.00–16.00 WIB. Berkas itu kemungkinan ekspor HRIS/HappyFive,
bukan template ELGOS. Uji alur penuh (unggah XLSX → pratinjau → simpan, Postgres lokal) dengan berkas tiruan menemukan lima kasus
**nilai salah tanpa pesan** (I-1, I-2, I-3, I-8) dan beberapa penolakan yang pesannya tidak menunjukkan jalan keluar.

## Temuan dan perbaikan

| Kode | Sebelum | Sesudah |
|---|---|---|
| I-1 | Sel Excel berformat persen (72% tersimpan 0,72) terbaca 0,72; Target 100 vs 0,72 = meleset, tanpa pesan | Sel numerik berformat `%` dibaca sebagai angka persen 72 (bukan teks "72%", yang untuk 12,345% terbaca ribuan) (hanya alur impor; Paket DACUM tidak berubah). `%` di dalam tanda kutip format tetap teks |
| I-2 | Kolom Periode berisi tanggal Excel ("Nov-26") tersimpan "2026-11-01T00:00:00.000Z" | Tanggal → bulan `YYYY-MM` (UTC) |
| I-3 | Kolom "Atasan"/"Nama Atasan" tidak terpetakan: atasan hilang tanpa pesan | Dipetakan ke ID Atasan. ID dicari dulu; bila tidak ada, nama yang tepat satu kali ada di berkas diganti ID Karyawannya. Nama kembar/tidak ada ditolak dengan petunjuk |
| I-4 | Kolom "Role" (isi jabatan) dipetakan ke Peran ELGOS lalu semua baris ditolak | "Role", "Job Title", "Position" → Job Role. Peran hanya dari "Peran" |
| I-5 | Baris judul laporan di atas tabel membuat "Kolom wajib belum dipetakan" | Bila baris pertama tidak memetakan semua kolom wajib, baris judul = baris pertama (dalam 21 baris berisi pertama) yang memetakan semua kolom wajib; selain itu baris pertama seperti dulu. Syarat lengkap mencegah baris data terpilih |
| I-6 | "Judul kolom tidak boleh kembar" | Menyebut judul yang kembar |
| I-8 | Impor ulang akun yang sudah ada tanpa kolom Peran menurunkan atasan jadi karyawan (izin non-training dicabut); tanpa kolom Job Role mengosongkan jabatan + jenjang | Peran kosong (kolom tidak ada/sel kosong) = peran lama untuk akun yang sudah ada, karyawan untuk akun baru. Kolom Job Role tidak ada = jabatan lama (kolom Jenjang, mis. "Grade", dinilai terhadap jabatan itu); Job Role sama tanpa kolom Jenjang = jenjang lama. Sel Job Role kosong (kolom ada) tetap mengosongkan |
| I-9 | Realisasi 0,72 dari CSV/sel tanpa format % terhadap Target 100 dinilai meleset tanpa pesan | Realisasi antara 0 dan 1 dengan Target ≥ 50 ditolak dengan saran angka persen |
| I-7 | Pesan umum | "Current" → Realisasi; angka bersatuan ("72 tiket") menyebut nilainya; jenjang salah menyebut jenjang yang ada; jabatan tanpa jenjang (dari Tambah jabatan) dan jabatan belum ada menyebut langkah perbaikan |

Tetap ditolak (benar): jabatan yang belum ada (SRE, DevOps: DACUM belum dibuat), jenjang di luar jenjang jabatan, atasan yang tidak ada
di berkas maupun organisasi, kuartal tanpa tahun, OKR tanpa NIK/email, berkas tanpa kolom Target.

## Catatan perilaku

- "Role" kini berarti jabatan. Berkas lama yang memakai judul "Role" untuk peran ELGOS (karyawan/atasan) akan ditolak per baris; template ELGOS memakai "Peran" dan tidak terdampak.
- Periode yang dulu tersimpan sebagai cap waktu ISO (impor sel tanggal sebelum perbaikan ini) tidak dimigrasi; impor ulang menulis `YYYY-MM` sebagai periode baru. Di staging belum ada data seperti itu yang diketahui.
- Atasan yang menunjuk baris lain di berkas yang ternyata ditolak tetap tidak tertaut tanpa pesan (perilaku lama, juga untuk ID). Tindak lanjut terpisah.

## Tambah jabatan

Admin Organisasi › Jabatan & kamus kompetensi › Tambah jabatan masih membuat jabatan **tanpa jenjang** (form tidak mengirim `levels`).
Akibatnya karyawan dengan kolom Jenjang untuk jabatan itu ditolak. Sejak T3 (10 Des), impor Jenjang & program (langkah 1.1)
melengkapi jenjang jabatan tersebut; karyawan tanpa Jenjang langsung diterima. Layar tidak diubah di PR ini (tampilan 1:1 mockup);
pesan I-7 menunjukkan langkah 1.1.

## Seam uji

- `parseUpload` + `values` + `kind.validate` (unit, `tests/unit/impor-uat-23des.test.js`).
- Rute impor unggah → pratinjau → simpan dengan Postgres (`tests/integration/impor-uat-23des.test.js`), merah sebelum perbaikan.
