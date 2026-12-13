# PK-U1 Katalog EliteMentor ke rencana belajar

Status: draf spek (13 Des 2026). Paket PK-U1 dari rencana perbaikan UAT 11 Des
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
- Menyimpan pilihan HR sebagai pemetaan course ke kompetensi untuk temuan berikutnya. `[⏳ DITERIMA]` Satu gap
  memakai satu course untuk semua temuannya. Gap lain dengan kompetensi yang sama memilih lagi. Bila HR ingin
  permanen, tautkan modul ke course di Library (jalur tujuan 1). Ditinjau ulang setelah pilot.
- Mengirim apa pun ke vendor. ELGOS hanya mencatat permintaan di Learning Intervention (B13, sudah ada).
- Tampilan mockup Pak Eji yang sudah 1:1 tidak berubah. Pilihan hanya muncul di keadaan "tidak ada modul", yang tidak
  ada di mockup.

## 3. Pengguna dan layar

Hanya HR (sama dengan seluruh rute tinjauan, `requireRole(HR_ADMIN)`). Layar: Tinjauan temuan AI per gap
(`/tna/tinjauan?...`, kartu "Solusi pelatihan").

Keadaan kartu (flag `tna.catalog_fallback` menyala, ada temuan pelatihan, belum ada course dari rencana, rekomendasi
server, atau pilihan HR):

- Teks: "Belum ada modul yang cocok di katalog. Pilih cara melengkapinya:"
- Grup tombol berbingkai (berlabel "Cara melengkapi modul"):
  - **Ambil dari modul Pareto**: membuka dialog pemilih course. Bila katalog kosong, tombol diganti teks
    "Katalog belum berisi course. Impor katalog di Admin › Impor data & integrasi."
  - **Pesan ke vendor**: tautan ke Library Learning Intervention. Satu modul terkait → `/lib?modul=<id>` (detail modul
    yang punya tombol permintaan vendor). Tidak ada modul terkait → `/lib`. Tidak tampil bila modul Learning
    Intervention mati untuk tenant.
  - **Unduh daftar gap**: mengonfirmasi saran AI pelatihan yang belum dikonfirmasi, membuat rencana tanpa course
    (status Baru, "perlu modul") untuk temuan yang belum punya rencana, lalu mengunduh CSV gap (rute ekspor yang sudah
    ada, difilter gap). Teks bantu: "Rencana dibuat sebagai kebutuhan modul baru, lalu daftar gap diunduh untuk vendor
    atau tim konten."
- Tombol "Tugaskan di EliteMentor" / "Buat rencana" disembunyikan selama belum ada course.

Dialog "Ambil dari modul Pareto" (`UiDialog`, `<dialog>` modal):

- Kolom cari (`<search>` + `input type="search"`, label "Cari course"), menyaring judul dan kode di klien.
- Daftar course dalam `<fieldset>` + `<legend>` "Course di katalog" berisi radio. Tiap baris: judul, kode (mono),
  sumber (EliteMentor / LMS perusahaan), jenjang bila ada, dan kode modul Library yang tertaut (chip "Modul Pareto").
  Course yang tertaut ke modul Library di urutan atas, lalu urut judul.
- Tombol "Pakai course ini" (submit, nonaktif sampai satu radio dipilih) dan "Batal". Memilih radio tidak langsung
  menyimpan (guide `forms`: jangan auto-submit saat radio berubah).
- Setelah dipakai, kartu menampilkan course itu di blok modul seperti mockup ditambah chip "Dipilih HR" dan tombol
  teks "Ganti course". Tombol utama kembali ("Tugaskan di EliteMentor" atau "Buat rencana"), dan `runTraining`
  memasang course pilihan ke setiap rencana yang belum punya course lewat `PATCH /api/tna/plan-items/:id` (jalur yang
  sudah ada untuk modul yang tampil di kartu, UAT E-02).
- Pilihan hanya ada di layar (belum disimpan) sampai tombol utama ditekan. Memuat ulang halaman sebelum itu
  menghilangkan pilihan. `[⏳ DITERIMA]` dicatat di teks bantu dialog: "Course dipasang saat Anda menekan tombol
  berikutnya."

## 4. API

Semua di router tinjauan (`apps/api/src/modules/tna/review-workspace.js`), HR saja, di balik `tna.review_workspace`.

### 4.1 Pencocokan lewat modul Pareto

`catalog.match({ tenantId, targets, competency, tier, viaModules })`. Untuk tiap sumber di `targets` berurutan:

1. Pemetaan katalog langsung (perilaku sekarang).
2. Bila `viaModules` dan langkah 1 kosong: course aktif sumber itu yang ditautkan ke modul Library
   (`li_modules.catalog_item_id`) yang terhubung ke kompetensi lewat `li_module_competencies`. Urutan: course dengan
   `program_tier` sama dengan `tier` lebih dulu, lalu judul (sama dengan langkah 1).

Hasil langkah 2 dibentuk sama dengan langkah 1 (`{ source, ref, title, url, programTier }`), jadi rencana, penugasan
EliteMentor, dan ekspor tidak berubah.

`viaModules = flags.isEnabled(tenant, 'tna.catalog_fallback')`, dihitung pemanggil di dua tempat: `GET
/tna/review/solutions` dan `POST /tna/findings/:id/plan`. `rematchNeedsModule` (impor katalog) tidak diubah.
`[⏳ DITERIMA]` Rencana "perlu modul" lama tidak terisi otomatis saat HR menautkan modul di Library; HR memakai
"Ambil dari modul Pareto". Alasan: menautkan modul bukan impor, dan pemicu baru di jalur LI memperluas paket.

Isolasi: semua join memfilter `tenant_id` di setiap tabel (modul, tautan kompetensi, course).

### 4.2 `GET /api/tna/review/solutions` (tambahan)

Bila flag menyala, respons mendapat:

```json
"fallback": {
  "catalogCount": 12,
  "vendor": { "enabled": true, "modules": [{ "id": "…", "code": "SD-B1-03", "name": "…" }] }
}
```

- `catalogCount`: jumlah course aktif yang akan tampil di dialog (sumber sesuai 4.3).
- `vendor.enabled`: flag `module.li` menyala. `vendor.modules`: modul Library yang terhubung ke kompetensi temuan
  pelatihan di gap ini (kosong untuk gap OKR yang temuannya tanpa kompetensi). Hanya kode dan nama modul; tidak ada data
  karyawan.

Flag mati: tidak ada kunci `fallback` (bentuk lama persis).

### 4.3 `GET /api/tna/review/catalog` (baru)

Flag `tna.catalog_fallback` wajib (404 lewat `requireFlag` bila mati). Mengembalikan course aktif tenant:

- Sumber: `['elitementor']` bila `settings.lms.delivery = 'elitementor'`, selain itu `settings.lms.targets`. Alasan:
  penugasan EliteMentor menolak course bukan EliteMentor (`409 COURSE_NOT_IN_TARGET`), jadi course itu tidak
  ditawarkan.
- Bentuk: `{ data: [{ id, source, ref, title, url, programTier, modules: [{ code, name }] }] }`, urut: punya modul
  dulu, lalu judul. Batas 500 baris (katalog POC 10–50 course).
- Tidak ada data individu, jadi tanpa `audit.readIndividual`.

### 4.4 Tidak berubah

`POST /tna/findings/:id/plan`, `PATCH /tna/plan-items/:id`, `POST /tna/plan-items/:id/assign`,
`GET /tna/plan-items/export.csv`. `PATCH` sudah menolak mengganti course rencana yang sedang atau sudah ditugaskan
(`409 ALREADY_ASSIGNED`).

## 5. Web

- `apps/web/src/api/lna.ts`: tipe `ReviewSolutions.fallback?`, `ReviewCatalogItem`, `lna.reviewCatalog()`.
- `apps/web/src/screens/b7-tinjauan/CourseChooser.vue` (baru): dialog pemilih (bagian 3).
- `TinjauanView.vue`:
  - `chosen` (course pilihan HR). `module_` = course rencana → rekomendasi server → `chosen`.
  - Keadaan tanpa modul (bagian 3) hanya saat `solutions.fallback` ada. Flag mati = tampilan lama persis.
  - `runTraining`: dalam keadaan fallback, rencana tanpa course tidak ditugaskan (tidak memanggil `assign` yang pasti
    `409 NEEDS_MODULE`).
  - `planAndDownload()`: konfirmasi saran, buat rencana tanpa course, lalu `downloadGapCsv(gap)`.
- Tanpa perubahan CSS mockup; gaya pilihan memakai `UiChoiceGroup`/`UiButton` dan `b7.css` yang ada.

## 6. Aturan bisnis yang dirujuk

- K-3: rencana tanpa course = kebutuhan modul baru (`needsModule`).
- RG-2: HR membuat modul atau memanggil vendor bila katalog tidak punya.
- K4 / B7 tabel keputusan: penugasan EliteMentor hanya untuk course sumber `elitementor`.
- PO-6 A: layar tinjauan tanpa rincian temuan (tidak berubah).
- B13: permintaan vendor dicatat di Learning Intervention, tidak dikirim ELGOS.

## 7. Test (ditulis lebih dulu)

API (`apps/api/tests/integration/tinjauan-hr.test.js`, blok baru "PK-U1 katalog fallback", Postgres, katalog
sungguhan `createCatalogService` + store):

1. Flag mati: `/review/solutions` tanpa `fallback`; `/review/catalog` 404; kompetensi yang hanya tertaut lewat modul
   tidak mendapat rekomendasi.
2. Flag menyala: modul Library (terhubung ke kompetensi, ditautkan ke course EliteMentor aktif) → rekomendasi course
   itu; `POST /findings/:id/plan` mengisi course yang sama.
3. Course nonaktif, atau milik tenant lain, tidak dipakai lewat modul.
4. `fallback.vendor.modules` berisi modul terkait kompetensi gap; `vendor.enabled` mengikuti `module.li`.
5. `/review/catalog`: delivery `elitementor` → hanya sumber `elitementor`; `lms_export` → semua target; tenant lain
   tidak terlihat; urutan modul dulu; supervisor 403.

Web e2e (`apps/web/e2e/b7-tinjauan.spec.ts`, API di-mock, `e2e/support/tinjauan.ts` diperluas):

6. Tanpa modul + fallback: tiga pilihan tampil, "Tugaskan di EliteMentor" tidak tampil.
7. Pilih course di dialog (cari, pilih radio, "Pakai course ini") → kartu menampilkan course + "Dipilih HR";
   "Tugaskan" memanggil `PATCH` course lalu `assign`.
8. "Unduh daftar gap" membuat rencana lalu mengunduh CSV dengan filter gap.
9. "Pesan ke vendor" menaut ke `/lib?modul=<id>`; tanpa modul ke `/lib`; `module.li` mati → tidak tampil.
10. Flag mati: teks lama dan tombol lama (regresi).
11. Aksesibilitas: dialog berlabel, fokus awal di kolom cari, Esc menutup dan fokus kembali ke tombol pembuka.

Regresi penuh (`tests/regresi/jalankan.sh`) dan validasi panduan UAT: flag default mati, jadi langkah 5-3..5-5 panduan
uji ulang 15 Des tidak berubah. Kasus regresi baru tidak ditambah di paket ini (flag mati di semua tenant seed).

## 8. Daftar perubahan

- [ ] `apps/api/src/core/flags/index.js`: `TNA_CATALOG_FALLBACK`
- [ ] `apps/api/src/db/lna-stores.js`: `catalog.findForCompetency` jalur modul, `catalog.listForReview`,
      `catalog.modulesForCompetencies`
- [ ] `apps/api/src/integrations/catalog/index.js`: `viaModules` diteruskan
- [ ] `apps/api/src/modules/tna/review-workspace.js`: `fallback`, `GET /review/catalog`
- [ ] `apps/api/src/modules/tna/index.js`: `viaModules` di `POST /findings/:id/plan`
- [ ] `apps/api/tests/integration/tinjauan-hr.test.js`
- [ ] `apps/web/src/api/lna.ts`, `CourseChooser.vue`, `TinjauanView.vue`
- [ ] `apps/web/e2e/b7-tinjauan.spec.ts`, `apps/web/e2e/support/tinjauan.ts`
- [ ] `CONTEXT.md`: istilah "Modul Pareto" bila belum ada

## 9. Deploy

Tidak ada migrasi. Menyalakan flag `tna.catalog_fallback` per tenant di staging/prod butuh persetujuan user tertulis di
thread infra (server etavm2 saja), dan baru setelah uji ulang 15 Des pada build bdacc99 selesai.

## 10. Review egm

(diisi setelah review spek dan review diff)
