# Uji TNA terhadap BRD (paket UJI-TNA)

Status: draf v1, 10 Des 2026. Thread "Tutup gap uji TNA terhadap BRD". Base: `claude/project-thread-8m4hk7` (PR #72).

## 1. Tujuan

Validasi TNA 10 Des menyimpulkan TNA belum memenuhi BRD: dari 7 poin TNA, 1 terpenuhi, 3 sebagian, 3 belum diuji.
Uji gap yang ada (HR-07, HR-08, AT-03) hanya memeriksa tab dan tabel tampil. Paket ini:

1. Menambah uji yang membuktikan **angka** Gap Engine benar terhadap matriks DACUM, memakai data acuan dengan nilai
   harapan yang dihitung tangan (bagian 3).
2. Menulis kasus uji untuk butir BRD yang **belum ada di kode** sebagai uji tertunda (`it.todo`) beserta nilai harapannya,
   dan melaporkan gapnya ke user. Paket ini **tidak** membangun fitur baru (keputusan user ditanyakan lewat kartu 10 Des).
3. Menyiapkan protokol uji manusia untuk yang tidak bisa diotomasi: suara manusia, EliteMentor sungguhan, AIE-02.

Di luar cakupan: mengubah server staging/prod/demo, mengubah Gap Engine, membangun tahap POIME.

## 2. Sumber dan peta BRD → uji

BRD "Module 01 · Learning Needs Analysis" v1.0 (Drive 11suYhYobPLaMdGJOGGmPqNP9FYbaM4AWkdtGWZMMnDE), bagian TNA,
dengan amandemen hasil grilling di `ewi-grilling/brd/tna.md` (BT-3, BT-4, BT-7, BT-8; RG-2; BT-32).

| # | Butir BRD TNA | Kode sekarang | Uji di paket ini | Status setelah paket |
|---|---|---|---|---|
| 1 | Wawancara learner: pemahaman dan eksekusi **per tahap Plan–Evaluate** | Wawancara akar masalah per gap/target (B6), tidak per tahap | UJI-TNA-07 (tertunda) + protokol 5.2 | Gap kode, dilaporkan |
| 2 | Gap Engine vs DACUM (best performer) | `competencyGaps()` per kompetensi vs `required_score` kamus yang disahkan | UJI-TNA-01..04 (angka, unit + integrasi lewat jalur impor) | Teruji |
| 3 | Gap Identification: **Competency Lag per tahap** | Tidak ada dimensi tahap di kamus | UJI-TNA-05 | Dibangun B5b (flag `tna.stage_lag`, mati bawaan) |
| 4 | Gap Identification: **Curriculum Mismatch** (BT-3 modul presisi per learner, BT-10 gap tanpa materi ke HR) | LI memilih modul katalog per kompetensi; tidak ada laporan "gap tanpa materi" | UJI-TNA-06 (dibangun B5b), 06b (tertunda) | BT-10 dibangun, BT-3 masih gap |
| 5 | AC: engine menemukan **tahap gap terbesar** vs DACUM, ≥85% cocok rescoring ETA (BT-4) | Tidak ada keluaran tahap | UJI-TNA-05b (dibangun B5b) + protokol rescoring 5.4 | Keluaran ada; angka ≥85% butuh rescoring ETA manusia |
| 1b | Bukti berlabel pemahaman/eksekusi, skor ≥ 3 wajib bukti eksekusi (BT-7) | Tidak ada di kode (tidak ada label pemahaman/eksekusi di prompt, modul wawancara, maupun migrasi; dicek grep 10 Des) | UJI-TNA-10 (tertunda) | Dilaporkan |
| 5b | Prioritas Pareto = besar meleset × jumlah orang × kepentingan DNA (BT-30) | `rankFindings()` untuk Training Needs, dashboard, dan Library. Papan gap tetap diurutkan menurut besar gap (RV-3.18) | UJI-TNA-11 | Dibangun RV-3.19 (`rv-3-19-prioritas-pelatihan.md`) |
| 6 | Pemisahan training vs non-training | AIE-01 lulus; klasifikasi akhir dipilih HR | Tidak ada tambahan | Terpenuhi |
| 7 | Arahkan otomatis ke EliteMentor (Persona 17) | HR klik "Tugaskan di EliteMentor"; CTA learner lewat LTI di Rencana belajar; tidak ada notifikasi berisi CTA EliteMentor (email pengingat L&D menautkan ke ELGOS) | KY-05/06 (em-sim, sudah ada) + protokol EM sungguhan 5.3 | Sebagian; handoff otomatis dan CTA notifikasi = gap kode |
| – | AC Voice: STT/TTS lancar | Uji pakai mikrofon palsu | Protokol suara manusia 5.1; E-12 UJI-TNA-08 | Menunggu uji manusia |
| – | Kualitas ringkasan AI (dasar gap) | AIE-02 BLOCKED | Protokol 5.4 (rubrik `aie-02-rubrik.md`) | Menunggu penilai |

## 3. Data acuan v1 dan nilai harapan

Berkas: `apps/api/tests/fixtures/tna-acuan/acuan-v1.js`. Nilai harapan dihitung tangan di tabel ini, lalu disalin ke
objek `HARAPAN`. Mengubah data berarti menghitung ulang tabel ini; jangan menyalin keluaran engine.

### 3.1 Matriks DACUM (Job Role Service Delivery L1)

| Kode | Kompetensi | Skor minimal | Tahap (POIME, belum ada di kamus) | Disahkan |
|---|---|---|---|---|
| ST-A1 | Klasifikasi prioritas insiden | 3 | Plan | ya |
| ST-B3 | Koordinasi shift | 3 | Organize | ya |
| ST-A2 | Eskalasi insiden P2 sesuai SOP | 3 | Implement | ya |
| ST-B2 | Pemantauan antrean tiket | 2 | Monitor | ya |
| ST-B1 | Analisis akar masalah (5 Whys) | 3 | Evaluate | ya |
| ST-X9 | Kompetensi draf belum disahkan | 3 | Plan | **tidak** (harus diabaikan) |

### 3.2 Skor terbaru per learner (0–4)

L1-01..04 tim SPV-A, L1-05..06 tim SPV-B. L1-06 belum dinilai. Dua skor lama (1 Okt) diganti skor 10 Nov.

| Learner | ST-A1 | ST-B3 | ST-A2 | ST-B2 | ST-B1 |
|---|---|---|---|---|---|
| L1-01 | 3 | 3 | 2 (lama 0, ditulis sesudahnya) | 2 | 1 |
| L1-02 | 2 (lama 4, ditulis sesudahnya) | 3 | 2 | 3 | 1 |
| L1-03 | 3 | – | 1 | 2 | 2 |
| L1-04 | 4 | 3 | 3 | 1 | 1 |
| L1-05 | 2 | 2 | 1 | 2 | 2 |

### 3.3 Gap kompetensi, cakupan HR (6 orang)

Rumus (spek B5 R2–R4): aktual = rata-rata skor terbaru; gap = maks(0, target − aktual); persen = skor/4×100 dibulatkan;
Pareto = urut gap menurun, kumulatif = Σgap s.d. baris / Σgap, 2 desimal, hanya baris gap > 0.

| Kode | Aktual | Gap | Aktual % | Gap % | Dinilai | Di bawah target | Kumulatif |
|---|---|---|---|---|---|---|---|
| ST-B1 | 7/5 = 1,4 | 1,6 | 35 | 40 | 5 | 5 | 1,6/3,25 = 0,49 |
| ST-A2 | 9/5 = 1,8 | 1,2 | 45 | 30 | 5 | 4 | 2,8/3,25 = 0,86 |
| ST-B3 | 11/4 = 2,75 | 0,25 | 69 | 6 | 4 | 1 | 3,05/3,25 = 0,94 |
| ST-A1 | 14/5 = 2,8 | 0,2 | 70 | 5 | 5 | 2 | 1 |
| ST-B2 | 10/5 = 2,0 | 0 (target 2) | 50 | 0 | 5 | 1 | – |

Ringkasan HR: 4 gap kompetensi, 2 gap OKR, total 6, top-4 share 1, 1 kompetensi belum disahkan.

### 3.4 Gap kompetensi, cakupan atasan SPV-A (4 orang, AT-03)

| Kode | Aktual | Gap | Aktual % | Gap % | Dinilai | Di bawah target | Kumulatif |
|---|---|---|---|---|---|---|---|
| ST-B1 | 5/4 = 1,25 | 1,75 | 31 | 44 | 4 | 4 | 0,64 |
| ST-A2 | 8/4 = 2,0 | 1 | 50 | 25 | 4 | 3 | 1 |
| ST-A1 | 3,0 | 0 | 75 | 0 | 4 | 1 | – |
| ST-B3 | 3,0 | 0 | 75 | 0 | 3 | 0 | – |
| ST-B2 | 2,0 | 0 | 50 | 0 | 4 | 1 | – |

Baris gap 0 diurutkan menurut nama (Klasifikasi, Koordinasi, Pemantauan). Data L1-05/L1-06 tidak boleh terlihat.

### 3.5 Gap OKR periode 2026-11

| Metrik | Cakupan | Target | Rata-rata realisasi | Selisih | Meleset / total |
|---|---|---|---|---|---|
| Waktu eskalasi P2 (lower, menit) | HR | 30 | 173/5 = 34,6 | 4,6 | 3/5 |
| Laporan pasca-insiden tepat waktu (higher, %) | HR | 95 | 365/4 = 91,25 | −3,75 | 2/4 (L1-04 = 95 persis, tercapai) |
| Waktu eskalasi P2 | SPV-A | 30 | 138/4 = 34,5 | 4,5 | 2/4 |
| Laporan pasca-insiden tepat waktu | SPV-A | 95 | 275/3 = 91,67 | −3,33 | 1/3 |
| CSAT | semua | 90 | – | – | 0 → tidak tampil |
| Waktu eskalasi P2, periode 2026-10 (L1-02 60, L1-04 55) | semua | 30 | – | – | tidak boleh ikut: papan memakai periode terbaru |

### 3.6 Harapan BRD yang belum dibangun

- Competency Lag per tahap (HR): Plan 0,2 · Organize 0,25 · Implement 1,2 · Monitor 0 · Evaluate 1,6 → tahap gap terbesar
  tim = **Evaluate**.
- Tahap gap terbesar per learner (skor minimal − skor): L1-01 Evaluate, L1-02 Evaluate, L1-03 Implement, L1-04 Evaluate,
  L1-05 Implement. Data dibuat tanpa seri; aturan seri harus diputuskan saat fitur dirancang.
- Curriculum Mismatch: katalog berisi materi ST-A2 dan ST-B3 → gap tanpa materi = ST-B1, ST-A1 (dilaporkan ke HR
  sebagai kebutuhan materi baru, BT-3).

### 3.7 Prioritas kebutuhan training (BT-30, RV-3.19)

Masukannya `TEMUAN` di berkas data acuan: temuan training yang disetujui HR. Besar meleset = selisih dari target ÷ target
(3.5); temuan dari gap asesmen tidak punya target kinerja dan dihitung 0,25. Skor = jumlah besar meleset semua orang ×
kepentingan. Keempat kompetensi berjenis jabatan, jadi tanpa pengali kompetensi inti. Total skor 8,55.

| Kode | Kepentingan | Besar meleset per orang | Skor | Bagian | Kumulatif |
|---|---|---|---|---|---|
| ST-A2 | 5 | L1-01 15/30, L1-03 10/30, L1-05 5/30; jumlah 1 | 5,00 | 0,58 | 0,58 |
| ST-A1 | 4 | L1-02 dan L1-05 tanpa target; jumlah 0,5 | 2,00 | 0,23 | 0,82 |
| ST-B1 | 5 | L1-01 15/95, L1-05 5/95; jumlah 0,211 | 1,05 | 0,12 | 0,94 |
| ST-B3 | 2 | L1-05 tanpa target; 0,25 | 0,50 | 0,06 | 1 |

## 4. Kasus uji otomatis

| ID | Lapis | Berkas | Yang dibuktikan |
|---|---|---|---|
| UJI-TNA-01 | Unit | `apps/api/tests/unit/tna-acuan.test.js` | `competencyGaps()` atas data acuan = tabel 3.3 persis (urutan, angka, Pareto); kompetensi draf diabaikan; skor terbaru dipakai |
| UJI-TNA-02 | Integrasi (Postgres) | `apps/api/tests/integration/tna-acuan.test.js` | Jalur HR penuh: impor kamus DACUM (CSV, sumber `dacum`) → sahkan → impor hasil DNA (CSV) → impor kinerja → `GET /api/tna/gaps/competencies` = tabel 3.3 |
| UJI-TNA-03 | Integrasi | idem | Atasan SPV-A (AT-03) melihat tabel 3.4 dan OKR SPV-A tabel 3.5; tidak melihat L1-05/06 |
| UJI-TNA-04 | Integrasi | idem | `GET /gaps/okr` = tabel 3.5 (HR); `GET /gaps/summary` = ringkasan 3.3 |
| UJI-TNA-05/05b | Unit + integrasi + e2e + regresi | `tna-acuan.test.js` (unit, integrasi), `apps/web/e2e/tna-tahap.spec.ts`, regresi TNA-05 | Competency Lag per tahap + tahap gap terbesar tim dan per karyawan = 3.6. Dibangun B5b (`docs/designs/b5b-gap-per-tahap.md`), flag `tna.stage_lag` |
| UJI-TNA-06 | Unit + integrasi + e2e + regresi | idem, regresi TNA-06 | Curriculum Mismatch = 3.6 (ST-B1, ST-A1). 06b (pemilihan modul per karyawan, BT-3) tetap tertunda |
| UJI-TNA-07 | Unit, `it.todo` | idem | Pertanyaan wawancara menggali tiap tahap Plan–Evaluate. Tertunda |
| UJI-TNA-10 | Unit, `it.todo` | idem | Label bukti pemahaman/eksekusi (BT-7). Tertunda |
| UJI-TNA-11 | Unit | idem | `rankFindings()` atas `TEMUAN` = tabel 3.7 persis (urutan, skor, bagian, kumulatif). Dibangun RV-3.19 |
| UJI-TNA-08 | E2E | `apps/web/e2e/iv-suara.spec.ts` (sudah ada, PR #72) | E-12: penghitung naik per giliran pertanyaan AI di mode suara, termasuk giliran disela. Dicek ulang di paket ini |
| UJI-TNA-09 | Regresi (gerbang) | `tests/regresi/kasus-tna.mjs` (TNA-01..06), data `apps/api/scripts/seed-regresi-tna.js` | Angka di layar: gap kompetensi HR (TNA-01) dan atasan (TNA-02), gap OKR (TNA-03), detail gap terbesar + bukti (TNA-04), lag per tahap + tahap gap terbesar tim dan per karyawan (TNA-05), Curriculum Mismatch (TNA-06; flag `tna.stage_lag` hanya di tenant acuan). Tenant terpisah `acuan`, akun `acuan-hr`/`acuan-spv` di `token.mjs` |

## 5. Protokol uji manusia

Ditulis terpisah di `docs/designs/uji-tna-brd-protokol-manusia.md`:
- 5.1 Uji suara dengan suara manusia (headset, 3 penguji, E-12, AC Voice).
- 5.2 Wawancara per tahap (rubrik apakah AI menggali Plan–Evaluate; saat ini diharapkan GAGAL, menjadi bukti gap).
- 5.3 CTA dan handoff ke EliteMentor sungguhan (butuh EM ter-deploy + LTI terdaftar; prasyarat runbook `em-lti-platform.md` §13).
- 5.4 AIE-02 kualitas ringkasan AI (rubrik `aie-02-rubrik.md`, sampel dari sesi UAT 11 Des) dan rescoring ETA untuk AC TNA.

## 6. Koordinasi suite gerbang

Thread "Jadikan suite regresi gerbang staging dan prod" memindahkan suite UAT ke `tests/regresi` di PR #72. Kasus
UJI-TNA-09 masuk ke sana, bukan suite terpisah. Uji unit/integrasi di `apps/api/tests` otomatis ikut gerbang `npm test`.

## 7. Daftar perubahan

- [x] `apps/api/tests/fixtures/tna-acuan/acuan-v1.js`
- [x] `apps/api/tests/unit/tna-acuan.test.js` (UJI-TNA-01, 05–07, 10, 11)
- [x] `apps/api/tests/integration/tna-acuan.test.js` (UJI-TNA-02..04, termasuk tenant pembanding dan detail atasan)
- [x] Cek ulang E-12 (UJI-TNA-08): `iv-suara.spec.ts` "A2" 2/2 lulus di base PR #72
- [x] `docs/designs/uji-tna-brd-protokol-manusia.md`
- [x] UJI-TNA-09: `tests/regresi/kasus-tna.mjs`, `apps/api/scripts/seed-regresi-tna.js`, `token.mjs` (akun acuan), `jalankan.sh` (satu baris seed)

## 8. Asumsi

- [⚠️ BELUM TERVERIFIKASI] Tahap POIME untuk tiap kompetensi DACUM SD L1 v2.1 belum tersedia; apakah DACUM asli
  memetakan tugas ke tahap belum dicek dengan pemilik DACUM.
- [⏳ DITERIMA] Uji angka memakai cakupan tim (rata-rata), sesuai spek B5 R2. Tahap gap terbesar per learner (AC) baru
  bisa diuji setelah fitur tahap ada.
- Keputusan terbuka untuk fitur tahap (bukan paket ini): aturan agregasi beberapa task/kompetensi dalam satu tahap
  (jumlah, rata-rata, atau maks), dimensi Job Function (BT-8: tahap × Job Function), dan aturan seri tahap terbesar.

## 9. Triase review egm spek (ikan mas, 10 Des)

Reviewer menghitung ulang semua nilai harapan: tidak ada selisih. Temuan dan keputusan:

| # | Temuan | Keputusan |
|---|---|---|
| 1 Berat | Baris asesmen lama ditulis sebelum baris baru, implementasi "baris terakhir menang" tetap lulus | Perbaiki: baris lama dipindah sesudah baris baru; uji mutasi "baris terakhir menang" kini merah (3 gagal) |
| 2 Berat | BT-8 per task × Job Function, data satu kompetensi per tahap tidak membedakan agregasi | Tunda: dicatat sebagai keputusan terbuka (bagian 8); data ditambah saat fitur tahap dirancang |
| 3 Berat | BT-7 tanpa uji | Perbaiki: UJI-TNA-10 (tertunda) |
| 4 Sedang | BT-3 tertukar BT-10 | Perbaiki: rujukan dipisah, UJI-TNA-06b (pemilihan modul per learner) |
| 5 Sedang | Pareto BRD (BT-30) tidak teruji, `kepentingan` tidak dipakai | Perbaiki: UJI-TNA-11 (tertunda) dan baris 5b tabel 2 |
| 6 Sedang | Data tidak membedakan beberapa implementasi salah | Sebagian: realisasi = target (L1-04 Laporan 95) dan periode lama 2026-10 ditambah; toleransi KPI tetap 0 (aturan toleransi diuji di uji PM-1 yang ada); gapPct/top4Share ditolak untuk paket ini: rumus alternatif gapPct hanya berbeda ±1 karena pembulatan, dan top4Share=1 tetap benar di data ini; dicatat sebagai keterbatasan data |
| 7 Sedang | Multi-tenant dan privasi atasan tanpa asersi | Perbaiki: tenant pembanding (kode sama, skor 0) + asersi 404 lintas tenant; detail atasan berisi tepat 4 anggota |
| 8 Sedang | UJI-TNA-02 kurang rinci | Perbaiki: rincian ada di berkas uji (header CSV template, flag, pengesahan parsial) |
| 9 Ringan | Penomoran butir tidak konsisten | Perbaiki: komentar fixture merujuk "usulan BRD butir n" dan tabel 3.3–3.6 |

## 10. Bukti mutasi (uji bisa merah)

Uji ini menguji kode yang sudah ada, jadi langkah merah TDD dibuktikan dengan mutasi sementara pada kode produksi
(dikembalikan sesudahnya):

| Mutasi | Uji | Hasil |
|---|---|---|
| `latestScores`: baris terakhir menang (abaikan tanggal) | unit tna-acuan | 3 gagal |
| `peopleWithGap`: `<` diganti `<=` | unit tna-acuan | 2 gagal |
| Kompetensi belum disahkan ikut dihitung | unit tna-acuan | 5 gagal |
| Papan memakai periode tertua | integrasi tna-acuan | 3 gagal |
