# DN-1 · Wawancara AI Developmental Needs (validasi kamus dan posisi Basic · Intermediate · Advanced)

- Submodul: DNA. Lanjutan B4 (`docs/designs/b4-developmental-needs.md`), pola mengikuti B10 tahap 1–2 (`docs/designs/b10-core-competencies.md` §6.3 dan §11).
- Flag baru: `dna.interview` (default mati). Semua endpoint dan layar di sini juga butuh `module.dna` (lewat `requireSubmodule('dna')`) dan `dna.development` (kamus B4). Flag lama `dna.ai_interview` (sesi POC `/dna/sessions`) tidak diubah dan tidak dipakai.
- Migrasi: `apps/api/migrations/20261208000100-dna-wawancara.js` (raw SQL, punya `down`).
- Reviewer wajib: Andrian (migrasi, `core/consent`, `core/flags`, `src/ai/*`).
- Gerbang: `npm run lint`, `npm test`, `npm run build`, `npm run e2e`.
- Demo UAT 11 Des tidak berubah: flag baru mati, dan tidak ada flag demo yang dinyalakan oleh PR ini.

Sumber acuan:

- Laporan bug user 8 Des: tombol "Buka wawancara AI" pada kartu "Agen AI · Validasi kamus kompetensi" di Developmental Needs membuka `/cc?tab=aiv` (wawancara Core Competencies). Penyebab: `aivTo` di `DevelopmentNeedsView.vue` meniru aksi bersama `go.aiv` mockup, yang untuk HR membuka tab Wawancara AI Core Competencies dan untuk peran lain layar `aiv` (juga CCA).
- Mockup final Pak Eji (`/mnt/project-files/elgos-eksekusi/mockup-final-pak-eji/project/Main.dc.html`), baris kartu `Agen AI · Validasi kamus kompetensi`: "AI mewawancarai atasan pemilik jabatan untuk memvalidasi hasil DACUM, lalu karyawan jabatan itu untuk menilai posisi mereka pada tingkat Basic, Intermediate, Advanced." Mockup tidak punya layar wawancara DNA sendiri; layar di sini memakai pola layar Wawancara AI CCA (`aiv`) yang sudah 1:1 dengan mockup.
- Keputusan user 8 Des (kartu di thread "Perbaiki tautan wawancara Developmental Needs"):
  - **K1** bangun wawancara AI khusus DNA (bukan menyembunyikan tombol);
  - **K2** dua tahap: atasan memvalidasi kamus, lalu karyawan menilai posisi BIA;
  - **K3** hasil validasi atasan = usulan perubahan kamus yang disahkan HR per butir;
  - **K4** skor AI karyawan masuk gap hanya setelah HR menyetujui (pola PK-14);
  - **K5** penugasan: HR → atasan pemilik jabatan → anggota tim atasan itu.
- `CLAUDE.md` aturan 1–7, PO-6 (transkrip hanya untuk yang diwawancarai), R2-2 (audit baca data individu), Q12 (skala 0–4), RG-3.

## 1. Tujuan

Tombol "Buka wawancara AI" di Developmental Needs harus membuka wawancara yang dijanjikan kartunya, bukan wawancara Core Competencies. Wawancara itu punya dua tahap:

1. **Validasi kamus (tier `leader`).** HR menugaskan atasan pemilik jabatan. AI menanyai atasan apakah job function, kompetensi, tingkat program (BIA), dan target di kamus jabatan itu sudah tepat. Keluarannya ringkasan per tema dan **usulan perubahan kamus**. HR menerima atau menolak tiap usulan; usulan yang diterima mengubah kamus dan membuat kamus kembali "menunggu pengesahan HR" (B4 A7).
2. **Posisi BIA karyawan (tier `employee`).** Atasan yang sudah selesai menugaskan anggota timnya yang memegang jabatan yang sama. AI menanyai karyawan tentang pengalaman pada modul Basic, Intermediate, dan Advanced jabatannya. Keluarannya ringkasan per tema (dikonfirmasi karyawan) dan **usulan skor 0–4 per kompetensi** dari dua kali penilaian AI. HR menyetujui atau menolak usulan skor; yang disetujui masuk `lna_assessments` (sumber `ai_interview`) sehingga tahap pengembangan dan rencana B4 ikut berubah.

## 2. Cakupan dan pentahapan

| Bagian | PR ini |
| --- | --- |
| Perbaikan tujuan tombol kartu Agen AI DNA | ya |
| Data, migrasi, flag, teks persetujuan draf | ya |
| API penugasan, sesi percakapan, ringkasan, usulan, tinjauan HR | ya |
| Layar `/dna/wawancara` (HR, atasan, karyawan) dan percakapan | ya |
| Panel usulan kamus (tab Kamus) dan usulan skor (tab Kebutuhan pegawai) di layar B4 | ya |
| Wawancara suara (B19), pengingat H-3/H-1, ekspor/hapus karyawan (PK-15) | ekspor/hapus ya (§6 A9); suara dan pengingat tidak |
| Stub `POST /dna/dacum/sessions` (501, RG-1c) | tetap; DN-1 tidak membangun DACUM dari nol, hanya memvalidasi kamus yang sudah diimpor |

## 3. Istilah

- **Penugasan DNA** (`dna_assignments`) = satu wawancara untuk satu orang pada satu tier dan satu jabatan. Sesi = penugasan (sama dengan B10 D-1); tabel sesi B6 `lna_interview_sessions` tidak dipakai karena wajib punya proyek.
- **Kamus jabatan** = kompetensi `kind = 'job'` milik job role itu beserta job function (B4 §3).
- **Usulan kamus** (`dna_dictionary_proposals`) = satu butir tambah/ubah/hapus kompetensi dari wawancara atasan.
- **Usulan skor** (`dna_score_proposals`) = satu skor 0–4 untuk satu karyawan × satu kompetensi dari wawancara karyawan.

## 4. Data dan migrasi

`20261208000100-dna-wawancara.js`, diawali `SET search_path TO "${S}"`.

`up`:

- `dna_assignments`: `id uuid PK`, `tenant_id` FK tenants CASCADE, `job_role_id` FK `lna_job_roles` CASCADE, `assignee_id` FK users CASCADE, `assigned_by` FK users SET NULL, `tier` (`leader`|`employee`), `parent_id` FK `dna_assignments` SET NULL, `due_date date NOT NULL`, `duration_minutes smallint DEFAULT 10 CHECK 5–60`, `status` (`assigned`|`in_progress`|`completed`|`cancelled`), `consent_version varchar(64)`, `consent_at`, `started_at`, `summary text` (JSON terenkripsi), `summary_at`, `restart_count smallint NOT NULL DEFAULT 0`, `context_competency_ids uuid[]` (potret kamus saat persetujuan), `scored_at timestamptz` (tier employee: usulan skor sudah dibuat), `completed_at`, `created_at`, `updated_at`. Indeks unik parsial satu penugasan berjalan per `(tenant_id, assignee_id, tier, job_role_id)` untuk status `assigned`/`in_progress`; indeks `(tenant_id, job_role_id, tier)` dan `(tenant_id, parent_id)`.
- `dna_interview_turns`: sama dengan `cca_interview_turns` (`assignment_id` FK CASCADE, `position`, `role` `ai`|`participant`, `theme varchar(16)`, `text` terenkripsi, `options` JSON terenkripsi, `UNIQUE (assignment_id, position)`).
- `dna_dictionary_proposals`: `id`, `tenant_id`, `assignment_id` FK CASCADE, `job_role_id` FK CASCADE, `kind` (`add`|`change`|`remove`), `competency_id` FK `lna_competencies` SET NULL (wajib untuk `change`/`remove`, NULL untuk `add`; CHECK), `name varchar(255)`, `program_tier` (NULL atau BIA), `required_score smallint` (NULL atau 0–4), `job_function_id` FK `lna_job_functions` SET NULL, `reason text` terenkripsi (parafrase jawaban atasan), `status` (`pending`|`accepted`|`rejected`|`stale`), `decided_by` FK users SET NULL, `decided_at`, `created_at`.
- `dna_score_proposals`: `id`, `tenant_id`, `assignment_id` FK CASCADE, `user_id` FK users CASCADE, `competency_id` FK `lna_competencies` CASCADE, `score smallint 0–4`, `score_first smallint`, `score_second smallint`, `agreement boolean`, `confidence numeric(3,2)`, `evidence text` terenkripsi, `status` (`pending`|`approved`|`rejected`), `assessment_id` FK `lna_assessments` SET NULL (diisi saat disetujui), `decided_by`, `decided_at`, `created_at`. Unik `(assignment_id, competency_id)`.
- `ai_usage_logs`: CHECK `operation` ditambah `dna_question`, `summarize_dna`.

`down` (semua `IF EXISTS`): hapus baris `ai_usage_logs` dua operasi baru lalu kembalikan CHECK ke daftar sebelum migrasi ini (daftar dibaca dari migrasi B19 `20261125001900`, termasuk `voice_live`), lalu `DROP TABLE dna_score_proposals, dna_dictionary_proposals, dna_interview_turns, dna_assignments`. `lna_assessments` tidak diubah: skor yang sudah disetujui adalah asesmen biasa bersumber `ai_interview` dan tetap ada setelah `down`.

## 5. Endpoint

Semua di `/api/dna/interview/…`, dipasang di router DNA yang sudah lewat `requireSubmodule('dna')`. Urutan pemeriksaan: flag `dna.development` + `dna.interview` (403 `FEATURE_DISABLED`) → peran (403 `ROLE_FORBIDDEN`) → objek ada, UUID sah, dalam cakupan (404) → keadaan (409) → body (400).

### 5.1 Penugasan

| Metode | Path | Peran | Hasil |
| --- | --- | --- | --- |
| GET | `/assignments?jobRoleId=` | semua | `mine` (penugasan terbaru pemanggil per tier, semua jabatan). HR: `jobRoleId` wajib; `leaders` = calon atasan untuk jabatan itu (status penugasan terbaru atau `none`, `teamTotal`, `teamAssigned`, `teamDone`) dan `kpis`. Atasan: `canAssign` per jabatan yang penugasan `leader`-nya selesai, `team` = bawahan langsung yang memegang jabatan itu (nama, status). Tanpa ringkasan atau skor. |
| POST | `/assignments` | HR (tier `leader`), atasan (tier `employee`) | `{ tier, jobRoleId, assigneeIds[≤200], dueDate, durationMinutes? }` → `{ created, skipped, rejected }` (aturan A2). |
| DELETE | `/assignments/:id` | penugas; HR untuk tier `leader` | Batal hanya dari `assigned`. |

### 5.2 Sesi peserta (hanya `assignee_id = req.user.id`, orang lain 404)

`GET /assignments/:id/session`, `POST …/consent`, `POST …/turns`, `POST …/summary`, `POST …/summary/confirm`, `POST …/restart`. Bentuk, keadaan, konkurensi, dan kode galat sama persis dengan B10 §11.4, dengan perbedaan:

- `consentVersionRequired` = `currentConsentVersion('dna')`.
- Tema (A4) dan jumlah pertanyaan 4.
- `POST /summary` tier `leader` mengembalikan `{ themes, proposals }` (usulan ditampilkan ke atasan untuk diperiksa sebelum dikirim); tier `employee` hanya `{ themes }` (skor tidak ditampilkan ke karyawan; A6).
- `POST /summary/confirm`: tier `leader` → usulan disalin ke `dna_dictionary_proposals` (`pending`) dalam transaksi yang sama. Tier `employee` → status `completed`, lalu server memanggil penilaian AI dua kali (A6) **di luar transaksi**; bila berhasil, usulan skor disimpan dan `scored_at` diisi. Bila AI gagal, respons tetap 200 `{ status: 'completed', scored: false }` dan HR bisa menjalankan `POST /assignments/:id/score` (5.3).

### 5.3 Tinjauan HR (`hr_admin`; `eta_admin` 403 untuk tulis, sama dengan tinjauan PK-14)

| Metode | Path | Hasil |
| --- | --- | --- |
| GET | `/dictionary-proposals?jobRoleId=&status=pending` | Usulan per jabatan: `kind`, kompetensi sekarang (nama, tingkat, target), nilai usulan, `reason`, nama atasan pengusul. Audit tidak perlu (bukan data individu karyawan selain nama pengusul). |
| POST | `/dictionary-proposals/:id/decision` | `{ decision: 'accept'|'reject' }`. `accept`: `add` → kompetensi baru di kamus (job role sama, `kind='job'`, kode kosong) dan pemetaan job function bila ada; `change` → ubah nama/tingkat/target; `remove` → hapus kompetensi lewat jalur hapus B4 yang ada. Setiap `accept` mereset pengesahan (B4 A7/A8). Usulan `change`/`remove` yang kompetensinya sudah terhapus menjadi `stale` (409 `PROPOSAL_STALE`). Audit `update` `dna.dictionary` `{ event: 'proposal', proposalId, decision }`. |
| GET | `/score-proposals?jobRoleId=&status=pending` | Per karyawan: nama, kompetensi, skor usulan, `agreement`, `evidence` (parafrase singkat, bukan transkrip). Audit `readIndividual` `dna.score_proposals`. Cakupan `visibleEmployeeScope()` (HR semua). |
| POST | `/score-proposals/decision` | `{ ids[≤200], decision: 'approve'|'reject' }`. `approve` → satu baris `lna_assessments` (`source='ai_interview'`, `session_id` NULL, `assessed_at = now()`, `assessor` = nama HR, `confidence`, `evidence` terenkripsi) per usulan, lalu `assessment_id` diisi. Usulan yang bukan `pending` dilaporkan di `skipped`. Audit `create` `dna.assessment` `{ source: 'interview', count }`. |
| POST | `/assignments/:id/score` | Ulangi penilaian AI untuk penugasan `employee` yang `completed` tanpa `scored_at`. 409 bila sudah ada usulan. |

## 6. Aturan bisnis

- **A1 Siapa boleh jadi atasan pemilik jabatan.** Pengguna aktif tenant ini berperan `supervisor` atau `pimpinan` yang punya minimal satu bawahan langsung (`users.supervisor_id`) dengan `job_role_id` = jabatan itu. Daftar `leaders` HR hanya berisi orang ini. [⚠️ BELUM TERVERIFIKASI: mockup tidak menyebut cara memilih "atasan pemilik jabatan"; aturan ini memakai struktur atasan langsung yang sudah ada.]
- **A2 Penugasan.** HR → tier `leader` untuk jabatan X. Atasan → tier `employee` untuk jabatan X hanya bila penugasan `leader` terbarunya untuk X `completed` (409 `LEADER_INTERVIEW_REQUIRED`), dan hanya bawahan langsung yang memegang jabatan X; selain itu masuk `rejected` tanpa sebab. Yang masih punya penugasan berjalan di tier+jabatan yang sama masuk `skipped`. `dueDate` tidak sebelum hari ini (WIB), `durationMinutes` 5–60. `parent_id` = penugasan `leader` atasan. Sama dengan B10 §6.3.
- **A3 Potret kamus.** Saat persetujuan, ID kompetensi jabatan (`kind='job'`, maks 40, urut tingkat lalu kode lalu nama) disimpan di `context_competency_ids`. Pertanyaan, ringkasan, usulan, dan penilaian memakai potret ini, supaya perubahan kamus di tengah wawancara tidak mengacaukan hasil. Kamus jabatan kosong → 409 `DICTIONARY_EMPTY` saat menugaskan dan saat persetujuan.
- **A4 Tema.** Empat pertanyaan per tier, satu per tema, kunci netral:
  - `leader`: `functions` (job function lengkap dan tepat?), `competencies` (kompetensi yang kurang atau tidak relevan), `levels` (tingkat BIA dan target tiap modul), `priorities` (modul paling kritis untuk kinerja).
  - `employee`: `basic`, `intermediate`, `advanced` (pengalaman dan contoh kerja pada modul tingkat itu), `support` (dukungan yang dibutuhkan).
  Pertanyaan dirumuskan AI (`dnaQuestion`) dari: tier, tema, nama jabatan, nama job function, dan nama + kode + tingkat + target kompetensi potret. Tanpa nama, email, atau skor orang mana pun. Stub: teks bawaan per tema dengan nama jabatan disisipkan.
- **A5 Usulan kamus (tier leader).** `summarizeDna` tier `leader` mengembalikan `themes` dan `proposals[≤20]`. `change`/`remove` hanya untuk ID di potret; `add` wajib `name` (1–255) dan boleh `programTier`, `requiredScore`, `jobFunctionId` (harus milik jabatan itu, selain itu dikosongkan). Nilai di luar aturan dibuang. Usulan tanpa perubahan nyata (sama dengan kamus sekarang) dibuang saat konfirmasi. HR yang memutuskan (K3); AI tidak pernah mengubah kamus langsung.
- **A6 Usulan skor (tier employee).** Penilaian memakai operasi `assessCompetencies` yang sudah ada dua kali (pass 1 dan 2) atas kompetensi potret yang punya `programTier`, dengan transkrip peserta. Penggabungan memakai `combineAssessments` yang sudah ada (`agreement`, skor gabungan). Skor tidak ditampilkan ke karyawan (sama dengan TNA: karyawan mengonfirmasi ringkasan, HR melihat hasil). Skor masuk gap hanya setelah HR menyetujui (K4).
- **A7 Privasi.** Transkrip hanya untuk peserta (PO-6); HR dan atasan tidak punya endpoint transkrip. HR membaca ringkasan tier `leader` per orang (tidak ada endpoint baru: ringkasan atasan tampil sebagai `reason` usulan). Ringkasan tier `employee` tidak keluar dari peserta; HR melihat usulan skor dan `evidence` singkat. Atasan hanya status timnya. Super Admin (`eta_admin`) tidak masuk percakapan (sama dengan B2).
- **A8 Ulangi.** Satu kali per penugasan (B10 D-5).
- **A9 Hapus dan ekspor (PK-15).** Giliran, ringkasan, usulan terhapus lewat CASCADE bila penugasan atau karyawan dihapus. Ekspor karyawan sendiri memuat ringkasan `themes` penugasan DNA-nya. Asesmen yang sudah disetujui mengikuti aturan hapus `lna_assessments` yang ada.
- **A10 Biaya.** Paling banyak 4 `dna_question` + 1 `summarize_dna` per putaran, ditambah 2 `assess_competencies` per penugasan karyawan (dan 2 lagi per `POST /score`).

## 7. Teks persetujuan

`CONSENT_VERSIONS.dna` sekarang kosong. Ditambah draf `dna-consent-id-v1.0` (turunan teks TNA v1.0), tujuan: "memvalidasi kamus kompetensi jabatan dan memetakan posisi pengembangan Anda pada tingkat Basic, Intermediate, Advanced; bukan penilaian kinerja". [⏳ DITERIMA: draf menunggu legal, sama dengan `cca-consent-id-v1.0`; flag tetap mati sampai legal setuju.] Efek samping: sesi POC `/dna/sessions` (flag `dna.ai_interview`) juga menerima versi ini; flag itu tetap mati.

## 8. Layar

- **Kartu Agen AI di `/dna`.** `aivTo` → `{ name: 'dna-aiv' }` bila `dna.interview` menyala dan rute terbuka untuk tampilan aktif; selain itu tanpa tombol (pola yang ada). Tidak pernah ke `/cc` atau `/aiv` lagi. Teks kartu tidak berubah (1:1 mockup).
- **`/dna/wawancara` (`dna-aiv`)**, tampilan `hr`, `atasan`, `karyawan`, breadcrumb "Learning Needs Analysis › Developmental Needs › Wawancara AI". Struktur meniru layar Wawancara AI CCA (kartu alur 4 langkah, KPI, tabel penugasan):
  - HR: pilih jabatan (chip seperti B4), KPI (atasan ditugaskan, atasan selesai, karyawan selesai, usulan menunggu), tabel atasan dengan tombol "Tugaskan" dan dialog tenggat (komponen penugasan CCA), tautan ke tab Kamus dan tab Kebutuhan pegawai untuk meninjau usulan.
  - Atasan: kartu "Wawancara validasi kamus dari HR" per jabatan (status, tombol mulai/lanjut), lalu tabel tim dengan "Tugaskan" setelah selesai.
  - Karyawan: kartu "Wawancara posisi pengembangan" (≈10 menit, 4 pertanyaan, "Dipakai untuk rencana belajar, bukan penilaian kinerja", "Atasan hanya melihat status selesai atau belum").
- **`/dna/wawancara/:id` (`dna-aiv-sesi`)**: persetujuan → percakapan "Pertanyaan n dari 4" dengan pilihan + isian bebas → ringkasan (atasan: ringkasan + daftar usulan) → "Sesuai, kirim" / "Ulangi". Komponen percakapan CCA (`InterviewSession.vue`) dijadikan bersama dengan adaptor API, bukan disalin.
- **Tab Kamus kompetensi B4 (HR):** catatan "n usulan dari wawancara atasan" + daftar usulan dengan tombol Terima/Tolak per butir.
- **Tab Kebutuhan pengembangan pegawai B4 (HR):** catatan "n usulan skor menunggu" + tabel usulan (karyawan, kompetensi, skor, sepakat/tidak) dengan pilih-banyak dan Setujui/Tolak.
- Aksesibilitas (modern-web-guidance): dialog penugasan memakai `<dialog>`/komponen dialog yang ada dengan fokus kembali ke pemicu; tombol keputusan per baris punya nama yang menyebut butirnya (`aria-label`); status perubahan diumumkan lewat `role="status"`; tabel dengan `<th scope>`.

## 9. Test yang ditulis lebih dulu

- `apps/api/tests/integration/dna-wawancara.test.js`: flag mati 403; HR tugaskan leader (A1, skipped/rejected, tenggat); atasan tanpa leader selesai 409; atasan tugaskan bawahan berjabatan lain → rejected; alur leader penuh (persetujuan versi salah 400, 4 jawaban, ringkasan berisi usulan, konfirmasi menyalin usulan); HR terima `add`/`change`/`remove` mengubah kamus dan mereset pengesahan; usulan basi 409; alur employee penuh → usulan skor `pending`, tidak ada baris `lna_assessments` sebelum disetujui; setujui → asesmen baru dan tahap B4 berubah; tolak; AI gagal saat konfirmasi → `scored: false` lalu `POST /score`; transkrip 404 untuk HR/atasan; tenant lain 404; payload stub tanpa nama/email.
- Migrasi naik-turun-naik (CI yang ada).
- `apps/web/e2e/dn1-wawancara.spec.ts` (API mock): tombol kartu DNA ke `/dna/wawancara` untuk HR dan atasan (regresi bug 8 Des: bukan `/cc?tab=aiv` atau `/aiv`); flag mati → tanpa tombol; HR menugaskan; atasan menjalankan wawancara sampai terkirim; karyawan melihat kartu; HR menerima usulan kamus dan menyetujui usulan skor; cek aksesibilitas axe yang dipakai spec lain.
- `apps/web/e2e/b4-dna.spec.ts`: dua test "Gap C7" diganti dengan perilaku baru.

## 10. Daftar perubahan berkas

- [ ] `apps/api/migrations/20261208000100-dna-wawancara.js`
- [ ] `apps/api/src/core/flags/index.js` (`DNA_INTERVIEW`)
- [ ] `apps/api/src/core/consent/index.js` (`dna-consent-id-v1.0`)
- [ ] `apps/api/src/ai/prompts.js`, `stub-provider.js`, `bedrock-provider.js` (`dnaQuestion`, `summarizeDna`)
- [ ] `apps/api/src/db/lna-stores.js` (store `dnaInterview`)
- [ ] `apps/api/src/modules/dna/interview.js` (baru) dan pemasangan di `dna/index.js`
- [ ] `apps/api/tests/integration/dna-wawancara.test.js`
- [ ] `apps/web/src/screens/b4-dna/` (`DevelopmentNeedsView.vue`, `routes.ts`, `api.ts`, `DnaInterviewView.vue`, `DnaInterviewSession.vue`, `DictionaryProposals.vue`, `ScoreProposals.vue`)
- [ ] komponen percakapan bersama dari `b10-core-competencies/InterviewSession.vue`
- [ ] `apps/web/e2e/dn1-wawancara.spec.ts`, `apps/web/e2e/b4-dna.spec.ts`
- [ ] `docs/designs/demo-25nov-aksi-mockup.md` (catatan C7 DNA diperbarui)

## 11. Di luar cakupan

- Membangun kamus dari nol lewat wawancara SME/DACUM (RG-1c, stub 501 tetap).
- Wawancara suara untuk DNA, pengingat H-3/H-1, QA malam persona DNA.
- Menyalakan flag di demo atau prod: keputusan user setelah legal menyetujui teks persetujuan.
