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

## Verifikasi

Setelah perbaikan, kedelapan teks awal lolos `prepare()`, hash-nya sama dengan perintah `jq` di spek PR 1, dan `locationWarnings` kosong.
