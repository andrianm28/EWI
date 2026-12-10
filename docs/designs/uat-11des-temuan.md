# Temuan validasi UAT staging 10 Des: perbaikan dan regresi 8 fungsi dari DB kosong

Status: draf v1, 10 Des 2026 (malam). Thread "Perbaiki temuan validasi UAT staging". Base: `claude/project-thread-8m4hk7` (PR #72).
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
| T6 | Fungsi 8: promosi hanya menghitung OKR | `settings.dna.promotion.metricTypes` default `['okr']` | **Menunggu keputusan user** (kartu 10 Des). Bila OKR+KPI+SLA: default `['okr','kpi','sla']`; `recordScore()` sudah menangani arah "lebih rendah" |
| T7 | 6-4: atasan baru melihat tindakan perbaikan setelah HR mengisi Pemilik | Desain B9 K1: cakupan atasan = `owner_user_id` dalam tim; `handoffImprovement()` membuat tindakan tanpa pemilik | **Menunggu keputusan user** (kartu 10 Des). Rekomendasi: pemilik awal = atasan langsung karyawan asal temuan |
| T8 | Jam Riwayat impor dan keputusan promosi tampil UTC | `toLocaleString('id-ID')` tanpa `timeZone` memakai zona peramban | Format waktu memakai `timeZone: 'Asia/Jakarta'` di Riwayat impor, ringkasan impor Admin, keputusan promosi, antrean tinjauan |
| T9 | Setelah HR klik Setujui, tabel keputusan perlu dimuat ulang | [⚠️ BELUM TERVERIFIKASI] `act()` sudah memuat ulang `cpApi.decisions()`; dicek di regresi UAT-8 | Diagnosa di kasus regresi; perbaiki bila tereproduksi |
| T10 | AI teks menutup wawancara tanpa pesan | [⚠️ BELUM TERVERIFIKASI] kotak jawaban hilang saat sesi `ready_for_summary` | Bila tereproduksi: tampilkan pesan "Wawancara selesai. Lanjut ke ringkasan temuan." di atas tombol ringkasan |
| T11 | 5-5 "Tautan belum tersedia" | Perilaku benar: course katalog tanpa Tautan dan EliteMentor belum tersambung | Tidak diubah. Dengan T5 + LTI aktif, kartu menampilkan "Belajar dengan EliteMentor" |

## 3. Regresi 8 fungsi dari DB kosong

- `apps/api/scripts/seed-uat-kosong.js`: hanya membuat tenant `uat` (kode perusahaan `uat`), entitlement, 23 flag seperti staging (tanpa `platform.console`; `em.lti` menyala agar fungsi 7 jalan dengan simulator EM), dan akun: `hr@uat.test` (tenant_admin + hr_admin), `atasan@uat.test`, `k1@uat.test`, `k2@uat.test`. Tidak ada jabatan, kamus, karyawan, atau proyek, kecuali proyek TNA draf "UAT L1" (sama dengan staging). Pengaman: DB harus berakhiran `_regresi` atau `_test`.
- `tests/regresi/berkas-uat/*.xlsx`: berkas sintetis (bukan data HR) dibangun dari `tests/regresi/berkas-uat/bangun.mjs`, urutan panduan: jenjang & program, kamus per jabatan (Kode + Level Program), katalog course (LMS elitementor untuk satu modul), karyawan, hasil DNA, kinerja OKR/KPI/SLA, status lulus program.
- `tests/regresi/kasus-uat-11des.mjs`: kasus `UAT-1a` … `UAT-8`, satu per fungsi (1a,1b,1c,1d,2,3,4,5,6,7,8), dijalankan berurutan lewat layar dengan Playwright, memakai teks hasil yang diharapkan di panduan. Ditambah `UAT-J1` (jebakan T3: Tambah jabatan lalu impor jenjang) dan `UAT-J2` (jebakan T4: kamus per jenjang lalu Hasil DNA manual), keduanya lewat API impor di tenant kosong terpisah per kasus.
- `jalankan.sh` memanggil `seed-uat-kosong.js` dan runner menjalankan kasus UAT bersama kasus lain (run penuh menolak kasus yang tidak jalan).

## 4. Test yang ditulis lebih dulu (TDD)

- Unit `tests/unit/imports.test.js`: T3 validasi job-levels (jabatan ada tanpa jenjang diterima, dengan jenjang ditolak); T4 resolver dna-results per jenjang; T5 kolom LMS katalog.
- Integrasi `tests/integration/imports.test.js` (Postgres): T3 commit menambah jenjang lalu karyawan berjenjang bisa diimpor; T4 impor Hasil DNA dengan kamus per jenjang; T5 rencana dari katalog EM bisa ditugaskan (mode LTI); T2 Sahkan mengesahkan kompetensi inti berjabatan dan dashboard tidak lagi menghitungnya.
- E2E web (mock): catatan T1 di tab pegawai.
- Regresi: kasus UAT dari DB kosong (bagian 3).

## 5. Daftar perubahan

- [ ] `apps/api/src/modules/imports/kinds/job-levels.js` + `db/lna-stores.js` `addLevels` (T3)
- [ ] `apps/api/src/modules/imports/kinds/dna-results.js` (T4)
- [ ] `apps/api/src/db/lna-stores.js` `approveDictionary` (T2)
- [ ] `apps/api/src/modules/imports/kinds/catalog-courses.js`, `integrations/catalog/index.js`, `app.js` (T5)
- [ ] `apps/web/src/screens/b4-dna/DevelopmentNeedsView.vue` (T1)
- [ ] format waktu WIB di `ImportPanel.vue`, `b11-admin/ConfigView.vue`, `b16-cp/CareerPromotionView.vue`, `b7-tinjauan/AntreanView.vue` (T8)
- [ ] T6/T7 sesuai keputusan user
- [ ] `apps/api/scripts/seed-uat-kosong.js`, `tests/regresi/kasus-uat-11des.mjs`, `tests/regresi/berkas-uat/`, `jalankan.sh`, README suite (bagian 3)

## 6. Risiko

- [⏳ DITERIMA] T5 memakai katalog statis untuk EliteMentor sampai kontrak API katalog EM final; ref course harus sama dengan kode modul di EliteMentor (dicek saat registrasi tool di staging).
- [⏳ DITERIMA] T2 mengubah arti "Sahkan kamus" untuk kompetensi inti yang diimpor dengan kolom Job Role; kompetensi inti tanpa jabatan tetap disahkan per kompetensi.
- Staging (bbe0e11) tidak mendapat perbaikan ini sebelum UAT 11 Des kecuali Andrian mereview dan men-deploy; panduan tetap memuat jalan pintas yang sudah divalidasi.
