# PR POC30 P-B: komponen bersama dan shell

Branch `poc30/pb` → `claude/project-thread-scbrmb` (basis f9d500b). Spek: [poc30-pb.md](poc30-pb.md). Status tiket tetap di Asana.

## Ringkasan

| Tiket | Isi | Status |
| --- | --- | --- |
| B1 X-3 | `UiBreadcrumb` "Learning Impact Measurement" di atas H1 LIM (layar lain sudah sejak P3; komponen tidak diubah) | Selesai |
| B2 X-2 | Status LIM (kekuatan bukti, antrean wawancara ulang, hasil) jadi `UiChip` terisi; nada dari mockup. `UiStatus` global tetap (R3) | Selesai |
| B3 X-4 | "Rencana" (bila >1) dan "Tanggal wawancara ulang" LIM memakai `UiField` | Selesai |
| B4 T3 | `UiChatBubble` (`.msg`) dan `UiChoiceGroup` (`.acs/.ac`) di `ui/`, dipakai Core Competencies dan wawancara ulang LIM | Selesai; `screens/b6-iv` tetap versi lokal sampai P-A digabung |
| B5 IN-8 | `UiMenu` bersama (APG menu button, popover); chip status INA membuka menu status berikut yang sah | Selesai |
| B6 TEN-4/TEN-3 | `UiSwitch` (`role="switch"`); dua kartu di bawah tabel Tenant (Modul untuk {tenant}, Buat tenant baru); C8 dan R8-1 dipertahankan | Selesai |
| B7 D4 | Kartu status modul dashboard seragam: batang LNA dari pegawai dianalisis, modul lain ruang kosong, kalimat metrik jujur, chip tanpa ikon | Selesai |
| B8 LG-01 | Badge SSO perusahaan sebagai keterangan, bukan tombol (PD-10 B): tiga keadaan | Selesai |

Juga: komponen baru di `/ui-kit`, istilah "Akses awal" di `CONTEXT.md`, B0 §4 dan §7 diperbarui, baris gap X-2, X-3, X-4, T3, IN-8, TEN-3, TEN-4, D4 dan LG-01 ditandai **Ditutup** di `paritas-mockup/gaps-*.md`. PR #69 (NFR-01 ponsel) digabung lebih dulu sebagai 0ed75be (fast-forward).

Tidak ada migrasi, endpoint, atau flag baru. Tidak ada perubahan `apps/api`.

## Bukti

Head akhir: lihat `git log -1 poc30/pb`. Semua gerbang dijalankan ulang di head akhir, setelah semua perbaikan review dikomit.

| Gerbang | Hasil |
| --- | --- |
| `npm run lint -w apps/web` | bersih |
| `npm run build -w apps/web` (vue-tsc + vite) | berhasil |
| e2e Playwright (semua spec, config lokal port 4194, `--trace off`) | **457 passed**, 0 gagal (basis sebelum paket: 438) |
| `nfr-ponsel.spec.ts` | hijau (bagian dari 457) |
| `npm run lint -w apps/api` | bersih |
| `npm test -w apps/api` di `ewi_pb_test` | **1271/1271**, 109 suite |
| `npm test -w apps/api` di `ewi_test_pb` (basis data dari brief) | 1255/1271: 16 gagal tanpa kaitan dengan diff. Pengaman QA malam menolak nama basis data yang tidak berakhiran `_test`/`_qa` (qa-malam, qa-malam-cli), plus timeout 5 detik saat beban (asisten, unit imports). Karena itu suite diulang di `ewi_pb_test` |

Snapshot yang berubah hanya `ui-kit-terang/gelap.png` (bagian Sakelar dan menu, Gelembung chat dan pilihan jawaban) dan `dashboard-hr-terang/gelap.png` (kartu modul). Snapshot lain tidak berubah (`git diff --stat` di `e2e/__snapshots__`).

E2E memakai config lokal yang tidak dikomit (`apps/web/pw.pb.config.ts`, port 4194, `reuseExistingServer: false`) karena port 4174 dipakai worktree paket lain.

## Bahaya merge

- **Paket paralel.** `screens/b6-iv/*` dan `iv.css` tidak disentuh (milik P-A). `UiChoiceGroup.vue` memuat satu aturan `.el-acs + .iv-answer`: bila P-A mengganti nama `.iv-answer`, jarak di CC/LIM bergeser 8px. P-D menghindari breadcrumb dan chip status LD; paket ini tidak menyentuh LD, DraftView, atau Admin.
- **`UiDataTable` INTERACTIVE** kini mencakup `[role="menu"], [popover]`: klik di dalam popover pada baris tidak memilih/membuka baris. Pemakai lain tidak terpengaruh kecuali menaruh popover di baris.
- **Token baru** `--el-thumb`, `--el-shadow-sm` di `style.css` (terang dan gelap).
- **Aturan 3 CLAUDE.md (flag).** Kartu Tenant, kartu modul dashboard, dan keterangan SSO tidak ditaruh di balik flag: ini paritas tata letak mockup, bukan fitur baru (spek §4). **Perlu persetujuan Andrian.**
- **Aturan 7 CLAUDE.md.** Kode bersama `src/ui/*` dan `style.css` berubah → **Andrian reviewer wajib.**
- Hanya Chromium yang diuji otomatis. Popover + `popovertarget` Baseline 2025; anchor positioning punya cadangan JS (posisi `fixed`, menu ditutup saat halaman digulir).
- Tombol SSO saat flag organisasi menyala masih memanggil stub (B1, di luar paket).

## Review egm

Sesi subagent ini tidak punya tool Agent; sesi induk menjalankan subagent review.

1. **Review spek** (4 lensa: zoom-out, comprehension, design, implementation-readiness) atas f6f6ae2. Triase di spek §9, spek direvisi di e098881. Temuan berat yang mengubah kode: token permintaan sakelar tenant (test merah f99d5ef), `popovertarget` sebagai jalur utama, INTERACTIVE di `UiDataTable`.
2. **Review diff** (implementation-readiness, codebase-details) atas 1a0d873, lalu bagian yang berubah. Triase di spek §9 "Review diff". Temuan berat: `disabled` menjatuhkan fokus selama simpan → `pending` (`aria-disabled`), test merah 7e99b2c; worktree berubah saat review → dikomit, gerbang diulang. Sedang/ringan yang diperbaiki: kontrak §3.5/§3.6 dan B0, jalur galat `PUT`, test `UiField` Rencana, `inheritAttrs`, Tab menutup menu, galat status INA terpisah, fallback metrik, live region tenant, kalimat SSO, font pemicu chip, `ul` kosong, permintaan SSO ganda, kunci `v-for`. Yang dicatat ⏳ (spek §7): klik ulang tenant saat `PUT`, galat aksi INA lain, `align-self` gelembung, aturan 3 dan 7.
3. **Drift** (egm-drift-report): spek §8; semua perbedaan sudah dikoreksi di spek atau dicatat.

## TDD

Setiap tiket: test merah dikomit dulu, lalu hijau.

| Tiket | Merah | Hijau |
| --- | --- | --- |
| B6 | d16ac11, f99d5ef (race tenant) | 709a919 |
| B5 | ff5625e | 62fe558 |
| B1–B4 | 98fec52 | eda6025 |
| B4 ui-kit | 9507466 | e403037 |
| B7 | f6319a3 | 8dd7501 |
| B8 | 5171a99 (test "API gagal" sudah hijau: penjaga keadaan unknown) | 0a00248 |
| Fokus selama simpan | 7e99b2c, 9248fa0 (tunggu fokus butir; tetap merah di kode lama) | 7c85226 |
| Review diff | 964f1bd | e59542b |

Penjaga yang hijau sejak awal (dicatat di commit): LIM dua rencana `UiField`, gaya gelembung `me`, urut Status INA memegang fokus. 51de3da menyesuaikan `demo-alur.spec.ts` ke kartu modul TEN-3/TEN-4 (ditemukan di run e2e penuh). 856f607 adalah refactor review standar dengan test hijau sebelum dan sesudah.

## Code review (mattpocock-skills:code-review)

Fixed point `origin/claude/project-thread-scbrmb` (f9d500b). Skill dipanggil dari sesi ini; dua sub-agent paralelnya (Standards, Spec) dijalankan sesi induk karena sesi ini tidak punya tool Agent.

- **Standards**: 2 keras (warna mentah kenop sakelar, bayangan menu → token), 3 penilaian (B0 §7 ikon status → diubah; aturan 3 flag dan aturan 7 reviewer → dicatat di atas), smell (gaya disalin dari iv.css → ⏳ P-A; aturan saudara ganda → satu tempat; kelas chip bocor lewat `trigger-class` → prop `chip`; `moduleMetric` closure → parameter; union `SsoState` → tipe; sembunyi visual `AppTopBar` → ditolak, hanya di media query dan berasal dari PR #69).
- **Spec**: B1–B8 cocok. Kurang: dokumen PR, §8, centang §6, rujukan berkas test → diperbaiki. Di luar spek: token SSO, fokus pointermove, hover pilihan → diterima dan dicatat. Salah: margin §3.4 → satu aturan + spek; `disabled` menjatuhkan fokus → `pending`; baris B0 UiMenu soal Tab → diperbaiki.

Triase lengkap ada di spek §9.

## Modern web guidance

- **`menu`**: `UiMenu` menaruh popover `popover="auto"` langsung setelah pemicu dan memindah fokus ke butir di event `toggle`, hanya untuk pembukaan lewat papan ketik (`event.detail === 0` atau ArrowDown), sehingga klik penunjuk tidak memindah fokus ("Place each popover immediately after its trigger"; "Move focus in the `toggle` event instead"). Pemicu memakai `popovertarget` dan peran menu/menuitem eksplisit dengan skrip panah, karena `focusgroup` hanya Chrome 150 ("Without invokers, `command="toggle-popover"` does nothing. Use `popovertarget` instead"). `anchor-name`/`position-anchor` unik per instans, ditambah posisi cadangan JS.
- **`switch`**: `UiSwitch` adalah `<button role="switch" aria-checked>`, bukan `<input type="checkbox" switch>`, karena atribut `switch` hanya didukung Safari ("Supported by: Safari 17.4") dan tiket meminta peran switch tanpa polyfill. Transisi kenop hanya di bawah `prefers-reduced-motion: no-preference`.
- **`accessibility`**: kontrol yang sedang menyimpan memakai `aria-disabled` dan tetap bisa difokus, bukan `disabled`; ikon keterangan SSO dan spacer batang dashboard `aria-hidden`; tidak ada elemen terfokus yang disembunyikan ("If an element can receive keyboard focus, it must not be hidden via `aria-hidden="true"`").
- **`breadcrumbs`**: dibaca untuk B1; `UiBreadcrumb` yang ada sudah `nav` + `ol` + `aria-current`, jadi tidak diubah.

## Skill yang dipakai

- Langkah 0, konteks dan istilah: `mattpocock-skills:domain-modeling`. Bukti: entri "Akses awal" di `CONTEXT.md` (f6f6ae2).
- Langkah 1, desain: `mattpocock-skills:codebase-design` (antarmuka sempit `UiMenu`/`UiSwitch`/`UiChoiceGroup`/`UiChatBubble`, spek §3) dan `modern-web-guidance` (`menu`, `switch`, `accessibility`, `breadcrumbs`). Bukti: spek §3.4–3.6 dan komentar di komponen.
- Langkah 2, spek: egm (format spek, dibaca dari SKILL.md). Bukti: `docs/designs/poc30-pb.md` (f6f6ae2).
- Langkah 3, review spek: egm `zoom-out`, `comprehension`, `design`, `implementation-readiness` (dijalankan sesi induk) dan triase `egm-resolve`. Bukti: spek §9, e098881.
- Langkah 4, implementasi: `mattpocock-skills:tdd`. Bukti: pasangan commit merah/hijau di tabel TDD.
- Langkah 5, review kode: `mattpocock-skills:code-review` (sub-agent dijalankan sesi induk) dan egm `implementation-readiness` + `codebase-details` atas diff. Bukti: spek §9 "Review diff", 7c85226, 856f607, e59542b.
- Langkah 6, drift: `egm-drift-report` (dibaca dari SKILL.md). Bukti: spek §8.
- Langkah 7, dokumen PR: berkas ini.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01Pev7irUXsmBJXK5FidhSWf
