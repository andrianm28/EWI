# Tabel janji teks persetujuan

Paket RV-1.4. Sebelum wawancara AI, karyawan membaca teks persetujuan. Tabel di dokumen ini memasangkan tiap kalimatnya dengan penjaganya: test yang gagal bila aplikasi melanggar kalimat itu, atau prosedur bila yang menepatinya orang. Cara menulis dan memasang teksnya ada di [panduan operator](teks-persetujuan.md), dan aturan lengkap tabel ini di [spek PR 3](../designs/rv-1-4-pr3-setuju-ulang.md) bagian 3.8.

Isi kolom Penjaga, yang bisa lebih dari satu:

- `Test N`: test di bagian 2. Semua test dijalankan CI di tiap PR.
- `Prosedur N`: langkah yang ditandatangani pemiliknya, di [prosedur janji](prosedur-janji-persetujuan.md).
- `Menunggu PR #N`: penjaganya datang bersama PR itu, yang belum digabung.
- `Bukan janji: …`: kalimatnya tidak menjanjikan apa pun, beserta alasannya.

**Yang diperiksa otomatis.** `npm test` gagal bila ada kalimat teks yang belum punya baris, baris yang jenis atau penjaganya tidak cocok, judul test yang berganti, atau PR yang ditunggu ternyata sudah masuk. Pesannya menyebut kalimatnya.

**Yang dinilai orang saat PR direview:** apakah penjaganya memang cukup untuk kalimat itu, dan apakah ada kalimat baru di layar yang belum masuk bagian 3. Nama model dan penyedia AI di dalam kalimat (Claude, Google Gemini Live) juga tidak dijaga test, karena aplikasi hanya membandingkan lokasinya. Yang menjaganya langkah penggantian model di bagian 5 panduan operator.

**Mengubah tabel ini:**

- **Teks versi baru:** simpan berkasnya di [`teks-persetujuan/`](teks-persetujuan/README.md), lalu tambahkan baris untuk kalimat yang belum ada. Baris kalimat versi lama tetap ada, karena data karyawan yang menyetujuinya masih tersimpan.
- **Baris baru:** kolom Jenis ditulis menurut abjad. Test baru memakai nomor berikutnya di bagian 2, dan tiap nomor di sana dipakai paling sedikit satu kalimat.
- **Penjaganya datang bersama PR lain:** tulis `Menunggu PR #N`, dan tambahkan tanda bahwa PR itu sudah masuk ke `prSudahAda` di `apps/api/tests/unit/janji-persetujuan.test.js`.
- **Test berganti judul atau pindah berkas:** ubah juga barisnya di bagian 2.
- **Aplikasi berubah sehingga sebuah kalimat tidak benar lagi:** jangan ubah barisnya. Pasang teks yang sudah disesuaikan lebih dulu (bagian 5 panduan operator).

## 1. Kalimat teks persetujuan

Urutannya: tujuan wawancara, jalannya, siapa yang melihat apa, hak karyawan, lokasi AI, suara, dan pernyataan di kotak centang. Arti kode di kolom Jenis ada di awal panduan operator.

| Kalimat | Jenis | Penjaga |
| --- | --- | --- |
| Wawancara ini memetakan pemahaman Anda tentang visi, misi, dan nilai perusahaan. | `cca-karyawan`, `cca-pimpinan` | Test 1, Test 2 |
| Wawancara ini memetakan posisi pengembangan Anda pada tingkat Basic, Intermediate, dan Advanced di jabatan Anda untuk rencana belajar. | `dna-posisi` | Test 3, Test 4 |
| Wawancara ini mencari tahu cara Anda menjalankan kompetensi utama jabatan Anda untuk rencana belajar. | `dna-pareto` | Test 72, Test 73 |
| Wawancara ini memvalidasi kamus kompetensi untuk jabatan di tim Anda: kompetensi, tingkat Basic, Intermediate, Advanced, dan target tiap modul. | `dna-validasi` | Test 5 |
| Wawancara ini membantu perusahaan memahami apa yang menghambat pekerjaan Anda dan dukungan apa yang Anda butuhkan, misalnya pelatihan, alat kerja, atau perbaikan proses. | `tna` | Test 6, Test 7 |
| Wawancara ulang ini membantu perusahaan menilai apakah tindakan perbaikan sudah membantu pekerjaan Anda, dan dukungan apa yang masih Anda butuhkan. | `tna-dampak` | Test 8 |
| Wawancara ini mengukur apakah hasil pelatihan masih terpakai di pekerjaan Anda. | `lim` | Test 9, Test 10 |
| Wawancara ini bukan penilaian kinerja dan tidak dipakai untuk sanksi atau keputusan promosi. | `cca-karyawan`, `cca-pimpinan`, `tna`, `tna-dampak` | Test 11, Prosedur 2 |
| Wawancara ini bukan penilaian kinerja. | `dna-posisi` | Prosedur 2 |
| Wawancara ini bukan penilaian kinerja Anda. | `dna-validasi` | Prosedur 2 |
| Hasilnya dibandingkan dengan data kinerja untuk menilai dampak program pelatihan, bukan dasar penilaian kinerja Anda, dan tidak dipakai untuk sanksi atau keputusan promosi. | `lim` | Test 10, Test 71, Prosedur 2 |
| Anda bisa memilih jawaban yang disarankan atau menulis sendiri. | `cca-karyawan`, `cca-pimpinan`, `dna-posisi`, `dna-validasi` | Test 1, Test 12, Test 13, Test 70 |
| Anda bisa memilih salah satu jawaban atau menulis sendiri. | `lim` | Test 9, Test 14 |
| Asisten AI menanyakan contoh nyata pekerjaan Anda. | `dna-pareto` | Test 74 |
| Jawab dengan kata-kata Anda sendiri. | `dna-pareto` | Test 72, Test 74 |
| Anda bercakap dengan asisten AI. | `tna`, `tna-dampak` | Test 6 |
| Anda bisa berhenti dan melanjutkan nanti. | `tna`, `tna-dampak` | Test 15, Test 16 |
| Asisten AI memakai topik wawancara ini, daftar kompetensi jabatan Anda, dan, bila ada, target kerja Anda yang belum tercapai beserta angkanya. | `tna` | Test 6, Test 17, Test 18 |
| Asisten AI memakai topik wawancara ini dan daftar kompetensi jabatan Anda. | `tna-dampak` | Test 19 |
| Setelah itu AI meringkas jawaban Anda per tema. | `cca-karyawan`, `cca-pimpinan` | Test 1 |
| Setelah itu AI meringkas jawaban Anda. | `dna-pareto`, `dna-posisi`, `dna-validasi` | Test 3, Test 5, Test 72 |
| Anda memeriksa ringkasan sebelum dikirim, dan bisa mengulang wawancara satu kali. | `cca-karyawan`, `cca-pimpinan`, `dna-pareto`, `dna-posisi`, `dna-validasi` | Test 5, Test 20, Test 21, Test 72, Test 81 |
| Setelah Anda mengirimnya, AI mengusulkan skor per kompetensi dari seluruh percakapan, bukan dari ringkasan itu. | `dna-pareto`, `dna-posisi` | Test 3, Test 72 |
| HR meninjau usulan skor itu sebelum dipakai. | `dna-pareto`, `dna-posisi` | Test 3, Test 4, Test 75 |
| Setelah pertanyaan terakhir, AI memberi skor per kompetensi dengan satu kalimat alasan. | `lim` | Test 14, Test 22 |
| Wawancara tidak bisa diulang. | `lim` | Test 23 |
| Setelah selesai, AI menyusun temuan dari jawaban Anda. | `tna`, `tna-dampak` | Test 24 |
| Temuan bisa memuat kutipan singkat dari jawaban Anda. | `tna`, `tna-dampak` | Test 24 |
| Tim HR meninjau temuan itu sebelum dipakai. | `tna`, `tna-dampak` | Test 7, Test 25 |
| Anda: percakapan selama wawancara berlangsung, dan ringkasannya. | `cca-karyawan`, `cca-pimpinan`, `dna-pareto`, `dna-posisi`, `dna-validasi` | Test 1, Test 21, Test 26, Test 79 |
| Anda: percakapan selama wawancara berlangsung. | `lim` | Test 14 |
| Anda: seluruh percakapan, dan rencana belajar yang dibuat HR dari temuan itu. | `tna`, `tna-dampak` | Test 27, Test 28 |
| HR: status selesai atau belum, dan angka gabungan seluruh karyawan (paling sedikit 5 orang), bukan jawaban Anda per orang. | `cca-karyawan` | Test 2, Test 29 |
| HR: status selesai atau belum, ringkasan per tema, dan angka kesepakatan para pimpinan, bukan percakapan lengkap. | `cca-pimpinan` | Test 2, Test 26, Test 29 |
| HR: status selesai atau belum, usulan skor per kompetensi, dan alasan singkatnya, yang bisa memuat kutipan singkat dari jawaban Anda, bukan percakapan lengkap. | `dna-pareto`, `dna-posisi` | Test 4, Test 21, Test 79 |
| HR: status selesai atau belum, dan usulan perubahan kamus beserta alasan singkat yang diringkas AI dari jawaban Anda, bukan percakapan lengkap. | `dna-validasi` | Test 21, Test 30 |
| HR: status selesai atau belum, serta skor dan alasan singkat per kompetensi, bukan percakapan Anda. | `lim` | Test 10 |
| HR: status wawancara, temuan dari wawancara, dan catatan yang Anda tulis untuk HR, bukan percakapan lengkap Anda. | `tna`, `tna-dampak` | Test 24, Test 31, Test 32 |
| Atasan Anda: hanya status selesai atau belum. | `cca-karyawan`, `cca-pimpinan` | Test 26, Test 33 |
| Atasan langsung: status selesai atau belum. | `dna-pareto`, `dna-posisi` | Test 34, Test 79 |
| Skor yang disetujui HR masuk rencana pengembangan Anda dan dapat dilihat atasan langsung. | `dna-pareto`, `dna-posisi` | Test 4, Test 35, Test 73 |
| Skor yang disetujui HR dapat menjadi salah satu dasar rekomendasi promosi. | `dna-pareto` | Test 75, Test 76, Prosedur 2 |
| Keputusannya tetap di tangan atasan dan HR. | `dna-pareto` | Test 77, Test 78 |
| Atasan Anda: jumlah anggota tim yang sudah diwawancara dan angka rata-rata tim per kompetensi, bukan percakapan atau alasan skor Anda. | `lim` | Test 10, Test 36 |
| Bila rata-rata sebuah kompetensi baru berasal dari Anda sendiri, angkanya sama dengan skor Anda. | `lim` | Test 36 |
| Atasan langsung: status wawancara, temuan yang sudah ditinjau HR, serta rencana belajar Anda dan kemajuannya, bukan percakapan lengkap Anda. | `tna`, `tna-dampak` | Test 25, Test 31, Test 37, Test 38 |
| Penanggung jawab tindakan perbaikan dan atasannya: tindakan yang dibuat HR dari temuan itu, termasuk judul temuannya. | `tna`, `tna-dampak` | Test 39, Test 40 |
| Tim teknis ETA (Elite Academy): hanya untuk memperbaiki masalah teknis. | `tna`, `tna-dampak` | Test 41, Prosedur 3 |
| Percakapan disimpan terenkripsi dan tidak dipakai untuk melatih model AI. | `cca-karyawan`, `cca-pimpinan`, `dna-pareto`, `dna-posisi`, `dna-validasi`, `lim` | Test 14, Test 42, Test 43, Test 79, Prosedur 5 |
| Percakapan Anda disimpan terenkripsi dan tidak dipakai untuk melatih model AI. | `tna`, `tna-dampak` | Test 44, Prosedur 5 |
| Ikut wawancara ini sukarela. | `cca-karyawan`, `cca-pimpinan`, `dna-pareto`, `dna-posisi`, `dna-validasi`, `lim`, `tna`, `tna-dampak` | Prosedur 1 |
| Menolak atau berhenti tidak berdampak pada penilaian atau status kerja Anda. | `cca-karyawan`, `cca-pimpinan`, `dna-pareto`, `dna-posisi`, `dna-validasi`, `lim`, `tna`, `tna-dampak` | Prosedur 1 |
| Anda bisa menarik persetujuan, meminta salinan, atau meminta data Anda dikoreksi atau dihapus dengan menghubungi HR. | `tna`, `tna-dampak` | Test 45, Test 46, Test 47, Prosedur 4 |
| Mohon tidak menuliskan informasi kesehatan, keyakinan, atau data pribadi orang lain. | `cca-karyawan`, `cca-pimpinan`, `dna-pareto`, `dna-posisi`, `dna-validasi`, `lim`, `tna`, `tna-dampak` | Bukan janji: permintaan kepada karyawan |
| Percakapan diproses oleh model AI Claude melalui Amazon Web Services di Singapura. | `cca-karyawan`, `cca-pimpinan`, `dna-pareto`, `dna-posisi`, `dna-validasi`, `lim` | Test 48, Test 49, Test 50, Test 51 |
| Percakapan diproses oleh model AI Claude melalui Amazon Web Services di Jakarta, Indonesia. | `cca-karyawan`, `cca-pimpinan`, `dna-pareto`, `dna-posisi`, `dna-validasi`, `lim` | Test 48, Test 49, Test 50, Test 51 |
| Percakapan diproses oleh model AI Claude melalui Amazon Web Services. | `cca-karyawan`, `cca-pimpinan`, `dna-pareto`, `dna-posisi`, `dna-validasi`, `lim` | Test 48, Test 49, Test 50, Test 51 |
| Pemrosesannya bisa terjadi di pusat data AWS di negara lain di Asia Pasifik. | `cca-karyawan`, `cca-pimpinan`, `dna-pareto`, `dna-posisi`, `dna-validasi`, `lim`, `tna`, `tna-dampak` | Test 48, Test 49, Test 50, Test 51 |
| Pemrosesannya bisa terjadi di pusat data AWS di negara lain, termasuk Amerika Serikat dan Eropa. | `cca-karyawan`, `cca-pimpinan`, `dna-pareto`, `dna-posisi`, `dna-validasi`, `lim`, `tna`, `tna-dampak` | Test 48, Test 49, Test 50, Test 51 |
| Percakapan Anda diproses oleh model AI Claude melalui Amazon Web Services di Singapura. | `tna`, `tna-dampak` | Test 48, Test 49, Test 50, Test 51 |
| Percakapan Anda diproses oleh model AI Claude melalui Amazon Web Services di Jakarta, Indonesia. | `tna`, `tna-dampak` | Test 48, Test 49, Test 50, Test 51 |
| Percakapan Anda diproses oleh model AI Claude melalui Amazon Web Services. | `tna`, `tna-dampak` | Test 48, Test 49, Test 50, Test 51 |
| Dengan suara, AI bertanya dengan suara dan Anda menjawab lewat mikrofon. | `tna-suara` | Test 52 |
| Anda bisa pindah ke mengetik kapan saja. | `tna-suara` | Test 53 |
| Google Gemini Live juga menerima topik wawancara ini, daftar kompetensi jabatan Anda, dan, bila ada, target kerja Anda yang belum tercapai beserta angkanya. | `tna-suara` | Test 18, Test 54 |
| ELGOS tidak menyimpan rekaman suara, hanya teks percakapannya, yang disimpan terenkripsi. | `tna-suara` | Test 44, Test 55 |
| Selama wawancara suara, suara dan percakapan Anda diproses oleh Google Gemini Live di Google Cloud wilayah Mumbai, India, atau, bila wilayah itu sedang tidak tersedia, wilayah Amerika Serikat. | `tna-suara` | Test 56, Test 57, Test 58, Test 59 |
| Selama wawancara suara, suara dan percakapan Anda diproses oleh Google Gemini Live di Google Cloud wilayah Mumbai, India. | `tna-suara` | Test 56, Test 57, Test 58, Test 59 |
| Selama wawancara suara, suara dan percakapan Anda diproses oleh Google Gemini Live di Google Cloud wilayah Amerika Serikat. | `tna-suara` | Test 56, Test 57, Test 58, Test 59 |
| Selama wawancara suara, suara dan percakapan Anda diproses oleh Google Gemini Live di Google Cloud wilayah Amerika Serikat, atau, bila wilayah itu sedang tidak tersedia, wilayah Mumbai, India. | `tna-suara` | Test 56, Test 57, Test 58, Test 59 |
| Saya sudah membaca keterangan di atas dan setuju mengikuti wawancara. | `cca-karyawan`, `cca-pimpinan`, `dna-pareto`, `dna-posisi`, `dna-validasi`, `tna`, `tna-dampak` | Bukan janji: pernyataan karyawan di kotak centang |
| Saya sudah membaca keterangan di atas dan setuju mengikuti wawancara ulang. | `lim` | Bukan janji: pernyataan karyawan di kotak centang |
| Saya setuju suara saya diproses seperti dijelaskan di atas. | `tna-suara` | Bukan janji: pernyataan karyawan di kotak centang |

## 2. Test

Tanda `%s` dan `%j` di judul diisi saat test berjalan, satu test untuk tiap nilainya.

| Nomor | Berkas | Judul |
| --- | --- | --- |
| 1 | `apps/api/tests/integration/cca-wawancara.test.js` | pimpinan: persetujuan, empat pertanyaan, ringkasan per tema, konfirmasi; setelah itu bisa menugaskan tim |
| 2 | `apps/api/tests/integration/cca-wawancara.test.js` | angka karyawan baru tampil dari 5 responden dan hanya diperbarui per 5 penyelesaian; gap 20 ditandai; HR mengisi nilai aktual |
| 3 | `apps/api/tests/integration/dna-wawancara.test.js` | sesi karyawan: ringkasan tanpa usulan dan skor; konfirmasi menilai di latar menjadi usulan skor, belum asesmen |
| 4 | `apps/api/tests/integration/dna-wawancara.test.js` | HR melihat usulan skor dengan skor sekarang; menyetujui menjadi asesmen bertanggal selesai wawancara |
| 5 | `apps/api/tests/integration/dna-wawancara.test.js` | sesi atasan: persetujuan, empat pertanyaan, ringkasan dengan usulan, konfirmasi menyalin usulan |
| 6 | `apps/api/tests/integration/alur-tna.test.js` | HR menjadwalkan wawancara; karyawan setuju, menjawab, dan menyelesaikan; analisis berjalan sebagai job |
| 7 | `apps/api/tests/integration/ai-review.test.js` | PD-14: HR menyetujui, mengubah, atau menolak; jejak siapa dan kapan; versi asli AI disimpan |
| 8 | `apps/api/tests/integration/ina-wawancara-dampak.test.js` | Selesai: 201, sesi baru untuk karyawan temuan dengan gap sama dan label "(ukur dampak)", walau batas 3 run sudah tercapai |
| 9 | `apps/api/tests/integration/lim-wawancara-ulang.test.js` | persetujuan: kode teks lain 409; teks yang berlaku membuat wawancara, mencatat audit, dan mengirim pertanyaan pertama |
| 10 | `apps/api/tests/integration/lim-wawancara-ulang.test.js` | antrean HR: canView dan reinterviewId; hasil HR berisi skor dan alasan tanpa transkrip, dengan audit baca individu |
| 11 | `apps/api/tests/integration/dna-career.test.js` | hasil wawancara Training Needs dan Core Competencies tidak mengubah apa pun di modul promosi |
| 12 | `apps/api/tests/unit/dna-ai.test.js` | parseDnaQuestion memotong pilihan menjadi tiga |
| 13 | `apps/web/e2e/cca-wawancara.spec.ts` | karyawan: persetujuan, empat pertanyaan dengan pilihan atau isian bebas, ringkasan, lalu kirim |
| 14 | `apps/api/tests/integration/lim-wawancara-ulang.test.js` | jawaban: giliran terenkripsi, jawaban paralel kalah 409, jawaban terakhir menilai dan menutup |
| 15 | `apps/api/tests/unit/my-results.test.js` | undangan aktif bisa dimulai; yang lewat tidak; sesi berjalan tetap bisa dilanjutkan |
| 16 | `apps/web/e2e/b8-karyawan.spec.ts` | undangan berjalan bisa dilanjutkan; undangan lewat tanpa tombol |
| 17 | `apps/api/tests/unit/ai-provider.test.js` | PM-10: aiContext hanya membawa target milik karyawan itu, tanpa nama/email |
| 18 | `apps/api/tests/unit/interview-summary.test.js` | konteks AI hanya membawa nama kompetensi fokus, bukan data orang |
| 19 | `apps/api/tests/integration/ina-wawancara-dampak.test.js` | AI di sesi ukur dampak menerima topiknya dan daftar kompetensi jabatan, tanpa target kerja karyawan |
| 20 | `apps/api/tests/integration/cca-wawancara.test.js` | keadaan: versi persetujuan, AI gagal, jawaban paralel, ringkasan ada, ulangi sekali, konfirmasi ganda |
| 21 | `apps/api/tests/integration/dna-wawancara.test.js` | ulangi hanya sekali; transkrip hanya untuk peserta; tenant lain 404 |
| 22 | `apps/api/tests/unit/lim-ai.test.js` | summarizeLim: kode K dipetakan ke ID, skor dibulatkan dan dijepit 0-100, alasan maks 200, prompt melarang mengutip |
| 23 | `apps/api/tests/integration/lim-wawancara-ulang.test.js` | wawancara yang selesai tidak bisa diulang, oleh karyawannya maupun lewat jadwal baru dari HR |
| 24 | `apps/api/tests/integration/interview-summary.test.js` | alur utuh: ringkasan, kunci percakapan, konfirmasi, dan temuan HR sama dengan yang dilihat karyawan |
| 25 | `apps/api/tests/integration/ai-review.test.js` | PM-5: draf tidak terlihat karyawan, atasan, HR di luar antrean, Pareto, dan dashboard |
| 26 | `apps/api/tests/integration/cca-wawancara.test.js` | orang lain mendapat 404 di semua rute sesi; HR membaca ringkasan pimpinan per tema tanpa sikap, bukan transkrip |
| 27 | `apps/api/tests/integration/privacy-audit.test.js` | karyawan sendiri membaca transkrip, tercatat di audit; karyawan lain tidak melihat sesinya |
| 28 | `apps/api/tests/integration/my-karyawan.test.js` | kartu rencana: status yang tampil, tempat belajar, tautan aman, nilai course |
| 29 | `apps/api/tests/integration/alur-core-competencies.test.js` | HR melihat hitungan tim dan ringkasan tier pimpinan; ringkasan anggota tim tidak dibuka per orang |
| 30 | `apps/api/tests/integration/dna-wawancara.test.js` | HR membaca usulan kamus (audit), Super Admin 403 |
| 31 | `apps/api/tests/integration/privacy-audit.test.js` | %s melihat status sesi tanpa transkrip dan ditolak membaca transkrip |
| 32 | `apps/api/tests/integration/interview-summary.test.js` | kirim dengan catatan "tidak sesuai": HR melihat tanda dan catatan; catatan terenkripsi |
| 33 | `apps/api/tests/integration/alur-core-competencies.test.js` | anggota tim melihat penugasannya dan diwawancarai; atasan langsungnya hanya melihat status, tanpa ringkasan |
| 34 | `apps/api/tests/integration/dna-wawancara.test.js` | atasan langsung hanya melihat status wawancara timnya yang sudah selesai |
| 35 | `apps/api/tests/integration/dna-development.test.js` | visibilitas: atasan hanya timnya, karyawan hanya rencananya sendiri, tenant lain 404 |
| 36 | `apps/api/tests/integration/lim.test.js` | atasan: hanya rencana dan ringkasan timnya, tanpa data per orang; boleh isi skor kinerja bawahan langsung |
| 37 | `apps/api/tests/integration/business-rules-live.test.js` | PM-5 dan PM-6: judul temuan pelatihan yang terkait ikut tampil hanya bila HR sudah meninjaunya |
| 38 | `apps/api/tests/integration/poc-dna-tna.test.js` | training plan dari katalog; learner bisa request (flag BT-31); atasan memproses timnya |
| 39 | `apps/api/tests/integration/ina-alur.test.js` | atasan tanpa izin (owner) melihat tindakan miliknya saja (U-14) |
| 40 | `apps/api/tests/integration/ina.test.js` | K1: atasan tanpa izin ditolak; dengan izin hanya melihat tindakan dirinya dan bawahan langsung; izin bisa dicabut |
| 41 | `apps/api/tests/integration/super-admin-isi-karyawan.test.js` | %s: Super Admin 403 EMPLOYEE_CONTENT_PRIVATE |
| 42 | `apps/api/tests/integration/cca-wawancara.test.js` | percakapan dan ringkasan tersimpan terenkripsi |
| 43 | `apps/api/tests/integration/dna-wawancara.test.js` | percakapan dan ringkasan tersimpan terenkripsi |
| 44 | `apps/api/tests/integration/poc-dna-tna.test.js` | R2-3: transkrip, bukti, temuan, dan catatan tersimpan terenkripsi per tenant |
| 45 | `apps/api/tests/integration/my-karyawan.test.js` | menghentikan wawancara, menandai sesi, menghentikan analisis; data tetap tersimpan |
| 46 | `apps/api/tests/integration/privacy-audit.test.js` | karyawan sendiri menerima seluruh datanya termasuk transkrip |
| 47 | `apps/api/tests/integration/privacy-audit.test.js` | HR menghapus karyawan yang punya jejak audit; barisnya hilang dari impor yang belum disimpan |
| 48 | `apps/api/tests/unit/config.test.js` | PD-2b: bawaan Singapura, Jakarta boleh eksplisit, profil apac. atau global.; profil lain ditolak kecuali diizinkan |
| 49 | `apps/api/tests/integration/persetujuan-dari-katalog.test.js` | semua jenis wawancara ketik berlaku di server %s dan menyebut tepat %j |
| 50 | `apps/api/tests/integration/persetujuan-ulang.test.js` | %s: karyawan menerima langkah persetujuan dengan teks server itu, dan percakapannya tetap terbaca |
| 51 | `apps/api/tests/integration/persetujuan-ulang.test.js` | %s · %s ditolak sebelum karyawannya setuju ulang, dan tidak ada yang terkirim ke AI |
| 52 | `apps/api/tests/integration/b19-suara.test.js` | alur utuh: persetujuan suara, tiket, WS, giliran mode suara, ai_done, ringkasan, kirim ke HR |
| 53 | `apps/api/tests/integration/b19-suara.test.js` | pindah ke teks menutup WS aktif dan membuat pertanyaan teks pada transkrip kosong; /turns 409 di mode suara |
| 54 | `apps/api/tests/unit/voice-prompt.test.js` | memakai target dan kompetensi karyawan dengan kode, aturan lisan, alat, dan sisa kuota |
| 55 | `apps/api/tests/integration/b19-suara.test.js` | suara karyawan dan suara AI tidak tersimpan di tabel mana pun, di penyimpanan berkas, atau di isi yang dienkripsi |
| 56 | `apps/api/tests/integration/persetujuan-dari-katalog.test.js` | suara di server %s menyebut lokasi utama lalu cadangannya: %j |
| 57 | `apps/api/tests/unit/voice-gemini-provider.test.js` | lokasi pertama siap: tidak ada percobaan kedua; attempt dan ready membawa lokasi |
| 58 | `apps/api/tests/unit/voice-gemini-provider.test.js` | %s: pindah ke us-central1 tanpa meneruskan event percobaan gagal |
| 59 | `apps/api/tests/integration/b19-suara.test.js` | teks suara berganti: tiket, sambungan, dan kembali ke suara ditolak; setuju teks yang berlaku membukanya lagi |
| 60 | `apps/api/tests/unit/interview-summary.test.js` | prompt wawancara TNA mengganti blok target dengan topik fokus bila tidak ada target meleset |
| 61 | `apps/api/tests/unit/interview-summary.test.js` | judul blok menyesuaikan fokus; label dipotong; fokus OKR menyebut targetnya |
| 62 | `apps/api/tests/unit/voice-prompt.test.js` | UAT 25 Nov: minimal jawaban sebelum penutup; tanpa target meleset AI menggali kendala kerja, bukan langsung menutup |
| 63 | `apps/api/tests/unit/interview-summary.test.js` | sesi ukur dampak (label "(ukur dampak)"): konteks AI menandai impact dengan label dasar; prompt teks dan suara menyebut wawancara ulang |
| 64 | `apps/api/tests/integration/dna-wawancara.test.js` | kamus yang melebihi batas: sesi menyebut berapa modul yang dibahas, dan AI menerima sebanyak itu |
| 65 | `apps/api/tests/integration/persetujuan-dari-katalog.test.js` | pengaturan AI yang tidak punya kalimat lokasi: langkah persetujuannya tertutup |
| 66 | `apps/api/tests/integration/persetujuan-ulang.test.js` | %s: kode teksnya berganti, percakapannya utuh, dan wawancaranya lanjut di langkah semula |
| 67 | `apps/api/tests/integration/persetujuan-ulang.test.js` | %s: menunggu persetujuan karyawannya, lalu dinilai sendiri setelah ia setuju |
| 68 | `apps/api/tests/integration/persetujuan-ulang.test.js` | %s: di server yang tidak punya teks yang berlaku, langkah persetujuannya tertutup |
| 69 | `apps/api/tests/unit/interview-summary.test.js` | prompt wawancara TNA tanpa target meleset dan tanpa topik menggali pekerjaan dan kompetensi jabatan karyawan |
| 70 | `apps/web/e2e/dn1-wawancara.spec.ts` | RV-1.4: karyawan memilih jawaban yang disarankan, lalu menulis jawabannya sendiri |
| 71 | `apps/api/tests/integration/dna-career.test.js` | bukti wawancara ulang dari LIM: verdict saja, khusus HR, di balik modul dan flag, per tenant |
| 72 | `apps/api/tests/integration/dna-pareto.test.js` | alur penuh: persetujuan Pareto, satu pertanyaan terbuka per kompetensi, ringkasan, usulan skor |
| 73 | `apps/api/tests/integration/dna-pareto.test.js` | rencana B4 menandai modul Pareto dengan gapPercent dan ringkasan Pareto |
| 74 | `apps/api/tests/unit/pareto-ai.test.js` | meminta contoh nyata, tanpa pilihan jawaban dan tanpa target skor |
| 75 | `apps/api/tests/integration/dna-pareto.test.js` | syarat promosi hanya menghitung skor yang sudah disetujui HR, bukan usulan yang masih menunggu |
| 76 | `apps/api/tests/integration/dna-career.test.js` | Pareto terpenuhi dan OKR di atas ambang = memenuhi syarat; kelulusan program tidak lagi dipakai |
| 77 | `apps/api/tests/integration/dna-career.test.js` | tahap atasan: hanya atasan langsung berperan supervisor, hanya untuk yang memenuhi syarat |
| 78 | `apps/api/tests/integration/dna-career.test.js` | tahap HR: hanya hr_admin; menyetujui tidak mengubah jenjang; setelah disetujui tidak ada tindakan lagi |
| 79 | `apps/api/tests/integration/dna-pareto.test.js` | percakapannya hanya untuk pesertanya dan tersimpan terenkripsi; HR menerima skor dan alasannya, atasan hanya statusnya |
| 80 | `apps/api/tests/integration/dna-pareto.test.js` | HR menugaskan; bukan karyawan jabatan ini ditolak; durasi bawaan 15 |
| 81 | `apps/api/tests/integration/dna-pareto.test.js` | karyawan bisa mengulang wawancara Pareto satu kali |

## 3. Kalimat yang ditulis layarnya sendiri

Kalimat ini tampil di atas teks persetujuan dan berbeda di tiap wawancara, jadi tidak ada di berkas teks. Bagian yang berubah ditulis `…`. Kolom kedua menyebut test layar yang memeriksa tampilannya.

| Kalimat | Berkas e2e | Penjaga |
| --- | --- | --- |
| Asisten AI akan membahas kompetensi "…" dan pekerjaan Anda yang terkait. | `apps/web/e2e/iv.spec.ts` | Test 18, Test 60 |
| Asisten AI akan membahas target kerja … "…" beserta target dan realisasinya. | `apps/web/e2e/iv.spec.ts` | Test 6, Test 17 |
| Asisten AI akan membahas target kerja … "…" dan pekerjaan Anda yang terkait. | `apps/web/e2e/iv.spec.ts` | Test 61 |
| Asisten AI akan menyebut KPI Anda yang belum tercapai beserta target dan realisasinya. | `apps/web/e2e/iv.spec.ts` | Test 6, Test 17 |
| Bila angkanya salah, sampaikan saat wawancara. | `apps/web/e2e/iv.spec.ts` | Bukan janji: ajakan kepada karyawan |
| Asisten AI akan membahas pekerjaan Anda dan kompetensi di jabatan Anda. | `apps/web/e2e/iv.spec.ts` | Test 62, Test 69 |
| Ini wawancara ulang setelah tindakan perbaikan selesai. | `apps/web/e2e/iv.spec.ts` | Test 8 |
| Asisten AI akan menanyakan apa yang berubah pada kompetensi "…" sejak itu. | `apps/web/e2e/iv.spec.ts` | Test 63 |
| Asisten AI akan menanyakan apa yang berubah pada target kerja … "…" sejak itu. | `apps/web/e2e/iv.spec.ts` | Test 63 |
| Asisten AI mengajukan … pertanyaan, sekitar … menit. | `apps/web/e2e/cca-wawancara.spec.ts` | Test 1, Test 5 |
| Wawancara ini sekitar … menit. | `apps/web/e2e/dn1-wawancara.spec.ts` | Test 80 |
| Jabatan: …. | `apps/web/e2e/dn1-wawancara.spec.ts` | Bukan janji: nama jabatan yang kamusnya dibahas |
| … dari … modul di kamus jabatan ini dibahas. | `apps/web/e2e/dn1-wawancara.spec.ts` | Test 64 |
| Asisten AI mengajukan … pertanyaan tentang …. | `apps/web/e2e/lim-wawancara-ulang.spec.ts` | Test 9, Test 14 |
| Teks persetujuan untuk wawancara ini belum terbit. | `apps/web/e2e/support/teks-persetujuan.ts` | Test 65 |
| Teks persetujuan wawancara ini sudah berubah. | `apps/web/e2e/support/teks-persetujuan.ts` | Test 50 |
| Jawaban Anda tetap tersimpan, dan baru diproses lagi setelah Anda menyetujui teks yang baru. | `apps/web/e2e/support/teks-persetujuan.ts` | Test 51, Test 66, Test 67 |
| Teks persetujuan yang baru untuk wawancara ini belum terbit. | `apps/web/e2e/support/teks-persetujuan.ts` | Test 68 |
| Jawaban Anda tetap tersimpan. | `apps/web/e2e/support/teks-persetujuan.ts` | Test 68 |
| Hubungi HR. | `apps/web/e2e/support/teks-persetujuan.ts` | Bukan janji: petunjuk kepada karyawan |
