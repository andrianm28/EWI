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

- **Kompetensi Pareto** = kompetensi kamus jabatan (`lna_competencies`, `kind = 'job'`, belum pensiun) yang punya `pareto_rank` (1 = paling atas). Di layar disebut **modul Pareto**, karena satu baris kamus DACUM adalah satu modul (kode seperti ST-B1). Menggantikan arti "Modul Pareto" di CONTEXT.md.
- **Daftar Pareto jabatan X** = kompetensi Pareto jabatan X urut `pareto_rank`. Kosong = belum diatur.
- **Wawancara Pareto** = penugasan DN-1 tier `pareto`: satu karyawan, satu jabatan, satu pertanyaan per kompetensi di potret.
- **Gap %** = `round(100 × max(0, target − skor) / target)`, target = `required_score` (bawaan 3, B4 A3). Skor ≥ target → 0% (terpenuhi). Belum dinilai → null.
- **Pareto terpenuhi** = daftar Pareto jabatan tidak kosong dan setiap kompetensinya punya asesmen terbaru dengan skor ≥ target.
- **Rencana Pareto** = baris `lna_training_plan_items` dengan `origin = 'pareto'`, `finding_id` NULL, `competency_id` terisi.
- **Rencana aktif** = satu baris rencana karyawan yang sedang dikerjakan di EliteMentor (§6.4.3).

## 4. Data dan migrasi

`20261231000100-pareto-kompetensi.js`, diawali `SET search_path TO "${S}"`.

`up`:

- `lna_competencies` + `pareto_rank smallint` NULL, CHECK `pareto_rank BETWEEN 1 AND 20`. Indeks unik parsial `(tenant_id, job_role_id, pareto_rank) WHERE pareto_rank IS NOT NULL`.
- `dna_assignments`: CHECK `tier` menjadi `('leader','employee','pareto')`.
- `dna_interview_turns`: CHECK `position` dari 1–8 menjadi 1–40 (20 pertanyaan × 2 giliran).
- `lna_training_plan_items`:
  - + `competency_id uuid` FK `lna_competencies` ON DELETE SET NULL;
  - + `li_module_id uuid` FK `li_modules` ON DELETE SET NULL (modul Library kompetensi itu bila ada; dibaca thread EliteMentor untuk `em_module_ref`);
  - CHECK `origin` menjadi `('ai','learner_request','hr','pareto')`;
  - indeks unik parsial `(tenant_id, user_id, competency_id) WHERE origin = 'pareto' AND status IN ('requested','new','in_progress')` (satu rencana Pareto terbuka per karyawan × kompetensi).

`down` (semua `IF EXISTS`):

1. `DELETE FROM lna_training_plan_items WHERE origin = 'pareto'`; hapus indeks; CHECK `origin` kembali; drop `li_module_id`, `competency_id`.
2. `DELETE FROM dna_interview_turns WHERE position > 8`; CHECK `position` kembali 1–8.
3. `DELETE FROM dna_assignments WHERE tier = 'pareto'` (giliran dan usulan ikut CASCADE); CHECK `tier` kembali.
4. Drop indeks dan kolom `pareto_rank`.

[⏳ DITERIMA: `down` menghapus wawancara dan rencana Pareto. Asesmen yang sudah disetujui HR (`lna_assessments`) tetap.]

Kompetensi yang dipensiunkan (DN-1 A5 `retire`) dikosongkan `pareto_rank`-nya dalam transaksi yang sama, supaya peringkat bisa dipakai ulang.

## 5. Flag, setelan, profil

- `dna.pareto` di `core/flags` (default mati). Butuh `dna.development` (kamus B4). Tidak butuh `dna.interview`.
- Router `/api/dna/interview` sekarang lolos bila `dna.interview` **atau** `dna.pareto` menyala. Tier `leader` dan `employee` tetap butuh `dna.interview`; tier `pareto` butuh `dna.pareto`. Dengan profil uji ulang (dna.interview mati, dna.pareto menyala) hanya wawancara Pareto yang terlihat.
- Rencana Pareto (§6.4) juga butuh `module.li`, sama dengan rencana dari temuan (RV-1.14 bagian 14).
- Setelan tenant `core/settings` DEFAULTS `dna.pareto`:
  - `assignBy`: `'hr_or_leader'` (bawaan, pilihan draf) atau `'leader_after_validation'` (aturan 8 Des: hanya atasan, setelah wawancara validasi kamus selesai dan tidak ada usulan kamus menunggu). Nilai lain jatuh ke bawaan.
  - `maxQuestions`: 10 (1–20). Potret = paling banyak sekian kompetensi Pareto teratas.
- Setelan `dna.promotion.basis`: `'program'` (bawaan, perilaku B16 sekarang) atau `'pareto'` (§6.6). Bawaan tetap `'program'` sampai kartu keputusan promosi dijawab user. [⚠️ BELUM TERVERIFIKASI: kartu "Kapan karyawan yang kompeten muncul sebagai rekomendasi promosi?" belum dijawab; rekomendasi = Pareto terpenuhi menggantikan lulus program, ambang OKR/KPI/SLA tetap.]
- Profil RV-1.14: `dna.pareto` tercatat **mati** di `tahap-ukur.json` dan **menyala** di `uji-ulang.json` (alasan: alur wawancara Pareto untuk UAT ketiga). `PRASYARAT_KHUSUS`: `dna.pareto` butuh `dna.development`.

## 6. Endpoint dan perilaku

Urutan cek setiap rute: flag (403 `FEATURE_DISABLED`) → peran (403 `ROLE_FORBIDDEN`) → validasi (400 `VALIDATION`) → objek milik tenant dan dalam `visibleEmployeeScope()` (404) → keadaan (409).

### 6.1 Daftar Pareto

| Metode | Path | Peran | Hasil |
| --- | --- | --- | --- |
| GET | `/api/dna/job-roles/:id/pareto` | HR, atasan (`viewer` B4) | `[{ competencyId, code, name, programTier, requiredScore, rank }]` urut `rank`. Kosong = belum diatur. |
| PUT | `/api/dna/job-roles/:id/pareto` | HR | Body `{ competencyIds: [..] }` (0–20, urutan = peringkat, tanpa duplikat, semua kompetensi jabatan X yang belum pensiun, selain itu 400). Satu transaksi: kosongkan `pareto_rank` jabatan X, lalu isi 1..n. 200 = daftar baru. Audit `update dna.pareto { jobRoleId, competencyIds }`. |

Flag `dna.development` + `dna.pareto`. Daftar kosong boleh disimpan (mengosongkan).

### 6.2 Wawancara Pareto (tier `pareto` di `/api/dna/interview`)

Penugasan `POST /assignments` dengan `tier: 'pareto'`:

- `assignBy = 'hr_or_leader'`: HR boleh menugaskan semua karyawan aktif (`EMPLOYEE_ROLES` B4) dengan `job_role_id = X`; atasan (`supervisor`, `pimpinan`, `role_leader`) hanya bawahan langsungnya dengan jabatan X. Gerbang: daftar Pareto X tidak kosong (409 `PARETO_EMPTY`) dan kamus X sah menurut B4 A7 `approved` (409 `DICTIONARY_NOT_APPROVED`).
- `assignBy = 'leader_after_validation'`: HR 403 `ROLE_FORBIDDEN`; atasan melewati `leaderGate` DN-1 (409 `LEADER_INTERVIEW_REQUIRED` / `DICTIONARY_REVIEW_PENDING`) ditambah gerbang daftar Pareto. Tanpa gerbang kamus sah (aturan 8 Des tidak memintanya).
- Aturan lain sama dengan DN-1 A2 (tenggat, durasi, 200 id, `rejected`, `skipped` untuk penugasan berjalan tier + jabatan yang sama). `parent_id` NULL.
- `PATCH /assignments/:id` (batal): penugas, atau HR untuk penugasan `pareto` yang dibuat HR.

`GET /assignments`:

- HR (`jobRoleId` wajib): tambahan `pareto: { enabled, assignBy, list: [{ competencyId, name, rank }], employees: [{ userId, name, assignment: { id, status, dueDate } | null }], kpis: { employees, assigned, completed, scoreProposalsPending } }`. `enabled` = flag `dna.pareto`. Bagian `leaders` dan `kpis` DN-1 hanya ada bila `dna.interview` menyala.
- Atasan: setiap `jobs[]` mendapat `pareto: { canAssign, blockedBy, team: [{ userId, name, assignment }] }`. `jobs` dibangun dari jabatan tempat ia atasan pemilik (DN-1 A1).
- Karyawan: `mine` memuat penugasan `pareto` juga (tier ikut terkirim).

Sesi peserta (path sama dengan DN-1 §6.2), perbedaan tier `pareto`:

- Persetujuan: teks `dna-posisi` (sama dengan tier `employee`). [⚠️ BELUM TERVERIFIKASI: teks itu menyebut "posisi pengembangan pada tingkat Basic, Intermediate, Advanced". Tujuannya sama (rencana belajar, bukan penilaian kinerja; HR melihat usulan skor; skor yang disetujui terlihat atasan), tetapi kalimatnya perlu dicek legal. Teks baru di luar PR ini karena katalog teks dipegang RV-1.4.]
- `POST /consent`: potret = daftar Pareto X saat itu, kompetensi belum pensiun, paling banyak `maxQuestions`, urut `rank`. Kosong → 409 `PARETO_EMPTY`.
- Jumlah pertanyaan = panjang potret (`questionCount` di `GET /session`). Tema giliran = `p1`..`pN` (urutan potret). Tier lain tetap `DNA_THEMES`.
- AI: `dnaQuestion({ tier: 'pareto', theme: 'pK', position, total, jobRole, competency: { name, definition, indicators }, turns })`. Prompt meminta satu pertanyaan terbuka tentang cara karyawan menjalankan kompetensi itu dalam pekerjaannya, dengan contoh nyata terakhir (langkah, alat, hasil). Tanpa pilihan jawaban (`options` kosong) supaya jawaban tidak digiring; tanpa target skor; tanpa data orang (PM-10).
- `summarizeDna({ tier: 'pareto', turns, competencies })`: `themes` satu per tema `p1..pN`, `question` dari giliran AI, `answer` parafrase ≤ 400 karakter. Tanpa usulan kamus.
- Penilaian: sama dengan tier `employee` (DN-1 A6): klaim, dua kali `assessCompetencies` atas potret, usulan skor `pending`, HR menyetujui. Semua query penilaian yang memeriksa `tier = 'employee'` menjadi `tier IN ('employee','pareto')`.

### 6.3 Gap % dan tanda Pareto di data yang sudah ada

- `GET /dna/interview/score-proposals`: setiap baris + `gapPercent` (dari usulan `score` dan target kompetensi) + `pareto: boolean`.
- `GET /dna/employees/:userId/development-plan` dan `/dna/development/employees`: setiap modul + `paretoRank` (null bila bukan) dan `gapPercent`; rencana + `pareto: { total, met, assessed }` (null bila daftar Pareto jabatan kosong atau flag mati). Bentuk lain tidak berubah.

### 6.4 Penugasan modul Pareto

#### 6.4.1 `GET /api/dna/employees/:userId/pareto-plan`

Peran HR dan atasan (scope RG-3; di luar scope 404). Flag `dna.development` + `dna.pareto`. Isi:

```
{ person: { id, name, jobRoleId },
  competencies: [{ competencyId, code, name, rank, score, target, gapPercent, status,
                   course: { source, ref, title } | null,
                   module: { id, code, status: { key, via } } | null,
                   plan: { id, status, assignmentStatus, active } | null }] }
```

`status` per kompetensi: `met` (skor ≥ target), `gap`, `not_assessed`. `course` = hasil pencocokan katalog yang sama dengan rencana TNA (`catalog.match`, sumber yang bisa ditugaskan). `module` = modul Learning Intervention yang tertaut ke kompetensi itu (`li_module_competencies`) beserta `moduleStatus` B13, bila ada. `plan` = rencana Pareto terbuka terbaru untuk kompetensi itu. Audit `readIndividual dna.pareto_plan`.

#### 6.4.2 `POST /api/dna/employees/:userId/pareto-plan`

Body `{ competencyId }`. Peran HR (semua) atau atasan (`supervisor`, bawahan langsung lewat scope). Flag `dna.development` + `dna.pareto` + `module.li`. Cek berurutan:

1. Karyawan di scope, punya jabatan (404).
2. `competencyId` adalah kompetensi Pareto jabatan karyawan → selain itu 409 `NOT_PARETO` ("Kompetensi ini di luar daftar Pareto. Gap-nya tetap tersimpan, tetapi belum ada modul untuk ditugaskan.").
3. Asesmen terbaru ada → 409 `NOT_ASSESSED`; skor < target → selain itu 409 `NO_GAP`.
4. Course cocok ada (§6.4.1) → selain itu 409 `MODULE_NOT_READY` dengan `details: { module }` ("Modul ini belum tersedia di EliteMentor. Pesan atau kembangkan dulu di Learning Intervention."). Tidak ada baris rencana yang dibuat.
5. Tidak ada rencana Pareto terbuka untuk karyawan × kompetensi → selain itu 409 `ALREADY_PLANNED` (juga bila indeks unik menolak karena balapan).
6. Sisip `lna_training_plan_items` (`origin 'pareto'`, `status 'new'`, `finding_id` NULL, `competency_id`, `li_module_id`, `program_tier` kompetensi, course dari langkah 4, `requested_by` pemanggil). Audit `create tna.plan_item { origin: 'pareto', competencyId }`.
7. Langsung tugaskan ke EliteMentor lewat fungsi penugasan yang sama dengan `POST /tna/plan-items/:id/assign` (diekstrak ke `modules/tna/plan-assign.js` tanpa mengubah perilakunya). Hasil:
   - terkirim → 201 `{ plan, assignment: { status: 'sent' } }`;
   - gerbang penugasan menolak (EliteMentor belum dikonfigurasi, course bukan EliteMentor) atau EliteMentor gagal → baris rencana tetap ada, 201 `{ plan, assignment: { status: 'not_sent', code, message } }`. HR bisa mengirim ulang dari Tinjauan HR (rencana terlihat di Rencana belajar karyawan dengan status belum terkirim). [⏳ DITERIMA: atasan tidak punya tombol kirim ulang; rute kirim TNA tetap HR saja.]

#### 6.4.3 Rencana aktif (titik serah EliteMentor)

Fungsi murni `activePlanItem(items)` di `apps/api/src/modules/tna/plan-order.js`:

- kandidat: `status IN ('new','in_progress')` dan `assignmentStatus = 'sent'`;
- urutan: rencana dari temuan TNA (`findingId` terisi) lebih dulu (MoM UAT 4.7: TNA didahulukan), lalu `in_progress` sebelum `new`, lalu `assignedAt` naik, lalu `id`;
- hasil: satu baris atau `null`.

`GET pareto-plan` mengisi `plan.active` dengan fungsi ini. Thread EliteMentor memakai fungsi yang sama untuk "satu modul dalam satu waktu" di Rencana belajar karyawan.

### 6.5 Temuan di luar Pareto (action item 3)

Bila `dna.pareto` menyala:

- `POST /tna/findings/:id/plan`: temuan yang kompetensinya kosong atau bukan kompetensi Pareto jabatan karyawan → 409 `OUTSIDE_PARETO` ("Temuan ini di luar daftar Pareto dan disimpan tanpa modul."). Temuan dan status tinjauannya tidak berubah.
- `POST /tna/plan-items/:id/assign` untuk rencana yang temuannya di luar Pareto → 409 `OUTSIDE_PARETO` (rencana lama yang dibuat sebelum flag menyala tidak ikut terkirim).
- Data Tinjauan HR (`GET /tna/review` dan ruang kerja per karyawan) + `outsidePareto: boolean` per temuan training.
- Layar Tinjauan HR: temuan itu memakai chip "Di luar Pareto · disimpan", tanpa tombol rencana, course, atau "Buat modul". Teks singkat: "Disimpan untuk pengembangan berikutnya. Belum ada modul yang ditugaskan."

Flag mati: tidak ada perubahan.

### 6.6 Promosi (B16), di balik `dna.promotion.basis = 'pareto'`

- `careerState` menerima `programPassed` dari luar. Dengan basis `pareto` dan flag `dna.pareto` menyala: `programPassed = paretoMet(jabatan, karyawan)` (§3 Pareto terpenuhi). Syarat OKR/KPI/SLA (`okrMin`) tetap. Basis `program`: tidak berubah.
- Peta karier + `paretoMet: boolean | null` per karyawan (null = daftar kosong atau basis `program`), supaya layar menulis alasan.
- Status `next_no_requirement` tidak dipakai untuk basis `pareto` (syaratnya daftar Pareto, bukan tingkat program jenjang berikutnya).

## 7. Layar

Semua mengikuti pola layar yang ada (komponen `Ui*`), dicek dengan modern-web-guidance. Mockup Pak Eji tidak punya layar ini; tidak ada layar mockup yang berubah tampilannya.

- **Tab Kamus kompetensi B4 (HR):** panel "Modul Pareto" di atas tabel: daftar terpilih urut peringkat (naik, turun, hapus), pilih tambah dari kamus (`<select>` berlabel), tombol "Simpan daftar Pareto". Pengumuman hasil `role="status"`. Tombol naik/turun punya nama yang menyebut modulnya.
- **`/dna/wawancara` (HR):** kartu "Wawancara kompetensi Pareto": daftar Pareto jabatan (baca saja, tautan ke tab Kamus untuk mengubah), KPI, tabel karyawan dengan kotak centang berlabel dan "Tugaskan" (dialog tenggat yang sama). Pesan bila daftar kosong atau kamus belum sah. Bagian DN-1 lama hanya tampil bila `dna.interview` menyala.
- **`/dna/wawancara` (atasan):** per jabatan, tabel tim kolom "Wawancara Pareto" dengan "Tugaskan" atau alasan nonaktif yang terlihat.
- **`/dna/wawancara` (karyawan):** kartu "Wawancara kompetensi" per penugasan `pareto`: "Sekitar N pertanyaan tentang cara Anda menjalankan pekerjaan. Dipakai untuk rencana belajar, bukan penilaian kinerja."
- **`/dna/wawancara/:id`:** `DnaInterviewSession.vue` membaca `questionCount` dari API (bukan konstanta 4), label tema `pK` = nama kompetensi, tanpa pilihan jawaban bila `options` kosong.
- **Tab Kebutuhan pengembangan pegawai B4 (HR) dan rencana tim atasan:** detail karyawan menampilkan blok "Modul Pareto" dari `GET pareto-plan`: per kompetensi gap %, status, dan tombol "Tugaskan modul" (nama aksesibel menyebut modulnya), atau chip "Modul belum tersedia: <status>" dengan tautan "Pesan atau kembangkan" untuk HR, atau "Sudah ditugaskan" / "Sedang dipelajari". Hasil penugasan diumumkan `role="status"`; galat lewat komponen galat yang ada.
- **Usulan skor (HR):** kolom "Gap" (persen) dan chip "Pareto".
- **Tinjauan HR:** §6.5.

## 8. Aturan bisnis

- **A1 Daftar Pareto milik HR**, per jabatan, maks 20, hanya kompetensi kamus aktif jabatan itu.
- **A2 Penugasan wawancara**: §6.2 menurut `assignBy`.
- **A3 Potret**: kompetensi Pareto saat persetujuan; perubahan daftar sesudahnya tidak mengubah wawancara yang sedang berjalan.
- **A4 Gap %**: §3. Target 0 tidak mungkin (CHECK kamus 0–4, bawaan 3); bila target 0, gap % = 0.
- **A5 Usulan skor** tetap diputus HR (DN-1 K4). Keputusan cadence 30 Des "AI merekomendasikan, manusia memutuskan" terpenuhi.
- **A6 Penugasan modul**: hanya kompetensi Pareto, hanya bila ada gap dari asesmen terbaru, hanya bila course tersedia (§6.4.2). Modul yang belum ada tidak pernah ditugaskan (cadence 30 Des keputusan 5).
- **A7 Satu modul dalam satu waktu**: semua rencana boleh terkirim, tetapi yang ditampilkan dan diluncurkan hanya rencana aktif (§6.4.3).
- **A8 Di luar Pareto**: §6.5. Gap DNA di luar Pareto tetap tampil di rencana B4 (data tidak dibuang); tombol tugaskan tidak ada.
- **A9 Sampai kompeten**: setelah belajar, atasan atau HR menugaskan wawancara Pareto lagi (penugasan baru, karena satu penugasan hanya boleh diulang sekali). Skor baru yang disetujui HR menutup gap. Pemenuhan langsung dari skor EliteMentor adalah tiket lanjutan.
- **A10 Privasi**: transkrip hanya peserta (PO-6); atasan melihat status tim dan, setelah HR menyetujui skor, gap timnya (sama dengan DN-1 A7). Konteks AI tanpa nama atau email.

## 9. Test yang ditulis lebih dulu

- `tests/unit/pareto.test.js`: `gapPercent`, `paretoMet`, `activePlanItem` (TNA dulu, in_progress dulu, hanya `sent`, kosong → null).
- `tests/unit/dna-ai.test.js` (tambahan): prompt tier `pareto` memuat nama kompetensi tema itu dan tidak memuat target; `parseDnaSummary` tier `pareto` memakai tema `p1..pN`; stub deterministik tanpa pilihan.
- `tests/integration/dna-pareto.test.js`:
  - flag mati → 403 di GET/PUT pareto, tier `pareto`, pareto-plan;
  - PUT pareto: HR saja; id jabatan lain / pensiun / duplikat / > 20 → 400; urutan tersimpan; mengosongkan;
  - tugaskan tier `pareto`: HR dan atasan (`hr_or_leader`); daftar kosong 409 `PARETO_EMPTY`; kamus belum sah 409; `leader_after_validation`: HR 403, atasan tanpa validasi 409 `LEADER_INTERVIEW_REQUIRED`;
  - router: `dna.interview` mati + `dna.pareto` menyala → tier `pareto` jalan, tier `employee` 403;
  - alur penuh: persetujuan → N pertanyaan (stub menerima nama kompetensi tema), jawaban ke-(N+1) 409, ringkasan dengan tema `p1..pN`, konfirmasi → `drain()` → usulan skor dengan `gapPercent` → HR setujui → rencana B4 menunjukkan gap %;
  - pareto-plan: atasan bawahan sendiri saja (lain 404); `NOT_PARETO`, `NOT_ASSESSED`, `NO_GAP`, `MODULE_NOT_READY` tanpa baris; sukses membuat baris `origin 'pareto'` dengan `competency_id` dan `li_module_id`; kedua kali 409 `ALREADY_PLANNED`; EliteMentor belum dikonfigurasi → 201 `not_sent`;
  - temuan TNA di luar Pareto → 409 `OUTSIDE_PARETO`, dan `outsidePareto` di data tinjauan; flag mati → perilaku lama;
  - promosi basis `pareto`: kandidat bila Pareto terpenuhi dan OKR di atas ambang; basis `program` tidak berubah;
  - pensiun kompetensi mengosongkan `pareto_rank`.
- Migrasi naik-turun-naik (CI).
- `apps/web/e2e/pareto.spec.ts` (API mock): editor daftar Pareto (simpan, pengumuman status); HR menugaskan wawancara Pareto; karyawan menjawab N pertanyaan tanpa pilihan; detail karyawan "Tugaskan modul" sukses dan "Modul belum tersedia"; Tinjauan HR chip di luar Pareto tanpa tombol rencana; tanpa flag tidak ada bagian Pareto.
- Profil flag: test RV-1.14 yang mewajibkan setiap flag tercatat di profil tetap hijau.

## 10. Daftar perubahan

- [ ] `apps/api/migrations/20261231000100-pareto-kompetensi.js`
- [ ] `apps/api/src/core/flags/index.js` (+ `DNA_PARETO`), `profiles/tahap-ukur.json`, `profiles/uji-ulang.json`, prasyarat
- [ ] `apps/api/src/core/settings/index.js` (`dna.pareto`, `dna.promotion.basis`)
- [ ] `apps/api/src/modules/dna/pareto.js` (fungsi murni `gapPercent`, `paretoMet`) dan `pareto-routes.js` (§6.1, §6.4)
- [ ] `apps/api/src/modules/tna/plan-order.js` (`activePlanItem`), `plan-assign.js` (ekstraksi penugasan EliteMentor), `review-workspace.js`, `index.js` (§6.5)
- [ ] `apps/api/src/modules/dna/interview.js`, `src/db/dna-interview-stores.js` (tier `pareto`, gerbang flag)
- [ ] `apps/api/src/ai/prompts.js`, `stub-provider.js`, `bedrock-provider.js` (tier `pareto`)
- [ ] `apps/api/src/db/lna-stores.js` (`pareto_rank`, rencana Pareto, pensiun)
- [ ] `apps/api/src/modules/dna/development-routes.js`, `development.js` (gap %, `pareto`)
- [ ] `apps/api/src/modules/dna/career.js`, `career-routes.js` (§6.6)
- [ ] web: `api/` klien, tab Kamus B4, `DnaInterviewView.vue`/`DnaInterviewSession.vue`, detail karyawan B4, Tinjauan HR
- [ ] test §9, `CONTEXT.md` (istilah), spek ini

## 11. Catatan untuk action item 12 (bukan bagian PR ini)

Rancangan modul (`li_module_drafts`) ditinjau lewat `POST /li/drafts/:id/review` oleh peran `reviewer` B13. MoM UAT 23 Des keputusan 7: SME = atasan. Paket nanti: peninjau = atasan pemilik jabatan modul itu (DN-1 A1 lewat `li_module_job_roles`), daftar rancangan menunggu tampil di beranda atasan, bukan di halaman HR. Dikerjakan bersama dibukanya kembali "Buat modul dengan ELGOS".

## 12. Alternatif yang dipertimbangkan

- **Penanda Pareto di `li_modules`.** Ditolak: di profil tahap ukur `module.li` mati dan Paket DACUM dengan lembar Modul ditolak (PR96-7), jadi `li_modules` bisa kosong; Development Needs membaca `lna_competencies` (usul thread "Siapkan enam perbaikan").
- **Daftar Pareto dihitung otomatis dari gap terbesar** (`tna/pareto.js`, 80% kumulatif). Ditolak: Pak Eji menyebut daftar tetap (PE-14, sepuluh modul), dan wawancara harus terjadi sebelum ada gap.
- **Mengganti tema tier `employee`.** Ditolak: mengubah perilaku DN-1 yang sudah diuji; tier baru bisa dimatikan sendiri.
- **Rencana dari gap DNA lewat temuan buatan** (`lna_findings`). Ditolak: temuan butuh proyek dan tinjauan TNA; kolom `competency_id` di rencana lebih jujur.
