# PK-U6 · Tinjauan HR per karyawan (UAT 11 Des, temuan U-17)

Status: spek putaran 2 setelah review egm (13 Des 2026; laporan `docs/designs/egm/pk-u6/`). Paket dari analisa UAT 11 Des (`/mnt/project-files/elgos-eksekusi/uat-11des/analisa-uat-11des.md` U-17, langkah lanjut P1, §7.9). Base: `claude/project-thread-scbrmb` (0b0c913). Spek induk: `docs/designs/b7-tinjauan-hr.md` (API) dan `docs/designs/paritas-mockup/b7-tinjauan-web.md` (layar).

Penanda: `[⚠️ BELUM TERVERIFIKASI]` asumsi yang belum dikonfirmasi; `[⏳ DITERIMA]` kekurangan yang sengaja diterima.

## 1. Masalah

Di UAT 11 Des (2:15:42–2:17:04) HR membuka "Langsung ke tinjauan HR" dari Gap OKR. Layar `review` (`TinjauanView.vue`) menampilkan temuan **semua karyawan** gap itu dalam satu daftar, lalu satu kartu "Solusi pelatihan" dan satu kartu "Tindakan perbaikan" untuk semuanya:

- Tester tidak tahu temuan mana milik Dimas dan mana milik Sari ("Dipecah nih Dimas butuhnya apa, si Sari butuhnya apa"; nama contoh).
- Satu klik "Tugaskan di EliteMentor" / "Buat tindakan di Improvement Needs" menjalankan solusi untuk semua orang sekaligus ("Solusinya juga harusnya solusinya enggak di situ tuh enggak di satu-satu", 2:16:53).
- Dengan 120 karyawan layar ini tidak bisa dipakai ("Kalau ada 120 karyawan gua bingung").

Penyebab di kode: sejak keputusan user 24 Nov baris temuan hanya menampilkan "· AI n%" (tanpa nama), dan `runTraining()` / `handoff()` berjalan atas seluruh `solutions.training` / `solutions.improvement` gap.

Mockup Pak Eji (`project/Main.dc.html` bagian `TINJAUAN HR`) menggambar tinjauan **satu orang** (hasil satu simulasi wawancara). Jadi tampilan per karyawan justru tiga kartu mockup untuk satu orang, tanpa mengubah kartunya.

## 2. Tujuan dan di luar cakupan

Tujuan: HR meninjau dan menjalankan solusi **per karyawan** di dalam satu gap, dan berpindah ke karyawan berikutnya yang belum selesai dengan satu klik.

Di luar cakupan:
- API. Endpoint B7 sudah mengembalikan `userId`/`userName` per temuan dan per solusi; pemisahan dilakukan di layar (bagian 5). Tidak ada migrasi.
- Antrean lama lintas karyawan (`/m/tna/review`, `AntreanView.vue`) tidak diubah.
- Ekspor CSV tetap per gap (`GET /plan-items/export.csv` belum punya filter karyawan) `[⏳ DITERIMA]`: tombol unduh tetap mengunduh daftar gap, tidak hanya karyawan terpilih.
- Tinjauan satu karyawan lintas gap (semua gap satu orang di satu layar). Tidak diminta di UAT.

## 3. Flag

Flag baru `tna.review_per_employee` (`FLAGS.TNA_REVIEW_PER_EMPLOYEE`), default mati (CLAUDE.md aturan 3). Hanya berlaku di layar yang sudah di balik `tna.review_workspace` (B7). Mati = layar `review` persis seperti sekarang (`b7-tinjauan.spec.ts` tetap lulus tanpa diubah). Flag hanya dibaca web (`session.hasFlag`); API tidak berubah, jadi tidak ada `requireFlag` baru. Dua perubahan kecil berlaku juga saat flag mati dan sengaja diterima: pengamat rute bereaksi pada kunci gap, bukan seluruh URL (ganti `tab` tidak memuat ulang, data sama), dan respons yang tiba setelah layar ditinggalkan dibuang.

Flag **tidak** dimasukkan ke `scripts/demo-flags.js`: seed itu dijalankan ulang setiap deploy staging dan oleh `seed-uat-kosong.js`, jadi flag akan menyala tanpa keputusan (preseden `b5b-gap-per-tahap.md`). E2E menyalakannya per test. Menyalakan di tenant mana pun = keputusan user (bagian 9).

## 4. Layar (flag menyala)

### 4.1 Istilah (dari B7)
- **Gap**: selisih target dan aktual satu kompetensi (tab Gap kompetensi) atau satu target kinerja OKR/KPI/SLA (tab Gap OKR) di Training Needs. Karyawan "dalam gap" = karyawan yang temuannya dirujuk gap itu (aturan R6 B7).
- **Temuan**: hasil wawancara AI satu karyawan. Status tinjauan: **draf** (belum diputus HR), **ditahan** (draf yang HR tandai "Perlu ditinjau HR"), **diputus** (`approved`/`edited`, kategori Training Needs atau Improvement Needs), **ditolak** (`rejected`, final, tidak tampil di layar ini).
- **Solusi**: temuan pelatihan mendapat **rencana** (baris rencana belajar) lalu **penugasan** ke EliteMentor bila tersedia; temuan perbaikan **diteruskan** ke modul Improvement Needs (bila modul itu aktif untuk tenant, `inaEnabled`).
- Tombol solusi saat ini juga **mengonfirmasi saran AI**: draf yang belum diputus HR tampil dengan saran AI terpilih; klik "Tugaskan…"/"Buat rencana" menyimpan saran pelatihan itu (`classify`) dulu, klik "Buat tindakan…" menyimpan saran perbaikan dulu.

### 4.2 Pemilih karyawan
Di antara subjudul dan grid, bila gap punya ≥ 1 karyawan: `UiField` label **"Karyawan"** berisi `<select>` native, di kanannya teks kecil **"{s}/{n} selesai"** dan tombol teks **"Berikutnya"**. 0 karyawan: tidak ada baris; kartu menampilkan teks kosong yang sudah ada ("Belum ada temuan AI untuk gap ini.").

Opsi select, berurutan:
1. "Pilih karyawan" (`disabled`), hanya bila `userId` di URL tidak dikenal.
2. **"Semua karyawan"** (nilai `semua`): perilaku lama, satu tinjauan dan satu solusi untuk seluruh gap. Jalur massal tetap ada untuk HR yang memilihnya.
3. Satu opsi per karyawan: `{nama} · {status}`. Urutan: nama (urutan bahasa Indonesia), lalu `userId`. Nama kosong → "Tanpa nama". Nama kembar diberi akhiran " (2)", " (3)" menurut urutan.

Daftar karyawan = gabungan `userId` dari temuan bukan-ditolak dan dari daftar solusi pelatihan/perbaikan.

**Status per karyawan = apa yang akan ditampilkan kartu untuk orang itu.** Satu fungsi penyaring (`scope`) dipakai kartu dan status, jadi keduanya tidak bisa berbeda:
1. **"{n} belum ditinjau"**: ada temuan draf, termasuk yang ditahan (ditahan berarti HR masih harus memutus).
2. **"Solusi belum jalan"**: kartu Solusi pelatihan masih menampilkan tombol "Tugaskan…"/"Buat rencana" untuk orang itu, atau kartu Tindakan perbaikan masih menampilkan "Buat tindakan…".
3. **"Selesai"**: selain itu. Termasuk orang dengan temuan perbaikan saat modul Improvement Needs belum aktif (kartu menampilkan "Modul Improvement Needs belum aktif…"), dan mode ekspor LMS setelah rencana dibuat (CSV per gap) `[⏳ DITERIMA]`.

**Karyawan terpilih** disimpan di query `userId` (`router.replace`, query lain tetap). Tanpa `userId` → karyawan pertama yang belum "Selesai", selain itu karyawan pertama. `userId` tidak dikenal (tautan lama, orang yang semua temuannya ditolak di tempat lain lalu hilang setelah muat ulang) → opsi "Pilih karyawan" terpilih dan kartu temuan menampilkan "Belum ada temuan AI untuk karyawan ini." (tidak diam-diam membuka orang lain).

**Pindah karyawan tidak memuat ulang data.** Pengamat rute hanya bereaksi bila kunci gap (`kind`, `competencyId`, `metricType`, `name`, `period`) berubah. Saat pindah: galat dan catatan "N tindakan perbaikan dibuat…" dikosongkan.

**"Berikutnya"** = karyawan pertama yang belum "Selesai" sesudah karyawan terpilih menurut urutan, berputar ke awal, tidak termasuk karyawan terpilih. Dari "Semua karyawan" atau "Pilih karyawan": karyawan pertama yang belum "Selesai". Tidak ada → tombol tidak tampil.

**Selama solusi atau klasifikasi berjalan**, select dan "Berikutnya" `disabled` (select native dengan `aria-disabled` tetap bisa diganti lewat keyboard; fokus saat itu ada di tombol solusi/klasifikasi, bukan di pemilih). Selain itu, saat tombol solusi diklik, aksi mencatat **`userId` orang terpilih** dan menurunkan semua daftarnya (saran AI yang dikonfirmasi, temuan pelatihan, temuan perbaikan, modul) dari `userId` itu, juga setelah `await`, bukan dari pemilih. Daftar diturunkan ulang (bukan disalin) karena saran AI yang baru dikonfirmasi pada klik yang sama harus ikut diproses.

**Setelah solusi berhasil** (juga dengan "Semua karyawan"): fokus pindah ke "Berikutnya" (atau ke select bila tidak ada), dan status terumumkan "{nama} · {status}. {s}/{n} selesai." ("Semua karyawan. {s}/{n} selesai.") Tombol solusi yang diklik diganti catatan sukses, jadi tanpa ini fokus hilang ke `<body>` sekali per karyawan.

### 4.3 Kartu
Ketiga kartu mockup tidak berubah bentuk, hanya isinya disaring ke karyawan terpilih (dengan "Semua karyawan": tidak disaring):
- daftar temuan dan saran AI yang dikonfirmasi tombol solusi;
- status "terkirim"/"rencana dibuat" dan tombol di kartu Solusi pelatihan;
- daftar temuan perbaikan dan catatan "N tindakan perbaikan dibuat…".

**Kotak modul** = course rencana atau rekomendasi milik orang terpilih bila ada, selain itu course/rekomendasi pertama di gap (perilaku sekarang). Alasannya: server hanya menghitung rekomendasi untuk temuan berkompetensi, dan temuan Gap OKR sering tanpa kompetensi; fallback UAT E-02 (`runTraining` memasang modul yang tampil ke rencana tanpa course) harus tetap jalan supaya penugasan tidak ditolak `NEEDS_MODULE`.

> Diubah 25 Des (`perbaikan-review-25des-pr89.md` bagian 3 dan 4): course dihitung per temuan. Course karyawan lain hanya dipakai untuk temuan dengan kompetensi yang sama atau tanpa kompetensi, saat `tna.catalog_fallback` mati, dan bila gap hanya punya satu course. Proses solusi hanya mengerjakan temuan yang tampil saat klik.

Teks baru dibatasi (riset UI ringkas 13 Des): label "Karyawan", "Semua karyawan", "Pilih karyawan", tombol "Berikutnya", status ≤ 3 kata, penghitung "{s}/{n} selesai". Tidak ada kotak penjelas baru.

### 4.4 Aksesibilitas (modern-web-guidance `accessibility`)
- `<select>` native dengan `<label for>` lewat `UiField`.
- Satu `role="status"` tersembunyi (polite, hanya saat flag menyala) untuk dua pengumuman: pindah karyawan oleh HR ("Menampilkan {nama}" / "Menampilkan semua karyawan") dan selesai solusi (4.2). Tidak diumumkan saat muat pertama.
- Aturan fokus di 4.2.

### 4.5 Masuk dari detail gap
Di tabel "Karyawan" detail gap (`TnaGapView.vue`), bila tautan tinjauan sudah terbuka (`routeOpen('review', …)`, sama dengan "Langsung ke tinjauan HR") dan flag `tna.review_per_employee` menyala, baris dengan wawancara berstatus "Selesai" mendapat tautan teks **"Tinjau"** (`aria-label` "Tinjau {nama}") ke `review` dengan query gap + `tab` + `userId`. `[⏳ DITERIMA]` tabel hanya membawa sesi terbaru: orang yang ditugaskan wawancara baru setelah wawancara selesai tidak mendapat tautan (tetap bisa dipilih di layar tinjauan), dan wawancara selesai yang temuannya masih dianalisis membuka "Belum ada temuan AI untuk karyawan ini."

### 4.6 Skala 120 karyawan
Per karyawan + "Berikutnya" + "{s}/{n} selesai" adalah alur yang diminta UAT ("Dipecah nih Dimas butuhnya apa, si Sari butuhnya apa. Solusinya juga harusnya solusinya enggak di situ tuh enggak di satu-satu", transkrip 2:16:53, nama contoh). Jalur massal tetap lewat opsi "Semua karyawan". Kolom status tinjauan di tabel detail gap ditolak untuk paket ini (butuh API detail gap membaca status tinjauan, lintas modul).

## 5. Mengapa tanpa API baru

`GET /tna/review?status=all&<gap>` dan `GET /tna/review/solutions?<gap>` sudah memuat semua karyawan gap; daftar karyawan dan statusnya butuh data seluruh gap.

Biaya yang diketahui: `/review/solutions` mencocokkan katalog satu per satu untuk setiap temuan pelatihan tanpa rencana di seluruh gap, dan dipanggil ulang setelah setiap klasifikasi dan setiap solusi. Per karyawan, jumlah solusi naik dari 1 menjadi n, jadi kerja total kira-kira n × (temuan tanpa rencana). **Paket ini terbukti pada skala pilot internal (dua tim).** `[⚠️ BELUM TERVERIFIKASI]` alur 120 karyawan; mengukur alur penuh 120 karyawan (seed lokal) adalah **syarat sebelum flag dinyalakan untuk tenant ≥ 50 karyawan**. Bila satu solusi + muat ulang > 3 detik, tambahkan filter `userId` di `/review/solutions` (paket lanjutan).

Privasi: nama karyawan sudah ada di respons yang sama (`userName`) dan layar hanya untuk HR. Tidak ada `detail`/transkrip yang ditampilkan (PO-6 A: transkrip hanya untuk karyawan). Keputusan user 24 Nov (meta baris temuan hanya "· AI n%") tetap: nama tampil di pemilih, bukan di baris temuan. `userId` (UUID) masuk URL layar HR, sama seperti nama gap OKR yang sudah ada di query.

## 6. Alur uji ulang/pilot
HR: Training Needs → Gap OKR → detail gap → "Langsung ke tinjauan HR" (atau "Tinjau" pada baris Dimas) → pilih "Dimas … · 2 belum ditinjau" → klasifikasi → "Tugaskan…"/"Buat tindakan…" hanya untuk Dimas → "Berikutnya" → Sari.

## 7. Test (ditulis lebih dulu, `mattpocock-skills:tdd`)

Web tidak punya vitest; semua lewat e2e `apps/web/e2e/b7-tinjauan-per-karyawan.spec.ts` (mock API `support/tinjauan.ts`, flag per test). Fixture dasar: Dimas = 1 draf pelatihan (saran AI Training Needs); Sari = 1 perbaikan disetujui (belum diteruskan) + 1 pelatihan diubah HR (belum ada rencana).

1. Flag mati: tidak ada pemilih "Karyawan".
2. Flag menyala: opsi "Semua karyawan", "Dimas · 1 belum ditinjau", "Sari · Solusi belum jalan"; "0/2 selesai"; terpilih otomatis Dimas; hanya temuan Dimas tampil; URL memuat `userId` Dimas.
3. Pilih Sari: hanya temuan Sari; "Menampilkan Sari" terumumkan; tanpa `GET /tna/review` tambahan.
4. Sari "Tugaskan di EliteMentor": hanya `plan`/`assign` temuan pelatihan Sari; tanpa `classify` Dimas; lalu fokus di "Berikutnya" dan status "Sari · …" terumumkan.
5. Dimas dan Sari masing-masing punya temuan perbaikan disetujui; Sari "Buat tindakan…" mengirim `findingIds` Sari saja; pindah ke Dimas → catatan sukses Sari tidak terbawa.
6. "Berikutnya": dari Dimas → Sari, dari Sari → Dimas (berputar); setelah semua kecuali yang terpilih selesai, tombol tidak tampil.
7. `?userId=` Sari membuka Sari; `userId` tak dikenal → "Pilih karyawan" + "Belum ada temuan AI untuk karyawan ini."
8. "Semua karyawan": semua temuan tampil, solusi untuk semua (perilaku lama).
9. Modul fallback: temuan pelatihan Sari tanpa rekomendasi, Dimas punya rekomendasi → kotak modul Sari menampilkan modul gap dan "Tugaskan" memasang course (PATCH) sebelum `assign`.
10. Saat solusi berjalan (jawaban `assign` ditunda), select `disabled`.
11. Detail gap: tautan "Tinjau" pada baris wawancara selesai (HR, flag menyala) membawa `userId`; tidak ada bila flag mati.

## 8. Rencana kerja

Tahap 1 (flag dan logika murni)
- [x] `apps/api/src/core/flags/index.js`: `TNA_REVIEW_PER_EMPLOYEE: 'tna.review_per_employee'`.
- [x] `apps/web/src/screens/b7-tinjauan/per-karyawan.ts` (fungsi murni, tanpa Vue):
  - `scope(items, solutions, userId)` → temuan dan solusi orang itu (`semua` = seluruh gap, '' = tidak ada);
  - `cardState(scoped, solutions)` → `{ trainingPending, improvementPending }` (dipakai status dan tombol kartu Solusi pelatihan; kartu Tindakan perbaikan memakai `pendingHandoff`/`inaEnabled` yang setara);
  - `unconfirmedOf(items, key)` → saran AI yang belum dikonfirmasi (dipakai kartu dan `cardState`);
  - `people(items, solutions)` → `[{ userId, label }]` urut, nama kembar berakhiran;
  - `statusOf(...)`, `statusLabel(...)`, `initialPerson(...)`, `nextPerson(...)`.

Tahap 2 (test merah, lalu layar)
- [x] `apps/web/e2e/b7-tinjauan-per-karyawan.spec.ts`: test bagian 7, dijalankan merah sebelum layar.
- [x] `TinjauanView.vue`: pemilih, `scope`, pengamat kunci gap, kunci saat sibuk, salinan di aksi, reset galat/catatan, fokus + pengumuman, modul fallback.
- [x] `b7.css`: baris pemilih.
- [x] `TnaGapView.vue`: tautan "Tinjau".

Titik cek: gate penuh (`npm run lint`, `npm test`, `npm run build`, `npm run e2e`).

## 9. Deploy
Tidak ada migrasi. Staging (bdacc99) tidak disentuh sebelum uji ulang 15 Des. Pilot internal (dua tim Service Delivery) berjalan di tenant staging `elitery`; analisa UAT §7.9 menyatakan PK-U6 tidak memblokir pilot internal. Menyalakan `tna.review_per_employee` di tenant itu **mengubah layar di tengah pilot**, jadi waktunya keputusan user, lewat thread infra dengan persetujuan tertulis, lalu regresi penuh + validasi panduan UAT (aturan 11 Des). Panduan UAT langkah tinjauan (5-1..5-4) perlu menyebut pemilih "Karyawan". Untuk tenant ≥ 50 karyawan lihat syarat ukur di bagian 5.

## 10. Triase review egm

Laporan: `docs/designs/egm/pk-u6/` (zoom_out, comprehension, critic, implementation_readiness). Catatan proses: tahap 5, 7, 9 dijalankan oleh `egm-synthesizer` yang di sesi ini tidak bisa memanggil subagent lain, jadi lensa persona diterapkan oleh satu ikan mas per tahap (laporannya menyatakan ini). Karena itu putaran 2 memakai persona langsung: `egm-zoom-out` (tahap 8) dan `egm-design` (ulangan tahap 7). Hasilnya di `docs/designs/egm/pk-u6/putaran-2.md`.

Putaran 1:

| Temuan | Keputusan |
| --- | --- |
| Pengamat `route.fullPath` memuat ulang saat `userId` berubah (critic 🔴1, readiness 🔴1) | Perbaiki: 4.2 pengamat kunci gap |
| Pindah karyawan di tengah solusi memproses orang lain (critic 🔴2, readiness 🟡) | Perbaiki: 4.2 kunci saat sibuk + snapshot `userId`, test 9 |
| "Berikutnya" tidak terdefinisi (comprehension F4, readiness 🔴2) | Perbaiki: 4.2 aturan putar + fokus, test 6 |
| Status mengabaikan penugasan gagal/belum terkirim; ditahan = Selesai (critic, comprehension F2) | Perbaiki: 4.2 status |
| `handedCount`/`errors` terbawa antar karyawan | Perbaiki: 4.2 reset |
| "Tinjau" membuka orang lain diam-diam (zoom-out, critic) | Perbaiki: 4.2 `userId` tak dikenal, 4.5 hanya wawancara selesai |
| Test 5 tidak bisa gagal | Perbaiki: fixture test 5 |
| Kontrak `per-karyawan.ts`, tahap/cek (readiness) | Perbaiki: bagian 8 |
| Istilah gap/status temuan/konfirmasi saran AI (comprehension F1–F3) | Perbaiki: 4.1 |
| 120 karyawan belum terselesaikan, usul kolom status di detail gap (zoom-out) | Sebagian: penghitung "{s}/{n} selesai"; kolom status ditolak untuk paket ini (4.6) |
| Waktu nyala flag vs pilot internal (zoom-out) | Perbaiki: bagian 9, keputusan user |
| Tidak ada bagian alternatif/risiko (critic) | Perbaiki: 4.6, bagian 5, bagian 9 |
| Biaya muat ulang solusi tiap klasifikasi (critic) | Tunda dengan ambang di bagian 5 |
| Nit tautan/akronim (comprehension F5–F11) | Sebagian: istilah di 4.1; rujukan proses tetap (spek internal tim) |

Putaran 2 (persona langsung):

| Temuan | Keputusan |
| --- | --- |
| Flag di `demo-flags.js` menyala diam-diam saat deploy staging (zoom-out 🟡1) | Perbaiki: bagian 3, tidak masuk seed |
| Jalur massal hilang saat flag menyala (zoom-out 🟡2) | Perbaiki: opsi "Semua karyawan" (4.2) |
| Status menduplikasi logika kartu (zoom-out 🟡3) | Perbaiki: `scope` + `cardState` dipakai bersama (4.2, 8) |
| Uji 120 karyawan opsional (zoom-out 🟡4, design 🟡M3) | Perbaiki: syarat sebelum tenant ≥ 50 (5) |
| Kotak modul per orang mematahkan fallback E-02 (design 🔴B1) | Perbaiki: modul orang itu, fallback modul gap (4.3), test 9 |
| `aria-disabled` pada select tidak mencegah ganti (design M1) | Perbaiki: `disabled` (4.2), test 10 |
| Fokus hilang setelah solusi (design M2, N5) | Perbaiki: fokus + pengumuman (4.2), test 4 |
| Rencana tidak bisa ditugaskan membuat orang macet "Solusi belum jalan" (design M4) | Tunda `[⏳ DITERIMA]`: status mengikuti kartu; kartu juga tetap menampilkan tombol dan galat API-nya, jadi HR melihat masalahnya |
| Kasus `userId` tidak dikenal/hilang/gap berubah (design M5) | Perbaiki: 4.2 (select selalu tampil, "Pilih karyawan", `nextPerson` dari kosong) |
| Salinan aksi harus mencakup saran AI dan modul (design M6) | Perbaiki: 4.2 |
| Nama kembar (design M7) | Perbaiki: akhiran " (2)" |
| Gerbang "Tinjau" pakai `routeOpen` (zoom-out 🟢8, design N1); sesi terbaru saja (N2) | Perbaiki / dicatat di 4.5 |
| Ringkasan "Selesai" saat INA mati / ekspor LMS (design N3) | Dicatat `[⏳ DITERIMA]` di 4.2 |
| vitest tidak ada (design N4) | Perbaiki: 7 |
| Kutipan UAT dipotong (zoom-out tahap 5 + 8) | Perbaiki: 1 dan 4.6 kutipan penuh |
| Spek ditulis setingkat kode (zoom-out 🟢6), kunci + salinan redundan (🟢7) | Dipertahankan: spek dipakai langsung untuk implementasi; keduanya murah |

Review diff (langkah 5): `mattpocock-skills:code-review` dua sumbu (Standards, Spec) + ikan mas `egm-codebase-details` (lensa implementation-readiness).

| Temuan | Keputusan |
| --- | --- |
| `resolveSelection` yang terlambat menulis `userId` ke URL halaman lain (egm 🟡1) | Perbaiki: `onUnmounted` membuang respons, `router.replace` hanya di rute `review` |
| Fokus hilang setelah solusi di "Semua karyawan" (egm 🟡2, Spec a2) | Perbaiki: fokus + pengumuman juga untuk semua (4.2) |
| Spek "salinan" vs kode "catat userId" (Spec c1, egm 🟢7) | Spek diperbarui (4.2): turunkan ulang dari `userId` |
| `cardState` beda tanda tangan; kartu perbaikan tidak memakai `cardState` (Spec a1, a3) | Spek diperbarui (8); kartu perbaikan memakai logika setara, dicek test "Improvement Needs tidak aktif" |
| Celah test: ditahan, nama kembar, INA mati, fokus ke select, tanpa pengumuman awal, "Berikutnya" nonaktif, test 3 rapuh (egm 🟡3–6) | Perbaiki: 3 test baru + penguatan test 2, 3, 10. 409/hilang/ganti gap tetap tanpa e2e `[⏳ DITERIMA]` |
| Perubahan saat flag mati (Spec b1, egm 🟢13) | Status tersembunyi hanya saat flag menyala; pengamat kunci gap diterima (bagian 3) |
| `aria-label` "Tinjau " tanpa nama (egm 🟢12), komentar usang (🟢11), duplikasi query `reviewTo` (Standards 2), fixture test kembar (Standards 9), `!` vs fallback (Standards 7) | Perbaiki |
| Bentuk pilihan `string` dengan `semua`/''/null (Standards 4), `(items, sol)` berpasangan (Standards 3), `$el.focus()` (Standards 6), nama pendek | Dipertahankan: lingkup satu layar; tipe khusus menambah kode tanpa mencegah bug yang tercatat |
| Pemilih sebentar menampilkan orang gap lama saat ganti gap; muat ulang solusi tanpa `seq` (egm 🟢9–10, sudah ada sebelumnya) | Diterima `[⏳ DITERIMA]`: kartu kosong (`''`), tidak ada solusi yang salah orang |
| Branch bukan `feat/ewi-ELITMEN-xxx` (Standards) | Aturan sesi: branch `claude/project-thread-b5h6wa` |
