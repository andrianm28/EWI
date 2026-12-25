# PK-U3 · Paket DACUM: satu unggahan mengisi jabatan, jenjang, job function, kamus, dan library modul

Status: v2, 11 Des 2026 (malam), setelah review spek egm (zoom out, pemahaman, kritik desain, siap implementasi; triase
di `docs/designs/egm-review/pk-u3/spek.md`). Thread "Bangun unggah DACUM satu paket".
Base: `claude/project-thread-zb738a` (PR #76, rantai #72 → #75 → #76). Tidak ada tiket ELITMEN; paket ini butir PK-U3
rencana perbaikan UAT (lihat Konteks).

Penanda: `[⚠️ BELUM TERVERIFIKASI]` = asumsi yang belum dibuktikan; `[⏳ DITERIMA]` = risiko yang sengaja diterima, dengan test.

## 0. Konteks

- **UAT 11 Des 2026**: uji penerimaan ELGOS oleh HR dan atasan Elitery (penguji Bayu, Dimas, Sari, nama contoh; permintaan dari product
  owner). Rekaman, MoM, dan analisa di folder proyek `elgos-eksekusi/uat-11des/` (tidak di repo). Kode U-xx = temuan di
  `analisa-uat-11des.md`; stempel waktu (mis. 1:17:17) = posisi di rekaman.
- **Rencana perbaikan** (GDoc "Rencana Perbaikan Temuan UAT ELGOS 11 Des 2026", salinan `rencana-perbaikan-uat-11des.html`):
  paket kerja PK-U0..PK-U11 menuju uji ulang **Selasa 15 Des 2026**. Cadangan yang disepakati: bila agen belum selesai
  **Senin 14 Des**, uji ulang memakai workbook yang disiapkan tim ETA (Elite Academy, tim pengembang ELGOS).
- **Keputusan user**: D1 (11 Des) "Workbook package + DACUM agent" = bagian 2. D4 (semua impor ke menu Admin) masih terbuka,
  jadi titik masuk dibuat mudah dipindah.
- **DACUM** (Developing A Curriculum): lokakarya analisis jabatan yang menghasilkan fungsi kerja, tugas, butir KSA
  (Knowledge, Skill, Attitude), dan kurikulum. Di ETA berupa form Tool 1 (JCM, Job Competency Model), Tool 2 (Learning
  Curriculum, konsolidasi KSA), Tool 3 (Learning Road Map).

## 1. Masalah

Di UAT, fungsi 1 (impor DACUM) memakan hampir satu jam:

- U-01: berkas DACUM asli `DACUM_Service Delivery_v2.1.xlsx` (7 lembar form) ditolak "Judul kolom tidak boleh kembar",
  karena importer membaca lembar pertama sebagai satu tabel (`imports/parse.js`).
- U-04: HR harus menjalankan 4 impor berurutan (Jenjang & program → Job function → Kamus → Library modul) lalu Sahkan,
  sebagian lewat URL tersembunyi `/m/dna`.
- U-06/U-07: jenjang tidak bisa ditambahkan ke jabatan yang sudah berjenjang (`kinds/job-levels.js`), jadi jenjang ketiga
  ditambah dari backend. Jenjang harus tiga: Junior/Senior/Lead = Basic/Intermediate/Advanced.
- U-10: dua unggahan bersamaan belum dicek.
- U-20: modul (mis. ST-B1) tidak tertelusur ke kompetensinya.

Permintaan product owner (1:17:17, 2:35:40): **satu unggahan hasil DACUM langsung mengisi kamus kompetensi, jenjang, learning
program, dan learning module**; format DACUM tiap perusahaan berbeda, jadi butuh pengubah format agentik (2:45:59).

## 2. Tujuan dan di luar cakupan

1. **Paket DACUM** (deterministik, dikirim lebih dulu): satu workbook format ELGOS untuk **satu jabatan** berisi jabatan,
   jenjang, job function, kamus kompetensi, dan library modul KSA. Unggah → pratinjau per lembar → simpan **sekaligus dalam
   satu transaksi**. Mengisi jabatan baru atau menyelaraskan jabatan yang sudah ada, termasuk **menambah jenjang**.
2. **Ubah DACUM** (konversi): HR mengunggah DACUM mentah, ELGOS membuat Paket DACUM darinya, HR melihat pratinjau yang sama,
   boleh mengunduh workbook hasilnya untuk dikoreksi, lalu menyimpan. Dua jalur: pengenal form ETA (deterministik) dan
   agen AI Bedrock (format lain).

"Learning program" dalam permintaan product owner = **Program Wajib per jenjang** (lembar Jenjang) + **Level Program per
kompetensi/modul** (lembar Kamus/Modul). Keduanya sudah ada di model data (RG-1, B4).

Di luar cakupan: lembar course katalog (tetap lewat impor Katalog course yang lulus di UAT 1b; review egm: mengganti
pemetaan course lintas jabatan berisiko); membuat DACUM dari job desc; job family/stream; memindah impor lain ke Admin
(PK-U4); menghapus apa pun; kompetensi inti tanpa jabatan; lebih dari satu jabatan per paket; urungkan (undo) paket.

## 3. Istilah

- **Paket DACUM**: workbook `.xlsx` format ELGOS untuk satu jabatan (bagian 4).
- **DACUM mentah**: berkas hasil lokakarya DACUM dalam format apa pun.
- **Ubah DACUM**: proses DACUM mentah → Paket DACUM, lewat pengenal form ETA atau agen AI.
- **Level Program**: tingkat kurikulum `basic | intermediate | advanced` (B/I/A) sebuah kompetensi atau modul.
  **Program Wajib**: Level Program yang wajib dilulusi di satu jenjang.
- **Jenjang**: jenjang karier dalam jabatan (mis. Junior, Senior, Lead), urutan dari terendah.
- **Rumpun**: kelompok kompetensi (mis. Specific Technical). **Tahap**: tahap kerja Plan/Organize/Implement/Monitor/Evaluate (B5b).
- **Modul LI**: modul belajar di Learning Intervention (B13), berisi butir K/S/A.

## 4. Format workbook Paket DACUM

Nama lembar dicocokkan setelah huruf kecil dan spasi dirapikan, termasuk sinonim di kurung. Baris judul = baris berisi
pertama. Judul kolom dikenali lewat `suggestMapping` dengan daftar `fields` jenis impor lama (tidak ada langkah pemetaan
manual). Lembar `Petunjuk` dan lembar lain diabaikan. Kolom * wajib. Batas: berkas ≤ 10 MB (body), ≤ 50 MB setelah dibuka,
≤ 200 kolom dan ≤ 5.000 baris per lembar (pengaman parser lama).

| Lembar | Kolom | Aturan |
|---|---|---|
| `Jabatan` (`job role`) | Job Role*, Divisi, Deskripsi | Tepat satu baris. Nama ≤ 255. |
| `Jenjang` (`level`) | Jenjang*, Urutan, Program Wajib | 1..n baris (template dan Ubah DACUM: 3, Junior/Senior/Lead). Nama ≤ 64, unik. Urutan mulai 1; kosong = urutan baris. |
| `Job Function` (`jf`, `fungsi kerja`) | No*, Job Function* | Opsional. No 1–999 unik, nama ≤ 255 unik. |
| `Kamus` (`kamus kompetensi`) | Kode*, Kompetensi*, Jenis, Rumpun, Level Program, Jenjang, Definisi, Indikator, Skor Minimal, Kepentingan, Tahap, Job Function | Satu baris = satu kompetensi. Kode ≤ 32 karakter, unik di paket (tanpa huruf besar/kecil). Jenis `jabatan` (default) atau `inti` (inti yang terikat jabatan ini). Jenjang harus ada di lembar Jenjang atau jabatan. Tahap hanya dibaca bila flag `tna.stage_lag` menyala. Job Function = nomor di lembar JF atau JF jabatan. Skor Minimal 0–4 dan Kepentingan 1–5 (5 paling penting) diisi SME. Kosong = belum diisi: kompetensi baru memakai 3, angka kompetensi yang sudah ada tidak berubah, dan pratinjau menghitung yang kosong (RV-3.19). Aturan nilai sama dengan impor Kamus (drift: yang dibagi pakai = daftar pilihan `CHOICES`; pemeriksaan ditulis ulang dengan pesan sama, ekstraksi validator bersama = tindak lanjut). |
| `Modul` (`library modul`, `ksa`) | Kode Modul*, Tipe Butir*, Butir*, Nama Modul, Level, Rumpun, Tujuan | Satu baris = satu butir K/S/A. Bila Kode Modul = Kode di Kamus: kolom kosong diisi dari kamus (Nama = Kompetensi, Level = Level Program, Rumpun, Tujuan = Definisi) dan modul ditautkan ke kompetensi itu (U-20). Kode lain wajib Nama + Level di baris pertamanya. Level kosong di keduanya = galat. Validasi per modul mengikuti aturan `checkGroup` impor Library modul (drift: disalin, bukan dipanggil). |

Template `GET /template.xlsx`: lima lembar + `Petunjuk`, contoh sintetis (bukan data Elitery).

## 5. Penyelarasan dengan data yang ada

Satu jabatan, cocok nama tanpa huruf besar/kecil (ejaan nama lama dipertahankan). Paket **tidak pernah menghapus**.
Setiap galat di lembar mana pun → simpan ditolak (all-or-nothing).

| Entitas | Kunci | Baru | Sudah ada |
|---|---|---|---|
| Jabatan | nama | dibuat | dipakai; Divisi/Deskripsi berbeda = peringatan, tidak diubah |
| Jenjang | nama | **hanya ditambah di atas jenjang tertinggi**: `level_order = max + 1, +2, …` urut paket | Program Wajib berbeda → diubah + peringatan. **Galat** bila jenjang baru diletakkan di antara/di bawah jenjang lama, atau urutan jenjang lama di paket berbeda dari DB |
| Job function | No | dibuat | nama berbeda → diubah + peringatan; **galat** bila nama baru sudah dipakai JF lain (tukar nama) |
| Kompetensi | Kode (huruf kecil), lalu nama + jenjang bila kompetensi lama belum berkode. Nama unik per (nama, jenjang) di paket (T4: satu kompetensi bernama sama per jenjang) | dibuat, sumber `dacum` | kolom berbeda di antara: nama, definisi, indikator, skor, kepentingan, rumpun, level program, tahap, kode (bila cocok lewat nama) → diubah, **pengesahan direset** (A7), versi naik; peringatan menyebut jumlah kompetensi yang sudah punya asesmen. **Galat** bila Jenjang/Jenis di paket berbeda dari DB atau kode baru dipakai kompetensi lain. Sumber tidak diubah. Kolom Job Function diisi → pemetaan diganti. Baris yang menunjuk kompetensi pensiun dilewati dengan peringatan (`rv-3-17-koreksi-data.md` 7.3) |
| Modul LI | Kode Modul (huruf besar), per tenant | dibuat, tertaut ke jabatan + kompetensi | nama/level/rumpun/tujuan/butir diganti isi paket; tautan **ditambah** untuk jabatan ini dan kompetensinya, tautan ke jabatan/kompetensi lain **dipertahankan**. Modul yang juga tertaut ke jabatan lain → peringatan "butirnya ikut berubah untuk jabatan X". Modul milik kompetensi pensiun atau baris kamus yang dilewati ikut dilewati |

Peringatan tidak memblokir. Pratinjau menampilkan semua galat dan peringatan.

**Sahkan**: paket tidak mengesahkan kamus. Kompetensi baru/berubah menunggu Sahkan HR di layar kamus seperti biasa
(A8; review egm: kotak Sahkan otomatis melemahkan A8 dan peran aktif Admin bukan HR). Pratinjau dan pesan sukses
menyebut "N kompetensi menunggu Sahkan HR".

## 6. Arsitektur

Modul `apps/api/src/modules/dacum/`:

- `workbook.js`: `readSheets(buffer)` → `[{ name, grid: [{ n, vals }] }]` semua lembar (pengaman ukuran parser lama,
  diekstrak dari `imports/parse.js`; `parseUpload` tidak berubah perilakunya), sel gabungan diisi ke kanan/bawah untuk
  pengenal ETA; `writePackage(pkg)` → buffer xlsx
  (string apa adanya, tidak pernah rumus; sel berawalan `= + - @` diberi format Teks `@` supaya nilainya tetap sama saat dibaca ulang dan Excel tidak menganggapnya rumus saat disunting) [drift implementasi: semula apostrof, yang mengubah nilai];
  `writeSheets(sheets)` → buffer xlsx lembar mentah apa adanya (unduh workbook hasil Ubah DACUM, termasuk baris bergalat).
  [drift: `tableOf(grid)` → `{ headers, rows }` (judul kembar = galat lembar) ada di `package.js`.]
- `package.js` (murni): `readPackage(sheets, { stageLag })` → `{ pkg, errors }`; `planPackage(pkg, snapshot)` →
  `{ plan, summary, errors, warnings, sample }`. Tipe di bagian 6.1.
- `eta-format.js` (murni): `recognizeEta(sheets, { jobRole })` → `Package | null` (bagian 6.2).
- `convert.js`: `convertDacum({ buffer, jobRole, ai, agentOn, onUsage })` → `{ method: 'eta'|'ai', pkg, sheets, usage }`; pencatatan biaya best-effort (gagal catat tidak membuang hasil AI).
  Keluaran AI dan ETA lewat `writePackage` → `readSheets` → `readPackage` (satu jalur validasi). Jabatan di paket selalu
  ditimpa `jobRole` pilihan pengguna (keluaran AI tidak dipercaya menentukan jabatan).
- `jobs.js`: tugas konversi di memori proses: `start(key, fn)`, `get(key, id)`; id UUID acak; kunci = tenant + pengguna;
  kedaluwarsa 30 menit (dibersihkan saat diakses); maksimal 1 tugas berjalan per tenant dan 2 di seluruh proses (409
  `CONVERT_BUSY`); buffer dibuang setelah selesai; jam disuntikkan untuk test.
  [⏳ DITERIMA: restart API menghapus tugas berjalan; satu instance API. Test unit.]
- `routes.js`: `dacumRouter({ stores, audit, flags, entitlements, guard, ai, aiConfig, jobs })` (drift: `guard` menggantikan `mount`; dipasang di `/dna/dacum-package` dan `/tenant-admin/dacum-package`).

### 6.1 Tipe

```js
// Package (hasil readPackage, AI, atau ETA)
{ jobRole: { name, division, description },
  levels: [{ name, order, programTier }],
  jobFunctions: [{ order, name }],
  competencies: [{ code, name, kind: 'job'|'core', stream, programTier, careerLevel, definition, indicators: [],
                   requiredScore, importance, stage, jobFunctions: [order] | null, row }],
  modules: [{ code, name, level, stream, objective, competencyCode, items: [{ kind: 'K'|'S'|'A', text }], row }] }
// Snapshot (stores.dacum.snapshot)
{ jobRole: { id, name, division, description, levels: [{ id, name, levelOrder, requiredProgramTier }] } | null,
  jobFunctions: [{ id, order, name }], competencies: [{ id, code, name, kind, careerLevelId, definition, indicators,
  requiredScore, importance, stream, programTier, stage, assessed, retired }], 
  modules: Map(code -> { id, jobRoles: [{ id, name }] }) }
// Plan (dijalankan applyPlan berurutan; ref = kunci entitas yang dibuat di transaksi yang sama)
{ jobRole: { create: {...} } | { id },
  levels: { add: [{ name, order, programTier }], tier: [{ id, programTier }] },
  jobFunctions: { create: [{ order, name }], rename: [{ id, name }] },
  competencies: { create: [{ ...fields, jobFunctions }], update: [{ id, patch, jobFunctions }] },
  modules: [{ code, name, level, stream, objective, items, competencyCode }],
  }
// summary: { jobRole: 'baru'|'ada', levels|jobFunctions|competencies|modules: { created, updated, unchanged }, items }
// errors/warnings: [{ sheet, row|null, message }]; sample: 10 kompetensi pertama { code, name, programTier, status }; status 'dilewati' = pensiun
```

### 6.2 Pengenal form ETA (layout v2.x)

| Sumber | Paket |
|---|---|
| Lembar bernama `tool 1 - jcm` (bukan `- note`): sel angka pertama di baris (1 atau `1.0`) yang diikuti teks bukan angka di sel kanannya; kolom JOB ROLE di kiri boleh berisi (sel gabungan) dan baris judul tahap 1..5 dilewati | Job Function No n, nama sel kanan [drift: berkas asli menaruh nomor di kolom B, nama di C] |
| Lembar `tool 2 - lc ksa consolidation`: baris judul berisi `LEVEL`, `COURSE`, `KSA`, `CONTEXT`, `CODING`, `LEARNING TOPIC`, `LEARNING OBJECTIVE` (kolom `SUB STREAMING` opsional) | satu baris = satu butir |
| COURSE (kode `XX-B1`) | Kode kompetensi = Kode Modul |
| LEARNING TOPIC / LEARNING OBJECTIVE (pertama per kode) | Kompetensi / Definisi; Nama Modul / Tujuan |
| huruf tingkat kode (B/I/A) | Level Program dan Level modul (kolom LEVEL per butir diabaikan, sesuai konversi tangan UAT) |
| SUB STREAMING | Rumpun |
| KSA (K/S/A) + CONTEXT | Tipe Butir + Butir; Indikator kompetensi = CONTEXT unik |
| digit pertama tiap kode di CODING (`1.1.a//4.1.b`) | Job Function kompetensi (hanya nomor yang ada di Tool 1) |
| Lembar `tool 3 - learning road map` (`XX-B1 · Nama`) | nama kompetensi bila LEARNING TOPIC kosong |
| — | Jenjang: Junior/Senior/Lead, Program Wajib basic/intermediate/advanced; Jenis jabatan. Skor Minimal dan Kepentingan dibiarkan kosong karena form tidak memuatnya (RV-3.19; semula 3 dan 4) |

Tidak dikenali (lembar atau judul kolom tidak ada) → `null`.

### 6.3 Store dan transaksi

Store lama mendapat parameter opsional `{ transaction }` (kompatibel; tanpa itu membuka transaksi sendiri seperti
sekarang): `createJobRole`, `createJobFunction`, `createCompetency`, `updateCompetency` (kini juga `indicators`, menaikkan
`version`), `setCompetencyJobFunctions`, `li.upsertModules` (opsi baru `transaction` dan `additiveLinks`: tautan jabatan/kompetensi lain
dipertahankan), dan baru `dna.appendLevels(tenantId, jobRoleId, levels, { transaction })`,
`dna.setLevelTier(...)`, `dna.renameJobFunction(...)`.
`stores.dacum` (`db/dacum-stores.js`): `snapshot(tenantId, name, { transaction })` dan
`withPackageLock(tenantId, fn)` = `sequelize.transaction` terkelola + `pg_advisory_xact_lock(hashtextextended('dacum:'||tenant,0))`
(satu kunci per tenant: modul unik per tenant, U-10) + `SELECT … FOR UPDATE` baris jabatan bila ada.
`applyPlan` (di `modules/dacum/apply.js`) mengorkestrasi store di dalam transaksi itu. Pelanggaran unik → 409 `CONFLICT`.
Tidak ada SQL tulis yang disalin (review egm).

### 6.4 Riwayat

Unggahan membuat batch `import_batches` (`submodule 'dna'`, `kind 'dna_dacum_package'`, `rows` = lembar terurai
terenkripsi seperti impor lain, `headers` = nama lembar). Simpan memperbarui batch `committed` dengan
`options { jobRoleId }` dan `result { imported: jumlah kompetensi di paket, ...summary }`. Ringkasan Admin
(`tenant-admin` `jobRoleRows`) ikut membaca jenis ini sehingga kartu "1. Model kompetensi" menampilkan berkas paket.
Riwayat impor di `/m/dna` (ImportPanel) tidak menampilkannya (bukan jenis `KINDS`).

### 6.5 Agen AI

Kontrak penyedia baru `convertDacum({ sheetsText, jobRole })` → `{ package, usage }`. Bedrock: operasi `convert_dacum`,
`MAX_TOKENS` 32000, batas waktu per operasi 300 dtk (peta timeout per operasi), tanpa coba ulang bila `stopReason`
`max_tokens` (galat "DACUM terlalu besar untuk diubah AI"), satu coba ulang format. Keluaran JSON = `Package` tanpa
`row`; `requiredScore` dan `importance` hanya diisi bila angkanya tertulis di DACUM pada skala 0–4 dan 1–5, selain itu
`null` (RV-3.19). Teks lembar: sel berisi per baris dipisah tab, lembar kosong dibuang, maks 150.000 karakter (lebih → galat 413
`DACUM_TOO_LARGE`). Stub: `AI_ERRORS.unavailable()`. Pemakaian token dicatat `stores.aiUsage.record` (submodule `dna`,
session null) juga saat gagal (`err.usage`); **migrasi** menambah `convert_dacum` ke CHECK `ai_usage_logs.operation`
(dengan `down`). Data: DACUM mentah bisa memuat nama narasumber; layar memberi tahu bahwa isi berkas dikirim ke layanan
AI (Bedrock, wilayah sesuai konfigurasi PD-2b) sebelum unggah.

## 7. Endpoint

Dua titik pasang (mudah dipindah saat D4): `/api/dna/dacum-package` (HR; `/api/dna` sudah ber-`requireSubmodule('dna')`,
router menambah `requireRole(HR_ADMIN)`) dan `/api/tenant-admin/dacum-package` (di dalam gerbang Admin Tenant;
`requireSubmodule('dna', …, { tenantFlag: false })`). Keduanya: flag `dna.dacum_package` dan `dna.development`
(kolom B4) → bila mati 403 `FEATURE_DISABLED`. Lembar Modul berisi tetapi tenant tanpa submodul `li` (entitlement + flag
`module.li`) → galat lembar Modul. Tenant selalu `req.tenantId`. Bentuk jawaban `{ data }`, galat `{ error: { code, message } }`.

| Metode | Jalur | Jawaban |
|---|---|---|
| GET | `/template.xlsx` | berkas |
| POST | `/?filename=x.xlsx` (body mentah) | 201 `{ data: { batch, preview } }`; preview = `{ jobRole, isNewJobRole, summary, errors, warnings, sample, canCommit }`. Berkas bukan .xlsx/rusak → 400 |
| GET | `/:id` | `{ data: { batch, preview } }` (pratinjau dihitung ulang dari data terkini); batch milik pengunggah (ownDrafts) |
| GET | `/:id/workbook.xlsx` | workbook paket batch itu (untuk hasil Ubah DACUM) |
| POST | `/:id/commit` | 200 `{ data: { batch, summary } }`. Galat paket → 400 `PACKAGE_INVALID` + `details: { errors }`. Sudah disimpan → 409 `INVALID_STATE` |
| POST | `/convert?jobRole=<nama>&filename=` | 202 `{ data: { id } }`; jobRole kosong → 400; sibuk → 409 `CONVERT_BUSY` |
| GET | `/convert/:id` | `{ data: { status: 'running'|'done'|'failed', method, batchId?, error? } }`; selesai = batch paket sudah dibuat dari workbook hasil konversi, layar lalu memanggil `GET /:id`. Bukan milik pengguna/tenant atau kedaluwarsa → 404 |

Format tidak dikenali dan flag `dna.dacum_agent` mati → tugas `failed` dengan pesan "Format DACUM tidak dikenali. Pakai
template Paket DACUM atau minta ETA mengaktifkan pengubah AI." Commit yang semua entitas "sama" tetap 200 (batch tercatat).
Audit: `create import.dna_dacum_package { batchId, filename, jobRoleId, summary }`.

## 8. Layar

Komponen `apps/web/src/components/DacumPackagePanel.vue` (memanggil `/api/tenant-admin/dacum-package`, emit `saved`),
dipasang **hanya** di Admin › Impor data & integrasi kartu "1. Model kompetensi" (selalu tampil, juga saat belum ada
jabatan). Thread PK-U4 (D4, 11 Des malam) memindah semua impor ke Admin dan menghapus UI impor di halaman HR; panel ini
menjadi langkah 1 di layarnya. Rute HR `/api/dna/dacum-package` tetap dipasang (API saja). Isi:

- Tombol berlabel (bukan input file mentah, U-03/U-05): **"Unggah Paket DACUM"** dan **"Ubah DACUM mentah"**, tautan
  "Unduh template Paket DACUM". Ubah DACUM meminta jabatan tujuan (pilih yang ada atau ketik baru) dan menampilkan
  pemberitahuan pengiriman ke AI.
- Proses: `<progress>` berlabel (modern-web-guidance: "Don't use live regions for interstitial states"); `role="status"` hanya untuk pesan sukses; Ubah DACUM memeriksa status tiap 3 dtk. Panel tampil bila ringkasan Admin mengirim `dacumPackage: true` (flag `dna.dacum_package` + `dna.development`).
- Pratinjau: judul (fokus pindah ke sini), sumber ("Paket DACUM", "Dikenali sebagai form DACUM ETA", atau "Diubah oleh AI,
  periksa setiap lembar"), tabel ringkasan per entitas, `UiErrorSummary` untuk galat (Simpan nonaktif dengan alasan),
  daftar peringatan, 10 kompetensi contoh, "Unduh workbook" (hasil Ubah), tombol "Simpan paket".
- Sukses: `role="status"` "Paket DACUM tersimpan: N kompetensi, M modul." lalu muat ulang ringkasan.

## 9. Flag dan staging

Flag baru default mati: `dna.dacum_package` (paket + jalur ETA), `dna.dacum_agent` (jalur AI). `seed-uat-kosong.js`
menyalakan `dna.dacum_package` saja (drift: agen butuh Bedrock; regresi memakai stub sehingga jalur AI diuji di unit/integrasi). Urutan deploy: migrasi `20261211000100` sebelum menyalakan `dna.dacum_agent`. Staging uji ulang: nyalakan lewat konsol Super Admin; agen butuh `AI_PROVIDER=bedrock`, bila
belum siap jalur ETA tetap jalan untuk DACUM v2.1.

## 10. Aturan yang dirujuk

RG-1 (DNA = kurikulum dari DACUM), A7 (ubah kamus mereset pengesahan), A8 (HR mengesahkan kamus), T3 (jenjang ke jabatan
tanpa jenjang), B4 (kode, rumpun, level program, job function; `docs/designs/b4-developmental-needs.md`), B11 (Admin
Tenant), B13 (library modul KSA), B5b (Tahap), PD-2b (wilayah AI), CLAUDE.md aturan 2, 3, 6, 7.

## 11. Test (ditulis dulu)

Unit (`apps/api/tests/unit/`): `dacum-package.test.js` (readPackage: sinonim lembar, lembar/kolom wajib hilang, Jabatan
>1 baris; planPackage: jabatan baru, kode kembar, Jenjang/JF tak dikenal, Modul tanpa Level, tambah jenjang di atas,
jenjang di tengah = galat, urutan lama berbeda = galat, Program Wajib berubah, JF rename + tukar nama = galat, kompetensi
cocok kode + kolom berubah = update + peringatan, cocok nama mengisi kode, jenjang berbeda = galat, paket sama dua kali
= semua sama, modul dipakai jabatan lain = peringatan, LI tidak aktif = galat), `dacum-eta-format.test.js` (DACUM
sintetis layout ETA dibuat di test; berkas lain → null), `dacum-convert.test.js` (ETA tanpa AI, agen mati, AI palsu
rusak → galat, jabatan ditimpa, batas teks), tugas `jobs.js` di `dacum-convert.test.js` (kedaluwarsa, batas, pemilik), Bedrock `convertDacum`
dengan klien palsu (prompt, parse, max_tokens tanpa coba ulang, usage).

Integrasi Postgres (`apps/api/tests/integration/dacum-package.test.js`): unggah → pratinjau → simpan jabatan baru
(modul tertaut kompetensi kode sama); simpan ulang = tidak ada perubahan; jabatan 2 jenjang + paket 3 → jenjang ke-3
ditambah lalu karyawan berjenjang Lead bisa diimpor; galat → tidak ada baris tersimpan; kegagalan di tengah apply →
rollback penuh; kompetensi berubah direset pengesahannya; flag mati → 403;
learner → 403; tenant lain terisolasi; modul bersama dua jabatan mempertahankan tautan lama; ringkasan Admin menampilkan
batch paket; migrasi CHECK naik-turun-naik.

E2E web mock (`apps/web/e2e/dacum-paket.spec.ts`): unggah → pratinjau → simpan; galat menonaktifkan Simpan; Ubah DACUM
status → pratinjau + unduh; semua dengan keyboard (Tab ke tombol, Enter/Spasi membuka pemilih berkas, fokus ke judul pratinjau).

Regresi (`tests/regresi`): UAT-1a menjadi "Unggah Paket DACUM" (berkas sintetis `bangun.mjs`: 9 kompetensi termasuk 2 inti
berjabatan, sama dengan sebelumnya, ditambah lembar Modul) lalu Sahkan di layar kamus seperti sebelumnya; UAT-1a-ubah: Ubah DACUM sintetis ETA →
simpan. UAT-1b/1c tidak berubah. Uji tangan di stack lokal: berkas asli DACUM v2.1 lewat jalur ETA harus sama dengan
konversi tangan UAT (48 kompetensi, 8 JF, 48 modul, 194 butir). Berkas asli tidak di-commit (repo publik).

## 12. Daftar perubahan

- [x] `docs/adr/0005-paket-dacum.md` (baru), `CONTEXT.md` (istilah bagian 3)
- [x] `apps/api/src/modules/imports/parse.js` (ekstrak pembaca lembar), `kinds/competencies.js` + `kinds/li-modules.js` (ekspor `CHOICES`)
- [x] `apps/api/src/modules/dacum/{workbook,package,eta-format,convert,jobs,apply,routes}.js`
- [x] `apps/api/src/db/lna-stores.js`, `db/li-stores.js` (opsi transaksi + metode baru), `db/dacum-stores.js`, `db/stores.js`
- [x] `apps/api/src/core/flags/index.js` (`DNA_DACUM_PACKAGE`, `DNA_DACUM_AGENT`)
- [x] `apps/api/src/ai/{index,stub-provider,bedrock-provider,prompts}.js`; migrasi `convert_dacum`
- [x] `apps/api/src/modules/dna/index.js`, `modules/tenant-admin/index.js` (router + ringkasan)
- [x] `apps/web/src/api/dacum.ts`, `components/DacumPackagePanel.vue`, `screens/b11-admin/ConfigView.vue`, `apps/web/e2e/dacum-paket.spec.ts`
- [x] `apps/api/scripts/seed-uat-kosong.js`, `tests/regresi/berkas-uat/bangun.mjs`, `tests/regresi/kasus-uat-11des.mjs`

## 13. Risiko

- AI salah petakan → pratinjau wajib, validasi ulang server, label sumber, jabatan ditimpa pilihan pengguna.
- Bedrock akun ELGOS pernah diblokir (kasus AWS 179557208200016) → jalur ETA tidak bergantung AI.
- Mengubah kompetensi yang sudah dinilai mengubah arti skor lama → peringatan dengan jumlah kompetensi berasesmen.
- Modul bersama dua jabatan berubah butirnya untuk keduanya → peringatan.
- [⏳ DITERIMA] Impor lama (Kamus, Library modul, Jenjang) tidak memakai kunci paket; kunci hanya mengurutkan paket dengan paket.
