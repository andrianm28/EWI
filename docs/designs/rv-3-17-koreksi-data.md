# RV-3.17 Koreksi data: hasil asesmen, kompetensi pensiun, dan proyek

- **Penulis:** Claude, thread "Buka jalur koreksi data asesmen"
- **Status:** Dibangun di draft PR #104, menunggu review Andrian. Triase review ada di `docs/designs/egm-review/rv-3-17/`.
- **Tanggal:** 2026-12-25
- **Paket:** RV-3.17 dari rencana perbaikan review independen 24 Des (berkas proyek, di luar repo). Menutup P1-17, D-07, dan D-20, serta sebagian D-10 (kompetensi pensiun). Isi temuannya dirangkum di bagian 2.
- **Dasar kode:** `claude/project-thread-e9ajwy` (PR #89) untuk sementara, karena paket RV-1.1 yang menggabungkannya ke `scbrmb` belum selesai.

## 1. Ringkasan

ELGOS menyimpan hasil asesmen kompetensi karyawan, kamus kompetensi per jabatan, dan proyek analisis. Data itu masuk lewat impor berkas yang diisi manusia, jadi bisa salah. Sekarang sebagian kesalahan tidak bisa dibetulkan lewat aplikasi; satu-satunya cara adalah mengubah basis data langsung, tanpa jejak.

Paket ini menambah tiga jalan koreksi yang tercatat di audit:

1. HR mengoreksi atau menghapus satu hasil asesmen. Tanggal asesmen di masa depan ditolak sejak awal.
2. Impor tidak lagi mengisi atau mengaktifkan kompetensi yang sudah dipensiunkan. HR mengaktifkannya lagi lewat tombol.
3. HR membuat, menutup, membuka lagi, dan mengarsipkan proyek.

### Istilah

Istilah produk lain ada di `CONTEXT.md`.

| Istilah | Arti di dokumen ini |
| --- | --- |
| DNA, TNA | Dua modul analisis. DNA (Development Needs Analysis) = layar Developmental Needs: posisi karyawan terhadap kamus kompetensi jabatannya. TNA (Training Needs Analysis) = layar Training Needs: gap kompetensi dan kinerja, lalu wawancara akar masalah. |
| Hasil asesmen | Satu baris `lna_assessments`: skor 0 sampai 4 milik satu karyawan untuk satu kompetensi. Ada tiga asal: impor hasil DNA (skor wawancara manual dari berkas), wawancara AI, dan penilaian ulang lama oleh Admin Platform. |
| Tanggal asesmen | Hari di WIB saat asesmen dilakukan: tanggal yang diketik di berkas atau di layar impor, atau waktu selesainya wawancara AI. Bila kosong, waktu baris dibuat. |
| Hasil terbaru | Untuk satu karyawan dan satu kompetensi: hasil asesmen dengan waktu asesmen paling akhir; bila sama persis, yang dibuat terakhir. Semua gap, tahap, dan dashboard memakai hasil ini, selama kompetensinya berlaku untuk posisi karyawan dan tidak pensiun. |
| Posisi | Jabatan ditambah jenjang karyawan. Kompetensi berlaku untuk satu jenjang, untuk semua jenjang di satu jabatan, atau untuk semua jabatan. |
| Kompetensi pensiun | Kompetensi dengan `retired_at` terisi. Terjadi saat HR menerima usulan atasan untuk memensiunkannya (spek `dn1-wawancara-ai-dna.md` A5 dan A10); HR tidak bisa memensiunkan sendiri. Kompetensi itu hilang dari kamus di Developmental Needs dan tidak dihitung lagi, tetapi riwayat asesmennya tetap ada. Layar Admin Organisasi masih menampilkannya. |
| Pengesahan kamus | HR menekan "Sahkan kamus" (`b4-developmental-needs.md` A7 dan A8). Kompetensi yang belum disahkan sudah tampil di Developmental Needs, tetapi belum dihitung sebagai gap di Training Needs. |
| Paket DACUM | Satu workbook Excel hasil lokakarya jabatan yang mengisi jabatan, jenjang, job function, kamus kompetensi, dan modul belajar sekaligus. Satu galat membatalkan seluruh paket; peringatan tidak. |
| Admin Organisasi | Peran di perusahaan klien yang menjalankan semua impor lewat layar Impor data & integrasi. HR (`hr_admin`) adalah peran lain; satu orang boleh memegang keduanya. |
| Proyek | Satu siklus analisis (tabel `lna_projects`). Wawancara dan data kinerja menunjuk ke proyek. |
| Flag | Saklar fitur per organisasi, bawaannya mati, dinyalakan Admin Platform. |

## 2. Masalah dan buktinya

- **Satu salah ketik tahun mengunci skor (P1-17, D-07).** Impor hasil DNA menerima tanggal apa pun yang sah, termasuk 2062. Karena yang dihitung adalah hasil terbaru, skor itu menang selamanya. Impor koreksi dijawab "1 baris disimpan", tetapi angkanya tidak berubah. Tidak ada jalan untuk mengubah atau menghapus hasil asesmen.
- **Impor mengabaikan status pensiun (D-10).** Impor hasil DNA menyimpan skor untuk kompetensi pensiun, padahal skor itu tidak pernah dihitung. Impor modul, impor katalog, dan Paket DACUM menautkan data baru ke kompetensi pensiun. Impor kamus malah mengaktifkannya lagi, tanpa jejak khusus di audit.
- **Proyek tidak bisa ditutup (D-20).** Kolom status punya nilai `draft`, `active`, dan `closed`, dan dua tempat sudah menolak proyek yang ditutup. Tetapi tidak ada kode yang mengubah status itu, jadi proyek tetap di status awalnya.

Di tiap bagian, test ditulis lebih dulu dan harus merah sebelum kodenya ada (urutan di bagian 11).

## 3. Sasaran

- S1. HR bisa mengubah skor dan tanggal satu hasil asesmen, atau menghapusnya. Ini berlaku untuk hasil milik siapa pun di organisasinya, termasuk akun nonaktif. Tiap koreksi punya satu baris audit yang memuat nilai lama dan nilai baru. Penghapusan memuat nilai lama dan alasan yang dipilih HR.
- S2. Tanggal asesmen yang diketik orang (impor hasil DNA dan koreksi) tidak bisa lebih dari hari ini di WIB.
- S3. Lima impor yang membaca kamus kompetensi tidak menulis ke, menautkan ke, atau mengaktifkan kompetensi pensiun. Tiap baris yang tidak disimpan menyebut nama kompetensinya dan apa yang bisa dilakukan.
- S4. HR mengaktifkan lagi kompetensi pensiun lewat tindakan sendiri yang tercatat di audit.
- S5. HR menutup, membuka lagi, mengarsipkan, dan mengembalikan proyek, serta membuat proyek berikutnya. Proyek yang ditutup tidak menerima pekerjaan baru. Proyek yang diarsipkan juga hilang dari daftar.

## 4. Bukan sasaran

- Membatalkan satu berkas impor sekaligus. Impor ulang berkas yang sudah dibetulkan menggantikan skor lama, kecuali di tiga keadaan. HR membetulkan ketiganya per baris di halaman koreksi, dan untuk dua yang pertama layar impor menyebut barisnya (bagian 7.2).
  - Tanggal lamanya lebih akhir daripada tanggal yang benar, misalnya 20 Desember untuk 20 Oktober.
  - Baris lamanya tanpa tanggal, sehingga dihitung dari jam impornya, dan berkas baru bertanggal hari yang sama. Tanggal yang diketik tersimpan pukul 07.00 WIB, jadi kalah dari impor pukul 10.00.
  - Orangnya tidak ada lagi di berkas yang benar, jadi baris lamanya tetap tersimpan.
- Mengubah teks bukti, nama pewawancara, karyawan, atau kompetensi dari hasil asesmen. Untuk salah orang atau salah kompetensi: hapus, lalu impor yang benar.
- Memulihkan hasil yang terhapus lewat tombol. Isinya bisa milik orang lain, jadi salinannya tidak disimpan. Hasil yang salah terhapus dimasukkan lagi lewat impor.
- Menghitung ulang angka yang sudah disalin sebelum koreksi, yaitu skor awal di Learning Impact dan temuan wawancara yang sudah ada.
- Impor skor Learning Impact. Impor itu hanya menerima kompetensi yang sudah ada di rencana pengukurannya, jadi tidak menambah tautan baru.
- Mengganti nama atau menghapus proyek lewat layar. Proyek salah buat cukup diarsipkan.
- Endpoint lama `POST /api/dna/competencies` dan `POST /api/dna/competencies/bulk`. Tidak ada layar yang memakainya. Keduanya membuat kompetensi baru yang aktif, juga bila namanya sama dengan kompetensi pensiun, tetapi tidak mengaktifkan yang lama.
- Pemberitahuan ke karyawan bahwa hasilnya dikoreksi.

## 5. Pertanyaan terbuka

Tidak ada yang menahan pekerjaan ini. Jawaban sementara tertulis di tiap butir.

- **Daur hidup proyek (PRJ-3).** Keputusan pemilik produk yang masih menunggu, di catatan keputusan bisnis di luar repo. Usulan di sana: draf, aktif, ditutup, diarsipkan; saat ditutup, tautan wawancara yang belum dipakai berakhir. Di sini menutup proyek hanya menghentikan pekerjaan baru, dan wawancara yang sudah ditugaskan tetap bisa diselesaikan. Satu hal perlu dijawab sebelum flag proyek dinyalakan: wawancara ulang untuk mengukur dampak (Improvement Needs) memakai proyek wawancara asalnya dan sudah menolak proyek yang ditutup, padahal tindakan perbaikan biasanya selesai sesudah siklus berakhir. Sementara ini HR harus membuka lagi proyek itu dulu.
- **Sisa D-10.** Impor kamus mengabaikan perubahan Skor Minimal, Kepentingan, dan Definisi untuk kompetensi yang sudah ada, sedangkan Paket DACUM memperbaruinya. Mengubahnya berarti mengubah arti impor kamus, jadi butuh keputusan pemilik produk dan nomor paket sendiri. Thread ini memintanya lewat koordinator.
- **Enam perubahan tanpa flag baru (bagian 7.6).** Andrian menyetujui atau menolak saat review PR.

## 6. Alur pemakai

**A1. Membetulkan tanggal yang salah ketik**

- **Diketahui:** flag koreksi menyala. Seorang karyawan punya skor 1 bertanggal 2062 dari impor lama dan skor 4 bertanggal minggu lalu.
- **Bila:** HR membuka "Koreksi hasil asesmen" dari Developmental Needs, memilih karyawan itu (namanya disebut di atas daftar karena punya tanggal di masa depan), menekan Koreksi pada skor 1, mengganti tanggalnya ke 10 November 2026, lalu menyimpan.
- **Maka:** skor 4 menjadi hasil terbaru dan dipakai di semua layar. Baris yang dikoreksi mendapat tanda "Dikoreksi". Audit mencatat siapa, kapan, nilai lama, dan nilai baru.

**A2. Menghapus hasil asesmen salah orang**

- **Diketahui:** skor milik karyawan A terimpor ke karyawan B.
- **Bila:** HR memilih karyawan B, menekan Hapus pada baris itu, dan memilih alasan "Salah karyawan".
- **Maka:** baris hilang. Hasil sebelumnya milik B dipakai lagi, atau kompetensi itu menjadi "Belum dinilai". Audit menyimpan skor, tanggal, dan alasannya.

**A3. Impor yang memuat tanggal masa depan**

- **Diketahui:** berkas hasil DNA berisi dua baris, satu bertanggal 2062-12-01.
- **Bila:** Admin Organisasi memeriksa berkas di layar impor.
- **Maka:** baris itu masuk daftar ditolak dengan pesan yang menyebut tanggalnya, dan baris lain tetap bisa disimpan.

**A4. Impor yang memuat kompetensi pensiun**

- **Diketahui:** kompetensi "Eskalasi insiden" sudah dipensiunkan.
- **Bila:** Admin Organisasi mengimpor kamus, hasil DNA, modul, atau katalog course yang menyebutnya.
- **Maka:** baris itu ditolak dengan pesan "Kompetensi "Eskalasi insiden" sudah dipensiunkan. Hapus dari berkas, atau minta HR mengaktifkannya lagi di Developmental Needs, tab Kamus kompetensi." Baris lain tetap bisa disimpan, dan kompetensinya tetap pensiun.
- Di Paket DACUM, kompetensi itu beserta modulnya dilewati dan disebut di daftar peringatan sebelum disimpan. Isi paket yang lain tetap bisa disimpan.

**A5. Mengaktifkan lagi kompetensi**

- **Diketahui:** jabatan punya satu kompetensi pensiun.
- **Bila:** HR membuka tab Kamus kompetensi, menekan "Aktifkan lagi", lalu menyetujui dialog konfirmasi.
- **Maka:** kompetensi kembali ke kamus dan skor lamanya terhitung lagi di Developmental Needs. Kompetensi itu belum disahkan, jadi layar meminta HR menekan "Sahkan kamus" supaya ikut dihitung di Training Needs. Modul dan course yang diimpor ulang selama kompetensinya pensiun perlu diimpor lagi supaya tertaut. Audit mencatatnya.

**A6. Menutup dan mengarsipkan proyek**

- **Diketahui:** flag proyek menyala dan satu siklus analisis sudah selesai.
- **Bila:** HR membuka kartu Proyek di Kelola TNA, menekan Tutup, lalu Arsipkan.
- **Maka:** proyek tidak lagi ditawarkan untuk wawancara atau impor baru, lalu hilang dari daftar. HR bisa membuka daftar arsip dan mengembalikannya. Proyek berikutnya dibuat di kartu yang sama.

## 7. Rencana teknis

### 7.1 Koreksi hasil asesmen

Empat endpoint baru di modul DNA, hanya untuk HR dan hanya saat flag `dna.assessment_correction` dan `dna.development` menyala:

| Endpoint | Isi | Jawaban |
| --- | --- | --- |
| `GET /api/dna/assessments/employees` | tidak ada | Semua orang yang punya hasil asesmen, urut nama, termasuk akun nonaktif dan peran apa pun: `id`, `name`, `employeeId`, `jobRoleName`, `disabled`, `count`, `futureCount` (berapa yang tanggalnya lewat dari hari ini di WIB) |
| `GET /api/dna/employees/:userId/assessments` | tidak ada | `person` (`id`, `name`, `employeeId`, `jobRoleName`) dan `assessments`, terbaru di atas, kosong bila belum ada. Tiap hasil: `id`, `score`, `assessedOn`, `source`, `assessor`, `latest`, `correctedAt`, dan `competency` (`id`, `code`, `name`, `retired`, `jobRoleName`, `careerLevelName`). Teks bukti tidak dikirim. |
| `PATCH /api/dna/assessments/:id` | `from` dan `to`, masing-masing `score` dan `assessedOn` | `id`, `score`, `assessedOn` sesudah koreksi |
| `POST /api/dna/assessments/:id/delete` | `from` dan `reason` | `id` |

- `assessedOn` adalah tanggal asesmen di WIB, `YYYY-MM-DD`.
- `from` adalah skor dan tanggal yang dilihat HR di layar. Bila sudah berbeda dari yang tersimpan, permintaan ditolak, supaya dua HR tidak saling menimpa tanpa sadar.
- `latest` menandai hasil terbaru. Nilainya dari fungsi yang sama dengan perhitungan gap (`latestByCompetency`).
- `reason` hanya untuk penghapusan, karena koreksi sudah dijelaskan oleh nilai lama dan nilai barunya. Isinya dari daftar tetap: `wrong_employee` "Salah karyawan", `wrong_competency` "Salah kompetensi", `duplicate` "Data ganda", `other` "Lainnya". Tidak ada teks bebas, karena audit tidak ikut terhapus saat data karyawan dihapus.
- Hapus memakai POST, bukan DELETE, karena permintaannya membawa isi. Isi pada DELETE tidak punya arti baku dan bisa dibuang proxy.

Aturan ubah dan hapus:

- Baris diubah di tempat, bukan ditandai batal. Enam kueri di empat berkas store membaca tabel ini, dan semuanya langsung melihat nilai yang benar tanpa disentuh.
- Kolom baru `corrected_at` diisi waktu koreksi terakhir. Daftar HR menampilkannya sebagai "Dikoreksi", dan ekspor data karyawan memuatnya, supaya skor yang tidak lagi cocok dengan teks buktinya bisa dijelaskan.
- Satu transaksi: baris dikunci, dibandingkan dengan `from`, ditulis, lalu audit disisipkan. Store membuka transaksinya dan menjalankan fungsi dari rute di dalamnya. Bila audit gagal, perubahannya batal.
- Tanggal baru disimpan pukul 07.00 WIB, sama dengan tanggal dari berkas impor, dan hanya bila harinya berubah. Hasil wawancara AI menyimpan jam selesai; koreksi skornya saja tidak boleh menggeser jam itu.
- Asal, pewawancara, bukti, dan waktu dibuat tidak berubah. Usulan skor dari wawancara AI yang pernah disetujui tetap tersimpan sebagai riwayat saat hasil asesmennya dihapus.

| Keadaan | Jawaban |
| --- | --- |
| Id hasil bukan UUID, milik organisasi lain, atau sudah dihapus | 404 "Hasil asesmen tidak ditemukan" |
| Id karyawan bukan UUID atau milik organisasi lain | 404 "Karyawan tidak ditemukan" |
| `from` berbeda dari yang tersimpan, atau tidak dikirim | 409 `INVALID_STATE` "Hasil asesmen ini sudah berubah. Muat ulang lalu coba lagi." |
| `to.score` bukan bilangan bulat 0-4 | 400 "Skor harus bilangan bulat 0-4" |
| `to.assessedOn` bukan tanggal | 400 "Tanggal asesmen tidak valid" |
| `to.assessedOn` lewat dari hari ini | 400 "Tanggal asesmen 2062-12-01 ada di masa depan" |
| `reason` di luar daftar | 400 "Pilih alasan" |
| `to` sama dengan yang tersimpan | 400 "Skor dan tanggal sama dengan yang tersimpan" |

Isi audit: aksi `update` atau `delete`, objek `dna.assessment`, dengan `employeeIds`, `objectType` (`dna_assessment`), `objectIds`, `competencyId`, `source`, `importBatchId`, `from`, `to` (hanya koreksi), `reason` (hanya hapus), dan `self` bila HR mengubah hasilnya sendiri. Teks bukti dan nama pewawancara tidak ikut. Membaca kedua daftar juga dicatat sebagai baca data individu (`dna.assessment_employees` dan `dna.assessments`), seperti layar DNA lain.

### 7.2 Tanggal masa depan

Tanggal kalender yang diketik dibandingkan dengan tanggal hari ini di WIB (`todayJakarta`, sudah ada). Lebih besar berarti ditolak; hari ini sah. Sel angka Excel yang membawa jam dipotong ke tanggalnya, karena pukul 17.00 UTC ke atas sudah terhitung besok di WIB. Aturan ini ada di koreksi (7.1) dan di jenis impor hasil DNA, jadi berlaku juga untuk endpoint JSON `POST /api/dna/assessments/import`:

| Asal tanggal | Jawaban |
| --- | --- |
| Kolom Tanggal Wawancara di satu baris | Baris ditolak: "Tanggal Wawancara 2062-12-01 ada di masa depan" |
| Isian tanggal di layar impor, berlaku untuk baris yang kolomnya kosong | Seluruh permintaan ditolak, 400 dengan pesan yang sama |

Impor hasil DNA juga menyebut baris yang tersimpan tetapi belum dipakai, karena karyawan itu sudah punya hasil yang lebih baru untuk kompetensi yang sama. Tanpa ini, keluhan di bagian 2 masih terjadi untuk tanggal yang salah tetapi belum di masa depan.

- Hasil impor mendapat `older`: nomor baris di berkas. Satu baris masuk ke sana bila ada hasil dari sebelum impor ini yang lebih baru darinya (`latestByCompetency`). Baris yang hanya kalah dari baris lain di berkas yang sama tidak dihitung.
- Layar impor menampilkannya: "Baris 3, 7 belum dipakai karena sudah ada hasil yang lebih baru." Lebih dari 10 baris disingkat dengan "dan 5 baris lain". Bila koreksi terbuka untuk organisasi itu (flag di 7.6), ditambah: "Bila tanggal hasil itu salah, minta HR mengoreksinya di Developmental Needs."
- Jawaban endpoint JSON tidak berubah.

Baris bertanggal masa depan yang sudah tersimpan tidak diubah otomatis. HR menemukannya lewat `futureCount` di halaman koreksi.

### 7.3 Kompetensi pensiun di impor

Aturan ini menggantikan bagian A10 di spek DN-1 yang mengaktifkan kompetensi lewat impor kamus. Lewat impor, kompetensi pensiun tidak pernah menjadi tujuan data baru:

| Impor | Dicocokkan lewat | Bila kompetensinya pensiun |
| --- | --- | --- |
| Kamus kompetensi | Nama, jabatan, dan jenjang | Baris ditolak (sekarang: diaktifkan lagi) |
| Hasil DNA | ID, atau nama lalu posisi karyawan | Baris ditolak (sekarang: skor tersimpan tetapi tidak dihitung) |
| Library modul (KSA) | Nama saja; semua kompetensi bernama itu ditautkan | Yang aktif ditautkan. Bila satu nama di sel itu hanya punya yang pensiun, seluruh modul ditolak. |
| Katalog course | Nama saja, sama seperti modul | Yang aktif ditautkan. Bila satu nama di sel itu hanya punya yang pensiun, baris ditolak. Kecuali baris berstatus nonaktif: nama yang pensiun dilewati dan barisnya disimpan, supaya course itu tetap bisa dinonaktifkan. |
| Paket DACUM | Kode; bila kodenya belum dikenal, nama dan jenjang, di jabatan paket itu. Kode modul sama dengan kode kompetensinya. | Baris kamus dan modulnya dilewati dengan peringatan |

Dua aturan berlaku untuk semuanya:

- **Yang aktif didahulukan.** Bila ada kompetensi aktif dan pensiun dengan nama, jabatan, dan jenjang yang sama, yang aktif dipakai.
- **Kode tetap milik kompetensi pensiun.** Kode unik per jabatan dan tidak dilepas saat pensiun. Kompetensi lain yang memakai kode itu ditolak (impor kamus) atau dilewati bersama modulnya (Paket DACUM).

Ada dua pesan. Pesan pensiun: "Kompetensi "Eskalasi insiden" sudah dipensiunkan. Hapus dari berkas, atau minta HR mengaktifkannya lagi di Developmental Needs, tab Kamus kompetensi." Pesan kode: "Kode ST-B4 milik kompetensi "Eskalasi insiden" yang sudah dipensiunkan. Pakai kode lain." Pesan kode tidak menawarkan pengaktifan, karena kompetensi lama akan berganti isi dan skor lamanya terhitung untuk kompetensi yang berbeda. Untuk modul yang dilewati di Paket DACUM, pesan pensiun didahului "Modul ST-B4 dilewati."

Impor ulang modul dan katalog tetap mengganti tautan kompetensi dengan isi berkas, seperti sekarang. Tautan lama ke kompetensi pensiun bertahan sampai modul atau course itu diimpor ulang.

**Hasil DNA.** Nama yang sama bisa ada di beberapa jabatan, dan aturan yang ada memilih kompetensi untuk posisi karyawan. Sekarang, bila nama itu hanya dimiliki satu kompetensi di seluruh kamus, kompetensi itulah yang dipakai walaupun milik jabatan lain. Bila kompetensi untuk posisi karyawan pensiun, skor akan menempel ke kompetensi jabatan lain. Karena itu urutannya menjadi:

1. Yang berlaku untuk posisi karyawan: jabatan dan jenjangnya, lalu jabatannya tanpa jenjang, lalu tanpa jabatan.
2. Yang ada di jabatan karyawan tetapi untuk jenjang lain.
3. Yang ada di jabatan lain.

Di tiap langkah, satu yang aktif dipakai, dan lebih dari satu ditolak sebagai nama ganda (pesan yang ada). Bila tidak ada yang aktif tetapi ada yang pensiun, baris ditolak dengan pesan pensiun dan langkah berikutnya tidak dicoba. ID yang menunjuk kompetensi pensiun juga ditolak dengan pesan pensiun.

**Paket DACUM.** Isi sel serta kode dan nama ganda di berkas diperiksa lebih dulu, seperti sekarang; baris yang gagal di sana tetap galat walaupun kompetensinya pensiun. Sesudah itu tiap baris kamus diputus dengan urutan ini, sebelum galat pencocokan lain seperti job function yang tidak dikenal:

1. Kodenya milik kompetensi aktif: aturan yang ada, dan pemeriksaan nama ganda hanya melihat yang aktif.
2. Kodenya milik kompetensi pensiun: baris dilewati. Peringatannya pesan pensiun bila namanya sama dan tidak ada kembaran aktif, selain itu pesan kode.
3. Kodenya belum dikenal, dan nama serta jenjangnya hanya cocok dengan kompetensi pensiun: baris dilewati dengan pesan pensiun. Jenjang yang tidak dikenal tetap galat.
4. Selain itu: aturan yang ada (cocok nama dengan yang aktif, atau kompetensi baru).

Modul dilewati dengan satu peringatan bila kodenya milik kompetensi pensiun atau milik baris kamus yang dilewati. Baris dan modul yang dilewati tidak dihitung di ringkasan, dan contoh isi memberinya status "dilewati". Peringatan dipakai, bukan galat, karena satu galat membatalkan seluruh paket. Workbook klien tidak tahu keputusan pensiun di ELGOS, jadi galat akan menahan setiap unggahan berikutnya sampai barisnya dihapus dengan tangan.

### 7.4 Mengaktifkan lagi kompetensi pensiun

`POST /api/dna/competencies/:id/reactivate`, hanya HR, di balik flag yang sudah ada `dna.development`, sama dengan endpoint kamus di layar Developmental Needs. Memakai `reactivateCompetency` yang sudah ada: kompetensi aktif lagi dan pengesahannya dikosongkan. Audit `dna.dictionary` dengan kejadian `reactivate` ditulis dalam transaksi yang sama. Jawabannya `id` dan `name`.

| Keadaan | Jawaban |
| --- | --- |
| Id bukan UUID, atau milik organisasi lain | 404 "Kompetensi tidak ditemukan" |
| Sedang tidak pensiun | 409 `CONFLICT` "Kompetensi ini sudah aktif" |
| Ada kompetensi aktif dengan nama (tanpa beda huruf besar dan spasi tepi), jabatan, dan jenjang yang sama | 409 `CONFLICT` "Sudah ada kompetensi aktif dengan nama yang sama di jabatan dan jenjang ini" |

Supaya HR bisa menemukannya, jawaban kamus per jabatan (`GET /api/dna/job-roles/:id/dictionary`) mendapat daftar `retired` (`id`, `code`, `name`, `careerLevelName`, urut nama), dan tiap jabatan di `GET /api/dna/development/overview` mendapat tanda `hasRetired`. Keduanya tidak dikirim ke selain HR. Tanpa tanda itu, jabatan yang semua kompetensinya pensiun tidak bisa dibuka, karena tombol jabatan tanpa kamus mati.

### 7.5 Proyek

Proyek terbuka atau ditutup. `draft` dan `active` sama-sama terbuka dan tidak berbeda perilaku di mana pun, jadi layar memberi keduanya satu label: Aktif. Arsip adalah tanda tambahan pada proyek yang ditutup.

| Tombol | `PATCH /api/projects/:id` | Syarat |
| --- | --- | --- |
| Tutup | `{ "status": "closed" }` | Terbuka |
| Buka lagi | `{ "status": "active" }` | Ditutup, tidak diarsipkan |
| Arsipkan | `{ "archived": true }` | Ditutup, belum diarsipkan |
| Kembalikan | `{ "archived": false }` | Diarsipkan |

- Untuk HR, di balik flag `projects.lifecycle`. Admin Platform juga lolos, sama seperti saat membuat proyek; proyek tidak memuat data karyawan.
- Isi yang bukan salah satu dari empat bentuk di atas: 400 "Isi status (active atau closed) atau archived (true atau false)". Id bukan UUID atau milik organisasi lain: 404 "Proyek tidak ditemukan". Syarat tidak terpenuhi: 409 `INVALID_STATE` "Status proyek sudah berubah. Muat ulang lalu coba lagi."
- Baris proyek dikunci, diubah, lalu audit `project` dengan keadaan lama dan baru ditulis dalam transaksi yang sama. Jawabannya proyek sesudah perubahan: `id`, `name`, `status`, `archivedAt`.
- `POST /api/projects` yang sudah ada kini juga dicatat di audit, dan nama lebih dari 255 karakter dijawab 400 "Nama proyek maksimal 255 karakter" (tadinya 500).
- `GET /api/projects` tidak pernah memuat proyek yang diarsipkan, dan tetap memuat yang ditutup beserta statusnya. `GET /api/projects?archived=true` hanya memuat arsip, dan butuh HR serta flag.
- Di basis data, arsip adalah kolom baru `archived_at`; statusnya tetap `closed`. Dengan begitu semua pemeriksaan `closed` yang ada langsung berlaku untuk arsip.

Proyek yang ditutup, termasuk yang diarsipkan, menolak pekerjaan baru. Dua tempat sudah melakukannya: penugasan wawancara dari papan gap, dan wawancara ulang untuk mengukur dampak. Ditambah tiga:

| Tempat | Jawaban |
| --- | --- |
| Jadwal wawancara massal TNA yang lama, `POST /api/tna/projects/:projectId/interviews` | 409 `PROJECT_CLOSED` "Proyek sudah ditutup, pilih proyek lain" |
| Jadwal sesi wawancara DNA yang lama, `POST /api/dna/sessions` | Sama |
| Impor data kinerja, lewat berkas dan lewat JSON `POST /api/tna/performance/import` | 400 dengan pesan yang sama lewat berkas (mesin impor menjawab semua pilihan yang salah dengan 400), 409 lewat JSON. Id proyek yang bukan UUID: "Proyek tidak ditemukan" (tadinya 500 lewat berkas) |

Pilihan proyek di layar impor (`GET /api/tenant-admin/imports/choices`) dan di jadwal massal TNA yang lama tidak memuat proyek yang ditutup. Wawancara yang sudah ditugaskan tetap bisa diselesaikan. Proyek berikutnya dibuat lewat `POST /api/projects` yang sudah ada, supaya HR yang menutup satu-satunya proyek tidak terhenti.

### 7.6 Flag dan migrasi

| Perubahan | Flag |
| --- | --- |
| Endpoint dan layar koreksi hasil asesmen | `dna.assessment_correction` (baru; butuh `dna.development`) |
| Endpoint dan layar status proyek | `projects.lifecycle` (baru) |
| Tolak tanggal masa depan | Tanpa flag: keutuhan data |
| Tolak atau lewati kompetensi pensiun di impor | Tanpa flag: keutuhan data |
| Aktifkan lagi kompetensi pensiun | Tanpa flag baru. Pengganti langsung dari pengaktifan lewat impor yang dihapus, jadi harus ada bersamaan. |
| Proyek yang ditutup menolak pekerjaan baru di tiga tempat lagi | Tanpa flag: tidak berpengaruh sebelum ada proyek yang ditutup |
| Keterangan "belum dipakai" di hasil impor | Tanpa flag: hanya tampil bila ada datanya |
| Nama proyek yang terlalu panjang dan id proyek yang salah dijawab 400, membuat proyek tercatat di audit, label asal "penilaian ulang Admin Platform" | Tanpa flag: tadinya galat 500, tanpa jejak, dan nama peran yang lama |

Dua flag dipisah karena proyek menunggu PRJ-3, sedangkan koreksi asesmen (P1) bisa dinyalakan lebih dulu.

Migrasi `20261225080000-rv-3-17-koreksi-data.js` menambah:

- `lna_assessments.corrected_at timestamptz`;
- `lna_projects.archived_at timestamptz`, dengan syarat kolom itu hanya boleh terisi saat status `closed`.

Arah turun menghapus keduanya. `db/undo-guard.js` menolak turun selama masih ada proyek yang diarsipkan atau hasil asesmen yang dikoreksi, karena tandanya akan hilang.

### 7.7 Layar

Dengan kedua flag mati dan tanpa kompetensi pensiun, tidak ada elemen baru di layar mana pun. Yang bisa terlihat hanya baris impor yang kini ditolak atau dilewati, keterangan "belum dipakai" di hasil impor, dan label asal "penilaian ulang Admin Platform" (tadinya "penilaian ulang ETA") di layar DNA lama, `/m/dna`.

- **Koreksi hasil asesmen** (halaman baru `/dna/hasil-asesmen?karyawan=<id>`, hanya tampilan HR). HR memilih karyawan dari daftar pilihan lalu menekan "Tampilkan", karena tiap daftar yang dibuka tercatat sebagai baca data individu; yang punya tanggal di masa depan disebut di atas daftar. Karyawan yang dipilih ada di alamat, jadi tetap terpilih sesudah muat ulang. Tabelnya memuat kompetensi beserta jabatan dan jenjangnya, skor, tanggal, asal, dan tanda "Terbaru", "Pensiun", atau "Dikoreksi". Tiap baris punya tombol Koreksi dan Hapus yang membuka dialog. Semua perubahan yang disimpan tetap disebut di halaman sampai HR meninggalkannya, juga sesudah pindah karyawan. Untuk penghapusan yang disebut skor dan tanggalnya, supaya bisa dimasukkan lagi bila keliru. Bila itu hasil terakhirnya, tabel berisi "Belum ada hasil asesmen." dan karyawannya tetap terpilih.
- **Developmental Needs.** Tautan ke halaman itu ada di kartu rencana pegawai (langsung ke pegawai itu), di tab Ringkasan, dan di bawah pemberitahuan bila belum ada jabatan yang punya kamus. Di tab Kamus kompetensi, bila ada kompetensi pensiun, HR melihat baris "Kompetensi pensiun (2)" yang terlipat; isinya daftar dengan tombol "Aktifkan lagi" dan dialog konfirmasi. Konfirmasi perlu karena HR tidak bisa memensiunkannya lagi sendiri; dialognya juga menyebut modul dan course yang perlu diimpor lagi. Untuk HR, tombol jabatan yang punya kompetensi pensiun bertanda "Ada yang pensiun", karena pesan penolakan impor menyebut kompetensinya, bukan jabatannya.
- **Kelola TNA.** Kartu "Proyek" berisi nama, status, dan tombol sesuai tabel 7.5, isian nama dengan tombol "Buat proyek", serta baris "Proyek yang diarsipkan (1)" yang terlipat di bawah daftar, sama dengan daftar kompetensi pensiun. Tanpa dialog konfirmasi, karena semua langkah bisa dibalik.
- **Detail gap.** Bila flag proyek menyala dan tidak ada proyek yang terbuka, pilihan Proyek di dialog penugasan diberi petunjuk "Belum ada proyek yang terbuka. HR membuat atau membukanya lagi di Kelola TNA."
- **Impor data & integrasi** (Admin Organisasi). Keterangan "belum dipakai" (7.2).

## 8. Alternatif yang ditolak

- **Menandai hasil asesmen batal alih-alih mengubahnya.** Riwayat lengkap di tabel, tetapi enam kueri pembaca harus ikut menyaring, dan satu yang terlewat menampilkan skor salah lagi. Audit sudah menyimpan nilai lama.
- **Membatalkan satu berkas impor.** Sekali tekan untuk berkas yang seluruhnya salah, tetapi juga menghapus baris yang benar. Impor ulang menutup sebagian besar kasus itu, dan sisanya per baris (bagian 4).
- **Koreksi langsung di kartu rencana pegawai.** Tanpa halaman baru. Ditolak karena kartu itu hanya ada untuk akun aktif di jabatan yang punya kamus, sedangkan impor menerima siapa pun di organisasi. Hasil yang salah orang justru sering jatuh di luar itu.
- **Mencari tanggal masa depan yang sudah tersimpan dengan kueri basis data.** Tanpa endpoint tambahan, tetapi butuh izin server, melewati audit baca, dan hasilnya harus dikirim ke HR di luar aplikasi.
- **Impor kamus tetap mengaktifkan, ditambah audit.** Lebih sedikit perubahan, tetapi paket mensyaratkan kompetensi pensiun tidak hidup lagi lewat impor. Berkas kamus lama juga akan membatalkan keputusan HR tanpa disadari.
- **Mempertahankan tautan modul dan course ke kompetensi pensiun saat impor ulang.** Tautannya langsung hidup lagi saat kompetensinya diaktifkan. Ditolak karena tautan yang tidak ada di berkas akan bertahan tanpa pernah terlihat, dan kedua impor itu berjanji mengganti tautan dengan isi berkas.
- **Menandai kompetensi pensiun di layar Admin Organisasi.** Cocok dengan pesan penolakan, tetapi mengubah layar lain di luar tiga jalan koreksi ini. Pesannya sudah menyebut nama dan tempat mengaktifkannya.
- **Satu keadaan saja: ditutup sekaligus hilang dari daftar.** Tanpa kolom baru dan lebih sederhana. Ditolak karena paket meminta dua hal, ditutup dan diarsipkan, dan usulan PRJ-3 juga memisahkannya. Bedanya untuk HR: proyek yang ditutup masih terlihat dan bisa dibuka lagi, sedangkan arsip hanya muncul bila diminta.
- **Nilai status baru `archived` di basis data.** Semua pemeriksaan `closed` harus diubah, termasuk di berkas yang sedang diubah PR lain, dan aplikasi versi lama tidak mengenal nilai itu.
- **Satu flag untuk semuanya.** Lebih sederhana, tetapi koreksi asesmen akan ikut menunggu PRJ-3.
- **Tiga PR.** Lebih ringan per review, tetapi paket ukuran ini memakai satu PR dan thread ini hanya boleh mendorong satu branch. Gantinya tiga commit (bagian 11). Tiap commit lolos semua test sendiri, jadi bisa dibaca terpisah dan dipisah menjadi tiga PR bila Andrian memintanya.

## 9. Rencana uji

API, Postgres (`apps/api/tests/integration/rv-3-17-koreksi-data.test.js`). T1 sampai T4 adalah bukti selesai paket.

- [x] T1 Koreksi skor dan tanggal mengubah hasil terbaru, dan audit memuat nilai lama, nilai baru, serta pelaku. `correctedAt` ada di daftar dan di ekspor data karyawan. Hapus mengembalikan hasil sebelumnya dan tercatat beserta alasannya.
- [x] T2 Tanggal masa depan ditolak: kolom berkas, isian layar, endpoint JSON, dan koreksi. Hari ini diterima, besok ditolak. `older` menyebut baris yang kalah dari hasil lama, dan tidak menyebut baris yang hanya kalah dari baris lain di berkas yang sama.
- [x] T3 Kompetensi pensiun tetap pensiun di lima impor: empat menolak barisnya dengan pesan, Paket DACUM melewatinya dengan peringatan dan menyimpan sisanya. Sel modul dan course yang memuat nama aktif dan nama pensiun ditolak, kecuali di course yang dinonaktifkan; nama yang punya kembaran aktif ditautkan ke yang aktif.
- [x] T4 Proyek yang diarsipkan hilang dari `GET /projects`, muncul di `?archived=true`, dan kembali sesudah Kembalikan. Tiap langkah, termasuk membuat proyek, tercatat di audit.
- [x] T5 Koreksi: tiap flag mati 403, atasan dan karyawan 403, organisasi lain 404, `from` usang 409, tanpa perubahan 400, alasan di luar daftar 400, audit gagal membatalkan perubahan. Koreksi skor hasil wawancara AI tidak menggeser jamnya. Daftar karyawan memuat akun nonaktif dan akun HR, tidak memuat organisasi lain, dan menghitung tanggal masa depan.
- [x] T6 Aktifkan lagi: tercatat di audit, pengesahan kosong, 409 bila tidak pensiun atau ada kembaran aktif, 404 untuk organisasi lain, `retired` dan `hasRetired` hanya untuk HR.
- [x] T7 Proyek: yang ditutup menolak jadwal TNA, jadwal sesi, dan impor kinerja, serta tidak ada di pilihan impor. Perpindahan tidak sah 409, isi tidak dikenal 400, organisasi lain 404, flag mati 403, audit gagal membatalkan perubahan. Nama lebih dari 255 karakter 400.

API, unit:

- [x] T8 Hasil DNA: tanggal di sekitar tengah malam WIB, sel angka yang membawa jam, dan pilihan kompetensi aktif dan pensiun per posisi karyawan.
- [x] T9 Paket DACUM: keempat langkah di 7.3, modul berkode pensiun, kembaran aktif, serta ringkasan dan contoh isinya.
- [x] T10 Impor kamus: kembaran aktif didahulukan, dan kode milik kompetensi pensiun ditolak dengan pesannya.
- [x] T11 Pengaman turun migrasi menolak bila ada proyek yang diarsipkan atau hasil yang dikoreksi.

Web, API tiruan (`apps/web/e2e/koreksi-data.spec.ts`):

- [x] E1 Tautan koreksi ada di Ringkasan, di rencana pegawai, dan saat belum ada jabatan yang punya kamus. Flag mati atau peran lain: tautan, halaman koreksi, dan kartu proyek tidak ada, dan tidak ada permintaan ke endpointnya.
- [x] E2 Koreksi: karyawan bertanggal masa depan disebut di atas daftar, dialog terbuka dengan nilai sekarang, tanggal dibatasi hari ini, galat server tampil di dialog, sesudah simpan karyawan yang sama tetap terpilih, dan fokus kembali ke tombol baris itu. Simpan yang selesai sesudah HR pindah karyawan tidak menyentuh dialog yang sedang terbuka. "Tampilkan" untuk karyawan yang sama memuat ulang.
- [x] E3 Hapus: alasan wajib dipilih, baris hilang, skor dan tanggal yang dihapus dibacakan, dan hasil terakhir yang dihapus menampilkan keadaan kosong.
- [x] E4 Aktifkan lagi: dialog konfirmasi, kompetensi pindah dari daftar pensiun, status dibacakan lalu hilang sesudah kamus disahkan, jabatan yang semua kompetensinya pensiun bertanda dan bisa dibuka.
- [x] E5 Proyek: Buat proyek, Tutup, Buka lagi, Arsipkan, buka daftar arsip, Kembalikan. Fokus tetap di barisnya, atau pindah ke judul kartu bila barisnya hilang. Galat API tampil di kartu, dan langkah yang berhasil tetap disebut walau daftarnya gagal dimuat ulang. Petunjuk di dialog penugasan saat semua proyek ditutup.
- [x] E6 Admin Organisasi: keterangan "belum dipakai" sesudah impor, dengan dan tanpa kalimat koreksi menurut flag.

Sebelum PR: `npm run lint`, `npm test`, `npm run build`, `npm run e2e`, migrasi naik, turun, naik. Di PR: label `regresi` untuk suite regresi penuh; di sana kedua flag baru mati, jadi suite itu membuktikan perilaku lama tidak berubah, bukan perilaku barunya.

## 10. Kebutuhan nonfungsional dan risiko

- **Privasi.** Kedua daftar hanya untuk HR dan tiap pembacaan dicatat. Audit menyimpan skor, tanggal, dan pilihan alasan hapus, dan hanya memuat id karyawan. Baris audit tidak ikut terhapus saat data karyawan dihapus, sama seperti audit lain.
- **Mematikan flag.** Koreksi yang sudah disimpan tetap berlaku. Proyek yang sudah ditutup tetap ditutup dan arsip tetap tersembunyi.
- **Kembali ke aplikasi versi lama.** Aplikasi lama tetap berjalan di atas migrasi ini, dengan perilaku lamanya: impor kamus mengaktifkan kompetensi pensiun lagi, dan jadwal massal TNA, sesi DNA, serta impor kinerja menerima proyek yang ditutup lagi. Proyek yang diarsipkan terlihat sebagai ditutup; papan gap dan wawancara dampak menolaknya, dan tidak ada tombol untuk membukanya. Bila dibuka lewat basis data, `status` dan `archived_at` harus diubah bersama, karena tabelnya menolak proyek terbuka yang masih berarsip.

| Risiko | Penanganan |
| --- | --- |
| HR menghapus baris yang salah | Dialog menyebut nama, kompetensi, skor, dan tanggal, dan alasan wajib dipilih. Nilai yang dihapus tetap tampil di layar sampai HR meninggalkan halaman, jadi bisa diimpor lagi. Sesudah itu nilainya hanya ada di audit, yang belum punya layar dan harus dibaca pengelola basis data. Teks bukti dan nama pewawancaranya hanya kembali bila berkas aslinya masih ada. Hasil wawancara AI yang diimpor lagi menjadi berasal dari wawancara manual. |
| Berkas lama yang memuat kompetensi pensiun mulai ditolak atau dilewati sejak rilis | Pesannya menyebut nama dan jalan keluarnya. Dicatat di keterangan PR. |
| Flag `projects.lifecycle` dimatikan saat masih ada proyek yang ditutup: pekerjaan baru di proyek itu tetap ditolak dan HR tidak bisa membukanya | Admin Platform menyalakan flag lagi; datanya tidak berubah. Dicatat di komentar flag di `core/flags/index.js`. |
| Flag `dna.development` dimatikan saat ada kompetensi pensiun: pesan impor menunjuk layar yang tertutup | Admin Platform menyalakan flag lagi. Hanya terjadi pada organisasi yang pernah memakai Developmental Needs, karena pensiun hanya bisa dari sana. |
| Proyek ditutup tepat saat jadwal dibuat: satu wawancara bisa masuk ke proyek yang baru ditutup | Diterima. Wawancara yang sudah ditugaskan memang tetap bisa diselesaikan. |

## 11. Berkas

API:

| Berkas | Perubahan |
| --- | --- |
| `apps/api/migrations/20261225080000-rv-3-17-koreksi-data.js` (baru) | Dua kolom, bagian 7.6 |
| `apps/api/src/db/undo-guard.js` | Pengaman turun migrasi itu |
| `apps/api/src/core/flags/index.js` | Dua flag baru, masing-masing di commit yang memakainya |
| `apps/api/src/db/assessment-correction-stores.js` (baru) | Daftar karyawan yang punya hasil; hasil satu karyawan beserta kompetensinya; satu hasil terkunci di dalam transaksi, ubah, dan hapus. Tidak memakai `dna.assessments`, karena teks bukti tidak perlu dibuka sandinya. |
| `apps/api/src/modules/dna/correction-routes.js` (baru) | Empat endpoint 7.1. Tanda `latest` memakai `latestByCompetency` yang sudah ada. |
| `apps/api/src/modules/dna/index.js`, `dna/gap.js` | Memasang rute koreksi; `when` (waktu asesmen) diekspor supaya urutan daftar koreksi memakai aturan yang sama |
| `apps/api/src/modules/dna/development-routes.js` | Endpoint aktifkan lagi, `retired`, dan `hasRetired` |
| `apps/api/src/db/stores.js` | Memasang store koreksi; proyek: daftar tanpa arsip, daftar arsip, ubah keadaan |
| `apps/api/src/db/lna-stores.js` | `reactivateCompetency` hanya untuk yang pensiun, dalam transaksi; `retiredCompetencies` untuk daftar dan tandanya; `corrected_at` di `assessments`; komentar `listCompetencies`; `projectsExtra.exists` dihapus karena tidak dipakai lagi |
| `apps/api/src/db/dacum-stores.js` | Kolom `retired` di potret kompetensi |
| `apps/api/src/modules/dacum/package.js` | Lewati kompetensi pensiun dan modulnya dengan peringatan |
| `apps/api/src/modules/imports/kinds/common.js` | Dua pesan pensiun dan `competencyLinker` (menautkan nama ke kompetensi aktif atau memberi pesan tolaknya), dipakai modul dan katalog |
| `apps/api/src/modules/imports/kinds/dna-results.js` | Tanggal masa depan, aturan pensiun, dan `older` |
| `apps/api/src/modules/imports/kinds/competencies.js` | Tolak nama dan kode milik kompetensi pensiun; hapus pengaktifan |
| `apps/api/src/modules/imports/kinds/li-modules.js`, `catalog-courses.js` | Memakai `competencyLinker` |
| `apps/api/src/modules/imports/kinds/performance.js` | Tolak proyek yang ditutup, memakai pemeriksaan di `projects/index.js` |
| `apps/api/src/modules/projects/index.js` | `PATCH /:id`, `?archived=true`, audit dan batas nama saat membuat proyek, dan pemeriksaan "proyek masih terbuka" untuk dipakai rute lain |
| `apps/api/src/app.js` | Memberi `audit` dan `flags` ke router proyek |
| `apps/api/src/modules/tna/index.js`, `tna/gap-routes.js`, `interviews/index.js` | Memakai pemeriksaan itu. `ina/index.js` tetap memakai pemeriksaannya sendiri, karena berkasnya sedang diubah PR lain. |
| `apps/api/src/modules/tenant-admin/index.js` | Pilihan impor tanpa proyek yang ditutup |
| `apps/api/tests/integration/dna-wawancara.test.js` | Test yang mengharapkan pengaktifan lewat impor diubah ke aturan baru |
| `apps/api/tests/integration/rv-3-17-koreksi-data.test.js` (baru) | T1 sampai T7 |
| `apps/api/tests/unit/db-roles.test.js`, `imports.test.js`, `dacum-package.test.js` | T8 sampai T11; daftar migrasi berpengaman bertambah satu |

Web:

| Berkas | Perubahan |
| --- | --- |
| `apps/web/src/screens/b4-dna/routes.ts` | Rute `/dna/hasil-asesmen` |
| `apps/web/src/screens/b4-dna/api.ts` | Tipe dan panggilan koreksi, `retired`, `hasRetired`, aktifkan lagi |
| `apps/web/src/screens/b4-dna/AssessmentCorrectionView.vue` (baru) | Halaman koreksi dan dua dialognya |
| `apps/web/src/screens/b4-dna/RetiredCompetencies.vue` (baru) | Daftar kompetensi pensiun dan dialog konfirmasi |
| `apps/web/src/screens/b4-dna/DevelopmentNeedsView.vue` | Tautan koreksi, daftar kompetensi pensiun, tombol jabatan bertanda dan tetap hidup bila `hasRetired` |
| `apps/web/src/api/lna.ts` | Buat proyek, daftar arsip, dan ubah keadaan proyek; label asal "penilaian ulang Admin Platform" |
| `apps/web/src/screens/b5-tna/ProjectLifecycle.vue` (baru) | Kartu proyek |
| `apps/web/src/screens/b5-tna/TnaPengelolaan.vue` | Memasang kartu proyek; pilihan proyek tanpa yang ditutup |
| `apps/web/src/screens/b5-tna/TnaGapView.vue` | Petunjuk di dialog penugasan saat tidak ada proyek terbuka |
| `apps/web/src/api/imports.ts`, `apps/web/src/screens/b11-admin/ImportFlow.vue` | `older` di hasil impor dan keterangan "belum dipakai" |
| `apps/web/e2e/koreksi-data.spec.ts` (baru) | E1 sampai E6 |

Dokumen: `docs/designs/dn1-wawancara-ai-dna.md` (A10 dan catatan terkait), `docs/designs/b4-developmental-needs.md` (5.1 dan bagian 6), `docs/designs/pk-u3-paket-dacum.md` (aturan pencocokan), `docs/ewi/poc-dna-tna.md` (daftar endpoint), dan `CONTEXT.md` (Hasil asesmen, Koreksi hasil asesmen, Kompetensi pensiun). Istilah proyek menunggu PRJ-3.

Urutan kerja, satu commit per bagian, tiap commit lolos semua test:

| Commit | Isi | Test |
| --- | --- | --- |
| 1. Koreksi hasil asesmen | 7.1, 7.2, migrasi dan pengaman turunnya, flag koreksi, halaman koreksi, keterangan "belum dipakai" | T1, T2, T5, T8 (tanggal), T11, E1 (tautan dan halaman), E2, E3, E6 |
| 2. Kompetensi pensiun | 7.3, 7.4, daftar kompetensi pensiun di tab Kamus kompetensi | T3, T6, T8 (pilihan kompetensi), T9, T10, E4 |
| 3. Proyek | 7.5, flag proyek, kartu Proyek | T4, T7, E1 (kartu), E5 |
| 4. Temuan review diff | Bagian 12, paragraf terakhir | Tambahan di T2, T4, T7, T8, E1, E2, E4, E5 |

## 12. Keputusan dari review

Enam reviewer egm membaca spek ini dalam empat putaran tahap (zoom-out, pemahaman, rancangan, kecocokan dengan kode, zoom-out ulang, dan kesiapan implementasi). Dua yang terakhir tidak menemukan penahan. Yang paling mengubah rancangan:

- Halaman koreksi terpisah untuk semua orang yang punya hasil, bukan tombol di kartu rencana pegawai.
- Paket DACUM melewati kompetensi pensiun dengan peringatan, bukan membatalkan seluruh paket.
- Tanpa teks bebas di audit, dan tanpa salinan hasil yang dihapus.
- Layar impor menyebut baris yang belum dipakai, supaya tanggal salah yang belum di masa depan juga ketahuan.
- Kartu Proyek ikut bisa membuat proyek, supaya menutup proyek tidak membuat HR terhenti.

Triase lengkap, termasuk yang ditolak dan alasannya, ada di `docs/designs/egm-review/rv-3-17/spek.md`.

Sesudah ketiga bagian selesai, empat reviewer membaca seluruh diff: standar dan spek (`mattpocock-skills:code-review`), kecocokan kode dan kesiapan implementasi (egm). Tidak ada temuan berat. Perbaikannya ada di commit keempat, dan triasenya di `docs/designs/egm-review/rv-3-17/diff.md`. Berkas itu juga mencatat satu temuan dari uji gabungan dengan PR lain, sesudah PR dibuka.
