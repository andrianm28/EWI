# PR paket P-D (POC 30 Nov): modul LI, LD, Admin Tenant

Branch lokal `poc30/pd` (basis `origin/claude/project-thread-scbrmb` f9d500b), digabung sesi induk ke `claude/project-thread-kbo9sg`. Spek: [poc30-pd.md](poc30-pd.md).

## Ringkasan

- **D1 LI-29 / LI-31** (`b13-li/DraftView.vue`): langkah 1 draf modul menjadi tabel baca mockup (Tipe / Butir KSA (Tool 2) / Tujuan pembelajaran terukur / Asesmen / Status) dengan chip tipe dan chip "Terukur"/"Belum terukur"; tiap baris punya tombol "Ubah" yang membuka `UiDialog`. Langkah 2–3 menjadi kartu baca (judul + chip cakupan + teks) dengan "Ubah" opsional. Dialog hanya mengubah draf di layar; simpan tetap lewat simpan otomatis/penjaga keluar yang ada. Teks kosong ditolak, teks dipangkas, tujuan tanpa angka = peringatan (boleh diterapkan, kirim ke SME terkunci), "Ubah"/"Terapkan" nonaktif selama simpan berjalan. Perilaku sengaja: navigasi keluar menutup dialog sunting lebih dulu, jadi teks yang belum diterapkan hilang walau pengguna lalu memilih "Tetap di sini". Bentuk objektif `{ kind, item, text, assessment }` dan fallback string B1 tetap.
- **D2 LD-4** (`ld/domain.js`): jenis saran `invite`/`confirm` dan empat label sudah tergabung lewat C6c. Sisa yang ditutup: saran pesan HR (pengingat, ajakan, konfirmasi) tidak disarankan selama 24 jam setelah pesan HR terakhir untuk pelatihan itu (jendela dan operator batas sama dengan 409 `REMINDER_RECENT`, satu konstanta `HR_MESSAGE_GAP_MS`). Tanpa migrasi, tanpa flag (aksi yang disembunyikan pasti ditolak endpoint).
- **D2 LD-10** (`b14-ld/tanggal.ts`, `OfflinePanel.vue`): form tambah pelatihan offline memakai input teks berlabel dengan placeholder mockup "Tanggal, mis. 20 Jan 2027" dan parser ketat `D Bulan YYYY` (nama bulan Indonesia) atau ISO dua digit, tahun 1000–9999; format angka 01/02/2027 ditolak karena ambigu; API tetap menerima ISO.
- **D3 Admin Tenant**: JOB-1 kalimat "Saat ini baru {jabatan} yang tersedia." (urut, `Intl.ListFormat`, maks. tiga nama); CFG-1 baris berkas di kotak berbingkai radius 12 + ikon `table_chart`/`upload_file` + chip kanan; CFG-3 formulir impor di lipatan `<details>` "Impor berkas" (nama aksesibel per kartu, alur impor bertahan saat ditutup); CFG-4 chip sukses "N key result", "N belum tercapai" pindah ke teks.
- Dokumen: `CONTEXT.md` (4 istilah), `b14-learning-delivery.md` §4.1 dan §4.9, catatan silang C6c, delapan baris gap jadi **Ditutup**.

## Bukti

| Gerbang | Hasil |
| --- | --- |
| `npm run lint -w apps/api` | lulus (0) |
| Migrasi naik-turun-naik | tidak relevan: tidak ada migrasi baru (migrasi yang ada dinaikkan ke `ewi_test_pd` untuk test) |
| `npm test -w apps/api` (`ewi_test_pd`, head akhir) | 1261 lulus, 13 gagal: semuanya `qa-malam*.test.js` yang menolak nama database tanpa akhiran `_test`/`_qa` ("QA malam ditolak: database tersambung "ewi_test_pd" harus berakhiran _qa atau _test"). Dua suite itu dijalankan ulang di `ewi_pd_test`: 21/21 lulus. Tidak terkait diff |
| `npm run lint -w apps/web` | lulus (0) |
| `npm run build -w apps/web` (type-check + vite) | lulus |
| `npm run e2e -w apps/web` (config lokal tak dikomit: port 4574, `reuseExistingServer: false`, `--trace off`; build `VITE_UI_KIT=1` seperti config repo) | 445 lulus (head akhir) |

## Bahaya merge

- `DraftView.vue` memakai `UiDataTable` dan `UiDialog` dengan prop yang ada; bila P-B mengubah API komponen itu, konflik ada di template DraftView.
- `DraftView.vue` juga memuat `UiBreadcrumb` (P-B mengubah breadcrumb LI): baris breadcrumb tidak disentuh paket ini, jadi konflik baris tidak diharapkan.
- `OfflinePanel.vue` hanya baris form tambah; chip status dan kepala halaman LD (P-B) tidak disentuh.
- `ConfigView.vue`/`JobsView.vue`: P-B (UiSwitch, Tenant) dan P-C tidak menyentuh berkas ini menurut daftar paket.
- `li.spec.ts`: banyak test lama sekarang memakai helper `ubah()`; paket lain yang menambah test draf dengan `getByLabel('Tujuan terukur 1').fill` perlu helper itu.
- Perilaku API: `GET /api/ld/dashboard` mengirim lebih sedikit `actions` setelah pesan HR, tanpa flag (alasan di spek §4: aksi yang disembunyikan pasti ditolak 409). **Mohon konfirmasi Andrian** bahwa ini tidak butuh flag (temuan code-review Standards).
- Kotak `.mod` kini punya salinan lokal lagi (`.li-mod`, `.adm__file`); kandidat kelas bersama untuk P-B (spek §9).

## Review egm

- **Review spek** (egm-comprehension, egm-zoom-out, egm-design, egm-implementation-readiness; dijalankan sesi induk sebagai subagent ikan mas, karena subagent paket tidak punya tool Agent). Satu temuan Berat (comprehension #1: arti LD-4 berubah tanpa penjelasan) → diperbaiki: spek menjelaskan isi asli LD-4 sudah tergabung lewat C6c dan sisanya = penyaring 24 jam. Temuan Sedang utama dan keputusannya: per-baris "Ubah" dipertahankan (instruksi paket + PK-4, alternatif satu tombol per langkah ditolak); parser dipersempit (format angka dan bulan Inggris dibuang); CFG-3 memakai `<details>`; dialog nonaktif saat busy dan ditutup saat keluar; teks kosong ditolak; penjelasan "bisa dikirim lagi" di dasbor ditunda. Rincian: spek §10.
- **Review diff** (egm-codebase-details, egm-implementation-readiness; sesi induk, head e953567). Tidak ada Berat. Diperbaiki: batas 24 jam saran vs klaim SQL disamakan (`<=`), peringatan terukur jadi petunjuk (bukan `aria-invalid`), test kasus tepi (dialog asesmen, body PUT, kirim ke SME terkunci, tanggal kosong, chip 0, lipatan), pangkas teks, nama lipatan berbeda, nama berkas panjang terbungkus, parser tahun/ISO/titik. Ditolak: fallback `Intl.ListFormat` (Baseline luas). Ditunda: aturan terukur web menyalin server. Rincian: spek §11.
- **Asumsi tersisa** ⏳: saran muncul lagi setelah 24 jam walau peserta sudah menanggapi; saran disembunyikan tanpa teks penjelas; jam Node vs `now()` DB di batas 24 jam; form "Ubah data pelatihan" tetap `type=date`; P-B dapat mengubah `UiDataTable`/`UiDialog`. Tidak ada ⚠️ yang tersisa.

## TDD

(mattpocock-skills:tdd; seam = §6 spek) Setiap irisan: commit test merah lalu commit hijau.

| Irisan | Merah | Hijau |
| --- | --- | --- |
| LD-4 unit `buildInsights` | cea27c2 (1 gagal) | 5615c44 |
| LD-4 integrasi dasbor | 6f2973e (gagal saat implementasi di-stash) | 5615c44 |
| LD-10 `parseTanggal` | c7ca05a (modul tidak ada) | d2be38e |
| LD-10 form offline | 755f0c7 (`type` bukan `text`) | 85e4a1e |
| LI-29/31 tabel, kartu, dialog | 38678a8 (13 gagal) | 0b444b3 |
| Admin JOB-1, CFG-1/3/4 | aaa6acf (2 gagal) | 7ba19f8 |
| Triase: parser dipersempit | abca593 | 787d840 |
| Bug ditemukan test: kunci bawaan objek (`20 constructor 2027` → "2027-function…") | 40424fc | 787d840 |
| Triase: dialog kosong/busy/keluar | 1e6d6ff (2 gagal) | 006e882 |
| Triase: JOB-1 urut/batas/nol | 184e2fa (1 gagal) | 7ba19f8 |
| Code-review Spec: parser ISO/titik/tahun | 59fcd26 (1 gagal) | 5302ee7 |
| Review diff: batas tepat 24 jam | ccad053 (1 gagal) | de0116e |
| Review diff: kasus tepi web | 6572323 (2 gagal) | 326eb1f |
| Refactor (code-review Standards, tanpa ubah perilaku) | test tetap hijau (jest LD 42/42, e2e LI/LD/admin 46/46) | c26057a |

## Code review (mattpocock-skills:code-review)

Titik tetap `origin/claude/project-thread-scbrmb` (f9d500b). Skill dipanggil di subagent paket (langkah 1–3: titik tetap, spek `poc30-pd.md`, standar `CLAUDE.md` + smell baseline); langkah 4 (dua sub-agent paralel) dijalankan sesi induk dengan prompt verbatim dari skill.

**Standards**: tidak ada pelanggaran keras (test-first, tenant, flag, bahasa). Smell (penilaian): Repeated Switches di DraftView → peta `EDIT` (diperbaiki); Mysterious Name `REMINDER_GAP_MS`/`push`/`empty` → `HR_MESSAGE_GAP_MS`/`suggest`/`submittedEmpty` (diperbaiki); duplikasi aturan 24 jam domain vs SQL → operator disamakan (diperbaiki, tetap dua tempat: dicatat); CSS `.mod` ganda → utang P-B; dua jam di `buildInsights` → satu `now` (diperbaiki); `startsOn!` dan angka 3 → guard + `MAX_NAMES` (diperbaiki); fungsi murni diuji lewat Playwright → diterima (web tanpa vitest); `ES2021.Intl` di tsconfig → ditolak (tsconfig bersama). Perubahan perilaku API tanpa flag → minta konfirmasi Andrian.

**Spec**: (a) checklist §7 belum dicentang, `-pr.md` belum ada, test "Terapkan nonaktif saat busy" tidak ada → dua pertama diperbaiki, ketiga ditolak (tidak bisa dicapai lewat UI, spek §11). (b) parser lebih longgar dari spek (ISO satu digit, titik setelah nama lengkap) → diperketat. (c) tahun < 1000 lolos web lalu 400 di API → ditolak di web. Selebihnya sesuai.

Ringkas: Standards 8 penilaian, terburuk Repeated Switches (diperbaiki); Spec 4 temuan, terburuk tahun < 1000 (diperbaiki).

## Modern web guidance

- **`accessibility`**: label "Tanggal" tetap terlihat dan placeholder hanya berisi contoh, karena "Only use placeholders to provide brief hints, such as an example of an appropriate input"; `input type=date` tidak bisa menampilkan contoh itu, jadi LD-10 memakai input teks + parser.
- **`accessibility`**: tombol "Ubah" bernama aksesibel "Ubah tujuan {n}" / "Ubah sesi {n}" / "Ubah asesmen {judul}" sehingga teks tampak tetap di awal nama ("Any visible text used to label a control must be included exactly as written in the control's accessible name").
- **`dialog`**: sunting memakai `UiDialog` (dialog bawaan `showModal`) tanpa kode pengembali fokus; test memastikan fokus kembali ke tombol "Ubah" ("DON'T write code to return focus on close. The browser returns it to the invoker.").
- **`icons`**: ikon CFG-1 dekoratif lewat `UiIcon` yang sudah `aria-hidden="true"`, teks baris memberi nama ("Mark decorative SVGs with `aria-hidden="true"`").
- **`accessibility`**: CFG-3 memakai `<details>`/`<summary>` bawaan alih-alih tombol + `aria-expanded` buatan; dua lipatan diberi nama aksesibel berbeda lewat teks sr-only setelah teks tampak ("Do include a control's visible text in its accessible name").
- **`accessible-error-announcement`**: `aria-invalid` hanya untuk galat nyata (teks kosong setelah Terapkan, tanggal tidak dikenali saat Tambahkan); tujuan tanpa angka menjadi petunjuk karena tetap boleh diterapkan ("This attribute should only be applied and set to true when the error message is present", panduan `accessibility`).

## Skill yang dipakai

| Langkah | Skill | Bukti |
| --- | --- | --- |
| 0 Pahami domain | mattpocock-skills:domain-modeling | `CONTEXT.md` bagian "Learning Intervention dan Learning Delivery" (54bd53e); tidak ada ADR baru (tidak ada keputusan yang sulit dibalik) |
| 1 Spek | egm-draft (dibaca dan diikuti tanpa gerbang interaktif, subagent tanpa user), mattpocock-skills:codebase-design | `docs/designs/poc30-pd.md` (ef1abff) |
| 2 Review spek | egm-review: empat lensa egm-comprehension, egm-zoom-out, egm-design, egm-implementation-readiness dijalankan sesi induk sebagai subagent (subagent paket tidak punya tool Agent) | temuan di spek §10 |
| 3 Triase | egm-resolve | spek §10 (5e64083) |
| 4 Bangun | mattpocock-skills:tdd, modern-web-guidance:modern-web-guidance (`search` + `retrieve` accessibility, dialog, icons, accessible-error-announcement, capture-location-agnostic-data) | tabel TDD di atas; bagian Modern web guidance |
| 5 Review diff | egm-codebase-details + egm-implementation-readiness (sesi induk), mattpocock-skills:code-review (dipanggil di paket; sub-agent oleh sesi induk), egm-resolve untuk triase | spek §11; commit 59fcd26–326eb1f |
| 6 Drift | egm-drift-report (diikuti untuk spek paket sendiri; hasil dicatat di sini, bukan berkas laporan terpisah) | Drift yang ditemukan dan sudah disamakan di spek: penyaring `<` → `<=` dan nama `HR_MESSAGE_GAP_MS`; parser ketat; peringatan terukur = petunjuk; peta `EDIT`; sr-only lipatan; `overflow-wrap`; tipe lokal `Intl.ListFormat`; checklist §7. Sesudah pembaruan: No drift detected |
| 7 Badan PR | manual (skill `pr` tidak ada di daftar skill sesi ini) | berkas ini |
