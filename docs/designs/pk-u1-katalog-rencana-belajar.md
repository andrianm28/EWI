# PK-U1 Katalog EliteMentor ke rencana belajar

Status: dibangun (14 Des 2026), spek disamakan dengan kode setelah review diff. Paket PK-U1 dari rencana perbaikan UAT 11 Des
(`/mnt/project-files/elgos-eksekusi/uat-11des/rencana-perbaikan-uat-11des.html`, butir aksi #2, temuan U-18 dan AI-2).
Flag baru: `tna.catalog_fallback` (default mati). Tanpa migrasi.

## 1. Masalah

Di UAT 11 Des, Training Needs berhenti di layar Tinjauan HR dengan teks "Belum ada modul yang cocok di katalog.
Rencana dibuat sebagai kebutuhan modul baru." Setelah itu HR tidak punya langkah lanjutan:

- Tombol "Tugaskan di EliteMentor" tetap tampil. Setiap rencana tanpa course ditolak API dengan
  `409 NEEDS_MODULE` ("Rencana ini belum punya course. Pilih atau buat modulnya dulu."), tetapi layar tidak memberi
  tempat untuk memilih atau membuat modul (`apps/web/src/screens/b7-tinjauan/TinjauanView.vue`, `runTraining`).
- Course hanya dicocokkan lewat pemetaan course ke kompetensi di impor katalog (`lna_catalog_item_competencies`,
  `apps/api/src/db/lna-stores.js` `catalog.findForCompetency`). Tautan modul Library ke course
  (`PATCH /api/li/modules/:id`, kolom `li_modules.catalog_item_id`) dan tautan modul ke kompetensi
  (`li_module_competencies`, terisi dari Paket DACUM) tidak dipakai saat mencocokkan. Jadi modul Pareto yang sudah
  ditautkan HR ke course di Library tetap "tidak cocok" di Training Needs.

Arahan peserta UAT (Pak Eji, transkrip 2:32:36–2:32:53): rencana belajar "dikonekkan ke Pareto dulu", "kalau nggak ada
akan ada pilihan buat HR melengkapi modul yang mana yang belum". Rencana perbaikan menamai pilihannya: "Ambil dari
modul Pareto", "Pesan ke vendor", "Unduh daftar gap".

Yang **sudah tertutup** untuk uji ulang 15 Des (tidak dikerjakan ulang di sini): impor katalog punya kolom LMS
(`elitementor`), sehingga langkah operator DB hilang (PR #75, T5). Validasi stack sementara memetakan OKR → Fondasi
Layanan → SD-BASIC 3/3 (memori `elgos-uji-ulang-15des`).

## 2. Tujuan dan batas

Tujuan:

1. **Cocokkan lewat modul Pareto.** Bila kompetensi temuan tidak punya course lewat pemetaan katalog, cari course
   lewat modul Library yang terhubung ke kompetensi itu dan sudah ditautkan ke course.
2. **Pilihan bila tetap tidak ada yang cocok.** Kartu "Solusi pelatihan" menampilkan tiga pilihan: ambil course dari
   katalog modul Pareto, pesan modul ke vendor, atau unduh daftar gap. Tidak ada lagi tombol yang pasti gagal.

Di luar paket ini:

- Sinkron katalog lewat API EliteMentor (flag `em.api_sync`, EWI PR #83). Course hasil sinkron masuk tabel yang sama
  (`lna_catalog_items`, sumber `elitementor`), jadi muncul di pilihan katalog tanpa perubahan di sini.
- Menyimpan pilihan HR sebagai pemetaan course ke kompetensi untuk temuan berikutnya. `[⏳ DITERIMA]` Pilihan HR
  berlaku untuk rencana gap itu saja. Gap lain dengan kompetensi yang sama memilih lagi. Bila HR ingin permanen,
  tautkan modul ke course di Library (jalur tujuan 1). Ditinjau ulang setelah pilot.
- Ekspor agregat tanpa identitas untuk vendor. Ekspor gap yang ada berisi identitas karyawan, jadi teks layar tidak
  menyarankannya untuk vendor.
- Mengirim apa pun ke vendor. ELGOS hanya mencatat permintaan di Learning Intervention (B13, sudah ada).
- Tampilan mockup Pak Eji yang sudah 1:1 tidak berubah. Pilihan hanya muncul di keadaan "tidak ada modul", yang tidak
  ada di mockup.

## 3. Pengguna dan layar

Hanya HR (sama dengan seluruh rute tinjauan, `requireRole(HR_ADMIN)`). Layar: Tinjauan temuan AI per gap
(`/tna/tinjauan?...`, kartu "Solusi pelatihan").

**Istilah.** "Modul Pareto" di layar ini = course di katalog modul Pareto: course yang diimpor HR di langkah 1b
(template "Katalog course", kolom LMS) atau nanti masuk lewat sinkron EliteMentor (PR #83). Istilah ini mengikuti
panduan UAT ("1b Katalog modul Pareto") dan ucapan peserta UAT. Ini berbeda dari "prioritas Pareto" di Library
Learning Intervention (subset modul dengan gap terbesar). Dialog mengurutkan course yang tertaut ke modul Library untuk
kompetensi gap ini paling atas, jadi modul prioritas Pareto yang sudah punya course muncul lebih dulu.

> Diubah 31 Des (`pareto-wawancara-kompetensi.md` bagian 7): di layar namanya kini "katalog course". "Modul Pareto" sekarang berarti kompetensi yang
> dipilih HR untuk jabatannya (`CONTEXT.md`, Kompetensi Pareto).

### 3.1 Keadaan kartu

> Diubah 25 Des (`perbaikan-review-25des-pr89.md` bagian 3): `kursus` kini dihitung **per temuan**, bukan satu untuk seluruh gap, dan pilihan HR berlaku per
> kompetensi. Tabel ini berlaku bila semua temuan memakai satu course; keadaan campuran ada di spek itu.
> Di kode: `module_` menjadi `coursesFor`, `chosen` menjadi `picks`, `allSent` menjadi `trainingDone`. `needsAttach` juga berlaku saat fallback mati.

`fallback` = server mengirim `solutions.fallback` (flag `tna.catalog_fallback` menyala). `kursus` = `module_` di
`TinjauanView.vue`, berurutan: course rencana yang sudah terpasang → rekomendasi server → pilihan HR (`chosen`).

| fallback | kursus | Yang tampil |
| --- | --- | --- |
| tidak | ada / tidak | Persis seperti sekarang (regresi). |
| ya | ada, dari rencana atau server | Seperti sekarang (blok modul + tombol utama). |
| ya | ada, dari `chosen` | Blok modul + chip "Dipilih HR" + tombol teks "Ganti course" + tombol utama. |
| ya | ada, tetapi ada rencana tanpa course (`needsAttach`) | Tombol utama "Buat rencana" tetap tampil walau semua temuan sudah punya rencana, supaya course terpasang (mode LMS sendiri / tanpa penugasan langsung). |
| ya | tidak ada, belum semua temuan punya rencana | Pilihan 3.2. Tombol utama disembunyikan. |
| ya | tidak ada, semua temuan sudah punya rencana tanpa course | Catatan "Rencana dibuat sebagai kebutuhan modul baru." + pilihan 3.2. |
| ya | sudah terkirim semua (`allSent`) | Catatan sukses seperti sekarang. |

"Tombol utama" tetap seperti sekarang: "Tugaskan di EliteMentor" bila `assignAvailable`, selain itu "Buat rencana"
lalu "Unduh daftar gap (CSV)". Keadaan "hanya saran AI yang belum dikonfirmasi" (`training.length = 0`) tidak berubah:
server belum menghitung apa pun, jadi blok modul dan pilihan tidak tampil sampai HR mengonfirmasi.

### 3.2 Pilihan saat tidak ada modul

Teks "Belum ada modul yang cocok di katalog. Pilih cara melengkapinya:" lalu grup tombol berbingkai berlabel
"Cara melengkapi modul":

- **Ambil dari katalog course**: membuka dialog 3.3. Bila `fallback.catalogCount = 0`, tombol diganti teks
  "Katalog belum berisi course. Impor katalog di Admin › Impor data & integrasi."
- **Pesan ke vendor**: tautan ke Library Learning Intervention. Satu sampai tiga modul terkait → satu tautan per modul
  "Pesan ke vendor: <kode>" ke `/lib?modul=<id>` (detail modul dengan tombol permintaan vendor). Tidak ada modul terkait
  atau lebih dari tiga → satu tautan "Pesan ke vendor" ke `/lib`. Tidak tampil bila `fallback.vendor.enabled = false`,
  yaitu flag `tna.new_module_options` mati (bawaan, sejak RV-1.19) atau Learning Intervention tidak aktif.
- **Unduh daftar gap**: teks bantu "Rencana dibuat sebagai kebutuhan modul baru, lalu daftar gap per karyawan diunduh
  untuk LMS atau tim konten internal." Urutan (sama pola dengan `runTraining`): konfirmasi saran AI pelatihan → bila
  gagal dimuat ulang, berhenti → buat rencana tanpa course untuk temuan yang belum punya, kumpulkan galat per temuan →
  unduh CSV ekspor yang ada (filter gap) walau sebagian gagal → muat ulang solusi → tampilkan galat (pakai
  `savedButStale` bila ada yang tersimpan). CSV berisi identitas karyawan (kolom ekspor lama), jadi teks bantu tidak
  menyarankan mengirimnya ke vendor.

### 3.3 Dialog "Ambil dari katalog course"

`UiDialog` (`<dialog>` modal, fokus awal di kolom cari, Esc menutup, fokus kembali ke tombol pembuka).

- `<search>` + `input type="search"` berlabel "Cari course" (`autocorrect="off"`, `spellcheck="false"`), menyaring
  judul dan kode di klien.
- `<fieldset>` + `<legend>` "Course di katalog" berisi radio. Tiap baris: judul, kode (mono), sumber (EliteMentor /
  Moodle; label sama dengan Konfigurasi organisasi), dan chip "Modul <kode>" untuk modul Library yang tertaut. Urutan
  dari server (4.3). Pilihan yang tersembunyi oleh pencarian tidak bisa dipakai; membuka lagi lewat "Ganti course"
  mencentang pilihan saat ini. Setelah "Pakai course ini", fokus pindah ke "Ganti course".
- Teks bantu menyebut temuan yang mendapat course ini, mis. "Course ini untuk 2 temuan: Komunikasi." (diubah 25 Des: per kompetensi).
- "Pakai course ini" (nonaktif sampai satu radio dipilih) dan "Batal". Memilih radio tidak menyimpan (guide `forms`).
- Setelah dipakai, kartu masuk baris "dari `chosen`" di 3.1. Pilihan hanya ada di layar sampai tombol utama ditekan;
  teks bantu dialog: "Course dipasang saat Anda menekan tombol berikutnya." `[⏳ DITERIMA]`
- Tombol utama memasang course lewat `PATCH /api/tna/plan-items/:id` dengan `catalogItemId` (4.4) untuk tiap rencana
  tanpa course. `409 COURSE_ALREADY_SET` (diisi orang lain sementara itu) tidak dihitung galat; rencana itu tidak
  ditugaskan di putaran ini (course itu belum dilihat HR) dan solusi dimuat ulang. Rencana dengan `assignmentStatus`
  `sending` dilewati. Tautan "Pesan ke vendor" nonaktif selama solusi berjalan.

## 4. API

Lokasi: router tinjauan (`apps/api/src/modules/tna/review-workspace.js`, HR, di balik `tna.review_workspace`) untuk
4.2 dan 4.3; router TNA (`apps/api/src/modules/tna/index.js`, HR dan atasan, tanpa `tna.review_workspace`) untuk
`POST /findings/:id/plan` dan `PATCH /plan-items/:id`. Antrean tinjauan lama ikut mendapat pencocokan lewat modul
saat flag menyala.

Satu helper `allowedSources(conf)` di `apps/api/src/core/settings`: `['elitementor']` bila
`conf.lms.delivery = 'elitementor'`, selain itu `conf.lms.targets`. Alasan: penugasan EliteMentor menolak course bukan
EliteMentor (`409 COURSE_NOT_IN_TARGET`).

### 4.1 Pencocokan lewat modul

Kontrak: `createCatalogService.match({ tenantId, targets, competency, tier, moduleSources })`. Untuk tiap sumber,
adapter dipanggil `findForCompetency({ tenantId, competency, tier, viaModules: moduleSources.includes(source) })` dan
mengembalikan `[{ id?, ref, title, url, programTier? }]`; `match` menambah `catalogItemId` (= `id`) bila ada. `memoryAdapter`
mengabaikan `viaModules`. Kunci nama kompetensi satu definisi di `apps/api/src/db/competency-key.js`
(`competencyKeySql`), dipakai juga oleh Library.

Untuk tiap sumber di `targets` berurutan:

1. Pemetaan katalog langsung. Urut: tingkat yang diminta, tingkat terendah, tanpa tingkat, judul (diubah 25 Des).
2. Bila `viaModules`, langkah 1 kosong, dan sumber ada di `allowedSources(conf)`: course aktif sumber itu yang
   ditautkan (`li_modules.catalog_item_id`) ke modul Library yang terhubung ke kompetensi **dengan nama yang sama setelah
   dinormalisasi** (`lower(regexp_replace(btrim(name), '\s+', ' ', 'g'))`, sama dengan `competencyKeys` Library di
   `li-stores.js` listModules), di tenant yang sama. Alasan: Paket DACUM menautkan modul ke kompetensi satu jabatan,
   sedangkan temuan membawa kompetensi jabatan karyawannya. Urut: modul milik kompetensi itu
   sendiri, tingkat yang diminta, tingkat terendah (`program_tier`, bila kosong `li_modules.level`), judul (diubah 25 Des, RG-1). Satu baris per course. Kompetensi
   pensiun ikut dicocokkan (gapnya tetap nyata).

`moduleSources = flag tna.catalog_fallback menyala ? allowedSources(conf) : []`, dihitung di `GET /tna/review/solutions` dan
`POST /tna/findings/:id/plan`.

`[⏳ DITERIMA]` `rematchNeedsModule` (impor katalog) tidak memakai jalur modul, dan menautkan modul di Library tidak
memicu pengisian rencana lama. Penggantinya: dengan flag menyala, `/review/solutions` juga menghitung rekomendasi untuk
temuan yang rencananya belum punya course (4.2), dan tombol utama memasangnya. Ditinjau setelah pilot.

### 4.2 `GET /api/tna/review/solutions`

> Diubah 25 Des: rekomendasi untuk rencana tanpa course kini dihitung juga saat flag mati, dan `planItem.catalogItemTier` membawa tingkat course terpasang
> (`perbaikan-review-25des-pr89.md` bagian 2).

Flag mati: selain itu, respons seperti sekarang.

Flag menyala:

- Rekomendasi juga dihitung untuk temuan yang punya rencana tanpa course (`planItem.catalogItemRef` kosong), bukan
  hanya temuan tanpa rencana. `getCompetency` dan `match` di-memo per `competencyId` dalam satu permintaan.
- `recommendation` mendapat `catalogItemId` bila dari katalog statis dan sumbernya di `allowedSources(conf)`. Course
  Moodle yang dipetakan langsung tetap direkomendasikan (perilaku lama) tanpa `catalogItemId`.
- Kunci baru:

```json
"fallback": {
  "catalogCount": 12,
  "vendor": { "enabled": true, "modules": [{ "id": "…", "code": "SD-B1-03", "name": "…" }] }
}
```

`catalogCount` = jumlah course di 4.3 (`count(*)`, tanpa batas 500). `vendor.enabled` =
flag `tna.new_module_options` (sejak RV-1.19) **dan** `submoduleActive({ entitlements, flags }, tenant, 'li')` (entitlement
full_suite + flag `module.li`, sama dengan penjaga rute `/api/li`); `reviewWorkspaceRouter` menerima `entitlements`. `vendor.modules` = modul Library yang
terhubung (nama dinormalisasi) ke kompetensi temuan pelatihan di gap ini, urut kode, tanpa duplikat; kosong bila temuan
tanpa kompetensi. Tidak ada data karyawan baru; audit `readIndividual` yang ada tidak berubah.

### 4.3 `GET /api/tna/review/catalog` (baru)

Penjaga: `hr`, flag `tna.review_workspace`, lalu `requireFlag(flags, FLAGS.TNA_CATALOG_FALLBACK, 'Pilihan katalog
belum diaktifkan untuk organisasi Anda')` (403 `FEATURE_DISABLED`). Query opsional filter gap (sama dengan
`/review/solutions`) untuk urutan.

Respons `{ data: [{ id, source, ref, title, url, modules: [{ code, name }], related }] }`: course aktif tenant di
`allowedSources(conf)`. `related` = tertaut ke modul yang terhubung ke kompetensi gap (gap kompetensi: kompetensinya;
gap OKR: kompetensi temuan pelatihannya). Urutan: `related` dulu, lalu
course yang punya modul, lalu judul. Batas 500. Tanpa data individu, tanpa `audit.readIndividual`. Store:
`catalog.listForReview(tenantId, { sources, competencyIds, limit })` di `lna-stores.js`, memakai pola query yang sama dengan
`li.listCatalogItems` ditambah join modul. `/api/li/catalog` tetap ada karena Learning Intervention bisa mati saat TNA
menyala.

### 4.4 `PATCH /api/tna/plan-items/:id` (tambahan `catalogItemId`)

Body boleh berisi `catalogItemId` (UUID). Bila ada: flag `tna.catalog_fallback` wajib (403 `FEATURE_DISABLED`; sebelum
paket ini kunci itu tidak dikirim klien mana pun), dan field lain di body (`status` maupun field course) ditolak (400)
karena dua kontrak tidak dicampur. Server:

1. Mengambil course `lna_catalog_items WHERE tenant_id AND id AND active AND source IN allowedSources(conf)`; tidak ada
   → 400 `COURSE_NOT_FOUND` "Course tidak ditemukan di katalog".
2. Menulis `catalog_source`, `catalog_item_ref`, `catalog_item_title` dari database hanya bila rencana belum punya
   course dan belum ditugaskan (`catalog_item_ref IS NULL` dan `assignment_status` kosong atau `failed`). Selain itu 409
   `COURSE_ALREADY_SET` "Rencana ini sudah punya course. Muat ulang untuk melihatnya."
3. Mencatat audit `tna.plan_item` seperti sekarang (`changed.catalogItemId`).

Jalur lama (`catalogSource`/`catalogItemRef`/`catalogItemTitle`) tidak berubah, dipakai web hanya bila rekomendasi
tidak membawa `catalogItemId` (adapter memori di test).

### 4.5 Tidak berubah

`POST /tna/plan-items/:id/assign`, `GET /tna/plan-items/export.csv`, `POST /tna/review/improvement-handoff`.

## 5. Web

- `apps/web/src/api/lna.ts`: tipe `ReviewSolutions.fallback?`, `recommendation.catalogItemId?`, `ReviewCatalogItem`,
  `lna.reviewCatalog(gap)`, `lna.setPlanCourseById(id, catalogItemId)`.
- `apps/web/src/screens/b7-tinjauan/CourseChooser.vue` (baru): dialog 3.3.
- `TinjauanView.vue`: keadaan 3.1, `chosen`, `planAndDownload()`. Dalam keadaan fallback, rencana tanpa course tidak
  ditugaskan (tidak memanggil `assign` yang pasti `409 NEEDS_MODULE`).
- Gaya: `UiButton`, `UiChip`, `UiDialog`, dan `b7.css` yang ada. Tampilan mockup tidak berubah.

## 6. Aturan bisnis yang dirujuk

- K-3: rencana tanpa course = kebutuhan modul baru (`needsModule`).
- RG-2: HR membuat modul atau memanggil vendor bila katalog tidak punya.
- K4 / B7 tabel keputusan: penugasan EliteMentor hanya untuk course sumber `elitementor`.
- PO-6 A: layar tinjauan tanpa rincian temuan (tidak berubah).
- B13: permintaan vendor dicatat di Learning Intervention, tidak dikirim ELGOS.

## 7. Test (ditulis lebih dulu)

API (`apps/api/tests/integration/tinjauan-katalog-fallback.test.js`, berkas sendiri dengan tenant sendiri supaya tidak
bergantung pada urutan test `tinjauan-hr.test.js`). Berkas ini memakai katalog sungguhan: `createApp` tanpa `catalog`
(bawaan `createCatalogService` + store). Data Library diisi langsung ke `li_modules` dan `li_module_competencies`.

1. Flag mati: `/review/solutions` tanpa `fallback`; `/review/catalog` 403 `FEATURE_DISABLED`; modul tertaut tidak
   menghasilkan rekomendasi; `POST /findings/:id/plan` tidak memakai jalur modul.
2. Flag menyala: modul terhubung ke kompetensi **jabatan lain dengan nama sama** dan ditautkan ke course EliteMentor
   aktif → rekomendasi course itu dengan `catalogItemId`; `POST /findings/:id/plan` mengisi course yang sama.
3. Course nonaktif, course milik tenant lain, dan (delivery `elitementor`) course Moodle lewat modul tidak dipakai.
4. Rencana tanpa course mendapat rekomendasi saat flag menyala.
5. `fallback.vendor`: modul terkait urut kode; `enabled` false bila flag `tna.new_module_options` atau `module.li` mati,
   atau entitlement full_suite tidak ada.
6. `/review/catalog`: delivery `elitementor` → hanya `elitementor`; `lms_export` → semua target; tenant lain tidak
   terlihat; `related` lebih dulu; atasan 403; `tna.review_workspace` mati → 403.
7. `PATCH` dengan `catalogItemId`: mengisi dari database; course tenant lain / nonaktif / sumber tidak diizinkan → 400
   `COURSE_NOT_FOUND`; rencana yang sudah punya course → 409 `COURSE_ALREADY_SET`; campuran field → 400.

Unit (`apps/api/tests/unit/tna-domain.test.js`): `match` meneruskan `viaModules` dan
`catalogItemId`.

Web e2e (`apps/web/e2e/b7-tinjauan.spec.ts`, API di-mock):

8. Tanpa modul + fallback: tiga pilihan, tombol utama tidak tampil; `catalogCount: 0` → teks impor.
9. Dialog: cari, pilih radio, "Pakai course ini" → chip "Dipilih HR"; "Tugaskan" memanggil `PATCH` dengan
   `catalogItemId` lalu `assign`; "Ganti course" membuka dialog lagi; 409 `COURSE_ALREADY_SET` memuat ulang tanpa galat.
10. "Unduh daftar gap" membuat rencana lalu mengunduh CSV dengan filter gap; satu rencana gagal → CSV tetap diunduh
    dan galat tampil.
11. Vendor: satu modul → `/lib?modul=<id>`; tanpa modul → `/lib`; `enabled` false → tidak tampil.
12. Flag mati (tanpa `fallback`): teks dan tombol lama.
13. Aksesibilitas dialog: berlabel, fokus awal di kolom cari, Esc menutup, fokus kembali ke pembuka.

Regresi penuh (`tests/regresi/jalankan.sh`) dan validasi panduan UAT uji ulang 15 Des: flag bawaan mati, jadi langkah
5-3..5-5 tidak berubah. Kriteria keberhasilan setelah flag menyala (dicek di stack lokal dengan berkas impor uji ulang
15 Des): setiap gap pelatihan berakhir dengan course terpasang atau tiga pilihan, tidak ada tombol yang pasti gagal.

## 8. Daftar perubahan

- [x] `apps/api/src/core/flags/index.js`: `TNA_CATALOG_FALLBACK`
- [x] `apps/api/src/core/settings/index.js`: `allowedSources`
- [x] `apps/api/src/db/competency-key.js` (baru): `competencyKeySql`, dipakai `lna-stores.js` dan `li-stores.js`
- [x] `apps/api/src/db/lna-stores.js`: `catalog.findForCompetency` jalur modul, `catalog.listForReview`,
      `catalog.countForReview`, `catalog.modulesForCompetencies`, `catalog.getActiveItem`, `tna.setPlanCourseIfEmpty`
- [x] `apps/api/src/integrations/catalog/index.js`: `moduleSources` / `viaModules`, `catalogItemId`
- [x] `apps/api/src/modules/tna/review-workspace.js`: `fallback`, memo per kompetensi, `GET /review/catalog`
- [x] `apps/api/src/modules/tna/index.js`: jalur modul di `POST /findings/:id/plan`, `catalogItemId` di `PATCH`,
      `entitlements` ke router tinjauan
- [x] `apps/api/tests/integration/tinjauan-katalog-fallback.test.js`, `apps/api/tests/unit/tna-domain.test.js`
- [x] `apps/web/src/api/lna.ts`, `CourseChooser.vue`, `TinjauanView.vue`, `b7.css`
- [x] `apps/web/e2e/b7-tinjauan.spec.ts`, `apps/web/e2e/support/tinjauan.ts`
- [x] `CONTEXT.md`: istilah "Modul Pareto" (beda dengan "prioritas Pareto")

## 9. Deploy

Tidak ada migrasi. Menyalakan flag `tna.catalog_fallback` per tenant di staging/prod butuh persetujuan user tertulis di
thread infra (server etavm2 saja), dan baru setelah uji ulang 15 Des pada build bdacc99 selesai.

## 10. Review egm

### 10.1 Review spek (ikan mas, 14 Des)

Dua subagent baru tanpa riwayat percakapan, hanya diberi path spek, kode, dan sumber UAT: persona
`egm:egm-design` (empat lensa: zoom out, desain, pemahaman, siap implementasi) dan `egm:egm-implementation-readiness`.
Laporan: `docs/designs/egm/pk-u1/review-spek.md`. Triase (`egm-resolve`):

| # | Temuan | Keputusan |
| --- | --- | --- |
| D1 | Library mencocokkan kompetensi lewat nama, bukan ID; Paket DACUM menautkan modul ke kompetensi satu jabatan | Perbaiki: 4.1 langkah 2 memakai nama dinormalisasi; test 2 lintas jabatan |
| D2 | CSV gap berisi identitas karyawan, teks menyarankan untuk vendor | Perbaiki: teks bantu tidak menyebut vendor. Ekspor agregat ditunda (bagian 2) |
| D3 | Dialog menampilkan katalog, bukan "modul Pareto"; istilah bentrok dengan prioritas Pareto Library | Perbaiki sebagian: istilah didefinisikan (bagian 3) dan di CONTEXT.md; urutan dialog mendahulukan course modul terkait gap. Tolak daftar modul tanpa course di dialog: modul tanpa course tidak bisa ditugaskan, jalurnya "Pesan ke vendor" |
| D4, IR6 | PATCH menerima course bebas dari klien | Perbaiki: `catalogItemId` divalidasi server (4.4) |
| D5, IR13 | Keadaan kartu belum lengkap | Perbaiki: tabel 3.1 |
| D6, IR8 | "Unduh daftar gap" juga menulis; gagal sebagian tidak diatur | Perbaiki: urutan dan galat di 3.2. Label tetap "Unduh daftar gap" (label yang disepakati di UAT), teks bantu menjelaskan rencana dibuat |
| D7, IR2 | `vendor.enabled` hanya cek flag | Perbaiki: `submoduleActive` (entitlement + flag) |
| D8, IR3, IR12 | Letak `viaModules`, klaim `programTier` salah, rincian SQL | Perbaiki: kontrak adapter di 4.1, klaim `programTier` dihapus, `DISTINCT` per course |
| D9, IR5 | `rematchNeedsModule` dan rencana lama tanpa course | Perbaiki sebagian: rekomendasi juga untuk rencana tanpa course (4.2). `rematchNeedsModule` ditunda `[⏳ DITERIMA]` |
| D10 | Duplikasi `/api/li/catalog` | Tolak dengan alasan: LI bisa mati saat TNA menyala; pola query sama (4.3) |
| D11 | Belum ada kriteria keberhasilan di data UAT | Perbaiki: kriteria di bagian 7 |
| D12 | Gap OKR mendapat satu course untuk semua rencana | Perbaiki: teks bantu di dialog gap OKR |
| D13 | Banyak modul terkait | Perbaiki: sampai tiga tautan per modul |
| D14 | Query berulang per temuan | Perbaiki: memo per `competencyId` |
| D15, IR10 | `POST /findings/:id/plan` bukan di router tinjauan | Perbaiki: bagian 4 menyebut dua lokasi, test 1 |
| IR1 | `requireFlag` memberi 403, bukan 404 | Perbaiki |
| IR4 | Jalur modul bisa merekomendasikan course yang ditolak penugasan | Perbaiki: `allowedSources` |
| IR7 | Pilihan HR menimpa course yang baru diisi | Perbaiki: tulis hanya bila kosong, 409 `COURSE_ALREADY_SET` |
| IR9 | Istilah Pareto | Sama dengan D3 |
| IR11 | Kompetensi pensiun | Perbaiki: ikut dicocokkan, dicatat di 4.1 |
| IR14 | Rencana test kurang | Perbaiki: bagian 7 |
| IR15 | Audit `/review/catalog` | Tetap: tanpa data individu |

### 10.2 Review diff (14 Des)

Tiga subagent baru: `mattpocock-skills:code-review` sumbu Standards dan Spec (titik tetap
`origin/claude/project-thread-scbrmb`), plus persona `egm:egm-codebase-details` sebagai pemburu bug. Laporan ringkas:
`docs/designs/egm/pk-u1/review-diff.md`. Triase:

| # | Temuan | Keputusan |
| --- | --- | --- |
| B1 (berat) | Course pilihan HR tidak pernah terpasang bila tanpa penugasan langsung dan semua rencana sudah ada | Perbaiki: `needsAttach` (3.1), e2e "LMS sendiri" |
| B2 | Fokus jatuh ke body setelah "Pakai course ini" | Perbaiki: fokus ke "Ganti course" setelah dialog tertutup, e2e |
| B3, Spec c2 | Rekomendasi Moodle membawa `catalogItemId` lalu ditolak 400 | Perbaiki: `catalogItemId` hanya untuk `allowedSources`, test API |
| B4, Spec a1 | `related` tidak dihitung untuk gap OKR | Perbaiki: kompetensi temuan pelatihan gap OKR. Test API gap OKR tidak ditambah (butuh data kinerja); query sama dengan gap kompetensi `[⏳ DITERIMA]` |
| B5 | Pilihan tersembunyi pencarian tetap terkirim | Perbaiki, e2e |
| B6 | Galat katalog tampil seperti hasil kosong | Perbaiki |
| B7 | "Ganti course" membuka dialog tanpa pilihan tercentang | Perbaiki, e2e |
| B8, Spec c1 | 409 `COURSE_ALREADY_SET` lalu tetap ditugaskan | Perbaiki: rencana itu dilewati, e2e |
| B9, Spec b1/b2 | PATCH `catalogItemId` saat flag mati 403, `status` ikut ditolak | Tetap, dicatat di 4.4 (kunci baru, tidak ada klien lama) |
| S1, Spec b3 | Chip "Modul Pareto <kode>" bertentangan dengan glosarium | Perbaiki: "Modul <kode>" |
| S2 | Regex UUID dan kunci nama kompetensi diduplikasi | Perbaiki: `isUuid` dari `assignment.js`, `competency-key.js` |
| S3 | Label sumber beda dengan Konfigurasi organisasi | Perbaiki: "Moodle" |
| S4 | `<template v-if="noModule" />` kosong | Perbaiki: kondisi langsung di cabang |
| S5 | Tautan vendor bisa diklik saat solusi berjalan | Perbaiki: nonaktif selama solusi berjalan |
| S6 | Cek flag + `allowedSources` di dua rute; tiga nama untuk triple course; PATCH dua kontrak | Tolak untuk paket ini: dua pemanggil saja; diusulkan untuk `/mattpocock-skills:improve-codebase-architecture` |
| Spec a2/a3 | Letak test dan kontrak adapter beda dengan teks spek | Spek disamakan (4.1, 7, 8) |

### 10.3 Cek drift

`egm-drift-report` atas spek ini setelah perbaikan: `docs/designs/egm/pk-u1/2026-12-14_DRIFT_REPORT.md`.
