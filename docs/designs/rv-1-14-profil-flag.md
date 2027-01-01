# RV-1.14 Profil flag tahap ukur dan profil uji ulang

Paket RV-1.14 dari rencana perbaikan review 24 Des (`rencana-perbaikan-25des/paket-kerja.md` di folder proyek). Ukuran S,
satu reviewer, tanda "Wajib kandidat". Base PR: `claude/project-thread-e9ajwy` (PR #89), atas arahan koordinator karena
kandidat dibangun dari PR #89; diarahkan ulang ke `scbrmb` setelah #89 masuk. Bergantung pada RV-1.1 dan RV-1.2 (aturan 4),
jadi PR tetap draf sampai keduanya selesai.

Istilah: **skrip UAT** = 9 fungsi uji ulang 15 Des (1 impor, 2 dashboard dan papan gap, 3 penugasan wawancara, 4 wawancara,
5 tinjauan HR, 6 Improvement Needs, 7 belajar di EliteMentor, 8 promosi, 9 Asisten). **Fable** = review independen 24 Des
(`review-independen-24des/fable/` di folder proyek). Kode temuan (P0-7, C-8, …) merujuk `daftar-induk-temuan.md`.

## 1. Tujuan

Flag yang menyala di tiap lingkungan tertulis di repo dan bisa dibandingkan dengan database. Saat ini nilai flag hanya
ada di database tiap tenant, di `scripts/demo-flags.js` (tenant demo), dan di `scripts/seed-uat-kosong.js` (regresi).
Tidak ada yang mencatat alasan dan pemilik tiap nilai (temuan H-09, I-20), dan organisasi pilot menyalakan 30 flag
termasuk fitur di luar skrip (P0-7, U8-5, OD-3.6).

## 2. Lingkup

1. Dua berkas profil di repo: `apps/api/src/core/flags/profiles/tahap-ukur.json` dan `uji-ulang.json`. Tiap flag yang
   dikenal (`FLAGS` di `src/core/flags/index.js`) punya nilai, alasan, dan pemilik.
2. Modul `src/core/flags/profiles.js`: memuat profil (uji ulang = turunan tahap ukur), memvalidasi, membandingkan
   dengan isi database, dan menerapkan profil dalam satu transaksi dengan jejak audit.
3. Skrip operator `scripts/flag-profile.js` dengan dua perintah, `bandingkan` dan `terapkan`.
4. `ina.ai_verification` dan `voice.realtime` mati di kedua profil. Validator menolak profil yang menyalakannya.
5. Layar bukti promosi (`GET /api/dna/career/employees/:userId/evidence`) tidak memuat hasil wawancara ulang LIM selama
   teks persetujuan wawancara ulang yang disetujui karyawan melarang pemakaian untuk keputusan promosi.
6. Test e2e: dengan nilai profil tahap ukur, layar lama (Beranda lama, halaman POC `/m/dna`, pengelolaan TNA lama tanpa
   papan) tidak muncul, dan menu tidak memuat fitur di luar skrip.

Di luar lingkup: menandai langkah UAT `ina.ai_verification` "tidak diuji" (thread panduan, RV-1.25; dicatat di PR),
menerapkan profil ke staging (thread infra, RV-1.24), mengganti seed regresi `seed-uat-kosong.js`
dengan profil uji ulang (mengubah kasus regresi CCA, LIM, dan suara; diusulkan di RV-1.2), lingkup tertulis yang
disetujui Pak Eji (RV-2.1), dan menyalakan fungsi 6 sampai 9 satu per satu (RV-3.42).

## 3. Isi profil

**Profil tahap ukur** menyalakan sebelas flag usulan Fable (laporan review independen 24 Des, bagian lingkup tahap ukur):
`admin.tenant`, `auth.multi_role`, `dashboard.main`, `learner.home`, `module.dna`, `dna.development`,
`dna.dacum_package`, `module.tna`, `tna.gap_board`, `tna.interview_assignment`, `tna.interview_summary`.
Semua flag lain bernilai mati dengan alasan tertulis. Tinjauan HR (fungsi 5) berjalan lewat antrean lama karena
`tna.review_workspace` mati, sesuai usulan Fable ("layar tinjauan per gap, tombol solusi, dan rencana belajar mati").

**Profil uji ulang** = tahap ukur ditambah 19 flag:

| Fungsi | Flag yang ditambah |
| --- | --- |
| 5 lengkap, prasyarat 6 (serah temuan ke Improvement Needs ada di tinjauan versi baru) | `tna.review_workspace`, `tna.review_per_employee`, `tna.catalog_fallback`, `module.li` |
| 6 Improvement Needs | `module.ina`, `ina.dashboard`, `ina.workflow`, `ina.evidence_file`, `ina.impact_interview` |
| 7 Belajar di EliteMentor | `em.lti`, `module.ld` |
| 8 Promosi | `promotion.recommendation` |
| 9 Asisten AI | `assistant` |
| UAT ketiga (31 Des) | `dna.pareto`, `dna.certifications`, `tna.finding_basis`, `ui.alur_modul`, `dashboard.people_first`, `uji.menu_terkunci` |

Hasilnya 30 flag menyala. 24 di antaranya dari 30 flag organisasi pilot dikurangi `module.cca`, `cca.interview`, `module.lim`,
`lim.reinterview` (di luar skrip), `ina.ai_verification` (I-01), dan `voice.realtime` (LEG-11, P0-2). Enam sisanya flag baru
untuk UAT ketiga, dengan spek masing-masing di folder ini.

- [⚠️ TERBUKTI SEBAGIAN] Sebelas flag cukup untuk langkah fungsi 1 sampai 5. Fable sendiri menulis daftar ini usulan
  awal yang dicoba pada kandidat. Thread review mengujinya pada 29 Des di stack lokal dengan AI stub (gabungan sebelas PR):
  UAT-1a sampai UAT-4 dan persetujuan temuan di antrean lama lulus dengan sebelas flag saja. Bukti di stack uji RV-1.2
  (bukti selesai paket) masih menunggu.
- Batasan: dengan `module.li` mati, Paket DACUM yang memuat lembar Modul ditolak seluruhnya ("Library modul butuh modul
  Learning Intervention", `modules/dacum/package.js`). Di tahap ukur, unggah Paket DACUM tanpa lembar Modul. Kode impor
  tidak diubah di paket ini karena itu keputusan produk.
- [⚠️ BELUM TERVERIFIKASI] `module.li` dan `module.ld` di profil uji ulang. Menu HR dan Admin kedua modul itu terkunci
  (`uji.menu_terkunci`), tetapi `module.li` dibutuhkan Rencana belajar (fungsi 7), pembuatan rencana, penugasan modul
  Pareto, dan daftar modul untuk mencocokkan course, dan `module.ld` mengubah jalur skor EliteMentor
  (`modules/lti/index.js`, skor ke Learning Delivery dulu). Uji ulang 15 Des tervalidasi dengan keduanya menyala, jadi
  profil memakai nilai itu sampai stack uji membuktikan sebaliknya.

## 4. Format berkas profil

```json
{
  "nama": "tahap-ukur",
  "keterangan": "…",
  "flag": {
    "module.dna": { "nilai": true, "alasan": "Fungsi 1: Paket DACUM dan kamus", "pemilik": "Pak Eji" }
  }
}
```

Profil turunan memakai `"turunan": "tahap-ukur"` dan hanya mendaftar flag yang nilainya berbeda; alasan dan pemilik flag
itu wajib ditulis ulang. Pemilik adalah orang yang berwenang mengubah nilai: "Pak Eji" untuk lingkup produk, "Andrian"
untuk flag teknis atau yang belum dipakai.

## 5. Aturan validasi (`validateProfile`)

Profil yang sudah diturunkan ditolak bila:

1. ada flag yang tidak dikenal, atau flag yang dikenal tidak tercantum;
2. `nilai` bukan boolean, atau `alasan` atau `pemilik` kosong;
3. flag di `WAJIB_MATI` (`ina.ai_verification`, `voice.realtime`) menyala;
4. flag menyala tetapi prasyaratnya mati. `PRASYARAT` adalah daftar **minimal** dari komentar `FLAGS` dan router yang
   memasangnya, bukan daftar lengkap semua ketergantungan: flag `dna.*` dan `promotion.recommendation` (router `/dna/career`,
   `modules/dna/index.js`) butuh `module.dna`; `dna.dacum_package`, `dna.interview`, dan `dna.pareto` butuh `dna.development`;
   `dna.dacum_agent` butuh `dna.dacum_package`; flag `tna.*` butuh `module.tna`; `tna.review_per_employee` butuh
   `tna.review_workspace`; `ina.dashboard` butuh `module.ina`; `ina.ai_verification` dan `ina.workflow` butuh
   `ina.dashboard`; `ina.impact_interview` dan `ina.evidence_file` butuh `ina.workflow`; `cca.interview` butuh
   `module.cca`; `lim.reinterview` butuh `module.lim`; `tna.new_module_options` butuh `tna.catalog_fallback` dan
   `module.li`; `dashboard.people_first` butuh `dashboard.main`. Syarat di luar flag tidak divalidasi di profil:
   `ina.evidence_file` dan `dna.certifications` butuh `EWI_UPLOAD_DIR` (skrip memberi peringatan bila env itu kosong), dan
   modul butuh entitlement (bagian 6).

Test unit memastikan kedua profil di repo lolos validasi, sehingga flag baru yang ditambah ke `FLAGS` tanpa dicatat di
profil membuat `npm test` merah.

## 6. Perbandingan dan penerapan

`compareProfile(profile, { tenantFlags, killSwitches, products })` mengembalikan satu baris per flag dikenal:
`{ key, profil, tenant, killSwitch, efektif, sama }`. Baris `feature_flags` yang belum ada dibaca sebagai mati
(`tenant: false`, sama dengan `createFlagService`). `sama` membandingkan nilai efektif (tenant menyala dan kill switch
tidak aktif) dengan profil, jadi kill switch yang mematikan flag yang menyala di profil membuat `bandingkan` keluar 1:
fitur itu memang tidak tersedia, dan operator perlu tahu. Selain itu laporan memuat:

- `tidakDikenal`: kunci di database yang tidak ada di `FLAGS` (hanya dilaporkan, tidak dihapus);
- `tanpaHakAkses`: flag `module.<x>` yang menyala di profil tetapi entitlement tenant tidak membuka submodul `x` (aturan
  `submodulesFor` di `core/entitlement`, dipakai bersama layanan entitlement: `full_suite` membuka semua, `li`/`ld`/`lim`
  hanya lewat `full_suite`).
- `beda`: baris yang `sama: false`; `sesuai` = `beda` dan `tanpaHakAkses` kosong. `tidakDikenal` tidak memengaruhi
  `sesuai`. Skrip `bandingkan` keluar 0 bila sesuai, 1 bila tidak, 2 bila galat; keluaran JSON ditambah `slug` dan
  `peringatan` (env).

`applyProfile(db, { tenantId, profile, dryRun, operator, via })` dalam satu transaksi: mengunci baris tenant
(`SELECT … FOR UPDATE`) supaya tidak balapan dengan saklar konsol, lalu menulis hanya flag yang nilai tenantnya (baris
kosong = mati) berbeda dari profil. Baris kosong untuk flag yang mati di profil tidak ditulis, jadi `terapkan --periksa`
dan `bandingkan` selalu sepakat. Bila ada perubahan, satu baris `audit_logs` (action `update`, resource
`tenant.flag_profile`, `user_id` kosong) berisi profil, operator, `via`, dan daftar `{ key, dari, ke }`. Tanpa perubahan
tidak ada audit. `dryRun` menjalankan semuanya lalu `ROLLBACK`. Kill switch dan entitlement tidak diubah; sesudah
`terapkan`, skrip mencetak `tanpaHakAkses` dan peringatan env yang sama dengan `bandingkan`.

[⏳ DITERIMA] Kunci `FOR UPDATE` hanya mencegah dua penerapan profil tumpang tindih; saklar konsol Admin Platform tidak
mengambil kunci itu. Thread infra menerapkan profil di jendela tanpa perubahan konsol, lalu `bandingkan` memastikan hasilnya.

Skrip:

```
node scripts/flag-profile.js bandingkan <profil> <slug-tenant> [--json]   # keluar 1 bila ada yang berbeda
node scripts/flag-profile.js terapkan <profil> <slug-tenant> --periksa
node scripts/flag-profile.js terapkan <profil> <slug-tenant> --oleh "<nama operator>" --konfirmasi <slug-tenant>
```

`terapkan` tanpa `--periksa` wajib `--oleh` (dicatat di audit) dan `--konfirmasi` yang sama dengan slug, supaya profil tidak
salah diterapkan ke tenant `demo` atau `uat` (menulis `false` mematikan seed regresinya).

Memakai env yang sama dengan API (`DATABASE_URL`, `DB_SCHEMA`) dan koneksi `withOnboardingClient`. Keluaran `bandingkan`
yang dilampirkan di catatan rilis adalah bukti selesai paket.

## 7. Hasil wawancara ulang LIM di layar bukti promosi

Teks persetujuan wawancara ulang (`lim-consent-id-v1.0`, dan `lim-v1.x` di katalog sejak RV-1.4) menulis
hasilnya "tidak dipakai untuk sanksi atau keputusan promosi", tetapi `career-routes.js` menampilkan verdict wawancara
ulang terbaru ke HR di bukti promosi (C-8, LEG-3, DK-15).

Perubahan: `core/consent` mendapat daftar `PROMOTION_USE_CONSENT_VERSIONS` (kode teks persetujuan yang mengizinkan
pemakaian untuk promosi) dan fungsi `consentPermitsPromotionUse(submodule, version)` (true bila kodenya ada di daftar). Untuk `lim`
daftarnya kosong. `career-routes.js` memanggilnya lewat objek modul (`consent.consentPermitsPromotionUse`) supaya test
integrasi bisa menimpanya dengan `jest.spyOn`. `latestReinterviewScores` ikut mengembalikan `consentVersion` sesi, dan
`reinterviewOf` mengembalikan `null` bila kode itu tidak ada di daftar. Layar tetap menampilkan baris yang sama
("Belum ada"), jadi tampilan mockup tidak berubah. Bila teks final mengizinkannya (RV-2.3, RV-3.21), kodenya
didaftarkan satu per satu, satu untuk setiap kalimat lokasi AI, misalnya `lim-v2.1` dan `lim-v2.2`.

Di kedua profil `module.lim` dan `lim.reinterview` mati, jadi perbaikan ini berdampak pada tenant di luar profil (seed
demo, regresi, dan tenant yang flag-nya dinyalakan manual). Tetap dikerjakan karena janji teks persetujuan berlaku di
mana pun hasil itu tampil.

**Pengecualian flag.** Perubahan ini menepati teks persetujuan yang sudah disetujui karyawan (privasi), jadi selalu aktif
tanpa flag baru (aturan 10). Perlu persetujuan Andrian di PR.

Sesi wawancara ulang terbaru yang dipakai. Bila sesi terbaru disetujui dengan teks yang melarang, hasilnya tidak tampil
walau sesi lama memakai teks yang mengizinkan. Ini sengaja: hasil terbaru yang tidak boleh dipakai tidak diganti hasil
lama tanpa sepengetahuan HR.

## 8. Layar lama saat flag desain baru menyala (F-11 sebagian)

Test e2e `apps/web/e2e/profil-flag.spec.ts` membaca nilai flag langsung dari berkas profil (bukan salinan) dan mengirim
**semua** flag di `/me/access`, dengan `submodules` diturunkan dari flag `module.*` yang menyala dan `products`
`['full_suite']`. API di-mock, jadi test ini membuktikan gerbang web saja; gerbang API dibuktikan stack uji RV-1.2. Test
masuk sebagai HR dan karyawan dengan profil tahap ukur, lalu memeriksa: HR mendarat di Dashboard utama, bukan Beranda lama; `/dna`
membuka layar Developmental Needs, bukan halaman POC; `/tna` menampilkan papan gap; menu tidak memuat Improvement Needs,
Career & Promotion, Core Competencies, atau Learning Impact Measurement; tombol Asisten di shell (`b17-asisten/ShellExtra.vue`,
bukan item menu) tidak ada; karyawan membuka Hasil saya tanpa menu wawancara visi & nilai, wawancara ulang, atau wawancara
pengembangan. Ditambah: profil tahap ukur menyalakan tepat 11 flag (kelengkapan daftarnya dijaga test unit, bagian 9), dan
dengan profil uji ulang HR melihat Improvement Needs, Career & Promotion, dan Asisten, sedangkan Core Competencies dan LIM
tampil terkunci dan tidak bisa dibuka (`ui.alur_modul`). Pensiun layar lama sendiri ada di RV-3.38.

## 9. Test yang ditulis

- Unit `tests/unit/flag-profiles.test.js`: kedua profil lolos validasi; himpunan menyala tahap ukur sama persis dengan
  sebelas flag; uji ulang = tahap ukur + 19 flag; `ina.ai_verification` dan `voice.realtime` mati di keduanya; validator
  menolak flag tak dikenal, flag hilang, nilai bukan boolean, alasan kosong, flag wajib mati yang menyala, dan prasyarat
  mati; `compareProfile` menandai beda, kill switch, kunci tak dikenal, modul tanpa hak akses, dan aturan li/ld/lim
  hanya lewat `full_suite`.
- Integrasi `tests/integration/flag-profile.test.js` (Postgres): `--periksa` tidak menyimpan; `applyProfile` membuat
  tenant sama dengan profil, menulis audit sekali, dan aman diulang tanpa audit baru; perbandingan dari database lalu sama;
  tenant tanpa `full_suite` dilaporkan di `tanpaHakAkses`; tenant lain tidak tersentuh.
- Unit skrip: `terapkan` tanpa `--oleh` atau dengan `--konfirmasi` yang beda ditolak sebelum menyentuh database; opsi
  bernilai tanpa nilai (`--oleh --periksa`) ditolak.
- Integrasi `tests/integration/dna-career.test.js`: test lama diubah, verdict LIM tidak tampil untuk sesi dengan versi
  persetujuan yang melarang, dan tampil bila versinya ada di daftar izin (daftar ditimpa di test).
- E2E `profil-flag.spec.ts` seperti bagian 8.

## 10. Daftar perubahan

- [x] `CONTEXT.md`: istilah Profil flag, Profil tahap ukur, Profil uji ulang
- [x] `apps/api/src/core/flags/profiles/tahap-ukur.json`, `uji-ulang.json`
- [x] `apps/api/src/core/flags/profiles.js`
- [x] `apps/api/src/core/entitlement/index.js`: `submodulesFor` dipakai bersama (review diff)
- [x] `apps/api/scripts/flag-profile.js`
- [x] `apps/api/src/core/consent/index.js`: `PROMOTION_USE_CONSENT_VERSIONS`, `consentPermitsPromotionUse`
- [x] `apps/api/src/db/lim-stores.js`: `consentVersion` di `latestReinterviewScores`
- [x] `apps/api/src/modules/dna/career-routes.js`: gerbang persetujuan di `reinterviewOf`
- [x] Test unit, integrasi, dan e2e di bagian 9

## 11. Temuan yang ditutup

P0-7 (sebagian), U8-5, C-8 (sebagian), C-22 (sebagian), F-11 (sebagian), H-09 (sebagian), I-01 (sebagian), I-20
(sebagian), LEG-3 (sebagian), LEG-5 (sebagian), LEG-11 (sebagian), SPK-5 (sebagian), OC-1.5 (sebagian), DK-7 (sebagian),
DK-15 (sebagian), LK-6 (sebagian), OD-3.6.

Memakai saran bawaan KP-6 (A, dua tahap). KP-1 (b) dijawab Andrian 25 Des 13.12 WIB: paket kode mulai sebagai draft PR.

## 12. Triase review spek egm (25 Des)

Dua reviewer ikan mas (egm-design: zoom out + kritik desain; egm-implementation-readiness: pemahaman + siap implementasi).

| Temuan | Keputusan |
| --- | --- |
| Baris flag kosong: `bandingkan` dan `terapkan` bisa tidak sepakat | Perbaiki: baris kosong = mati di keduanya, `false` hanya ditulis bila baris berisi `true` (bagian 6) |
| `promotion.recommendation` butuh `module.dna`; `tna.catalog_fallback` tidak hanya di tinjauan versi baru | Perbaiki: prasyarat dikoreksi dan disebut daftar minimal (bagian 5) |
| Entitlement diabaikan, `bandingkan` bisa lolos padahal modul tertutup | Perbaiki: `tanpaHakAkses`, keluar 1 (bagian 6) |
| Mekanisme timpa daftar izin di test tidak ada | Perbaiki: panggilan lewat objek modul + `jest.spyOn` (bagian 7) |
| Asisten bukan item menu, cek e2e kosong | Perbaiki: cek tombol `ShellExtra` (bagian 8) |
| Setup e2e (submodules, products, semua flag) belum ditetapkan | Perbaiki (bagian 8) |
| Perilaku kill switch | Perbaiki: ditulis eksplisit, keluar 1 (bagian 6) |
| Referensi tanpa penjelasan (Fable, fungsi, temuan) | Perbaiki: paragraf istilah di atas |
| Langkah UAT `ina.ai_verification` "tidak diuji" hilang | Perbaiki: diserahkan ke thread panduan RV-1.25, dicatat di lingkup dan PR |
| Base PR menyalahi aturan 5 | Tolak dengan alasan: base `e9ajwy` diminta koordinator; diarahkan ulang ke `scbrmb` setelah #89 masuk |
| Audit tanpa identitas operator; tanpa pengaman salah sasaran; balapan dengan konsol | Perbaiki: `--oleh`, `--konfirmasi`, `FOR UPDATE` (bagian 6) |
| Klaim "30 flag organisasi pilot" tidak bisa dicek dari repo | Diterima: angka dari laporan Fable bagian 12 dan sama dengan `seed-uat-kosong.js` FLAGS |
| Prasyarat `ina.ai_verification` tidak pernah teruji (wajib mati) | Tolak: tetap dicatat agar benar bila aturan wajib mati dicabut |

## 13. Triase review diff (25 Des)

`mattpocock-skills:code-review` dengan dua sub-agent egm (Standards: egm-codebase-details; Spec: egm-implementation-readiness).

| Temuan | Keputusan |
| --- | --- |
| `--oleh --periksa` menelan `--periksa` lalu bisa menyimpan | Perbaiki: opsi bernilai tanpa nilai ditolak (test merah lalu hijau) |
| Kode keluar 2 tidak terdokumentasi | Perbaiki: kepala skrip dan bagian 6 |
| `terapkan` menyalakan modul tanpa entitlement tanpa memberi tahu | Perbaiki: laporan hak akses dan peringatan env dicetak sesudah `terapkan` |
| Aturan entitlement disalin di `profiles.js` | Perbaiki: `submodulesFor` diekspor dari `core/entitlement` |
| Kode mati di `prasyarat` | Perbaiki |
| Tidak ada test penolakan `ina.ai_verification` | Perbaiki |
| Cek papan gap di e2e terlalu longgar | Perbaiki: tab Ringkasan, tanpa `tna-findings`, ada tautan Kelola TNA |
| Arti "sesuai" di `CONTEXT.md` beda dengan kode | Perbaiki |
| Drift spek (bagian 6, 8, 9, 10) | Perbaiki di spek ini |
| Balapan dengan saklar konsol | Diterima (⏳, bagian 6) |
| SQL upsert flag, query entitlement aktif, dan `KNOWN` disalin dari onboarding | Tunda: refaktor bersama onboarding di luar paket S; diusulkan lewat `/mattpocock-skills:to-tickets` |
| `PRASYARAT_KHUSUS` mengulang komentar `FLAGS` | Tunda: memindahkan ketergantungan ke definisi flag menyentuh `core/flags` bersama (I-20, RV-6.4) |
| Peta `PROMOTION_USE_CONSENT_VERSIONS` per submodul dengan satu kunci | Tolak: bentuknya sama dengan `CONSENT_VERSIONS`, dan teks persetujuan lain (TNA, CCA) menjanjikan hal yang sama |

## 14. Gerbang Rencana belajar di tahap ukur (PR96-1, 29 Des)

Review draft PR #96 menemukan bahwa profil tahap ukur mematikan `module.li` dengan alasan "Rencana belajar dan tombol solusi mati", tetapi tidak ada kode yang membaca flag itu untuk Rencana belajar. Layar dan API rencana belajar hanya memeriksa `learner.home` dan modul TNA, jadi di tahap ukur rencana tetap tampil. Pemilik menyetujui agar layar-layar itu dimatikan di tahap ukur (29 Des 10.40 WIB, diteruskan lewat thread review).

### 14.1 Keputusan

- Gerbang memakai flag yang sudah ada, `module.li`. Tidak ada flag baru. Rencana belajar adalah keluaran Learning Intervention, dan flag ini sudah dipakai menu HR (Permintaan & pengembangan) serta Admin (Library, Program & Course).
- Yang diperiksa hanya flag, bukan entitlement Learning Intervention. Ini saran thread review, bukan keputusan pemilik, dan masih dinilai saat review PR karena menyimpang dari aturan 3 `CLAUDE.md` (entitlement + flag). Alasannya: TNA bisa dijual terpisah, jadi organisasi dengan entitlement `tna` saja tetap bisa memakai rencana belajar selama `module.li` menyala. Kill switch `module.li` ikut berlaku karena nilai efektif flag sudah memperhitungkannya.
- Data lama tidak dihapus. Gerbang hanya menyembunyikan dan menolak; begitu flag menyala lagi, rencana yang ada tampil kembali.
- Profil uji ulang menyalakan `module.li`, jadi tidak ada yang berubah di sana.

### 14.2 Yang digerbang (flag `module.li` mati)

API (403 `FEATURE_DISABLED`):
- `GET /api/my/learning-plan`
- `POST /api/my/elitementor/launch`
- `POST /api/tna/findings/:id/plan` (pembuatan rencana dari temuan)
- `POST /api/tna/training-requests` (juga membuat item rencana; `tna.training_request` diperiksa lebih dulu, jadi pesan lamanya tetap). Tombol "Minta training" di Kelola TNA ikut tersembunyi.
- `GET /api/tna/plan-items` (daftar rencana; satu-satunya pemakai di web adalah Kelola TNA)
- `GET /api/my/results` tetap 200, tetapi `plan` bernilai `null`
- Menu dari API (`core/rbac/menu.js`): butir karyawan "Rencana belajar" nonaktif

Asisten: fakta `rencanaSaya` (karyawan), `rencanaTim` (atasan), dan `rencana` (HR) memakai flag `module.li`, jadi tidak dibangun saat flag mati.

Web:
- Rute `/li` dan `/my/contoh-rekomendasi` memakai `flags: ['learner.home', 'module.li']`. Menu karyawan mengikuti gerbang rute (`routeOpen`), jadi "Rencana belajar" ikut hilang; rute yang tertutup kembali ke Hasil saya.
- Kartu rencana di Hasil saya tampil hanya bila `plan` ada dan rute `li` terbuka.
- Kelola TNA: tombol "Buat training plan", bagian "Training plan", dan kartu angka "Item training plan" tidak tampil, dan daftar item rencana tidak dimuat.

### 14.3 Sengaja tidak diubah

- `PATCH /api/tna/plan-items/:id`: tanpa daftar dan tombol pembuat, tidak ada jalan dari layar untuk memakainya. Hasil AGS EliteMentor tetap bisa memajukan status rencana lama; itu konsisten dengan "data tidak dihapus".
- Ekspor data karyawan (hak subjek data) tetap memuat rencana lama.
- `POST /api/tna/plan-items/:id/assign` dan `GET /api/tna/plan-items/export.csv` di ruang kerja tinjauan: di balik `tna.review_workspace`, yang mati di tahap ukur. Kartu "perlu modul" di dasbor utama tetap membaca hitungan rencana lama.
- Hitungan rencana di dasbor TNA dan dasbor utama, serta ruang kerja tinjauan (`tna.review_workspace`, mati di tahap ukur). Bila suatu organisasi menyalakan ruang kerja tinjauan tetapi mematikan `module.li`, tombol rencana di layar tinjauan akan mendapat 403 dari API; layar itu berkas panas dan tidak disentuh di paket ini.
- Tautan ke `/li` di halaman balik LTI dan surel LD: hanya muncul setelah peluncuran (ditolak) atau saat `module.ld` menyala (mati di tahap ukur). Rute tertutup kembali ke Hasil saya.
- Lokakarya LD offline yang tampil di Rencana belajar ikut tersembunyi bila `module.li` mati walau `module.ld` menyala. Kedua profil menyalakan atau mematikan keduanya bersama.
- `IvSessionView.vue` dan `topik.ts` tidak disentuh karena diubah empat PR lain.

### 14.4 Penyaringan hasil wawancara ulang LIM tanpa flag

Penyaringan di bagian 7 berjalan tanpa flag (pengecualian privasi). Pemilik menyetujuinya pada 29 Des 10.40 WIB (lewat thread review). Persetujuan itu tidak mencakup menggabungkan atau memasang PR.

### 14.5 Test

- Integrasi API: tenant dengan `learner.home`, `module.tna`, entitlement `tna`, dan `module.li` mati mendapat 403 di tiga endpoint, `plan: null` di Hasil saya, dan rencana lama tetap ada di basis data; menyalakan `module.li` membuat rencana tampil lagi.
- Integrasi Asisten: fakta `rencanaSaya` hilang saat `module.li` mati.
- e2e `profil-flag.spec.ts`: tahap ukur tanpa menu Rencana belajar, `/li` tidak terbuka, tanpa kartu rencana di Hasil saya, tanpa tombol dan bagian Training plan di Kelola TNA; uji ulang menampilkan menu dan layar Rencana belajar.

### 14.6 Triase review spek egm (29 Des)

Satu reviewer ikan mas (egm-design).

| Temuan | Keputusan |
| --- | --- |
| `POST /tna/training-requests` juga membuat item rencana | Perbaiki: ikut gerbang |
| Fakta `rencanaTim` dan `rencana` (atasan, HR) belum ikut | Perbaiki |
| Menu dari API masih membuka "Rencana belajar" | Perbaiki: butir karyawan memakai `module.li` |
| `GET /plan-items` tetap terbuka, klaim "menolak" hanya sebagian | Perbaiki: ikut gerbang; PATCH tetap terbuka (14.3) |
| Test lama tanpa `module.li` akan merah | Perbaiki: persiapan test menyalakan `module.li` |
| Flag di `menu.ts` mubazir karena menu mengikuti gerbang rute | Diterima: `menu.ts` tidak diubah |
| Tautan `/li` di LTI dan surel LD, AGS memajukan status, dasbor utama | Dicatat di 14.3 |
| Lokakarya LD offline ikut tersembunyi | Diterima, dicatat di 14.3 |
| Aturan 3 `CLAUDE.md` meminta entitlement + flag untuk endpoint | Tolak dengan alasan, tetap terbuka untuk review PR: flag saja adalah saran thread review (bukan keputusan pemilik) karena TNA bisa dijual terpisah; endpoint tetap memeriksa entitlement TNA, `module.li` hanya gerbang tambahan |
| Flag yang sama juga membuka layar admin LI | Diterima: kedua profil sudah memperlakukan `module.li` sebagai satu saklar Learning Intervention |

### 14.7 Triase review diff (29 Des)

`mattpocock-skills:code-review` dengan dua sub-agent egm (Standards: egm-codebase-details; Spec: egm-implementation-readiness).

| Temuan | Keputusan |
| --- | --- |
| Tombol "Minta training" tampil padahal API menolak saat `module.li` mati | Perbaiki: tombol ikut `module.li` |
| `planFlag` sebelum `tna.training_request` mengganti pesan 403 lama | Perbaiki: urutan dibalik |
| e2e tidak membuktikan daftar rencana tidak dimuat; cek judul Training plan lolos tanpa gerbang | Perbaiki: e2e memastikan `/api/tna/plan-items` tidak diminta |
| Test API hanya memeriksa kode galat | Perbaiki: pesan juga diperiksa |
| Penugasan dan ekspor rencana di ruang kerja tinjauan, kartu dasbor utama | Dicatat di 14.3 (di balik `tna.review_workspace`, mati di tahap ukur) |
| Fakta `rencanaTim` dan `rencana` tanpa test flag mati | Diterima: memakai mekanisme `flags` per fakta yang sama dengan `rencanaSaya` yang diuji |
| Pemeriksaan gerbang ganda di `my/index.js`, pesan ditulis di beberapa tempat, `LATER.li` berupa string | Diterima: dua baris dan satu pesan; menyatukannya tidak mengubah perilaku |
| `routeOpen('li')` di tombol dalam kartu jadi mubazir | Diterima: tetap, agar tombol aman bila kartu dipakai di tempat lain |
| Test Asisten berupa integrasi, bukan unit | Perbaiki spek: 14.5 menyebut test integrasi |
