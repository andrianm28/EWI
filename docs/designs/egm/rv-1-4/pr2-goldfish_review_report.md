# RV-1.4 PR 2 · Review egm dan keputusan tiap temuan (25 Des 2026)

Target: [`docs/designs/rv-1-4-pr2-layar-persetujuan.md`](../../rv-1-4-pr2-layar-persetujuan.md) dan delapan teks awal di `apps/api/migrations/20261225010410-consent-text-drafts/`. Reviewer hanya diberi path spek, standar egm, daftar bacaan kode, `CLAUDE.md`, dan isi paket RV-1.4. Tiap tahap dikerjakan atas naskah yang sudah memperbaiki temuan tahap sebelumnya. Laporan dipadatkan menjadi satu baris per temuan.

Kategori menurut `egm-resolve`: **PROPOSE FIX** (diperbaiki di spek atau teks awal), **CONTEST** (tidak tepat, dengan rujukan), **DECLINE** (dicatat, tidak diperbaiki). Tidak ada temuan ESCALATE.

## Tahap 1 · `egm:egm-zoom-out` (3 Major, 4 Nit)

| # | Temuan | Keputusan |
| --- | --- | --- |
| 1 | Major. Kalimat fakta sesi tampil di dalam teks yang di-hash, jadi "yang di-hash sama persis dengan yang dibaca" tidak tepat | PROPOSE FIX: fakta sesi tampil di atas judul teks, di luar komponennya. Pemakaian target dan realisasi ditulis di teks `tna` |
| 2 | Major. Dua kalimat untuk karyawan hanya benar bila flag tertentu menyala | PROPOSE FIX: aturan "satu teks untuk semua organisasi" di 3.7, dan kedua kalimat diganti |
| 3 | Major. Alasan menolak "teks ikut di jawaban sesi" tidak cocok dengan kode | PROPOSE FIX: rancangan diganti. Jawaban sesi membawa teksnya, tanpa permintaan kedua |
| 4 | Fungsi pemeriksa jenis tertutup mengulang `overview()` | PROPOSE FIX: dihapus |
| 5 | `tna-dampak` pindah dari PR 3 tanpa penjelasan | PROPOSE FIX: ditulis di 3.1 beserta alasannya |
| 6 | "Kurung kurawal belum didukung" menyiratkan fitur yang akan datang | PROPOSE FIX: menjadi larangan biasa |
| 7 | Kode lama di seed demo | PROPOSE FIX: tidak diubah, alasannya ditulis di 3.6 |

## Tahap 2 · `egm:egm-comprehension` (11 Major, 4 Nit)

Semua PROPOSE FIX di spek: hubungan dokumen, versi, kode teks, `hash`, dan `textHash`; aturan teks yang berlaku dan arti `draft`; "kode teks" dan "kode sumber"; arti cakupan; isi tabel perubahan teks dan kalimat lokasi suara; pengecualian dari "tiap kalimat fakta sudah dicocokkan"; syarat gabung di kepala dokumen; alur suara dari sisi karyawan; tabel jenis, layar, modul, dan tabel; semua kalimat fakta sesi; asal kode yang dikirim layar lama; alasan tiap berkas di daftar perubahan; pengecualian dari "tampilan tidak berubah"; sumber di luar repo; dan sembilan istilah yang belum diartikan.

## Tahap 3 · `egm:egm-design` (5 Major, 6 Nit)

| # | Temuan | Keputusan |
| --- | --- | --- |
| 1 | Major. "Bukan percakapan Anda" di teks `tna` dan `tna-dampak` lebih kuat dari kenyataan, karena temuan bisa memuat kutipan jawaban | PROPOSE FIX: kembali ke "bukan percakapan lengkap Anda", dan teksnya menyebut kutipan singkat |
| 2 | Major. Pengaturan AI yang diganti sebelum PR 3 juga mengenai sesi yang sudah disetujui | PROPOSE FIX: baris risiko dan aturan di prosedur. Memeriksa lokasi yang disetujui pada tiap giliran DECLINE di sini: itu pekerjaan PR 3 |
| 3 | Major. Kalimat untuk atasan di `lim` belum tepat untuk tim dengan satu peserta | PROPOSE FIX: teksnya menyebut keadaan itu |
| 4 | Major. Teks suara dan teks ukur dampak belum menyebut data jabatan yang dikirim ke AI | PROPOSE FIX: satu kalimat di `tna-suara` dan satu di `tna-dampak` |
| 5 | Major. "Sampai teks v1.0 terbit" di ADR 0004 menjadi rancu setelah ada `tna-suara-v1` berstatus draf | PROPOSE FIX: syaratnya ditulis ulang di 3.5, ADR 0004, spek B19, dan prosedur |
| 6 | Pemeriksaan sebelum deploy di tabel risiko belum bisa dijalankan di server yang memakai rilis lama | PROPOSE FIX: memakai log boot |
| 7 | Kalimat lokasi menyebut Claude, sedangkan cakupan hanya memuat lokasi | PROPOSE FIX: aturan di 3.7 dan prosedur |
| 8 | "Kembali ke suara" buntu bila teks suara berganti di tengah sesi | PROPOSE FIX: 409, supaya halaman memuat ulang. Membandingkan `textHash` DECLINE di sini: aturan itu masuk bersama setuju ulang di PR 3 |
| 9 | Dua kalimat fakta sesi tidak benar untuk sesi tanpa target yang meleset | PROPOSE FIX: dua kalimat baru, dipilih dari data sesi |
| 10 | Id isi teks untuk `aria-describedby` belum disebut | PROPOSE FIX |
| 11 | Pengaman turun mengenali versi dari API hanya lewat nomor urut | PROPOSE FIX: nomor urut dan hash, untuk kedua migrasi katalog |

## Tahap 4a · `egm:egm-implementation-readiness` (5 Major, 3 Nit)

| # | Temuan | Keputusan |
| --- | --- | --- |
| 1 | Major. Keadaan basis data bila `up` gagal di tengah tidak ditentukan | PROPOSE FIX: kedelapan hash diperiksa dulu, lalu kedelapan baris dipasang dalam satu transaksi |
| 2 | Major. Nasib kode yang dikirim ke `/voice/switch` tidak disebut | PROPOSE FIX: tabel empat keadaan di 3.5 |
| 3 | Major. Cara menguji pengaman turun di basis data yang dipakai bersama tidak disebut | PROPOSE FIX: dua lapis di bagian 6, kueri palsu dan hitungan dalam satu transaksi yang dibatalkan |
| 4 | Major. Cara pemeriksaan suara menerima katalog, dan cara menguji selang 30 detik, tidak disebut | PROPOSE FIX: satu fungsi di `modules/voice/eligibility.js`, opsi `checkConsentText`, dan `voiceLimits` di `createApp` |
| 5 | Major. Daftar test yang harus berubah belum lengkap | PROPOSE FIX: daftar per berkas di bagian 7 |
| 6 | Cara menghapus centang saat teks berganti belum tegas | PROPOSE FIX: nilai komponen adalah kode teks yang dicentang, jadi tidak perlu dihapus terpisah |
| 7 | Bentuk baris log boot hanya dicontohkan untuk satu keadaan | PROPOSE FIX: tabel sebab dan akibat di 3.9 |
| 8 | Pesan pengganti "belum didukung" tidak ditulis | PROPOSE FIX |

## Tahap 4b · `egm:egm-codebase-details` (2 Blocker, 5 Major, 5 Nit)

| # | Temuan | Keputusan |
| --- | --- | --- |
| 1 | Blocker. "Anda: seluruh percakapan" di Core Competencies, Developmental Needs, dan wawancara ulang tidak cocok dengan layarnya, yang hanya menampilkan percakapan selama wawancara | PROPOSE FIX: teksnya menyebut batas itu. Layarnya tidak diubah, karena isi layar di luar paket ini |
| 2 | Blocker. "Menghubungi HR" untuk menarik persetujuan belum punya layar di sisi HR | PROPOSE FIX: dicatat sebagai janji organisasi yang butuh prosedur tertulis (bagian 5, PR 3). Layarnya pekerjaan RV-3.29 |
| 3 | Major. Untuk gap kompetensi, AI juga diberi tahu bahwa skor karyawan di bawah target | PROPOSE FIX: ditulis di `tna` dan `tna-suara` |
| 4 | Major. Pembaca tindakan perbaikan belum lengkap | PROPOSE FIX: teksnya menyebut atasan penanggung jawab dan judul temuan |
| 5 | Major. Sama dengan 4a nomor 2 | PROPOSE FIX |
| 6 | Major. Sama dengan 4a nomor 5 | PROPOSE FIX |
| 7 | Major. Spek suara cadangan dan beberapa bagian spek B19 ikut usang | PROPOSE FIX: catatan di awal kedua spek itu. Spek modul lain tetap sebagai riwayat |
| 8 | Alasan "temuan pelatihan setelah ditinjau HR" tidak menyebut di mana karyawan melihatnya | PROPOSE FIX |
| 9 | HR juga melihat angka kesepakatan pimpinan | PROPOSE FIX: ditulis di `cca-pimpinan` |
| 10 | `.env.example` di root tidak memuat pengaturan suara | PROPOSE FIX: butir itu hanya untuk pengaturan AI |
| 11 | `AI_ALLOW_CROSS_REGION` juga membuka region lain | PROPOSE FIX |
| 12 | Langkah persetujuan Training Needs lebih tepat dibaca dari `step` | PROPOSE FIX |

## Ulangan · `egm:egm-codebase-details` (1 Blocker, 3 Major, 1 Nit)

Satu ulangan, karena tahap 4b menemukan Blocker. Cakupannya kedelapan teks awal dan bagian spek yang berubah.

| # | Temuan | Keputusan |
| --- | --- | --- |
| 1 | Blocker. Kalimat untuk atasan di `lim` belum tepat, karena rata-ratanya dihitung per kompetensi | PROPOSE FIX: teksnya menyebut "per kompetensi" |
| 2 | Major. Di `dna-posisi`, usulan skor dihitung dari seluruh percakapan setelah wawancara dikirim, bukan dari ringkasan yang diperiksa karyawan | PROPOSE FIX: ditulis di teksnya, termasuk kemungkinan kutipan singkat |
| 3 | Major. Daftar temuan pelatihan tidak punya menu untuk karyawan saat `learner.home` menyala | PROPOSE FIX: teksnya menyebut rencana belajar, yang terlihat pada semua susunan flag. Menambah tautan di layar DECLINE: isi layar di luar paket ini |
| 4 | Major. HR juga melihat hitungan karyawan yang selesai, jadi "hanya angka gabungan" tidak tepat | PROPOSE FIX |
| 5 | Tiga dokumen operator belum menyebut bahwa teks harus dipasang sebelum lokasi AI diganti | PROPOSE FIX untuk `docs/ewi/ai-teks.md`. Dua lainnya milik thread infra dan diteruskan ke sana |

Jatah review spek PR 2 (satu putaran dan satu ulangan) sudah habis.

## Review perubahan · seluruh kode, teks, dan dokumen PR ini

Fixed point `cd5d42a` (PR #102). Empat pemeriksa membaca perubahan yang sama tanpa saling melihat hasilnya: dua sub-agen `mattpocock-skills:code-review` (standar repo dan spek) dan dua agen egm. 29 temuan: 1 Blocker, 8 Major, 20 Nit atau pertimbangan.

### Standar repo · `mattpocock-skills:code-review` (7 pertimbangan, tanpa pelanggaran aturan tertulis)

| # | Temuan | Keputusan |
| --- | --- | --- |
| S1 | Pesan penolakan menulis "versi" untuk sebuah kode teks | PROPOSE FIX: "Baca dan setujui teks tna-v1.1" |
| S2 | `TeksPersetujuan.vue` memakai `iv.css` milik layar wawancara | CONTEST: tiga layar lain sudah memakai berkas itu, dan menyalin gayanya membuat dua sumber |
| S3 | Istilah untuk wawancara ukur dampak belum ada di glosarium | PROPOSE FIX: ditambahkan ke `CONTEXT.md` |
| S4 | Perbandingan kode yang dicentang dengan kode yang tampil ditulis di empat layar | CONTEST: kotak centang suara bisa tidak terpasang saat teksnya berganti, jadi komponennya tidak bisa menggantikan pemeriksaan di layar. Komentar di komponennya diperbaiki |
| S5 | Pengaman turun menulis nama jenis latihan sebagai nilai tetap | DECLINE: jenis baru yang lupa ditulis di sana ikut dihitung, jadi pengamannya menolak, bukan meloloskan |
| S6 | `modules/interviews` memakai konstanta dari `modules/voice` | DECLINE: satu sumber, tanpa lingkaran antarberkas |
| S7 | Nama `angka` di `topik.ts` berisi akhiran kalimat | PROPOSE FIX: `denganAngka` |

### Spek · `mattpocock-skills:code-review` (2 temuan, tanpa perilaku yang keliru atau di luar spek)

| # | Temuan | Keputusan |
| --- | --- | --- |
| P1 | E2e Training Needs baru mencoba satu kalimat lokasi, spek meminta dua | PROPOSE FIX |
| P2 | Teks karyawan di jawaban sesi Developmental Needs belum diuji lewat API | PROPOSE FIX |

### `egm:egm-codebase-details` (1 Blocker, 1 Major, 6 Nit)

| # | Temuan | Keputusan |
| --- | --- | --- |
| C1 | Blocker. Teks Training Needs belum menyebut bahwa atasan langsung melihat rencana belajar | PROPOSE FIX di `tna` dan `tna-dampak` |
| C2 | Major. Pilihan "Suara" dan centangnya masih bisa diubah selagi izin mikrofon diminta | PROPOSE FIX: diperiksa lagi setelah izinnya dijawab. Test-nya juga menemukan keadaan yang sama untuk tombol "Tidak sekarang" |
| C3 | Lima teks belum menyebut bahwa HR melihat status wawancara | PROPOSE FIX, termasuk `lim`, dan jumlah anggota tim yang dilihat atasan di sana |
| C4 | `.env.example` menulis pengaturan model diabaikan bila `AI_PROVIDER=stub` | PROPOSE FIX: tetap menentukan lokasi di teks |
| C5 | Spek menulis angka skor tidak dikirim ke AI, padahal skor yang diharapkan jabatannya ikut | PROPOSE FIX di spek. Teksnya sudah tepat: yang disebut adalah daftar kompetensi jabatan |
| C6 | API tiruan di e2e tidak menolak seperti API sungguhan pada dua keadaan | PROPOSE FIX |
| C7 | Dokumen pengaman turun tidak menyebut bahwa jenis latihan tidak dihitung | PROPOSE FIX |
| C8 | Komentar menunjuk berkas yang salah untuk teks verifikasi tindakan | PROPOSE FIX |

### `egm:egm-implementation-readiness` (7 Major, 5 Nit)

| # | Temuan | Keputusan |
| --- | --- | --- |
| R1 | Major. Wawancara yang sedang berjalan saat deploy tetap memakai persetujuan lama, dan itu belum disebut di syarat gabung | PROPOSE FIX: syarat gabung 4, keputusan Andrian |
| R2 | Major. Pemeriksaan setelah pemulihan basis data tidak menunjukkan versi yang hilang | PROPOSE FIX: dibandingkan dengan arsip, dan wawancara ditutup selama itu |
| R3 | Major. `status` bisa `active` untuk lokasi lama bila API belum dinyalakan ulang | PROPOSE FIX: `serverScopes` diperiksa lebih dulu |
| R4 | Major. "Tidak ada wawancara yang berjalan" tidak bisa diperiksa operator | PROPOSE FIX: kueri hitungan di panduan |
| R5 | Major. Jalan setuju ulang untuk sesi yang berjalan belum diputuskan | PROPOSE FIX: ditulis sebagai keputusan untuk spek PR 3, dengan arah yang disarankan |
| R6 | Major. Katalog belum bisa menjawab apakah persetujuan lama masih berlaku | Sama dengan R5 |
| R7 | Major. Panduan tidak menjelaskan cakupan mana yang dihasilkan sebuah pengaturan | PROPOSE FIX: tabel di panduan bagian 2 |
| R8 | Catatan untuk berkas milik infra belum lengkap | Diteruskan ke pemiliknya, di luar repo |
| R9 | Lokasi yang disebut kode lama tidak tercatat | PROPOSE FIX: tabel di spek bagian 9 |
| R10 | Kunci tabel klaim belum ditentukan | PROPOSE FIX: spek bagian 9 |
| R11 | Akibat untuk percakapan suara hanya berlaku bila yang dipasang `tna-suara` | PROPOSE FIX di panduan |
| R12 | Peringatan tentang lokasi yang belum dikenal tidak disebut wajar | PROPOSE FIX di panduan |

Perintah di panduan yang berubah dicoba pada API sungguhan dengan basis data coba: memasang versi 2, memulihkan backup dari sebelum versi itu, menutup dan membuka wawancara, dan mengganti lokasi AI.

## Ulangan review perubahan (23 temuan)

Satu ulangan, karena review di atas menemukan Blocker. Cakupannya perbaikan atas 29 temuan itu dan bagian yang disentuhnya. Kedua agen membaca perubahan yang sama tanpa saling melihat hasilnya.

### `egm:egm-codebase-details` (1 Blocker, 4 Major, 6 Nit)

| # | Temuan | Keputusan |
| --- | --- | --- |
| CD1 | Blocker. Teksnya menulis atasan melihat "temuan yang sudah ditinjau HR", sedangkan judul temuan terkait di satu daftar belum mengikuti aturan itu | PROPOSE FIX di API, test-first: judul terkait mengikuti tinjauan HR (PM-5) |
| CD2 | Major. Hitungan di panduan bisa tidak pernah nol, karena memuat wawancara akun nonaktif dan rencana yang diarsipkan | PROPOSE FIX: keduanya tidak dihitung, dan alasannya ditulis |
| CD3 | Major. Karyawan masih bisa mulai di antara hitungan dan pergantian pengaturan | PROPOSE FIX: wawancara ditutup dulu, lalu dihitung lagi |
| CD4 | Major. Mikrofon bisa tetap menyala setelah layarnya ditinggalkan | PROPOSE FIX, test-first |
| CD5 | Major. Daftar pemanggil AI untuk PR 3 belum memuat `…/summary` dan `…/voice/switch` | PROPOSE FIX: tabel di spek bagian 9 |
| CD6 | "Lanjut ke wawancara" tidak bisa ditekan selama izin mikrofon belum dijawab, juga setelah pindah ke "Ketik" | PROPOSE FIX, test-first |
| CD7 | Tabel cakupan di panduan belum memuat semua awalan profil dan nilai bawaannya | PROPOSE FIX |
| CD8 | Kunci yang sudah dimatikan sebelumnya bisa ikut menyala saat wawancara dibuka lagi | PROPOSE FIX: dicatat dulu, lalu dikeluarkan dari perintahnya |
| CD9 | `summaryState` juga dikirim ke atasan, padahal teksnya hanya menyebut status wawancara | PROPOSE FIX, test-first. Spek B6 A11 disamakan |
| CD10 | Sesi lama tanpa kode teks belum ada di tabel kode lama | PROPOSE FIX: baris baru di spek bagian 9 |
| CD11 | Data yang dikirim ke EliteMentor saat HR menugaskan course tidak disebut di teks | DECLINE di sini: terjadi setelah wawancara dan tidak memuat isinya. Diteruskan ke legal sebagai catatan RV-2.3 (spek bagian 5) |

### `egm:egm-implementation-readiness` (10 Major, 2 Nit)

| # | Temuan | Keputusan |
| --- | --- | --- |
| IR1 | Major. Sama dengan CD8 | PROPOSE FIX |
| IR2 | Major. Tidak disebut siapa yang memberi tahu Admin Platform saat basis data dipulihkan, dan di mana arsipnya | PROPOSE FIX: pemanggilnya ditulis di panduan. Letak arsip ditetapkan bersama legal sebelum teks final yang pertama |
| IR3 | Major. Tidak jelas kapan hitungan harus nol, dan apa yang dilakukan bila tidak | PROPOSE FIX: tabel menurut pengaturan yang berubah, dan langkah untuk tiap jenis hitungan |
| IR4 | Major. Pelaku tiap langkah dan tindakan untuk tiap `status` tidak disebut | PROPOSE FIX |
| IR5 | Major. Sama dengan CD7 | PROPOSE FIX |
| IR6 | Major. Sama dengan CD5 | PROPOSE FIX |
| IR7 | Major. Nasib sesi yang tidak bisa disetujui ulang belum disebut | PROPOSE FIX: keputusan 5 untuk spek PR 3 |
| IR8 | Major. Satu fungsi pemeriksa tidak cukup untuk sesi berjalan dan sesi selesai | PROPOSE FIX: aturan tiap pemanggil di spek bagian 9 |
| IR9 | Major. `POST …/consent` juga memulai wawancaranya, jadi tidak bisa dipakai begitu saja untuk setuju ulang | PROPOSE FIX: keputusan 2 untuk spek PR 3 |
| IR10 | Major. Test tabel klaim hanya memeriksa satu arah | PROPOSE FIX: dua arah, di spek bagian 9 |
| IR11 | Tabel lokasi kode lama berbeda dengan spek PD-2b, yang menulis teksnya "tidak menyebut lokasi" | CONTEST: riwayat git menunjukkan tiap kode menyebut Singapura sejak commit pertamanya (`3716638`, `9cae98c`, `78e349c`, `e66ba1a`, `5d6d259`). Yang dimaksud PD-2b adalah berkas kodenya. Catatannya ditambahkan di bawah tabel |
| IR12 | Jeda sebelum PR 3 ditulis "diterima" di satu tempat dan "menunggu Andrian" di tempat lain, dan flag untuk PR 3 belum disebut | PROPOSE FIX |

Saat memeriksa lagi perbaikan CD4, satu keadaan lagi ditemukan dan diperbaiki test-first: jawaban persetujuan suara yang datang setelah karyawan pindah ke wawancara lain membuka panel suara di sana.

Jatah review perubahan PR 2 (satu putaran dan satu ulangan) sudah habis.

## Verifikasi

- Kedelapan teks awal lolos `prepare()`, hash-nya sama dengan perintah `jq` di spek PR 1, dan `locationWarnings` kosong. Setelah review perubahan yang pertama, yang berubah hanya dua kalimat di bagian berikut.
- Semua perintah di panduan bagian 5 dicoba lagi pada API sungguhan dengan basis data coba, termasuk kueri hitungannya: wawancara karyawan aktif, analisis yang gagal, dan usulan skor yang tertunda dihitung; wawancara akun nonaktif, rencana yang diarsipkan, dan persetujuan yang ditarik tidak.

## Temuan sesudah review

| Sumber | Temuan | Keputusan |
| --- | --- | --- |
| Uji gabungan dengan PR #92 (PR #98) | Teks `tna` dan `tna-suara` menulis AI memakai "kompetensi yang skornya di bawah target jabatan". HR bisa mengundang semua karyawan di satu jabatan, jadi kalimat itu tidak benar untuk karyawan yang skornya sudah memenuhi target atau belum dinilai | Diperbaiki test-first. Keduanya sekarang menyebut topik wawancara, daftar kompetensi jabatan, dan, bila ada, target kerja karyawan yang belum tercapai. Berkas versi 1 dan hash-nya diganti, karena belum pernah dirilis ke server mana pun. PR #92 menjadi syarat gabung 5 |
| Uji gabungan dengan PR #92 (PR #98) | Undangan di "Hasil saya" menulis "kompetensi … yang skornya di bawah target jabatan" dan "target kerja … yang belum tercapai", dengan masalah yang sama | Diperbaiki test-first di `topikUndangan` (`b6-iv/topik.ts`) |
