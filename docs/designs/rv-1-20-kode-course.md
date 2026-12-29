# RV-1.20 Kode course dicek ke katalog

Paket RV-1.20 dari rencana perbaikan review 25 Des 2026 (berkas proyek `rencana-perbaikan-25des/paket-kerja.md`; "aturan kerja" di bawah merujuk ke sana). Ukuran S, jalur ringan `egm-lite`. Bergantung pada RV-1.1, jadi base sementaranya branch PR #89. Keputusan KP-1 (b) dijawab pengguna 25 Des (paket kode boleh dikerjakan sebagai PR draf). Istilah **Kode course** ada di `CONTEXT.md`.

## Tujuan

ELGOS tidak menugaskan course yang kodenya tidak ada di katalog organisasi. Kode seperti itu ditolak dengan pesan yang menyebut kodenya dan siapa yang bisa memperbaikinya.

## Masalah

EliteMentor membuat program (wadah satu course) baru untuk kode apa pun yang dibawa tombol belajar karyawan. Program dari kode yang salah tidak punya modul, jadi karyawan mendarat di chat kosong dan rencana belajarnya "Sedang belajar" selamanya. ELGOS punya katalog course per organisasi (`lna_catalog_items`, diisi impor "Katalog course"), tetapi tidak memakainya sebagai pagar:

- `POST /api/tna/plan-items/:id/assign` ("Tugaskan di EliteMentor") menugaskan kode rencana tanpa memeriksa katalog. **Terbukti:** test T1 merah di kode lama. Jawabannya 200 dan karyawan mendapat tombol belajar.
- `PATCH /api/tna/plan-items/:id` menyimpan kode, judul, dan sumber apa pun dari klien. Layar Tinjauan HR memakainya untuk memasang course ke rencana yang belum punya course, termasuk course dari rencana karyawan lain di gap yang sama.
- `PUT /api/ld/trainings/:id/assessment` menyimpan "Kode asesmen di EliteMentor" apa pun. Ini satu-satunya isian di layar tempat kode course diketik. Kode yang salah di sini tidak membuat program (ELGOS belum mengirim tautan untuk pelatihan offline, spek B14), tetapi skor peserta tidak akan pernah cocok.
- Impor "Katalog course" tidak membandingkan kode di berkas dengan katalog. Berkas berisi `sd-basic` membuat course kedua di samping `SD-BASIC`, dan pencocokan bisa memilih yang salah.

## Perilaku baru

Course **dikenal** bila organisasi punya baris katalog **aktif** dengan sumber dan kode yang sama persis. Huruf besar dan kecil dibedakan, karena EliteMentor mencari program dengan kode yang sama persis (diperiksa di kode EliteMentor, 25 Des).

1. **Menugaskan.** Rencana yang course-nya tidak dikenal dijawab `409 COURSE_NOT_IN_CATALOG`. Pemeriksaan ada sesudah `COURSE_NOT_IN_TARGET` dan sebelum klaim (`claimPlanAssignment`), jadi tidak ada resource link, panggilan ke EliteMentor, atau perubahan status penugasan. Berlaku untuk penugasan lewat LTI maupun REST. Rencana yang sudah `sent` tetap dijawab 200.
2. **Memasang course ke rencana (`PATCH`).** Berlaku bila `catalogItemRef`, `catalogItemTitle`, atau `catalogSource` dikirim (`null` = tidak dikirim, seperti sekarang). Sumber dan kode hasil akhirnya, yaitu isian baru atau nilai rencana bila tidak dikirim, harus dikenal; kalau tidak, `400 COURSE_NOT_FOUND` dan tidak ada yang tersimpan. Bila salah satunya kosong, `400 BAD_REQUEST`. Yang disimpan dan diaudit adalah sumber, kode, dan judul **dari katalog**, bukan dari klien. Urutan cek: 404, nilai status, dibekukan, cabang `catalogItemId` (tidak berubah), transisi status, sudah ditugaskan (`409 ALREADY_ASSIGNED`), lalu katalog. PATCH yang hanya berisi `status` tidak berubah.
3. **Asesmen pelatihan offline.** Kode yang bukan course EliteMentor yang dikenal dijawab `400 COURSE_NOT_FOUND`, dan pilihan asesmen lama tetap. Urutan cek: flag `em.webhook_sync`, kosong, katalog, lalu `ASSESSMENT_REF_TAKEN`.
4. **Layar pelatihan offline.** HR tidak lagi mengetik kode. Isian "Kode asesmen di EliteMentor" menjadi pilihan (`<select>`, sama seperti pilihan jabatan dan karyawan di layar itu) dari `emCourses: [{ ref, title }]` di `GET /api/ld/options`, yaitu course EliteMentor aktif urut judul. Kode tersimpan yang tidak ada di daftar tetap tampil dengan tanda "(tidak ada di katalog)". Bila daftar kosong, petunjuk isian menyebut siapa yang bisa mengimpornya. Penolakan server tampil seperti galat lain di layar ini dan pilihan HR tidak hilang.
5. **Impor "Katalog course": beda huruf.** Baris ditolak bila ada course aktif bersumber sama yang kodenya hanya beda huruf besar/kecil. Ada dua pengecualian:
   - Kode persis di baris itu sendiri sedang aktif. Course itu diperbarui, juga bila katalog lama sudah berisi dua tulisan aktif.
   - Baris itu `nonaktif` dan kode persisnya sudah ada di katalog, walau sudah nonaktif. Dengan begitu kode salah tetap bisa dilepas dari rencana (butir 6).

   Baris `nonaktif` dengan tulisan yang belum ada di katalog tetap ditolak, supaya Admin tidak mengira course-nya sudah mati. Membetulkan tulisan butuh dua impor: nonaktifkan yang salah, lalu impor yang benar (satu berkas memang sudah menolak dua tulisan).
6. **Impor "Katalog course": kode salah dinonaktifkan.** Ini jalan keluar untuk rencana yang terlanjur memakai kode salah. Course EliteMentor yang disimpan dengan status `nonaktif` dilepas dari rencana yang belum terkirim: sumber, kode, dan judul course di rencana dikosongkan, sehingga rencana kembali "perlu modul" di semua layar yang sudah ada. Sesudah itu aturan lama berlaku: impor katalog berikutnya mengisinya menurut kompetensi temuan (K-3, rencana `new`), atau HR memilih course di Tinjauan HR (`tna.catalog_fallback`).
   - Hanya rencana `new`/`in_progress` yang status penugasannya kosong atau `failed` dan tidak dibekukan. Rencana Moodle tidak disentuh: rencana itu bisa sudah berjalan di luar ELGOS lewat ekspor, dan kelulusannya dicocokkan lewat kode.
   - Pelepasan berjalan **sesudah** pengisian K-3 di impor yang sama. Jadi impor yang menonaktifkan course tidak pernah langsung memindahkan rencana ke course lain. Akibatnya, bila kode salah dan kode benar ada di satu berkas, rencananya baru terisi otomatis pada impor katalog berikutnya.
   - Tiap kode yang dilepas dicatat di audit `tna.plan_item` (rencana, karyawan, kode lama, batch) dalam satu transaksi dengan pelepasannya. Bila audit gagal, tidak ada rencana yang dilepas dan impornya bisa diulang. Jumlah rencananya ada di hasil impor (`plansReleased`).
7. **Kode salah tidak menular.** Layar Tinjauan HR memasang course yang tampil di kartu ke rencana yang belum punya course. `GET /api/tna/review/solutions` menambah `planItem.courseInCatalog`. Course rencana yang tidak dikenal, misalnya kode salah yang sudah terkirim, hanya tampil di kartu bila semua temuan di kartu itu sudah punya course. Selain itu kartu memakai rekomendasi, course dari dialog, atau tiga pilihan yang sudah ada. Bila yang tersisa hanya saran AI yang belum dikonfirmasi HR, kartu menampilkan tombolnya tanpa course, karena rekomendasi untuk saran itu baru dihitung setelah dikonfirmasi. Akibat aturan ini: karyawan yang satu-satunya course-nya berkode salah diperlakukan seperti yang belum punya course. Temuannya yang lain, bila tanpa rekomendasi, memakai course atau rekomendasi pertama di gap itu, jadi bisa milik rekannya (aturan PK-U6 4.3, tidak diubah).

Pencarian ada di satu fungsi, `findCourse(store, tenantId, { source, ref })` di `integrations/catalog`, yang memakai `itemsByRef` dan mengembalikan course atau `null`. Rute memilih galatnya. Penjelasan kolom di templat impor ikut dibetulkan: "kode program EliteMentor" (dulu "kode modul"), dan akibat status `nonaktif`. Tidak ada migrasi.

| Kapan | Pesan |
| --- | --- |
| `COURSE_NOT_IN_CATALOG`, `COURSE_NOT_FOUND` (kode) | Kode course "X" tidak aktif atau tidak ada di katalog course (LMS: EliteMentor). Minta Admin Organisasi memeriksanya di Admin › Impor data & integrasi. (Nama LMS mengikuti sumber course.) |
| Impor | Kode Course "x" sudah ada di katalog sebagai "X". Samakan huruf besar dan kecilnya; bila "X" yang salah, nonaktifkan dulu lewat impor terpisah |

## Di luar cakupan

- `[⏳ DITERIMA]` **Kode baru yang salah ketik di berkas katalog itu sendiri.** ELGOS belum punya daftar course EliteMentor, jadi kode itu dianggap dikenal. Ini hanya bisa ditutup bila EliteMentor ikut memeriksa: menolak kode yang tidak dikenal, atau membagikan daftar course. Lanjutannya di RV-3.34; itu sebabnya P1-38 dan E-01 ditutup sebagian.
- `[⏳ DITERIMA]` **Satu kode hanya untuk satu pelatihan offline** (`ASSESSMENT_REF_TAKEN`, aturan lama). Bersama butir 3, tiap pelatihan offline dengan asesmen EliteMentor butuh satu course di katalog, dan course itu ikut tampil sebagai pilihan rencana belajar. Belum terasa, karena `em.webhook_sync` mati secara bawaan dan menurut spek B14 tetap mati sampai kontrak webhook disepakati. Tinjau sebelum flag itu dinyalakan (RV-3.34).
- `[⏳ DITERIMA]` **Rencana berkode salah yang macet "sedang dikirim".** Ini hanya terjadi bila server berhenti di antara awal dan akhir satu penugasan (hitungan milidetik di mode LTI). Dulu rencananya bisa ditugaskan ulang setelah lima menit; sekarang kodenya ditolak. Impor tidak melepasnya, karena tautan belajarnya mungkin sudah terbuat dengan kode lama dan akan ikut terpakai oleh course pengganti. Query di bagian Sebelum deploy menampilkannya.
- Penugasan yang sudah terkirim dan peluncurannya tidak berubah, termasuk yang kodenya salah. Daftar rencana yang course-nya kosong di EliteMentor ada di RV-3.34. Kode EliteMentor tidak diubah.
- Ditemukan saat review, sudah ada sebelum paket ini: di organisasi yang belajar di EliteMentor, rencana bisa terisi course Moodle (misalnya karena kolom LMS kosong saat impor), lalu tidak bisa ditugaskan maupun diganti dari layar.

## Pengecualian flag

Tanpa flag baru, karena ini pagar keutuhan data yang harus selalu aktif (aturan kerja 10: dicatat di PR bagian "Pengecualian flag" untuk disetujui Andrian; statusnya menunggu). Pelepasan rencana di butir 6 juga tanpa flag: itu jalan keluar bagi rencana yang ditolak pagar ini, jadi keduanya harus menyala bersama. Butir 3 dan 4 sudah berada di balik `em.webhook_sync`.

## Sebelum deploy

Rencana yang course-nya sudah tidak dikenal akan mulai ditolak. Hitung dulu dengan query baca saja ini. Kode yang benar ditambahkan ke katalog; kode yang salah diimpor dengan status `nonaktif`, supaya rencananya kembali "perlu modul". Pengecualiannya kode yang belum pernah ada di katalog dan bedanya dari course aktif hanya huruf besar/kecil atau spasi di ujung: impor menolak atau merapikannya, jadi rencananya dibetulkan lewat `PATCH /api/tna/plan-items/:id`.

```sql
-- rencana yang akan ditolak saat ditugaskan; macet = masih "sedang dikirim", tidak ikut dilepas oleh impor
SELECT t.slug, quote_literal(p.catalog_item_ref) AS kode, count(*) AS rencana,
       count(*) FILTER (WHERE p.assignment_status = 'sending') AS macet
  FROM ewi.lna_training_plan_items p JOIN ewi.tenants t ON t.id = p.tenant_id
 WHERE p.status IN ('new', 'in_progress') AND p.catalog_source = 'elitementor' AND p.catalog_item_ref IS NOT NULL
   AND p.assignment_status IS DISTINCT FROM 'sent'
   AND NOT EXISTS (SELECT 1 FROM ewi.lna_catalog_items k WHERE k.tenant_id = p.tenant_id AND k.source = p.catalog_source
                      AND k.external_ref = p.catalog_item_ref AND k.active)
 GROUP BY 1, 2 ORDER BY 1, 2;
-- course aktif yang kodenya hanya beda huruf besar/kecil
SELECT t.slug, c.source, array_agg(c.external_ref ORDER BY c.external_ref) AS kode
  FROM ewi.lna_catalog_items c JOIN ewi.tenants t ON t.id = c.tenant_id
 WHERE c.active GROUP BY t.slug, c.source, lower(c.external_ref) HAVING count(*) > 1;
```

Organisasi demo perlu seed demo dijalankan ulang (`SEED=force` di staging), karena rencana demonya memakai `SD-I1` dan `SD-B1`, yang sebelum paket ini tidak ada di katalog demo. Di dev, `dev.sh up` sudah menjalankan `seed:lti-demo`, yang menambahkan `IAC-1512` untuk pelatihan offline demo.

## Bila digabung dengan PR #99

PR #99 memilih course per temuan di Tinjauan HR dan menggantikan `moduleIn` (butir 7). PR yang digabung belakangan mengikuti aturan ini:

- `TinjauanView.vue`: pakai versi PR #99. Butir 7 pindah ke `course-per-temuan.ts`: di `coursesFor`, course rencana yang `courseInCatalog`-nya `false` tidak dipinjamkan ke temuan lain, baik yang tanpa kompetensi maupun yang kompetensinya sama. Git tidak menandai langkah ini sebagai bentrok. Bila terlewat, test RV-1.20 di `b7-tinjauan.spec.ts` gagal.
- `lna-stores.js`: pakai `LEFT JOIN` milik PR #99, dengan `COALESCE(ci.active, false) AS "courseInCatalog"`.
- `e2e/support/tinjauan.ts`: pakai opsi dari kedua PR. Test RV-1.20 tentang saran AI yang belum dikonfirmasi di `b7-tinjauan.spec.ts` ikut disesuaikan, karena kartu PR #99 menampilkan course tiap temuan dan meminta klik kedua untuk course yang belum pernah tampil.
- Spek ini: butir 7 dan E3 mengikuti kartu PR #99. Di sana kode salah tampil lagi, tetapi hanya untuk temuannya sendiri, jadi baris "Kartu masih menampilkan kode salah" di Review kode ikut diberi catatan itu.

## Temuan yang ditutup

P1-38 (sebagian), E-01 (sebagian).

## Test

API (Postgres), `apps/api/tests/integration/rv-1-20-kode-course.test.js`:

- [x] T1 kode di luar katalog ditolak saat ditugaskan; status penugasan kosong; `GET /api/my/learning-plan` karyawan tidak punya tombol EliteMentor. Merah di kode lama.
- [x] T2 kode yang nonaktif, beda huruf besar/kecil, hanya ada di Moodle, atau hanya ada di organisasi lain juga ditolak; kode yang dikenal tetap tertugaskan. Mode REST: adapter EliteMentor tidak dipanggil.
- [x] T3 `PATCH`: kode tak dikenal 400 dan rencana tidak berubah; kode dikenal menyimpan judul dari katalog walau klien mengirim judul lain; sumber atau kode kosong 400; status saja tetap jalan; rencana yang sudah ditugaskan tetap `ALREADY_ASSIGNED`; audit memuat kode dari katalog.
- [x] T4 asesmen offline: kode tak dikenal 400 dan pilihan lama tetap; kode dikenal tersimpan; `emCourses` hanya memuat course EliteMentor aktif organisasi ini.
- [x] T5 impor beda huruf: ditolak dengan menyebut kode yang ada, juga untuk baris `nonaktif`; kode sama persis memperbarui, juga bila dua tulisan sudah aktif; sesudah kode lama dinonaktifkan, tulisan barunya diterima; kode salah yang sudah nonaktif tetap bisa dilepas dari rencana walau tulisan yang benar sudah aktif.
- [x] T6 jalan keluar: impor yang menonaktifkan kode salah mengembalikan rencana ke "perlu modul" tanpa memindahkannya ke course lain untuk kompetensi yang sama, dan tercatat di audit; impor kode yang benar mengisinya, lalu penugasan berhasil. Rencana yang sudah terkirim, dibekukan, `completed`, Moodle, atau milik organisasi lain tidak berubah. Audit yang gagal membatalkan pelepasan, dan impor yang diulang melepasnya.
- [x] T7 `/review/solutions`: `courseInCatalog` benar untuk course yang dikenal, yang tidak ada di katalog, dan yang nonaktif.

Web e2e (API tiruan):

- [x] E1 `ld.spec.ts`: isian kode berisi course dari katalog; memilih lalu menyimpan mengirim kodenya; kode tersimpan di luar katalog tampil dengan tanda.
- [x] E2 `ld.spec.ts`: penolakan server tampil sebagai galat dan pilihan HR tetap; daftar kosong menampilkan petunjuk.
- [x] E3 `b7-tinjauan.spec.ts`: course terkirim yang tidak dikenal tidak dipasang ke rencana lain; yang dipasang rekomendasinya, atau pilihan HR bila tidak ada rekomendasi; kodenya tidak tampil di atas tombol untuk saran yang belum dikonfirmasi, dan tidak dipasang ke saran itu walau tidak ada rekomendasi.

## Berkas

- [x] `apps/api/src/integrations/catalog/index.js` (`findCourse`, pesan)
- [x] `apps/api/src/modules/tna/review-workspace.js`, `apps/api/src/modules/tna/index.js`, `apps/api/src/modules/ld/index.js`
- [x] `apps/api/src/modules/imports/kinds/catalog-courses.js`; `imports/index.js` dan `engine.js` (audit impor bisa ikut transaksi)
- [x] `apps/api/src/db/lna-stores.js` (sering diubah thread lain, jadi hanya kolom baru di `listReviewedForSolutions` dan satu fungsi baru `releaseInactiveCourses`)
- [x] `apps/web/src/screens/b14-ld/api.ts`, `OfflinePanel.vue`; `apps/web/src/api/lna.ts` dan `TinjauanView.vue` (`moduleIn` dan kapan modulnya tampil)
- [x] `apps/api/scripts/seed-demo-data.js`: `SD-I1` dan `SD-B1` masuk katalog demo, supaya rencana demo tetap bisa ditugaskan (kasus regresi HR-10); `seed-lti-demo.js`: `IAC-1512`, kode asesmen pelatihan offline demo; test di `seed-dev.test.js` dan `seed-lti-demo.test.js`
- [x] Test lama yang memakai kode bebas mendapat baris katalog, tanpa mengubah assertion: `tinjauan-hr`, `lti`, `ld`, `alur-ld` (lewat impor); mock di `ld.spec.ts`, `demo-modul.ts` (`/options`), dan `support/tinjauan.ts` (`courseInCatalog`)
- [x] `CONTEXT.md` (Kode course); spek `b7-tinjauan-hr.md` (tabel keputusan assign, butir solutions, PATCH) dan `b14-learning-delivery.md` (`/options`, aturan asesmen, tabel galat); satu kalimat di `em-lti-platform.md` dan `docs/ewi/poc-dna-tna.md`

## Review spek

Putaran 1: tiga reviewer egm tanpa konteks (zoom out + pemahaman, desain, kesiapan implementasi), 41 temuan. Putaran 2, karena ada temuan P0: satu reviewer desain, 9 temuan. Yang sama digabung.

| Temuan | Putusan |
| --- | --- |
| P0: impor mengganti course di rencana belajar tanpa sepengetahuan HR dan tanpa jejak, juga pada rencana yang dibekukan | Diperbaiki: course yang salah dilepas, bukan diganti; berpagar dan diaudit (butir 6) |
| P0: versi kedua, yaitu layar menyamarkan rencana berkode salah sebagai rencana kosong, bisa mengunci rencana dengan course Moodle, dan kartu serta CSV-nya tidak benar | Diperbaiki: versi itu dibuang. Rencananya sungguh dikosongkan, jadi semua layar benar tanpa aturan khusus |
| Rencana `in_progress` atau tanpa kompetensi tetap buntu; course salah yang sudah terkirim ditularkan ke rencana lain | Diperbaiki: butir 6 dan 7 |
| Masalah asesmen offline digambarkan salah; layar ketik-lalu-periksa terlalu besar dan galatnya bisa menggeser tombol Simpan | Diperbaiki: bagian Masalah, butir 4 menjadi `<select>` |
| `PATCH` dipakai layar, bukan API saja; urutan cek, `null`, dan nilai kosong belum tertulis | Diperbaiki: butir 2 |
| Impor: dua aturan bertentangan bila dua tulisan sudah aktif; baris `nonaktif` membuat course baru | Diperbaiki: satu aturan di butir 5 |
| Pesan menyuruh HR ke layar yang tidak ia punya; tiga pesan untuk satu keadaan; LMS selalu ditulis EliteMentor | Diperbaiki: satu pesan, menyebut Admin Organisasi dan LMS sesuai sumber |
| Tujuan menjanjikan lebih dari yang dikerjakan; klaim tanpa sumber; daftar test, seed, dan dokumen kurang; dampak deploy belum dihitung | Diperbaiki di bagian masing-masing |
| Satu kode untuk satu pelatihan offline menjadi syarat kerja | Diterima, lihat Di luar cakupan |
| Klaim penugasan ikut memeriksa katalog, dan resource link lama diperbarui saat course berganti | Ditolak: course yang dinonaktifkan sesaat sesudah pemeriksaan sama dengan dinonaktifkan sesudah penugasan. Link lama pada rencana `failed` hanya mungkin bila basis data gagal di antara dua perintah, dan keadaan itu sudah ada sebelum paket ini |
| Izinkan menonaktifkan dan menambah dua tulisan dalam satu berkas | Ditolak untuk paket ini: pesannya sudah menyebut caranya, dan dua impor tidak memindahkan rencana ke course lain |
| Pesan khusus bila `lms.targets` tanpa EliteMentor | Ditolak: impor sudah menjawab "LMS elitementor belum diaktifkan untuk organisasi ini; hubungi admin ELGOS" |
| Di "Semua karyawan", satu course terpasang ke semua rencana kosong walau kompetensinya berbeda | Ditolak: perilaku lama PK-U1, tidak diubah paket ini |

## Review kode

Satu putaran, dua reviewer tanpa konteks (`mattpocock-skills:code-review`): kesesuaian dengan spek ini dan dengan standar repo. Temuan terberat berbobot sedang.

| Temuan | Putusan |
| --- | --- |
| Sedang: kode salah yang hanya beda huruf dari course aktif, dan sudah nonaktif, tidak bisa dilepas dari rencana (butir 5 dan 6 bertentangan) | Diperbaiki: butir 5, T5 |
| Pelepasan dan auditnya tidak satu transaksi; audit yang tidak ada dilewati diam-diam | Diperbaiki: butir 6, T6 |
| Kartu masih menampilkan kode salah di atas tombol selama ada saran yang belum dikonfirmasi | Diperbaiki: butir 7, E3 |
| Rencana berkode salah yang macet "sedang dikirim" menjadi buntu | Diterima, lihat Di luar cakupan |
| E3 tidak menekan tombolnya, T6 tidak memeriksa batch, pelatihan offline demo memakai kode di luar katalog | Diperbaiki |
| Tanpa flag baru (`CLAUDE.md` aturan 3); pelepasan rencana mengubah data karyawan | Lihat Pengecualian flag, menunggu persetujuan Andrian |
| Nama LMS tertulis mati di fungsi store, istilah organisasi untuk tenant di kode, nama `course` untuk kunci pencarian, `courseInCatalog` opsional | Diperbaiki |
| Pencarian dan penolakan ditulis di tiga rute; pesannya ada di `integrations/catalog`; kode dan judul demo tertulis dua kali di seed | Ditolak: tiap rute punya galat sendiri, satu pesan sengaja diletakkan di samping pencariannya, dan test seed menggagalkan kode demo yang berbeda |

---

`[⏳ DITERIMA]`: risiko yang diterima, dengan pekerjaan lanjutan yang disebut.
