# RV-1.4 PR 3 · Review egm dan keputusan tiap temuan (25 Des 2026)

Target: [`docs/designs/rv-1-4-pr3-setuju-ulang.md`](../../rv-1-4-pr3-setuju-ulang.md). Reviewer hanya diberi path spek, standar egm, daftar bacaan kode, `CLAUDE.md`, `CONTEXT.md`, ADR 0006, spek PR 1 dan PR 2, dan isi paket RV-1.4. Tiap tahap dikerjakan atas naskah yang sudah memperbaiki temuan tahap sebelumnya, kecuali tahap 4 dan 5, yang dijalankan bersamaan. Laporan dipadatkan menjadi satu baris per temuan.

Kategori menurut `egm-resolve`: **PROPOSE FIX** (diperbaiki), **CONTEST** (tidak tepat, dengan rujukan), **DECLINE** (dicatat, tidak diperbaiki), **ESCALATE** (diteruskan ke pemiliknya; hanya IR5).

## Tahap 1 · `egm:egm-zoom-out` (1 Blocker, 4 Major, 9 Nit)

| # | Temuan | Keputusan |
| --- | --- | --- |
| 1 | Blocker. Syarat gabung 3 menyuruh menyelesaikan analisis yang menunggu sebelum PR ini dipasang, padahal pekerjaan itulah yang seharusnya berhenti | PROPOSE FIX: dibalik. Jumlahnya dihitung, pekerjaannya tidak diselesaikan lebih dulu, dan HR menugaskan ulang yang masih dibutuhkan (bagian 8) |
| 2 | Major. HR yang menutup wawancara berjalan hanya diperiksa lokasinya, jadi jawaban karyawan yang belum menyetujui teks baru tetap dikirim | PROPOSE FIX: yang menentukan hanya status wawancara. `…/complete` oleh HR juga butuh persetujuan yang berlaku, dan akibatnya untuk HR ditulis di 3.2 |
| 3 | Major. Mengembalikan pengaturan AI lama untuk sementara membuat semua wawancara lain diminta setuju ulang dua kali | PROPOSE FIX: jalan keluarnya hanya menugaskan ulang (3.7). DECLINE untuk opsi baru di `run-analysis.js`: panduan operator sudah mencegah keadaannya |
| 4 | Major. Memasangkan test lewat judulnya tidak terlihat oleh orang yang mengubah test itu | DECLINE untuk sekarang: nomor di judul berarti mengubah sekitar 50 judul di berkas yang sedang diubah PR lain, dan judul di tabel dibaca HR dan legal (bagian 4 nomor 7). PROPOSE FIX untuk penomorannya: "Test 7" dan "Prosedur 1", karena `T-7` sudah dipakai spek lain |
| 5 | Major. Setuju ulang dan tabel janji sebaiknya dua PR | DECLINE: paketnya menetapkan tiga PR. Tabelnya di commit sendiri (bagian 4 nomor 8) |
| 6 | Daftar versi di tiap baris tabel janji bisa dihitung | PROPOSE FIX: kolomnya menjadi jenis persetujuan, dan versi baru hanya menambah baris untuk kalimat baru |
| 7 | Mencocokkan kalimat fakta sesi dengan kode layar lemah, karena kalimatnya disusun dari potongan | PROPOSE FIX: dicocokkan dengan e2e yang memeriksa tampilannya |
| 8 | Tiga dari enam kode lama tidak pernah diperiksa lokasinya | PROPOSE FIX: daftarnya tiga kode |
| 9 | Parameter jenis di `stillAgreed` berlebih | PROPOSE FIX: dibaca dari kodenya, dan berkas `consent-kind.js` tidak jadi dibuat. Satu galat untuk "sudah berubah" dan "belum terbit" |
| 10 | Kode suara di `…/voice/switch` tidak dipakai setuju ulang | PROPOSE FIX untuk kalimat di spek PR 2. DECLINE untuk menghapusnya: rute itu bagian dari spek B19 7.1 |
| 11 | Alasan tidak memeriksa pembetulan jawaban kurang tepat saat suara tersambung | PROPOSE FIX |
| 12 | Wawancara lama di `/api/dna/sessions` tidak bisa ditutup HR seperti yang ditulis | PROPOSE FIX: tertutup juga untuk HR |
| 13 | Dua salinan JSON versi 2 dan seterusnya dibandingkan dengan tangan | PROPOSE FIX: dipasang dari berkas di repo, dan folder itu menjadi arsipnya |
| 14 | RV-6.1 terpicu oleh perubahan ini dan tidak disebut | PROPOSE FIX: dicatat di bagian 9, tidak dikerjakan di sini |

## Tahap 2 · `egm:egm-comprehension` (13 Major, 14 Nit, dan 12 istilah)

Semua PROPOSE FIX. Reviewer hanya membaca spek dan glosarium, dan bisa menceritakan ulang setiap bagian. Yang diperjelas:

- **Definisi:** teks yang berlaku, cakupan, lokasi AI server, penyapu, panduan operator, teks utama dan teks suara, serta letak berkas versi 1. Entri "Kalimat lokasi AI" di `CONTEXT.md` ikut dibetulkan.
- **Yang bertentangan atau punya dua arti:** cara memanggil `stillAgreed`, galat untuk sambungan suara, "menutup" (kini hanya untuk `…/complete`), "kode lama", "wawancara ulang" dan "memulai dari awal", dan satu kalimat yang punya dua penjaga.
- **Batas yang belum disebut di tujuan:** percakapan suara yang tersambung, permintaan AI yang sedang berjalan, dan teks yang dipasang dari luar repo.
- **Yang dikerjakan orang:** pesan untuk HR menyebut langkahnya sendiri, karyawan yang menolak dan yang tidak merespons dipisah, dan alasan tidak menyelesaikan analisis lebih dulu di server yang lokasi AI-nya bukan Singapura.
- **Hubungan dengan spek lain:** koreksi atas spek PR 2 disebut di tempatnya (3.5), dan alasan tiap langkah yang tidak diperiksa ditulis di 3.2.

## Tahap 3 · `egm:egm-design` (8 Major, 6 Nit)

Temuan nomor 2, 3, dan 4 punya satu akar: rancangannya menganggap analisis yang lokasinya tidak cocok sudah tidak bisa dilanjutkan. Perbaikannya satu untuk ketiganya: analisisnya tertahan, dan karyawannya melanjutkannya dengan setuju ulang.

| # | Temuan | Keputusan |
| --- | --- | --- |
| 1 | Major. Setelah "Ketik saja" ditolak dan karyawan setuju ulang, panel suara terbuka lagi dan langsung menyambung | PROPOSE FIX: halaman mengingat pilihan mengetik dan mengulang perpindahannya sebelum panelnya tampil (3.5, 6.4 nomor 6) |
| 2 | Major. Menunggu analisis selesai sambil wawancaranya tetap terbuka masih menghilangkan hasil yang masuk setelah dihitung. Saran: tutup sebentar | PROPOSE FIX dengan cara lain: yang belum selesai tertahan, tidak hilang, jadi tidak perlu ditutup (3.6, bagian 0) |
| 3 | Major. "HR menugaskan ulang" hanya berhasil di satu alur | PROPOSE FIX dengan cara lain: jalan keluarnya setuju ulang, sama untuk semua alur (3.3, 3.4, 3.6). Menugaskan ulang ditolak dengan alasan ini (bagian 4 nomor 9) |
| 4 | Major. Di Training Needs tidak ada yang tahu bahwa analisisnya berhenti, dan temuan dari ringkasan yang sudah dikonfirmasi terbuang | PROPOSE FIX: tidak terbuang lagi. DECLINE untuk menyimpannya tanpa penilaian kedua: layar HR akan menulis "Dua penilaian AI berbeda" (bagian 4 nomor 10). DECLINE untuk layar HR: RV-3.22, dan batasnya ditulis di 3.6 |
| 5 | Major. `locationAgreed` salah menolak setelah versi ketiga | PROPOSE FIX: melihat semua versi yang isinya sama (3.1, 6.1) |
| 6 | Major. Belum ada aturan untuk versi yang mengubah siapa yang melihat hasilnya | PROPOSE FIX: hanya berlaku untuk wawancara yang kode teksnya memuatnya, dan test kalimat lama tetap berjalan (3.8) |
| 7 | Major. Tanda tangan prosedur harus per organisasi | PROPOSE FIX untuk prosedur 1, 2, dan 4. Prosedur 3 dan 5 cukup sekali (3.8) |
| 8 | Major. "Tarik persetujuan" berlaku untuk semua wawancara Training Needs karyawan itu dan tidak bisa dibatalkan | PROPOSE FIX: jangkauannya ditulis di 3.7, dan catatan di layar menyebut bahwa jawaban baru diproses setelah setuju. DECLINE untuk menarik satu wawancara: RV-3.29 |
| 9 | Tanpa teks yang berlaku, karyawan dan HR saling menyuruh menghubungi | PROPOSE FIX lewat pesan untuk HR, yang menyebut Admin Platform (3.2). DECLINE untuk galat kedua: sudah disederhanakan di tahap 1 nomor 9 |
| 10 | Di Core Competencies dan Developmental Needs, `…/restart` tidak kembali ke persetujuan, dan `…/summary/confirm` tidak memeriksa status lebih dulu | PROPOSE FIX untuk keduanya di 3.2. DECLINE untuk memeriksa `…/restart`: rute itu tidak mengirim apa pun. Keputusan ini diganti di tahap 4 dan 5 nomor 5 |
| 11 | Sesi tanpa kode tidak akan pernah cocok bila kodenya dibandingkan dengan `=` | PROPOSE FIX: `IS NOT DISTINCT FROM`, dan test-nya menyelesaikan setuju ulangnya (3.4, 6.2 nomor 4) |
| 12 | Log audit adalah satu-satunya riwayat, tetapi ditulis di luar transaksi | PROPOSE FIX: satu transaksi (3.4, 6.2 nomor 3) |
| 13 | Jawaban yang ditolak hilang di halaman Training Needs yang dibuka sebelum deploy | PROPOSE FIX: ditulis di bagian 8, dan pemasangannya di luar jam kerja |
| 14 | Tidak ada catatan server mana menerima versi mana | PROPOSE FIX: `README.md` di folder berkas teks (3.8) |

## Tahap 4 · `egm:egm-codebase-details` (1 Blocker, 4 Major, 13 Nit) dan tahap 5 · `egm:egm-implementation-readiness` (8 Major, 17 Nit)

Kedua reviewer membaca naskah yang sama beserta kodenya, dan banyak temuannya sama. Karena itu ke-43-nya ditanggapi per pokok. Kesimpulan tahap 5: siap dikerjakan setelah perbaikannya. Semua PROPOSE FIX, kecuali yang ditulis lain.

**Blocker dan Major**

| # | Pokok temuan | Keputusan |
| --- | --- | --- |
| 1 | Blocker. "Tertahan" ditentukan dari kode galat yang tersimpan. Pekerjaan yang sudah gagal karena sebab lain sebelum lokasinya berganti tidak pernah mendapat kode itu, jadi karyawannya tidak pernah diminta setuju ulang | Tertahan menjadi keadaan dengan empat syarat, dijawab satu fungsi di tiap modul (3.6). Test-nya di 6.2 nomor 7 |
| 2 | Pekerjaan yang tertahan tidak berjalan lagi bila lokasinya cocok kembali tanpa setuju ulang, dan pemeriksaannya menghabiskan jatah percobaan | Penyapu memeriksanya lagi tiap jam, tanpa menghitungnya sebagai percobaan (3.6) |
| 3 | Pekerjaan hilang bila API berhenti di antara setuju ulang dan menjalankannya. Setuju ulang juga bisa berpapasan dengan penarikan persetujuan | Diantrekan lagi di transaksi yang sama, dan persetujuan yang ditarik menjadi syaratnya (3.4) |
| 4 | Bentuk `reconsent` dan `renewConsent`, kolom tiap tabel, dan respons tiap modul belum ditulis | Ditulis di 3.4 |
| 5 | Di Core Competencies dan Developmental Needs, layar memanggil `…/restart` lalu `…/turns`. Percakapannya terhapus, lalu langkah berikutnya ditolak | `…/restart` ikut diperiksa (3.2). Ini mengganti keputusan tahap 3 nomor 10 |
| 6 | Kalimat `lim` tentang keputusan promosi belum punya test, dan baru benar setelah PR #96 | "Menunggu PR #96" di barisnya, dengan pemeriksa yang gagal bila barisnya terlupa (3.8) |
| 7 | Test yang direncanakan tidak membuktikan apa-apa: `--limit 0` tidak menjalankan pekerjaan, dan suite suara mengirim byte kosong | `run-analysis.js` mengekspor perakitannya (6.2), dan suara di test-nya bisa dikenali (6.3) |
| 8 | Beberapa perilaku di spek tidak punya test bernama: teks suara, wawancara lama, wawancara yang sudah terkirim, `mode`, penyapu Developmental Needs, isi kotak jawaban, dan baris log audit | Ditambahkan di 6.1, 6.2, dan 6.4 |
| 9 | Urutan memasang versi 2, isi prosedur janji, dan waktu tanda tangannya tidak sama di beberapa bagian | Satu urutan dan satu aturan tanda tangan di 3.8. Langkah dan bukti tiap prosedur ditulis sebagai usulan, dan dipastikan di RV-2.3 |
| 10 | Suara: urutan setelah setuju ulang, keadaan bila pindah ke mengetik gagal, dan mikrofon yang masih menyala belum ditulis | Ditulis di 3.5, dengan e2e-nya di 6.4 nomor 6 |

**Nit**

| # | Pokok temuan | Keputusan |
| --- | --- | --- |
| 11 | Yang dilewati setuju ulang di wawancara ulang (LIM) | Peserta rencana pengukuran tidak diperiksa lagi (3.4) |
| 12 | Kalimat fakta sesi tampil di atas teks untuk wawancara yang sudah selesai | Tidak ditampilkan (3.3). DECLINE untuk "Tidak sekarang": tombolnya tetap berguna |
| 13 | Jawaban yang ditolak bisa muncul di wawancara lain yang dibuka sesudahnya | Hanya dikembalikan bila wawancaranya sama (3.3) |
| 14 | `…/summary/confirm` tidak memeriksa status di dua modul, dan jawaban "sudah dikirim" hanya ada di sana | 3.2 dan 6.2 nomor 1 |
| 15 | Pesan untuk HR dipilih dari perannya, padahal HR juga bisa diwawancarai | Dipilih dari apakah ia menutup wawancara orang lain (3.2) |
| 16 | Atasan dan HR hanya bisa membuka sesi Training Needs | 3.3 |
| 17 | HR tidak melihat sebabnya di `analysisStatus` | 3.6 menyebut `lastError` |
| 18 | Wawancara lama di `/api/dna/sessions` yang tertahan tidak bisa dilanjutkan | DECLINE untuk jalan keluar baru: teksnya tidak pernah ada, dan batasnya ditulis (3.2) |
| 19 | Kalimat `tna-dampak` tentang data yang dipakai AI | Pemeriksaan di `ina-wawancara-dampak` (6.3) |
| 20 | Sumber berkas pemeriksa, cara membandingkan kolom jenis, dan arti `…` | 3.8 |
| 21 | Test penyapu bisa menahan pekerjaan milik suite lain | Aturannya di 6.2 |
| 22 | Hanya tiga test lama yang perlu berubah, bukan tujuh | 6.2 dan bagian 7 |
| 23 | Akibat bila PR ini dibatalkan, dan bila dipasang bersama PR #105 | Dua baris di bagian 8 |
| 24 | Path tipe, e2e, dan dua dokumen lain belum disebut | Bagian 7 |
| 25 | Hubungan dengan isi paket: tabel kode lama, dan skill untuk perubahan web | 3.1 dan bagian 7 |

Tidak ada review spek ulangan. Perbaikan Blocker-nya dijaga test (6.2 nomor 7), dan kedua reviewer yang sama membaca lagi hasilnya di review perubahan. Satu ulangan yang dibolehkan paketnya disimpan untuk review perubahan itu.

## Review perubahan · seluruh kode, teks, dan dokumen PR ini (49 temuan)

Fixed point `4d0a9e07` (PR #105), kepala `fe2fe0ea`. Empat pemeriksa membaca perubahan yang sama tanpa saling melihat hasilnya: dua sub-agen `mattpocock-skills:code-review` (standar repo dan spek) dan dua agen egm. Hasilnya 1 Blocker, 14 Major, dan 34 Nit atau pertimbangan. Tiap temuan dicocokkan dulu ke kodenya. Perbaikan kode dikerjakan dengan test lebih dulu, dan test yang dikuatkan dibuktikan gagal saat kodenya dirusak.

### Standar repo · `mattpocock-skills:code-review` (8 temuan)

"Pelanggaran aturan arsitektur lain tidak ditemukan."

| # | Temuan | Keputusan |
| --- | --- | --- |
| S1 | Aturan. Glosarium menghindari "perbarui persetujuan", tetapi pesan, komentar, dan satu judul test memakainya | PROPOSE FIX: judul dan komentarnya memakai "setuju ulang". Untuk karyawan, "persetujuan Anda perlu diperbarui" lebih mudah dimengerti, jadi glosarium sekarang membolehkannya di pesan |
| S2 | Aturan. Perilaku baru ini tidak di balik flag | DECLINE: pengecualiannya sudah ditulis (3.9), dan menunggu persetujuan Andrian di PR-nya |
| S3 | Spek PR 2 masih menulis "klaim" untuk hal yang sekarang disebut janji | PROPOSE FIX |
| S4 | Syarat setuju ulang ditulis empat kali | PROPOSE FIX: satu fungsi, `needsReconsent` |
| S5 | `requireAgreed` dipanggil di 14 rute, enam di antaranya tepat sesudah `requireActive` | PROPOSE FIX untuk enam rute itu: satu langkah. DECLINE untuk sisanya, karena pemeriksaan di rutenya lebih mudah dilihat daripada di lapisan lain |
| S6 | `again` punya tiga arti, dan `consentFields` juga mengganti langkahnya | PROPOSE FIX: `sessionConsent`, dan parameter `again` di layar dihapus |
| S7 | Label tombol dan susunan blok persetujuan ditulis sama di tiga layar | DECLINE: penyatuan layar wawancara adalah RV-6.1 (bagian 9 spek) |
| S8 | Nama `reconsent` di kode, sedangkan glosarium menghindari "re-consent" | PROPOSE FIX: nama kodenya dicatat di entri glosarium |

### Spek · `mattpocock-skills:code-review` (5 temuan)

Bagian 3.1 sampai 3.4, 3.6, 3.7, 3.9, 6.3, 6.4, dan 7 terpenuhi. Ke-68 kalimat dan judul test di tabel janji cocok.

| # | Temuan | Keputusan |
| --- | --- | --- |
| P1 | Test setuju ulang memeriksa waktu dan ringkasan hanya untuk Training Needs | PROPOSE FIX: juga untuk Core Competencies dan Developmental Needs |
| P2 | Kalimat topik wawancara ukur dampak yang dimulai dari KPI atau OKR belum ada di tabel janji | PROPOSE FIX: barisnya ditambahkan, dengan e2e-nya |
| P3 | Syarat bahwa `learner.home` menyala hanya ada di panduan | PROPOSE FIX di 3.7 dan 3.8 |
| P4 | Pindah ke mengetik tidak diulang setelah setuju ulang bila suaranya ditolak karena sebab lain | PROPOSE FIX: penolakan karena teksnya berganti punya kode sendiri, jadi keduanya bisa dibedakan |
| P5 | Pemeriksa tabel janji meloloskan test yang dilewati (`it.skip.each`) | PROPOSE FIX: test yang dilewati atau dijadikan komentar ditolak |

### `egm:egm-codebase-details` (2 Major, 13 Nit)

"Tidak ada Blocker, dan tidak ada kesalahan Major di kode yang diubah PR ini."

| # | Temuan | Keputusan |
| --- | --- | --- |
| C1 | Major. Kalimat "Asisten AI akan membahas pekerjaan Anda dan kompetensi di jabatan Anda" hanya benar untuk suara. Prompt wawancara ketik tidak punya bagian untuk wawancara tanpa target dan tanpa topik | PROPOSE FIX di `ai/prompts.js`: tujuan yang sama untuk ketik dan suara, masing-masing dengan test-nya |
| C2 | Major. Daftar analisis yang gagal di panduan juga memuat karyawan yang menarik persetujuannya | PROPOSE FIX: disaring, lalu tiap barisnya dicoba dulu dengan perintah `ulang` |
| C3 | Setuju ulang yang berpapasan dengan pemeriksaan tiap jam bisa membuat hasilnya baru diproses paling lama sejam kemudian | DECLINE untuk kodenya, karena hasilnya tetap diproses. Batasnya ditulis di bagian 5 |
| C4 | Panduan menyuruh HR menekan tombol yang belum ada di Training Needs | PROPOSE FIX: perintahnya ditulis, dan tombolnya di RV-3.22 |
| C5 | Sama dengan P5 | PROPOSE FIX |
| C6 | Galat sebuah wawancara tampil di wawancara lain yang dibuka sesudahnya | PROPOSE FIX di layar, dan test yang mengharapkannya diubah |
| C7 | Setelah halaman dimuat ulang, layar tidak lagi tahu bahwa ia sedang pindah ke mengetik. Bila AI gagal membuat pertanyaan setelah setuju ulang, kotak jawabannya hilang | Yang pertama ditulis sebagai batas di 3.5. PROPOSE FIX untuk yang kedua |
| C8 | Contoh baris di 3.8 berbeda dari tabel aslinya | PROPOSE FIX |
| C9 | Tombol pilihan jawaban di Developmental Needs tidak dijaga test | PROPOSE FIX: e2e baru |
| C10 | "Beserta angkanya" tidak diperiksa test yang ditunjuk | PROPOSE FIX: test-nya membandingkan target dan realisasinya |
| C11 | "Satu kalimat alasan" tidak diperiksa test yang ditunjuk | PROPOSE FIX |
| C12 | Sama dengan P2 | PROPOSE FIX |
| C13 | Batas 3×24 jam di Prosedur 4 berbeda dari keterangan di layar **Permintaan data karyawan** | PROPOSE FIX: prosedurnya menjelaskan keduanya |
| C14 | "Kirim dengan catatan" baru muncul setelah jatah mengulang habis, dan bergantung pada sebuah flag | PROPOSE FIX: cara mengoreksi ditulis menurut tahap temuannya |
| C15 | Kueri di panduan ikut menghitung analisis modul lain | PROPOSE FIX |

### `egm:egm-implementation-readiness` (1 Blocker, 12 Major, 8 Nit)

"Belum siap dijalankan": kembali ke rilis lama, pemulihan basis data, mengganti pengaturan AI, wawancara dengan kode lama, dan Prosedur 4.

| # | Temuan | Keputusan |
| --- | --- | --- |
| R1 | Blocker. Bila server dikembalikan ke rilis sebelum ini, menutup wawancara tidak menahan hasil yang menunggu setuju ulang | PROPOSE FIX di kode, test-first, sebagai ganti perintah manual ke basis data: hasil itu disimpan tanpa jadwal percobaan ulang, jadi rilis itu tidak mengulangnya (3.6). Langkahnya di bagian baru panduan, dan dicoba dengan rilis PR #105 |
| R2 | Major. Penarikan dan penghapusan sesudah backup tidak diulang setelah pemulihan | PROPOSE FIX: dicatat sebelum memulihkan, lalu diulang |
| R3 | Major. Langkah mengganti lokasi AI tidak bisa dijalankan di staging dan produksi | PROPOSE FIX: letak pengaturannya, perintahnya, pasangan variabelnya, dan jalan kembalinya |
| R4 | Major. Setelah rilis ini terpasang, tidak ada yang ditugaskan mengurus hasil dari wawancara dengan kode lama | PROPOSE FIX: pemilik infra menghitungnya, lalu HR menghubungi karyawannya |
| R5 | Major. Sama dengan C2. Daftar di Developmental Needs juga harus dibuka per jabatan | PROPOSE FIX |
| R6 | Major. Langkah mengganti nama model bisa berputar tanpa selesai, dan penyedia lain membutuhkan rilis baru | PROPOSE FIX: batas tunggunya, sisa yang boleh ada, dan kapan harus berhenti |
| R7 | Major. Nama model dan lokasi yang berganti bersama hanya ditulis "minta tim produk memeriksa" | PROPOSE FIX: dikerjakan dua kali, lokasinya lebih dulu |
| R8 | Major. Tombol **Tarik persetujuan wawancara** juga butuh modul Training Needs, dan cara menyalakan `learner.home` belum ditulis | PROPOSE FIX di panduan, prosedur, dan contoh onboarding |
| R9 | Major. Koreksi lewat Prosedur 4 bisa menghapus semua wawancara Training Needs karyawan itu | PROPOSE FIX: akibatnya dijelaskan dan disetujui tertulis lebih dulu |
| R10 | Major. Prosedur 4 tidak punya langkah untuk akun yang tidak bisa masuk dan akun HR | PROPOSE FIX |
| R11 | Major. Catatan permintaan di aplikasi terhapus bersama akunnya | PROPOSE FIX: buktinya catatan HR sendiri |
| R12 | Major. Tidak ada yang menyuruh mengulang Prosedur 5 saat modelnya berganti | PROPOSE FIX di panduan |
| R13 | Major. Syarat gabung merujuk patch yang tidak ada di repo | PROPOSE FIX: yang harus dikerjakan ditulis di 3.8 |
| R14 | Pelaku dan urutan langkah 4 sampai 6 saat memasang teks belum jelas | PROPOSE FIX |
| R15 | Cara mengubah tabel janji kurang tiga tindakan | PROPOSE FIX |
| R16 | Sama dengan C15 | PROPOSE FIX |
| R17 | Undangan tidak selalu bisa dibatalkan, dan pengingatnya tetap terkirim | PROPOSE FIX di Prosedur 1 |
| R18 | Sama dengan C13 | PROPOSE FIX |
| R19 | Pemberitahuan di Prosedur 2 tidak memuat semua tujuan dan penerima hasilnya | PROPOSE FIX |
| R20 | Tindakan perbaikan tetap ada setelah data wawancaranya dihapus | PROPOSE FIX: HR memeriksanya sesudah penghapusan |
| R21 | Berkas server yang tidak disebut di panduan | DECLINE: milik pemilik infra, dan disampaikan ke mereka |

Perintah di panduan yang berubah dicoba pada API sungguhan dengan basis data coba: mengganti lokasi AI, mencari dan mengulang hasil yang tertahan, menutup dan membuka wawancara, kembali ke rilis PR #105 lalu ke rilis ini lagi, dan mencatat penarikan sebelum memulihkan backup.

## Ulangan review perubahan (30 temuan)

Satu ulangan, dikerjakan dua agen egm baru atas perbaikan di atas (`fe2fe0ea..b6fbf69d`). Hasilnya tanpa Blocker, 14 Major, dan 16 Nit, hampir semuanya di panduan operator dan Prosedur 4. Tiap temuan dicocokkan lagi ke kodenya. Batas review paket ini habis dengan ulangan ini.

### `egm:egm-codebase-details` (2 Major, 6 Nit)

"Aman digabung setelah D1 dan D2 diperbaiki."

| # | Temuan | Keputusan |
| --- | --- | --- |
| K1 | Bila tiket suara ditolak lalu karyawan membuka wawancara lain, pesan wawancara yang ditinggalkan bisa tampil di sana | PROPOSE FIX, test-first. Yang ikut terbawa ternyata bukan hanya pesannya, juga isi wawancaranya. Layar sekarang mengabaikan jawaban server untuk wawancara yang sudah ditinggalkan |
| T1 | Pemeriksa tabel janji meloloskan test di dalam komentar blok dan di dalam kelompok yang dilewati | PROPOSE FIX, test-first |
| D1 | Major. Karyawan yang datanya dihapus hanya bisa ditugaskan lagi bila dua flag menyala | PROPOSE FIX: kelima flag yang dibutuhkan Prosedur 4 ditulis di panduan, dokumen onboarding, dan contohnya |
| D2 | Major. Jatah tiga wawancara dihitung dari tiap kali mulai, termasuk **Ulangi wawancara**, dan baru ketahuan habis setelah datanya dihapus | PROPOSE FIX: tim produk memeriksa jatahnya sebelum datanya dihapus |
| D3 | Klasifikasi temuan yang sudah ditinjau masih bisa diubah selama belum ditindaklanjuti | PROPOSE FIX |
| D4 | **Kirim dengan catatan** tidak tampil bila mengulang ditolak karena undangannya berakhir atau jatah gapnya habis | PROPOSE FIX: jalan keluar untuk kedua keadaan itu ditulis |
| D5 | `AI_ALLOW_GLOBAL_PROFILE` juga dibutuhkan `BEDROCK_PROFILE_SCOPE=global` | PROPOSE FIX |
| D6 | Sama dengan IR4 | PROPOSE FIX |

### `egm:egm-implementation-readiness` (12 Major, 10 Nit)

"Siap setelah perbaikan; dahulukan IR3 dan IR10."

| # | Temuan | Keputusan |
| --- | --- | --- |
| IR1 | Major. Tidak ada langkah yang membuktikan model AI yang baru bisa dipanggil | PROPOSE FIX: staging dulu, lalu satu wawancara dicoba di organisasi uji |
| IR2 | Major. `BEDROCK_REGION` ada di satu berkas untuk kedua server, jadi staging berganti begitu PR-nya digabung | PROPOSE FIX |
| IR3 | Major. Baris "karyawan membatalkan permintaan hapus" bisa terbaca sebagai permintaan hapus | PROPOSE FIX: arti tiap baris ditulis di langkah 6 pemulihan |
| IR4 | Major. Setelah pemulihan, tombol hapus tidak ada bila permintaannya ikut hilang | PROPOSE FIX |
| IR5 | Major. Runbook milik infra belum merujuk panduan ini | ESCALATE: berkasnya milik pemilik infra, dan disampaikan ke mereka |
| IR6 | Major. "Dengan token HR" terbaca seperti menyuruh HR menyerahkan tokennya | PROPOSE FIX: HR menjalankannya sendiri, dipandu tim produk |
| IR7 | Major. Tugas pemilik infra setelah rilis ini hanya disebut di akhir bagian 6 | PROPOSE FIX: pindah ke bagian 5 |
| IR8 | Major. Atasan, HR, dan Admin Organisasi tidak bisa membuka layar yang disebut Prosedur 4 bila dua flag lain mati | PROPOSE FIX, bersama D1 |
| IR9 | Major. Karyawan yang tidak bisa masuk juga membutuhkan bantuan untuk penarikan dan salinan | PROPOSE FIX |
| IR10 | Major. Sama dengan D1 dan D2 | PROPOSE FIX |
| IR11 | Major. Setelah datanya dihapus, HR tidak bisa tahu tindakan perbaikan mana yang memuat jawabannya | PROPOSE FIX: judul temuannya dicatat sebelum dihapus |
| IR12 | Major. Organisasi yang dibuat dari konsol tidak punya akun Admin Platform, jadi perintah flag di panduan tidak bisa dipakai | PROPOSE FIX: lewat berkas onboarding |
| IR13 | Butir di berkas server | DECLINE: milik pemilik infra, dan disampaikan ke mereka |
| IR14 | Bila pemulihannya sudah berjalan, datanya masih ada di backup pengaman | PROPOSE FIX |
| IR15 | Token dari setelah backup tidak berlaku setelah pemulihan | PROPOSE FIX |
| IR16 | Kill switch yang dimatikan setelah backup juga kembali menyala | PROPOSE FIX |
| IR17 | `git fetch` dulu sebelum memeriksa SHA rilis | PROPOSE FIX |
| IR18 | Kalimat pembuka bagian pemulihan bisa terbaca terbalik | PROPOSE FIX |
| IR19 | Menu karyawan di Developmental Needs bernama **Wawancara pengembangan** | PROPOSE FIX |
| IR20 | `legalStatus` tidak ada di catatan pemasangan | PROPOSE FIX: dibandingkan dengan berkasnya |
| IR21 | Cara menjalankan kueri di server belum ditulis | PROPOSE FIX |
| IR22 | Di Core Competencies tombol batalnya ada di dalam **Lainnya** | PROPOSE FIX |

Beberapa kalimat panduan yang tidak dibutuhkan pembacanya juga dibuang. Perintah menyalakan ulang di panduan sekarang ikut membuat ulang container web, karena alamat API hanya dicarinya saat menyala. Perintah itu belum bisa dicoba tanpa server, jadi dicoba dulu di staging.

## Verifikasi

- **Gate atas kode akhirnya:** test API 139 suite, 1.953 lulus. Test layar 605 lulus, ditambah satu test untuk K1 yang ditulis sesudahnya. Lint dan build lulus.
- **Test lebih dulu:** tiap perbaikan kode di atas punya test yang merah sebelum diperbaiki. Test yang sudah hijau sejak ditulis dibuktikan dengan mutasi: kodenya diubah sengaja, dan test-nya menjadi merah.
- **Panduan operator bagian 5:** perintah dan kuerinya dijalankan pada API sungguhan dengan basis data coba, dari panduannya sendiri. Yang belum bisa dicoba tanpa server hanya perintah menyalakan ulang container.
- **Kembali ke rilis sebelum setuju ulang:** dicoba dengan rilis PR #105 di atas basis data yang sama. Empat hasil yang tertahan tidak diproses rilis itu, sedangkan satu pembanding yang disimpan tanpa penanda tertahan diproses. Setelah rilis ini dipasang lagi, hasilnya berjalan sesudah karyawannya setuju ulang, dan yang belum setuju tetap tertahan.
- **Digabung dengan PR lain:** dicoba menurut urutan gabung calon kandidat (sesudah PR #105, lalu #92 dan #91) dan di atas PR uji #98. Test API 2.083 lulus menurut urutan itu, dan 2.211 di atas #98. Test layar 647 dan 702 lulus. Bentrok dan test yang disesuaikan ada di bagian 8 spek.
