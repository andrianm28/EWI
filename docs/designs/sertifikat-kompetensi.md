# Sertifikat dan pemenuhan kompetensi

Status: spek putaran 2 (31 Des 2026), sesudah review egm (bagian 12). Base: `claude/project-thread-e9ajwy` (build staging, aturan rencana perbaikan 25 Des). Dua PR bertumpuk:

- **PR A, butir 1**: data sertifikat dan langkah impor 5.4.
- **PR B, butir 2 dan 3**: unggah sertifikat oleh karyawan, saran kompetensi dari AI, dan persetujuan atasan/HR yang membuat kompetensi terpenuhi.

## 1. Sumber permintaan

| Sumber | Isi |
| --- | --- |
| MoM uji ulang UAT 23 Des, bagian 4.2 (menit 0:37–0:41) | Mas Abdan meminta kolom judul sertifikasi, penyelenggara, tanggal lulus, dan tanggal kedaluwarsa. Kolom email tidak perlu. Pak Eji: sertifikat yang dimiliki karyawan seharusnya memenuhi kompetensi terkait tanpa asesmen lagi; HR mengingatkan sertifikat belum tentu menggambarkan kompetensi, jadi kebijakan perusahaan bisa mengesampingkannya. |
| MoM uji ulang UAT 23 Des, menit 1:16 | HR mengunggah data karyawan, hasil DNA manual, dan sertifikat yang sudah ada; dari situ saja gap kompetensi sudah terlihat, tanpa wawancara dulu. |
| MoM UAT 23 Des, action item 10 + komentar Pak Eji | Kolom sertifikasi menyambung ke status pemenuhan kompetensi (contoh PMP → kompetensi project management), "dengan approval atasan dan HR". |
| MoM cadence 30 Des, bagian 4.4 dan 5 nomor 6 | Karyawan mengunggah sertifikat, AI menandai kompetensi yang kemungkinan terpenuhi. Bila disetujui, karyawan tidak perlu diwawancarai atau belajar lagi untuk kompetensi itu. Atasan **atau** HR tetap bisa menolak dan meminta wawancara. AI hanya merekomendasikan, manusia memutuskan. |

Belum diputuskan (MoM cadence 30 Des bagian 7, MoM UAT bagian 8): (a) persetujuan oleh atasan **dan** HR atau atasan **atau** HR; (b) pengingat masa berlaku. Spek ini membuat (a) bisa diatur per organisasi dan tidak membangun (b).

## 2. Di luar cakupan

- Pengingat masa berlaku (email/notifikasi menjelang kedaluwarsa). Keputusan masih terbuka.
- AI membaca isi berkas (PDF/gambar). Lihat keputusan K2.
- Membuat penugasan wawancara otomatis saat saran ditolak. Penolakan membiarkan kompetensi tanpa skor, sehingga ikut alur wawancara biasa. Pemilihan kompetensi yang diwawancarai milik thread "Arahkan wawancara ke kompetensi Pareto".
- Sertifikat sebagai syarat promosi (B16 memakai status lulus Learning Program, tidak diubah).
- Langkah impor 5.2 "Status lulus program" tidak diubah. Learning Program (basic/intermediate/advanced) dan sertifikat eksternal adalah dua hal berbeda.

## 3. Istilah (ditambahkan ke `CONTEXT.md`)

- **Sertifikat**: bukti kelulusan karyawan dari program atau ujian di luar ELGOS (mis. AWS Cloud Practitioner, PMP), dengan judul, penyelenggara, tanggal lulus, dan tanggal kedaluwarsa (kosong = tidak kedaluwarsa). Masuk lewat impor HR (tanpa berkas) atau unggahan karyawan (dengan berkas).
- **Saran kompetensi sertifikat**: satu kompetensi jabatan yang menurut AI kemungkinan dipenuhi oleh satu sertifikat, beserta alasannya. Hanya saran.
- **Persetujuan sertifikat**: keputusan atasan langsung dan/atau HR atas satu saran kompetensi sertifikat, menurut **aturan persetujuan sertifikat** organisasi.
- **Terpenuhi lewat sertifikat**: keadaan kompetensi yang skornya berasal dari saran yang disetujui. Dibatalkan bila atasan atau HR menolaknya kemudian.

## 4. Keputusan default (bisa diubah)

| Kode | Keputusan | Default di spek ini | Alasan |
| --- | --- | --- | --- |
| K1 | Siapa menyetujui | Setting organisasi `dna.certificationApproval`: `supervisor_and_hr` (bawaan, **diputuskan pengguna 31 Des 2026 08.26 WIB**) atau `supervisor_or_hr`. HR mengubahnya di layar Persetujuan sertifikat. | Dua sumber berbeda (komentar Pak Eji: dan; rapat: atau) dan koordinator meminta aturannya bisa diatur. Bawaan memilih yang lebih ketat sampai Pak Eji memutuskan; ini menyimpang dari konvensi `null` di `core/settings` dengan sengaja, supaya fitur bisa dipakai tanpa langkah tambahan. Pilihan "HR saja" tidak dibangun karena tidak diminta. |
| K2 | Apa yang dibaca AI | Hanya judul dan penyelenggara sertifikat, plus daftar kompetensi jabatan karyawan (nama, definisi). Berkas, nama karyawan, dan tanggal tidak dikirim ke AI. | Minimisasi data (PM-10): berkas sertifikat memuat nama dan nomor identitas. Judul + penyelenggara cukup untuk memetakan ke kompetensi. Berkas tetap disimpan sebagai bukti untuk penyetuju. |
| K3 | Skor yang dicatat saat disetujui | Skor minimal kompetensi itu di kamus (`lna_competencies.required_score`, bawaan 3), sumber `certification`, `assessed_at = now()`. Bila asesmen terbaru sudah ≥ skor minimal, tidak ada asesmen baru (skor yang lebih tinggi tidak diturunkan). | Memakai perhitungan gap yang sudah ada (`dna/gap.js`): asesmen terbaru menang, jadi wawancara sesudahnya tetap bisa mengubah skor. Efeknya juga sampai ke kesiapan promosi (B16) dan Asisten, karena keduanya membaca asesmen yang sama. Ini disengaja: kompetensi yang terpenuhi lewat sertifikat memang terpenuhi. |
| K4 | Penolakan | Penolakan oleh atasan langsung atau HR langsung menolak saran, apa pun aturannya. Penolakan sesudah disetujui menghapus skor dari sertifikat itu. Alasan wajib. HR bisa membuka lagi saran yang ditolak (kembali menunggu, keputusan lama dikosongkan, dicatat di audit). Sesudah ditolak, kompetensi kembali ke keadaan sebelumnya dan ikut alur wawancara biasa; tidak ada penugasan otomatis. | Rapat: "atasan atau HR tetap bisa menolak dan meminta wawancara". |
| K5 | Karyawan tanpa atasan langsung | Pada `supervisor_and_hr`, persetujuan HR cukup. | Tanpa ini saran tidak pernah selesai. |
| K6 | Sertifikat kedaluwarsa | Tidak bisa dimintakan saran atau disetujui bila tanggal kedaluwarsa sudah lewat (WIB). Kompetensi yang sudah disetujui tetap terpenuhi sampai keputusan pengingat diambil; layar memberi tanda "Kedaluwarsa". | Menghapus skor otomatis tanpa keputusan pemilik produk terlalu jauh. |
| K7 | Wajib berkas | Unggahan karyawan wajib melampirkan berkas (PDF, JPEG, PNG, WebP, maks 10 MB). Impor HR tanpa berkas. | Penyetuju butuh bukti; impor HR adalah data yang sudah diverifikasi HR. |

## 5. Flag

Flag baru `dna.certifications` (`FLAGS.DNA_CERTIFICATIONS`), default mati. Mengatur: langkah impor 5.4, rute `/api/dna/certifications/*`, bagian "Sertifikat saya" di Hasil saya, dan layar Persetujuan sertifikat. Tidak dinyalakan di `seed-uat-kosong.js`, supaya skrip uji ulang tidak berubah; flag dinyalakan per organisasi seperti flag lain. Rute berada di router DNA yang sudah dipasang lewat `requireSubmodule('dna')` (entitlement + flag modul); flag ini menambah `requireFlag` di dalamnya, jadi flag mati = 403 `FEATURE_DISABLED`. Di profil flag (RV-1.14) nilainya mati di `tahap-ukur` dan menyala di `uji-ulang`: pengguna meminta semua permintaan MoM UAT dan cadence bisa diuji (31 Des 2026).

## 6. Data dan migrasi

Migrasi `20261231000200-dna-sertifikat.js` (raw SQL, schema `ewi`, dengan `down`):

```sql
CREATE TABLE lna_certifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title varchar(200) NOT NULL,
  issuer varchar(200) NOT NULL,
  passed_at date NOT NULL,
  expires_at date,
  source varchar(8) NOT NULL CHECK (source IN ('import','upload')),
  file_key varchar(80), file_name varchar(200), file_mime varchar(40), file_size integer,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  import_batch_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at IS NULL OR expires_at >= passed_at)
);
CREATE UNIQUE INDEX lna_certifications_uniq ON lna_certifications (tenant_id, user_id, lower(title), lower(issuer));

CREATE TABLE lna_certification_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  certification_id uuid NOT NULL REFERENCES lna_certifications(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  competency_id uuid NOT NULL REFERENCES lna_competencies(id) ON DELETE CASCADE,
  reason text,                                -- terenkripsi (enc:)
  status varchar(10) NOT NULL DEFAULT 'suggested' CHECK (status IN ('suggested','approved','rejected')),
  supervisor_decision varchar(8) CHECK (supervisor_decision IN ('approve','reject')),
  supervisor_by uuid REFERENCES users(id) ON DELETE SET NULL, supervisor_at timestamptz,
  hr_decision varchar(8) CHECK (hr_decision IN ('approve','reject')),
  hr_by uuid REFERENCES users(id) ON DELETE SET NULL, hr_at timestamptz,
  reject_note text,                           -- terenkripsi
  assessment_id uuid REFERENCES lna_assessments(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (certification_id, competency_id)
);
-- lna_assessments.source: tambah 'certification'
-- ai_usage_logs.operation: tambah 'suggest_certification'
```

`down`: hapus asesmen `source = 'certification'` dan baris pemakaian AI `suggest_certification`, kembalikan kedua CHECK, hapus kedua tabel. `db/undo-guard.js` menolak turun selama ada baris `lna_certifications` (turun menghapus bukti tanpa jejak), sehingga penghapusan di `down` hanya terjadi di basis data uji. Kolom `lna_certification_claims.reason` dan `reject_note` masuk `ENCRYPTED_COLUMNS`. CHECK lama bernama bawaan Postgres `lna_assessments_source_check` dan `ai_usage_logs_operation_check`; `down` mengembalikan daftar lengkap dari migrasi 20261213000100.

Berkas disimpan lewat port `integrations/storage` (kunci `<tenantId>/<uuid>`, disk `EWI_UPLOAD_DIR`, mode 0600) seperti berkas bukti INA. Tanpa storage, unggah menjawab 501 `STORAGE_NOT_CONFIGURED`.

## 7. PR A: impor 5.4 "Sertifikat karyawan"

Jenis impor baru `dna_certifications` (`imports/kinds/certifications.js`), `submodules: ['dna']`, `flag: dna.certifications`, `configData: false` (Admin Platform ditolak). Langkah `{ no: '5.4', key: 'dna_certifications', areas: ['dna'] }` di `tenant-admin/import-steps.js`, nomor template 13 (ditaruh di akhir `KINDS`).

| Kolom | Wajib | Alias | Aturan |
| --- | --- | --- | --- |
| Kolom karyawan (`EMPLOYEE_FIELDS`: ID Karyawan atau Email sebagai pengenal) | ya | | seperti impor lain |
| Judul Sertifikasi | ya | judul, nama sertifikasi, sertifikasi, certification | 1–200 karakter |
| Penyelenggara | ya | issuer, issued by, dikeluarkan oleh, lembaga | 1–200 karakter |
| Tanggal Lulus | ya | tgl lulus, passed at, tanggal terbit | tanggal sah, tidak di masa depan |
| Tanggal Kedaluwarsa | tidak | expired, tgl kedaluwarsa, berlaku sampai, expiry | kosong = tidak kedaluwarsa; tidak sebelum Tanggal Lulus |

Permintaan Mas Abdan "email tidak perlu" berarti tidak ada kolom email tambahan di data sertifikat; Email tetap boleh dipakai sebagai pengenal karyawan seperti di semua impor. Satu karyawan + judul + penyelenggara yang sama dua kali di berkas → galat baris. Simpan = upsert pada `(user, lower(judul), lower(penyelenggara))`: tanggal diperbarui, saran dan persetujuan tidak berubah. Baris yang cocok dengan sertifikat unggahan karyawan (`source = 'upload'`) ditolak saat periksa ("Sertifikat ini diunggah karyawan; ubah di layar sertifikat"), supaya impor tidak menimpa diam-diam bukti yang sudah diputus.

Tambahan PR A:
- `stores.certifications` (berkas `db/certification-stores.js`): `importContext`, `upsertImported`, `exportFor`.
- Ekspor data karyawan (`employees/index.js buildExport`) memuat `dna.certifications` (metadata, saran, keputusan, dan alasan penolakan, karena semuanya keputusan tentang karyawan itu; isi berkas tidak ikut, nama berkas ikut).
- Hapus karyawan: `deleteEmployee` memilih kunci berkas sertifikat di dalam transaksinya (sesudah `FOR UPDATE` baris user) dan mengembalikannya; rute menghapus berkas dari storage sesudah transaksi; galat hapus berkas hanya dicatat. `employeeRouter` menerima `storage` dari `app.js`.

## 8. PR B: unggah, saran AI, dan persetujuan

### 8.1 Rute (`modules/dna/certifications.js`, dipasang di router DNA di belakang `requireFlag(dna.certifications)`)

| Rute | Siapa | Isi |
| --- | --- | --- |
| `GET /certifications?userId=` | semua peran tenant | Daftar sertifikat beserta saran dalam cakupan `visibleEmployeeScope` (karyawan dirinya, atasan tim langsung + dirinya, HR semua, Admin Platform kosong). Tanpa isi berkas. |
| `POST /certifications` | karyawan untuk dirinya; HR untuk siapa pun (`userId`) | Body `{ title, issuer, passedAt, expiresAt?, userId? }`. Membuat sertifikat `source = 'upload'` tanpa berkas. `userId` dicari di tenant pemanggil (tidak ada → 404). Duplikat judul+penyelenggara → 409 `DUPLICATE`. Sertifikat tanpa berkas tidak bisa dimintakan saran; pemiliknya bisa melengkapi atau menghapusnya. |
| `PUT /certifications/:id/file?filename=` | pemilik sertifikat atau HR | Pola `beforeUpload` INA: peran, kepemilikan, flag, storage, dan `Content-Length` diperiksa sebelum body dibaca. Body mentah, tipe dari magic bytes: PDF/JPEG/PNG/WebP, maks 10 MB (413). Nama berkas lewat `safeFilename`. Mengganti berkas hanya boleh selama belum ada keputusan atas saran sertifikat itu (409 `DECIDED`), supaya bukti yang dilihat penyetuju tidak bisa ditukar. |
| `GET /certifications/:id/file` | pemilik, atasan langsung pemilik, HR | Unduh `attachment`, `nosniff`, `no-store`. Dicatat di audit (`read`). Di luar cakupan → 404. |
| `DELETE /certifications/:id` | pemilik (hanya bila belum ada keputusan atasan/HR atas sarannya, supaya penolakan tidak hilang lewat hapus lalu unggah ulang) atau HR | Menghapus sertifikat, saran, berkas, dan asesmen dari saran yang disetujui. |
| `POST /certifications/suggest-pending` | HR | Minta saran untuk sertifikat yang belum punya saran (impor HR), paling banyak 20 per panggilan; jawaban memuat jumlah yang tersisa. |
| `POST /certifications/:id/suggest` | pemilik atau HR | Minta saran AI (8.2). Unggahan wajib sudah berberkas (409 `FILE_REQUIRED`). Kedaluwarsa → 409 `EXPIRED`. Jabatan karyawan kosong atau tanpa kompetensi → 409 `NO_COMPETENCIES`. |
| `GET /certifications/queue` | atasan, HR | Saran `suggested` yang menunggu keputusan pemanggil, plus 50 keputusan terakhir dalam cakupannya. |
| `POST /certifications/claims/:id/decision` | atasan langsung pemilik, HR | Body `{ decision: 'approve'|'reject', note? }`. `note` wajib 10–500 karakter untuk `reject`. |
| `POST /certifications/claims/:id/reopen` | HR | Saran `rejected` kembali `suggested`, keputusan dikosongkan. |
| `GET /certifications/settings`, `PUT /certifications/settings` | HR (PUT); HR dan atasan (GET) | `{ approval: 'supervisor_and_hr'|'supervisor_or_hr' }`. Disimpan dengan `jsonb_set` ke `tenants.settings.dna.certificationApproval` (bagian lain setting tidak tersentuh), dicatat di audit. Berganti ke `supervisor_or_hr` menilai ulang saran terbuka dalam transaksi yang sama: yang sudah punya satu persetujuan sah menjadi `approved`. `normalize()` mengembalikan nilai tidak dikenal ke bawaan. |

Peran pelaku diambil dari peran aktif token (`req.user.role`): `hr_admin` → HR; `supervisor` dan pemilik sertifikat adalah bawahan langsungnya (`users.supervisor_id`) → atasan; selain itu 403. Pemilik saran tidak pernah boleh memutus sarannya sendiri (403 `SELF_DECISION`), dan satu orang tidak boleh mengisi keputusan atasan dan HR sekaligus (409 `SAME_PERSON`).

Suggest, keputusan, buka lagi, dan hapus mengunci baris sertifikat (`SELECT … FOR UPDATE`) di transaksinya; pelanggaran unik → 409.

### 8.2 Saran AI

Kontrak penyedia baru: `suggestCertificationCompetencies({ title, issuer, competencies: [{ id, name, definition }] }) -> { suggestions: [{ competencyId, reason, confidence }], usage }` (operasi `suggest_certification`).

- Kompetensi = hasil `competenciesForPosition` (jabatan dan inti yang berlaku untuk posisi karyawan) yang sudah disahkan (`approvedAt`), maksimal 60 (urutan kamus).
- Metode wajib di stub dan Bedrock. Penyedia tanpa metode itu → 502 yang sama dengan AI gagal. Bedrock: prompt dan parser JSON `{"suggestions":[{"competencyId","reason","confidence"}]}` di `ai/prompts.js`, `max_tokens` 1500. `confidence` hanya dipakai untuk mengurutkan dan tidak disimpan.
- Server membuang `competencyId` di luar daftar, alasan dipotong 200 karakter, paling banyak 10 saran, `confidence` 0–1.
- Stub: kata (≥4 huruf, tanpa kata umum) dari judul yang muncul di nama atau definisi kompetensi.
- Saran lama berstatus `suggested` yang belum diputus siapa pun diganti; saran yang sudah diputus dipertahankan.
- AI gagal → 502 dengan pesan ramah ("Saran AI belum bisa dibuat. Coba lagi nanti."); pemakaian token tetap dicatat (`ai_usage_logs`, submodul `dna`).
- Unggahan karyawan dari layar langsung memanggil saran sesudah berkas tersimpan.

### 8.3 Aturan persetujuan (fungsi murni `dna/certification-domain.js`)

`decide({ claim, actor: { kind: 'supervisor'|'hr', userId }, decision, policy, currentSupervisorId })` → `{ patch, status }`; `evaluate(claim, policy, currentSupervisorId)` menghitung status dari keputusan yang tercatat (dipakai juga saat aturan diganti):

1. `reject` dari atasan langsung atau HR → `status = 'rejected'` (juga bila sebelumnya `approved`, K4).
2. `approve`: catat keputusan pelaku. Status menjadi `approved` bila:
   - `supervisor_or_hr`: salah satu menyetujui.
   - `supervisor_and_hr`: keduanya menyetujui, atau HR menyetujui dan karyawan tidak punya atasan langsung (K5).
   Persetujuan atasan hanya dihitung bila `supervisor_by` sama dengan atasan langsung karyawan saat ini. Bila atasan berganti atau dihapus, keputusan berikutnya (siapa pun) menilai ulang memakai keadaan saat itu.
3. Saran `rejected` tidak bisa disetujui (409) sampai HR membukanya lagi. Saran `approved` hanya bisa ditolak.
4. Keputusan kedua dari peran yang sama menimpa keputusan peran itu selama saran masih `suggested`.
5. "Sudah diputus" = ada keputusan apa pun (atasan atau HR). Minta saran ulang hanya mengganti saran tanpa keputusan sama sekali.

Store mengunci sertifikat lalu saran (`SELECT … FOR UPDATE`, urutan sama dengan hapus dan minta saran supaya tidak deadlock), memutus dengan keadaan terkunci, dan menulis keputusan serta asesmen dalam satu transaksi. Persetujuan untuk sertifikat yang sudah kedaluwarsa ditolak 409 `EXPIRED` (K6), juga saat aturan diganti; penolakan tetap boleh. Saran yang sudah HR setujui tetapi karyawannya kini tanpa atasan kembali ke antrean HR, supaya keputusan berikutnya menilai ulang. Atasan yang bukan atasan langsung pemilik menerima 404 (keberadaan saran tidak dibocorkan).

Efek `approved`: bila skor terbaru kompetensi itu belum ≥ skor minimal, sisipkan `lna_assessments` (`score = required_score ?? 3`, `confidence = 1`, `source = 'certification'`, `evidence = 'Sertifikat: <judul> (<penyelenggara>)'` terenkripsi, `assessed_at = now()`) di transaksi yang sama (ditulis langsung oleh store sertifikat di transaksinya, bukan lewat `addAssessment`), simpan `assessment_id`. Efek penolakan sesudah `approved` (atau sertifikat dihapus): hapus asesmen itu, lalu bila ada saran lain yang masih disetujui untuk kompetensi yang sama (tanpa skor sendiri karena saat itu skor sudah terpenuhi), beri saran itu skornya. Perhitungan gap (`dna/gap.js`) tidak berubah: asesmen terbaru menang, sehingga kompetensi menjadi `met` dan tidak lagi muncul sebagai gap DNA. Bila wawancara sesudahnya memberi skor lebih rendah, gap muncul lagi; layar sertifikat tetap menulis "Disetujui" untuk sarannya, dan halaman gap menunjukkan skor terbaru. Rencana belajar atau penugasan yang sudah ada untuk kompetensi itu tidak diubah (di luar cakupan).

Audit: setiap keputusan `update` `dna.certification_claim` dengan `employeeIds`, tanpa alasan penolakan.

### 8.4 Layar web

- **Hasil saya** (`/my`, karyawan): kartu "Sertifikat saya" bila flag menyala dan submodul DNA terbuka. Daftar sertifikat (judul, penyelenggara, lulus, kedaluwarsa, tanda Kedaluwarsa) dan untuk tiap saran: nama kompetensi dan satu dari tiga status: "Menunggu persetujuan", "Terpenuhi lewat sertifikat", atau "Ditolak" (dengan keterangan "Kompetensi ini dinilai lewat wawancara"). Tombol **Tambah sertifikat** membuka dialog: empat isian + berkas → simpan → unggah berkas → minta saran. Teks penjelas: "AI hanya menyarankan. Atasan atau HR yang memutuskan."
- **Persetujuan sertifikat** (`/dna/sertifikat`, rute `dna-cert`, tampilan HR dan Atasan, menu di grup Learning Needs Analysis): tabel saran menunggu (karyawan, sertifikat, kompetensi, alasan AI, keputusan yang sudah ada), tombol **Setujui** dan **Tolak** (dialog alasan), tautan unduh berkas. HR melihat juga pilihan **Aturan persetujuan** (dua pilihan radio), tombol **Buka lagi** pada saran yang ditolak, dan tombol **Minta saran AI untuk sertifikat impor** (bila ada sertifikat tanpa saran). Menu: `{ key: 'dna-cert', label: 'Persetujuan sertifikat', views: ['hr','atasan'], group: 'lna', submodule: 'dna', flag: 'dna.certifications' }`.
- Semua dialog memakai `UiDialog` (fokus terkunci, Esc menutup, fokus kembali ke pemicu), isian berlabel, galat lewat `UiErrorSummary`, status lewat `aria-live`.

## 9. Test

PR A:
- Unit `tests/unit/sertifikat-impor.test.js`: validasi kolom (wajib, tanggal, kedaluwarsa sebelum lulus, tanggal lulus di masa depan, duplikat di berkas, alias header).
- Integrasi `sertifikat.test.js` (Postgres): impor → upsert → daftar per peran (karyawan dirinya, atasan timnya, HR semua, tenant lain kosong); flag mati → langkah 5.4 tidak tampil; ekspor memuat sertifikat; hapus karyawan menghapus berkas.
- Migrasi naik-turun-naik di CI.

PR B:
- Unit `tests/unit/sertifikat-keputusan.test.js`: tabel keputusan 8.3 untuk kedua aturan, K5, penolakan sesudah disetujui, saran yang sudah ditolak.
- Unit stub dan parser prompt.
- Integrasi: flag mati → 403; daftar per peran (karyawan dirinya, atasan timnya, HR semua, tenant lain kosong); unggah (tipe salah, terlalu besar, bukan pemilik, ganti berkas sesudah ada keputusan), saran (minimisasi masukan AI dicek lewat penyedia palsu yang merekam argumen: tidak ada nama karyawan dan tanggal), keputusan per aturan, ganti aturan menilai ulang, `SAME_PERSON`, atasan berganti, efek gap `met` lalu kembali ke asesmen sebelumnya setelah ditolak, persetujuan sesudah wawancara di hari yang sama tetap menang, skor lebih tinggi tidak diturunkan, buka lagi, cakupan atasan, `SELF_DECISION`, kedaluwarsa, audit.
- E2E (API mock): karyawan menambah sertifikat dan melihat saran menunggu; HR menyetujui dan mengubah aturan; atasan menolak dengan alasan; aksesibilitas dialog (fokus, Esc).

## 10. Daftar perubahan

PR A
- [ ] `migrations/20261231000200-dna-sertifikat.js` + guard di `db/undo-guard.js`
- [ ] `core/flags` `DNA_CERTIFICATIONS`
- [ ] `db/certification-stores.js`, pasang di `db/stores.js`
- [ ] `imports/kinds/certifications.js`, `kinds/index.js`, `tenant-admin/import-steps.js`
- [ ] `employees/index.js` ekspor + hapus berkas; `app.js` meneruskan `storage` ke `employeeRouter`; `deleteEmployee` mengembalikan kunci berkas
- [ ] `CONTEXT.md`, test

PR B
- [ ] `dna/certification-domain.js`, `dna/certifications.js` (rute 8.1), pasang di `dna/index.js` dengan `storage`
- [x] Asesmen sertifikat ditulis store sertifikat di transaksinya (bukan `addAssessment`)
- [ ] `ai/prompts.js`, `bedrock-provider.js`, `stub-provider.js`, `ai/index.js` kontrak
- [ ] `core/settings` `dna.certificationApproval` (bawaan + `normalize`) + store `setDnaSetting` (`jsonb_set`)
- [ ] web: `api/certifications.ts`, `b8-karyawan/SertifikatSaya.vue`, `b4-dna/CertificationApprovalView.vue`, rute + menu
- [ ] test unit, integrasi, e2e

## 11. Risiko dan asumsi

- [⚠️ BELUM TERVERIFIKASI] Judul + penyelenggara cukup bagi AI untuk memetakan sertifikat ke kompetensi jabatan ELGOS (kamus SD L1). Diuji dengan contoh nyata saat uji manusia.
- [⏳ DITERIMA] Sertifikat yang kedaluwarsa sesudah disetujui tetap memenuhi kompetensi (K6) sampai keputusan pengingat diambil. Test menegaskan perilaku ini supaya perubahan nanti disengaja.
- [⏳ DITERIMA] Berkas tidak dipindai antivirus dan tidak dienkripsi di disk (sama dengan berkas bukti INA: mode 0600, hanya lewat API yang memeriksa tenant dan peran, diunduh sebagai `attachment` dengan `nosniff`). Enkripsi berkas dengan DEK tenant menyusul bila diminta.
- [⏳ DITERIMA] Berkas yatim bila tenant dihapus seluruhnya (cascade DB tidak menyentuh disk), sama dengan berkas INA dan Learning Delivery. Pembersihan per tenant menjadi bagian prosedur hapus tenant.
- [⏳ DITERIMA] FK lintas tabel tidak memuat `tenant_id` (pola repo); setiap query store memfilter `tenant_id`, dan test integrasi memeriksa tenant lain.
- [⏳ DITERIMA] Kenaikan skor minimal di kamus sesudah persetujuan membuat kompetensi kembali gap; mematikan flag tidak menghapus skor sertifikat. Keduanya ditulis di test.

## 12. Triase review egm spek (31 Des 2026)

Empat ikan mas (zoom-out, pemahaman, kritik desain, siap implementasi) membaca spek putaran 1.

| Temuan | Keputusan |
| --- | --- |
| Zoom-out: tiga mode aturan + layar setting terlalu banyak untuk keputusan yang belum diambil | Sebagian. `hr_only` dibuang. Aturan tetap bisa diatur di layar karena koordinator meminta "buat aturan itu bisa diatur"; bawaan `supervisor_and_hr` dipertahankan (alasan di K1). |
| Desain + siap implementasi: `assessed_at` hari ini WIB kalah dari wawancara di hari yang sama | Diperbaiki: `now()`. |
| Zoom-out: persetujuan bisa menurunkan skor manual yang lebih tinggi | Diperbaiki: tidak ada asesmen baru bila skor terbaru sudah ≥ minimal. Memakai `passed_at` sebagai tanggal ditolak: sertifikat lama akan kalah dari wawancara lama yang lebih rendah, padahal persetujuannya baru. |
| Desain: berkas bisa ditukar sesudah disetujui | Diperbaiki: ganti berkas ditolak sesudah ada keputusan. |
| Desain: efek ke promosi dan Asisten | Diterima dan ditulis di K3. |
| Desain + siap implementasi: satu orang mengisi dua slot; asal peran pelaku | Diperbaiki: `SAME_PERSON`, peran dari token aktif. |
| Desain: saran macet saat aturan atau atasan berganti | Diperbaiki: ganti aturan menilai ulang; persetujuan atasan hanya sah bila masih atasannya; keputusan berikutnya menilai ulang. |
| Desain + pemahaman: penolakan tidak bisa dibatalkan, "diputus" ambigu, status layar | Diperbaiki: HR "Buka lagi", definisi "sudah diputus", tiga status layar. |
| Desain: balapan suggest/hapus/keputusan | Diperbaiki: `FOR UPDATE` + 409. |
| Desain + siap implementasi: berkas yatim saat hapus karyawan, `storage` tidak diteruskan | Diperbaiki (kunci dipilih di dalam transaksi). Yatim saat tenant dihapus diterima (bagian 11). |
| Desain: kolom terenkripsi baru tidak ada di daftar undo-guard | Diperbaiki dengan cara lain: `reason` dan `reject_note` dienkripsi per tenant oleh store sertifikat; tidak masuk `ENCRYPTED_COLUMNS` karena tabelnya dibuang lebih dulu saat turun dan migrasi ini punya guard sendiri (`rowsCheck`). Berkas tidak dienkripsi: diterima (bagian 11). |
| Desain: FK tanpa tenant, `userId` dari body | `userId` dicari di tenant pemanggil (diperbaiki). FK komposit ditolak: pola repo, dicatat di bagian 11. |
| Desain: pemeriksaan sebelum body dibaca | Diperbaiki: pola `beforeUpload`. |
| Desain: impor menimpa tanggal unggahan | Diperbaiki: baris unggahan ditolak saat impor. |
| Desain: nama berkas berisi data pribadi | Diperbaiki: `safeFilename`; nama berkas tetap ikut ekspor karena milik karyawan itu. |
| Siap implementasi: `EMPLOYEE_FIELDS` memuat Email | Diperjelas: Email tetap pengenal; "tanpa email" = tanpa kolom email tambahan. |
| Siap implementasi: tidak ada jalur tulis setting | Diperbaiki: `jsonb_set` + `normalize`. |
| Siap implementasi: flag mati 403, bukan 404 | Diperbaiki di test. |
| Siap implementasi: prompt AI, metode wajib, filter kompetensi | Diperbaiki di 8.2. |
| Siap implementasi: `addAssessment` tanpa transaksi, nama CHECK | Diperbaiki di daftar perubahan; nama CHECK ditulis di migrasi. |
| Siap implementasi + pemahaman: menu dan gerbang submodul | Diperbaiki di 8.4. |
| Zoom-out: tombol saran satu per satu untuk impor | Diperbaiki: `suggest-pending` (20 per panggilan). |
| Zoom-out: GET di PR A belum punya pemakai | Diperbaiki: GET pindah ke PR B. |
| Zoom-out: rencana belajar yang sudah ada | Diperjelas: di luar cakupan (8.3). |
| Zoom-out: terlalu rinci (DDL, batas angka) | Ditolak: aturan repo meminta spek cukup rinci untuk dibangun engineer lain (langkah 1 aturan 11). |
| Zoom-out: `user_id` ganda di tabel saran | Ditolak: dipakai untuk filter cakupan dan antrean tanpa join; ditulis bersama `certification_id` dari baris yang sama. |
| Pemahaman: `confidence` tidak disimpan | Diperjelas di 8.2. |
| Pemahaman: istilah proyek (DNA, PM-10, B16, dst.) | Ditolak: istilah proyek yang sudah dipakai di spek lain di `docs/designs/`; spek ini tidak mengulang glosarium proyek. |
| Pemahaman: kalimat seed rancu, peran yang menyalakan flag | Diperbaiki di bagian 5. |


## 13. Triase review egm atas diff (31 Des 2026)

Dua agen goldfish (codebase-details, implementation-readiness) atas PR 114.

| Temuan | Keputusan |
| --- | --- |
| Sertifikat kedaluwarsa masih bisa disetujui (keputusan dan ganti aturan) | Diperbaiki, test integrasi. |
| Klaim macet bila HR setuju lalu atasan karyawan dihapus | Diperbaiki: kembali ke antrean HR, test integrasi. |
| Deadlock karena urutan kunci saran lalu sertifikat | Diperbaiki: sertifikat dulu, lalu saran. |
| 500 bila saran/sertifikat hilang di tengah balapan | Diperbaiki: 404; batch impor melewati sertifikat yang hilang. |
| Dua sertifikat untuk kompetensi sama: menolak satu menghapus satu-satunya skor | Diperbaiki: skor dipindah ke saran lain yang masih disetujui, test integrasi. |
| Karyawan bisa menghapus sertifikat yang ditolak lalu mengunggah ulang | Diperbaiki: pemilik hanya menghapus sebelum ada keputusan, test integrasi. |
| Batch saran impor: audit hilang bila AI gagal, angka `processed` menggabungkan yang dilewati | Diperbaiki. |
| Unduhan dari layar persetujuan tanpa ekstensi, tanpa tanda Kedaluwarsa | Diperbaiki: nama berkas asli, tanda Kedaluwarsa, tombol Setujui mati untuk yang kedaluwarsa. |
| Helper duplikat (`todayWib`, cek unik) | Diperbaiki untuk rute; `recordUsage` dan `todayWib` impor tetap salinan (⏳ pindahkan ke helper bersama di PR terpisah). |
| Aturan dibaca di luar transaksi keputusan | ⏳ Diterima: jendela balapan kecil, ganti aturan jarang. |
| Teks "AI hanya menyarankan…" | Diubah ke "Atasan dan HR yang memutuskan, sesuai aturan organisasi." |
| Tombol saran impor selalu tampil untuk HR | ⏳ Diterima: jawaban menyebut "tidak ada yang menunggu". |
| Test yang belum ada: ekspor berisi keputusan, perubahan skor minimal, flag dimatikan, audit buka lagi/setting/hapus, AI gagal 502, Esc pada dialog, `normalize()` | ⏳ Menyusul di PR ini. |
