# DN-1 · Wawancara AI Developmental Needs (validasi kamus dan posisi Basic · Intermediate · Advanced)

- Submodul: DNA. Lanjutan B4 (`docs/designs/b4-developmental-needs.md`); pola mengikuti B10 tahap 1–2 (`docs/designs/b10-core-competencies.md` §6.3 dan §11).
- Flag baru: `dna.interview` (default mati). Semua endpoint dan layar di sini juga butuh `module.dna` (lewat `requireSubmodule('dna')`) dan `dna.development` (kamus B4). Flag POC `dna.ai_interview` (`/dna/sessions`) tidak diubah dan tidak dipakai.
- Migrasi: `apps/api/migrations/20261208000100-dna-wawancara.js` (raw SQL, punya `down`).
- Reviewer wajib: Andrian (migrasi, `core/consent`, `core/flags`, `src/ai/*`, store bersama).
- Gerbang: `npm run lint`, `npm test`, `npm run build`, `npm run e2e`.
- Demo UAT 11 Des tidak berubah: flag baru mati, dan PR ini tidak menyalakan flag di seed demo (`apps/api/scripts/demo-flags.js`).

Sumber acuan:

- Laporan bug user 8 Des: tombol "Buka wawancara AI" pada kartu "Agen AI · Validasi kamus kompetensi" di Developmental Needs membuka `/cc?tab=aiv` (wawancara Core Competencies). Penyebab: `aivTo` di `DevelopmentNeedsView.vue` meniru aksi bersama `go.aiv` mockup, yang untuk HR membuka tab Wawancara AI Core Competencies dan untuk peran lain layar `aiv` (juga CCA). PR #72 tidak mengubahnya.
- Mockup final Pak Eji (`/mnt/project-files/elgos-eksekusi/mockup-final-pak-eji/project/Main.dc.html`) baris 392: "AI mewawancarai atasan pemilik jabatan untuk memvalidasi hasil DACUM, lalu karyawan jabatan itu untuk menilai posisi mereka pada tingkat Basic, Intermediate, Advanced." Mockup tidak punya layar wawancara DNA; layar di sini memakai pola layar Wawancara AI CCA yang sudah 1:1 dengan mockup.
- Keputusan user 8 Des (kartu di thread "Perbaiki tautan wawancara Developmental Needs"):
  - **K1** bangun wawancara AI khusus DNA (bukan menyembunyikan tombol);
  - **K2** dua tahap: atasan memvalidasi kamus, lalu karyawan menilai posisi BIA;
  - **K3** hasil validasi atasan = usulan perubahan kamus yang disahkan HR per butir;
  - **K4** skor AI karyawan masuk gap hanya setelah HR menyetujui (pola tinjauan hasil AI PK-14, `docs/designs/b7-tinjauan-hr.md`);
  - **K5** penugasan: HR → atasan pemilik jabatan → anggota tim atasan itu;
  - **K6** tahap karyawan untuk jabatan X baru boleh ditugaskan setelah HR memutus semua usulan kamus X. [⚠️ BELUM TERVERIFIKASI: kartu belum dijawab saat revisi ini; dipakai rekomendasi.]
  - **K7** usulan "pensiunkan kompetensi" yang diterima HR = kompetensi dipensiunkan, riwayat skor, katalog, intervensi, dan dampak tetap.
- `CLAUDE.md` aturan 1–7.

## 1. Tujuan

Tombol "Buka wawancara AI" di Developmental Needs harus membuka wawancara yang dijanjikan kartunya, bukan wawancara Core Competencies. Alurnya, dari sudut pengguna:

1. HR memilih jabatan X dan menugaskan satu atau lebih **atasan pemilik jabatan** (§3).
2. Atasan menjalani **wawancara validasi kamus**: 4 pertanyaan AI tentang kompetensi, tingkat BIA, target, dan prioritas jabatan X. Di akhir, atasan memeriksa ringkasan dan daftar **usulan kamus** (tambah, ubah, pensiunkan kompetensi), lalu mengirimnya.
3. HR menerima atau menolak tiap usulan. Usulan yang diterima langsung mengubah kamus; kamus X lalu berstatus "menunggu pengesahan HR" sampai HR menekan "Sahkan kamus" B4 (A8 B4). Perubahan berlaku untuk tahap dan rencana B4 sejak diterima, sama seperti impor kamus sekarang (B4 A7).
4. Setelah tidak ada lagi usulan menunggu untuk X (K6), atasan yang sudah selesai menugaskan **bawahan langsungnya yang memegang jabatan X**.
5. Karyawan menjalani **wawancara posisi pengembangan**: 4 pertanyaan tentang pengalaman pada modul Basic, Intermediate, Advanced, dan dukungan yang dibutuhkan. Karyawan memeriksa ringkasan lalu mengirimnya. Karyawan tidak melihat skor.
6. ELGOS menilai jawaban dua kali dengan AI dan menyimpan **usulan skor** 0–4 per kompetensi (di latar, A6).
7. HR menyetujui atau menolak usulan skor. Yang disetujui menjadi asesmen biasa (`lna_assessments`, sumber `ai_interview`), sehingga tahap, rencana, dan gap B4 berubah, dan atasan langsung melihatnya di rencana timnya (sama seperti asesmen lain).

## 2. Cakupan

Dalam PR ini:

- perbaikan tujuan tombol kartu Agen AI DNA;
- data, migrasi, flag, dua teks persetujuan draf;
- API penugasan, sesi percakapan, ringkasan, usulan kamus, usulan skor, tinjauan HR, pensiun kompetensi;
- layar `/dna/wawancara` (HR, atasan, karyawan), layar sesi, panel usulan di tab Kamus dan tab Kebutuhan pegawai B4;
- ekspor dan hapus data karyawan (PK-15) untuk data baru.

Di luar cakupan:

- wawancara suara (B19), pengingat H-3/H-1, persona QA malam DNA;
- membangun kamus dari nol lewat wawancara SME/DACUM (RG-1c; stub `POST /dna/dacum/sessions` 501 tetap);
- usulan untuk job function (tambah/ganti nama fungsi kerja): tidak ada tema atasan tentang job function; perubahan job function tetap lewat impor kamus B4;
- mesin wawancara bersama CCA + DNA (§11 A1);
- menyalakan flag di demo atau prod: keputusan user setelah legal menyetujui teks persetujuan.

## 3. Istilah

- **Tier wawancara** = `leader` (atasan, validasi kamus) atau `employee` (karyawan, posisi BIA). Beda dari **tingkat program** (`programTier` = basic/intermediate/advanced, disingkat **BIA**) dan dari jenjang karier.
- **Atasan pemilik jabatan X** = pengguna aktif berperan `supervisor`, `pimpinan`, atau `role_leader` yang punya minimal satu bawahan langsung (`users.supervisor_id`) dengan `job_role_id = X`. Ketiganya memakai tampilan `atasan`. Satu jabatan bisa punya beberapa atasan pemilik.
- **Penugasan DNA** (`dna_assignments`) = satu wawancara untuk satu orang, satu tier, satu jabatan. Sesi = penugasan (B10 D-1); tabel sesi B6 tidak dipakai karena wajib punya proyek.
- **Putaran** = satu percobaan wawancara dalam satu penugasan; "Ulangi" memulai putaran kedua (maksimal satu kali).
- **Kamus jabatan X** = kompetensi `kind = 'job'`, `job_role_id = X`, belum dipensiunkan.
- **Potret** = daftar ID kompetensi kamus X yang disimpan saat peserta menyetujui teks persetujuan (A3).
- **Usulan kamus** (`dna_dictionary_proposals`) = satu butir `add`/`change`/`retire` dari wawancara atasan.
- **Usulan skor** (`dna_score_proposals`) = satu skor 0–4 untuk satu karyawan × satu kompetensi dari wawancara karyawan.
- **Pensiun kompetensi** = `lna_competencies.retired_at` terisi: kompetensi tidak tampil di kamus, kurikulum, tahap, rencana, dan gap DNA, tetapi barisnya, asesmennya, dan tautan modul lain tetap ada.
- Kode lain: PO-6 = transkrip hanya untuk orang yang diwawancarai; R2-2 = setiap baca data individu dicatat di audit; PK-15 = ekspor/hapus data karyawan; B2 = Super Admin tidak masuk isi wawancara; RG-3 = cakupan data karyawan per peran; PM-10 = konteks AI tanpa data pribadi.

## 4. Data dan migrasi

`20261208000100-dna-wawancara.js`, diawali `SET search_path TO "${S}"`.

`up`:

- `lna_competencies` + `retired_at timestamptz`, `retired_by uuid` FK users SET NULL. Kompetensi lama `retired_at` NULL (tidak berubah).
- `dna_assignments`:
  `id uuid PK DEFAULT gen_random_uuid()`, `tenant_id` FK tenants CASCADE, `job_role_id` FK `lna_job_roles` CASCADE, `assignee_id` FK users CASCADE, `assigned_by` FK users SET NULL, `tier` CHECK (`leader`,`employee`), `parent_id` FK `dna_assignments` SET NULL, `due_date date NOT NULL`, `duration_minutes smallint NOT NULL DEFAULT 10 CHECK 5–60`, `status` CHECK (`assigned`,`in_progress`,`completed`,`cancelled`) DEFAULT `assigned`, `consent_version varchar(64)`, `consent_at`, `started_at`, `summary text` (JSON terenkripsi `{ themes, proposals? }`), `summary_at`, `restart_count smallint NOT NULL DEFAULT 0`, `context_competency_ids uuid[]`, `scoring_started_at timestamptz`, `scored_at timestamptz`, `scoring_error varchar(64)`, `completed_at`, `created_at`, `updated_at`.
  Indeks: unik parsial `(tenant_id, assignee_id, tier, job_role_id) WHERE status IN ('assigned','in_progress')`; `(tenant_id, assignee_id, tier, job_role_id, created_at DESC)`; `(tenant_id, job_role_id, tier)`; `(tenant_id, parent_id)`.
- `dna_interview_turns`: `id uuid PK`, `tenant_id` FK CASCADE, `assignment_id` FK `dna_assignments` CASCADE, `position smallint CHECK 1–8`, `role` CHECK (`ai`,`participant`), `theme varchar(16)`, `text text` terenkripsi, `options text` NULL (JSON terenkripsi, hanya giliran AI), `created_at`; `UNIQUE (assignment_id, position)`.
- `dna_dictionary_proposals`: `id`, `tenant_id` FK CASCADE, `assignment_id` FK CASCADE, `job_role_id` FK CASCADE, `kind` CHECK (`add`,`change`,`retire`), `competency_id` FK `lna_competencies` SET NULL, `competency_name varchar(255)` (potret nama saat diusulkan; untuk `add` = nama usulan), `name varchar(255)`, `program_tier` NULL atau BIA, `required_score smallint` NULL atau 0–4, `reason text` terenkripsi, `status` CHECK (`pending`,`accepted`,`rejected`,`stale`) DEFAULT `pending`, `decided_by` FK users SET NULL, `decided_at`, `created_competency_id` FK `lna_competencies` SET NULL, `created_at`. Tidak ada CHECK yang mewajibkan `competency_id`: bila kompetensi terhapus, kolom menjadi NULL dan usulan `change`/`retire` itu diperlakukan `stale` saat diputus. Indeks `(tenant_id, job_role_id, status)`.
- `dna_score_proposals`: `id`, `tenant_id` FK CASCADE, `assignment_id` FK CASCADE, `job_role_id` FK `lna_job_roles` CASCADE, `user_id` FK users CASCADE, `competency_id` FK `lna_competencies` CASCADE, `score smallint 0–4`, `score_second smallint` NULL, `agreement boolean NOT NULL`, `confidence numeric(4,3)`, `evidence text` terenkripsi, `status` CHECK (`pending`,`approved`,`rejected`,`superseded`) DEFAULT `pending`, `assessment_id` FK `lna_assessments` SET NULL, `decided_by` FK users SET NULL, `decided_at`, `created_at`; `UNIQUE (assignment_id, competency_id)`; indeks `(tenant_id, job_role_id, status)`, `(tenant_id, user_id, competency_id)`.
- `ai_usage_logs`: CHECK `operation` ditambah `dna_question`, `summarize_dna`.

`down` (semua `IF EXISTS`):

1. `DELETE FROM ai_usage_logs WHERE operation IN ('dna_question','summarize_dna')`; CHECK dikembalikan ke `('next_question','assess_competencies','analyze_tna','assistant_reply','summarize_cca','lim_question','summarize_lim','voice_live')`. [⏳ DITERIMA: riwayat biaya dua operasi itu hilang saat `down`.]
2. `DROP TABLE dna_score_proposals, dna_dictionary_proposals, dna_interview_turns, dna_assignments`.
3. `ALTER TABLE lna_competencies DROP COLUMN retired_by, DROP COLUMN retired_at`. Kompetensi yang sudah dipensiunkan aktif kembali. [⏳ DITERIMA: `down` hanya dipakai untuk rollback darurat.]

`lna_assessments` tidak diubah. Skor yang disetujui ditulis dengan `source = 'ai_interview'` dan `assessor = 'Wawancara AI DNA · disetujui <nama HR>'`, sehingga tetap bisa dibedakan dari asesmen POC setelah `down`.

## 5. Kontrak AI

Ditambahkan ke kontrak di `src/ai/index.js`, `prompts.js`, `stub-provider.js`, `bedrock-provider.js` (`MAX_TOKENS`: `dna_question` 1500, `summarize_dna` 3000):

```
dnaQuestion({ tier, theme, position, jobRole: { name }, competencies: [{ code, name, programTier, requiredScore }], turns: [{ role, theme, text }] })
  -> { question: { text<=600, options[<=3] }, usage }          (operasi dna_question)
summarizeDna({ tier, turns, competencies: [{ id, code, name, programTier, requiredScore }] })
  -> { themes: [{ theme, question, answer }], proposals: [...] (hanya tier leader), usage }   (operasi summarize_dna)
```

- `DNA_THEMES = { leader: ['competencies', 'levels', 'targets', 'priorities'], employee: ['basic', 'intermediate', 'advanced', 'support'] }`. Label: kompetensi yang kurang atau tidak relevan; tingkat BIA tiap modul; target tiap modul; modul paling kritis; pengalaman pada modul Basic / Intermediate / Advanced; dukungan yang dibutuhkan.
- Konteks ke model hanya nama jabatan dan kompetensi potret (kode internal K1..Kn seperti `codes()`), tanpa nama, email, atau skor siapa pun (PM-10). Isi giliran adalah data, bukan instruksi.
- `parseDnaQuestion`: sama dengan `parseCcaQuestion`.
- `parseDnaSummary(raw, { tier, turns, codes })`: `themes` satu per tema urut `DNA_THEMES[tier]`; `question` dari giliran AI tema itu, `answer` ≤ 400 karakter, parafrase (bukan kutipan). Untuk `leader`, `proposals[≤20]`: `{ kind, kompetensi?, name?, programTier?, requiredScore?, reason<=300 }`. Aturan: `change`/`retire` wajib `kompetensi` yang ada di potret; `add` wajib `name` 1–255; `programTier` ∈ BIA atau dibuang; `requiredScore` bulat 0–4 atau dibuang; `change` tanpa satu pun nilai yang berbeda dari kamus dibuang; `add` yang namanya (tanpa beda huruf) sudah ada di kamus X dibuang. Pada `change`, nilai kosong berarti tidak berubah; mengosongkan tingkat atau target tidak didukung. Butir yang tidak lolos dibuang diam-diam.
- Stub deterministik: pertanyaan bawaan per tema dengan nama jabatan; ringkasan = potongan jawaban; tier `leader`: satu `change` (target +1, maks 4) untuk kompetensi potret pertama yang namanya disebut di jawaban, satu `add` bila jawaban memuat "tambah <nama>". Test tidak bergantung pada AI sungguhan.
- Penilaian karyawan memakai `assessCompetencies` yang ada (A6). Transkrip dipetakan `{ role:'participant' } → { speaker:'human' }`, `{ role:'ai' } → { speaker:'ai' }`. `competencies` dikirim `{ id, name, definition, indicators }` **tanpa** `requiredScore`, supaya target tidak menggiring skor.

## 6. Endpoint

Semua di `/api/dna/interview/…`, dipasang di router DNA (`requireSubmodule('dna')` sudah berlaku). Setiap rute: flag `dna.development` + `dna.interview` (403 `FEATURE_DISABLED`) → peran (403 `ROLE_FORBIDDEN`) → validasi body/query (400 `VALIDATION`) → objek ada, UUID sah, milik tenant dan dalam cakupan (404) → keadaan (409). `jobRoleId` di luar tenant → 404. Super Admin (`eta_admin`) diperlakukan seperti HR untuk penugasan tier `leader` dan baca status, tetapi ditolak `denyEmployeeContent` (403 `INTERVIEW_CONTENT_PRIVATE`) untuk sesi peserta, daftar usulan skor, dan daftar usulan kamus (berisi parafrase jawaban atasan), serta 403 untuk keputusan (keputusan hanya `hr_admin`).

### 6.1 Penugasan

| Metode | Path | Peran | Hasil |
| --- | --- | --- | --- |
| GET | `/assignments?jobRoleId=` | semua peran yang lolos flag | `mine: [{ id, tier, jobRoleId, jobRoleName, status, dueDate, durationMinutes }]` = penugasan terbaru pemanggil per (tier, jabatan). HR/Super Admin: `jobRoleId` wajib (400 bila kosong); `leaders: [{ userId, name, teamTotal, assignment: { id, status, dueDate } \| null, teamAssigned, teamDone }]`, `kpis: { leadersEligible, leadersAssigned, leadersCompleted, employeesCompleted, dictionaryProposalsPending, scoreProposalsPending, unscored }`. Atasan (supervisor/pimpinan/role_leader): `jobs: [{ jobRoleId, jobRoleName, leaderAssignment, canAssign, blockedBy: null \| 'LEADER_INTERVIEW_REQUIRED' \| 'DICTIONARY_REVIEW_PENDING', team: [{ userId, name, assignment: { id, status } \| null }] }]` untuk setiap jabatan tempat ia atasan pemilik. Tanpa ringkasan atau skor. |
| POST | `/assignments` | `hr_admin`/`eta_admin` untuk `leader`; atasan untuk `employee` | Body `{ tier, jobRoleId, assigneeIds[1..200], dueDate, durationMinutes? }`. 201 `{ tier, assigned: [publicAssignment], skipped: [{ userId, reason }], rejected: [id] }`. |
| PATCH | `/assignments/:id` | penugas; HR/Super Admin untuk tier `leader` | Body `{ status: 'cancelled' }`. Hanya dari `assigned`, selain itu 409 `INVALID_STATE`. Penugasan `employee` buatan atasan → 404 untuk HR. 200 `publicAssignment`. |

Aturan A2 berlaku untuk POST.

### 6.2 Sesi peserta

Hanya `assignee_id = req.user.id`; orang lain 404. Bentuk, keadaan, konkurensi (kunci baris `FOR UPDATE`, sisip bersyarat, 409 `INVALID_STATE`), dan kode galat sama dengan B10 §11.4. Path: `GET /assignments/:id/session`, `POST /assignments/:id/consent`, `POST /assignments/:id/turns`, `POST /assignments/:id/summary`, `POST /assignments/:id/summary/confirm`, `POST /assignments/:id/restart`. Perbedaan:

- `consentVersionRequired` = `currentConsentVersion('dna_validasi')` untuk `leader`, `currentConsentVersion('dna_posisi')` untuk `employee` (§7).
- `POST /consent`: 409 `DICTIONARY_EMPTY` bila kamus X tidak punya kompetensi; menyimpan potret (A3).
- `GET /session` dan kedua jalur `POST /summary` (baru dan yang sudah ada) mengembalikan `summary: { themes, proposals?, createdAt }`. `proposals` hanya untuk `leader`: `[{ kind, competencyName, current: { programTier, requiredScore } \| null, proposed: { name?, programTier?, requiredScore? }, reason }]`.
- `POST /summary/confirm`, satu transaksi bersyarat (`status='in_progress' AND summary_at IS NOT NULL`):
  - `leader`: status `completed`; usulan disalin ke `dna_dictionary_proposals` (`pending`) setelah membuang yang ID kompetensinya sudah tidak ada atau sudah pensiun di kamus X (pola `dropMissingLinks`). 200 `{ status: 'completed', proposals: <jumlah tersimpan> }`.
  - `employee`: status `completed`. Setelah transaksi selesai, penilaian dijalankan di latar (A6); respons tidak menunggu. 200 `{ status: 'completed' }`.
- Audit: `create dna.interview_consent`, `create dna.interview_summary`, `update dna.assignment {status:'completed'}`, `delete dna.interview_transcript` (ulangi). `GET /session` mencatat `readIndividual dna.interview_transcript` (R2-2), sama dengan B6.

### 6.3 Tinjauan HR

| Metode | Path | Peran | Hasil |
| --- | --- | --- | --- |
| GET | `/dictionary-proposals?jobRoleId=&status=` | `hr_admin` | `status` bawaan `pending`. `[{ id, kind, status, competencyId, competencyName, current: { name, programTier, requiredScore } \| null, proposed: { name, programTier, requiredScore }, reason, proposer: { userId, name }, createdAt }]`, urut nama kompetensi lalu waktu. Audit `readIndividual dna.dictionary_proposals` dengan `employeeIds` = pengusul. |
| POST | `/dictionary-proposals/:id/decision` | `hr_admin` | Body `{ decision: 'accept' \| 'reject' }`. Lihat A5. 200 `{ status, competencyId }`; 409 `INVALID_STATE` bila usulan bukan `pending`; 409 `PROPOSAL_STALE` (usulan ditandai `stale`) bila kompetensinya terhapus/pensiun, atau nama `add` sudah ada di kamus. Audit `update dna.dictionary { event: 'proposal', proposalId, kind, decision }`. |
| GET | `/score-proposals?jobRoleId=&status=` | `hr_admin` | `status` bawaan `pending`. `[{ id, user: { id, name }, competency: { id, code, name, programTier }, score, scoreSecond, agreement, confidence, evidence, current: { score, source, assessedAt } \| null, completedAt }]` (`current` = asesmen terbaru saat ini, supaya HR melihat skor yang akan diganti). Cakupan `visibleEmployeeScope()` HR (semua). Audit `readIndividual dna.score_proposals`. |
| POST | `/score-proposals/decision` | `hr_admin` | Body `{ ids[1..200], decision: 'approve' \| 'reject' }`. Lihat A6. 200 `{ approved \| rejected: [id], skipped: [{ id, reason }] }`. Audit `create dna.assessment { source: 'ai_interview', via: 'dna_interview', count }` bila ada yang disetujui. |
| POST | `/assignments/:id/score` | `hr_admin` | Ulangi penilaian untuk penugasan `employee` berstatus `completed` dengan `scored_at` NULL dan tidak sedang dinilai (klaim A6). 202 `{ queued: true }`; 409 `INVALID_STATE` bila tier `leader`, belum selesai, sudah dinilai, atau sedang dinilai. |
| GET | `/assignments/unscored?jobRoleId=` | `hr_admin` | Penugasan `employee` selesai tanpa `scored_at`: `[{ id, user: { id, name }, completedAt, scoringError }]`. |

## 7. Teks persetujuan

`CONSENT_VERSIONS.dna` tetap kosong, jadi sesi POC `/dna/sessions` tetap tertutup dan test `poc-dna-tna` tidak berubah. Ditambah dua kunci baru di `core/consent` dan `apps/web/src/content/consent.ts`:

- `dna_validasi: ['dna-validasi-consent-id-v1.0']` (atasan): tujuan "memvalidasi kamus kompetensi jabatan; bukan penilaian kinerja Anda". Siapa melihat apa: transkrip hanya Anda; HR melihat usulan perubahan kamus beserta alasan singkat yang diringkas AI dari jawaban Anda.
- `dna_posisi: ['dna-posisi-consent-id-v1.0']` (karyawan): tujuan "memetakan posisi pengembangan Anda pada tingkat Basic, Intermediate, Advanced untuk rencana belajar; bukan penilaian kinerja". Siapa melihat apa: transkrip hanya Anda; HR melihat usulan skor per kompetensi dan alasan singkatnya; **skor yang disetujui HR masuk rencana pengembangan Anda dan dapat dilihat atasan langsung**.

[⏳ DITERIMA: kedua teks draf menunggu legal, sama dengan `cca-consent-id-v1.0`; flag tetap mati sampai legal setuju.]

## 8. Aturan bisnis

- **A1 Atasan pemilik.** Definisi di §3. Daftar `leaders` HR untuk X hanya berisi mereka. HR tidak bisa menugaskan `leader` ke orang lain (masuk `rejected`).
- **A2 Penugasan.**
  - HR → `leader` untuk X. Atasan → `employee` untuk X hanya bila ia punya **minimal satu** penugasan `leader` `completed` untuk X (putaran mana pun; 409 `LEADER_INTERVIEW_REQUIRED`) dan tidak ada usulan kamus `pending` untuk X (409 `DICTIONARY_REVIEW_PENDING`, K6).
  - Yang boleh ditugaskan atasan: bawahan langsungnya dengan `job_role_id = X`. Atasan yang memegang jabatan X sendiri bisa ditugaskan `employee` oleh atasannya.
  - Id di luar aturan (tenant lain, bukan UUID, bukan bawahan, jabatan lain) → `rejected` tanpa sebab. Orang yang masih punya penugasan berjalan di tier + jabatan yang sama → `skipped`.
  - Kamus X kosong → 409 `DICTIONARY_EMPTY`.
  - `dueDate` valid, tidak sebelum hari ini (WIB); `durationMinutes` 5–60, bawaan 10. Maks 200 id.
  - `parent_id` = penugasan `leader` `completed` terbaru atasan itu untuk X.
- **A3 Potret.** Saat persetujuan disimpan ID semua kompetensi kamus X (maks 60), urut tingkat (basic, intermediate, advanced, tanpa tingkat terakhir), lalu kode, lalu nama. Kamus lebih dari 60 → hanya 60 pertama yang dibahas, dan layar sesi serta panel HR menulis "x dari y modul dibahas". [⏳ DITERIMA: batas token; mockup menyebut 48 modul untuk satu jabatan.]
- **A4 Tema.** §5. Empat pertanyaan per tier, satu per tema. Biaya: paling banyak 4 `dna_question` + 1 `summarize_dna` per putaran (dua kali bila diulang), ditambah 2 `assess_competencies` per penilaian karyawan.
- **A5 Keputusan usulan kamus (K3).** Satu transaksi: `UPDATE dna_dictionary_proposals SET status=… WHERE id=:id AND tenant_id=:t AND status='pending' RETURNING` (yang kalah 409 `INVALID_STATE`), lalu:
  - `add`: nama sudah ada di kamus X (tanpa beda huruf, termasuk yang pensiun) → `stale`. Selain itu kompetensi baru (`kind='job'`, `job_role_id=X`, `source='hr_rule'`, `program_tier` dan `required_score` dari usulan atau bawaan `toCompetency`: target 3, importance 3, tanpa kode dan jenjang karier). `created_competency_id` diisi.
  - `change`: kompetensi NULL/pensiun → `stale`. Selain itu nilai usulan yang terisi ditulis lewat `updateCompetency` yang ada.
  - `retire`: kompetensi NULL/pensiun → `stale`. Selain itu `retired_at = now()`, `retired_by` (K7). Usulan skor `pending` untuk kompetensi itu tetap ada; persetujuannya ditolak di A6.
  - `accept` apa pun mereset pengesahan **seluruh** kamus X: `UPDATE lna_competencies SET approved_at=NULL, approved_by=NULL WHERE tenant_id=:t AND job_role_id=:x AND kind='job' AND retired_at IS NULL` (supaya `retire` atas baris yang belum disahkan tidak membuat kamus tampak sah).
  - Setelah `accept` atas `change`/`retire`, usulan `pending` lain untuk kompetensi yang sama ditandai `stale` dalam transaksi yang sama. Beberapa `add` dengan nama sama: yang pertama diterima menang, sisanya `stale` saat diputus.
  - `reject`: hanya status.
- **A6 Usulan skor (K4).**
  - Klaim penilaian: `UPDATE dna_assignments SET scoring_started_at=now() WHERE id=:id AND tier='employee' AND status='completed' AND scored_at IS NULL AND (scoring_started_at IS NULL OR scoring_started_at < now() - interval '10 minutes') RETURNING`. Hanya pemenang klaim yang memanggil AI. Dijalankan di latar setelah konfirmasi (tidak ditunggu respons) dan lewat `POST /score`. Test memakai `drain()` yang menunggu semua penilaian berjalan, seperti `analysis.drain` B6.
  - Kompetensi yang dinilai: potret yang masih ada, belum pensiun, dan punya `programTier`. Bila kosong: `scored_at` diisi tanpa usulan.
  - Dua panggilan `assessCompetencies` (pass 1 dan 2).
  - Penggabungan `combineAssessments`: `score` = skor pass 1; `score_second` = skor pass 2 untuk kompetensi yang sama atau NULL; `agreement` = kedua skor sama; `confidence` dari `combineAssessments`. Kompetensi yang dilewati model di pass 1 tidak menghasilkan usulan. `evidence` ≤ 300 karakter.
  - Usulan disisipkan dan `scored_at` diisi dalam satu transaksi bersyarat `scored_at IS NULL`. Usulan `pending` lama untuk orang × kompetensi yang sama (putaran sebelumnya) ditandai `superseded`.
  - AI gagal: `scoring_started_at` dikosongkan, `scoring_error` = kode galat; HR melihatnya di `GET /assignments/unscored` dan menekan "Nilai ulang".
  - Pemakaian AI dicatat dengan `userId = assignee_id` (bukan HR), `submodule 'dna'`, `projectId` dan `sessionId` NULL.
  - Persetujuan (`approve`): per id, satu transaksi `UPDATE … SET status='approved' WHERE status='pending' RETURNING`; kompetensi pensiun/terhapus atau karyawan sudah tidak memegang jabatan X → `skipped` dan usulan tetap `pending`. Lolos → satu baris `lna_assessments` (`source='ai_interview'`, `session_id` NULL, `score`, `confidence`, `evidence` terenkripsi, `assessed_at` = `completed_at` penugasan, bukan waktu persetujuan, supaya asesmen manual yang lebih baru tetap menang menurut B4 A2), lalu `assessment_id` diisi.
- **A7 Privasi.** Transkrip hanya untuk peserta (PO-6). Ringkasan `leader` tidak punya endpoint HR; HR melihat `reason` per usulan. Ringkasan `employee` tidak keluar dari peserta; HR melihat usulan skor dan `evidence`. Atasan melihat status timnya, dan setelah HR menyetujui skor, rencana dan tahap timnya di B4 seperti asesmen lain (§7). Penilaian karyawan memakai `assessCompetenciesPrompt` yang ada, yang meminta "bukti dari jawaban karyawan"; `evidence` dipotong ≤ 300 karakter. [⚠️ BELUM TERVERIFIKASI: prompt itu tidak melarang kutipan langsung; DN-1 tidak mengubah prompt bersama B6 agar POC tidak berubah. Risiko sisa: potongan kalimat karyawan bisa sampai ke HR, sama dengan perilaku B6/PK-14 sekarang.]
- **A8 Ulangi.** Satu kali per penugasan (B10 D-5). Ulangi membuang giliran dan ringkasan; persetujuan dan potret tetap.
- **A9 Hapus dan ekspor (PK-15).** Giliran, ringkasan, dan usulan terhapus lewat CASCADE bila penugasan atau karyawan dihapus. Ekspor karyawan sendiri (`modules/employees`) memuat penugasan DNA-nya (tier, jabatan, status, tanggal) dan ringkasan `themes`. Penarikan persetujuan mengikuti CCA (belum ada untuk CCA; DN-1 juga tidak menambahkannya). Asesmen yang sudah disetujui mengikuti aturan hapus `lna_assessments` yang ada.
- **A10 Pensiun kompetensi (K7).** Kompetensi dengan `retired_at` terisi tidak diikutkan oleh pembaca DNA/B4 dan TNA di `lna-stores.js`: kamus (`listJobCompetencies`), kurikulum, tahap, rencana, overview, gap per karyawan, status kamus (A7 B4), dan konteks AI TNA/DNA. RV-3.17: impor menolak atau melewati kompetensi pensiun, dan hanya HR yang mengaktifkannya lagi (`rv-3-17-koreksi-data.md` 7.3 dan 7.4); semula impor kamus dengan nama yang sama mengaktifkannya. Modul lain (Library, intervensi, dampak, INA, admin tenant) tetap menampilkan tautan lama apa adanya. [⚠️ BELUM TERVERIFIKASI: daftar pembaca yang disaring diperiksa ulang saat implementasi dengan `grep "FROM lna_competencies"`; tiap pembaca yang tidak disaring dicatat alasannya di PR.]

## 9. Layar

- **Kartu Agen AI di `/dna`.** `aivTo` → `{ name: 'dna-aiv' }` bila `dna.interview` menyala dan `routeOpen('dna-aiv', view)`; selain itu tanpa tombol (pola yang ada). Tidak pernah ke `/cc` atau `/aiv`. Teks kartu tidak berubah (1:1 mockup).
- **Rute** (`apps/web/src/screens/b4-dna/routes.ts`):
  - `/dna/wawancara` nama `dna-aiv`, `meta: { views: ['hr','atasan','karyawan'], submodule: 'dna', flag: 'dna.interview', title: 'Wawancara AI · Developmental Needs' }`, guard: flag `dna.development` dan `dna.interview` menyala, selain itu ke `dna-poc`.
  - `/dna/wawancara/:id` nama `dna-aiv-sesi`, `meta` sama, tampilan `atasan` dan `karyawan`.
- **Menu.** Butir `dna-aiv` "Wawancara pengembangan" untuk tampilan `karyawan` dan `atasan`, `flag: 'dna.interview'`. Ini satu-satunya jalan masuk karyawan (layar B4 tidak terbuka untuk karyawan) dan untuk `pimpinan`/`role_leader` yang tidak lolos `b4Open`. [⏳ DITERIMA: mockup tidak punya butir menu ini; tampil hanya bila flag menyala.]
- **`/dna/wawancara`** (pola layar Wawancara AI CCA: kartu alur 4 langkah, KPI, tabel), breadcrumb "Learning Needs Analysis › Developmental Needs › Wawancara AI":
  - HR: chip jabatan (seperti B4), KPI (atasan ditugaskan dari yang memenuhi syarat, atasan selesai, karyawan selesai, usulan kamus menunggu, usulan skor menunggu), tabel atasan dengan "Tugaskan" dan dialog tenggat, daftar "Belum dinilai AI" dengan tombol "Nilai ulang", tautan "Tinjau usulan kamus" (tab Kamus B4) dan "Tinjau usulan skor" (tab Kebutuhan pegawai B4).
  - Atasan: per jabatan, kartu "Wawancara validasi kamus dari HR" (status, Mulai/Lanjutkan), lalu tabel tim dengan "Tugaskan" yang nonaktif disertai alasan bila `blockedBy` terisi ("Menunggu HR memutus usulan kamus").
  - Karyawan: kartu "Wawancara posisi pengembangan" per penugasan (sekitar 10 menit, 4 pertanyaan, "Dipakai untuk rencana belajar, bukan penilaian kinerja", "Skor yang disetujui HR masuk rencana pengembangan Anda dan dapat dilihat atasan langsung").
- **`/dna/wawancara/:id`**: komponen baru `DnaInterviewSession.vue` dengan alur yang sama dengan `InterviewSession.vue` CCA (persetujuan → percakapan "Pertanyaan n dari 4" dengan pilihan + isian bebas → ringkasan → "Sesuai, kirim" / "Ulangi"), tetapi teks persetujuan, label tema, dan teks selesai milik DNA; tier `leader` menampilkan daftar usulan di bawah ringkasan. Komponen CCA tidak diubah (§11 A1).
- **Tab Kamus kompetensi B4 (HR):** `UiNote` "n usulan dari wawancara atasan" + daftar usulan (nilai sekarang → usulan, alasan, pengusul) dengan Terima/Tolak per butir. Kompetensi pensiun tidak tampil di tabel kamus.
- **Tab Kebutuhan pengembangan pegawai B4 (HR):** `UiNote` "n usulan skor menunggu" + tabel usulan (karyawan, kompetensi, skor sekarang → usulan, sepakat dua penilaian atau tidak, alasan) dengan pilih-banyak dan Setujui/Tolak.
- Aksesibilitas (modern-web-guidance): dialog memakai komponen dialog yang ada (fokus masuk ke dialog dan kembali ke pemicu, Esc menutup); tombol keputusan per baris punya nama yang menyebut butirnya (mis. `aria-label="Terima usulan Analisis log"`); hasil keputusan diumumkan lewat `role="status"`; tabel memakai `<th scope>`; kotak centang pilih-banyak punya label; tombol nonaktif disertai teks alasan yang terlihat, bukan hanya `title`.

## 10. Test yang ditulis lebih dulu

- `apps/api/tests/unit/dna-ai.test.js`: `parseDnaQuestion`, `parseDnaSummary` (butir di luar potret dibuang, `change` tanpa perubahan dibuang, `add` nama ganda dibuang, tier `employee` tanpa usulan), stub deterministik.
- `apps/api/tests/integration/dna-wawancara.test.js`:
  - flag mati → 403; Super Admin: penugasan leader boleh, sesi/usulan 403, keputusan 403;
  - HR tugaskan `leader` (A1: bukan atasan pemilik → rejected; skipped; tenggat lampau 400; kamus kosong 409);
  - atasan tanpa leader selesai → 409 `LEADER_INTERVIEW_REQUIRED`; ada usulan pending → 409 `DICTIONARY_REVIEW_PENDING`; bawahan berjabatan lain → rejected; batal PATCH;
  - alur leader penuh: versi persetujuan salah 400, 4 jawaban, ringkasan dengan usulan (juga lewat `GET /session` setelah muat ulang), konfirmasi menyalin usulan;
  - keputusan: `add`/`change`/`retire` mengubah kamus, mereset pengesahan seluruh kamus (termasuk `retire` atas satu-satunya baris belum sah → `approved=false`), usulan saudara menjadi `stale`, dua `accept` paralel → satu menang 409 lainnya, kompetensi terhapus → `PROPOSAL_STALE`;
  - pensiun: kompetensi pensiun hilang dari kamus, kurikulum, rencana, dan gap; asesmen lamanya tetap ada; impor ulang nama yang sama ditolak (RV-3.17; semula mengaktifkannya);
  - alur employee penuh: konfirmasi → `drain()` → usulan `pending`, tidak ada baris `lna_assessments` baru; stub menerima transkrip `speaker:'human'` berisi jawaban peserta dan tanpa `requiredScore`;
  - setujui → asesmen baru, `assessed_at = completed_at`, tahap B4 berubah; tolak; dua persetujuan paralel → satu asesmen; karyawan pindah jabatan → skipped;
  - AI gagal saat penilaian → `unscored` → `POST /score` → usulan; klaim ganda → 409;
  - ulangi sekali lalu 409 `RESTART_LIMIT`;
  - transkrip 404 untuk HR/atasan; tenant lain 404; payload stub tanpa nama/email; audit `readIndividual` tercatat;
  - ekspor karyawan memuat penugasan DNA; hapus karyawan menghapus usulannya.
- Migrasi naik-turun-naik (CI) dan test `down` tidak menghapus `lna_assessments`.
- `apps/web/e2e/dn1-wawancara.spec.ts` (API mock): tombol kartu DNA ke `/dna/wawancara` untuk HR dan atasan (regresi bug 8 Des: bukan `/cc?tab=aiv`, bukan `/aiv`); flag mati → tanpa tombol dan tanpa menu; HR menugaskan lewat dialog (fokus kembali ke pemicu); atasan menjalankan wawancara sampai terkirim dan melihat usulan; tombol tugaskan tim nonaktif dengan alasan; karyawan masuk lewat menu; HR menerima usulan kamus dan menyetujui usulan skor dengan pengumuman `role="status"`.
- `apps/web/e2e/b4-dna.spec.ts`: dua test "Gap C7" diganti perilaku baru.

## 11. Alternatif yang dipertimbangkan

- **A1 Mesin wawancara bersama untuk CCA dan DNA** (saran review zoom-out F1). Ditunda: CCA sedang dipakai di demo UAT 11 Des dan PR integrasi #8 belum masuk dev; memindahkan `cca/interview.js` dan `InterviewSession.vue` ke modul bersama mengubah kode yang sudah diuji UAT. DN-1 menyalin pola dengan struktur yang sama supaya penggabungan nanti mekanis. Diusulkan sebagai tiket lanjutan setelah UAT (`/mattpocock-skills:to-tickets`).
- **A2 Memakai `lna_interview_sessions` B6.** Ditolak: `project_id` NOT NULL dan analisisnya menulis asesmen langsung tanpa tinjauan HR (bertentangan dengan K4).
- **A3 Status tinjauan di `lna_assessments`.** Ditolak: semua pembaca asesmen (gap, tahap, karier, TNA) harus menyaring status; tabel usulan terpisah tidak mengubah mereka.
- **A4 Hapus permanen kompetensi.** Ditolak (K7): CASCADE menghapus asesmen, tautan katalog, intervensi, dan data dampak.
- **A5 Memecah DN-1 menjadi dua PR** (review zoom-out F6). Ditolak: sesi thread ini hanya boleh push ke satu branch; DN-1 dikerjakan dalam commit terpisah per bagian (migrasi + AI, tier leader, tier employee, layar) di satu PR, semuanya di balik flag mati.

## 12. Review egm spek (8 Des) dan triase

Empat reviewer goldfish (zoom-out ZO, comprehension CO, design DE, implementation-readiness IR) membaca draf pertama (commit `00f9f2d`). Temuan berat dan keputusannya:

| Temuan | Keputusan |
| --- | --- |
| Tahap karyawan bisa jalan sebelum HR memutus usulan (ZO F2, CO H1) | Diangkat ke user (kartu K6); rekomendasi dipakai: A2 `DICTIONARY_REVIEW_PENDING` |
| CHECK `competency_id` vs `ON DELETE SET NULL` (ZO F7, DE H1, IR H3) | Diperbaiki: CHECK dihapus, `competency_name` potret, NULL → `stale` (§4) |
| Jalur hapus B4 tidak ada; hapus permanen menghapus riwayat lintas modul (DE H2, IR H4) | Diangkat ke user; user memilih pensiun (K7, A10) |
| `retire` tidak mereset pengesahan (DE H3, IR M7) | Diperbaiki: reset seluruh kamus X di setiap `accept` (A5) |
| Teks "atasan hanya melihat status" salah setelah skor disetujui (DE H4, CO L4) | Diperbaiki: §7 dan kartu karyawan |
| Potret basi membuat konfirmasi 500 (DE H5) | Diperbaiki: buang ID yang hilang saat konfirmasi dan penilaian (§6.2, A6) |
| Bentuk transkrip `role` vs `speaker` (DE M4, IR H1) | Diperbaiki: pemetaan + tanpa `requiredScore` (§5) |
| `combineAssessments` tidak memberi skor gabungan (IR H2, CO M5) | Diperbaiki: definisi `score`/`score_second`/`agreement` (A6) |
| Kontrak `dnaQuestion`/`summarizeDna` hilang (IR H5) | Diperbaiki: §5 |
| Usulan hilang saat muat ulang (IR H6) | Diperbaiki: ringkasan JSON `{ themes, proposals }` dan `GET /session` (§6.2) |
| NULL pada `change` ambigu (IR H7, CO M4, DE M8) | Diperbaiki: NULL = tidak berubah (§5) |
| Karyawan/pimpinan tidak punya jalan masuk (IR H8) | Diperbaiki: rute + butir menu ber-flag (§9) |
| Bentuk `GET /assignments` untuk banyak jabatan (IR H9, CO M6, DE M9) | Diperbaiki: §6.1; gerbang `canAssign` = ada leader selesai putaran mana pun (CO M7) |
| Tema `functions` tanpa keluaran (CO H3, ZO F3) | Diperbaiki: tema menjadi `competencies/levels/targets/priorities`; job function di luar cakupan (§2). `priorities` dan `support` tetap untuk ringkasan peserta. [⏳ DITERIMA] |
| HR membaca ringkasan leader? (CO H4) | Diperbaiki: tidak; HR melihat `reason` per usulan (A7) |
| Banyak atasan, usulan bentrok (CO H2, DE M8) | Diperbaiki: usulan saudara `stale` setelah `accept` (A5) |
| Persetujuan POC ikut terbuka (ZO F5, DE M1) | Diperbaiki: dua kunci persetujuan baru, `dna` tetap kosong (§7). Penghapusan jalur POC `/dna/sessions` + `saveDna` ditunda sampai `dna.interview` dinyalakan (tiket lanjutan) |
| Konkurensi keputusan dan penilaian (DE M2, IR M3) | Diperbaiki: update bersyarat + klaim `scoring_started_at` (A5, A6) |
| Penilaian sinkron di konfirmasi (ZO F8, DE M3, IR M4) | Diperbaiki: latar + daftar `unscored` + "Nilai ulang" (A6, §9) |
| `assessed_at = now()` mengalahkan asesmen manual yang lebih baru (DE M5, IR L5) | Diperbaiki: `assessed_at = completed_at` (A6) |
| Super Admin dan audit baca (DE M6) | Diperbaiki: `denyEmployeeContent`, `readIndividual` (§6) |
| Batas 40 kompetensi (DE M7) | Diperbaiki: 60 + "x dari y modul dibahas" (A3) |
| Mesin bersama CCA+DNA (ZO F1, IR M5) | Ditunda dengan alasan (§11 A1) |
| Pecah PR (ZO F6) | Ditolak dengan alasan (§11 A5) |
| "Posisi BIA" = skor per kompetensi? (ZO F4) | Tafsiran dipertahankan: tahap B4 sudah dihitung dari skor per kompetensi (B4 A4), jadi skor per kompetensi menempatkan karyawan pada tahap BIA. [⚠️ BELUM TERVERIFIKASI untuk Pak Eji] |
| Bukti AI bisa berisi kutipan (IR M6) | Risiko sisa dicatat (A7) |
| Temuan LOW (indeks, kode galat, daftar CHECK `down`, peran `role_leader`, kode tak terdefinisi, dll.) | Diperbaiki di §3, §4, §6, A2 |

## 13. Daftar perubahan berkas

- [x] `apps/api/migrations/20261208000100-dna-wawancara.js`
- [x] `apps/api/src/core/flags/index.js` (`DNA_INTERVIEW`)
- [x] `apps/api/src/core/consent/index.js` (`dna_validasi`, `dna_posisi`)
- [x] `apps/api/src/ai/index.js`, `prompts.js`, `stub-provider.js`, `bedrock-provider.js`
- [x] `apps/api/src/db/dna-interview-stores.js` (baru) dan pendaftarannya di `db/stores.js`
- [x] `apps/api/src/db/lna-stores.js` (saring `retired_at`, A10)
- [x] `apps/api/src/modules/dna/interview.js` (baru) dan pemasangan di `dna/index.js`
- [x] `apps/api/src/modules/employees/index.js` (ekspor A9)
- [x] `apps/api/tests/unit/dna-ai.test.js`, `apps/api/tests/integration/dna-wawancara.test.js`
- [x] `apps/web/src/content/consent.ts`
- [x] `apps/web/src/shell/menu.ts`
- [x] `apps/web/src/screens/b4-dna/` (`DevelopmentNeedsView.vue`, `routes.ts`, `api.ts`, `DnaInterviewView.vue`, `DnaInterviewSession.vue`, `DictionaryProposals.vue`, `ScoreProposals.vue`)
- [x] `apps/web/e2e/dn1-wawancara.spec.ts`, `apps/web/e2e/b4-dna.spec.ts`
- [x] `docs/designs/demo-25nov-aksi-mockup.md`, `docs/designs/b4-developmental-needs.md` (catatan C7 dan pensiun kompetensi)

Tambahan saat implementasi: `apps/api/src/modules/imports/kinds/competencies.js` (aktifkan ulang kompetensi pensiun; dihapus di RV-3.17), `apps/api/src/modules/dashboard/index.js` (hitungan kamus belum sah tanpa yang pensiun), `apps/api/src/server.js` (penyapu 120 detik), `apps/web/src/api/dna-interview.ts`, `DnaInterviewSessionView.vue`.

## 14. Review diff egm (8 Des) dan triase

Agen `egm:egm-codebase-details` dan `egm:egm-implementation-readiness` membaca diff terhadap spek ini.

| Temuan | Keparahan | Triase |
|---|---|---|
| Dua penerimaan usulan untuk kompetensi yang sama bisa deadlock: baris usulan dikunci sebelum kunci kamus | Tinggi | **Diperbaiki.** Kunci kamus (advisory) diambil dulu, baru UPDATE bersyarat. Test paralel baru: satu 200, saudaranya 409 `PROPOSAL_STALE`. Sebelum perbaikan test ini merah. |
| Penyapu lintas tenant tidak mengecek flag; transkrip tenant yang mematikan flag tetap dikirim ke AI | Major | **Diperbaiki.** `sweep()` melewati tenant yang `dna.development` atau `dna.interview`-nya mati. |
| `POST /score` membalas 202 sebelum klaim; dua klik bersamaan sama-sama 202 | Rendah | **Diperbaiki.** Klaim dilakukan di rute (`claimAndRun`); yang kalah 409. Test paralel. |
| "Belum dinilai AI" ikut menampilkan penugasan yang sedang dinilai | Rendah | **Diperbaiki.** Klaim yang masih segar disaring. |
| Hitungan kamus belum sah di dashboard ikut menghitung kompetensi pensiun | Sedang | **Diperbaiki** (`activeOnly`). |
| Super Admin: spek meminta `INTERVIEW_CONTENT_PRIVATE`, mount `/api/dna` memberi `EMPLOYEE_CONTENT_PRIVATE` | Sedang | **Diterima.** Lebih ketat; dicatat di PR sebagai penyimpangan. |
| `change`/`add` menulis SQL sendiri, bukan `updateCompetency`/`createCompetency` | Sedang | **Diterima.** Fungsi lama tidak menerima transaksi; menambahkannya mengubah kode bersama. Diserahkan ke Andrian. |
| Impor hasil DNA masih mencocokkan nama kompetensi pensiun; reaktivasi berbasis jenjang | Rendah | **Selesai di RV-3.17** (semula ditunda). |
| Kegagalan non-AI menjadi `SCORING_FAILED` dan keluar dari penyapu; lease 10 menit vs dua panggilan AI | Major/nit | **Diterima.** HR melihatnya di "Belum dinilai AI" dan bisa menilai ulang. Duplikasi usulan dicegah oleh `saveScores` bersyarat. |
| Cakupan test: batas 60, ulangi setelah ringkasan, audit transkrip, superseded, migrasi up-down-up | Rendah | **Ditunda;** dicatat di PR. |

Validasi alur terhadap mockup, BRD, dan FSD: `/mnt/project-files/elgos-eksekusi/dn1-wawancara-dna/validasi-sumber-8des.md`. Hasilnya: 5 keputusan sesuai, K2 sebagian (tahap atasan hanya ada di mockup), K6 dan K7 tanpa sumber, dan tidak ada yang bertentangan dengan BRD v1.1 atau FSD v0.4.
