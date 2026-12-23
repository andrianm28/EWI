# UI ringkas versi D (struktur baru) untuk empat layar padat

Status: spek, 14 Des 2026. Paket "UI ringkas D". Base `claude/project-thread-scbrmb`.

Sumber acuan:

- Keluhan UAT 11 Des (HR Abdan, atasan Aji dan Robby, Pak Eji): layar terlalu banyak teks dan tidak ringkas.
- Riset: Claude Doc "Panduan UI ringkas ELGOS" (https://claude.ai/artifact/9MEBSFat64xzv4ka4WjnNs), laporan
  `elgos-eksekusi/riset-ui-ringkas/reports/Riset mendalam UI ringkas ELGOS.md` di project files.
- Prototipe versi D (canvas, tombol D di tiap layar): https://claude.ai/artifact/4jbsECThkU3vk3WjcffivH, sumber
  `elgos-eksekusi/riset-ui-ringkas/prototipe/*.dc.html` di project files.
- Keputusan user 14 Des 06.51 WIB: "ya terapkan d". Ini menyetujui penyimpangan dari mockup Pak Eji untuk empat
  layar di bawah (aturan 5 brief bangun penuh). K5 di dokumen panduan (persetujuan Pak Eji) tetap tercatat; flag
  default mati, jadi tenant hanya melihat versi D setelah flag dinyalakan.

## 1. Tujuan

Pengguna melihat tugasnya dalam beberapa detik. Versi B/C (memangkas kata) tidak terasa beda karena kesan padat
datang dari jumlah blok dan tata letak. Versi D mengubah struktur:

- beranda menjadi daftar kerja;
- kartu angka menjadi tag saring;
- penjelas pindah ke ikon (toggletip), `<details>`, atau dialog konfirmasi;
- detail dibuka di panel samping.

Fungsi, data, API, dan otorisasi tidak berubah. Paket ini hanya web.

## 2. Flag

- Flag baru `ui.ringkas` (`FLAGS.UI_RINGKAS` di `apps/api/src/core/flags/index.js`), default mati, per tenant.
  Konsol Super Admin hanya mengatur flag modul, jadi flag ini dinyalakan lewat `PUT /api/flags/ui.ringkas`
  `{"enabled": true}` oleh Admin ETA yang masuk di tenant itu (`core/flags/admin-routes.js`, tercatat di audit).
  Panel flag di web di luar paket ini.
- Flag tidak masuk `FLAG_DEMO`, `SEMUA_MODUL`, atau `scripts/demo-flags.js`.
- Web membaca `session.hasFlag('ui.ringkas')`. Mati = layar persis seperti sekarang (uji ulang 15 Des dan panduan
  UAT tidak terpengaruh). Rollback = matikan flag.
- Tidak ada endpoint yang dijaga flag ini (`requireFlag` tidak dipakai): flag hanya memilih tampilan.

## 3. Layar

Anggaran kata (Claude Doc, bagian Aturan ringkas): tombol 2–4 kata, H1 1–4 kata, subjudul ≤ 12 kata, kalimat
≤ 20 kata. Bahasa: "Anda", tanpa "mohon/silakan", tombol kata kerja dasar, chip status bentuk di-.

### 3.1 Dashboard (`screens/b3-dashboard/DashboardView.vue`)

- H1 "Perlu tindakan", tanpa angka. Subjudul hanya di tampilan tim: "Hanya bawahan langsung yang dihitung."
- Tanpa tag saring: API hanya mengirim satu butir agregat per jenis (`modules/dashboard/index.js`), jadi tag selalu
  menyaring tepat satu baris (triase review egm). Daftar per objek butuh endpoint baru, di luar paket ini.
- Daftar kerja: satu baris per butir API: chip jenis (`review_pending` Temuan AI, `interviews_open` Wawancara,
  `plan_needs_module` Modul baru, `non_training_findings` Di luar pelatihan, `competencies_unapproved` Kamus),
  kalimat butir (teks `ACTIONS` yang sudah ada), tombol CTA yang sudah ada (hanya bila rutenya bisa dibuka).
  Keterangan `desc` tidak ditampilkan.
- Kosong: "Semua beres." tanpa tombol.
- Tombol "Lihat analitik modul" / "Tutup analitik" (`aria-expanded`, `aria-controls`) membuka bagian analitik di
  halaman yang sama: kartu KPI dan Pareto seperti sekarang; kartu Status modul tanpa chip "Aktif", tanpa "Modul n", dan tanpa kalimat "Metrik modul belum tersedia" (hanya chip "Belum aktif" untuk pengecualian, aturan "sembunyikan yang sama"). Tertutup saat halaman dibuka,
  kecuali tampilan tim: kartu KPI tim (2 kartu) tetap tampil di atas daftar, karena daftar atasan sering kosong.
  Tampilan tim juga punya tombol analitik (Status modul dan Pareto, tanpa mengulang KPI). Pareto kosong atau modul
  mati memakai pesan yang sama seperti sekarang.
- Galat dan memuat: sama seperti sekarang.


### 3.2 Improvement Needs (`screens/b9-ina/ImprovementNeedsView.vue`)

- Paragraf `ina__lead` disembunyikan.
- `UiAgentCard` diganti chip "Dipantau Agen AI" di samping H1 (bila `aiOn`). Aksi "Buka wawancara AI" tetap:
  tautan teks di kepala halaman (pemilik: ke `ina-verifikasi`; HR: membuka bagian Verifikasi AI lalu fokus ke
  judulnya).
- Kotak "Akses" (`ina__access`) diganti toggletip ikon orang (`group`, ikon yang sudah ada) di samping H1, label "Siapa yang bisa melihat?",
  hanya bila daftar tampil (bukan `summary`, bukan galat). Isi final:
  - `workflowOn`: "HR melihat semua tindakan. Atasan melihat tindakan miliknya, dan tindakan timnya bila diberi
    akses. Temuan yang menyangkut individu tidak tampil di sini."
  - lainnya: "HR melihat semua tindakan. Atasan melihat tindakan timnya bila diberi akses. Temuan yang menyangkut
    individu tidak tampil di sini."
- Level `summary`: kartu KPI tetap (tidak ada daftar), catatan dipendekkan "Anda melihat angka ringkasan.".
- Level lain: kartu KPI dan catatan "n tindakan menunggu persetujuan" diganti tag saring pilih-satu di atas tabel,
  dihitung dari daftar yang dimuat (saringan klien, tanpa panggilan API):

  | Tag | Aturan baris | Tampil |
  | --- | --- | --- |
  | Semua | semua | selalu |
  | Perlu persetujuan | `isPending` | bila `workflowOn` dan > 0 |
  | Terlambat | `overdue` | selalu |
  | Tanpa pemilik | `!ownerUserId`, bukan pending, status `new`/`in_progress` | selalu |
  | Selesai | `status === 'done'` | selalu |

  Kembali ke Semua bila: tag aktif tidak lagi tampil setelah `load()`; daftar diganti (tindakan individu);
  `?ubah`/`?tindak` menunjuk baris yang tersaring. Saringan tanpa baris: "Tidak ada tindakan untuk saringan ini."
  Angka KPI SOP/Alat/Sistem dan Budaya sengaja tidak diganti tag: kategori tetap terlihat di kolom Kategori.
- Kolom tabel: Temuan, Kategori, Pemilik (jabatan di baris kedua, kecil), Tenggat, Status. Kolom "Jabatan
  pemilik" dan "Asal gap" disembunyikan (asal tetap di formulir).
- Formulir tambah/ubah/setujui dan panel Tindak lanjut tampil sebagai panel samping kanan tabel bila lebar konten
  ≥ 880 px (container query pada pembungkus, bukan viewport; panel 340–420 px; muat di laptop 1280 px dengan menu samping), bertumpuk seperti sekarang bila
  lebih sempit. Urutan DOM tetap sama dengan tampilan lama (formulir, tabel, Tindak lanjut); posisi kolom hanya
  diatur grid, tanpa `display: contents` atau `order`, supaya urutan baca dan fokus tidak berubah saat flag mati.
  Saringan tanpa baris memakai teks kosong tabel "Tidak ada tindakan untuk saringan ini." (satu pesan saja). Bila keduanya terbuka, keduanya bertumpuk di kolom panel. Isian formulir satu
  kolom di panel. Perilaku, validasi, fokus, dan `?ubah`/`?tindak` tidak berubah.
- Kartu "Verifikasi AI" → `<details>` dengan `<summary id="ina-verifikasi-ai">Verifikasi AI (n)</summary>`,
  tanpa paragraf penjelas. Isi tabel dan empty state sama. `toVerification`: set `details.open = true`, gulir,
  lalu fokus ke `<summary>`. Pemilik tanpa rute `ina-verifikasi` tidak mendapat tautan (sama seperti sekarang).
- Kartu "Akses atasan" → `<details>` "Akses atasan", paragraf diganti "Setiap perubahan tercatat di log audit."

### 3.3 Tinjau hasil AI (`screens/b7-tinjauan/AntreanView.vue`)

- H1 "Tinjau hasil AI", subjudul "Temuan tampil ke atasan dan karyawan setelah Anda setujui." (menjaga klausul
  privasi). Tab "Menunggu (n)" dan "Ditinjau (n)".
- Daftar–detail: kiri daftar tombol (nama karyawan, judul temuan dipotong satu baris, chip kategori dan
  keyakinan tanpa persen), `aria-current` pada yang dipilih; kanan detail butir terpilih. Butir pertama terpilih
  saat dimuat. Lebar < 960 px: bertumpuk (daftar lalu detail).
- Detail: judul (`h2`, `tabindex=-1`), nama, chip kategori, chip keyakinan berupa kategori lewat helper baru
  `confidenceLevel()` (`api/lna.ts`, tanpa persen), toggletip "Arti keyakinan": "AI menilai dua kali. Skor
  kesepakatan n%." (tanpa skor bila `confidence` null); chip "Dua penilaian AI berbeda" bila
  `scoringAgreement === false`; `<details>` "Lihat bukti" berisi rincian, kompetensi/target, versi AI, catatan.
  "Lihat bukti" terbuka otomatis bila keyakinan rendah/tidak diketahui atau `scoringAgreement === false`. Tombol Setujui (primer), Ubah, Tolak (teks). Formulir ubah/tolak tampil di panel detail, sama seperti
  sekarang.
- Setelah keputusan: pesan status (`role="status"`) "Disetujui. Kini tampil ke atasan dan karyawan." (setujui
  dan ubah) / "Ditolak. Tidak ditampilkan." Lalu muat ulang; butir pada indeks yang sama terpilih (atau sebelumnya
  bila tadi terakhir), fokus pindah ke judul detail, bukan ke tombol. Tombol tetap nonaktif (`busy`) sampai detail
  baru dirender, supaya klik ganda tidak menyetujui butir kedua. Tidak ada "Urungkan": API tidak punya pembatalan
  keputusan (penyimpangan dari prototipe, disengaja).
- Tab Ditinjau: detail menampilkan status, peninjau, waktu, dan "Lihat bukti"; tanpa tombol.
- Kosong: "Semua beres." (Menunggu) / "Belum ada temuan yang ditinjau." (Ditinjau).

### 3.4 Career & Promotion (`screens/b16-cp/CareerPromotionView.vue`)

- Subjudul: "Kesiapan naik jenjang tim Anda." (peran `supervisor`) / "Kesiapan naik jenjang seluruh divisi."
  (lainnya). Sumber sama dengan `scopeText` sekarang (`session.user.role`), karena cakupan data API juga dari
  peran utama.
- Kotak kuning syarat promosi diganti toggletip "Syarat promosi" di samping H1: "Lulus program jenjang berikutnya
  dan kinerja minimal n%. Keputusan akhir di HR."
- Tab Karyawan per divisi: kartu KPI diganti tag saring pilih-satu yang bekerja bersama pilihan divisi; angka tag
  dihitung setelah saringan divisi: Semua; Memenuhi syarat (`status eligible`); Menunggu keputusan (`eligible` dan
  `decisionState` bukan `approved`/`hold`, sama dengan rumus API `awaitingDecision`); Belum memenuhi kompetensi
  jabatan (`below_current`). Bila karyawan terpilih tersaring keluar, karyawan pertama yang tampil dipilih.
  Paragraf bawah kartu Bukti diganti "AI tidak merekomendasikan keputusan." Angka jumlah divisi tidak diganti
  (terlihat di pilihan divisi).
- Tab Jalur jenjang: catatan info dipendekkan "Jalur jabatan {nama}."; kartu "Cara kerja kenaikan jabatan" →
  `<details>`.
- Tab Keputusan promosi: catatan info (`decNote`) dihapus. Tombol aksi baris membuka dialog konfirmasi (`UiDialog`):
  judul "Rekomendasikan {nama} ke HR?" / "Tunda {nama}?" / "Setujui promosi {nama}?". Kalimat: tahap atasan
  "Keputusan akhir di HR. Tercatat di log audit."; tahap HR "Tercatat di log audit." Isian "Catatan (opsional)",
  tombol aksi dan Batal. Gagal API: galat tampil di dalam dialog (`UiErrorSummary`), dialog tetap terbuka. Sibuk:
  tombol nonaktif. Sukses: dialog tertutup, pesan `done` tampil dan menerima fokus (`tabindex=-1`), karena tombol
  pembuka bisa hilang setelah muat ulang. Batal mengosongkan catatan. `<details>` "Tambah catatan" per baris dihapus
  (catatan pindah ke dialog). Catatan audit bawah tabel:
  "Setiap keputusan tercatat di log audit."

## 4. Komponen baru

- `UiToggletip` props `label` (nama aksesibel tombol), `icon` (`info` bawaan, `group` untuk INA), slot isi.
  Tombol ikon `aria-expanded`; isi `role="tooltip"` tepat setelah tombol, dirender saat terbuka, tanpa live region; Esc dan klik di luar menutup.
- `UiFilterTags` props `items: { key: string; label: string; count: number }[]`, `label` (nama grup), `v-model`
  (kunci aktif). Angka selalu tampil.
- Struktur kode: cabang `v-if` di SFC yang sama memakai logika yang sudah ada (bukan komponen terpisah), supaya
  `?ubah`, `hiddenChecked`, dan fokus tetap satu jalur. Bagian lama yang dibungkus tidak diubah isinya.

## 5. Aksesibilitas (modern-web-guidance)

- Toggletip: `<button aria-expanded>` dengan label teks; isi `role="tooltip"` tepat setelah tombol, dirender saat terbuka, tanpa live region;
  Esc menutup dan fokus tetap di tombol (`tooltip`).
- Tag saring: `<button aria-pressed>` dalam `role="group"` berlabel.
- Bagian tersembunyi: `<details>`/`<summary>` bawaan (`search-hidden-content`); toggle analitik dashboard memakai
  tombol `aria-expanded` + `hidden` karena isinya grid komponen.
- Dialog: `UiDialog` yang sudah ada (`<dialog>` modal, fokus kembali ke pembuka).

## 6. Test

E2E baru `apps/web/e2e/ui-ringkas.spec.ts` dengan flag `ui.ringkas` menyala (API mock seperti spec yang ada):

1. Dashboard: H1 Perlu tindakan, chip jenis per baris, analitik tertutup lalu terbuka, kosong "Semua beres".
   Tampilan atasan: KPI tim tampil di atas daftar.
2. Improvement Needs (HR): tanpa kartu KPI dan tanpa kotak Akses; toggletip; tag Terlambat menyaring; `?ubah` ke baris tersaring kembali ke Semua; klik baris membuka formulir di panel samping; Verifikasi AI
   dan Akses atasan dalam `<details>`; level `summary` tetap kartu KPI.
3. Tinjau hasil AI: daftar–detail, pilih butir kedua, Setujui memanggil API, butir berikutnya terpilih dan fokus di
   judul detail; bukti terbuka otomatis untuk keyakinan rendah.
4. Career & Promotion (atasan): toggletip syarat; tag Memenuhi syarat; Rekomendasikan membuka dialog dan mengirim
   catatan; galat API tampil di dialog.
5. Flag mati: keempat layar menampilkan versi lama (cukup oleh spec yang ada, yang tidak menyalakan flag).

Unit API baru `apps/api/tests/unit/ui-ringkas-flag.test.js`: `ui.ringkas` terdaftar, default mati, dan tidak ada di
flag demo. Mock e2e: pakai `loginSebagai`/`semuaModulDengan` dari `e2e/support/sesi.ts`; mock API layar ditulis lokal
di spec baru seperti spec yang ada.

## 7. Risiko dan asumsi

- [⏳ DITERIMA] Panduan UAT dan screenshot memakai versi lama; tidak berubah selama flag mati. Menyalakan flag di
  staging butuh panduan baru (di luar paket ini).
- [⚠️ BELUM TERVERIFIKASI] Penurunan beban baca diukur lewat uji 5 detik dengan tester (Claude Doc, Usulan langkah).
- Tidak ada perubahan API selain konstanta flag, jadi tidak ada migrasi.
- Branch `claude/project-thread-nfpty6` dan tanpa nomor ELITMEN: mengikuti aturan 1 brief bangun penuh (branch thread,
  base scbrmb), bukan konvensi `feat/ewi-ELITMEN-xxx` di CLAUDE.md.

## Triase review egm (spek)

Desain (11 temuan) dan kesiapan implementasi (11 temuan), 14 Des. Semua diperbaiki di spek ini kecuali:
- Tolak: komponen template terpisah per layar (desain #8). Alasan: dua salinan logika `?ubah`/fokus lebih berisiko
  daripada cabang `v-if` pada logika yang sama; risiko ditutup oleh e2e flag menyala dan spec lama (flag mati).
- Tunda: panel flag di web (kesiapan #1), daftar kerja per objek di Dashboard (desain #1). Keduanya butuh API baru.

## Triase code review (mattpocock-skills:code-review, 14 Des)

Standards (CLAUDE.md + baseline smell) dan Spec, diff `origin/claude/project-thread-scbrmb...HEAD`.
- Diperbaiki test-first atau dengan test tambahan:
  - INA flag mati: urutan DOM formulir, tabel, Tindak lanjut dipulihkan (sebelumnya hanya urutan visual lewat `order`).
  - INA: dua pesan kosong saat saringan kosong, kini satu (`empty-text`).
  - Tinjau: setelah butir terakhir diputuskan, fokus ke H1 (sebelumnya jatuh ke `<body>`).
  - Career & Promotion: saringan tanpa orang mengosongkan pilihan (sebelumnya bukti orang tersaring tetap tampil).
  - Dashboard: tim kehilangan akses Status modul dan Pareto; pesan Pareto kosong hilang; dua cara menyembunyikan analitik.
  - e2e: klik baris INA membuka formulir di kolom kanan (cek posisi), Atasan membuka analitik, fokus butir terakhir.
- Tolak: konvensi branch/tiket `feat/ewi-ELITMEN-xxx` (branch thread ditetapkan harness; dicatat di §7);
  salinan markup analitik/formulir lama (keputusan triase egm: cabang `v-if`, bukan template terpisah).
- Tunda (setelah uji ulang 15 Des): `UiFilterTags` generik (`generic="K extends string"`) untuk membuang cast;
  satu peta teks per layar; `confidenceLevel` menyatu dengan `confidenceLabel`; ganti nama `decideD`/`.b7-d-*`;
  `STATUS_RULE.awaiting` duplikasi rumus API; `pick()` menutup formulir tanpa konfirmasi isian.
- Reviewer Andrian wajib: `core/flags` dan komponen bersama `ui/` (CLAUDE.md aturan 7).

## 8. Daftar perubahan

- [x] `apps/api/src/core/flags/index.js`: `UI_RINGKAS`
- [x] `apps/web/src/ui/UiToggletip.vue` + ekspor `ui/index.ts`
- [x] `apps/web/src/ui/UiFilterTags.vue` + ekspor
- [x] `apps/web/src/api/lna.ts`: `confidenceLevel()`
- [x] `apps/api/tests/unit/ui-ringkas-flag.test.js`
- [x] DashboardView, ImprovementNeedsView, AntreanView, CareerPromotionView
- [x] `apps/web/e2e/ui-ringkas.spec.ts`
