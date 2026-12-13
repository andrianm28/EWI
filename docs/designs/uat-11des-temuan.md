# Temuan validasi UAT staging 10 Des: perbaikan dan regresi 8 fungsi dari DB kosong

Status: v2, 10 Des 2026 (malam), setelah implementasi, regresi lokal, dan review egm (bagian 7). Thread "Perbaiki temuan validasi UAT staging". Base: `claude/project-thread-8m4hk7` (PR #72).
Sumber temuan: `/mnt/project-files/elgos-eksekusi/uat-11des/validasi/laporan-validasi-staging-10des.md` (7/8 fungsi lulus di
staging, build bbe0e11) dan panduan UAT 40 langkah (`elgos-eksekusi/demo-25nov/panduan-demo.md`, sumber GDoc "Panduan UAT ELGOS 11 Des 2026").

Aturan kerja: DB staging tidak diubah dari thread ini; deploy ke staging hanya setelah review Andrian + regresi lulus. Server hanya etavm2.

## 1. Tujuan

1. Menutup temuan validasi yang berasal dari kode, sehingga alur 8 fungsi email 4 Des berjalan dari DB kosong tanpa jebakan urutan impor.
2. Menjadikan 8 fungsi itu kasus regresi (`tests/regresi`) yang dimulai dari tenant kosong, bukan dari data seed demo.

Di luar cakupan: URL EliteMentor staging dan registrasi tool LTI di staging (infra, thread infra); isi kamus DACUM asli; perubahan tampilan di luar catatan/teks.

## 2. Temuan dan keputusan

| # | Temuan (langkah panduan) | Akar masalah (bukti kode) | Perbaikan |
|---|---|---|---|
| T1 | 2-3: semua pegawai "Belum dinilai" | Berkas kamus UAT (`contoh-3-kamus-per-jabatan.xlsx`) tanpa kolom Level Program; `developmentPlan()` (`modules/dna/development.js`) hanya menghitung kompetensi ber-`programTier`, jadi semua jatuh ke `not_assessed` | (a) Tab "Kebutuhan pengembangan pegawai" menampilkan catatan bila kamus belum punya Level Program, bukan diam-diam "Belum dinilai". (b) Berkas contoh kamus UAT dan kasus regresi memakai kolom Kode + Level Program. Impor ulang kamus yang sama dengan kolom itu memperbarui kompetensi (jalur B4 yang sudah ada) |
| T2 | Dashboard tetap "Kamus kompetensi menunggu persetujuan HR" setelah Sahkan (6 dari 8) | `approveDictionary()` (`db/lna-stores.js`) hanya `kind = 'job'`; dashboard menghitung semua kompetensi tenant yang `approved_at IS NULL`, termasuk kompetensi inti yang diimpor bersama jabatan | Sahkan kamus mengesahkan semua kompetensi yang terikat jabatan itu (`job_role_id`), termasuk jenis inti. Kompetensi inti tanpa jabatan tidak berubah |
| T3 | Jebakan impor 1: jabatan dari Admin > "Tambah jabatan" tidak punya jenjang; impor Jenjang & program menolak jabatan yang sudah ada, jadi kamus/karyawan berkolom Jenjang gagal | `kinds/job-levels.js` menolak semua jabatan yang sudah ada | Impor Jenjang & program **menambahkan jenjang** ke jabatan yang sudah ada tetapi belum punya jenjang sama sekali. Jabatan yang sudah punya jenjang tetap ditolak (diubah lewat layar DNA). Store baru `dna.addLevels(tenantId, jobRoleId, levels)` |
| T4 | Jebakan impor 2: kamus per jenjang (nama kompetensi sama untuk Junior dan Senior) membuat impor Hasil DNA manual gagal "Nama kompetensi dipakai beberapa job role" | `kinds/dna-results.js` hanya memilih bila tepat satu kandidat per jabatan | Bila nama cocok lebih dari satu kompetensi di jabatan karyawan, pilih yang jenjangnya sama dengan jenjang karyawan; bila tidak ada, yang tanpa jenjang. Masih ambigu → galat lama. Pesan galat menyebut "beberapa jabatan atau jenjang" |
| T5 | 5-4 + fungsi 7: penugasan ke EliteMentor tidak mungkin dari DB kosong | `elitementorAdapter()` (`integrations/catalog`) stub `[]`, jadi rencana tidak pernah ber-`catalog_source = 'elitementor'`; `POST /tna/plan-items/:id/assign` menolak `COURSE_NOT_IN_TARGET` | Impor Katalog course mendapat kolom opsional **LMS** (`moodle` default, `elitementor`). Adapter EliteMentor membaca katalog statis sumber `elitementor` (sama seperti Moodle, PK-18) sampai API katalog EM final. `targets` default sudah `['elitementor','moodle']`, jadi course EM diutamakan |
| T6 | Fungsi 8: promosi hanya menghitung OKR | `settings.dna.promotion.metricTypes` default `['okr']` | **Keputusan user 10 Des (kartu): OKR + KPI + SLA.** Default `['okr','kpi','sla']` (satu sumber di `core/settings` DEFAULTS); periode terbaru dihitung per jenis metrik (review M1) |
| T7 | 6-4: atasan baru melihat tindakan perbaikan setelah HR mengisi Pemilik | Desain B9 K1: cakupan atasan = `owner_user_id` dalam tim; `handoffImprovement()` membuat tindakan tanpa pemilik | **Keputusan user 10 Des (kartu): pemilik otomatis = atasan langsung karyawan** (akun tidak nonaktif); tanpa atasan = kosong. Pemilik dicatat di audit `ina.action` |
| T8 | Jam Riwayat impor dan keputusan promosi tampil UTC | `toLocaleString('id-ID')` tanpa `timeZone` memakai zona peramban | Format waktu memakai `timeZone: 'Asia/Jakarta'` di Riwayat impor, ringkasan impor Admin, keputusan promosi, antrean tinjauan |
| T9 | Setelah HR klik Setujui, tabel keputusan perlu dimuat ulang | Tidak tereproduksi: `act()` memuat ulang `cpApi.decisions()`; UAT-8b melihat "Disetujui" tanpa muat ulang | Tidak diubah; UAT-8b menjaga |
| T10 | AI teks menutup wawancara tanpa pesan | Tereproduksi (UAT-4, AI berhenti setelah 2 jawaban): `aiDone` menyembunyikan kotak jawaban tanpa teks | Wilayah `role="status"` menampilkan "AI sudah selesai bertanya. Klik Lihat ringkasan temuan untuk memeriksa jawaban Anda, lalu kirim ke HR." (`IvSessionView.vue`, e2e `iv.spec.ts`) |
| T11 | 5-5 "Tautan belum tersedia" | Perilaku benar: course katalog tanpa Tautan dan EliteMentor belum tersambung | Tidak diubah. Dengan T5 + LTI aktif, kartu menampilkan "Belajar dengan EliteMentor" |

## 3. Regresi 8 fungsi dari DB kosong

- `apps/api/scripts/seed-uat-kosong.js`: hanya membuat tenant `uat` (kode perusahaan `uat`), entitlement, 24 flag (23 flag demo yang dinyalakan di staging, tanpa `platform.console`, ditambah `em.lti` agar fungsi 7 jalan dengan simulator EM), tool LTI kedua (`elitementor-sim-uat`; simulator melayani dua client lewat `EXTRA_CLIENTS`), dan akun: `hr@uat.test` (tenant_admin + hr_admin), `atasan@uat.test`, `k1@uat.test`, `k2@uat.test`. Tidak ada jabatan, kamus, karyawan, atau proyek, kecuali proyek TNA draf "UAT L1" (sama dengan staging). Pengaman: DB harus berakhiran `_regresi` atau `_test`.
- `tests/regresi/berkas-uat/bangun.mjs`: berkas sintetis (bukan data HR) dibuat tiap run di folder sementara, urutan panduan: jenjang & program, kamus per jabatan (Kode + Level Program, satu kompetensi per jenjang, dua inti berjabatan), katalog course (dua modul LMS elitementor, satu moodle), karyawan, hasil DNA, kinerja OKR/KPI/SLA (OKR k1 sendiri 77,78%, gabungan 92,59%: lolos hanya dengan T6), status lulus program.
- `tests/regresi/kasus-uat-11des.mjs`: 15 kasus `UAT-1a`, 1b, 1c, 1d, 2a, 2b, 3, 4, 5a, 5b, 6a, 6b, 7, 8a, 8b (satu akun per kasus), berurutan lewat layar dengan Playwright, memakai teks hasil panduan. Jebakan T3 (Tambah jabatan lalu impor jenjang) dan T4 (kamus per jenjang lalu Hasil DNA) diuji di integrasi `tests/integration/imports.test.js`, bukan kasus UAT-J1/J2 terpisah (review egm: lebih cepat dan tidak bergantung layar); T4 juga dilalui UAT-1c.
- `token.mjs`: akun `uat-hr`, `uat-atasan`, `uat-k1`, `uat-k2`; alamat bayangan per akun (`TRUST_PROXY=loopback` hanya di stack sementara) karena batas link masuk 10 per IP.
- `jalankan.sh` memanggil `seed-uat-kosong.js` dan runner menjalankan kasus UAT bersama kasus lain (run penuh menolak kasus yang tidak jalan).

## 4. Test yang ditulis lebih dulu (TDD)

- Unit `tests/unit/imports.test.js`: T3 validasi job-levels (jabatan ada tanpa jenjang diterima, dengan jenjang ditolak); T4 resolver dna-results per jenjang; T5 kolom LMS katalog.
- Integrasi `tests/integration/imports.test.js` (Postgres): T3 commit menambah jenjang lalu karyawan berjenjang bisa diimpor; T4 impor Hasil DNA dengan kamus per jenjang; T5 course EM tersimpan per sumber (penugasan LTI diuji end-to-end oleh UAT-5a/5b/7, adapter EM di unit `tna-domain.test.js`); T2 Sahkan mengesahkan kompetensi inti berjabatan, yang tersisa tidak disahkan hanya inti tanpa jabatan.
- Unit `dna-career.test.js`: T6 default OKR+KPI+SLA, periode per jenis metrik. E2E `iv.spec.ts`: pesan T10.
- E2E web (mock): catatan T1 di tab pegawai.
- Regresi: kasus UAT dari DB kosong (bagian 3).

## 5. Daftar perubahan

- [x] `apps/api/src/modules/imports/kinds/job-levels.js` + `db/lna-stores.js` `addLevels` (T3)
- [x] `apps/api/src/modules/imports/kinds/dna-results.js` (T4)
- [x] `apps/api/src/db/lna-stores.js` `approveDictionary` (T2)
- [x] `apps/api/src/modules/imports/kinds/catalog-courses.js`, `integrations/catalog/index.js`, `app.js` (T5)
- [x] `apps/web/src/screens/b4-dna/DevelopmentNeedsView.vue` (T1)
- [x] format waktu WIB di `ImportPanel.vue`, `b11-admin/ConfigView.vue`, `b16-cp/CareerPromotionView.vue`, `b7-tinjauan/AntreanView.vue` (T8)
- [x] T6 `core/settings` + `modules/dna/career.js`; T7 `handoffImprovement` + audit di `tna/review-workspace.js`
- [x] T10 `apps/web/src/screens/b6-iv/IvSessionView.vue`
- [x] `apps/api/scripts/seed-uat-kosong.js`, `tests/regresi/kasus-uat-11des.mjs`, `tests/regresi/berkas-uat/`, `jalankan.sh`, README suite (bagian 3)

## 6. Risiko

- [⏳ DITERIMA] T5 memakai katalog statis untuk EliteMentor sampai kontrak API katalog EM final; ref course harus sama dengan kode modul di EliteMentor (dicek saat registrasi tool di staging).
- [⏳ DITERIMA] T2 mengubah arti "Sahkan kamus" untuk kompetensi inti yang diimpor dengan kolom Job Role; kompetensi inti tanpa jabatan tetap disahkan per kompetensi.
- Staging (bbe0e11) tidak mendapat perbaikan ini sebelum UAT 11 Des kecuali Andrian mereview dan men-deploy; panduan tetap memuat jalan pintas yang sudah divalidasi.

## 7. Triase review egm (codebase-details + implementation-readiness, 10 Des)

| Temuan review | Keputusan |
|---|---|
| Kasus regresi T6 lolos dengan atau tanpa T6 | ✅ Diperbaiki: OKR k1 70/90, gabungan ≥ 80 |
| Periode teks bebas: periode terbesar lintas jenis bisa membuang OKR (2026-11 vs 2026-Q4) | ✅ Diperbaiki: periode terbaru per jenis metrik + unit test |
| Impor katalog: LMS kosong ditolak di tenant tanpa moodle; alias generik "sumber/platform"; setelan `lms: null` → 500 | ✅ Diperbaiki: hanya LMS yang diisi diperiksa terhadap tujuan; alias generik dihapus; setelan dinormalisasi; pesan tidak menunjuk layar tanpa kontrol |
| Integrasi tidak menguji adapter EM, inti tanpa jabatan, dan kasus Senior T4 | ✅ Ditambah (unit adapter EM diutamakan; integrasi U-2 → UI-I1; sisa belum disahkan = inti tanpa jabatan) |
| Audit serah ke INA tidak menyebut pemilik baru | ✅ `employeeIds: [ownerUserId]` |
| `addLevels` jabatan tidak ada = 409 | ✅ 404 `notFound` |
| Default metrik promosi di dua tempat | ✅ Diturunkan dari `DEFAULTS.dna.promotion` |
| UAT-1a gagal di tampilan Admin merusak semua kasus uat-hr berikutnya | ✅ `try/finally` kembali ke HR; kasus berikut tetap FAIL berantai bila prasyarat gagal (diterima: urutan memang prasyarat) |
| Spek masih menulis T6/T7 menunggu keputusan; teks T10 beda | ✅ Bagian 2 dan 5 diperbarui |
| T6/T7/T2 tanpa flag (CLAUDE.md aturan 3) | ⏳ Diterima: ini perbaikan aturan bisnis yang diputuskan user 10 Des untuk UAT, bukan fitur baru; flag berarti staging tetap salah saat UAT. Catatan rilis untuk tenant lain di PR |
| T2/T7 tidak memperbaiki data lama (kamus yang sudah disahkan, tindakan tanpa pemilik) | ⏳ Diterima: staging dipulihkan ke snapshot bersih 10 Des 21.53 WIB (tanpa kamus/tindakan), jadi UAT mulai dari data baru. Untuk data lama: Sahkan ulang lewat `POST /api/dna/job-roles/:id/dictionary/approve` (tanpa penjaga "sudah disahkan"), isi Pemilik manual |
| T8 tanpa uji (runner memaksa zona Asia/Jakarta); empat salinan format waktu | ⏳ Ditunda: perubahan satu opsi `timeZone`, risiko rendah; helper bersama `formatWibDateTime` menyusul |
| Katalog EM di staging tanpa LTI membuat 5-4 berhenti | ⏳ Diterima, ditulis di panduan: tanpa EliteMentor tersambung, berkas katalog jangan memakai LMS elitementor |
| Impor Status lulus course masih hanya Moodle | ⏳ Diterima: lulus course EM masuk lewat LTI AGS |
| Pesan Sahkan "9 kompetensi" vs tabel 7 baris jabatan | ⏳ Diterima, dijelaskan di panduan (termasuk inti) |
| `job-levels` commit tanpa transaksi luar | ⏳ Pola lama, tidak diubah |
| Code review (mattpocock, spec): pemilih T4 menolak kandidat tunggal di jabatan karyawan berjenjang lain (dulu diterima) | ✅ Diperbaiki + unit test |
| Code review (standards): `lmsTargets` menduplikasi `createSettingsService().get()`; teks bantuan "di Moodle"; huruf kecil "kinerja belum ada" | ✅ Diperbaiki |
| Code review: nama `okrAchievement`/`okrMin` kini mencakup KPI/SLA | ⏳ Dipertahankan (kontrak API + kolom tersimpan), dicatat di komentar |
| Code review: pemilik di `employeeIds` audit | ⏳ Dipertahankan: sama dengan audit `POST /ina/actions` yang sudah memakai `employeeIds: [ownerUserId]` |
| Code review: T3/T5 tanpa flag | ⏳ Diterima: T3 melonggarkan validasi impor (bukan fitur baru); T5 dibatasi setelan `lms.targets` tenant dan kolom LMS opsional |
| Code review: `addLevels` menyalin loop INSERT jenjang `createJobRole` | ⏳ Ditunda (refaktor kecil setelah UAT) |

## 8. Langkah deploy staging (untuk Andrian)

1. Review PR ini (base `claude/project-thread-8m4hk7`, PR #72): ada kode bersama (`core/settings`), tanpa migrasi.
2. Gabung sesuai rantai rilis yang berlaku; gerbang `ci / regresi` (suite penuh termasuk UAT-xx) harus hijau untuk SHA yang di-deploy (`gerbang-sha.sh`).
3. Setelah deploy: `cek-lingkungan` baca-saja. Rollback = image sebelumnya (tidak ada migrasi); persetujuan kamus dan pemilik tindakan yang sudah tercatat tetap di data.
4. Bila tidak sempat sebelum 11 Des 14.00 WIB: UAT berjalan di bbe0e11 dengan jalan pintas panduan yang sudah divalidasi (kamus satu baris per kompetensi, langkah 6-2 isi Pemilik, OKR ≥ 80% di berkas kinerja).
