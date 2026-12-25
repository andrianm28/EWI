# PK-U4 · Semua impor di Admin › Impor data & integrasi (menyerap PK-U2)

Status: v2, 11 Des 2026 (malam), setelah review egm spek (bagian 8), sebelum implementasi. Thread "Pindahkan semua impor ke menu Admin".
Base: `claude/project-thread-zb738a` (PR #76, rantai #72 → #75 → #76).
Sumber: rencana perbaikan UAT 11 Des (GDoc "Rencana Perbaikan Temuan UAT ELGOS 11 Des 2026", bagian 4, PK-U2 + PK-U4),
analisa UAT (`elgos-eksekusi/uat-11des/analisa-uat-11des.md`: AI-3, U-03, U-05, U-10, U-22), keputusan user D4 (kartu 11 Des):
"Pindahkan seluruh impor (DACUM, katalog, karyawan, kinerja, DNA manual, status lulus) ke Admin › Impor data & integrasi.
Halaman HR tinggal dashboard, aksi, dan tautan 'Kelola data di Admin' bagi pengguna yang punya peran admin. HR yang tidak punya
peran admin tidak bisa impor sendiri."

## 1. Tujuan

1. Satu tempat impor: layar Admin `/admin/impor` (rute `cfg`) membuka **semua** jenis impor, berurutan, dengan prasyarat tertulis
   di tiap langkah. Tester UAT 11 Des salah memilih "Jenis data" di dropdown, tidak tahu urutan, dan harus mengetik `/m/dna`.
2. Halaman HR (`/m/dna`, Training Needs › Kelola TNA, Core Competencies › program, Impact Measurement) tidak lagi punya panel
   impor. Sebagai gantinya ada tautan "Kelola data di Admin" (hanya bila akun punya peran `tenant_admin`) atau catatan bahwa
   impor dilakukan Admin tenant.
3. Tombol unggah yang jelas (U-03): tombol "Pilih berkas" berlabel, nama berkas terpilih tampil, bukan input file mentah.
4. Dua unggahan bersamaan (U-10): batch yang sama tidak bisa disimpan dua kali, dan dua batch jenis yang sama di tenant yang
   sama tidak disimpan bersamaan (yang kedua mendapat 409 dengan pesan jelas).

Di luar cakupan: isi Paket DACUM dan agen "Ubah DACUM" (PK-U3, thread "Bangun unggah DACUM satu paket"; di sini hanya slot
komponennya), format berkas kinerja (PK-U7), panduan UAT (PK-U10, thread panduan; thread ini mengirim daftar perubahan).

## 2. Layar (mockup Pak Eji, `mockup-final-pak-eji/project/Main.dc.html` layar `cfg`)

Mockup: judul "Impor data & integrasi", sub "Admin tenant menyiapkan model kompetensi dan data kinerja perusahaannya.", kartu
bernomor ("1. Model kompetensi", "2. KPI dan OKR") berisi baris berkas `.mod` (ikon + nama berkas + chip kanan), lalu kartu
"Integrasi pembelajaran". Kosakata visual itu dipertahankan (`UiCard`, `el-h3` bernomor, `el-muted`, baris `adm__file` + chip).
Yang ditambah karena D4 (tidak ada di mockup): kotak "Urutan impor", kartu 2, 3, 5, 6, dan langkah di dalam kartu.

### 2.1 Tata letak

| Kartu (test id) | Langkah di dalamnya (jenis impor) | Isian khusus | Prasyarat yang ditulis |
|---|---|---|---|
| Urutan impor (`cfg-urutan`) | daftar `<ol>` semua langkah yang tampil, tiap baris tautan ke langkahnya + chip Terimpor/Belum | – | – |
| 1. Model kompetensi (`cfg-kamus`) | daftar jabatan (seperti sekarang); bila flag `dna.dacum_package` menyala, panel PK-U3 `DacumPackagePanel` sebagai "Cara cepat: Paket DACUM (satu berkas)"; lalu "atau impor terpisah": 1.1 `dna_job_levels` Jenjang & program, 1.2 `dna_job_functions` Job function, 1.3 `dna_competencies` Kamus kompetensi, 1.4 `li_modules` Library modul (KSA) | 1.3: pilih jabatan **atau** "Kompetensi inti (semua jabatan)" (`jobRoleId` kosong); `source = dacum` | 1.2: 1.1. 1.3: 1.1 (dan 1.2 bila berkas memakai kolom Job Function); setelah simpan HR mengesahkan kamus di Developmental Needs. 1.4: 1.1, 1.3 |
| 2. Katalog pembelajaran (`cfg-katalog`) | 2.1 `catalog_courses` Katalog course | – | 1.3 (kompetensi untuk dipetakan) |
| 3. Karyawan (`cfg-karyawan`) | 3.1 `employees` Data karyawan & posisi; tombol "Kirim undangan masuk ke karyawan yang belum pernah masuk" | – | 1.1 bila berkas memakai Job Role/Jenjang |
| 4. KPI dan OKR (`cfg-kpi`) | ringkasan per periode (seperti sekarang); 4.1 `tna_performance` | Periode, Sumber (seperti sekarang); Proyek bila jenis punya opsi `project` | 3.1 |
| 5. Hasil penilaian & kelulusan (`cfg-hasil`) | 5.1 `dna_results` Skor kompetensi karyawan (sebelum RV-1.19: Hasil DNA manual), 5.2 `dna_completions` Status lulus program, 5.3 `catalog_completions` Status lulus course | – | 5.1: 1.3, 3.1. 5.2: 1.1, 3.1. 5.3: 2.1, 3.1 |
| 6. Hasil program (`cfg-program`) | 6.1 `cca_program_results` Hasil program nilai korporasi, 6.2 `lim_measurements` Skor dampak belajar | 6.1: pilih program (`programKey`); 6.2: pilih rencana (`planId`); satu pilihan = terpilih otomatis | 6.1: 3.1 + program dibuat HR di Core Competencies. 6.2: rencana dibuat HR di Impact Measurement |
| Integrasi pembelajaran | tidak berubah | | |

Nomor langkah tetap (statis). Langkah yang jenisnya tidak terbuka untuk tenant/aktor tidak ditampilkan; kartu tanpa langkah tidak
ditampilkan (kecuali kartu 1 dan 4, yang ringkasannya tetap ada). Prasyarat hanya teks petunjuk (`aria-describedby` pada tombol
"Pilih berkas"); impor **tidak diblokir** (validasi baris sudah menolak data yang tidak cocok). Sejak RV-1.19 prasyarat yang belum
siap diperingatkan (`rv-1-19-butir-kecil-impor-admin.md` butir 1). Bila prasyarat menunjuk langkah
yang tidak tampil, teksnya tetap ditulis sebagai nama data ("butuh data jabatan"), bukan nomor.

Tiap langkah: judul `h3` "1.1 Jenjang & program", deskripsi jenis (dari API), baris "Prasyarat: …", baris berkas terakhir + chip
(`Terimpor · N baris` / `Belum diimpor`), lalu `<details>` "Impor berkas" berisi `ImportFlow` (unduh template XLSX/CSV, tombol
"Pilih berkas", pemetaan, Periksa, Simpan, Batal). Tidak ada heading di dalam `<summary>` (modern-web-guidance `accordion`).

## 3. API

### 3.1 Ringkasan langkah

`GET /api/tenant-admin/imports/summary` (sudah ada) ditambah `steps: [{ no, key, area, label, description, lastImport, dataReady? }]`
(`dataReady` sejak RV-1.19, hanya di langkah prasyarat):

- Urutan dan nomor dari konstanta `IMPORT_STEPS` di `modules/tenant-admin/import-steps.js` (key → no, kartu, daftar area
  berurutan). Prasyarat dan kartu adalah urusan layar (teks statis di web), bukan kontrak API. Yang dikirim API hanya `dataReady`:
  apakah data langkah itu sudah ada, lewat impor atau cara lain (RV-1.19 butir 1).
- `area` = area pertama dari daftar langkah yang **terbuka** untuk tenant: entitlement aktif dan saklar darurat global modul
  tidak menyala (fungsi baru `submoduleOpenForAdmin()` di `core/entitlement/guard.js`, aturan yang sama dengan
  `requireSubmodule(..., { tenantFlag: false })`), dan jenisnya tidak tersembunyi flag (mis. `dna_job_functions` butuh
  `dna.development`). Area per langkah: 1.1 `dna, cca`; 1.2 `dna`; 1.3 `dna`; 1.4 `li`; 2.1 `tna, dna`; 3.1 `tna, dna, cca`;
  4.1 `tna`; 5.1 `dna`; 5.2 `dna`; 5.3 `tna, dna`; 6.1 `cca`; 6.2 `lim`. Tanpa area → langkah tidak dikirim.
- `lastImport` = batch `committed` terbaru jenis itu (satu `listCommitted(tenantId, semuaKind)`, ambil terbaru per kind):
  `{ batchId, filename, uploadedAt, uploadedByName, imported }`. Batch `dna_dacum_package` (PK-U3) dihitung untuk 1.1 dan 1.3.
- Super Admin: langkah dengan jenis data karyawan tidak dikirim (3.2).
- `competencyModel`, `performance`, `integrations` tidak berubah (kontrak B11 §6.3).

`GET /api/tenant-admin/imports/choices` (baru, dimuat saat kartu 4/6 dibuka): `{ projects: [{id,name}], programs: [{key,name}],
plans: [{id,name}] }` dari `projects.list`, `cca.listPrograms`, `lim.listPlans` (aktif, `title` → `name`). Bagian yang
submodulnya tidak terbuka dikirim kosong. Super Admin: `programs`/`plans`/`projects` tetap boleh (nama konfigurasi, bukan data karyawan).

### 3.2 Rute impor admin dan privasi

- `IMPORT_KINDS` (whitelist) dihapus. Rute `/tenant-admin/imports/<sm>` dipasang untuk `dna, tna, li, cca, lim` dengan semua jenis
  submodul itu (`importRouter` tanpa `only`), gerbang `requireTenantAdmin` + `requireSubmodule(sm, …, { tenantFlag: false })` +
  `ownDrafts: true`. Mount `denyEmployeeContent` untuk seluruh area `tna` dihapus, diganti aturan per jenis di bawah.
- **Fail closed.** Kind konfigurasi diberi `configData: true`: `dna_job_levels`, `dna_job_functions`, `dna_competencies`,
  `catalog_courses`, `li_modules`. Opsi baru `importRouter({ configOnlyFor: [ROLES.ETA_ADMIN] })`: aktor dengan peran itu hanya
  bisa memakai kind `configData`. Pemeriksaan di **`kindOf()` dan `loadBatch()`** (semua rute mewarisinya: `/templates`,
  `/templates/:file`, unggah, `/batches`, `/batches/:id`, preview, commit) → 403 `EMPLOYEE_CONTENT_PRIVATE`; daftar `/templates` dan
  `/batches` menyaring jenis lain. Kind baru tanpa `configData` otomatis tertutup bagi Super Admin. Unit test: tiap kind di
  `KINDS` punya `configData` boolean eksplisit.
- **Peran lewat impor karyawan** (B11 §6.3 menolak `employees` di admin karena ini): impor karyawan (rute HR maupun admin, kode
  bersama) kini mencatat audit `update` `user.role` `{ userId, employeeId, from, to, via: 'import', batchId }` untuk tiap akun yang
  perannya berubah, dan mencabut izin temuan di luar pelatihan (`stores.tna.revokeNonTraining`) bila peran lama `supervisor` dan
  peran baru bukan `supervisor` (sama dengan PATCH Admin, CD-8). Akun HR/Admin tetap tidak bisa diubah lewat impor (sudah ada).
- `POST /api/tenant-admin/invitations/pending` (baru): kirim undangan ke akun `pendingLogin` non-privileged (logika yang sama dengan
  `POST /api/invitations`, diekstrak ke `sendPendingInvites()` di `core/auth/email-link.js`, dipakai kedua rute). Super Admin 403
  `EMPLOYEE_CONTENT_PRIVATE`. Audit `create` `invitation` `{ count, employeeIds, via: 'tenant-admin' }`. Jawaban `{ data: { sent } }`.
- `[⏳ DITERIMA]` **Rute HR lama** `/api/{dna,tna,cca,li,lim}/imports` tetap ada di API tanpa UI: 11 berkas test API dan driver
  alur memakainya sebagai seed. HR tanpa peran admin masih bisa impor lewat API langsung (tidak lewat layar). Diangkat ke user di PR
  sebagai pengecualian D4; usulan pencabutan setelah pilot.
- `[⏳ DITERIMA]` `tenantFlag: false` kini berlaku juga untuk `li`, `cca`, `lim`, dan jenis data karyawan (B11 menyetujuinya hanya
  untuk `dna`/`tna`). Alasan sama: admin menyiapkan data sebelum modul dinyalakan. Perlu persetujuan Andrian.
- **RG-3 dan admin tenant.** `visibleEmployeeScope` memberi `tenant_admin` hanya datanya sendiri. Impor oleh admin adalah
  pengecualian yang diputuskan user (D4): admin melihat pratinjau baris berkas yang **ia unggah sendiri** (`ownDrafts`), dan riwayat
  batch tersimpan tanpa baris. Commit tetap diaudit. Dicatat di `CONTEXT.md` (istilah "Impor data") dan B11 §6.3.

### 3.3 Dua unggahan bersamaan (U-10)

Masalah hari ini: `commit` memeriksa `status = 'uploaded'`, menjalankan `commitRows`, lalu `imports.update(... status: 'committed')`
tanpa syarat. Dua klik Simpan pada batch yang sama bisa menyimpan dua kali; dua batch jenis `allOrNothing` (Hasil program CCA) bisa
saling tumpang.

Perbaikan (migrasi kecil `20261211000400-import-batch-claim.js`, dengan `down`): kolom `claimed_by uuid NULL`, `claimed_at timestamptz NULL`.

1. `imports.claim(tenantId, id, userId, { exclusive })` dalam satu transaksi (koneksi yang sama): `pg_advisory_xact_lock(hashtext('import:' || tenant || ':' || kind))`
   lalu `UPDATE … SET claimed_by, claimed_at = now() WHERE tenant_id AND id AND status = 'uploaded' AND (claimed_at IS NULL OR claimed_at < now() - LEASE)`
   ditambah, bila `exclusive` (rute commit: **semua jenis**, revisi review diff 11 Des), `NOT EXISTS` batch lain tenant+kind sama (`id <> :id`) yang `status = 'uploaded'` dan
   klaimnya masih hidup. Mengembalikan `{ ok: true, claimedAt }` atau `{ ok: false, reason: 'committed' | 'busy' }`.
2. Urutan di rute commit: **klaim → `run()` (validasi ulang) → `commitRows` → tulis `committed` bersyarat** `WHERE status = 'uploaded' AND claimed_by = :me AND claimed_at = :claimedAt`
   (token pagar). 0 baris → 409. Galat apa pun setelah klaim (validasi, `allOrNothing`, `commitRows`) → `imports.release(tenantId, id, userId, claimedAt)` bersyarat token yang sama (`finally`).
3. Klaim gagal → 409 `IMPORT_BUSY` "Impor jenis ini sedang disimpan. Tunggu sebentar, lalu coba lagi." (tanpa nama orang lain) atau 409 `INVALID_STATE` "Impor ini sudah disimpan".
4. `LEASE` = 15 menit (impor terbesar yang diuji, 10 MB karyawan, selesai jauh di bawah itu; kedaluwarsa hanya untuk proses yang mati).
5. `batchSummary` tidak berubah (`committedAt` tetap hanya diisi saat `committed`).
6. `[⏳ DITERIMA]` Proses yang mati **di tengah** `commitRows` jenis yang tidak transaksional (mis. `tna_performance` INSERT biasa) bisa
   meninggalkan baris setengah tersimpan; setelah klaim kedaluwarsa batch bisa disimpan ulang dan menggandakan baris. Ini sudah ada
   sebelum PK-U4; membuat semua `kind.commit` transaksional/idempoten di luar slot uji ulang 15 Des. Tiket lanjutan.
7. Berlaku untuk rute HR lama juga (kode bersama `importRouter`).

## 4. Web

- `api/tenantAdmin.ts`: `ImportArea = 'dna' | 'tna' | 'li' | 'cca' | 'lim'`; `importKinds(area)` (cache per area di modul),
  `upload(area, kind, file)`, `downloadTemplate(area, kind, format)`, `preview`, `commit`, `importChoices()`, `invitePending()`;
  tipe `ImportStep`. `ADMIN_IMPORT_KIND` dihapus.
- `screens/b11-admin/ImportFlow.vue`: prop `area`, `kind` (key), `options` (isian khusus dari induk, mis. jabatan/periode/sumber),
  `choices`. Porting perilaku `ImportPanel.vue`: deskripsi jenis, unduh template, isian opsi jenis yang tidak `internal`
  (`project` → pilih proyek, `lim_plan` → pilih rencana, `programKey` → pilih program, `date`, teks), satu pilihan = terpilih otomatis,
  mengubah pemetaan/isian membatalkan pratinjau, daftar baris ditolak, pesan simpan di `role="status"`. Unggah: tombol `UiButton`
  "Pilih berkas" memicu `<input type="file">` yang disembunyikan visual (`el-sr-only`, `tabindex="-1"`, tetap berlabel
  "Berkas (.xlsx atau .csv)" untuk `setInputFiles`), nama berkas terpilih tampil di samping tombol. Test id `impor-pemetaan-<kind>`,
  `impor-pratinjau-<kind>`.
- `screens/b11-admin/ConfigView.vue`: tata letak 2.1, langkah dari `summary.steps`. Hash `#impor-<kind>` atau `#cfg-<kartu>`: setelah
  ringkasan dimuat, buka `<details>` langkah itu, `scrollIntoView`, dan fokus judulnya (`tabindex="-1"`).
- `components/KelolaDataAdmin.vue` (prop `target`: hash kartu/langkah): bila `session.hasAnyRole(['tenant_admin'])` dan flag
  `admin.tenant` menyala → tombol `UiButton` "Kelola data di Admin" yang memanggil `session.setView('admin')` lalu
  `router.push({ name: 'cfg', hash })`. Selain itu `UiNote`: "Data diimpor oleh Admin tenant di menu Admin › Impor data & integrasi."
  (flag mati: "… Minta ETA menyalakan menu Admin untuk organisasi Anda.").
- Halaman HR: `ImportPanel` dihapus dari `views/DnaView.vue` (target `cfg-kamus`), `screens/b5-tna/TnaPengelolaan.vue` (`cfg-kpi`),
  `screens/b10-core-competencies/ProgramSection.vue` (tombol "Impor hasil per karyawan" → `impor-cca_program_results`),
  `screens/b15-lim/LearningImpactView.vue` (`impor-lim_measurements`). `ImportPanel.vue` dan `api/imports.ts` yang tidak terpakai
  dihapus. Tombol undangan HR ikut pindah ke kartu 3 (D4: HR tanpa admin tidak lagi mengundang dari layar; rute HR API tetap).
- U-05 (`/m/dna` tanpa menu): `/m/dna` dibuka di UAT hanya untuk impor; setelah impor pindah tidak perlu butir menu baru (butir
  `dna` sudah mengarah ke `/m/dna` bila B4 mati). Komentar `b4-dna/routes.ts` diperbarui.
- U-22 (akun HR+Admin mendarat di Admin): tidak diubah di kode (peran utama akun = data tenant). Dengan D4 langkah pertama HR+Admin
  memang di Admin; tautan dua arah menutup kebingungan. Diangkat ke user di PR.

## 5. Test (test-first)

API (`apps/api/tests/...`):
- `integration/tenant-admin.test.js`: semua jenis per area terbuka bagi admin (mis. `employees`, `dna_job_levels`, `catalog_courses`,
  `li_modules`, `cca_program_results`, `lim_measurements`); `steps` berurutan, `area` mengikuti entitlement (tna saja → 2.1/3.1/5.3 di
  `tna`, tanpa 1.x); Super Admin: tidak ada langkah data karyawan, 403 di unggah/templates/batches/:id jenis `employees`, boleh
  `dna_job_levels` dan `catalog_courses` (tna); `choices`; `invitations/pending` (admin 201, Super Admin 403); HR tanpa `tenant_admin` 403.
- `integration/imports.test.js`: dua commit bersamaan batch sama → satu 200 satu 409; dua batch `cca_program_results` → kedua 409
  `IMPORT_BUSY`; klaim kedaluwarsa diambil alih dan penulisan akhir pemilik lama gagal (pagar); galat validasi melepas klaim;
  impor karyawan yang mengganti peran supervisor → audit `user.role` + izin non-training dicabut.
- `unit/imports.test.js`: tiap kind punya `configData` boolean; `configOnlyFor` di `kindOf`/`loadBatch`.
- Migrasi naik-turun-naik (CI).

Web e2e (API mock): `admin-tenant.spec.ts` (urutan, kartu, prasyarat, tombol Pilih berkas, impor 1.1/1.3 per jabatan dan inti/4.1/6.1
dengan pilihan program, hash membuka langkah, undangan); `poc-dna-tna.spec.ts`, `tna-gap.spec.ts`, `lim.spec.ts`,
`core-competencies.spec.ts` (tanpa panel impor, tombol/catatan Kelola data di Admin; tes undangan HR dipindah ke admin).
Regresi UAT `tests/regresi/kasus-uat-11des.mjs`: helper `imporAdmin(U, kind, file, { jabatan, periode, baris })`; UAT-1a..1d
pindah ke Admin sekali di awal kasus dan kembali ke HR di `finally`; teks `langkah` diperbarui.

Gerbang: `npm run lint`, `npm test`, `npm run build`, `npm run e2e`, lalu regresi penuh `tests/regresi/jalankan.sh` di stack
sementara etavm2 + validasi panduan UAT semua peran (aturan user 11 Des).

## 6. Checklist file

- [ ] `apps/api/migrations/20261211000400-import-batch-claim.js`
- [ ] `apps/api/src/modules/imports/index.js` (`configOnlyFor`, klaim + pagar)
- [ ] `apps/api/src/modules/imports/kinds/*.js` (`configData`; `employees` audit peran + cabut izin)
- [ ] `apps/api/src/db/lna-stores.js` (`imports.claim`, `release`, `markCommitted`)
- [ ] `apps/api/src/core/entitlement/guard.js` (`submoduleOpenForAdmin`)
- [ ] `apps/api/src/core/auth/email-link.js` (`sendPendingInvites`)
- [ ] `apps/api/src/modules/tenant-admin/index.js` + `import-steps.js` (rute, `steps`, `choices`, undangan)
- [ ] test API
- [ ] `apps/web/src/api/tenantAdmin.ts`, `screens/b11-admin/ImportFlow.vue`, `ConfigView.vue`
- [ ] `apps/web/src/components/KelolaDataAdmin.vue`; hapus `ImportPanel.vue`, `api/imports.ts` bila tak terpakai; 4 halaman HR
- [ ] e2e web + `tests/regresi/kasus-uat-11des.mjs`
- [ ] `docs/designs/b11-admin-tenant.md` §6.3/§7 dan `CONTEXT.md` menunjuk spek ini

## 7. Asumsi dan risiko

- `[⚠️ BELUM TERVERIFIKASI]` `DacumPackagePanel` (PK-U3, branch `claude/project-thread-mejwc2`) tanpa prop wajib, emit `saved`.
  Bila belum digabung saat PR ini dibuka, slotnya dipasang setelah PR PK-U3 terbuka.
- `[⏳ DITERIMA]` rute impor HR lama tetap (3.2), `tenantFlag: false` diperluas (3.2), impor setengah jalan saat proses mati (3.3 butir 6).
- Admin tenant melihat pratinjau data karyawan dari berkas yang ia unggah (D4, keputusan user). Super Admin tetap ditolak (fail closed).
- U-22 tidak diubah di kode (bagian 4).

## 8. Review egm spek (11 Des, tiga ikan mas: zoom-out, design, implementation-readiness)

| Temuan | Keputusan |
|---|---|
| ZO-F1/F2, IR-F2/F3, DC-F6: mesin status 12 langkah (count, ready/blocked) terlalu besar dan prasyarat bisa menggantung | **Perbaiki**: urutan + prasyarat statis di web, chip dari `lastImport`; tanpa status terhitung |
| ZO-F3, DC-F6: whitelist `IMPORT_KINDS` berlebih, `dna_job_levels` hilang di `cca` | **Perbaiki**: whitelist dihapus, area 1.1 `dna, cca` |
| ZO-F4, DC-F3: impor karyawan mengubah peran tanpa audit/CD-8 (alasan B11 menolak) | **Perbaiki**: audit `user.role` + cabut izin non-training di impor karyawan |
| ZO-F5: rute HR lama bertentangan dengan D4 | **Tunda + angkat ke user** di PR (pengecualian D4, seed test) |
| ZO-F6, DC-F1/F2/F7/F10, IR-F7: klaim tanpa pagar, kolom tumpang, kunci terlalu lebar, urutan klaim/validasi | **Perbaiki**: migrasi kolom klaim, token pagar, eksklusif hanya `allOrNothing`, urutan klaim → validasi → simpan, pesan tanpa nama. Proses mati di tengah commit: **tunda** (butir 6) |
| ZO-F7: PK-U3 menggantikan langkah 1.x | **Perbaiki**: Paket DACUM sebagai "Cara cepat" di kartu 1, langkah terpisah sebagai alternatif |
| ZO-F8: U-22 dibuang tanpa keputusan | **Angkat ke user** di PR |
| ZO-F9, IR-F4/F5: pilihan program/rencana/proyek | **Perbaiki**: `GET /imports/choices` dimuat saat perlu; `programKey` dipetakan ke pilih program |
| ZO-F10, IR-F6, DC-F11: ImportFlow = porting ImportPanel; undangan kurang spek | **Perbaiki**: daftar perilaku yang dipindah; `sendPendingInvites()` bersama, Super Admin 403 |
| DC-F4, IR-F8: blok Super Admin tidak lengkap, deny-list | **Perbaiki**: `configData` fail closed di `kindOf`/`loadBatch`; mount `denyEmployeeContent` tna dihapus |
| DC-F5: flag `admin.tenant` mati → HR tanpa layar impor | **Perbaiki**: `KelolaDataAdmin` memeriksa flag dan memberi catatan; prasyarat pilot: `admin.tenant` menyala (staging elitery sudah) |
| DC-F8: `tenantFlag:false` meluas | **Terima, catat** (3.2) untuk Andrian |
| DC-F9: pengecualian RG-3 | **Perbaiki**: dicatat di spek, CONTEXT.md, B11 §6.3 |
| DC-F12: kompetensi inti tidak punya layar | **Perbaiki**: pilihan "Kompetensi inti (semua jabatan)" di 1.3 |
| IR-F1: kartu vs langkah | **Perbaiki**: tabel 2.1 |
| IR-F9/F10/F11/F12 | **Perbaiki**: hash, `hasAnyRole`, helper regresi, path test, `lastImport` per kind |

## 9. Review egm diff + code review (11 Des, codebase-details, implementation-readiness, standards, spec)

| Temuan | Keputusan |
| --- | --- |
| IR-1: U-10 tidak tertutup: dua admin, dua batch berkas sama (draf hanya terlihat pengunggahnya) tersimpan ganda | **Perbaiki**: semua jenis eksklusif per tenant+jenis (§3.3 diperbarui, menggantikan "eksklusif hanya `allOrNothing`" di §8); test rute merah dulu. Unggah ulang berurutan berkas yang sama tetap ganda: **tunda** (peringatan hash berkas) |
| CD-2: `imports.update` masih bisa menulis status tersimpan tanpa pagar | **Perbaiki**: hanya pemetaan/opsi draf, `AND status = 'uploaded'` |
| CD-4/5: klaim hilang jadi 409, galat lepas klaim/audit menutupi hasil | **Perbaiki**: 404; `release` dan audit sesudah simpan ditangkap dan dicatat |
| CD-6/7: aturan saklar darurat dan Super Admin ditulis dua kali | **Perbaiki**: `killSwitchOn`, `configKind` dipakai bersama |
| IR-3/CD-8: hash `#cfg-*` tidak memfokus judul, membuka lipatan 1.1 | **Perbaiki**: judul kartu `tabindex=-1`, lipatan hanya untuk `#impor-*`; e2e `toBeFocused` merah dulu |
| IR-4/CD-1: cache jenis impor tidak pernah dibersihkan | **Perbaiki**: kunci cache per token (masuk/keluar/ganti tampilan memutar token); jenis tak tersedia = pesan galat |
| CD-9: isian yang diketik ditimpa saat pilihan datang | **Perbaiki** |
| IR-9: tombol berulang tanpa nama langkah, proses tidak diumumkan | **Perbaiki**: nama langkah tersembunyi di Pilih berkas/Unduh, teks proses di `role="status"`. `disabled` → `aria-disabled`: **tunda** (UiButton bersama) |
| IR-7: pesan ambil alih menunjuk riwayat impor yang tidak ada | **Perbaiki**: "periksa status Terimpor di langkah ini" |
| IR-8: teks kosong menyebut langkah 1.1 walau tidak tampil | **Perbaiki** |
| Spek (a)1-2: e2e kartu program 6.1 dan Core Competencies | **Perbaiki**: pilihan program 6.1 di e2e Admin; Core Competencies tetap lulus di e2e penuh |
| Spek (a)3: test API tenant hanya TNA | **Tunda** (aturan area sama dengan rute, sudah diuji per area) |
| Standards rule 3/7: tanpa flag baru, `tenantFlag:false` meluas, migrasi + kode bersama + auth | **Eskalasi ke Andrian** di PR. Pemindahan impor adalah keputusan user D4; rute HR lama tetap sebagai jalur mundur API |
| Standards: pengecualian RG-3 tanpa ADR | **Tunda**: dicatat di CONTEXT.md + spek; ADR bila Andrian minta |
| Smell: langkah di dua tempat (API `IMPORT_STEPS`, web `IMPORT_CARDS`), switch per kartu, data clump klaim | **Terima** (nomor/urutan milik API, pengelompokan kartu milik layar); dicatat untuk refaktor |
| CD-11: CSS/format waktu ganda di ImportStepBlock | **Tunda** |

