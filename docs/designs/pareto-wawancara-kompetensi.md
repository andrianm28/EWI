# Wawancara kompetensi Pareto: dari wawancara ke gap, modul EliteMentor, dan promosi

- Submodul: DNA (router `dna`, `requireSubmodule('dna')`), dengan satu sentuhan di TNA (rencana dari temuan) dan B16 (promosi).
- Dibangun di atas DN-1 (`docs/designs/dn1-wawancara-ai-dna.md`), B4 (`b4-developmental-needs.md`), B16 (`b16-career-promotion.md`), PK-U1 (`pk-u1-katalog-rencana-belajar.md`) dan RV-1.14 (`rv-1-14-profil-flag.md`).
- Flag baru: `dna.pareto` (default mati). Lihat §5.
- Migrasi: `apps/api/migrations/20261231000100-pareto-kompetensi.js` (raw SQL, punya `down`).
- Reviewer wajib: Andrian (migrasi, `core/flags`, `core/settings`, `src/ai/*`, store bersama, ekstraksi penugasan EliteMentor).
- Gerbang: `npm run lint`, `npm test`, `npm run build`, `npm run e2e`.
- Base: PR #96 (`claude/project-thread-ioghx7`), karena flag baru wajib tercatat di profil flag RV-1.14.

## 0. Sumber

- **MoM UAT 23 Des** (Google Doc `1LmbqXECraSCRfwT2JyN_siMJdDJj2IjAJYIPYgn5CHg`): keputusan 5 (wawancara diarahkan ke modul Pareto saja), keputusan 6 dan action item 3 (temuan di luar Pareto disimpan tanpa pembuatan modul), action item 12 (persetujuan rancangan modul ke atasan, prioritas terendah, bersama fitur pembuatan modul), transkrip [2:59:43] sampai [3:00:45].
- **Komentar Pak Eji pada action item 2 MoM itu** (30 Des): skrip jawaban hanya untuk testing; saat pilot, karyawan diwawancarai tentang cara mereka menjalankan kompetensi terkait modul Pareto, lalu keluar gap, lalu gap dipenuhi dengan belajar di EliteMentor sampai kompetensinya terpenuhi. Alur inilah yang harus dites.
- **MoM cadence 30 Des** (Claude Doc `F1bBX2Q3PDkbABp7VKs6Nr`, draf) §4.3 langkah 1 sampai 5, keputusan 4, 5, 6.
- **Rencana perbaikan 25 Des**: RV-1.21 (penanda Pareto), RV-1.32 (tampilan Pareto di Development Needs, dikerjakan thread "Siapkan enam perbaikan"), KP-17 (f) / PE-14 (daftar sepuluh modul Pareto, belum disahkan Pak Eji).
- **Pilihan untuk draf (koordinator 31 Des, bukan jawaban user, bisa diubah):** wawancara Pareto boleh ditugaskan HR atau atasan setelah kamus sah; wawancara validasi atasan (DN-1 tahap 1) opsional. Aturan 8 Des (K2, K6) bisa dikembalikan lewat setelan (§5).
- **Titik serah dengan thread lain** (pesan antar-thread 31 Des): thread "Buka EliteMentor langsung ke modul tugas" memegang semua yang terjadi setelah baris rencana terkirim ke EliteMentor (pretest, posttest, `score_before`/`score_after` 0 sampai 100, `li_modules.em_module_ref`). Thread "Siapkan enam perbaikan" membangun tampilan Pareto Development Needs di atas penanda dan API di sini.

## 1. Tujuan dan alur

Alur yang diminta Pak Eji, dipetakan ke ELGOS:

| Langkah Pak Eji | Di ELGOS | Status sebelum paket ini |
| --- | --- | --- |
| 1. Data diunggah, kamus, modul, dan program divalidasi | Paket DACUM, lalu HR menekan "Sahkan kamus" (B4 A8) | Ada |
| 1b. Daftar modul Pareto ditentukan | HR menandai kompetensi Pareto jabatan (§6.1) | **Belum ada.** "Pareto" di kode berarti urutan gap terbesar (`tna/pareto.js`) atau katalog course (CONTEXT.md) |
| 2. Karyawan diwawancarai AI tentang cara menjalankan kompetensi Pareto | Wawancara DN-1 tier baru `pareto`: satu pertanyaan per kompetensi Pareto (§6.2) | **Belum ada.** Wawancara DN-1 karyawan bertanya tentang modul Basic, Intermediate, Advanced secara umum, untuk seluruh kamus |
| 3. AI memperkirakan gap tiap kompetensi, misalnya 50% | Usulan skor 0 sampai 4 (dua kali nilai, DN-1 A6), HR menyetujui, lalu asesmen; gap % = (target − skor) / target (§8 A4) | Skor ada, **gap % belum** |
| 4. Atasan atau admin menugaskan modul Pareto yang sesuai di EliteMentor sampai karyawan kompeten | "Tugaskan modul" dari gap DNA: membuat baris rencana belajar dan langsung mengirimnya ke EliteMentor (§6.4) | **Belum ada.** Rencana hanya bisa dibuat dari temuan TNA, oleh HR |
| 4b. Modul belum ada: dikembangkan atau dipesan dulu | Penugasan ditolak dengan status modul (diminta, dikembangkan, belum ada), tautan ke Permintaan & pengembangan untuk HR (§6.4) | Sebagian: Learning Intervention punya status modul dan alur pesan/kembangkan |
| 4c. "Sampai kompeten" | Wawancara Pareto diulang setelah belajar (penugasan baru), atau koreksi asesmen HR (RV-3.17). Pemenuhan dari skor EliteMentor menyusul (§2) | Sebagian |
| 5. Karyawan yang kompeten muncul sebagai rekomendasi promosi | Semua kompetensi Pareto jabatannya terpenuhi menjadi syarat program B16 (§6.6) | **Belum ada**; B16 memakai kelulusan program tingkat (diisi manual) |
| UAT 3. Temuan di luar Pareto disimpan tanpa membuat modul | Temuan TNA yang kompetensinya bukan Pareto: tetap tersimpan dan tampil, tetapi tidak bisa dibuatkan rencana atau modul (§6.5) | **Belum ada** |

Wawancara berjalan tanpa skrip jawaban: pertanyaan terbuka per kompetensi, skor dinilai AI dari cerita karyawan dan diputus HR.

## 2. Cakupan

Dalam PR ini: penanda dan API daftar Pareto; wawancara tier `pareto` (API, AI, layar); gap % di usulan skor dan rencana B4; penugasan modul Pareto dari gap DNA (API dan tombol); fungsi murni urutan rencana aktif; penolakan rencana untuk temuan TNA di luar Pareto (API dan tanda di Tinjauan HR); syarat promosi berbasis Pareto (di balik setelan); flag di kedua profil.

Di luar cakupan:

- **Isi daftar Pareto.** Tidak dikarang. HR mengisinya setelah PE-14 / KP-17 (f) disahkan; seed demo dan test memakai data contoh bernama netral.
- **Tampilan Pareto di Development Needs** ("4 dari 10 modul Pareto terpenuhi", RV-1.32): thread "Siapkan enam perbaikan", di atas API §6.1 dan kolom `pareto` §6.3.
- **Pemenuhan kompetensi dari skor EliteMentor** (posttest ≥ 70 menjadi usulan pemenuhan yang diputus atasan atau HR): butuh migrasi `score_before/score_after` milik thread EliteMentor. Tiket lanjutan; sementara "sampai kompeten" = wawancara Pareto ulang (§8 A9).
- **Action item 12 MoM UAT** (persetujuan rancangan modul ke atasan): prioritas terendah dan menunggu fitur pembuatan modul dibuka lagi (keputusan 4 MoM UAT menyembunyikannya). Catatan kode untuk paket itu di §11.
- Wawancara suara, pengingat, persona QA malam.

## 3. Istilah

- **Kompetensi Pareto** = kompetensi kamus jabatan (`lna_competencies`, `kind = 'job'`, belum pensiun, punya Level Program) yang punya `pareto_rank` (1 = paling atas). Di layar disebut **modul Pareto**, karena satu baris kamus DACUM adalah satu modul (kode seperti ST-B1). Istilah lama di CONTEXT.md ("Modul Pareto" = katalog course untuk tombol "Ambil dari modul Pareto") diganti menjadi **Katalog course**; teks tombol itu diganti "Ambil dari katalog course" di PR ini.
- **Daftar Pareto jabatan X** = kompetensi Pareto jabatan X urut `pareto_rank`, paling banyak 10 (PE-14 menyebut sepuluh modul). Kosong = belum diatur.
- **Wawancara Pareto** = penugasan wawancara DN-1 dengan tier `pareto`: satu karyawan, satu jabatan, satu pertanyaan per kompetensi di **potret** (daftar Pareto saat karyawan menyetujui teks persetujuan; perubahan daftar sesudahnya tidak mengubah wawancara itu).
- **Dinilai dua kali** = DN-1 A6: jawaban dinilai AI dua kali, skor pertama dipakai, kesepakatan keduanya dicatat.
- **Gap %** = `round(100 × max(0, target − skor) / target)`, target = `required_score` (bawaan 3, B4 A3). Hanya tampilan: status tahap B4 tetap memakai selisih tingkat (Q12/A3). Dengan skala 0 sampai 4 dan target 3, nilainya hanya 0, 33, 67, atau 100; contoh "50%" Pak Eji tidak akan muncul persis. Di usulan skor gap % dihitung dari skor usulan dan diberi label "perkiraan"; di rencana B4 dari asesmen yang disetujui.
- **Pareto terpenuhi** = daftar Pareto jabatan tidak kosong dan setiap kompetensinya punya asesmen terbaru dengan skor ≥ target.
- **Rencana Pareto** = baris `lna_training_plan_items` dengan `origin = 'pareto'`, `finding_id` NULL, `competency_id` terisi. **Terbuka** = status `requested`, `new`, atau `in_progress`.
- **Course siap** = course aktif di katalog tenant dengan sumber `elitementor` yang cocok dengan kompetensi itu (`catalog.match` dengan target `['elitementor']`). Inilah syarat "modul tersedia" di penugasan. **Modul Library** (`li_modules`) hanya dipakai untuk menampilkan status pesan atau kembangkan (B13 `moduleStatus`) dan sebagai rujukan `li_module_id`.
- **Rencana aktif** = rencana yang ditampilkan dan diluncurkan untuk karyawan saat ini (§6.4.3).
- **Atasan** di paket ini = peran `supervisor`, `pimpinan`, atau `role_leader`, dan hanya untuk bawahan langsungnya (`users.supervisor_id`), tidak untuk dirinya sendiri.
- Kode pinjaman: **K2/K6** (keputusan user 8 Des: dua tahap DN-1; atasan menugaskan tim setelah HR memutus semua usulan kamus), **DN-1 A6** (penilaian di latar dan persetujuan HR), **B4 A7** (status kamus: sah bila semua kompetensinya disahkan HR), **RG-3** (scope data karyawan), **PM-10** (konteks AI tanpa data pribadi), **PO-6** (transkrip hanya untuk peserta).

## 4. Data dan migrasi

`20261231000100-pareto-kompetensi.js`, diawali `SET search_path TO "${S}"`.

`up`:

- `lna_competencies` + `pareto_rank smallint` NULL, `CONSTRAINT lna_competencies_pareto_rank_check CHECK (pareto_rank BETWEEN 1 AND 10)`. Indeks unik parsial `lna_competencies_pareto_rank_uq (tenant_id, job_role_id, pareto_rank) WHERE pareto_rank IS NOT NULL`.
- `dna_assignments`: drop `dna_assignments_tier_check`, tambah lagi dengan `('leader','employee','pareto')`.
- `dna_interview_turns`: drop `dna_interview_turns_position_check`, tambah lagi `position BETWEEN 1 AND 20` (10 pertanyaan × 2 giliran).
- `lna_training_plan_items`:
  - + `competency_id uuid` FK `lna_competencies` ON DELETE SET NULL;
  - + `li_module_id uuid` FK `li_modules` ON DELETE SET NULL;
  - drop `lna_training_plan_items_origin_check`, tambah lagi dengan `('ai','learner_request','hr','pareto')`;
  - indeks unik parsial `lna_tpi_pareto_open_uq (tenant_id, user_id, competency_id) WHERE origin = 'pareto' AND status IN ('requested','new','in_progress')`.

`down` (semua `IF EXISTS`):

1. `DELETE FROM lna_training_plan_items WHERE origin = 'pareto'`; drop indeks; CHECK `origin` kembali; drop `li_module_id`, `competency_id`. [⏳ DITERIMA: resource link LTI rencana itu ikut terhapus (CASCADE) dan penugasan yang sudah dikirim ke EliteMentor tidak ditarik. `down` hanya untuk rollback darurat sebelum pilot.]
2. `DELETE FROM dna_interview_turns WHERE position > 8`; CHECK `position` kembali 1–8.
3. `DELETE FROM dna_assignments WHERE tier = 'pareto'` (giliran dan usulan skor ikut CASCADE); CHECK `tier` kembali.
4. Drop indeks dan kolom `pareto_rank`.

Asesmen yang sudah disetujui HR (`lna_assessments`) tidak tersentuh `down`.

`npm run migrate:undo` menolak turun selama masih ada kompetensi di daftar Pareto, wawancara Pareto, atau rencana modul Pareto (entri `GUARDS` di `src/db/undo-guard.js`). Basis data kosong tetap bisa turun.

Kompetensi yang dipensiunkan (DN-1 A5, `decideDictionaryProposal` di `dna-interview-stores.js`) dikosongkan `pareto_rank`-nya dalam transaksi yang sama. Mengaktifkan lagi (RV-3.17) tidak mengembalikan peringkat.

## 5. Flag, setelan, teks persetujuan, profil

- `dna.pareto` di `core/flags` (default mati). Butuh `dna.development`.
- Router `/api/dna/interview` lolos bila `dna.interview` **atau** `dna.pareto` menyala. Tier `leader` dan `employee` tetap butuh `dna.interview` (403 `FEATURE_DISABLED`); tier `pareto` butuh `dna.pareto`. Untuk rute berbasis penugasan (`/assignments/:id/...`) flag dibaca dari tier penugasan itu. Penyapu penilaian (`sweep`) menilai tier `employee` bila `dna.interview` menyala dan tier `pareto` bila `dna.pareto` menyala.
- Rencana Pareto (§6.4) juga butuh `module.li`, sama dengan rencana dari temuan (RV-1.14 bagian 14).
- Setelan tenant `dna.pareto.assignBy` di `tenants.settings`: `'hr_or_leader'` (bawaan, pilihan draf koordinator 31 Des) atau `'leader_after_validation'` (aturan 8 Des K2/K6). Dibaca lewat `paretoSettings(conf.dna)` di `modules/dna/pareto.js`; nilai lain jatuh ke bawaan. Tidak ada layar untuk mengubahnya; diubah lewat `tenants.settings` (sama dengan setelan DNA lain). `'leader_after_validation'` butuh `dna.interview` menyala, karena wawancara validasi atasan adalah tier `leader`; bila `dna.interview` mati, gerbangnya selalu 409 `LEADER_INTERVIEW_REQUIRED` (tertulis di pesan galat).
- Promosi: keputusan user 31 Des (kartu): dengan `dna.pareto` menyala, syarat program B16 diganti Pareto terpenuhi (§6.6). Tanpa setelan tambahan.
- Teks persetujuan baru, jenis `dna-pareto` di katalog teks persetujuan (`20261231000400-teks-persetujuan-dna-pareto.js`, draf, menunggu legal, sama dengan teks DN-1). Isi: tujuan "mencari tahu cara Anda menjalankan kompetensi utama jabatan Anda untuk rencana belajar"; siapa melihat apa (transkrip hanya Anda; HR melihat usulan skor dan alasan singkat; skor yang disetujui HR terlihat atasan langsung); hasil yang disetujui **dapat menjadi salah satu dasar rekomendasi promosi, yang tetap diputus atasan dan HR**. Kodenya masuk `PROMOTION_USE_CONSENT_VERSIONS` setelah teks finalnya disahkan. [⚠️ BELUM DIPUTUSKAN: syarat promosi Pareto belum membaca daftar itu. Ia menghitung skor terbaru yang disetujui, apa pun asalnya, termasuk dari wawancara DN-1 yang teksnya tidak menyebut promosi.] [⚠️ BELUM TERVERIFIKASI: teks draf menunggu legal; flag tetap mati untuk organisasi sungguhan sampai legal setuju.]
- Profil RV-1.14: `dna.pareto` **mati** di `tahap-ukur.json`, **menyala** di `uji-ulang.json` (alasan: alur wawancara Pareto untuk UAT ketiga, permintaan Pak Eji 30 Des). Prasyarat khusus: `dna.pareto` butuh `dna.development`.

## 6. Endpoint dan perilaku

Urutan cek setiap rute: flag (403 `FEATURE_DISABLED`; untuk `POST /assignments` tier dibaca dari body lebih dulu) → peran (403 `ROLE_FORBIDDEN`) → validasi (400 `VALIDATION`) → objek milik tenant dan dalam scope (404) → keadaan (409). Seluruh `/api/dna` sudah ditolak untuk Admin Platform (`denyEmployeeContent`).

| Aksi | HR (`hr_admin`) | Atasan (§3) | Karyawan |
| --- | --- | --- | --- |
| Baca daftar Pareto | ya | ya | tidak |
| Ubah daftar Pareto | ya | tidak | tidak |
| Tugaskan wawancara Pareto | semua karyawan jabatan X (`assignBy = hr_or_leader`) | bawahan langsung jabatan X | tidak |
| Batalkan wawancara Pareto (status `assigned`) | semua | yang ia tugaskan | tidak |
| Baca rencana Pareto karyawan | semua | bawahan langsung | tidak (Rencana belajar milik thread EliteMentor) |
| Tugaskan modul / kirim ulang | semua | bawahan langsung | tidak |

### 6.1 Daftar Pareto

| Metode | Path | Hasil |
| --- | --- | --- |
| GET | `/api/dna/job-roles/:id/pareto` | `[{ competencyId, code, name, programTier, requiredScore, rank }]` urut `rank`. Kosong = belum diatur. |
| PUT | `/api/dna/job-roles/:id/pareto` | Body `{ competencyIds: [..] }` (0–10, urutan = peringkat, tanpa duplikat). Setiap id harus kompetensi jabatan X yang belum pensiun dan punya Level Program, selain itu 400. Satu transaksi dengan kunci `pg_advisory_xact_lock` yang sama dengan keputusan usulan kamus DN-1 (`dna-dictionary:<tenant>:<jabatan>`): kosongkan `pareto_rank` jabatan X, isi 1..n. Pelanggaran indeks unik → 409. 200 = daftar baru. Audit `update dna.pareto { jobRoleId, competencyIds }`. |

Flag `dna.development` + `dna.pareto`.

### 6.2 Wawancara Pareto (tier `pareto` di `/api/dna/interview`)

Penugasan `POST /assignments` dengan `tier: 'pareto'`:

- `assignBy = 'hr_or_leader'`: HR boleh menugaskan semua karyawan aktif (`EMPLOYEE_ROLES` B4) dengan `job_role_id = X`; atasan hanya bawahan langsungnya dengan jabatan X (`teamFor` DN-1). Gerbang: daftar Pareto X tidak kosong (409 `PARETO_EMPTY`) dan kamus X sah menurut B4 A7 (409 `DICTIONARY_NOT_APPROVED`).
- `assignBy = 'leader_after_validation'`: HR 403 `ROLE_FORBIDDEN`; atasan melewati `leaderGate` DN-1 (409 `LEADER_INTERVIEW_REQUIRED` / `DICTIONARY_REVIEW_PENDING`) dan gerbang daftar Pareto.
- Karyawan yang masih punya penugasan `employee` atau `pareto` berjalan (`assigned`/`in_progress`) untuk jabatan yang sama → `skipped`. Dengan begitu satu orang tidak punya dua wawancara yang usulan skornya saling menggantikan.
- Durasi bawaan 15 menit (5–60). Aturan lain sama dengan DN-1 A2 (tenggat, 200 id, `rejected`). `parent_id` NULL.
- `PATCH /assignments/:id` (batal): penugas, atau HR untuk tier `pareto` siapa pun penugasnya.

`GET /assignments`:

- HR (`jobRoleId` wajib): tambahan `pareto: { enabled, assignBy, list: [{ competencyId, name, rank }], dictionaryApproved, employees: [{ userId, name, assignment: { id, status, dueDate } | null }], kpis: { employees, assigned, completed, scoreProposalsPending } }`. `employees` = karyawan aktif `EMPLOYEE_ROLES` jabatan X; `assignment` = penugasan `pareto` terbarunya. `scoreProposalsPending` = usulan skor `pending` dari penugasan `pareto` jabatan X. Bagian `leaders` dan `kpis` DN-1 hanya ada bila `dna.interview` menyala. `pareto` hanya ada bila `dna.pareto` menyala.
- Atasan: daftar `jobs[]` diambil dari jabatan tempat ia atasan pemilik (DN-1 A1). Setiap job + `pareto: { canAssign, blockedBy, team: [{ userId, name, assignment }] }` bila `dna.pareto` menyala.
- Karyawan: `mine` memuat penugasan `pareto` juga (`tier` ikut terkirim).

Sesi peserta (path DN-1 §6.2), perbedaan tier `pareto`:

- Persetujuan: jenis `dna-pareto` (§5).
- `POST /consent`: potret = daftar Pareto X saat itu (kompetensi belum pensiun, punya Level Program), urut `rank`. Kosong → 409 `PARETO_EMPTY`.
- Jumlah pertanyaan `N` = panjang potret (`questionCount` di `GET /session`, sudah dibaca layar). Tema giliran = `p1`..`pN`. `GET /session` + `themes: [{ theme, label }]` dengan label = nama kompetensi, supaya layar bisa menulis topiknya.
- AI, kontrak baru:
  `dnaQuestion({ tier: 'pareto', theme, position, total, jobRole, competency: { name, definition, indicators }, turns })` → `{ question: { text, options: [] }, usage }`. Prompt (`paretoQuestionPrompt`): satu pertanyaan terbuka tentang cara karyawan menjalankan kompetensi itu dalam pekerjaannya, meminta contoh nyata terakhir (situasi, langkah, alat, hasil). Konteks hanya nama jabatan dan kompetensi tema itu (definisi, indikator); tanpa target skor, tanpa daftar kamus, tanpa data orang (PM-10). Server memaksa `options = []` untuk tier `pareto` walau model mengirim pilihan.
  `summarizeDna({ tier: 'pareto', turns, competencies, themes })` → `{ themes: [{ theme, question, answer }] }`. `parseDnaSummary(raw, { tier, turns, codes, themes })`: daftar tema dari argumen `themes` (bukan `DNA_THEMES`) untuk tier `pareto`; tanpa usulan kamus. Stub deterministik: pertanyaan bawaan menyebut nama kompetensi, ringkasan = potongan jawaban.
- Penilaian sama dengan tier `employee` (DN-1 A6). Lokasi yang diubah dari `employee` menjadi `employee` atau `pareto`: `claimScoring`, `unscored`, `scoringBacklog`, `pendingCounts` (`dna-interview-stores.js`), `POST /assignments/:id/score` dan `sweep` (`interview.js`).
- `saveScores` tetap menandai usulan `pending` lama untuk orang × kompetensi yang sama sebagai `superseded` (lintas tier; usulan terbaru yang berlaku).

### 6.3 Gap % dan tanda Pareto di data yang sudah ada

- `GET /dna/interview/score-proposals`: setiap baris + `gapPercent` (perkiraan, dari skor usulan) + `paretoRank` (null bila bukan).
- `GET /dna/employees/:userId/development-plan`: setiap modul di `tiers[].modules[]` + `paretoRank` dan `gapPercent`; rencana + `pareto: { total, met, assessed }` (null bila flag mati atau daftar kosong). `GET /dna/development/employees` tidak berubah.

### 6.4 Penugasan modul Pareto

#### 6.4.1 `GET /api/dna/employees/:userId/pareto-plan`

Flag `dna.development` + `dna.pareto`. Peran dan scope menurut tabel §6. Isi:

```
{ person: { id, name, jobRoleId },
  competencies: [{ competencyId, code, name, rank, score, target, gapPercent, status,
                   course: { source, ref, title } | null,
                   module: { id, code, status: { key, via } } | null,
                   plan: { id, status, assignmentStatus, active } | null }] }
```

- `status`: `met` (skor ≥ target), `gap`, `not_assessed`.
- `course`: course siap (§3). `catalog.match({ tenantId, targets: ['elitementor'], competency, tier: competency.programTier, moduleSources })`, `moduleSources` sama dengan rencana TNA (`allowedSources(conf)` bila `tna.catalog_fallback` menyala, selain itu kosong).
- `module`: modul Library tertaut ke kompetensi lewat `li_module_competencies` (query tenant), dipilih kode terkecil bila lebih dari satu, dengan `moduleStatus` B13. Null bila tidak ada atau `module.li` mati.
- `plan`: rencana Pareto terbuka terbaru untuk kompetensi itu, `active` dari §6.4.3 atas semua rencana terbuka karyawan.
- Audit `readIndividual dna.pareto_plan`.

#### 6.4.2 `POST /api/dna/employees/:userId/pareto-plan`

Body `{ competencyId }`. Flag `dna.development` + `dna.pareto` + `module.li`. Cek berurutan:

1. Karyawan di scope, bukan pemanggil sendiri, punya jabatan → selain itu 404.
2. `competencyId` adalah kompetensi Pareto jabatan karyawan → selain itu 409 `NOT_PARETO` ("Kompetensi ini di luar daftar Pareto. Gap-nya tetap tersimpan, tetapi belum ada modul untuk ditugaskan.").
3. Tidak ada asesmen → 409 `NOT_ASSESSED`. Skor asesmen terbaru ≥ target → 409 `NO_GAP`.
4. Tidak ada course siap → 409 `MODULE_NOT_READY` dengan `details: { module }` ("Modul ini belum tersedia di EliteMentor. Pesan atau kembangkan dulu di Learning Intervention."). Tidak ada baris rencana yang dibuat.
5. Ada rencana Pareto terbuka untuk karyawan × kompetensi → 409 `ALREADY_PLANNED` (juga bila indeks unik menolak karena balapan).
6. Sisip `lna_training_plan_items` (`origin 'pareto'`, `status 'new'`, `finding_id` NULL, `competency_id`, `li_module_id` dari §6.4.1, `program_tier` kompetensi, course dari langkah 4, `requested_by` pemanggil). Audit `create tna.plan_item { origin: 'pareto', competencyId }`.
7. Kirim ke EliteMentor lewat `createPlanAssigner` (§6.4.4). Hasil:
   - terkirim → 201 `{ plan, assignment: { status: 'sent' } }`;
   - pengirim menolak dengan `ASSIGN_VIA_EXPORT`, `ASSIGN_UNAVAILABLE`, `COURSE_NOT_IN_TARGET`, `ASSIGN_IN_PROGRESS`, `EM_ASSIGN_FAILED`, atau `FROZEN` → baris tetap, 201 `{ plan, assignment: { status: 'not_sent', code, message } }`.

`POST /api/dna/employees/:userId/pareto-plan/:planId/send` (kirim ulang): rencana Pareto terbuka milik karyawan itu (404 selain itu), lalu langkah 7. 200 dengan bentuk yang sama.

#### 6.4.3 Rencana aktif (titik serah EliteMentor)

Fungsi murni `activePlanItem(items)` di `apps/api/src/modules/tna/plan-order.js`:

- kandidat: `status IN ('new','in_progress')` dan `assignmentStatus = 'sent'`;
- urutan: rencana dari temuan TNA (`findingId` terisi) lebih dulu (MoM UAT 23 Des 4.7: TNA didahulukan dari DNA), lalu `in_progress` sebelum `new`, lalu `assignedAt` naik (null terakhir), lalu `createdAt`, lalu `id`;
- hasil: satu baris atau `null`.

Layar karyawan yang menegakkan "satu modul dalam satu waktu" adalah Rencana belajar (thread EliteMentor). Di paket ini fungsi dipakai untuk `plan.active` §6.4.1.

#### 6.4.4 Ekstraksi pengirim EliteMentor

`apps/api/src/modules/tna/plan-assign.js`: `createPlanAssigner({ stores, settings, assignments, ltiAssignments, audit })` → `{ assign(req, planId) }`. Isinya dipindah apa adanya dari `POST /tna/plan-items/:id/assign` (urutan cek, klaim, LTI atau REST, audit `tna.plan_assignment`), mengembalikan rencana yang tersimpan atau melempar `HttpError` yang sama. Rute TNA memanggilnya tanpa perubahan perilaku (test TNA yang ada tetap hijau). Router DNA menerima `catalog`, `settings`, dan pengirim ini dari `app.js`.

#### 6.4.5 Rencana selesai

Saat HR menyetujui usulan skor (DN-1 A6) dan skor itu ≥ target, rencana Pareto terbuka karyawan × kompetensi itu diubah ke `completed` dalam transaksi yang sama (audit `update tna.plan_item { origin: 'pareto', status: 'completed', via: 'dna_score' }`). Perpindahan `new → in_progress` milik jalur EliteMentor (`advancePlan`).

### 6.5 Temuan di luar Pareto (action item 3)

Bila `dna.pareto` menyala, temuan training dianggap **di luar Pareto** bila kompetensinya kosong (AI tidak bisa memetakannya ke kamus) atau bukan kompetensi Pareto jabatan karyawan. Dasar: transkrip [3:00:23] sampai [3:00:40] ("simpan aja dulu ... jadi input tapi dia belum bisa bikin modul ... yang buat belajarnya adalah terkait Pareto dulu").

- `POST /tna/findings/:id/plan` → 409 `OUTSIDE_PARETO` ("Temuan ini di luar daftar Pareto dan disimpan tanpa modul."). Temuan dan status tinjauannya tidak berubah.
- `PATCH /tna/plan-items/:id` dengan `catalogItemId` dan `POST /tna/plan-items/:id/assign` untuk rencana yang temuannya di luar Pareto → 409 `OUTSIDE_PARETO`. Rencana yang sudah terkirim sebelum flag menyala tidak ditarik.
- Data Tinjauan HR (`GET /tna/review` dan ruang kerja per karyawan) + `outsidePareto: boolean` per temuan training.
- Layar Tinjauan HR: chip "Di luar Pareto · disimpan", tanpa tombol rencana, course, atau "Buat modul". Teks: "Disimpan untuk pengembangan berikutnya. Belum ada modul yang ditugaskan."
- [⏳ DITERIMA] Ekspor CSV gap dan pencocokan ulang otomatis `rematchNeedsModule` tidak diubah: setelah flag menyala tidak ada rencana baru di luar Pareto, jadi yang terdampak hanya rencana lama.

Flag mati: tidak ada perubahan.

### 6.6 Promosi (B16), keputusan user 31 Des

Dengan `dna.pareto` menyala:

- `careerState` menerima `paretoMet` (boolean atau null). Aturan:
  - daftar Pareto jabatan kosong, atau karyawan tanpa jabatan/jenjang/kamus → `no_path`;
  - tidak ada jenjang berikutnya → `top_level`;
  - `paretoMet` dan OKR ≥ `okrMin` → `eligible`; `paretoMet` tanpa OKR → `program_passed_no_okr`; `paretoMet` dengan OKR rendah → `program_passed_okr_low`; selain itu `on_track`.
  - `below_current` dan `next_no_requirement` tidak dipakai (syaratnya daftar Pareto, bukan tingkat program).
- `GET /dna/career/map` dan `/employees/:userId/evidence` + `paretoMet` dan `pareto: { total, met }` per karyawan, supaya layar menulis alasannya ("Semua modul Pareto terpenuhi" / "x dari y modul Pareto terpenuhi").
- `store.promotion` memuat asesmen terbaru dan daftar Pareto jabatan untuk karyawan dalam scope (satu query per muatan).
- `GET /dna/promotion-candidates` (POC lama, flag `promotion.recommendation`) tidak diubah (B16 C14).
- Flag mati: perilaku B16 tidak berubah.
- [⏳ DITERIMA] Daftar Pareto berlaku per jabatan untuk semua jenjang. Perubahan daftar mengubah status calon saat itu juga; keputusan promosi yang sudah tercatat tidak berubah.

## 7. Layar

Semua mengikuti pola layar yang ada (komponen `Ui*`), dicek dengan modern-web-guidance. Mockup Pak Eji tidak punya layar ini; tidak ada layar mockup yang berubah tampilannya.

- **Tab Kamus kompetensi B4 (HR):** kolom "Pareto" di tabel kamus berisi kotak centang berlabel nama modul (hanya untuk kompetensi dengan Level Program), urutan = urutan kamus saat dicentang; tombol "Simpan daftar Pareto" dengan hitungan "n dari 10". Hasil diumumkan `role="status"`. Atasan melihat kolom yang sama tanpa kotak centang.
- **`/dna/wawancara` (HR):** kartu "Wawancara kompetensi Pareto": daftar Pareto jabatan (baca saja), KPI, tabel karyawan dengan kotak centang berlabel dan "Tugaskan" (dialog tenggat yang sama). Pesan bila daftar kosong ("Atur modul Pareto di tab Kamus kompetensi") atau kamus belum sah. Bagian DN-1 lama hanya tampil bila `dna.interview` menyala.
- **`/dna/wawancara` (atasan):** per jabatan, tabel tim kolom "Wawancara Pareto" dengan "Tugaskan" atau alasan nonaktif yang terlihat.
- **`/dna/wawancara` (karyawan):** kartu "Wawancara kompetensi" per penugasan `pareto`: "Ceritakan cara Anda menjalankan pekerjaan sehari-hari, sekitar 15 menit." dan "Dipakai untuk rencana belajar. Skor yang disetujui HR juga dapat menjadi salah satu dasar rekomendasi promosi, yang tetap diputus atasan dan HR." (selaras teks persetujuan). Tidak menyebut jumlah pertanyaan (MoM UAT action item 6).
- **`/dna/wawancara/:id`:** `DnaInterviewSession.vue` menulis label topik dari `themes`; tanpa tombol pilihan bila `options` kosong. Wawancara Pareto tidak menampilkan penanda "Pertanyaan n dari N" (MoM UAT action item 6). Sesudah jawaban terakhir muncul pesan penutup "AI sudah selesai bertanya. Klik Buat ringkasan untuk memeriksa jawaban Anda, lalu kirim ke HR." di wilayah `role="status"` yang selalu dirender, seperti Training Needs.
- **Tab Kebutuhan pengembangan pegawai B4 (HR dan atasan):** detail karyawan mendapat blok "Penugasan modul Pareto" dari `GET pareto-plan`: per kompetensi skor, target, gap %, dan chip status. Bila masih ada gap, di sebelahnya salah satu dari: tombol "Tugaskan modul <nama>", teks "Modul belum tersedia" (+ tautan "Pesan atau kembangkan" untuk HR bila Library bisa dibuka: `module.li` menyala dan menunya tidak terkunci, lihat `rv-1-31-menu-terkunci-uji.md`), teks "Sudah ditugaskan", atau tombol "Kirim ulang" bila pengirimannya belum berhasil. Hasil diumumkan `role="status"`; galat lewat komponen galat yang ada.
- **Usulan skor (HR):** kolom "Gap (perkiraan)" dan chip "Pareto".
- **Tinjauan HR:** §6.5, dan teks tombol "Ambil dari modul Pareto" menjadi "Ambil dari katalog course".
- **Career & Promotion:** bila flag menyala, alasan status, teks syarat, kolom peta, dan kartu bukti menyebut modul Pareto, bukan program (§6.6).

## 8. Aturan bisnis

- **A1 Daftar Pareto milik HR**, per jabatan, maks 10, hanya kompetensi kamus aktif berlevel jabatan itu.
- **A2 Penugasan wawancara**: §6.2 menurut `assignBy`.
- **A3 Potret**: §3.
- **A4 Gap %**: §3; target 0 → 0%.
- **A5 Usulan skor** tetap diputus HR (DN-1 K4), sesuai "AI merekomendasikan, manusia memutuskan" (cadence 30 Des).
- **A6 Penugasan modul**: hanya kompetensi Pareto, hanya bila ada gap dari asesmen terbaru, hanya bila course siap (§6.4.2). Modul yang belum ada tidak pernah ditugaskan (cadence 30 Des keputusan 5).
- **A7 Satu modul dalam satu waktu**: §6.4.3.
- **A8 Di luar Pareto**: §6.5. Gap DNA di luar Pareto tetap tampil di rencana B4; tombol tugaskan tidak ada.
- **A9 Sampai kompeten**: setelah belajar, atasan atau HR menugaskan wawancara Pareto baru. Skor baru yang disetujui HR menutup gap dan menyelesaikan rencananya (§6.4.5). Pemenuhan langsung dari posttest EliteMentor adalah tiket lanjutan, pemilik thread "Buka EliteMentor langsung ke modul tugas" (data `score_after`) bersama paket ini (persetujuan manusia). Skrip UAT ketiga memakai jalur wawancara ulang.
- **A10 Privasi**: transkrip hanya peserta (PO-6); atasan melihat status tim dan, setelah HR menyetujui skor, gap timnya (DN-1 A7). Konteks AI tanpa nama atau email.

## 9. Test yang ditulis lebih dulu

- `tests/unit/pareto.test.js`: `gapPercent`, `paretoMet`, `paretoSettings`, `activePlanItem` (TNA dulu, in_progress dulu, hanya `sent`, `assignedAt` null, kosong → null), `careerState` dengan `paretoMet`.
- `tests/unit/dna-ai.test.js` (tambahan): prompt tier `pareto` memuat nama kompetensi tema itu dan tidak memuat target maupun kompetensi lain; `parseDnaSummary` tier `pareto` memakai tema dari argumen; stub tanpa pilihan.
- `tests/integration/dna-pareto.test.js`:
  - flag mati → 403 di GET/PUT pareto, tier `pareto`, pareto-plan;
  - PUT pareto: HR saja; jabatan lain / pensiun / tanpa level / duplikat / > 10 → 400; urutan tersimpan; mengosongkan; pensiun kompetensi mengosongkan peringkat;
  - tugaskan tier `pareto`: HR dan atasan; daftar kosong 409 `PARETO_EMPTY`; kamus belum sah 409 `DICTIONARY_NOT_APPROVED`; penugasan `employee` berjalan → skipped; `leader_after_validation`: HR 403, atasan tanpa validasi 409;
  - router: `dna.interview` mati + `dna.pareto` menyala → tier `pareto` jalan, tier `employee` 403;
  - alur penuh: persetujuan `dna-pareto-v1.1` → N pertanyaan (stub menerima nama kompetensi tema, `options` kosong), jawaban ke-(N+1) 409, ringkasan tema `p1..pN`, konfirmasi → `drain()` → usulan skor dengan `gapPercent` → HR setujui → rencana B4 menunjukkan `paretoRank` dan `gapPercent`;
  - pareto-plan: atasan bawahan sendiri saja (lain dan dirinya 404); `NOT_PARETO`, `NOT_ASSESSED`, `NO_GAP`, `MODULE_NOT_READY` tanpa baris; course Moodle saja → `MODULE_NOT_READY`; sukses membuat baris `origin 'pareto'` dengan `competency_id` dan `li_module_id`; kedua kali 409 `ALREADY_PLANNED`; EliteMentor belum dikonfigurasi → 201 `not_sent`; kirim ulang; skor baru ≥ target disetujui → rencana `completed`;
  - temuan TNA di luar Pareto → 409 `OUTSIDE_PARETO` di plan, PATCH course, assign; `outsidePareto` di data tinjauan; flag mati → perilaku lama;
  - promosi: flag menyala → `eligible` bila Pareto terpenuhi dan OKR ≥ ambang, `on_track` bila belum, `no_path` bila daftar kosong; flag mati tidak berubah.
- Test TNA penugasan EliteMentor yang ada tetap hijau setelah ekstraksi (`tinjauan-hr.test.js`, `lti.test.js`).
- Migrasi naik-turun-naik (CI).
- `apps/web/e2e/pareto.spec.ts` (API mock): kolom Pareto di Kamus (simpan, pengumuman status); HR menugaskan wawancara Pareto; karyawan menjawab tanpa pilihan dengan label topik; detail karyawan "Tugaskan modul" sukses, "Modul belum tersedia", dan "Kirim ulang"; Tinjauan HR chip di luar Pareto tanpa tombol rencana; tanpa flag tidak ada bagian Pareto.
- Profil flag: test RV-1.14 yang mewajibkan setiap flag tercatat di profil tetap hijau.

## 10. Daftar perubahan

- [ ] `apps/api/migrations/20261231000100-pareto-kompetensi.js`
- [ ] `apps/api/src/core/flags/index.js` (+ `DNA_PARETO`), `profiles/tahap-ukur.json`, `profiles/uji-ulang.json`, prasyarat
- [ ] `apps/api/src/core/consent-texts/document.js` (jenis `dna-pareto`) dan migrasi teksnya
- [ ] `apps/api/src/modules/dna/pareto.js` (`gapPercent`, `paretoMet`, `paretoSettings`) dan `pareto-routes.js` (§6.1, §6.4)
- [ ] `apps/api/src/modules/dna/index.js`, `apps/api/src/app.js` (dependensi router DNA)
- [ ] `apps/api/src/modules/tna/plan-order.js`, `plan-assign.js`, `review-workspace.js`, `index.js` (§6.4.4, §6.5)
- [ ] `apps/api/src/modules/dna/interview.js`, `src/db/dna-interview-stores.js` (tier `pareto`, gerbang flag, rencana selesai, pensiun)
- [ ] `apps/api/src/ai/prompts.js`, `stub-provider.js`, `bedrock-provider.js`, `index.js` (tier `pareto`)
- [ ] `apps/api/src/db/lna-stores.js` (`pareto_rank`, rencana Pareto, data promosi, `outsidePareto`)
- [ ] `apps/api/src/modules/dna/development-routes.js` (§6.3)
- [ ] `apps/api/src/modules/dna/career.js`, `career-routes.js` (§6.6)
- [ ] web: klien API, tab Kamus B4, `DnaInterviewView.vue`/`DnaInterviewSession.vue`, detail karyawan B4, usulan skor, Tinjauan HR, Career & Promotion
- [ ] test §9, `CONTEXT.md` (istilah), spek ini

## 11. Catatan untuk action item 12 (bukan bagian PR ini)

Rancangan modul (`li_module_drafts`) ditinjau lewat `POST /li/drafts/:id/review` oleh peran `reviewer` B13. MoM UAT 23 Des keputusan 7: SME = atasan. Paket nanti: peninjau = atasan pemilik jabatan modul itu (DN-1 A1 lewat `li_module_job_roles`), daftar rancangan menunggu tampil di beranda atasan, bukan di halaman HR. Dikerjakan bersama dibukanya kembali "Buat modul dengan ELGOS".

## 12. Alternatif yang dipertimbangkan

- **Penanda Pareto di `li_modules`.** Ditolak: di profil tahap ukur `module.li` mati dan Paket DACUM dengan lembar Modul ditolak (PR96-7), jadi `li_modules` bisa kosong; Development Needs membaca `lna_competencies` (usul thread "Siapkan enam perbaikan").
- **Daftar Pareto dihitung otomatis dari gap terbesar** (`tna/pareto.js`, 80% kumulatif). Ditolak: Pak Eji menyebut daftar tetap (PE-14, sepuluh modul), dan wawancara harus terjadi sebelum ada gap.
- **Mengganti tema tier `employee`.** Ditolak: mengubah perilaku DN-1 yang sudah diuji; tier baru bisa dimatikan sendiri.
- **Rencana dari gap DNA lewat temuan buatan** (`lna_findings`). Ditolak: temuan butuh proyek dan tinjauan TNA; kolom `competency_id` di rencana lebih jujur.

## 13. Triase review egm spek (31 Des)

Empat reviewer goldfish (comprehension, zoom-out, implementation-readiness, design) membaca draf pertama. Keputusan:

| Temuan | Keputusan | Di mana |
| --- | --- | --- |
| Batas daftar 20 vs maxQuestions 10 membuat "Pareto terpenuhi" mustahil | Diterima: daftar maks 10, wawancara mencakup seluruh daftar, setelan `maxQuestions` dihapus | §3, §4, §6.2 |
| Kompetensi tanpa Level Program tidak pernah dinilai | Diterima: PUT menolak (400) | §6.1 |
| Istilah course / modul / modul Library / modul EliteMentor kabur; bentrok "Modul Pareto" di CONTEXT.md | Diterima: glosarium §3, istilah lama diganti "Katalog course" | §3, §7, CONTEXT.md |
| Gerbang penilaian tier tersebar (sweep, POST /score, empat query store) | Diterima: lokasi ditulis eksplisit | §5, §6.2 |
| Tema DNA_THEMES beku, jumlah pertanyaan tetap | Diterima: tema `p1..pN` dikirim eksplisit, `options` dipaksa kosong, label tema di GET /session | §6.2 |
| Persetujuan DN-1 menyebut "bukan penilaian kinerja" padahal dipakai promosi | Diterima: teks persetujuan baru `dna-pareto` | §5 |
| Pencocokan katalog bisa memilih course Moodle | Diterima: target `['elitementor']` saja | §3, §6.4.1 |
| Kirim ulang tidak ada di jalur DNA | Diterima: rute `/send` | §6.4.2 |
| Siklus hidup rencana: siapa menutup | Diterima: persetujuan skor ≥ target menutup rencana | §6.4.5 |
| Balapan PUT dan unik | Diterima: kunci advisory kamus, 23505 → 409 | §6.1 |
| Dua wawancara (employee + pareto) saling menggantikan usulan | Diterima: penugasan baru `skipped` bila ada yang berjalan | §6.2 |
| OUTSIDE_PARETO bisa dilewati lewat PATCH course dan assign | Diterima untuk PATCH dan assign; ekspor dan rematch ⏳ | §6.5 |
| Peran tidak konsisten | Diterima: satu tabel peran | §6 |
| Gap % bertentangan dengan Q12 | Diterima sebagian: gap % hanya tampilan, status tetap selisih tingkat | §3 |
| Lingkup terlalu besar, pisah PR | Ditolak: satu PR, satu commit per bagian, agar dua thread lain punya satu cabang acuan; commit data lebih dulu | §2 |
| Opsi murah: tier employee dengan potret Pareto | Ditolak: empat tema tetap DN-1 tidak bisa menampung 10 kompetensi tanpa mengubah tier employee yang sudah dipakai | §6.2 |
| Hapus setelan `assignBy` | Ditolak: koordinator meminta aturan 8 Des mudah dikembalikan | §5 |
| Penanda "Pertanyaan n dari N" vs MoM butir 6 | Diserahkan ke RV-1.17; paket ini tidak menambah teks jumlah | §7 |
| "Sampai kompeten" tanpa pemenuhan otomatis | ⏳ Diterima: wawancara ulang; pemenuhan dari EliteMentor tiket lanjutan | §8 A9 |
| `/promotion-candidates` lama tetap berbasis program | ⏳ Diterima (B16 C14) | §6.6 |
| Daftar per jabatan, bukan per jenjang | ⏳ Diterima | §6.6 |
| `down` migrasi menghapus resource link LTI | ⏳ Diterima, hanya rollback darurat | §4 |
