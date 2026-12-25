# RV-3.19 Prioritas pelatihan mengikuti BT-30

Status: v3 sesudah review spek egm (triase di bagian 10) · 25 Des 2026. Paket RV-3.19 dari rencana perbaikan
review 24 Des (ukuran M). Base: `claude/project-thread-e9ajwy` (PR #89). Tanpa migrasi, tanpa endpoint baru, dan tanpa
perubahan kode tampilan. Yang berubah di layar: urutan dan skala kolom "Skor", dan satu peringatan di pratinjau DACUM.

Penanda: `[⏳ DITERIMA]` = pilihan sementara yang belum diputuskan pemilik produk; semuanya disebut di PR.
`[⚠️ BELUM TERVERIFIKASI]` = belum bisa dibuktikan di paket ini.

## 1. Masalah

ELGOS mengurutkan kebutuhan pelatihan supaya HR menangani yang terbesar lebih dulu. Satu kebutuhan = semua temuan
wawancara yang sudah disetujui HR untuk satu kompetensi. Urutannya tampil di tiga tempat: dashboard ("Pareto 20/80"),
halaman Training Needs ("Prioritas kebutuhan training"), dan Library modul Learning Intervention (modul prioritas dan
permintaan massal ke vendor). Ketiganya memakai `apps/api/src/modules/tna/pareto.js`.

Dua keputusan bisnis 12 Nov 2026 mengatur urutannya:

- **BT-30**: prioritas = seberapa jauh target meleset × jumlah orang dengan masalah yang sama × kepentingan kompetensi
  di kamus kompetensi (bila ada). Kepentingan adalah angka 1–5 per kompetensi, diisi ahli materi (SME).
- **CCA-B14**: kompetensi inti mendapat pengali bawaan 1,5, dan HR boleh mengubahnya.

Kode belum mengikuti keduanya (nomor temuan dari daftar induk rencana perbaikan):

| Temuan | Yang terjadi sekarang |
| --- | --- |
| SPK-1, OC-1.1, DK-16, SY-7 | Rumusnya `orang × (1 + rata-rata meleset) × (kepentingan ÷ 3)`. Besar meleset hanya menggeser skor 1–2 kali, jadi jumlah orang hampir selalu menang. Enam orang yang meleset 5% (kepentingan 3) mendapat 6,3 dan berada di atas dua orang yang meleset 80% (kepentingan 5) dengan 6,0 |
| D-17 (bagian tenggat) | Target bertipe tenggat disimpan sebagai nomor hari sejak 1970 (sekitar 20.800), lalu keterlambatannya dibagi nomor itu. Telat 30 hari dihitung meleset 0,14% dan telat setahun 1,8% |
| SPK-7, OD-2.1 | Ubah DACUM memasang angka tetap: Skor Minimal 3 dan Kepentingan 4 dari form ETA, 3 dan 3 dari agen AI. Kepentingan jadi sama untuk semua kompetensi, dan mengubah form yang sama sekali lagi menimpa angka yang sudah diisi SME |
| CCA-B14 | Pengali kompetensi inti belum ada di kode |

**Status keputusan.** BT-30 sudah disetujui. Karena kode ternyata tidak mengikutinya, rencana perbaikan menanyakannya
sekali lagi ke Pak Eji (pemilik produk) sebagai KP-17 (g): A. ikut BT-30, atau B. tetap rumus sekarang. Batas jawab 8 Jan
2027. Paket ini memakai saran bawaan, yaitu A. Bila jawabannya B, commit rumus dibatalkan dan bagian DACUM tetap dipakai.

## 2. Tujuan dan batas

Tujuan:

1. Skor prioritas mengikuti BT-30 dan CCA-B14, dihitung satu fungsi untuk ketiga tempat. Kebutuhan dengan temuan yang
   sama mendapat skor yang sama di mana pun ia tampil.
2. Keterlambatan tenggat punya bobot yang sebanding dengan target angka.
3. Ubah DACUM tidak mengarang Skor Minimal dan Kepentingan. Admin melihat berapa kompetensi yang belum diisi sebelum
   menyimpan.

Bukti selesai (dari paket): dua orang meleset 80% berada di atas enam orang meleset 5%.

Di luar paket ini:

- Batas 80%. Dashboard menandai baris sampai kumulatifnya menyentuh 80%, Library hanya baris yang kumulatifnya masih di
  bawah atau sama dengan 80%; baris pertama selalu ditandai di keduanya. Penyamaannya ada di RV-3.18.
- Dua urutan gap lain, juga di RV-3.18 (temuan SPK-9): papan gap (`tna/gaps.js`, menurut besar gap) dan jawaban Asisten
  ELGOS tentang gap terbesar (`topTrainingGaps`, menurut jumlah orang saja). Sampai itu selesai, Asisten bisa menyebut
  kompetensi teratas yang berbeda dari dashboard.
- Temuan mana yang masuk. Tiap layar tetap menyaring sendiri, misalnya dashboard hanya karyawan aktif dan paling banyak
  tujuh baris, Library hanya temuan yang punya kompetensi dan bisa dibatasi ke satu jabatan.
- Menutup gap sesudah karyawan lulus (RV-3.20) dan cek kelengkapan hasil agen DACUM terhadap berkas asal (RV-3.26).
- Layar HR untuk mengubah pengali inti. Belum ada layar pengaturan organisasi sama sekali, jadi tim ETA mengaturnya per
  organisasi lewat `settings` di skrip onboarding. Skrip itu menimpa per kunci teratas, jadi berkasnya harus memuat objek
  `tna` utuh. `[⏳ DITERIMA]`
- Membetulkan kamus yang sudah terlanjur diimpor. ELGOS tidak menyimpan mana angka bawaan dan mana pilihan SME.

## 3. Rumus

Skor satu kebutuhan = **besar meleset × jumlah orang × kepentingan × pengali inti**. Tiap orang bisa meleset berbeda jauh,
jadi hitungannya per orang lalu dijumlah:

1. Bobot satu temuan = besar meleset × kepentingan × pengali inti.
2. Satu orang menyumbang bobot temuannya yang terbesar di kebutuhan itu.
3. Skor = jumlah sumbangan semua orang.

Bila semua orang meleset sama jauh, hasilnya persis perkalian di atas: 80% × 2 orang × 5 = 8.

| Faktor | Isi | Bila tidak ada |
| --- | --- | --- |
| Besar meleset | 0–1. Target angka, persen, atau rating: selisih realisasi dari target ÷ target, paling besar 1. Tenggat: hari telat ÷ 90, paling besar 1. Tercapai atau masih dalam toleransi = 0 | 0,25 |
| Kepentingan | 1–5 dari kamus | 3, nilai tengah dan bawaan kolomnya di DB |
| Pengali inti | `tna.pareto.coreMultiplier` (bawaan 1,5) bila kompetensinya inti (`lna_competencies.kind = 'core'`) | 1 |

Aturan tambahan:

- **Jarak yang tidak bisa diukur dihitung 25%.** Berlaku untuk temuan tanpa target atau tanpa realisasi, target ya/tidak,
  dan target 0 (tidak ada pembaginya). BT-30 tidak mengatur kasus ini, padahal banyak temuan berasal dari gap asesmen dan tidak punya target
  kerja. Angka 25% = satu level di skala asesmen 0–4, sama dengan yang tampil di papan gap. Kebutuhan seperti itu tidak
  hilang (skor 0) dan tidak otomatis menang (100%). Karena nilainya tetap, skor satu kebutuhan hanya bergantung pada
  temuannya sendiri. `[⏳ DITERIMA]`
- **Yang terbesar per orang, bukan rata-ratanya.** Menyetujui temuan kedua untuk orang yang sama tidak menurunkan
  prioritas, dan karyawan dengan banyak temuan tetap dihitung satu orang.
- **Tenggat.** Sembilan puluh hari = satu kuartal, siklus OKR di template kinerja. Telat 9 hari = 10%, 30 hari = 33%, satu
  kuartal atau lebih = 100%. Status tercapai atau tidak (`isMet`) tidak berubah. Career & Promotion tetap menilai tenggat
  100 atau 0: di sana yang dinilai pencapaian seseorang, di sini jaraknya dibandingkan antar kebutuhan. `[⏳ DITERIMA]`
- **Pengelompokan tidak berubah.** Dashboard dan Training Needs memakai satu baris per kompetensi di kamus. Library
  memakai satu baris per nama kompetensi, karena satu nama bisa punya beberapa baris kamus (per jabatan atau jenjang).
  Kepentingan dan pengali inti diambil dari baris kamus temuannya, jadi skor satu baris Library sama dengan jumlah skor
  baris-baris kamus yang bernama sama (orang yang punya temuan di dua baris itu dihitung sekali).
- **Seri** diputus jumlah orang terbanyak, lalu nama A–Z (urutan bahasa Indonesia), lalu kunci baris. Skor dibandingkan
  pada 6 desimal supaya sisa pecahan komputer tidak dianggap selisih. Bagian dan kumulatif dihitung dari skor yang belum
  dibulatkan; layar menerima 2 desimal.
- **Semua skor 0** hanya terjadi bila semua target sudah tercapai lagi. `share` diisi 0 dan `cumulativeShare` 1, sehingga
  kedua aturan batas 80% menandai baris pertama saja. Tanpa ini semua baris ditandai.
- **Saklar `useMiss` dan `useImportance`** di setting yang sama sudah ada dan tetap ada. Komponen yang dimatikan bernilai 1
  untuk semua temuan. Keduanya tidak mengembalikan rumus lama; itu hanya bisa dengan membatalkan commit rumus.

### Contoh hitung (data acuan UJI-TNA-11, dihitung tangan)

Target diambil dari `apps/api/tests/fixtures/tna-acuan/acuan-v1.js`. Keempat kompetensi berjenis jabatan, jadi pengalinya 1.
Total skor 8,55.

| Kebutuhan (kepentingan) | Besar meleset per orang | Skor | Bagian | Kumulatif |
| --- | --- | --- | --- | --- |
| ST-A2 Eskalasi insiden (5) | L1-01 15/30, L1-03 10/30, L1-05 5/30; jumlah 1 | 1 × 5 = 5,00 | 0,58 | 0,58 |
| ST-A1 Klasifikasi prioritas (4) | L1-02 dan L1-05 tanpa target: 0,25 + 0,25 = 0,5 | 0,5 × 4 = 2,00 | 0,23 | 0,82 |
| ST-B1 Analisis akar masalah (5) | L1-01 15/95, L1-05 5/95; jumlah 0,211 | 0,211 × 5 = 1,05 | 0,12 | 0,94 |
| ST-B3 Koordinasi shift (2) | L1-05 tanpa target: 0,25 | 0,25 × 2 = 0,50 | 0,06 | 1 |

Rumus lama menaruh ST-B1 (3,68) di atas ST-A1 (2,67).

## 4. Impor DACUM

Alurnya sekarang (spek lengkap: `pk-u3-paket-dacum.md`): Admin mengunggah DACUM mentah, yaitu hasil lokakarya analisis
jabatan. **Ubah DACUM** mengubahnya menjadi **Paket DACUM**, workbook format ELGOS, lewat pengenal form ETA atau agen AI.
Admin melihat pratinjau, boleh mengunduh workbooknya untuk dilengkapi, lalu menyimpan. Lembar **Kamus** di workbook itu
memuat satu baris per kompetensi, termasuk kolom Kepentingan dan Skor Minimal (skor asesmen terendah yang diharapkan,
dasar gap kompetensi; tidak ikut rumus prioritas).

Form DACUM ETA v2.1 yang asli tidak punya kedua angka itu di lembar mana pun. Jadi angka yang benar hanya bisa datang dari
SME, lewat lembar Kamus. Yang dibetulkan:

1. **Form ETA** (`eta-format.js`) dan **workbook hasil** (`workbook.js`): kedua kolom dibiarkan kosong, tidak lagi diisi
   3 dan 4. Lembar Petunjuk mendapat satu baris: "Skor Minimal (0-4) dan Kepentingan (1-5) diisi SME. Kosong berarti
   belum diisi: kompetensi baru sementara memakai 3, kompetensi yang sudah ada tidak berubah."
2. **Agen AI** (`ai/prompts.js`, flag `dna.dacum_agent` yang bawaannya mati): DACUM format lain bisa saja memuat angkanya.
   Prompt meminta `requiredScore` (0–4) dan `importance` (1–5) hanya bila tertulis di DACUM pada skala itu, dan `null` bila
   tidak. `parseDacumPackage` memakai nama kunci yang sama dan mengganti angka di luar skala dengan `null`, supaya satu
   angka aneh tidak menggagalkan seluruh simpan. `[⚠️ BELUM TERVERIFIKASI]` kepatuhan model sungguhan; dicek saat stack
   uji berdiri (RV-1.2).
3. **Pratinjau** (`package.js`): satu peringatan (`sheet: 'Kamus'`, `row: null`) menghitung sel kosong per kolom, untuk
   kompetensi baru maupun yang sudah ada. Bunyinya: "Belum diisi: Skor Minimal di 48 kompetensi, Kepentingan di 48
   kompetensi. Kompetensi baru sementara memakai 3, kompetensi yang sudah ada tidak berubah. Lengkapi di lembar Kamus,
   lalu unggah lagi." Kolom yang lengkap tidak disebut, dan bila keduanya lengkap tidak ada peringatan. Simpan tetap boleh.

Yang sudah berlaku dan tidak berubah: kompetensi baru dengan sel kosong disimpan dengan 3, dan sel kosong tidak menimpa
angka kompetensi yang sudah ada. Karena Ubah DACUM kini mengosongkan kedua kolom, mengubah form yang sama sekali lagi tidak
lagi menghapus angka SME.

## 5. Rancangan

`tna/pareto.js` tetap satu-satunya tempat rumus, dengan satu pintu masuk: `rankFindings(findings, settings.tna.pareto)`.
Pemanggil memberi baris temuan apa adanya. Bentuk jawabannya tidak berubah (`key, label, competencyId, people, avgMiss,
score, share, cumulativeShare`). `avgMiss` tetap rata-rata temuan yang terukur saja, 0 bila tidak ada, dan tidak dipakai
layar mana pun.

- `rankTrainingNeeds` dilebur ke `rankFindings`. Pemanggil luarnya hanya Library, yang menghitung besar meleset sendiri.
  Library pindah ke `rankFindings`, jadi aturan tenggat dan pengali inti tidak ditulis dua kali.
- Peringkat butuh dua kolom tambahan: tipe nilai target (`lna_performance_records.value_type`) dan jenis kompetensi
  (`lna_competencies.kind`). Keduanya ditambahkan di dua query yang sudah ada, `listFindings` dan `listTrainingGaps`.
  Akibatnya `GET /tna/findings` dan ekspor data karyawan mendapat dua kolom tambahan (`valueType`, `competencyKind`), dan
  keduanya bukan data rahasia. `GET /tna/pareto` sudah mengirim setelannya di `formula`, jadi `coreMultiplier` ikut tampil.
- `evaluate()` di `tna/performance.js` menerima `valueType`, dan `missRatio` = `null` berarti jaraknya tidak bisa diukur.
  Pemanggil lain hanya memakai `isMet` dan tidak diubah.
- `coreMultiplier` divalidasi di `core/settings`: angka 1–5, selain itu kembali ke 1,5. Bagian `tna.pareto` yang bentuknya
  salah kembali ke bawaan; sekarang nilai `null` di sana membuat ketiga layar gagal.

## 6. Alternatif yang ditolak

| Pilihan | Alasan |
| --- | --- |
| Temuan tanpa target memakai rata-rata meleset orang lain | Skornya jadi bergantung pada temuan mana yang ikut dihitung. Tiap layar menyaring temuan berbeda, jadi urutannya bisa berbeda dari data yang sama |
| Temuan tanpa target memakai selisih skor asesmen ÷ Skor Minimal | Definisi bisnis baru yang belum diputuskan, dan butuh gabungan ke data asesmen di dua berkas store. Dijadikan pertanyaan di PR |
| Rentang tenggat mengikuti periode datanya (sebulan atau sekuartal) | Selain kuartal, periode disimpan sebagai teks bebas ("2026-11", "Nov 2026"), jadi bobotnya akan bergantung pada cara menulisnya. Akibat yang diterima: laporan bulanan yang telat sebulan dihitung 33%. Ditinjau lagi bila ada klien yang memakai tenggat bulanan |
| Membaca Skor Minimal dan Kepentingan dari form ETA mentah | Belum ada form yang memuatnya. Judul seperti "Prioritas" atau "Bobot" di form lain bisa berarti hal lain, dan satu nilai di luar 1–5 menggagalkan seluruh simpan. Ditambah bila ETA merevisi formnya |
| Menolak simpan bila Kepentingan kosong | Form asli tidak punya kolomnya, jadi impor yang sekarang jalan akan macet |
| Menandai "belum diisi" di DB, atau mereset kamus lama | Butuh migrasi, dan ELGOS tidak bisa membedakan angka bawaan dari pilihan SME |

## 7. Peluncuran dan risiko

- **Pengecualian flag.** Aturan 10 rencana perbaikan meminta perilaku baru di balik flag baru yang bawaannya mati, kecuali
  Andrian menyetujui pengecualiannya di PR. Paket ini memintanya untuk rumus, karena flag yang mati berarti urutan yang
  salah menurut BT-30 tetap tampil di setiap organisasi, dan dua rumus harus dirawat. Yang ikut disetujui: tiga pilihan
  sementara di bagian 3 (25% untuk yang tidak terukur, 90 hari untuk tenggat, dan pengali inti tanpa layar). Bila ditolak,
  rumus dipindah ke balik flag baru; pekerjaannya kecil karena rumusnya satu fungsi. Fiturnya sendiri tetap di balik
  `module.tna`, `module.li`, dan `dna.dacum_package`.
- **Mundur.** Rumus dan DACUM dikirim dalam commit terpisah, masing-masing dengan tes dan dokumennya. Skor tidak disimpan,
  jadi membatalkan commit rumus cukup.
  Membatalkan commit DACUM mengembalikan angka tetap 3 dan 4: sesudah itu, mengubah form lama sekali lagi menimpa angka
  SME.
- **Yang berubah di layar** begitu versi ini terpasang: urutan, "kum. %", dan tanda Prioritas di Pareto dashboard; kolom
  Skor dan Kumulatif di Training Needs; tanda "Pareto #n", catatan, dan saringan prioritas di Learning Intervention. Yang
  paling terasa: tombol "Minta modul prioritas" bisa memilih modul yang berbeda dari sebelumnya. Permintaan yang sudah
  tercatat tidak berubah.
- **Kamus lama dan baru punya angka bawaan berbeda.** Kompetensi dari form ETA yang sudah diimpor berkepentingan 4,
  sedangkan yang baru 3, jadi yang lama berbobot sepertiga lebih besar tanpa alasan bisnis. Jalurnya: SME mengisi lembar
  Kamus, Admin mengunggahnya. Selama belum diisi, urutan antar kompetensi yang angka bawaannya sama hanya mencerminkan
  besar meleset dan jumlah orang. Kepentingan juga memutus seri "Tahap gap terbesar" di papan gap (`tna/gaps.js`).
- **Kompetensi yang angkanya berubah perlu disahkan HR lagi** (aturan yang sudah ada). Sampai disahkan, ia tidak dihitung di
  papan gap dan angka gap dashboard. Peringkat prioritas tidak terpengaruh.
- **Batas yang diketahui.** Target persen yang tinggi punya selisih kecil: 99% dari target 99,9% dihitung meleset 0,9%. Ini
  mengikuti bunyi BT-30.

## 8. Rencana implementasi

Semua berkas di bawah sudah ada dan diubah, kecuali yang bertanda (baru). Tiap langkah dimulai dengan tes yang gagal dan
berakhir dengan `npm test` hijau. Langkah 1–3 (rumus) dan 4 (DACUM) berada di commit terpisah, masing-masing dengan tes dan
dokumennya.

- [ ] **1. Besar meleset.** `apps/api/src/modules/tna/performance.js`: `evaluate` menerima `valueType`; tenggat dibagi
  `TENGGAT_SPAN_DAYS = 90`; target ya/tidak dan target 0 yang meleset memberi `missRatio` `null`.
- [ ] **2. Setting.** `apps/api/src/core/settings/index.js`: `coreMultiplier: 1.5` di bawaan `tna.pareto`, validasi di
  `normalize`, komentar "BT-30 terbuka" dibetulkan. `docs/ewi/onboarding-tenant.md`: cara mengaturnya.
- [ ] **3. Rumus di ketiga layar** (satu langkah, karena Library memakai fungsi yang dilebur):
  - `apps/api/src/modules/tna/pareto.js`: aturan bagian 3, satu fungsi `rankFindings`.
  - `apps/api/src/db/lna-stores.js` (`listFindings`) dan `apps/api/src/db/li-stores.js` (`listTrainingGaps`): tambah
    `c.kind AS "competencyKind"` dan `pr.value_type AS "valueType"`.
  - `apps/api/src/modules/li/index.js`: `loadPareto` memakai `rankFindings` dengan `competencyId` = `competencyKey` (nama
    kompetensi yang dinormalkan).
  - Komentar saja: `apps/api/src/modules/tna/index.js`, `apps/api/src/modules/li/domain.js`.
  - Dokumen: `CONTEXT.md` (istilahnya sudah ditulis bersama spek ini), `docs/designs/uji-tna-brd.md` (baris 5b, tabel
    acuan, UJI-TNA-11), `docs/designs/b13-learning-intervention.md` (aturan 6), `docs/designs/b3-dashboard.md` dan
    `docs/designs/paritas-mockup/p3-komponen-bersama.md` (nama fungsi), `docs/ewi/poc-dna-tna.md` (baris BT-30).
- [ ] **4. DACUM** (bagian 4): `apps/api/src/modules/dacum/eta-format.js`, `workbook.js`, `package.js`, dan
  `apps/api/src/ai/prompts.js`. Dokumen: `docs/designs/pk-u3-paket-dacum.md` (bagian 4, 6.2, 6.5).

## 9. Uji

| Langkah | Yang dibuktikan | Berkas (`apps/api/tests/`) |
| --- | --- | --- |
| 1 | Tenggat telat 9, 30, 90, dan 365 hari; ya/tidak dan target 0 tidak terukur; `isMet` dan toleransi tidak berubah; tipe lain tidak berubah | `unit/tna-domain.test.js` |
| 2 | `coreMultiplier` tidak valid dan `tna.pareto` rusak kembali ke bawaan | `unit/review-sla.test.js` |
| 3 | Contoh review: 2 orang meleset 80% (skor 8 pada kepentingan 5) di atas 6 orang meleset 5% (0,9 pada kepentingan 3) | `unit/tna-domain.test.js` (menggantikan blok `rankTrainingNeeds`) |
| 3 | Tidak terukur = 25%; temuan terbesar per orang; menambah temuan tidak menurunkan skor; pengali inti bawaan, diubah, dan 1; dua baris kamus senama = jumlah skornya; seri; semua 0; komponen dimatikan | `unit/tna-domain.test.js` |
| 3 | UJI-TNA-11: tabel bagian 3 (sebelumnya `it.todo`) | `unit/tna-acuan.test.js`, `fixtures/tna-acuan/acuan-v1.js` |
| 3 | Dashboard: skor baru 3,00 dan 0,75; kumulatif baris pertama tepat 0,80, jadi tetap hanya satu baris yang ditandai | `unit/dashboard.test.js` |
| 3 | Postgres: temuan yang sama memberi skor dan urutan yang sama di `/tna/pareto` dan dashboard. Library hanya mengirim peringkat dan bagian modul prioritas, jadi yang dibandingkan urutannya, tanpa satu temuan yang tidak punya kompetensi. Datanya memuat target angka, tenggat, tanpa target, dan kompetensi inti; pengali dari `tenants.settings` dipakai | `integration/prioritas-pelatihan.test.js` (baru) |
| 4 | Form ETA dan workbook membiarkan kedua kolom kosong; agen AI: angka tertulis terbawa, tidak tertulis atau di luar skala = `null` | `unit/dacum-eta-format.test.js`, `unit/dacum-workbook.test.js`, `unit/dacum-convert.test.js` |
| 4 | Peringatan per kolom untuk kompetensi baru dan lama; Ubah DACUM kedua tidak menimpa angka SME | `unit/dacum-package.test.js`, `unit/dacum-convert.test.js` |

Gerbang: `npm run lint`, `npm test`, `npm run build`, `npm run e2e`, dan suite regresi (label `regresi`).

## 10. Triase review spek (egm)

Lima reviewer goldfish, 25 Des, sebelum ada kode yang ditulis. Atas v1: zoom-out (ZO), pemahaman (PM), dan kritik desain
(KD). Atas v2: kesiapan implementasi (SI) dan ketepatan terhadap kode (KK).

| Temuan | Tingkat | Putusan |
| --- | --- | --- |
| ZO-1, KD-1: rata-rata untuk orang tanpa target membuat urutan berbeda antar layar | Blocker | Diperbaiki. Nilai tetap 25%, seri diputus nama, dan tujuan 1 menyebut arti "sama" |
| ZO-4, PM-1, KD-8: aturan rata-rata dan contoh hitung tidak cocok | Major | Hilang bersama rata-ratanya. Tabel dihitung ulang |
| ZO-2, KD-3: target ya/tidak dan target 0 selalu 100%; alasan 90 hari lemah; persen tinggi | Major | Diperbaiki: ya/tidak dan target 0 = tidak terukur. Akibat 90 hari untuk target bulanan ditulis di bagian 6, persen tinggi di bagian 7 |
| ZO-3: membaca kolom form ETA yang tidak pernah ada | Major | Diterima, dihapus. Agen AI tetap membawa angka yang tertulis, karena bentuk DACUM lain memang tidak diketahui dan OD-2.1 menyoal angka yang dipatok di sana |
| KD-4: kelompok Library memakai kepentingan tertinggi sehingga bobotnya tidak ada di kamus | Major | Diperbaiki. Bobot diambil per temuan dari baris kamusnya |
| KD-5: rata-rata per orang membuat bukti tambahan menurunkan prioritas | Major | Diperbaiki. Dipakai temuan terbesar per orang |
| KD-2: `inti` di spek, `core` di DB | Major | Diperbaiki |
| ZO-5, KD-6: kamus lama 4, baru 3; peringatan hanya untuk kompetensi baru | Major | Dicatat sebagai risiko; peringatan kini mencakup kompetensi yang sudah ada. Reset otomatis ditolak: angka bawaan dan pilihan SME tidak bisa dibedakan |
| PM-3, KD-7: status keputusan dan alasan tanpa flag tidak jelas | Major | Diperbaiki di bagian 1 dan 7. Menaruh pilihan sementara di balik flag ditolak: rumusnya tidak bisa dihitung tanpa pilihan itu, dan keputusan akhirnya ada di Andrian lewat PR |
| PM-2: "sama di ketiga tempat" tidak cocok dengan pengelompokan | Major | Diperbaiki di tujuan 1, "Di luar paket ini", dan aturan pengelompokan |
| PM-4, PM-5, PM-6: cara menghitung satu target, aturan batas 80%, dan alur DACUM tidak dijelaskan | Major | Diperbaiki di bagian 2, 3, dan 4 |
| PM-7: seri dan pembulatan; PM-8: "tanpa perubahan layar" | Nit | Diperbaiki |
| ZO-6, KD-10: catatan mundur hanya benar untuk rumus | Nit | Diperbaiki, dua commit terpisah. PR tetap satu karena paketnya satu |
| ZO-7: saklar `useMiss`/`useImportance` dan ekspor `rankTrainingNeeds` | Nit | Ekspor dihapus. Saklar tidak disentuh: setelan yang sudah ada, menghapusnya bukan bagian paket ini |
| ZO-8: kompetensi yang diperbaiki keluar dari papan gap sampai disahkan | Nit | Ditulis di bagian 7 |
| KD-9: `dashboard.test.js` akan gagal | Nit | Berlaku untuk v1 saja, lihat SI-1 |
| SI-1, KK-1: jumlah baris yang ditandai di tes dashboard tetap 1, bukan 2 | Blocker | Diperbaiki. Kumulatif baris pertama tepat 0,80; yang diuji skor barunya |
| SI-2, KK-9: `rankTrainingNeeds` dihapus di langkah 3 padahal Library memakainya sampai langkah 5; dokumen tidak punya commit | Major | Diperbaiki. Digabung jadi satu langkah, dokumen ikut commitnya |
| SI-3, KK-4: Library tidak mengirim skor, dan saringan tiap layar tidak lengkap | Major | Diperbaiki. Tes membandingkan urutan, saringan disebut sebagai contoh |
| SI-4, KK-8: arti saklar yang dimatikan tidak ditulis, dan saklar bukan jalan mundur | Major | Diperbaiki. Alasan "jalan mundur" di v2 salah dan dihapus; saklarnya setelan lama yang tidak disentuh paket ini |
| SI-5, KK-3: satu angka aneh dari agen AI menggagalkan seluruh simpan; nama kunci tidak ditulis | Major | Diperbaiki. Di luar skala = `null`, nama kunci ditulis |
| SI-6, KK-3: peringatan hanya bila kedua angka kosong | Major | Diperbaiki. Dihitung per kolom, bunyinya ditulis |
| KK-2: Asisten ELGOS punya urutan gap sendiri | Major | Di luar paket (RV-3.18, SPK-9), sekarang disebut di bagian 2 |
| KK-5: cara mengatur pengali tidak ditulis, dan skrip onboarding menimpa objek `tna` | Major | Diperbaiki di bagian 2 dan `onboarding-tenant.md` |
| KK-6: perubahan di layar kurang lengkap | Major | Diperbaiki di bagian 7 |
| KK-7: berkas tidak ditandai baru atau diubah | Major | Diperbaiki |
| SI-7, SI-8, SI-9, SI-10, KK-10: nilai `share` saat total 0, urutan bahasa, `rating`, realisasi kosong, teks Petunjuk, periode, dan seri tahap gap | Nit | Diperbaiki |
