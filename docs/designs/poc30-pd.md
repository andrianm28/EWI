# POC 30 Nov · Paket P-D: modul LI, LD, Admin Tenant

Status: final sesudah review spek (§10), review diff dan code-review (§11), dan cek drift (langkah 6). Basis `origin/claude/project-thread-scbrmb` (f9d500b). Branch lokal `poc30/pd`.

Sumber: `daftar-sisa.md` paket P-D (D1–D3, di folder proyek `elgos-eksekusi/poc-selesai-30nov/`), baris gap di `docs/designs/paritas-mockup/gaps-modul.md` (LI-29, LI-31, LD-4, LD-10) dan `gaps-peran.md` (JOB-1, CFG-1, CFG-3, CFG-4), spek induk `b13-learning-intervention.md`, `b14-learning-delivery.md`, `b11-admin-tenant.md`, `demo-25nov-aksi-mockup.md` (gap C6c), mockup final `Main.dc.html` (layar `lidev` baris 836–888 dan data 2071–2094, `ld` offline 975–990 dan saran tindakan `ACT0` 1486–1487, `cfg` 1188–1195, `jobs` 1177–1185).

## 0. Rujukan singkat

| Kode | Arti | Sumber |
| --- | --- | --- |
| Aturan 11 / langkah 0–7 | Alur kerja egm per paket (spek → review spek → triase → TDD → review diff → drift → badan PR) | brief bangun penuh 19 Nov, folder proyek |
| Aturan brief "paritas tanpa flag" | Perubahan copy/tata letak paritas mockup tidak butuh flag | `brief-paket.md` (30 Nov), bagian Aturan arsitektur |
| K-P6-5 | Draf disimpan otomatis saat pindah langkah dan keluar layar, tanpa dialog | komentar `DraftView.vue` di atas `go()` |
| CD-1 (P9) | Keluar/sesi habis tidak menahan navigasi; simpan gagal menawarkan "Tinggalkan tanpa menyimpan?" | komentar `DraftView.vue` di atas `onBeforeRouteLeave` |
| Gap B1 (fallback string) | Draf seed lama menyimpan tujuan sebagai teks; `normalizeDraft` di `b13-li/api.ts` mengubahnya ke objek `{ kind, item, text, assessment }` | `b13-li/api.ts` |
| PK-4 | Rekomendasi gap LI-29: sunting lewat tombol "Ubah" per baris | `gaps-modul.md` baris LI-29 |
| P8 R2 | `UiDialog` untuk formulir sekunder (dialog bawaan, `showModal`) | komentar `ui/UiDialog.vue` |
| C6c | Saran "Kirim ajakan"/"Minta konfirmasi" + jenis pesan pada pengingat (sudah tergabung) | `demo-25nov-aksi-mockup.md` §C6c |
| modern-web-guidance | Skill Google `modern-web-guidance` (versi skill 2026_10_12), panduan `accessibility`, `dialog`, `icons` diambil lewat `npx modern-web-guidance@latest retrieve` pada 30 Nov | dicatat di `poc30-pd-pr.md` |

Padanan kosakata mockup → komponen ELGOS: `note` → `UiNote` (info), `note g` → `UiNote tone="success"`, `note w` → `UiNote tone="warning"`, chip `c-tr` → `UiChip tone="training"`, `c-no` → `tone="improvement"`, `c-rv` → `tone="review"`, `c-ok` → `tone="success"`, `c-n` → `UiChip` tanpa tone, `.mod` → kotak berbingkai lokal layar (border 1px `--el-outline-variant`, radius 12), `.tblwrap` + `.row` → `UiDataTable`, `ms` (ikon) → `UiIcon`.

## 1. Masalah dan tujuan

Masalah: delapan baris gap paritas mockup masih Terbuka/Sebagian setelah demo 25 Nov. Semuanya di tiga area milik paket ini dan tidak disentuh paket lain (P-A bug/seed, P-B komponen `ui/` dan kepala halaman, P-C LNA).

Tujuan:
1. **D1 LI-29** Langkah 1 draf modul tampil sebagai tabel baca seperti mockup, termasuk dua catatan di atasnya (tujuan umum DACUM = `UiNote` info, hitungan terukur = `UiNote` success, atau warning bila ada yang belum terukur; keduanya sudah ada dan tidak diubah). Penyuntingan per baris lewat tombol "Ubah" yang membuka dialog. **LI-31** Langkah 2 dan 3 tampil sebagai kartu baca (`.mod`), sunting opsional lewat "Ubah" yang sama.
2. **D2 LD-4.** Isi asli LD-4 (API mengirim jenis saran `invite` "Kirim ajakan" dan `confirm` "Minta konfirmasi", web memetakan empat label) **sudah dikerjakan di C6c** (`demo-25nov-aksi-mockup.md` §C6c; `ACTION_LABEL` di `b14-ld/labels.ts`, `buildInsights` di `ld/domain.js`); status "Terbuka (24 Nov)" di `gaps-modul.md` usang. Yang tersisa dibanding mockup `ACT0` a3/a4: di mockup saran yang sudah dijalankan berganti status "terkirim" dan tidak ditawarkan lagi, sedangkan di ELGOS saran yang sama muncul lagi setelah halaman dimuat ulang dan tombolnya hanya menghasilkan 409 `REMINDER_RECENT`. Perbaikan kecil yang dikerjakan: **saran pesan HR (pengingat, ajakan, konfirmasi) tidak disarankan selama 24 jam setelah pesan HR terakhir untuk pelatihan itu**, sama dengan jendela yang sudah ditolak endpoint pengiriman. Tafsiran ini mengikuti instruksi sesi induk ("pelatihan yang belum diajak / belum dikonfirmasi").
3. **D2 LD-10** Field tanggal di form tambah pelatihan offline menjadi input teks dengan placeholder mockup "Tanggal, mis. 20 Jan 2027" dan parser tanggal Indonesia.
4. **D3** JOB-1 kalimat dinamis jabatan berkamus; CFG-1 baris berkas dalam kotak berbingkai + ikon + chip kanan; CFG-3 formulir impor dilipat di balik "Impor berkas"; CFG-4 chip sukses "N key result", info belum tercapai pindah ke teks.

Bukan tujuan: kepala halaman/breadcrumb dan chip status LD (P-B), komponen `ui/` baru, kelas `.mod` bersama (utang untuk P-B, §9), migrasi, flag baru, form "Ubah data pelatihan" offline (tidak ada di mockup, tetap `type=date`, §9).

## 2. Baris mockup yang dicakup

| Gap | Mockup | Sebelum | Target |
| --- | --- | --- | --- |
| LI-29 | `note` tujuan umum, `note g` hitungan, tabel `Tipe / Butir KSA (Tool 2) / Tujuan pembelajaran terukur / Asesmen / Status`, chip tipe, chip `c-ok` "Terukur" (statis di mockup) | catatan + daftar textarea | `UiDataTable` lima kolom; sel Status berisi chip "Terukur" (success) atau "Belum terukur" (review, keputusan §3.1) dan tombol "Ubah" bila draf bisa disunting |
| LI-31 | Kartu `.mod`: judul + chip kanan + teks muted | judul + chip + textarea | kartu baca; "Ubah" membuka dialog |
| LD-4 | `ACT0` a3 "Kirim ajakan", a4 "Minta konfirmasi"; saran yang sudah dijalankan tidak ditawarkan lagi | label dan aksi sudah ada (C6c); saran muncul lagi setelah dikirim | saran pesan HR tidak disarankan 24 jam setelah pesan HR terakhir |
| LD-10 | `<input placeholder="Tanggal, mis. 20 Jan 2027">` | `input type=date` | input teks berlabel + placeholder mockup + parser |
| JOB-1 | "Saat ini baru Engineer Service Delivery yang tersedia." | tidak ada | kalimat dinamis dari jabatan berkamus tersedia |
| CFG-1 | `.mod` + ikon `table_chart`/`upload_file` + nama berkas + chip kanan | daftar bergaris | kotak berbingkai radius 12 + `UiIcon` |
| CFG-3 | kartu tanpa formulir | formulir selalu terbuka | formulir di dalam lipatan "Impor berkas" |
| CFG-4 | chip `c-ok` "3 key result" | chip "3 target · 2 belum tercapai" | chip success "{records} key result"; "{missed} belum tercapai" di teks muted |

## 3. Rencana teknis

### 3.1 D1 DraftView (LI-29, LI-31)
- Kontrak: dialog hanya mengubah salinan teks; "Terapkan" menulis ke `draft.objectives[i].text` / `sessions[i].detail` / `assessments[i].detail`. Simpan ke server tetap lewat jalur yang ada (simpan otomatis K-P6-5, penjaga keluar CD-1, menu "Kelola draf"). Lokasi: satu keadaan `editing`, satu peta `EDIT` per jenis (judul, label, baca, tulis), dan satu `UiDialog` di `DraftView.vue`.
- Nama (n mulai 1; {judul} = judul asesmen, satu per tipe K/S/A karena `generateDraft` di `li/design.js` membuat paling banyak satu asesmen per tipe): tombol tampak "Ubah" dengan nama aksesibel "Ubah tujuan {n}" / "Ubah sesi {n}" / "Ubah asesmen {judul}" (label-in-name); judul dialog "Ubah tujuan terukur {n}" / "Ubah isi sesi {n}" / "Ubah instrumen {judul}"; label textarea sama dengan label lama ("Tujuan terukur {n}", "Isi sesi {n}", "Instrumen dan kriteria lulus {judul}").
- Validasi: teks kosong ditolak setelah "Terapkan" (galat field "Isi teks lebih dulu" dengan `aria-invalid`, dialog tetap terbuka; server juga menolak draf kosong saat diajukan, `li/design.js` `validateDraft`). Teks yang diterapkan dipangkas spasinya. Tujuan tanpa angka **boleh diterapkan**: peringatan "Belum terukur. Tambahkan kriteria ukur berupa angka." tampil sebagai petunjuk field (tanpa `aria-invalid`), baris tabel menjadi "Belum terukur", catatan hitungan menjadi warning, dan "Kirim ke SME untuk tinjauan" terkunci (`vague > 0`, sudah ada). Aturan terukur web (`/\d/`) menyalin `isMeasurable` server (`li/design.js`); utang kecil.
- "Ubah" dan "Terapkan" nonaktif selama tindakan berjalan (`busy`), supaya hasil PUT yang sedang berjalan tidak menimpa suntingan dialog. Teks yang belum diterapkan dibuang saat dialog ditutup (Batal, Esc, Tutup) dan saat navigasi keluar (`onBeforeRouteLeave` menutup dialog sunting lebih dulu).
- `UiDialog` (dialog bawaan) mengurung fokus, Esc menutup, fokus kembali ke tombol "Ubah" (modern-web-guidance `dialog`: "DON'T write code to return focus on close. The browser returns it to the invoker.").
- Tabel: `UiDataTable` caption tersembunyi "Tujuan pembelajaran terukur", baris = objective + indeks (`rowKey` indeks). Chip tipe K `training`, S `improvement`, A `review` (padanan `c-tr`/`c-no`/`c-rv`). Asesmen kosong (draf lama B1) tampil "–". Bentuk objek dan fallback string B1 tidak diubah. Pada 390 px tabel bergulir horizontal di dalam `.el-table__scroll` (pengecualian tabel data WCAG 1.4.10).
- Kartu langkah 2/3: kelas lokal `.li-mod` di `<style>` DraftView (padanan `.mod`), tombol "Ubah" di bawah teks.

### 3.2 D2 LD (LD-4, LD-10)
- Sudah ada sebelum paket ini: `ld-stores.listTrainings` memilih `last_reminded_at AS "lastRemindedAt"` (`ld-stores.js` baris 12); `claimReminder` mengklaim jendela 24 jam secara atomik dan `releaseReminder` mengosongkannya bila tidak ada email terkirim.
- Diubah: `buildInsights(rows, today, now = new Date())` di `ld/domain.js` tidak menyarankan aksi berjenis pesan (`remind`, `invite`, `confirm`) bila `now − lastRemindedAt ≤ HR_MESSAGE_GAP_MS` (operator sama dengan `claimReminder`: kirim ulang hanya bila `last_reminded_at < now − 24 jam`). Insight tetap; `open_training` tidak terpengaruh. Konstanta (dulu `REMINDER_GAP_MS` di `ld/index.js`) menjadi `HR_MESSAGE_GAP_MS` dan `MESSAGE_KINDS` di `ld/domain.js`, dipakai ulang endpoint pengiriman. Dasbor memakai satu jam (`now`) untuk tanggal hari ini dan batas pesan.
- Web tidak berubah untuk LD-4 (`ACTION_LABEL` sudah memetakan empat label).
- LD-10 `b14-ld/tanggal.ts` `parseTanggal(input): string | null` → `YYYY-MM-DD`. Diterima: `D Bulan YYYY` (spasi; huruf besar/kecil bebas; titik hanya setelah token ≤ 4 huruf, mis. "Sept.") dengan nama bulan Indonesia lengkap atau singkat (`Jan Feb Mar Apr Mei Jun Jul Agu/Agt/Ags Sep/Sept Okt Nov Des`; peta `Map` sehingga kunci bawaan objek tidak lolos), dan ISO `YYYY-MM-DD` dua digit (nilai tempel). Tahun empat digit 1000–9999. Ditolak: format angka `20/01/2027` (urutan hari/bulan ambigu), nama bulan Inggris, tahun dua digit atau < 1000, ISO satu digit, tanggal kalender tidak sah (31 Feb, 29 Feb tahun bukan kabisat), teks tambahan. Daftar lengkap = `e2e/ld-tanggal.spec.ts`.
- `OfflinePanel.vue` form tambah: `<input type="text" placeholder="Tanggal, mis. 20 Jan 2027" autocomplete="off">` di dalam `UiField` label "Tanggal" (label tetap, tanpa petunjuk tambahan; placeholder berisi contoh). Saat "Tambahkan": kosong → "Isi tanggal pelatihan"; tidak dikenali → "Tanggal tidak dikenali. Tulis seperti 20 Jan 2027." (ringkasan galat + `aria-invalid` lewat `UiField`). Body POST tetap `startsOn` ISO.
- Keputusan LD-10 (bukti modern-web-guidance `accessibility`): label tetap ditampilkan karena "Don't use placeholders as primary labels: Placeholders are not persistent labels. Only use placeholders to provide brief hints, such as an example of an appropriate input." `input type=date` tidak bisa menampilkan placeholder, jadi contoh mockup hanya bisa muncul di input teks. Ini membalik keputusan `b14-learning-delivery.md` §4 butir 1 (pemilih tanggal ISO); spek induk diperbarui.

### 3.3 D3 Admin Tenant
- `JobsView.vue`: jabatan `dictionary === 'tersedia'` diurutkan `localeCompare('id')`, digabung `Intl.ListFormat('id', { type: 'conjunction' })` (tipe dideklarasikan lokal karena lib TypeScript proyek belum memuat ES2021.Intl; tsconfig bersama tidak diubah); paling banyak `MAX_NAMES` = 3 nama, sisanya "{n} jabatan lain". Kalimat "Saat ini baru {daftar} yang tersedia." ditambahkan di akhir paragraf lead setelah data dimuat tanpa galat; nol jabatan berkamus → kalimat tidak ditampilkan (mockup tidak punya kalimat tepi).
- `ConfigView.vue` CFG-1: tiap baris daftar menjadi `li.adm__file` berbingkai (border 1px, radius 12, padding 12px 14px; teks `overflow-wrap: anywhere` untuk nama berkas panjang di 390 px) dengan `UiIcon` `table_chart` (kartu 1) / `upload_file` (kartu 2), juga untuk baris tanpa berkas (ikon menandai jenis data). Chip kartu 1 tetap "Terimpor · N kompetensi" / "Belum diimpor" (di luar CFG-1).
- CFG-4: chip kartu 2 "{records} key result" (1 record = satu baris target kinerja periode itu), tone success bila `records > 0`, netral bila 0; teks muted ditambah " · {missed} belum tercapai" bila `missed > 0`. Label tetap "key result" untuk semua sumber (mockup).
- CFG-3: lipatan bawaan `<details class="adm__fold"><summary>Impor berkas <span class="el-sr-only">model kompetensi | KPI dan OKR</span></summary>…</details>` (dua lipatan bernama aksesibel berbeda) (pola yang sudah dipakai `OfflinePanel.vue` dan "Kelola draf" `DraftView.vue`; status buka/tutup diumumkan peramban, tidak perlu `aria-controls`). Kartu 1: lipatan membungkus select "Impor kamus untuk jabatan" + `ImportFlow`, hanya ada bila ada jabatan (kalau tidak, kalimat "Belum ada jabatan. Tambah jabatan" seperti sekarang). Kartu 2: lipatan membungkus "Periode", "Sumber data kinerja", `ImportFlow`. Isi lipatan tidak di-unmount saat ditutup, jadi alur impor yang sedang berjalan tidak hilang. Fokus tidak dipindah saat dibuka (pola disclosure bawaan).

## 4. Aturan arsitektur
Tidak ada endpoint, migrasi, atau flag baru. LD-4 adalah perubahan perilaku API (`GET /api/ld/dashboard` mengirim lebih sedikit aksi) tanpa flag: alasannya aksi yang disembunyikan pasti ditolak 409 oleh endpoint pengiriman dalam jendela yang sama, jadi tidak ada kemampuan yang hilang. Rute tetap di balik `requireSubmodule('ld')` dan memfilter `req.tenantId`. Tidak ada data karyawan baru yang tampil.

## 5. Alternatif yang ditolak
- LI-29 satu tombol "Ubah" per langkah yang menukar tabel ke daftar textarea lama (lebih sederhana; mockup tidak punya tombol Ubah). Ditolak karena instruksi paket dan rekomendasi gap PK-4 meminta "Ubah" per baris; dialog per baris juga menjaga tabel tetap utuh di 390 px.
- LI-29 baris sunting di tempat (sel menjadi textarea): tabel lima kolom menyempit dan textarea di sel sempit sulit dibaca; dialog sudah teruji (P8 R2).
- "Terapkan" langsung menyimpan ke server: menggandakan jalur simpan dan membuat simpan otomatis/penjaga keluar (test CD-1) tidak lagi teruji.
- LD-4 menyimpan "sudah diajak/dikonfirmasi" per jenis di tabel baru: butuh migrasi, tidak menambah perilaku karena batas 24 jam berlaku lintas jenis.
- LD-4 teks "Pesan HR terakhir {jam}; bisa dikirim lagi {waktu}" di dasbor: butuh field API dan copy di luar mockup; ditunda (§9).
- LD-10 tetap `type=date` dan menerima gap: user meminta tutup sisa; bukti a11y mendukung input teks berlabel.
- CFG-3 tombol + `aria-expanded` + `aria-controls`: `<details>` memberi perilaku yang sama tanpa kode dan sudah dipakai di repo.

## 6. Test (test-first)
- API unit `apps/api/tests/unit/ld-domain.test.js`: pesan HR < 24 jam → tanpa aksi `remind`/`invite`/`confirm` tetapi insight tetap; tepat 24 jam → belum disarankan, 24 jam + 1 ms → disarankan; `open_training` tidak terpengaruh.
- API integrasi `ld.test.js`: sesudah `POST /trainings/:id/reminders` `kind: confirm`, dasbor tidak lagi memuat `confirm:{id}` (membuktikan `lastRemindedAt` ikut di baris dasbor).
- Web e2e `li.spec.ts`: tabel lima kolom + chip "Terukur"; dialog asesmen; body PUT memuat suntingan tujuan/sesi/asesmen; peringatan terukur tanpa `aria-invalid`; teks dipangkas; "Kirim ke SME" terkunci; "Ubah tujuan 1" membuka dialog, fokus di textarea, Batal/Esc tidak mengubah dan fokus kembali ke tombol; tujuan tanpa angka diterapkan → "Belum terukur" + catatan "0 dari 1"; teks kosong ditolak; "Ubah" nonaktif selama simpan berjalan; draf `sme_review` tanpa "Ubah"; langkah 2/3 kartu baca + "Ubah sesi 1" / "Ubah asesmen Knowledge"; test lama memakai helper `ubah()`.
- Web e2e `demo-alur.spec.ts`: penanda mendarat di layar draf diganti dari textarea ke tabel "Tujuan pembelajaran terukur".
- Web `ld-tanggal.spec.ts` (Playwright tanpa peramban): daftar terima/tolak §3.2. `ld.spec.ts`: input teks + placeholder; "31 Feb 2027" → galat + `aria-invalid`, tanpa POST; "20 Jan 2027" → POST `startsOn: '2027-01-20'`.
- Web e2e `admin-tenant.spec.ts`: kalimat JOB-1 (satu jabatan; empat jabatan berkamus → tiga nama + "1 jabatan lain"); kotak berkas radius 12 + ikon `aria-hidden`; chip "3 key result" + teks "2 belum tercapai"; formulir tersembunyi sampai "Impor berkas" dibuka; dua lipatan bernama berbeda; alur impor bertahan saat lipatan ditutup-buka; "0 key result" netral; JOB-1 tanpa kamus → tanpa kalimat. `ld.spec.ts` juga galat "Isi tanggal pelatihan".

## 7. Checklist perubahan file
- [x] `CONTEXT.md`: istilah Tujuan terukur, Saran tindakan, Pesan HR, Kamus tersedia (langkah 0).
- [x] `apps/api/src/modules/ld/domain.js`: `HR_MESSAGE_GAP_MS`, `MESSAGE_KINDS`, penyaring 24 jam di `buildInsights`.
- [x] `docs/designs/poc30-pd-pr.md` (badan PR).
- Dirujuk, tidak diubah: `apps/api/src/db/ld-stores.js`, `apps/web/src/screens/b13-li/api.ts` (`normalizeDraft`), komponen `ui/`.
- [x] `apps/api/src/modules/ld/index.js`: pakai konstanta dari domain; satu `now` untuk dasbor.
- [x] `apps/api/tests/unit/ld-domain.test.js`, `apps/api/tests/integration/ld.test.js`.
- [x] `apps/web/src/screens/b13-li/DraftView.vue`: tabel baca, kartu baca, dialog sunting (+ triase: kosong ditolak, nonaktif saat busy, tutup saat keluar).
- [x] `apps/web/src/screens/b14-ld/tanggal.ts` (baru; + triase: format dipersempit), `OfflinePanel.vue`.
- [x] `apps/web/src/screens/b11-admin/JobsView.vue`, `ConfigView.vue`.
- [x] `apps/web/e2e/li.spec.ts`, `demo-alur.spec.ts`, `ld.spec.ts`, `ld-tanggal.spec.ts` (baru), `admin-tenant.spec.ts`.
- [x] `docs/designs/b14-learning-delivery.md` §4 butir 1 (tanggal teks) dan §4 butir 9 (aturan saran 24 jam); catatan silang di `demo-25nov-aksi-mockup.md` §C6c.
- [x] `docs/designs/paritas-mockup/gaps-modul.md`, `gaps-peran.md`: baris jadi **Ditutup** (rujuk spek ini).

## 8. Asumsi
- ✅ (terverifikasi) `listTrainings` mengembalikan `lastRemindedAt` (`ld-stores.js` baris 12; test integrasi §6).
- Keputusan: tujuan tak terukur diberi chip "Belum terukur" (tone review); mockup menampilkan "Terukur" secara statis (`Main.dc.html` baris 854) karena datanya selalu terukur.

## 9. Risiko diterima dan utang
- [⏳ DITERIMA] Saran pesan HR muncul lagi setelah 24 jam walau peserta sudah menanggapi; ELGOS tidak menyimpan jawaban peserta (C6c). Test: unit "24 jam + 1 ms".
- [⏳ DITERIMA] Saran disembunyikan tanpa penjelasan di dasbor (teks waktu kirim ulang ditunda, §5). Bila pengiriman gagal total, `releaseReminder` mengosongkan klaim sehingga saran muncul lagi.
- [⏳ DITERIMA] Jam server Node (`now` di `buildInsights`) dibandingkan dengan `now()` database yang mengisi `last_reminded_at`; selisih jam beberapa detik hanya menggeser batas 24 jam.
- [⏳ DITERIMA] Form "Ubah data pelatihan" tetap `type=date`, jadi satu layar punya dua cara isi tanggal; tidak ada di mockup. Ditinjau bila user meminta.
- [⏳ DITERIMA] P-B dapat mengubah `UiDataTable`/`UiDialog`; paket ini hanya memakai prop yang ada (bahaya merge di PR).
- Utang untuk P-B: kotak `.mod` sekarang punya enam salinan lokal (`.ld-mod`, `.cc-mod`, `.cp-mod`, `.li-mod`, `.adm__file`, dll.); kandidat kelas/komponen bersama.

## 10. Triase review spek (langkah 3, egm-resolve)

Review ikan mas dijalankan sesi induk (subagent ini tidak punya tool Agent): lensa egm-comprehension, egm-zoom-out, egm-design, egm-implementation-readiness. Tidak ada temuan Berat kecuali comprehension #1. Keputusan: **perbaiki** (P), **tolak dengan alasan** (T), **tunda** (D, dicatat di PR).

| Temuan | Keputusan | Bukti / tindakan |
| --- | --- | --- |
| Comp 1 (Berat) / Zoom 1 / Design 9: arti LD-4 berubah, kutipan tanpa sumber | P | §1 butir 2: isi asli dikerjakan C6c, sisa = penyaring 24 jam, sumber tafsiran = instruksi sesi induk; §2 baris LD-4 |
| Comp 2: kode proses tanpa definisi | P | §0 tabel rujukan |
| Comp 3: kosakata mockup | P | §0 padanan; §1 butir 1 menyebut dua catatan |
| Comp 4 / Readiness 1 / Design 3: Terapkan saat tak terukur, teks kosong | P | §3.1 Validasi; test kosong ditambah |
| Comp 5 / Design 6 / Readiness 4: CFG-3 kartu tanpa jabatan, elemen yang dibungkus | P | §3.3 CFG-3 memakai `<details>`, isi per kartu disebut |
| Comp 6 / Zoom 7 / Design 7 / Readiness 5: `lastRemindedAt` sudah ada | P | §3.2 "Sudah ada" vs "Diubah"; §8 ✅ |
| Comp 7: tujuh vs delapan | P | §1 |
| Comp 8 / Design 4 / Readiness 7: format angka ambigu, daftar parser | P | §3.2: format angka dan bulan Inggris dibuang; daftar = spec test |
| Comp 9 / Design 15: arti key result, nol, label per sumber | P sebagian | §3.3 CFG-4 (definisi, tone netral bila 0). Label per sumber T: mockup memakai "key result" saja. Istilah ke CONTEXT.md T: ini copy UI, bukan istilah domain |
| Comp 10 / Design 12 / Readiness 8: nama dialog, indeks, judul ganda | P | §3.1 Nama. Judul asesmen ganda T: `generateDraft` membuat paling banyak satu asesmen per tipe. sr-only "Status:" T: sel tabel sudah tertaut ke header kolom |
| Comp 11 / Readiness 13: demo-alur | P | §6, §7 |
| Comp 12 / Zoom 4: alternatif LI-29 | T (zoom 4) + P (alasan) | §5: per baris diminta instruksi paket dan PK-4; alasan baris sunting ditulis jelas |
| Zoom 2 / Readiness 3: spek induk b14 dan C6c | P | §7 checklist |
| Zoom 3: parser buatan sendiri, dua cara input | P sebagian | format dipersempit; form Ubah tetap `type=date` → §9 ⏳ |
| Zoom 5: varian `.mod` keenam; pola lipatan yang ada | P sebagian | CFG-3 pakai `<details>`; `.mod` bersama = utang P-B §9 (paket ini dilarang menambah komponen `ui/`) |
| Zoom 6 / Design 13 / Readiness 10: `Intl.ListFormat`, kalimat tepi, batas | P | §3.3 JOB-1; kalimat "semua jabatan" dibuang |
| Zoom 7 / Design 1: kode D2 ditulis sebelum review selesai; hint tidak ada | P | Kode LD-4 dan LD-10 ditulis test-first (commit merah lalu hijau, lihat PR §TDD) sebelum temuan review datang; spek tidak lagi menyebut petunjuk |
| Zoom 8: rincian terlalu banyak | T sebagian | daftar bulan dipindah ke spec test; CSS dijelaskan sebagai padanan `.mod` |
| Design 2 / Readiness 2: suntingan hilang saat PUT berjalan; dua modal bertumpuk | P | §3.1: "Ubah"/"Terapkan" nonaktif saat busy; dialog sunting ditutup sebelum penjaga keluar |
| Design 5: penjelasan saran hilang; gagal sebagian | D | §5, §9 ⏳ |
| Design 8 / Readiness 6: jam server vs DB | D | §9 ⏳ |
| Design 10: rentang tahun, tanggal lampau | T | API memvalidasi tanggal (`validDate` di `ld/index.js`); pelatihan lampau boleh dicatat (kelompok berjalan/terlambat, spek b14) |
| Design 11: 390 px | P | §3.1 tabel bergulir di `.el-table__scroll` (`UiDataTable`) |
| Design 14: CFG-1 baris tanpa berkas, chip kartu 1 | P sebagian | ikon tetap; chip kartu 1 T (di luar CFG-1, info B11) |
| Design 16 / Readiness 12: test kasus tepi | P | §6 |
| Design 17: §4 perubahan perilaku API tanpa flag | P | §4 |
| Readiness 9: tone chip tipe, `.li-mod` di mana | P | §0, §3.1 |
| Readiness 11: border-top `.adm__list li` | P | diganti `.adm__file` berbingkai |

## 11. Triase review diff dan code-review (langkah 5)

Sumber: egm-codebase-details dan egm-implementation-readiness (sesi induk, head e953567), mattpocock-skills:code-review sumbu Spec dan Standards (sub-agent dijalankan sesi induk dengan prompt dari skill). Tidak ada temuan berat.

| Temuan | Keputusan | Tindakan |
| --- | --- | --- |
| Spec (c), Readiness 6, Codebase R4: tahun < 1000, ISO satu digit, titik setelah nama bulan lengkap | P | parser diperketat + test (`ld-tanggal.spec.ts`) |
| Codebase S1, Standards 3, Readiness 3: batas 24 jam saran `<` vs klaim SQL | P | domain `<=`, test "tepat 24 jam" dan "+1 ms" |
| Codebase S2, Readiness 4: peringatan terukur lewat `:error` (`aria-invalid`) | P | jadi petunjuk field; galat hanya untuk teks kosong |
| Readiness 1: dialog asesmen tak dibuka, body PUT sesi/asesmen, kirim ke SME terkunci | P | test baru `li.spec.ts` |
| Readiness 2: galat tanggal kosong, chip netral 0, regresi lipatan | P | test baru `ld.spec.ts`, `admin-tenant.spec.ts` |
| Readiness 5: `applyEdit` memangkas teks | P | `e.text.trim()` + test |
| Codebase R1: dua "Impor berkas" bernama sama | P | teks sr-only per kartu |
| Codebase R2: nama berkas panjang 390 px | P | `overflow-wrap: anywhere` |
| Codebase R3: fallback `Intl.ListFormat` | T | Baseline luas sejak 2021 (default modern-web-guidance: Baseline widely available tanpa fallback) |
| Codebase R5: `/\d/` menyalin aturan server | D | dicatat §3.1 sebagai utang kecil |
| Codebase R6, Spec (a)1, Readiness 7: checklist §7 | P | dicentang; berkas yang hanya dirujuk dipisah |
| Spec (a)2: `poc30-pd-pr.md` belum ada | P | ditulis |
| Spec (a)3: "Terapkan" nonaktif saat busy tak dites | T | tidak bisa dicapai lewat UI: dialog modal membuat halaman inert dan "Ubah" nonaktif saat busy, jadi simpan tidak bisa mulai saat dialog terbuka; `:disabled` dibiarkan sebagai pengaman |
| Standards 1: Repeated Switches di DraftView | P | peta `EDIT` |
| Standards 2: nama `REMINDER_GAP_MS`, `push`, `empty` | P | `HR_MESSAGE_GAP_MS`, `suggest`, `submittedEmpty` |
| Standards 4: CSS `.li-mod`/`.adm__file` | D | utang P-B (§9) |
| Standards 5: dua jam di `buildInsights` | P | `loadAll` memberi satu `now` |
| Standards 6: `startsOn!`, angka 3 | P | guard menyempitkan tipe; `MAX_NAMES` |
| Standards 7: fungsi murni diuji lewat Playwright | T | web tidak punya runner unit (tanpa vitest); Playwright tanpa peramban cukup |
| Standards 8: `ES2021.Intl` di tsconfig | T | tsconfig bersama lintas paket; tipe lokal kecil di JobsView |
| Standards: perubahan perilaku API LD-4 tanpa flag | D | minta konfirmasi Andrian di PR (alasan §4) |
| Readiness 8: config Playwright lokal tidak dikomit | P | `apps/web/playwright.pd.config.ts` di `info/exclude`, tidak ada di diff |
| Readiness 9: teks dialog dibuang walau "Tetap di sini" | P (catat) | perilaku sengaja: penjaga keluar menutup dialog sunting sebelum menawarkan "Tinggalkan"; disebut di PR |
