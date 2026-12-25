# Review egm spek RV-3.17 Koreksi data (25 Des 2026) dan triase

Ikan mas: 6 subagent baru tanpa riwayat percakapan, masing-masing hanya menerima path spek dan akses baca ke repo.
Urutannya: `egm-zoom-out` dan `egm-comprehension` atas v1, `egm-codebase-details` dan `egm-design` atas v2,
`egm-zoom-out` dan `egm-implementation-readiness` atas v3. Hasilnya spek v4 (`../../rv-3-17-koreksi-data.md`).
Triase: perbaiki, tolak dengan alasan, atau tunda. Dua review terakhir tanpa Blocker, jadi tidak ada ulangan.

Pengguna sedang tidak di tempat saat review berjalan, jadi keputusan di bawah diambil penulis spek. Andrian memeriksanya
di PR.

## Blocker

| # | Temuan (lensa) | Keputusan |
|---|---|---|
| 1 | Aturan mencocokkan kompetensi pensiun di lima impor tidak jelas: lewat nama, kode, atau ID (pemahaman) | **Perbaiki**: tabel per impor dan aturan "yang aktif didahulukan" (7.3) |
| 2 | Aturan DACUM v2 gagal bila kode di paket milik kompetensi pensiun, atau ada kembaran aktif (kecocokan kode) | **Perbaiki**: urutan empat langkah, baris selalu dilewati, dua pesan berbeda |
| 3 | Impor kamus: kembaran aktif bisa tertutup kompetensi pensiun bernama sama, dan kode milik yang pensiun tidak tertangani (kecocokan kode) | **Perbaiki**: yang aktif menang, kode punya pesan sendiri (T10) |
| 4 | Impor ulang modul dan course menghapus tautan ke kompetensi pensiun (kecocokan kode, rancangan) | Semula **perbaiki** (tautan dipertahankan), lalu **tolak** di zoom-out ulang: tautan tak terlihat yang bertahan lebih buruk daripada impor ulang sekali. Dialog pengaktifan menyebutnya |

## Major

| # | Temuan (lensa) | Keputusan |
|---|---|---|
| 5 | Pelaku impor adalah Admin Organisasi, bukan HR; pesan harus menunjuk orang yang benar (pemahaman) | **Perbaiki**: istilah dan pesan menyebut HR sebagai yang mengaktifkan |
| 6 | Tanggal masa depan yang sudah tersimpan tidak punya jalan ditemukan; v2 memakai kueri basis data (pemahaman, rancangan) | **Perbaiki**: daftar di aplikasi dengan `futureCount`, tercatat di audit baca |
| 7 | "Hasil terbaru" dan "dipakai" tidak didefinisikan, dan `used` di v2 salah untuk kompetensi di luar posisi (pemahaman, kecocokan kode) | **Perbaiki**: `latest` dari `latestByCompetency`, istilah di bagian 1 |
| 8 | Jabatan yang semua kompetensinya pensiun tidak bisa dibuka, jadi tidak bisa diaktifkan lagi (pemahaman) | **Perbaiki**: `hasRetired` |
| 9 | Tombol koreksi di kartu rencana tidak menjangkau akun nonaktif, HR, atau orang di jabatan tanpa kamus (kecocokan kode, rancangan) | **Perbaiki**: halaman sendiri untuk semua orang yang punya hasil |
| 10 | Skor yang dikoreksi tidak lagi cocok dengan teks buktinya, tanpa tanda (rancangan) | **Perbaiki**: `corrected_at` di layar dan ekspor. Salinan baris yang dihapus **ditolak**: isinya bisa milik orang lain dan tidak boleh disimpan |
| 11 | Alasan berupa teks bebas menetap di audit yang tidak bisa dihapus (rancangan) | **Perbaiki**: pilihan tetap |
| 12 | Dua HR saling menimpa; koreksi skor menggeser jam wawancara AI (rancangan) | **Perbaiki**: `from`/`to`, tanggal ditulis hanya bila harinya berubah |
| 13 | Tanggal salah yang belum di masa depan tetap mengunci skor (rancangan) | **Perbaiki**: layar impor menyebut baris yang belum dipakai (`older`) |
| 14 | Nama kompetensi sama di beberapa jabatan membingungkan di daftar koreksi (rancangan) | **Perbaiki**: jabatan dan jenjang ditampilkan |
| 15 | Galat DACUM akan menahan seluruh paket setiap kali (zoom-out) | **Perbaiki**: peringatan dan lewati |
| 16 | Menutup proyek membuat HR terhenti: wawancara dampak ditolak, proyek berikutnya tidak bisa dibuat (zoom-out, dua kali) | **Perbaiki** sebagian: "Buat proyek" di kartu; wawancara dampak ditulis sebagai syarat sebelum flag dinyalakan (PRJ-3) |
| 17 | Arsip berlebihan, cukup ditutup (zoom-out) | **Tolak**: paket meminta ditutup dan diarsipkan, dan usulan PRJ-3 memisahkannya |
| 18 | Terlalu besar untuk satu PR (zoom-out, dua kali) | **Tolak** sebagian: thread ini hanya boleh mendorong satu branch. Tiga commit yang masing-masing hijau, bisa dipisah bila diminta |
| 19 | Flag dimatikan saat masih ada proyek ditutup membuat organisasi terhenti (rancangan) | **Tolak** sebagian: ditulis sebagai risiko dan di komentar flag; menyalakannya lagi memulihkan |
| 20 | Balapan antara menutup proyek dan membuat jadwal (rancangan) | **Terima**: ditulis di bagian 10. Wawancara yang sudah ditugaskan memang tetap bisa diselesaikan |
| 21 | Tidak semua endpoint kamus berada di balik `dna.development`; Admin Platform juga lolos di `/projects`; impor kinerja menjawab 400 (kecocokan kode) | **Perbaiki**: kalimatnya dibetulkan |
| 22 | Test dan spek lama yang mengharapkan pengaktifan lewat impor tidak disebut (kecocokan kode) | **Perbaiki**: didaftar di bagian 11 |
| 23 | Layar Admin Organisasi masih menampilkan kompetensi pensiun (kecocokan kode) | Istilah dipersempit. Tanda "Pensiun" sempat masuk v3, lalu **ditolak** di zoom-out ulang karena di luar tiga jalan koreksi |
| 24 | Isi `older` belum tegas: jumlah atau nomor baris, dan dibanding apa (zoom-out ulang, kesiapan) | **Perbaiki**: nomor baris, hanya terhadap hasil sebelum impor; kalimat koreksi mengikuti flag |
| 25 | Sisa D-10 (skor minimal, kepentingan, definisi) tanpa pemilik (zoom-out ulang) | **Perbaiki**: ditulis "sebagian", nomor paketnya diminta ke koordinator |
| 26 | Urutan keputusan baris DACUM dan hasil DNA bisa dibaca dua cara (kesiapan) | **Perbaiki**: daftar bernomor di 7.3 |
| 27 | Sel berisi beberapa nama kompetensi, sebagian pensiun (kesiapan) | **Perbaiki**: aturan per nama; satu nama yang hanya punya kompetensi pensiun menolak baris atau modulnya |
| 28 | Alamat halaman, keadaan kosong, dan karyawan di luar daftar tidak ditentukan (kesiapan) | **Perbaiki**: `?karyawan=`, "Belum ada hasil asesmen.", 404 untuk id asing |
| 29 | Kunci audit, pemilik transaksi, dan jawaban pengaktifan tidak ditulis (kesiapan) | **Perbaiki**: 7.1 dan 7.4 |
| 30 | Urutan commit dan test per commit tidak ada (kesiapan) | **Perbaiki**: tabel di bagian 11 |

## Nit

Diperbaiki: singkatan DNA dan TNA, arti pengesahan, alasan hanya pada hapus, batas kata "tercatat di audit" (hanya
pengelola basis data yang bisa membacanya), endpoint JSON kompetensi ditulis di luar cakupan, kalimat pesan, dan path
dokumen. Ditolak: kunci advisory untuk pengaktifan kompetensi (penulis kamus lain juga tidak memakainya; pembaruan
bersyarat dan 409 cukup), hitungan wawancara terbuka saat menutup proyek (di luar paket), dan membuang jam dari sel Excel
(sel tanggal sudah kehilangan jamnya saat berkas disimpan).

Tambahan penulis di v4: hapus memakai `POST …/delete`, bukan `DELETE` dengan isi, karena isi pada DELETE tidak punya arti
baku di HTTP dan bisa dibuang proxy.
