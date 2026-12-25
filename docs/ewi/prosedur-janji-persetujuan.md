# Prosedur janji persetujuan

Paket RV-1.4. Sebagian kalimat di teks persetujuan wawancara AI bergantung pada orang, jadi aplikasi tidak bisa menjaganya. Kalimat itu dijaga lima prosedur di bawah. Pasangan lengkap tiap kalimat dan penjaganya ada di [tabel janji](janji-persetujuan.md).

**Belum ditandatangani.** Pemilik, langkah, dan bukti di sini usulan tim produk. Semuanya dipastikan bersama legal dan pemiliknya sebelum teks final dipasang (paket RV-2.3).

| Prosedur | Pemilik | Ditandatangani |
| --- | --- | --- |
| 1, 2, dan 4 | HR organisasi | Di tiap organisasi, sebelum wawancaranya dinyalakan untuk karyawan sungguhan di sana |
| 3 dan 5 | Elite Academy | Satu kali, sebelum teks final yang pertama dipasang |

Lembar bertanda tangan dan buktinya disimpan bersama dokumen legal, bukan di repo. Bila langkahnya berubah, pemiliknya menandatangani lagi.

## Prosedur 1: Ikut wawancara itu sukarela

**Kalimatnya** (semua wawancara):

- "Ikut wawancara ini sukarela."
- "Menolak atau berhenti tidak berdampak pada penilaian atau status kerja Anda."

**Pemilik:** HR organisasi.

**Langkah:**

1. Sebelum undangan pertama, HR memberi tahu karyawan dan atasan secara tertulis bahwa wawancaranya sukarela. Pemberitahuan itu menyebut orang HR yang bisa dihubungi.
2. HR dan atasan boleh mengingatkan karyawan yang belum ikut, tanpa menyebut akibat apa pun. Ikut wawancara tidak menjadi syarat penilaian, kenaikan gaji, promosi, atau pelatihan.
3. HR dan atasan bisa melihat siapa yang sudah selesai dan siapa yang belum. Status itu tidak dibahas dalam penilaian dan tidak dicatat di berkas karyawan.
4. Karyawan yang menolak tidak perlu memberi alasan. Undangannya dibatalkan oleh yang menugaskan, atau dibiarkan.
5. Karyawan yang merasa ditekan melapor ke orang HR di langkah 1. HR menindaklanjutinya dan mencatat hasilnya.

**Bukti:** pemberitahuan tertulis dengan tanggal dan penerimanya, serta catatan laporan dan tindak lanjutnya.

## Prosedur 2: Hasilnya bukan penilaian kinerja, dan tidak dipakai untuk sanksi atau promosi

**Kalimatnya:**

- Training Needs dan Core Competencies: "Wawancara ini bukan penilaian kinerja dan tidak dipakai untuk sanksi atau keputusan promosi."
- Wawancara ulang hasil pelatihan: "Hasilnya dibandingkan dengan data kinerja untuk menilai dampak program pelatihan, bukan dasar penilaian kinerja Anda, dan tidak dipakai untuk sanksi atau keputusan promosi."
- Developmental Needs: "Wawancara ini bukan penilaian kinerja." dan "Wawancara ini bukan penilaian kinerja Anda."

Yang dijaga aplikasi hanya rekomendasi promosinya sendiri. Prosedur ini untuk keputusan yang diambil orang, di dalam maupun di luar ELGOS.

**Pemilik:** HR organisasi.

**Langkah:**

1. Sebelum wawancaranya dinyalakan, HR memberi tahu semua orang yang bisa melihat hasilnya bahwa hasil itu hanya untuk rencana belajar, tindakan perbaikan, dan menilai program pelatihan. Mereka adalah HR, atasan, dan penanggung jawab tindakan perbaikan.
2. Temuan, skor, ringkasan, dan status wawancara tidak menjadi bahan penilaian kinerja, dan tidak dikutip di berkas sanksi atau usulan promosi.
3. Yang memimpin rapat penilaian, sanksi, atau promosi menolak bahan yang berasal dari wawancara.
4. Bila hasil wawancara ternyata sudah terpakai, keputusannya ditinjau ulang tanpa bahan itu. HR mencatat kejadian dan tindak lanjutnya.

**Bukti:** pemberitahuan tertulis dengan tanggal dan penerimanya, serta catatan kejadian dan tindak lanjutnya.

## Prosedur 3: Tim teknis hanya untuk memperbaiki masalah teknis

**Kalimatnya** (Training Needs): "Tim teknis ETA (Elite Academy): hanya untuk memperbaiki masalah teknis."

Akun Admin Platform tidak bisa membuka isi wawancara di aplikasi. Prosedur ini untuk orang yang merawat server dan basis datanya.

**Pemilik:** Elite Academy.

**Langkah:**

1. Masalah ditelusuri dulu tanpa membuka isi wawancara, misalnya dari pesan galat, waktu kejadian, dan ID sesinya, atau dengan mengulangnya memakai data uji.
2. Bila isinya tetap harus dibuka, penanggung jawab teknis menyetujuinya lebih dulu secara tertulis. Persetujuan itu menyebut masalahnya, sesi siapa yang dibuka, siapa yang membukanya, dan batas waktunya.
3. Yang dibuka hanya sesi yang disebut di sana. Isinya tidak disalin ke tiket, percakapan tim, laptop, atau alat AI.
4. Setelah masalahnya selesai, salinan yang terpaksa dibuat dihapus, dan penanggung jawab teknis memberi tahu HR organisasi itu sesi siapa yang dibuka dan alasannya.

**Bukti:** satu catatan untuk tiap kejadian, berisi persetujuan di langkah 2 dan penutupan di langkah 4.

## Prosedur 4: Menarik persetujuan dan meminta salinan, koreksi, atau penghapusan lewat HR

**Kalimatnya** (Training Needs): "Anda bisa menarik persetujuan, meminta salinan, atau meminta data Anda dikoreksi atau dihapus dengan menghubungi HR."

Karyawan bisa mengerjakan sebagian sendiri di **Hasil saya**, kartu **Data saya**, bila flag `learner.home` menyala di organisasinya. HR belum punya tombol untuk menarik persetujuan atau mengunduh salinan atas nama karyawan (paket RV-3.29). Sampai tombol itu ada, HR memandu karyawan di halaman tersebut, jadi flag itu harus menyala di organisasi yang memakai wawancara Training Needs.

**Pemilik:** HR organisasi.

**Langkah:**

1. HR menetapkan satu alamat untuk permintaan data dan mencantumkannya di pemberitahuan Prosedur 1.
2. Permintaan dicatat pada hari diterima: siapa, meminta apa, dan kapan. HR memastikan permintaannya memang dari karyawan itu.
3. HR memenuhinya paling lambat 3×24 jam setelah diterima, lalu memberi tahu karyawannya. Batas untuk koreksi, salinan, dan penarikan persetujuan berasal dari UU 27/2022 pasal 30, 32, dan 40. Batas untuk penghapusan sama dengan yang ditampilkan aplikasi.

| Permintaan | Cara memenuhinya |
| --- | --- |
| Menarik persetujuan | Karyawan menekan **Tarik persetujuan wawancara**. Semua wawancara Training Needs miliknya berhenti dan hasilnya tidak diproses lagi. Penarikan ini tidak bisa dibatalkan, tetapi HR bisa mengundangnya lagi. HR lalu menutup permintaannya di **Permintaan data karyawan**, dengan **Tutup** atau **Tutup dan hapus data wawancara** sesuai keinginan karyawan |
| Salinan | Karyawan menekan **Unduh data saya**. Berkasnya memuat percakapan lengkap, yang tidak bisa dilihat HR |
| Koreksi | Sebelum mengirim ringkasannya, karyawan mengulang wawancara atau menulis catatan untuk HR. Selama temuannya belum ditinjau, HR bisa mengubah atau menolaknya. Sesudah itu, data wawancaranya dihapus lewat penarikan persetujuan, lalu karyawan diundang lagi |
| Penghapusan | Karyawan menekan **Kirim permintaan hapus**, lalu HR menekan **Hapus akun dan data karyawan** di **Permintaan data karyawan**. Untuk menghapus data wawancara Training Needs saja, pakai penarikan persetujuan |

**Bukti:** daftar di **Permintaan data karyawan**, dan catatan HR untuk permintaan yang datang langsung.

## Prosedur 5: Percakapan tidak dipakai untuk melatih model AI

**Kalimatnya** (semua wawancara): "Percakapan disimpan terenkripsi dan tidak dipakai untuk melatih model AI." Di Training Needs bunyinya "Percakapan Anda disimpan terenkripsi dan tidak dipakai untuk melatih model AI." Bagian "disimpan terenkripsi" dijaga test.

Kedua penyedia AI menyatakan hal yang sama, dicek 26 Desember 2026: [AWS](https://aws.amazon.com/bedrock/faqs/) untuk isi permintaan dan jawaban di Amazon Bedrock, dan [Google Cloud](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/data-governance) untuk data pelanggan di layanan AI-nya, kecuali pelanggannya mengizinkan.

**Pemilik:** Elite Academy.

**Langkah:**

1. Penanggung jawab teknis membaca syarat layanan kedua penyedia dan menyimpan salinannya beserta tanggalnya. Ini dikerjakan sebelum teks final yang pertama dipasang, setiap kali penyedia atau modelnya berganti, dan sedikitnya sekali setahun.
2. Pada saat yang sama, ia memastikan akun AWS dan Google Cloud milik ELGOS tidak mengizinkan datanya dipakai untuk melatih model, dan tidak ada pelatihan model yang memakai data wawancara.
3. Tim Elite Academy tidak memakai percakapan karyawan untuk melatih model, mengisi contoh di prompt, atau membuat data uji. Data uji selalu fiktif.

**Bukti:** salinan syarat layanan yang bertanggal, dan catatan pemeriksaan akunnya.

"Tidak dipakai untuk melatih" tidak berarti "tidak disimpan penyedianya". Penyedia bisa menyimpan isi permintaan untuk sementara, misalnya untuk mencegah penyalahgunaan. Teks persetujuan tidak menjanjikan sebaliknya, dan jawaban HR kepada karyawan juga tidak.
