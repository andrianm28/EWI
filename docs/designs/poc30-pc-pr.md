# PR paket P-C (POC 30 Nov): layar LNA dan peran

Spek: [poc30-pc.md](poc30-pc.md). Branch lokal `poc30/pc` (basis `origin/claude/project-thread-scbrmb` f9d500b).

## Ringkasan

| Tiket | Isi | Status |
| --- | --- | --- |
| C1 TD-1 | Detail gap TNA mengikuti asal (`asal=dash` → "Dashboard utama", tautan bila dasbor terbuka); baris tabel Core Competencies membuka Detail gap persyaratan baru `/cc/gap` (breadcrumb Corporate Vision & Mission / Corporate Values, KPI, bukti, hipotesis, "Ubah persyaratan"). K-P5-1 diganti. | Selesai |
| C2 | DN-7 tautan impor ke Impor data & integrasi (`cfg`) hanya bila salah satu tampilan akun boleh membukanya; DN-8 kartu JF kode + nama; DN-15 kartu tingkat kosong (teks hanya untuk pembaca layar). | Selesai |
| C3 | MY-4 copy mockup; AIV-3 label kartu karyawan + tombol `aria-disabled` "Menunggu penugasan atasan"; AIV-5 `questionCount` dari `GET /api/cca/assignments`. | Selesai |
| C4 | `users.department` (migrasi `20261130030100`, impor Karyawan kolom opsional "Departemen", ekspor data karyawan); kolom "Divisi · Departemen", sub Keputusan dan bukti; CP-7 verdict wawancara ulang LIM terbaru, khusus HR (atasan "Belum ada"). | Selesai |
| C5 | R16 dibalik: "Lihat contoh rekomendasi" di Rencana belajar kosong → halaman statis `/my/contoh-rekomendasi` berlabel "Contoh", tanpa data karyawan dan tanpa panggilan API. | Selesai |

Gap ditutup: TD-1, DN-7, DN-8, DN-15 (gaps-lna), MY-4, MY-5, AIV-3, AIV-5 (gaps-peran), CP-4, CP-7, CP-9 (gaps-modul); R16 (p8, README), K-P5-1 (p5-lna).

## Bukti

Gerbang dijalankan ulang pada head setelah triase review diff (`ee34e85` + dokumen):

| Gerbang | Hasil |
| --- | --- |
| `npm run lint -w apps/api` | bersih |
| Migrasi naik-turun-naik `20261130030100` | naik → turun (kolom `users.department` hilang) → naik (kolom ada) |
| `npm test -w apps/api` | 110 suite, 1278 test lulus |
| `npm run lint -w apps/web` | bersih |
| `npm run build -w apps/web` | berhasil |
| e2e penuh (config lokal tak dikomit, port 4474, `reuseExistingServer: false`) | 445 lulus |

Catatan basis data: test API dijalankan pada database `ewi_pc_test`. `qa-malam*.test.js` menolak nama database yang tidak berakhiran `_test`/`_qa`; pada `ewi_test_pc` hanya dua suite itu yang gagal (13 test, penolakan nama database). Pada `ewi_pc_test` keduanya lulus (21 test).

## Bahaya merge

*   `users.department` (tabel `users`, dipakai auth): migrasi raw SQL dengan `down`; pemilik P-C (keputusan sesi induk). **Review Andrian wajib** (aturan 7), juga `app.js` (`entitlements` di `deps`) dan `lna-stores.js` (kode bersama).
*   Berkas yang juga disentuh paket lain: `DashboardView.vue` (P-B D4, satu baris `paretoTo`), `CareerPromotionView.vue` (P-B B1, beberapa sel), `CONTEXT.md` (P-B/P-D menambah istilah), `docs/designs/paritas-mockup/README.md` (tabel hitungan gap; tiap paket memperbarui hitungannya sendiri, konflik baris tabel harus dijumlah ulang), `gaps-*.md` (baris berbeda).
*   ⏳ `b4Open` (`apps/web/src/screens/b4-dna/routes.ts`) masih memeriksa semua peran akun, kelas celah yang sama dengan A1. P-A menyediakan `session.rolesFor(view)` di kbo9sg; berkas itu tidak disentuh P-C dan `rolesFor` belum ada di basis `poc30/pc`, jadi perbaikannya (pakai `rolesFor(activeView)` + test) dikerjakan setelah gabung.
*   Klik baris tabel CC kini membuka Detail gap, bukan panel ubah (K-P5-1 diganti). Empat e2e lama disesuaikan: panel dibuka lewat "Ubah persyaratan" atau `?ubah=`.
*   Asumsi [⏳ DITERIMA]: MY-4 menyebut "EliteMentor" untuk semua tenant (copy mockup; `/my/results` tidak mengirim `delivery`). Chip Detail gap persyaratan memakai klasifikasi CC, bukan label tipe TNA mockup (untuk Pak Eji).

## Review egm

### Review spek (langkah 2, empat lensa: zoom-out, comprehension, design, implementation-readiness)

Dijalankan sesi induk sebagai ikan mas (subagen tidak punya tool Agent), hanya dengan path spek, kode, mockup, dan dokumen sumber. Triase dengan egm-resolve di spek bagian 13.

Temuan berat (satu, diangkat dua lensa): verdict wawancara ulang LIM di bukti Career & Promotion terbuka untuk atasan (`career-routes.js` menerima `supervisor`), bertentangan dengan LIM-9/E-09. Keputusan sesi induk: khusus HR; atasan menerima null ("Belum ada"). Diperbaiki dengan test merah `test(cp): verdict wawancara ulang khusus HR` lalu hijau.

Temuan sedang dan ringan: semua PROPOSE FIX kecuali Z7 (CONTEST: `questionCount` di ketiga respons karena kartu karyawan juga dirender untuk akun pimpinan/HR di tampilan karyawan) dan R6 (DECLINE sebagian: kalimat catatan kosong DN-7 tetap, hanya tautan yang digerbang). Rincian di tabel spek bagian 13.

### Review diff (langkah 5, codebase-details + implementation-readiness)

egm-codebase-details dan egm-implementation-readiness atas `f8e65da`, dijalankan sesi induk (ikan mas). Tidak ada temuan berat. Triase lengkap di spek bagian 14. Ringkasnya:

- **Sedang, diperbaiki:**
  - Verdict bisa "confirmed" padahal datanya belum lengkap. Kini store mengambil satu baris per kompetensi sesi, dan kompetensi yang kosong dihitung "Data belum lengkap". Test merah c12e856, hijau 53bf8df.
  - Cabang `ETA_ADMIN` yang mati dihapus; verdict kini khusus `hr_admin`.
  - Penjaga muat di Detail gap: memuat hanya selama di rute `cc-gap` dan memakai penanda permintaan.
  - Ada test baru "sesi terbaru lintas rencana aktif".
- **Ringan, diperbaiki:** komentar migrasi, posisi JSDoc, sinonim "unit kerja" dihapus, departemen di profil DNA dicantumkan di spek dan diuji, e2e "Data belum lengkap", baris layar CC di gaps-lna.
- **Ringan, ditolak (dengan alasan):** `reviewTo` tanpa `asal`; "Lihat ringkasan" vs mockup "Sudah selesai" (catatan untuk Pak Eji). Asal atasan "Dashboard tim" dibatalkan: label mockup "Dashboard utama" berlaku untuk semua tampilan.

## TDD

Skill `mattpocock-skills:tdd`. Setiap tiket: test merah di-commit terpisah, lalu hijau.

| Tiket | Merah | Hijau |
| --- | --- | --- |
| C4 API departemen + verdict | b6e8df0, a013e5f, 7fabd0f | b10816c, c64eb03 |
| C4 triase spek (verdict, rencana aktif) | 8c919b9 | 237454d |
| C4 ekspor data karyawan | 88233f6 | 71ec5fb |
| C3 AIV-5 API | 2948a11 | e1fc77d |
| C5 MY-4/MY-5 | 8941e7b | 2b31d9f |
| C3 AIV-3/5 web | 7fe0247 | c70ae26 |
| C4 web | 5798e4c | cbe728f |
| C2 | 1beea0d | 9feb17b |
| C1 | 2762aab | 7661c27 |
| Review diff: verdict data belum lengkap, sesi terbaru | c12e856 | 53bf8df |

Penyesuaian test setelah merah (bukan perubahan perilaku yang diuji): AIV-3 memakai `press('Enter')` + `click({ force: true })` karena Playwright menganggap `aria-disabled` tidak bisa diklik; DN-7 berpindah ke tampilan HR lewat grup "Tampilan" (+ `dashboard.main` agar tampilan HR ditawarkan); TD-1 me-mock `/dashboard` (beranda HR). Refaktor dan perbaikan ringan hasil review (13f5641, ee34e85) dijalankan dengan test yang ada tetap hijau. Test lama yang mengunci perilaku lama disesuaikan di commit hijau: b8 "kartu Rencana belajar saya" (R16), empat test CC (K-P5-1).

## Code review (mattpocock-skills:code-review)

Skill dipanggil dengan titik tetap `origin/claude/project-thread-scbrmb` (f9d500b), 25 commit, 45 berkas. Dua sub-agen (Standards, Spec) dijalankan sesi induk karena subagen paket tidak punya tool Agent. Laporan diterima apa adanya, lalu ditriase di spek bagian 14.

## Standards

- **Pelanggaran keras di kode: tidak ada.** Filter tenant dari `req.tenantId`, scope RG-3 lewat `target()`, migrasi raw SQL dengan `down`, commit merah sebelum setiap fitur, tanpa teks "EWI" baru.
- **Gerbang proses aturan 7:** Andrian wajib mereview migrasi `20261130030100` (tabel `users`), `app.js`, dan `lna-stores.js`.
- **Judgement aturan 3:** layar `cc-gap` dan `my-contoh` serta verdict CP-7 tidak memakai flag baru. ESCALATE ke Andrian (lihat di bawah).
- **Smell, diperbaiki:** konstanta gap 20 ganda (→ `GAP_CRITICAL`), `ACTION` ganda, bentuk person 3x (→ `personRef`), `CLASS_TONE` ganda, JSDoc yang salah tempat.
- **Smell, ditolak:**
  - format divisi/departemen per layar (penyajiannya memang berbeda menurut mockup);
  - `keepDepartment` tri-state;
  - penjaga dependensi;
  - `?? 10`;
  - impor `tna.css`.

## Spec

- **Tidak ada requirement yang salah diimplementasikan.**
- **Parsial:** placeholder dokumen PR (sudah diisi); e2e "Dashboard tim" untuk atasan (varian itu dihapus, kembali ke spek).
- **Scope creep:** departemen di `GET /api/dna/employees/:id` (dicantumkan di spek dan diuji); komentar seed di migrasi (diperbaiki).
- **Mungkin salah:** JSDoc (diperbaiki); fallback kartu karyawan (kini `Record` lengkap per status).

Total: Standards 0 pelanggaran keras, 1 judgement aturan 3 (paling berat di sumbu ini), 9 smell. Spec 0 salah implementasi, 6 temuan ringan (paling berat: departemen terbawa ke profil DNA).

**Untuk Andrian (ESCALATE aturan 3):** fitur ini paritas mockup tanpa flag baru, sesuai keputusan user 30 Nov "Tutup sisa + R16 saja"; P-B dan P-D mengambil sikap yang sama. Semua layar tetap di balik gerbang yang ada: `/cc/gap` (submodul `cca`, HR), `/my/contoh-rekomendasi` (`learner.home`), verdict CP-7 (`module.lim` + `lim.reinterview`, khusus HR). Mohon konfirmasi di PR.

## Modern web guidance

Skill `modern-web-guidance:modern-web-guidance` (CLI `search` "disabled button aria-disabled focusable", `retrieve accessibility`).

- **`accessibility`**: tombol "Menunggu penugasan atasan" memakai `aria-disabled="true"` tanpa handler klik, bukan `disabled`, agar tetap di urutan fokus dan pembaca layar mengumumkan alasannya; `UiButton` tidak diubah (atribut diteruskan), tampilan lewat `.cc-btn-wait` ("`aria-disabled="true"` keeps the element focusable so users can land on it and learn it's disabled, but … you must also prevent activation").
- **`accessibility`**: DN-15 kartu tingkat kosong memakai teks tersembunyi visual `.el-sr-only` "Belum ada modul." sehingga tampilan kosong seperti mockup tanpa kehilangan informasi ("The text is included in the DOM but is visually hidden using CSS").
- Breadcrumb baru (Detail gap persyaratan, Contoh rekomendasi) memakai `UiBreadcrumb` bersama (`nav aria-label="Lokasi"`, `aria-current="page"`); tidak ada komponen breadcrumb baru.

## Skill yang dipakai

| Langkah | Skill | Bukti |
| --- | --- | --- |
| 0 | mattpocock-skills:domain-modeling | `CONTEXT.md` 8a314a0 |
| 1 | mattpocock-skills:codebase-design; egm-draft (SKILL.md dibaca) | spek 3aa4351 (seam `retentionOf`/`reinterviewVerdict`, `employeeCard`, `contoh.ts`) |
| 2 | egm-review empat lensa (dijalankan sesi induk) | ringkasan di atas |
| 3 | egm-resolve (SKILL.md dibaca) | spek bagian 13, ac05311 |
| 4 | mattpocock-skills:tdd; modern-web-guidance:modern-web-guidance | tabel TDD; bagian Modern web guidance |
| 5 | egm codebase-details + implementation-readiness (sesi induk); mattpocock-skills:code-review (sub-agen dijalankan sesi induk) | bagian Review diff dan Code review |
| 6 | egm-drift-report (SKILL.md dibaca) | spek bagian 15 |
| 7 | (dokumen ini) | `docs/designs/poc30-pc-pr.md` |
