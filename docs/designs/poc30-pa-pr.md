# PR paket P-A (POC30): A1, A2, A5, A6; A4 ditunda

Branch lokal `poc30/pa` dari `origin/claude/project-thread-scbrmb` (`f9d500b`); digabung sesi induk ke
`claude/project-thread-kbo9sg` (pengecualian konvensi nama `feat/ewi-ELITMEN-xxx` CLAUDE.md: paket tanpa tiket ELITMEN, branch
lokal sesuai brief). Spek: [poc30-pa.md](poc30-pa.md). **Reviewer wajib: Andrian** (CLAUDE.md aturan 7: auth
`core/rbac/roles.js`; kode bersama `stores/session.ts`, `router/index.ts`, `App.vue`).

## Ringkasan
- **A1** Akun supervisor + pimpinan: tombol Atasan kini mengaktifkan `supervisor` (API `ROLE_ORDER` + `viewDefault`), gerbang
  rute web menilai peran aktif tampilan (`rolesFor`), dan layar dipasang ulang saat peran aktif berganti di rute yang sama
  (kunci `RouterView` di `router.afterEach`). Dashboard tim tidak lagi 403; data HR tidak lagi basi di tampilan Atasan. Akses
  tidak diperluas.
- **A2** (E-12) Chip "Pertanyaan n dari N" naik per rangkaian giliran AI, termasuk yang disela di mode suara. Kuota server tetap.
- **A4** (E-05) **Ditunda**: layar check-in milik EliteMentor (R12); satu-satunya layar demo ada di `deploy/dev-worktree/em-sim`
  (dilarang brief). Patch usulan dan keputusan keamanan di spek A4.
- **A5** (E-06) Seed: semua akun karyawan demo punya divisi; dua karyawan Sales/Finance supaya filter divisi HR berisi tiga divisi.
- **A6** (E-11/NFR-02) `/auth/me` serentak dengan `/me/access`; chunk layar diunduh bersamaan dengan akses. Median tiruan
  1,44 → 0,93 detik. Bundel sudah ramping (tanpa perubahan ukuran).

## Bukti

| Gerbang (lokal, head final) | Hasil |
| --- | --- |
| `npm run lint -w apps/api` | 0 galat |
| `npm test -w apps/api` (DB `ewi_pa_test`) | 109 suite, 1279 test: 1278 lulus + 1 timeout 5 s `asisten.test.js` "batas pakai 20 per 10 menit" saat e2e jalan paralel; diulang sendiri 15/15 lulus (juga lulus di baseline) |
| `npm run lint -w apps/web` | 0 galat |
| `npm run build -w apps/web` (type-check + vite) | lulus |
| `npm run e2e -w apps/web` (config lokal port 4274, lihat catatan) | 444 lulus |
| Migrasi | tidak ada migrasi |

Baseline `f9d500b`: API 1271 test (13 gagal hanya karena penjaga nama DB QA malam pada `ewi_test_pa`; DB `ewi_pa_test` dipakai
untuk semua gerbang), e2e 441 di config yang sama.

Catatan e2e: `playwright.config.ts` memakai port 4174 + `reuseExistingServer` di luar CI; port itu dipegang server preview
worktree P-D, jadi `npm run e2e` di worktree lain menguji build P-D. P-A memakai config lokal tak dikomit
(`apps/web/pw-pa.local.config.ts`: sama, port 4274, `reuseExistingServer: false`). Sudah dikabarkan ke sesi induk.

A6 ukuran bundel (vite, gzip): entri JS 49,75 → 50,07 kB; CSS entri 4,58 kB tetap; 111 berkas, total 257,2 → 257,5 kB; chunk
layar terbesar CoreCompetencies 13,96 kB, LearningDelivery 10,57 kB, IvSession 9,99 kB (tetap). Semua layar sudah `import()`.

A6 waktu muat (skrip Playwright di luar repo: build produksi `vite preview`, semua `/api/**` dijawab tiruan setelah 250 ms,
CDP latensi 100 ms 5 Mbps, token di sessionStorage, 7 kali per rute, navigasi → `[data-testid=judul-layar]`, median):

| Rute | Sebelum `f9d500b` | Hanya paralel | Paralel + prefetch (final) |
| --- | --- | --- | --- |
| /dash | 1442 ms | 935 ms | 935 ms |
| /tna | 1423 ms | 1422 ms | 921 ms |
| /dna | 1440 ms | 1417 ms | 934 ms |

Angka tiruan ≠ UAT; **E-11 tetap terbuka** sampai gzip diperiksa dan NFR-02 diukur ulang dari Jakarta.

### Usulan prioritas untuk thread infra (di luar brief P-A, `deploy/`)
1. **Nyalakan kompresi di nginx web** (`deploy/dev-public/nginx.conf`, dipakai `apps/web/Dockerfile`): saat ini tanpa `gzip`
   dan bawaan `nginx:1.27-alpine` mati, jadi entri JS dikirim 132 kB, bukan 50 kB (total chunk 257 kB gzip vs ±800 kB mentah).
   Usulan: `gzip on; gzip_types text/css application/javascript application/json image/svg+xml; gzip_min_length 1024;
   gzip_vary on;` (atau `gzip_static on` dengan berkas `.gz` hasil build). Periksa dulu header `Content-Encoding` di etavm2 lewat
   Cloudflare.
2. Cache aset ber-hash sudah benar (`/assets/` `public, max-age=31536000, immutable`; `index.html` `no-cache`); pertahankan saat
   mengubah konfigurasi.
3. Ukur ulang NFR-02 dari jaringan kantor Jakarta setelah 1.

## Bahaya merge
- `apps/web/src/stores/session.ts`, `router/index.ts`, `App.vue`: kode bersama shell. Paket lain yang mengubah `passesGates`,
  `setView`, atau `App.vue` akan konflik; `Gates.rolesFor` opsional sehingga pemanggil lama tetap jalan.
- `core/rbac/roles.js`: urutan `/me/access.roles` dan `GET /users/:id/roles` berubah (ROLE_ORDER). Test yang membandingkan
  urutan lama alfabetis untuk akun multi-peran akan gagal; tombol Tampilan Admin Tenant + HR kini HR/Admin/Karyawan.
- `scripts/seed-dev.js`: jabatan baru dan akun `sari@`, `andi@`; angka demo HR bertambah 2. Stack demo perlu `seed:dev` ulang.
  Kolom departemen (P-C, migrasi `20261130030100`) belum diisi seed; sesi induk mengisinya setelah gabung.
- `seed-dev.test.js` test A1 memberi `pimpinan` ke `spv@` sementara dan menghapusnya di `finally`; test itu menyalin aturan
  `roleForView` web (dicatat, review diff #10).
- `App.vue` memasang ulang shell saat ganti tampilan (panel Asisten B17 ikut tertutup).

## Review egm

**Spek** (4 lensa, dijalankan sesi induk karena subagent paket tidak punya tool Agent; triase egm-resolve di
[egm/poc30-pa-goldfish_review_report.md](egm/poc30-pa-goldfish_review_report.md)): 3 berat (gerbang rute memakai semua peran:
diperbaiki; pimpinan tak terjangkau lewat tombol: eskalasi ⏳; galat `/auth/me` jadi logout: diperbaiki), 10 sedang, 6 ringan.

**Diff** (egm-codebase-details + egm-implementation-readiness, head `c86a6a2`), triase:

| Temuan | Sumber | Keputusan |
| --- | --- | --- |
| Kunci `RouterView` berubah sebelum pindah rute → layar lama dipasang ulang dengan token baru (GET /dashboard token learner = 403) | codebase #1 (berat), readiness S1 | Perbaiki: kunci di `router.afterEach`; e2e merah `a5f1dff` → hijau `280b20b` |
| Klarifikasi karyawan menghitung pertanyaan ulang (+1) | codebase #2, readiness R2 | Perbaiki spek: ⏳ DITERIMA di A2, klaim dipersempit |
| Kontrak `b2-peran.md` tanpa `viewDefault`/urutan | codebase #3, readiness R6 | Perbaiki: `b2-peran.md` "Menu per peran" |
| Urutan tombol Tampilan admin@ berubah | codebase #4 | Perbaiki spek: efek sengaja, lebih dekat mockup |
| `rolesFor` lewat `activeView` bisa berputar | codebase #5, readiness R5 | Perbaiki: `access.view` langsung (`dd32a75`) |
| Remount mereset panel Asisten | codebase #6 | Catat (Bahaya merge) |
| Upsert jabatan menimpa divisi staging | codebase #7 | Perbaiki: `SET name = EXCLUDED.name` |
| `sari@`/`andi@` konflik tanpa jabatan | codebase #8, spec (c)1 | Perbaiki: `COALESCE` di jalur konflik |
| Test "AI, AI tak disela → 1" | codebase #9, readiness R1 | Perbaiki: e2e `iv-suara.spec.ts` |
| Test seed menyalin `roleForView` | codebase #10 | Catat |
| Kasus tepi role_leader + pimpinan, Admin + HR | readiness R3 | Perbaiki: `roles.test.js` |
| Tautan lintas tampilan ditolak gerbang | readiness R4 | Perbaiki: e2e karakterisasi |
| Angka demo bergeser, departemen P-C | readiness R7, R8 | Catat (Bahaya merge) |

⚠️/⏳ tersisa (spek): pimpinan tak terjangkau lewat tombol tampilan (keputusan Andrian/sesi induk); akun berperan utama
`pimpinan` masuk dengan peran aktif pimpinan (auth, Andrian); chip vs kuota B19 dan pertanyaan ulang; gzip/Cloudflare belum
diperiksa; departemen seed menunggu P-C; `b4Open` (layar LNA P-C) masih memakai semua peran (drift report).

Temuan keamanan untuk Andrian (A4): `custom.session_code` = `courseRef` = `course_code` di klaim LTI yang lewat browser
karyawan, jadi kode check-in tidak rahasia; kode check-in harus nilai terpisah dan tidak dikirim di klaim peluncuran.

## TDD
Setiap perubahan produksi didahului commit test merah:

| Merah | Hijau | Isi |
| --- | --- | --- |
| `0fc24a5` | `9bb1779` | A1 API: unit urutan/`viewDefault`, integrasi Dashboard tim 200 (merah: `pimpinan`); A5 tanpa divisi (merah: 4 akun) |
| `91a83d3` | `3b9499b` | A1 web: tombol Atasan → `{role:'supervisor'}` (merah: `pimpinan`) |
| `b49d641` | `8717fa9` | A2 chip mode suara (merah: "Pertanyaan 1 dari 5" tidak ada) |
| `a80ad80` | `7075f3d` | A1 gerbang peran aktif (merah: masuk `/uji/dash`) |
| `d60d0f4` | `499827b` | A6 `/auth/me` serentak (merah: `false`) |
| (ukur) | `a19bd2f` | A6 prefetch: ukur 1423 → 921 ms (/tna) |
| `caf3026` | `28f2cc7` | A5 tiga divisi di Career & Promotion HR (merah: dengan seed lama) |
| `9be0cca` | `8b99152` | A1 dashboard dimuat ulang HR → Atasan (merah: satu panggilan) |
| `cb11317` | `d80101d` | `describeRoles` mengurutkan sendiri (code-review) |
| `a5f1dff` | `280b20b` | Layar lama tidak dipasang ulang dengan token baru (review diff; merah: `/api/dashboard Bearer tok-learner`) |

Test karakterisasi (hijau sejak ditulis, mengunci perilaku): kasus tepi peran (`roles.test.js`), dua giliran AI tak disela,
tautan lintas tampilan yang ditolak.

## Code review (mattpocock-skills:code-review)
Titik tetap `origin/claude/project-thread-scbrmb`. Dua sub-agent (Standards = `CLAUDE.md` + baseline smell, Spec =
`poc30-pa.md`) dijalankan sesi induk dari prompt verbatim `/home/user/wt-pa-review-prompts/{standards,spec}.md`.

**Standards**: keras: nama branch (pengecualian, lihat atas), aturan 7 (Andrian, dicantumkan). Aturan 3 flag: alasan tanpa flag
ditulis di spek. Smell: (1) `ROLE_ORDER` mengulang `ROLES` → test `ROLE_ORDER` memuat semua peran; (2) `ROLE_ORDER` diekspor →
kini dipakai test; (3) `describeRoles` bergantung urutan masukan → diurutkan sendiri; (4) `rolesFor` menyalin logika
`activeRoles` → `withEmployee` bersama; (5) helper jabatan seed dan tuple posisional → `jobRole()` + objek; (6) mock e2e berulang
→ helper `masukMultiPeran` di `role-switch.spec.ts`; (7) `Gates.rolesFor?` opsional → dicatat (pemanggil lama/test).

**Spec**: (a)1 -pr.md belum ada → file ini; (a)2 klaim hr@/admin@ di daftar CC tanpa test → klaim spek diperjelas (data divisi
diuji lewat "tanpa akun tanpa divisi"); (a)3 `GET /users/:id/roles` tanpa test → ditolak: fungsi sama (`describeRoles`) diuji unit;
(b) scope creep `ROLE_ORDER` diekspor (dipakai test), log seed (sepele); (c)1 COALESCE jalur konflik → diperbaiki; (c)2 pemasangan
ganda saat muat ulang → diperiksa, e2e "muat ulang satu kali" hijau; (c)3 test mode teks → `iv.spec.ts` sudah, plus e2e dua giliran AI.

## Modern web guidance
Dicari di awal pekerjaan web (`npx -y modern-web-guidance@latest search …`: "reduce request waterfall on initial load",
"announce dynamic status count to screen readers", "cache static assets with hashed filenames").
- **`performance`**: urutan permintaan muat awal diperpendek (paralel + prefetch chunk rute) dan aset ber-hash tetap
  `immutable` karena guide meminta "DO use a `CacheFirst` strategy for static, versioned assets"; tanpa service worker, padanannya
  `Cache-Control` immutable yang sudah ada. Preload font tidak ditambahkan: guide "DON'T preload all fonts" dan metrik judul
  tidak menunggu font (font-display swap).
- **`accessibility`**: chip penghitung tidak dijadikan live region; guide menempatkan hitungan pada urgensi "Passive … `off` …
  Live character count", dan log percakapan sudah `aria-live="polite"`. Tombol Tampilan tetap `aria-pressed` (UiSegmented).

## Skill yang dipakai
| Langkah | Skill | Bukti |
| --- | --- | --- |
| 0 Domain | `mattpocock-skills:domain-modeling` (Skill) | glosarium `CONTEXT.md` tidak punya istilah peran/tampilan; istilah dijelaskan di spek, tidak ada istilah baru yang diputuskan sehingga `CONTEXT.md` tidak diubah; ADR tidak perlu (tidak sulit dibalik) |
| 1 Spek | egm-draft (SKILL.md dibaca dan diikuti per bagian; gerbang persetujuan per bagian tidak bisa dijalankan karena subagent tanpa user), `mattpocock-skills:codebase-design` (Skill) | `docs/designs/poc30-pa.md` (`c28702b`), seam `viewDefault` di API, `questionTurnCount` murni |
| 2 Review spek | egm-review empat lensa (zoom-out, comprehension, design, implementation-readiness) dijalankan sesi induk | temuan di laporan triase |
| 3 Triase | egm-resolve (SKILL.md diikuti) | `docs/designs/egm/poc30-pa-goldfish_review_report.md` |
| 4 TDD | `mattpocock-skills:tdd`, `mattpocock-skills:diagnosing-bugs` (A1), `modern-web-guidance:modern-web-guidance` | tabel TDD; diagnosis di spek A1 |
| 5 Review diff | egm-codebase-details + egm-implementation-readiness (sesi induk), `mattpocock-skills:code-review` (Skill; dua sub-agent dijalankan sesi induk) | tabel Review egm dan Code review di atas |
| 6 Drift | egm-drift-report (SKILL.md diikuti) | `docs/designs/egm/poc30-pa-DRIFT_REPORT.md`; `b2-peran.md` diperbarui |
| 7 Badan PR | manual (skill `pr` tidak ada di daftar skill sesi) | file ini |
