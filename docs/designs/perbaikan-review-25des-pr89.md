# Perbaikan hasil review 25 Des di atas PR #89

Status: sudah dikerjakan; direvisi setelah review egm (bagian 10) dan code review (bagian 11), 25 Des 2026. Base: `claude/project-thread-e9ajwy` (PR #89). Menutup temuan review PR86-1, PR86-2,
PR86-3 (bagian course milik orang lain), PR86-8, PR87-1, PR87-2, PR87-3, PR87-9, PR88-1, PR89-2, PR89-3, dan PR86-7 (nama di dokumen).
Tanpa migrasi, tanpa flag baru (bagian 7).

Istilah: **gap**, **temuan**, **rencana**, **penugasan** seperti di `pk-u6-tinjauan-per-karyawan.md` 4.1. **Rekomendasi** = course yang
dicocokkan server untuk satu temuan. **Tingkat** = Basic, Intermediate, Advanced (`basic`/`intermediate`/`advanced`).

## 1. Masalah

HR menekan "Tugaskan di EliteMentor" di Tinjauan HR dan karyawan bisa menerima course yang salah. Penugasan yang terkirim tidak
bisa diganti dari ELGOS (`409 ALREADY_ASSIGNED`), jadi kesalahan ini tidak bisa diperbaiki HR. Penyebabnya:

1. Server mengambil course pertama menurut abjad judul: "… - Advance" menang atas "… - Basic" (`findForCompetency`).
2. Layar mengambil satu course untuk seluruh gap, lalu memasangnya ke semua rencana tanpa course (`moduleFor`, `runTraining`),
   juga ke temuan dengan kompetensi lain dan ke karyawan lain.
3. Proses solusi membaca gap dari alamat halaman setelah setiap panggilan API. HR yang pindah halaman membuat proses itu
   memuat solusi seluruh organisasi dan menugaskan course di gap lain.
4. Tombol solusi mengirim saran AI dari data yang dimuat di awal. Bila HR lain sudah memutus temuan itu, server mengklasifikasi ulang
   sesuai saran AI tanpa memberi tahu.

Dua masalah terpisah di PR yang sama: klik ulang EliteMentor menggagalkan dua tab, dan wawancara ukur dampak bisa macet atau dikirim
ke akun nonaktif.

## 2. Urutan course di server (PR87-1)

`stores.catalog.findForCompetency` punya dua jalur, sumber demi sumber: **pemetaan katalog langsung** (course dipetakan ke kompetensi saat impor), dan bila kosong **modul Library**
(PK-U1 4.1, hanya saat `tna.catalog_fallback` menyala). Hasil keduanya tidak digabung. `tier` hanya dikirim pemanggil API
`POST /findings/:id/plan` lewat `programTier`; layar tidak mengirimnya. Urutannya:

1. (hanya jalur modul Library) modul tertaut ke kompetensi temuan itu sendiri, sebelum kompetensi jabatan lain yang bernama sama;
2. tingkat sama dengan yang diminta (`tier`), bila pemanggil mengirimnya; `tier` kosong tidak mencocokkan course tanpa tingkat;
3. tingkat terendah: Basic, Intermediate, Advanced, lalu course tanpa tingkat;
4. judul, lalu id.

Tingkat course di jalur modul = `lna_catalog_items.program_tier`, bila kosong `li_modules.level`. Course yang tertaut ke beberapa modul
dihitung sekali dengan modul terbaik menurut urutan yang sama. Urutan 2–4 juga berlaku di pemetaan katalog langsung, karena layar tidak
pernah mengirim tingkat dan jalur itu sebelumnya mendahulukan course tanpa tingkat, lalu abjad judul. Dasar: RG-1 (belajar Basic, lalu Intermediate, lalu Advanced).

Course yang sudah terpasang di rencana juga membawa tingkatnya (`planItem.catalogItemTier`: katalog, atau tingkat modulnya bila semua modul yang
menautkannya setingkat), jadi HR tetap melihat tingkat sebelum menugaskan course yang dipasang saat rencana dibuat atau saat impor.

Pencocokan ulang setelah impor katalog (`rematchNeedsModule`) memakai urutan yang sama: tingkat rencana, lalu tingkat terendah, lalu judul, lalu id.

Tingkat ikut dikirim: adapter dan `match` mengembalikan `programTier` bila ada, dan `GET /review/solutions` sudah punya field
`recommendation.programTier`. Kartu menampilkannya sebagai "Level Basic" seperti mockup.

`[⏳ DITERIMA]` HR belum bisa mengganti rekomendasi server di layar bila satu kompetensi punya beberapa tingkat. Tingkat kini tampil dan
bawaannya yang terendah. Mengganti rekomendasi butuh kontrak baru di `POST /findings/:id/plan` dan dilacak di PR.

Rencana yang belum punya course selalu diberi rekomendasinya sendiri, juga saat `tna.catalog_fallback` mati (sebelumnya hanya saat menyala), supaya
layar tidak perlu meminjam course temuan lain.

## 3. Course per temuan di layar (PR87-2, PR87-3, PR86-3)

`fallback` = `solutions.fallback` (flag `tna.catalog_fallback` menyala). Fungsi murni `coursesFor` di `course-per-temuan.ts` memberi course untuk tiap
temuan pelatihan di gap, berurutan:

1. course yang sudah terpasang di rencananya;
2. rekomendasi server untuk temuan itu sendiri;
3. course pilihan HR **untuk kompetensi temuan itu** (dialog "Ambil dari katalog course"). Kunci = nama kompetensi yang dinormalisasi seperti di server;
   temuan tanpa kompetensi satu kelompok sendiri. Pilihan dikosongkan saat gap atau karyawan berganti dan setelah tombol solusi selesai;
4. hanya bila `fallback` mati (HR tidak bisa memilih course di layar, jadi rencana tanpa course pasti ditolak `NEEDS_MODULE`): satu-satunya course milik
   orang itu; bila orang itu tidak punya course sama sekali, satu-satunya course di gap (UAT E-02). Temuan yang punya kompetensi hanya melihat temuan
   dengan kompetensi yang sama. Lebih dari satu course = tidak ditebak;
5. tidak ada.

Invarian: temuan yang punya kompetensi tidak pernah menerima course dari kompetensi lain. Course karyawan lain hanya bisa dipakai lewat butir 4, dan course itu
tampil di kartu sebelum HR mengklik.

Kartu dan tombol solusi memakai hasil yang sama:

| Keadaan | Yang tampil |
| --- | --- |
| semua temuan memakai satu course | persis seperti sekarang (mockup tidak berubah) |
| beberapa course | satu blok per course, urut kemunculan, meta ditambah "n temuan". Pilihan HR satu blok per kompetensi, supaya bisa diganti satu per satu; tingkatnya tidak tampil karena dialog tidak menerimanya |
| ada temuan tanpa course, `fallback` menyala | blok course (bila ada), lalu pilihan PK-U1. Bila ada course lain atau lebih dari satu kompetensi, teksnya menyebut "untuk {kompetensi}"; lebih dari satu kompetensi = satu tombol "Ambil dari katalog course: {kompetensi}" masing-masing |
| ada temuan tanpa course, `fallback` mati | blok course (bila ada), lalu "Belum ada modul yang cocok di katalog… Rencana dibuat sebagai kebutuhan modul baru." |

Tombol utama saat `fallback` menyala: tidak tampil bila tidak ada satu course pun (seperti sekarang). Bila semua course yang ada sudah diproses dan tinggal
temuan tanpa course, catatan "Course yang tersedia sudah ditugaskan ke EliteMentor." (LMS sendiri: "Rencana untuk course yang tersedia sudah dibuat.")
menggantikan tombol. Dengan penugasan langsung, status pemilih karyawan tetap "Solusi belum jalan", karena pilihan melengkapi modul masih menunggu HR; di LMS sendiri
statusnya selesai begitu semua temuan punya rencana, seperti sebelumnya. "Unduh daftar gap" membuat
rencana untuk temuan yang belum punya course dari server, termasuk yang course-nya baru dipilih HR di layar; pilihan itu tetap tampil dan dipasang oleh
tombol utama. Rencana tanpa course yang kini punya course di kartu selalu bisa dipasangi lewat tombol utama, juga saat `fallback` mati.

**Course yang belum dilihat HR tidak ditugaskan** (penugasan tidak bisa ditarik). Sebuah temuan dilewati di putaran itu, dengan pesan
"{judul}: course "{nama}" belum Anda lihat. Periksa, lalu tekan tombol sekali lagi.", bila:

- course-nya berubah sejak kartu tampil, atau `POST /findings/:id/plan` mencocokkan course lain;
- saran AI-nya baru dikonfirmasi oleh klik itu dan course-nya tidak termasuk course yang tampil di kartu.

Pengecualian: bila kartu belum menampilkan satu temuan pelatihan pun (semua masih saran AI), satu klik tetap mengonfirmasi lalu menugaskan rekomendasi
temuan itu sendiri. Course pinjaman (butir 4) tidak termasuk pengecualian ini. Di LMS sendiri tidak ada penugasan, jadi bila server mencocokkan course lain
pesannya "rencana dibuat dengan course …, bukan course yang tadi tampil". Rencana yang ternyata sudah diisi HR lain (`COURSE_ALREADY_SET`) dilewati tanpa
pesan seperti di PK-U1; kartu menampilkan course yang baru dan tombolnya tetap ada. `[⏳ DITERIMA]` Ini alur mockup "Satu klik" (keputusan user 24 Nov); course-nya kini selalu untuk kompetensi temuan itu.

## 4. Pindah halaman di tengah proses (PR86-1, PR86-8)

Satu klik solusi mencatat rujukan gap, nomor muat (`loadSeq`), orang terpilih, dan **id temuan yang tampil**. Hanya temuan itu yang diproses; temuan yang
disetujui HR lain sesudah layar dimuat, dan temuan yang konfirmasinya gagal, menunggu klik berikutnya.

- Semua panggilan di dalam proses memakai rujukan gap yang dicatat, bukan alamat halaman saat itu. Keadaan `fallback` juga dicatat sekali saat proses jalan.
- `loadSeq` naik saat gap berganti atau layar ditutup. Bila nomornya berubah, proses berhenti sebelum panggilan tulis berikutnya tanpa pesan dan tanpa menulis
  apa pun ke layar. Panggilan yang sudah terkirim tidak ditarik; sisanya tetap "Solusi belum jalan".
- Saat gap berganti, kartu gap lama langsung dikosongkan ("Memuat…") dan kunci tombol dilepas, jadi gap baru tidak terkunci dan data lama tidak bisa diklik.
- `lna.reviewSolutions`, `reviewCatalog`, dan `downloadGapCsv` mewajibkan rujukan gap di tipe TypeScript.

## 5. Konfirmasi saran AI (PR86-2)

`POST /api/tna/findings/:id/classify` menerima `confirmSuggestion: true` (opsional; selain boolean, atau bersama `needs_review` → 400). Artinya "simpan saran
AI yang tampil", bukan keputusan baru:

| Temuan di server | Jawaban |
| --- | --- |
| draf, tidak ditahan | 200, disimpan |
| sudah diputus, kategori sama | 200 tanpa perubahan |
| draf yang ditahan, ditolak, atau diputus dengan kategori lain | `409 ALREADY_REVIEWED` |

Penyimpanan bersyarat "masih draf dan tidak ditahan" di SQL (`reviewFinding` dengan `requireNotHeld`, bawaan mati), jadi tahanan yang masuk di antara baca dan
tulis menghasilkan 409. Layar mengirim penanda hanya dari tombol solusi. Pada 409 temuan itu dilewati, data dimuat ulang, dan temuan lain dilanjutkan. Klik
langsung pada pilihan klasifikasi tidak berubah: itu keputusan sadar HR.

## 6. EliteMentor dan ukur dampak

**PR88-1.** Cookie pengikat per tiket: `elgos_lti_<16 karakter heksadesimal pertama SHA-256 tiket>`. `startLaunch` mengembalikan `{ url, ticket, binder, link }` dan
`binderCookie({ ticket, binder }, base)` memasangnya. `authorize` menghitung nama dari `lti_message_hint`, membaca dan menghapus cookie itu saja. Dua peluncuran
berdekatan tidak saling menimpa. Umur, HttpOnly, SameSite, Path, dan hash pengikat di tiket tidak berubah. Peluncuran yang sedang berjalan saat deploy gagal
sekali; karyawan menekan tombol lagi.

**PR89-2.** Tindakan yang meninggalkan status Selesai (hanya lewat `updateAction`) melepaskan wawancara dampaknya dalam transaksi yang sama: sesi yang masih
`scheduled` dibatalkan (SQL yang sama dengan pembatalan penugasan), `impact_session_id` dan `impact_requested_at` dikosongkan. Sesi yang berjalan atau selesai
tidak diubah, hanya tautannya yang dilepas; hasilnya tetap di Tinjauan HR. Sesudah Selesai lagi, HR bisa meminta wawancara baru (`OPEN_SESSION` tetap
berlaku bila yang lama masih berjalan). Audit `ina.action` mencatat `impactReleased: { sessionId, cancelled }`.

**PR89-3.** Akun karyawan asal temuan `disabled` → `409 EMPLOYEE_INACTIVE` "Akun karyawan ini sudah tidak aktif, jadi wawancara tidak bisa ditugaskan" (dicek setelah
`NO_INTERVIEW`, sebelum tenggat dan proyek), dan `impactAvailable` false sehingga tombolnya hilang. Status wawancara yang sudah ada tetap tampil.

## 7. Flag

Tidak ada flag baru. Semuanya perbaikan keutuhan data yang tidak boleh bisa dimatikan, dan ditulis di PR pada bagian
"Pengecualian flag". Bagian 2 (jalur langsung), 3 (tanpa pilihan HR), 4, dan 5 juga berlaku saat `tna.catalog_fallback` dan
`tna.review_per_employee` mati, karena layar tinjauan yang sekarang punya masalah yang sama.

## 8. Test (gagal lebih dulu)

API:
- `tinjauan-katalog-fallback.test.js`: tiga tingkat → Basic; `tier` diminta menang; kompetensi persis menang; tingkat dari modul; jalur langsung sama;
  `programTier` di rekomendasi. Penjaga PR87-9: persetujuan ditarik pada `catalogItemId`, rencana sedang dikirim, `allowedSources` di `POST plan`.
- `tinjauan-hr.test.js`: konfirmasi saran terhadap temuan yang sudah diputus lain, ditahan, dan sama.
- `lti.test.js`: dua peluncuran A lalu B, keduanya 200; cookie A tidak berlaku untuk tiket B.
- `ina-wawancara-dampak.test.js`: buka lagi (sesi terjadwal dibatalkan, selesai dilepas), minta lagi 201; akun nonaktif 409 dan `impactAvailable` false.

Web e2e (`b7-tinjauan.spec.ts`, mock mendapat kompetensi dan course per temuan): dua kompetensi dua course; kompetensi tanpa modul (fallback mati dan
menyala); dua kompetensi tanpa modul dengan satu pilihan HR; temuan tanpa kompetensi; course yang belum tampil; course berubah saat rencana dibuat; pindah gap
di tengah penugasan; meninggalkan layar di tengah konfirmasi (dua tombol); kartu lama saat memuat; temuan yang disetujui HR lain. `ina-alur.spec.ts`: status
dampak pada akun nonaktif.

Test lama yang berubah karena kontraknya berubah: isi `classify` dari tombol solusi (`confirmSuggestion: true`) dan nama cookie di `lti.test.js`.

## 9. Perubahan berkas

- [x] `apps/api/src/db/lna-stores.js` (urutan course, `reviewFinding` bersyarat), `apps/api/src/integrations/catalog/index.js` (`programTier`)
- [x] `apps/api/src/modules/tna/review-workspace.js` (`confirmSuggestion`)
- [x] `apps/api/src/modules/lti/index.js`, `apps/api/src/modules/my/index.js` (cookie per tiket)
- [x] `apps/api/src/db/ina-stores.js`, `apps/api/src/modules/ina/index.js` (lepas dampak, akun nonaktif)
- [x] `apps/web/src/screens/b7-tinjauan/course-per-temuan.ts` (baru), `TinjauanView.vue`, `CourseChooser.vue`, `b7.css`, `apps/web/src/api/lna.ts`
- [x] `apps/web/src/screens/b9-ina/ImprovementNeedsView.vue` (status dampak tetap tampil saat tombolnya tidak tersedia)
- [x] Spek induk yang ikut berubah: `pk-u1-katalog-rencana-belajar.md` 3.1 dan 4.1, `pk-u6-tinjauan-per-karyawan.md` 4.3, `b7-tinjauan-hr.md` butir 2,
      `em-lti-platform.md` 3.1, `mom-uat-final-15des.md` 11.2
- [x] Contoh nama di dokumen PK-U6 diganti nama rekaan

## 10. Triase review egm (25 Des)

Empat reviewer tanpa konteks penulis: zoom-out, comprehension, design, implementation-readiness. Laporan: `docs/designs/egm/perbaikan-review-25des/`.

Diterima dan masuk spek: pilihan HR per kompetensi, bukan satu untuk semua; tebakan course dihapus saat HR bisa memilih; server memberi rekomendasi untuk
semua rencana tanpa course; course yang belum dilihat HR tidak ditugaskan, juga bila server mencocokkan ulang; kunci tombol dan kartu lama saat gap berganti;
temuan yang diproses dicatat saat klik; status dampak tetap tampil; urutan SQL saat `tier` kosong; pencocokan ulang impor; daftar test lama yang berubah;
syarat "saran berubah" dihapus karena tidak ada alur yang mengubah saran sebuah draf.

Ditolak: memecah menjadi tiga PR (diminta satu PR; commit dipisah per kelompok temuan). Status pemilih karyawan tidak diubah (alasan di bagian 3).

`[⏳ DITERIMA]`, dilacak di PR:
- HR belum bisa mengganti rekomendasi server di layar (bagian 2).
- Course rencana bisa diganti HR lain di antara kartu tampil dan `POST /plan-items/:id/assign`, karena permintaan itu tidak membawa course yang dilihat HR.
- Saat `tna.catalog_fallback` mati, pemasangan course lama (`catalogItemRef`) menimpa course yang baru saja diisi orang lain.
- Course Moodle yang dipetakan langsung tetap direkomendasikan saat belajar di EliteMentor dan ditolak saat ditugaskan (`COURSE_NOT_IN_TARGET`), seperti sekarang.

## 11. Triase code review (25 Des)

Dua sumbu (`mattpocock-skills:code-review`) terhadap diff penuh. Spek: dua temuan berat, satu sedang, empat ringan. Standar: dua keras, sisanya pertimbangan.

Diperbaiki, test lebih dulu: course pinjaman yang belum tampil ikut ditugaskan; proses lama beralih ke jalur tanpa pilihan katalog saat gap berganti;
"Unduh daftar gap" membuang pilihan HR; tingkat course hilang setelah terpasang di rencana. Test yang ditulis sesudah perbaikan: rencana lama di LMS sendiri
tanpa tombol pemasangan. Tanpa test baru: pesan LMS sendiri yang menunjuk tombol yang sudah tidak ada, istilah "diundang", letak komentar, field tak terpakai.

Tidak diubah: `COURSE_ALREADY_SET` tetap tanpa pesan (perilaku PK-U1); nama branch ditentukan sesi; pemecahan `TinjauanView.vue` dan penggabungan aturan kecil
yang berulang (kunci kompetensi, akun aktif, atribut cookie) ditunda karena tidak mengubah perilaku.

## 12. Temuan regresi (25 Des)

Suite regresi kasus HR-10 gagal pada versi pertama: di data demo hanya satu dari empat temuan "Analisis insiden" yang punya course dan
`tna.catalog_fallback` mati, sehingga temuan lain tidak bisa ditugaskan dan HR tidak punya cara melengkapinya. Butir 4 bagian 3 dilonggarkan: course boleh
dipakai bersama untuk kompetensi yang sama. Ini lebih longgar dari saran review ("hanya untuk temuan tanpa kompetensi"), tetapi course kompetensi lain tetap
tidak pernah terpasang, course-nya tampil di kartu lebih dulu, dan aturan ini tidak berlaku saat HR bisa memilih course.
