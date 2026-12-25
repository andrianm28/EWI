# RV-1.19 Butir kecil impor, Admin, dashboard, wawancara, dan promosi

Paket ukuran M dari rencana perbaikan review 24 Des. Isinya delapan perbaikan kecil dari rapat dan simulasi UAT 23 Des. Tidak ada migrasi.

**Menutup:** U8-10, U8-17, U8-18, U8-20, U8-21, SPK-16, serta sebagian H-10, AI-5, dan UAT-5. Sisanya: H-10 di RV-1.25 (panduan UAT) dan RV-3.38 (tampilan ringkas), AI-5 di RV-2.4 (protokol ketepatan AI), UAT-5 di RV-3.16 (impor karyawan ketat).

**Sumber:** folder rencana `elgos-eksekusi/rencana-perbaikan-25des/` di berkas proyek, bukan di repo. `paket-kerja.md` memuat paket RV-x.y, `daftar-induk-temuan.md` memuat nomor temuan, dan `rencana.md` memuat keputusan KP-x. UAT-5 di sini adalah nomor temuan review, bukan kasus regresi UAT-5a dan UAT-5b.

**Keputusan yang dipakai:**

- KP-17 (e), saran bawaan A: impor DNA manual tetap ada, dengan nama kartu yang lebih jelas (butir 2). Pak Eji belum menjawab (tenggat 8 Jan 2027). Bila jawabannya B, langkah itu dihapus di paket lain.
- Keputusan penutup rapat 23 Des: yang belum siap disembunyikan dulu, tetapi tidak dibuang (butir 4).
- KP-1 (b), dijawab 25 Des: paket kode boleh dikerjakan sebagai draf PR, tanpa gabung dan tanpa deploy.

## Delapan butir

| No | Temuan | Yang terlihat sekarang | Sebab di kode |
| --- | --- | --- | --- |
| 1 | UAT-5 | Langkah 3.1 "Data karyawan & posisi" terlewat, tetapi 4.1 "Kinerja KPI/OKR/SLA" dan 5.1 "Hasil DNA manual (gap)" diterima tanpa peringatan. Papan gap lalu kosong. | Akun karyawan sudah ada dari undangan, jadi baris berkas cocok lewat email. Jabatan, jenjang, dan atasan belum terisi. `importSteps.ts` hanya menulis prasyarat, tanpa memeriksanya. |
| 2 | U8-10, H-10 | "5.1 Hasil DNA manual (gap)" dikira tempat unggah OKR. | Label di `imports/kinds/dna-results.js` tidak menyebut isinya. |
| 3 | U8-17, SPK-16 | Admin menulis "EliteMentor: Belum dikonfigurasi" padahal peluncuran lewat LTI sudah jalan. | `GET /tenant-admin/imports/summary` hanya memeriksa jalur API lama (`ELITEMENTOR_*` dan `elitementor_organization_id`). |
| 4 | Keputusan rapat | "Pesan ke vendor" dan "Buat modul dengan ELGOS" tampil di Tinjauan HR walaupun alurnya belum siap dipakai. | `fallbackFor()` di `tna/review-workspace.js` menyalakan keduanya begitu Learning Intervention aktif. |
| 5 | AI-5 | "Kesepakatan AI–HR 88%" di dashboard dibaca sebagai ketepatan AI. | Label kartu di `DashboardView.vue`. |
| 6 | U8-18 | Pengingat menyebut ada tindakan baru, sedangkan "Perlu tindakan" di dashboard menulis tidak ada. | Pengingat membaca `GET /ina/access/me`. `GET /dashboard` tidak membaca tindakan Improvement Needs. Baris `non_training_findings` yang sudah ada menghitung temuan, bukan tindakan. |
| 7 | U8-20 | Tombol "Lihat ringkasan temuan" muncul sejak jawaban pertama. | `IvSessionView.vue` hanya mensyaratkan satu jawaban (`hasAnswer`). |
| 8 | U8-21 | Tombol "Rekomendasikan" tetap aktif setelah rekomendasi terkirim. | `CareerPromotionView.vue` tidak membandingkan tombol dengan keputusan atasan yang tercatat. |

## Perubahan

Nomor butir sama dengan nomor test (E1 dan A1 untuk butir 1, dan seterusnya).

### 1. Peringatan urutan impor (API dan web)

Sebuah langkah dianggap **belum siap** bila belum pernah diimpor (`lastImport` kosong) **dan** datanya memang belum ada (`dataReady` salah). Memakai `lastImport` saja tidak cukup, karena data bisa diisi tanpa impor, misalnya lewat Pengguna & peran atau skrip onboarding.

API menambah `dataReady` (boolean) di empat langkah yang menjadi prasyarat, dari satu query `tenantAdmin.prerequisiteData(tenantId)`. Langkah lain tidak membawa `dataReady`, karena bukan prasyarat langkah mana pun.

| Langkah prasyarat | `dataReady` benar bila di tenant ini |
| --- | --- |
| 1.1 `dna_job_levels` | ada jenjang (`lna_career_levels`) |
| 1.3 `dna_competencies` | ada kompetensi yang tidak ditarik (`lna_competencies`, `retired_at` kosong) |
| 2.1 `catalog_courses` | ada course aktif (`lna_catalog_items`) |
| 3.1 `employees` | ada akun berperan `learner` yang tidak nonaktif, dan semuanya sudah punya jabatan |

Web memakai `PREREQ[key].needs` yang sudah ada. `importSteps.ts` mendapat dua fungsi teks, dan nama langkah digabung `formatList()` di `ui/format.ts` (dipindah dari `JobsView.vue`, supaya tidak ada dua salinan):

- `missingText(key, steps)`: peringatan untuk satu langkah, dari langkah prasyarat yang tampil dan belum siap.
- `skippedText(steps)`: peringatan untuk seluruh urutan, satu kalimat per langkah yang belum siap padahal ada langkah sesudahnya yang sudah diimpor.

Langkah tanpa `dataReady` tidak pernah diperingatkan. Jadi web baru dengan API lama, misalnya tab yang terbuka saat deploy, tidak menampilkan peringatan palsu.

Tampilannya:

- Di dalam lipatan "Impor berkas" tampil catatan kuning bila `missingText` tidak kosong: "Belum diimpor: 3.1 Data karyawan & posisi. Impor langkah itu dulu. Bila dilewati, baris bisa ditolak, atau diterima tetapi hasilnya tidak tampil. Untuk 3.1, mengisi jabatan semua karyawan di Pengguna & peran juga cukup." Catatan ini ikut di `aria-describedby` tombol "Pilih berkas", sesudah teks prasyarat.
- Di kartu "Urutan impor" tampil satu catatan kuning bila `skippedText` tidak kosong: "**Urutan terlewat.** 3.1 Data karyawan & posisi belum diimpor, padahal 4.1 Kinerja KPI/OKR/SLA dan 5.1 Skor kompetensi karyawan sudah. Hasilnya bisa tidak tampil sampai langkah itu diimpor. Untuk 3.1, mengisi jabatan semua karyawan di Pengguna & peran juga cukup." Bila ada dua langkah yang terlewat, masing-masing mendapat satu kalimat.
- Kalimat terakhir hanya tampil bila 3.1 termasuk yang belum siap. Tanpa kalimat itu, satu karyawan baru tanpa jabatan membuat layar menyuruh mengimpor ulang seluruh berkas karyawan. Berkas tanpa kolom jabatan malah mengosongkan jabatan yang sudah ada (perilaku lama, bagian RV-3.16).
- Kalimat "berkas yang belum memenuhi prasyarat akan ditolak per baris saat diperiksa" tidak benar untuk kasus ini. Diganti: "baris yang merujuk data yang belum ada di ELGOS ditolak saat diperiksa."

Impor tetap tidak diblokir (PK-U4 bagian 2.1). Batas yang disengaja:

- Hanya `needs` yang diperiksa. Prasyarat bersyarat yang ditulis di catatan (misalnya "bila berkas memakai kolom Jenjang, impor 1.1 dulu") tidak.
- Langkah yang sudah pernah diimpor dianggap siap walaupun isinya kurang, misalnya 3.1 tanpa kolom jabatan. Itu bagian RV-3.16.
- Waktu impor tidak dibandingkan. Impor ulang 3.1 sesudah 4.1 adalah pembaruan biasa.
- Langkah yang tidak tampil bagi pengguna (Admin Platform, modul tertutup) tidak memicu catatan.
- 1.3 selalu menunggu 1.1, juga bila yang diimpor hanya kompetensi inti untuk semua jabatan, yang sebenarnya tidak butuh jenjang. Prasyarat yang tertulis di layar memang begitu.

### 2. Nama impor skor kompetensi (API dan web)

- `label` jenis `dna_results`: "Hasil DNA manual (gap)" menjadi **"Skor kompetensi karyawan"**. Label ini juga nama lembar dan judul Petunjuk di template XLSX. Pembaca berkas memilih lembar pertama selain "Petunjuk", jadi template lama tetap bisa diunggah.
- `description`: "Skor 0-4 per karyawan per kompetensi dari wawancara manual, dasar gap kompetensi. Bukan untuk data KPI atau OKR."
- Kalimat pembuka kartu 5 di `importSteps.ts`: "Skor kompetensi dari wawancara manual dan status lulus program atau course."
- Kunci `dna_results`, nama berkas template, kolom, dan nomor langkah tidak berubah.

### 3. Status EliteMentor di Admin (API dan web)

| Nilai | Arti |
| --- | --- |
| `apiReady` | konfigurasi server `ELITEMENTOR_*` lengkap **dan** `organizationMapped` (syarat lama) |
| `ltiReady` | `lti.available(tenantId)` mengembalikan tool: kunci platform ada, flag `em.lti` menyala, dan tool aktif |

`integrations.elitementor` menjadi `{ status, organizationMapped, lti, sso, webhookSync }`:

- `status` = `terkonfigurasi` bila `apiReady` **atau** `ltiReady`. `lti` = `ltiReady`.
- `sso` hanya benar bila flag-nya menyala **dan** `apiReady`.
- `webhookSync` hanya benar bila flag-nya menyala, `organizationMapped`, rahasia webhook server terpasang, **dan** Learning Delivery terbuka (langganan dan `module.ld`). Rute webhook tidak dipasang tanpa rahasia itu. `ld/sync.js` mencocokkan event ke tenant lewat id organisasi, dan mengabaikannya bila Learning Delivery tertutup. Sebelumnya kedua kata ini hanya mengikuti flag, dan tidak terlihat karena status masih "Belum dikonfigurasi".
- Jawabannya tetap hanya boolean. URL, client id, dan id organisasi tidak dikirim.

Web menulis "EliteMentor: Terkonfigurasi (LTI)", atau "(LTI · SSO · sync-back)" bila beberapa jalur aktif. Paragraf "Perusahaan Anda belum disambungkan ke EliteMentor…" tidak tampil bila `lti` benar. Kata "Terkonfigurasi" dipertahankan (B11 bagian 7 dan 13), karena ini tetap bukan hasil uji panggil. Status ini berlaku untuk satu organisasi. Tombol EliteMentor di Rencana belajar masih mensyaratkan tautan per butir rencana.

### 4. Pilihan modul baru disembunyikan (API)

Flag baru `tna.new_module_options` (`TNA_NEW_MODULE_OPTIONS`, bawaan mati). `fallbackFor()` mengirim `vendor: { enabled: true, modules }` hanya bila flag ini menyala **dan** Learning Intervention aktif. Selain itu `{ enabled: false, modules: [] }`.

- Layar sudah menyembunyikan "Pesan ke vendor" dan "Buat modul dengan ELGOS" bila `vendor.enabled` salah, jadi web tidak berubah. "Ambil dari modul Pareto" dan "Unduh daftar gap" tetap tampil.
- Yang terpengaruh hanya tenant dengan flag induk `tna.catalog_fallback` dan `module.li` menyala, dan hanya saat tidak ada modul yang cocok. Sekarang itu tenant uji di staging.
- Tidak ada seed atau skrip yang menyalakan flag ini. Bila alurnya dinyatakan siap, Admin Platform menyalakannya lewat `PUT /api/admin/flags/:key`.
- Tombol vendor dan rancangan di layar Learning Intervention (Library, Permintaan & pengembangan) tidak disentuh. Layar itu modul tersendiri dan diuji kasus regresi HR-14 sampai HR-16.

### 5. Nama kartu dashboard HR (web)

Label "Kesepakatan AI–HR" menjadi **"Temuan AI disetujui HR"**. Catatannya menjadi "tanpa diubah · target pilot ≥ 85% · bukan ukuran ketepatan AI", karena yang dihitung `agreement()` adalah temuan yang disetujui tanpa diubah. "Tanpa diubah" ditaruh di catatan, bukan di label: di layar 1280 px label yang lebih panjang turun ke baris kedua dan menggeser angkanya dari tiga kartu lain. Catatan untuk keadaan kosong tidak berubah. Nilai, rumus, posisi, dan target tetap. Istilah "Kesepakatan AI–HR" tetap dipakai di kode, `CONTEXT.md`, dan layar Admin Platform. `CONTEXT.md` mencatat label baru di dashboard.

### 6. "Perlu tindakan" memuat tindakan Improvement Needs (API dan web)

Aturannya: setiap pengingat Improvement Needs yang tampil punya baris dengan angka yang sama di "Perlu tindakan".

| Kunci baru | Hitungan | Syarat (selain modul `ina` dan flag `ina.dashboard`) | Teks | Tombol |
| --- | --- | --- | --- | --- |
| `ina_assigned` | `stores.ina.countAssigned(tenant, pengguna)` | flag `ina.workflow` | "n tindakan perbaikan baru untuk Anda" · "Disetujui HR dan ditugaskan kepada Anda." | "Buka tindakan" ke `/ina` |
| `ina_completed` | `stores.ina.countUnseenDone(tenant)` | flag `ina.workflow`, peran `hr_admin` | "n tindakan perbaikan diselesaikan atasan" · "Laporan penyelesaiannya belum dibuka HR." | "Lihat" ke `/ina?selesai=1` |
| `ina_verifications` | `stores.ina.countPending(tenant, pengguna)` | flag `ina.ai_verification` | "n verifikasi tindakan perbaikan menunggu jawaban Anda" · "Wawancara singkat AI tentang status tindakan Anda." | "Buka" ke `/ina/verifikasi` |

- Hitungannya ada di satu fungsi, `inaReminders()` di `modules/ina/access.js`, dengan syarat yang sama dengan `GET /ina/access/me`. `modules/ina/index.js` tidak diubah di paket ini karena termasuk berkas panas (aturan kerja 16). Test integrasi membandingkan angka kedua endpoint, supaya selisih di kemudian hari ketahuan. Memindahkan `/ina/access/me` ke fungsi ini bisa menjadi PR kecil berikutnya.
- Ketiga kunci ditaruh di akhir urutan B3 bagian 3.5. Bila modul atau flag tertutup, store tidak dipanggil. Izin K1 dan daftar bawahan juga tidak dibaca lagi, karena dashboard hanya dibuka HR dan atasan, dan keduanya selalu punya akses bila `ina.workflow` menyala.
- Aturan K1 (atasan melihat Improvement Needs tim hanya bila HR memberinya akses) tetap berlaku. `ina_assigned` dan `ina_verifications` hanya menghitung milik pengguna sendiri, yang memang boleh ia lihat tanpa izin itu (PK-U5 bagian 6). `ina_completed` hanya untuk HR.
- Pengingatnya tetap tampil di kanan bawah, juga di dashboard, karena langkah panduan UAT 6b dan 6c memakainya. Letaknya tepat di atas kartu "Perlu tindakan". Karena itu dashboard menambah ruang gulir untuk setiap baris yang punya pengingat, supaya tautan Pareto dan tombol "Perlu tindakan" tidak tertutup, termasuk saat berpindah dengan keyboard dan di ponsel. Ruangnya mengikuti baris di dashboard, bukan pengingat yang sedang tampil. Tanpa baris itu, tata letaknya tidak berubah.

### 7. Tombol ringkasan muncul setelah AI selesai (web dan API)

Saat flag `tna.interview_summary` menyala, tombol "Lihat ringkasan temuan" hanya tampil bila AI sudah selesai bertanya dan ada jawaban. Ini mengganti keputusan layar B6 ("tautan sekunder setelah minimal satu jawaban") dan mengikuti mockup final, yang juga menampilkannya sesudah semua pertanyaan selesai. Tombol "Akhiri wawancara" saat flag ringkasan mati tidak berubah.

Karena tombol itu tidak ada lagi sebelum AI selesai, pindah dari suara ke mengetik tidak boleh berakhir di kotak jawaban tanpa pertanyaan. Tiga keadaan yang dulu berakhir begitu:

- **Pertanyaan sudah habis.** `POST /:id/voice/switch` mengembalikan `question: null` tanpa keterangan. Jawabannya kini membawa `done`. Nilainya `true` hanya bila sudah ada jawaban, dan pertanyaan berikutnya memang dibutuhkan tetapi tidak ada lagi. Layar lalu menandai AI selesai, dan pesan "lanjutkan dengan mengetik" tidak ditampilkan.
- **AI gagal menyusun pertanyaan.** Mode sudah telanjur dipindah, jadi percobaan kedua dijawab "sudah di mode teks" tanpa pertanyaan. Kini pertanyaan dibuat dulu, baru mode dipindah, sama seperti `/consent`. Bila AI gagal, sesi tetap di mode suara, panel menulis "Sambungan suara selesai", dan "Ketik saja" bisa ditekan lagi. Ketukan kedua selama permintaan berjalan diabaikan.
- **Giliran terpotong.** Bila karyawan menekan "Ketik saja" saat AI masih bicara, atau sambungan putus saat itu, server menyimpan giliran yang terbuka, tetapi browser tidak menerimanya lagi. Sesudah pindah, layar memuat ulang sesi supaya giliran itu tampil.

### 8. Tombol keputusan atasan yang sudah tercatat (web)

Di tab Keputusan promosi, tombol yang sama dengan keputusan atasan yang tercatat menjadi nonaktif. Syaratnya: peran pemanggil `supervisor`, `row.hr` kosong, `row.supervisor.decision` sama dengan tombolnya, dan kolom catatan kosong. Mockup final juga begitu (`off: d.at === 'rec'`).

- Tombol satunya tetap aktif, karena atasan boleh mengubah keputusan sampai HR memutuskan (B16 C6).
- Bila atasan mengetik catatan baru, tombolnya aktif lagi. Dengan begitu catatan bisa diperbarui, dan atasan baru bisa mencatat ulang keputusan yang sama atas namanya.
- Tahap HR tidak terpengaruh. Sesudah HR menunda (`row.hr` terisi), siklus baru dimulai dan tombol atasan aktif lagi.
- Tombol memakai `aria-disabled="true"` dan klik diabaikan, juga selama permintaan berjalan. Dengan `disabled`, fokus keyboard hilang dari tombol yang baru ditekan. Keterangan khusus pembaca layar (`aria-description`): "Sudah tercatat. Tulis catatan baru untuk memperbaruinya."
- Sesudah berhasil, baris itu diganti dengan jawaban POST, yang memang berisi baris terbaru. Permintaan daftar kedua tidak dibutuhkan lagi, dan tidak ada jeda ketika tombol lama sempat aktif.

## Alternatif yang dipertimbangkan

| Pilihan | Kenapa tidak dipakai |
| --- | --- |
| Butir 1: peringatan dari `lastImport` saja, tanpa ubahan API | Salah di dua arah. Tenant yang datanya diisi tanpa impor terus diperingatkan, dan akun tanpa jabatan tidak bisa dibedakan. |
| Butir 1: menolak impor di luar urutan | PK-U4 bagian 2.1 memutuskan impor tidak diblokir. Pengetatannya masuk RV-3.16. |
| Butir 6: dashboard web memanggil `/ina/access/me` sendiri | Angka "Perlu tindakan" jadi berasal dari dua sumber, dan setiap syarat ditulis dua kali di web. |
| Butir 7: web menyimpulkan "selesai" dari `question: null` | Jawaban yang sama juga berarti "pertanyaan terakhir masih menunggu", jadi layar akan salah menutup percakapan. |
| Butir 8: API mengirim tombol yang nonaktif | API memang tetap menerima keputusan yang sama (B16 C6). Yang keliru hanya tampilannya. |

## Flag

- Flag baru: `tna.new_module_options` (butir 4).
- Butir lain tidak memakai flag baru. Semuanya memperbaiki teks, status, atau syarat tampil yang salah di layar yang sudah di balik flag: `admin.tenant` (1, 2, 3), `dashboard.main` (5, 6; butir 6 juga `ina.*`), `tna.interview_summary` (7), dan `promotion.recommendation` (8). Aturan kerja 10 meminta flag untuk perilaku baru, jadi pengecualian ini ditulis di PR untuk **diputuskan Andrian**. Tiap butir punya commit sendiri, dan perbaikan reviunya memakai nomor butir yang sama, sehingga bisa dibatalkan satu per satu.
- PR #96 berjalan sejajar dan menambah berkas profil flag. Siapa pun yang digabung belakangan perlu mencatat `tna.new_module_options` dengan nilai mati di `core/flags/profiles/tahap-ukur.json`, karena test profilnya gagal bila ada flag yang tidak tercatat. Alasan `module.li` di `uji-ulang.json` juga masih menyebut "Buat modul dengan ELGOS".

## Pengiriman

- Satu draf PR dengan base `claude/project-thread-e9ajwy` (PR #89), karena paket ini bergantung pada RV-1.1 yang belum selesai. Sesudah PR #89 digabung, base diarahkan ulang ke `scbrmb`.
- Paket meminta dua PR kecil menurut area. Thread ini hanya boleh mendorong ke satu branch, jadi pemisahannya lewat commit: butir 1 sampai 3 (Admin) lebih dulu, lalu 4 sampai 8 (layar lain). Setiap commit lulus test-nya sendiri.
- PR ini menyentuh impor, jadi butuh dua persetujuan manusia (aturan kerja 14).

## Dampak ke panduan UAT

Panduan ada di luar repo dan dikerjakan RV-1.25. Langkah yang teksnya berubah sesudah kandidat dipasang:

- 1c-2: "Hasil DNA manual (gap)" menjadi "Skor kompetensi karyawan". Bila 3.1 terlewat, ada catatan kuning.
- 1d-2: kalimat pembuka kartu 5, dan status "EliteMentor: Terkonfigurasi (LTI)".
- 2-1: nama kartu "Temuan AI disetujui HR".
- 4-3: tombol "Lihat ringkasan temuan" baru muncul sesudah AI selesai bertanya.
- 5-6: "Pesan ke vendor" dan "Buat modul dengan ELGOS" tidak tampil.
- 6b-1: tindakan baru juga tampil di "Perlu tindakan".
- 8-2: "Rekomendasikan" nonaktif sesudah tercatat.

## Asumsi dan risiko

- `[⚠️ BELUM TERVERIFIKASI]` Nama "Skor kompetensi karyawan" dan "Temuan AI disetujui HR" belum dicoba ke penguji. Dicek di sesi uji manusia berikutnya (RV-1.27).
- `[⏳ DITERIMA]` Karyawan tidak bisa lagi mengakhiri wawancara lebih cepat saat flag ringkasan menyala, karena `/complete` menolak karyawan (409 `SUMMARY_REQUIRED`) dan tombol ringkasan menunggu AI selesai. Batasnya 8 pertanyaan (5 untuk sesi 15 menit). Karyawan bisa menutup halaman dan melanjutkan nanti, atau menarik persetujuan. Menutup atau melanjutkan dengan sengaja masuk RV-3.23.
- `[⏳ DITERIMA]` Dua keadaan sempit di wawancara suara masih menampilkan kotak jawaban walaupun AI sudah selesai: halaman dimuat ulang sesudah pindah ke mengetik padahal giliran AI terakhir terpotong, dan sambungan putus tepat saat AI mengucapkan kalimat penutup. Karyawan bisa keluar dengan mengirim satu jawaban lagi.
- `[⏳ DITERIMA]` Baris 4.1 atau 5.1 yang ditolak karena karyawannya belum ada tidak masuk sendiri sesudah 3.1 diimpor. Hasil impor sudah menulis jumlah baris yang ditolak.
- `[⏳ DITERIMA]` Pengingat dimuat ulang saat pindah layar, sedangkan dashboard saat dibuka. Keduanya bisa berbeda sebentar bila data berubah selagi layar terbuka.

## Yang tidak diubah

- `imports/kinds/employees.js` (RV-3.16), `imports/kinds/performance.js` (PR #91), konfirmasi kirim wawancara (RV-1.17, PR #97), tampilan ringkas (PR #85), dan panduan UAT (RV-1.25).
- Kata "SSO" di status EliteMentor. Flag `em.sso` tidak dibaca kode lain, jadi kata itu hanya berarti flag-nya menyala dan jalur API siap.
- "Perlu tindakan" belum memuat tindakan yang lewat tenggat (ada di mockup, B3 bagian 3.5) dan tindakan yang menunggu persetujuan HR. Pengingat juga tidak menyebutnya, jadi keduanya bukan bagian U8-18. Belum ada paket yang memuatnya.

## Test (ditulis lebih dulu)

E2E dengan API tiruan, minimal satu per butir:

- [x] E1 `admin-tenant.spec.ts`: 4.1 sudah dan 3.1 belum → catatan di "Urutan impor" dan di lipatan 5.1, terbaca sebagai deskripsi "Pilih berkas"; lipatan 3.1 tanpa catatan; data karyawan sudah ada tanpa impor → tanpa catatan; tenant baru → tanpa catatan di "Urutan impor"; langkah yang tidak tampil atau tanpa `dataReady` → tidak diperingatkan.
- [x] E2 `admin-tenant.spec.ts`: kalimat pembuka kartu 5 baru, dan halaman tidak menyebut "hasil DNA".
- [x] E3 `admin-tenant.spec.ts`: hanya LTI aktif → "EliteMentor: Terkonfigurasi (LTI)", dan paragraf "belum disambungkan" tidak ada.
- [x] E4 `b7-tinjauan.spec.ts`: pilihan modul baru mati → tidak ada "Pesan ke vendor" maupun "Buat modul dengan ELGOS"; dua pilihan lain tetap ada. Test ini lulus sejak awal karena web tidak berubah; bukti merahnya ada di A4.
- [x] E5 `dashboard.spec.ts`: label dan catatan baru; label lama tidak ada; atasan tidak melihat keduanya. Baseline snapshot dibuat ulang.
- [x] E6 `dashboard.spec.ts`: atasan melihat baris dan pengingat dengan angka yang sama, dan tombolnya membuka Improvement Needs; HR melihat "diselesaikan atasan" yang menuju `/ina?selesai=1`; tautan Pareto dan tombol baris yang difokus dengan keyboard tidak tertutup pengingat, di layar 1280 px dan 390 px.
- [x] E7 `iv.spec.ts`: sesudah jawaban pertama yang masih dilanjutkan AI, tombol ringkasan belum ada; sesudah AI selesai, ada. `iv-suara.spec.ts`: sambungan suara putus saat pertanyaan habis → tombol ringkasan ada; kotak jawaban, ajakan mengetik, dan "Kembali ke suara" tidak ada. Wawancara suara selesai biasa → tombol ringkasan ada. AI gagal saat pindah → galat tampil, "Ketik saja" bisa diulang, dan ketukan ganda hanya satu permintaan. "Ketik saja" saat AI bicara → pertanyaannya tetap tampil.
- [x] E8 `b16-cp.spec.ts`: sesudah direkomendasikan, "Rekomendasikan" nonaktif, fokus tetap di tombol, dan klik tidak mengirim apa pun; "Tunda" tetap aktif; catatan baru mengaktifkannya lagi; HR tetap bisa menunda walaupun atasan menunda; keputusan yang gagal dikirim bisa dicoba lagi.

API:

- [x] A1 `integration/tenant-admin.test.js`: `dataReady` untuk keempat prasyarat, termasuk akun karyawan tanpa jabatan → salah; data tenant lain tidak dihitung.
- [x] A2 `unit/imports.test.js`: label, deskripsi, dan nama lembar template `dna_results`; berkas dengan nama lembar lama tetap terbaca.
- [x] A3 `integration/tenant-admin.test.js`: tool LTI aktif tanpa pemetaan organisasi → `terkonfigurasi`, `lti: true`; flag `em.lti` mati → `belum_dikonfigurasi`; `sso` dan `webhookSync` salah bila salah satu syaratnya tidak terpenuhi, termasuk Learning Delivery yang tertutup.
- [x] A4 `integration/tinjauan-katalog-fallback.test.js`: `vendor.enabled` hanya benar bila flag baru dan Learning Intervention menyala.
- [x] A6 `unit/dashboard.test.js`: modul atau flag tertutup → kunci tidak dikirim dan store tidak dipanggil; atasan tidak menerima `ina_completed`. `integration/dashboard.test.js`: angkanya sama dengan `/ina/access/me` untuk HR dan atasan.
- [x] A7 `integration/b19-suara.test.js`: pindah ke teks saat pertanyaan habis → `done: true`; saat pertanyaan masih ada atau sudah di mode teks → `done: false`; AI gagal → 503, mode tetap suara, dan percobaan berikutnya mendapat pertanyaan.

Regresi (`tests/regresi`): AT-08 menekan "Rekomendasikan" di baris Budi, bukan tombol pertama di tabel. Kasus itu tetap hijau di stack baru, tetapi gagal bila dijalankan dua kali di stack yang sama, karena tombolnya sudah nonaktif. Teks langkah UAT-1c mengikuti nama baru. UAT-4 menjawab sampai AI selesai bertanya, karena tombol ringkasan tidak ada lagi sebelum itu.

## Berkas

API (`apps/api/`):

- [x] Ubah `src/core/flags/index.js`
- [x] Ubah `src/db/tenant-admin-stores.js`
- [x] Ubah `src/modules/dashboard/index.js`
- [x] Ubah `src/modules/imports/kinds/dna-results.js`
- [x] Ubah `src/modules/ina/access.js`
- [x] Ubah `src/modules/interviews/index.js`
- [x] Ubah `src/modules/tenant-admin/index.js`
- [x] Ubah `src/modules/tna/review-workspace.js`
- [x] Ubah `tests/unit/{dashboard,imports}.test.js`, `tests/integration/{b19-suara,dashboard,tenant-admin,tinjauan-katalog-fallback}.test.js`

Web (`apps/web/`):

- [x] Ubah `src/api/dashboard.ts`, `src/api/tenantAdmin.ts`, `src/api/lna.ts` (komentar)
- [x] Ubah `src/screens/b11-admin/ConfigView.vue`, `ImportStepBlock.vue`, `JobsView.vue`, `importSteps.ts`
- [x] Ubah `src/ui/format.ts`, `src/ui/index.ts` (`formatList`)
- [x] Ubah `src/screens/b3-dashboard/DashboardView.vue`
- [x] Ubah `src/screens/b6-iv/IvSessionView.vue`, `src/screens/b6-iv/PanelSuara.vue`, `src/screens/b6-iv/api.ts`
- [x] Ubah `src/screens/b16-cp/CareerPromotionView.vue`
- [x] Ubah `e2e/{admin-tenant,b16-cp,b7-tinjauan,dashboard,iv,iv-suara}.spec.ts`
- [x] Ubah `e2e/__snapshots__/dashboard-hr-terang.png`, `e2e/__snapshots__/dashboard-hr-gelap.png`

Regresi dan dokumen:

- [x] Ubah `tests/regresi/kasus.mjs`, `tests/regresi/kasus-uat-11des.mjs`
- [x] Ubah `CONTEXT.md`
- [x] Ubah `docs/designs/`: `b3-dashboard.md`, `b6-wawancara-akar-masalah.md`, `b11-admin-tenant.md`, `b16-career-promotion.md`, `b19-wawancara-suara.md`, `mom-uat-final-15des.md`, `pk-u1-katalog-rencana-belajar.md`, `pk-u4-impor-di-admin.md`

## Review

**Review spek egm (25 Des 2026, satu putaran).** Lima reviewer berjalan sejajar tanpa konteks percakapan: zoom-out, comprehension, design, implementation-readiness, dan codebase-details. Hasilnya 3 Blocker, 31 Major, dan 62 Nit, banyak yang tumpang tindih. Kelimanya membenarkan penyebab kedelapan butir. Tidak ada temuan tentang isolasi tenant atau data pribadi.

| Temuan | Triase |
| --- | --- |
| Blocker: `webhookSync` ditulis memakai jalur API, padahal memakai rahasia webhook | Perbaiki. Syaratnya ditulis ulang di butir 3 |
| Blocker: alasan perubahan AT-08 salah | Perbaiki. Alasannya ditulis ulang di bagian Test |
| Blocker: alternatif tidak ditulis | Perbaiki. Bagian "Alternatif yang dipertimbangkan" |
| `lastImport` salah di dua arah | Perbaiki. `dataReady` dari API |
| Pindah dari suara ke mengetik bisa buntu sesudah butir 7 | Perbaiki. `done` di `/voice/switch` |
| Butir 7 menghapus satu-satunya cara mengakhiri lebih cepat | Diterima sebagai risiko, ditulis di "Asumsi dan risiko" |
| Fokus hilang dan klik ganda selama permintaan berjalan (butir 8) | Perbaiki. `aria-disabled` juga saat sibuk, baris diganti dari jawaban POST |
| Atasan baru tidak bisa mencatat ulang keputusan yang sama | Ditolak sebagian. Menulis catatan mengaktifkan tombolnya; API tidak ditambah |
| Salinan kedua aturan pengingat Improvement Needs | Perbaiki. Satu fungsi di `ina/access.js` dan test pembanding |
| Baris lewat tenggat dan menunggu persetujuan tidak ada | Di luar lingkup, dicatat di "Yang tidak diubah" |
| Label dashboard tidak menyebut "tanpa diubah" | Perbaiki, di catatan kartu (labelnya harus muat satu baris) |
| Tujuh butir tanpa flag baru | Eskalasi ke Andrian lewat PR |
| Bentuk pengiriman, dampak panduan, dan jalur berkas kurang jelas | Perbaiki. Bagian "Pengiriman", "Dampak ke panduan UAT", dan "Berkas" |

**Review diff (25 Des 2026, satu putaran).** Empat reviewer berjalan sejajar tanpa konteks percakapan: Standards dan Spec (`mattpocock-skills:code-review`), codebase-details, dan implementation-readiness (egm). Tidak ada Blocker, dan tidak ada yang menemukan syarat spek yang hilang atau pelanggaran isolasi tenant.

| Temuan | Triase |
| --- | --- |
| Major: AI gagal saat pindah dari suara ke mengetik membuat sesi buntu | Perbaiki. Pertanyaan dibuat sebelum mode dipindah, dan ketukan kedua diabaikan |
| Major: satu akun tanpa jabatan membuat layar menyuruh mengimpor ulang semua karyawan | Perbaiki. Catatan untuk 3.1 menyebut jalan lewat Pengguna & peran |
| "sync-back" ditulis walaupun Learning Delivery tertutup | Perbaiki, dengan test langganan dan flag |
| Tautan Pareto bisa tertutup pengingat di layar satu kolom | Perbaiki. Test fokus juga berjalan di 390 px |
| `GET /dashboard` atasan membaca izin K1 dan daftar bawahan dua kali | Perbaiki. `inaReminders()` memutuskan dari peran |
| Baris yang punya pengingat ditebak dari awalan `ina_`; penggabungan nama langkah ditulis sendiri | Perbaiki. Tanda `reminder` di `ACTIONS`, dan `formatList()` |
| Test belum mencakup isolasi tenant katalog, organisasi tanpa pemetaan, akhir suara biasa, langkah tersembunyi, dan keputusan yang gagal dikirim | Ditambah |
| Kalimat yang tidak tepat di B3, B19, PK-U4, dan spek ini | Perbaiki |
| Butir 1 dan 6 tanpa flag baru (CLAUDE.md aturan 3) | Eskalasi ke Andrian lewat PR |
| `aria-description` hanya dipakai di butir 8; layar lain memakai `aria-describedby` | Tetap. Mockup tidak menampilkan keterangan itu, dan `aria-describedby` butuh teks yang ada di halaman |
| "Rekomendasikan" yang nonaktif tidak punya petunjuk yang terlihat | Tetap, sama dengan mockup. Kolom Atasan di baris yang sama sudah menulis "Merekomendasikan" |
| Teks pengingat ada di dua berkas | Ditunda, karena menyatukannya adalah refaktor (aturan kerja 16). E2E memeriksa keduanya |
| Ruang gulir memakai tinggi pengingat dari `AppShell.vue` | Tetap. Dijaga test fokus. Di layar 320 px teks pengingat turun ke baris ketiga, jadi ruangnya kurang sekitar 30 px |
| Dua keadaan sempit di wawancara suara | Diterima sebagai risiko |
| Muat ulang menyembunyikan pertanyaan terakhir yang belum dijawab | Perilaku lama. Diperbaiki PR #97 |

**Cek penyimpangan (egm-drift-report, 25 Des 2026).** Spek ini dan delapan spek di bagian "Berkas" dibandingkan dengan kode sesudah semua perbaikan reviu. Satu penyimpangan ditemukan dan diperbaiki: B16 bagian 10 belum menyebut test keputusan yang gagal dikirim. Selain itu tidak ada penyimpangan.
