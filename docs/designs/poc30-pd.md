# POC 30 Nov · Paket P-D: modul LI, LD, Admin Tenant

Status: spek langkah 1 (aturan 11). Basis `origin/claude/project-thread-scbrmb` (f9d500b). Branch lokal `poc30/pd`.
Sumber: `daftar-sisa.md` paket P-D (D1–D3), baris gap di `docs/designs/paritas-mockup/gaps-modul.md` (LI-29, LI-31, LD-4, LD-10) dan `gaps-peran.md` (JOB-1, CFG-1, CFG-3, CFG-4), spek induk `b13-learning-intervention.md`, `b14-learning-delivery.md`, `b11-admin-tenant.md`, mockup final `Main.dc.html` (layar `lidev` baris 836–888, `ld` 975–990 dan ACT0 1486–1487, `cfg` 1188–1195, `jobs` 1177–1185).

## 1. Masalah dan tujuan

Masalah: tujuh baris gap paritas mockup masih Terbuka/Sebagian setelah demo 25 Nov. Semuanya ada di tiga layar milik paket ini dan tidak disentuh paket lain (P-A bug/seed, P-B komponen `ui/` dan kepala halaman, P-C LNA).

Tujuan:
1. **D1 LI-29** Langkah 1 draf modul tampil sebagai tabel baca seperti mockup; penyuntingan per baris lewat tombol "Ubah" yang membuka dialog. **LI-31** Langkah 2 dan 3 tampil sebagai kartu baca (`.mod`), sunting opsional lewat "Ubah" yang sama.
2. **D2 LD-4** Saran tindakan pesan HR tidak lagi disarankan bila pelatihan itu sudah menerima pesan HR dalam 24 jam terakhir (aturan "belum diajak / belum dikonfirmasi"). Label empat jenis dan aksinya sudah ada (gap C6) dan dipakai ulang. **LD-10** Field tanggal di form tambah pelatihan offline menjadi input teks dengan placeholder mockup "Tanggal, mis. 20 Jan 2027" dan parser tanggal Indonesia.
3. **D3** JOB-1 kalimat dinamis jabatan berkamus; CFG-1 baris berkas dalam kotak berbingkai + ikon + chip kanan; CFG-3 formulir impor dilipat di balik tombol "Impor berkas"; CFG-4 chip sukses "N key result", info belum tercapai pindah ke teks.

Bukan tujuan: kepala halaman/breadcrumb dan chip status LD (P-B), komponen `ui/` baru, migrasi, flag baru (semua perubahan adalah paritas copy/tata letak atau penyempitan aturan saran yang sudah ada; aturan brief: paritas tidak butuh flag), form "Ubah data pelatihan" offline (tidak ada di mockup, tetap `type=date`).

## 2. Baris mockup yang dicakup

| Gap | Mockup | Sekarang | Target |
| --- | --- | --- | --- |
| LI-29 | `note` "Tujuan umum modul (DACUM)", `note g` hitungan, tabel `Tipe / Butir KSA (Tool 2) / Tujuan pembelajaran terukur / Asesmen / Status`, chip tipe (K `c-tr`, S `c-no`, A `c-rv`), chip `c-ok` "Terukur" | catatan + daftar textarea | Tabel `UiDataTable` dengan lima kolom mockup; sel Status berisi chip "Terukur" (sukses) atau "Belum terukur" (review) dan, bila draf bisa disunting, tombol "Ubah" |
| LI-31 | Kartu `.mod`: judul + chip kanan + teks muted | judul + chip + textarea | Kartu `.mod` baca; "Ubah" (bila bisa disunting) membuka dialog |
| LD-4 | ACT0 a3 "Kirim ajakan", a4 "Minta konfirmasi" | sudah ada (C6) tapi saran tetap muncul setelah dikirim | Saran pesan HR disembunyikan selama 24 jam setelah pesan HR terakhir |
| LD-10 | `<input placeholder="Tanggal, mis. 20 Jan 2027">` | `input type=date` | input teks + label tetap + placeholder mockup + parser |
| JOB-1 | "Saat ini baru Engineer Service Delivery yang tersedia." | tidak ada | kalimat dinamis dari jabatan `dictionary === 'tersedia'` |
| CFG-1 | `.mod` + ikon `table_chart`/`upload_file` + nama berkas + chip kanan | daftar bergaris | kotak berbingkai radius 12 + `UiIcon` |
| CFG-3 | kartu tanpa formulir | formulir selalu terbuka | tombol "Impor berkas" (`aria-expanded`, `aria-controls`) membuka formulir |
| CFG-4 | chip `c-ok` "3 key result" | chip "3 target · 2 belum tercapai" | chip sukses "{records} key result"; "{missed} belum tercapai" di teks muted |

## 3. Rencana teknis

### 3.1 D1 DraftView (LI-29, LI-31)
- Satu keadaan sunting lokal `editing = { what: 'objective' | 'session' | 'assessment', index, text } | null` dan satu `UiDialog` di `DraftView.vue`. Seam: dialog hanya mengubah salinan teks; "Terapkan" menulis ke `draft.objectives[i].text` / `sessions[i].detail` / `assessments[i].detail`. Simpan ke server tetap lewat mekanisme yang ada (simpan otomatis saat pindah langkah/keluar, K-P6-5, CD-1, menu "Kelola draf"). Dengan begitu penjaga keluar, `dirty`, dan `inflight` tidak berubah.
- Dialog: judul "Ubah tujuan terukur {n}" / "Ubah isi sesi {n}" / "Ubah instrumen {judul}"; isi `UiField` + `textarea` dengan label yang sama dengan label textarea lama ("Tujuan terukur {n}", "Isi sesi {n}", "Instrumen dan kriteria lulus {judul}") supaya pembaca layar dan test tetap mengenalinya; galat langsung "Tambahkan kriteria ukur berupa angka" bila tujuan tanpa angka (aturan `measurable` yang sama dengan server). Tombol "Batal" dan "Terapkan". `UiDialog` (dialog bawaan, `showModal`) mengurung fokus, Esc menutup, dan fokus kembali ke tombol "Ubah" (modern-web-guidance `dialog`: "DON'T write code to return focus on close").
- Tombol "Ubah": teks tampak "Ubah", nama aksesibel "Ubah tujuan {n}" / "Ubah sesi {n}" / "Ubah asesmen {judul}" (label-in-name, `accessibility`). Hanya tampil bila `editable` (status `draft`/`returned`).
- Tabel langkah 1: `UiDataTable` caption tersembunyi "Tujuan pembelajaran terukur", `rowKey` indeks. Kolom: `kind` (chip tipe), `item`, `text`, `assessment` (muted, "–" bila kosong untuk draf seed lama yang dinormalisasi `normalizeDraft`), `status`. Bentuk objek `{ kind, item, text, assessment }` dan fallback string B1 tidak diubah.
- Kartu langkah 2/3: `div.li-mod` (border 1px `--el-outline-variant`, radius 12, padding 12px 14px, margin bawah 8) berisi baris judul + chip kanan dan teks muted; tombol "Ubah" di bawah teks bila bisa disunting.

### 3.2 D2 LD (LD-4, LD-10)
- `buildInsights(rows, today, now = new Date())` di `apps/api/src/modules/ld/domain.js`: aksi berjenis pesan (`remind`, `invite`, `confirm`) tidak ditambahkan bila `row.lastRemindedAt` ada dan `now - lastRemindedAt < REMINDER_GAP_MS` (24 jam; konstanta dipindah ke `domain.js` dan dipakai ulang oleh `index.js`). Insight tetap muncul; `open_training` tidak terpengaruh. Alasan: endpoint pengiriman akan menolak dengan 409 `REMINDER_RECENT` dalam jendela yang sama, jadi saran itu tidak bisa dijalankan. Kolom `lastRemindedAt` sudah dipilih `ld-stores.listTrainings` (cek di test integrasi). Tanpa migrasi.
- Web tidak berubah untuk LD-4 kecuali bila test mendapati label belum dipetakan (sudah: `ACTION_LABEL`).
- `apps/web/src/screens/b14-ld/tanggal.ts` (baru, fungsi murni): `parseTanggal(input: string): string | null` → `YYYY-MM-DD`. Diterima: `20 Jan 2027`, `20 Januari 2027`, huruf besar/kecil bebas, nama bulan Indonesia lengkap dan singkatan (`Jan Feb Mar Apr Mei Jun Jul Agu Agt Ags Sep Okt Nov Des`) serta singkatan Inggris yang lazim (`May Aug Oct Dec`), `20/01/2027`, `20-01-2027`, `2027-01-20` (ISO, juga isi lama dan isian otomatis). Tahun wajib empat digit. Tanggal kalender tidak sah (31 Feb, 29 Feb tahun bukan kabisat) → `null`. Tanpa `Date` lokal (tidak ada geseran zona waktu).
- `OfflinePanel.vue` form tambah: `<input type="text" placeholder="Tanggal, mis. 20 Jan 2027" autocomplete="off">` di dalam `UiField` label "Tanggal" + petunjuk "Tulis tanggal, bulan, dan tahun." Validasi saat "Tambahkan": kosong → "Isi tanggal pelatihan"; tidak dikenali → "Tanggal tidak dikenali. Tulis seperti 20 Jan 2027." (masuk `UiErrorSummary` dengan `fieldId: 'ld-tanggal'`). Body POST tetap `startsOn` ISO.
- Keputusan LD-10 (dengan bukti modern-web-guidance `accessibility`): label tetap ditampilkan karena "Don't use placeholders as primary labels" dan placeholder boleh "to provide brief hints, such as an example of an appropriate input". `input type=date` tidak bisa menampilkan placeholder, jadi contoh mockup hanya bisa muncul di input teks. Input teks juga bisa diketik penuh dengan papan ketik dan dibacakan apa adanya; pemilih tanggal bawaan berbeda per peramban. Risiko salah tafsir dibatasi parser ketat (format ambigu `01/02` tanpa tahun ditolak).

### 3.3 D3 Admin Tenant
- `JobsView.vue`: `availableSentence(jobs)` → "Saat ini baru {A} yang tersedia." / "{A} dan {B}" / "{A}, {B}, dan {C}"; nol jabatan berkamus → "Belum ada jabatan dengan kamus yang tersedia."; semua jabatan (≥1) berkamus → "Kamus semua jabatan sudah tersedia." Ditambahkan di akhir paragraf lead setelah data dimuat.
- `ConfigView.vue`: tiap baris daftar menjadi `li.adm__file` berbingkai (border 1px, radius 12, padding 12px 14px, gap 8) dengan `UiIcon` `table_chart` (kartu 1) / `upload_file` (kartu 2) dekoratif (`aria-hidden` sudah di `UiIcon`). Chip kartu 2: `tone="success"` "{records} key result"; teks muted ditambah " · {missed} belum tercapai" bila `missed > 0`.
- CFG-3: tombol `UiButton variant="tonal"` "Impor berkas" per kartu, `aria-expanded`, `aria-controls` ke pembungkus formulir (`id="cfg-impor-kamus"` / `cfg-impor-kpi`), `hidden` bila tertutup (bukan `v-if`, supaya `aria-controls` selalu menunjuk elemen yang ada). Saat dibuka, fokus pindah ke field pertama (select jabatan / input periode). Tombol tetap di tempat; teks tidak berganti (status lewat `aria-expanded`, "Don't repeat state information already exposed by ARIA inside the label"). Formulir tetap terbuka setelah impor berhasil supaya hasilnya terbaca.

## 4. Aturan arsitektur
Tidak ada endpoint, migrasi, atau flag baru. Perubahan API hanya di fungsi murni `buildInsights`; pemanggil (`GET /api/ld/dashboard`) sudah di balik `requireSubmodule('ld')` dan memfilter `req.tenantId`. Tidak ada data karyawan baru yang tampil.

## 5. Alternatif yang ditolak
- LI-29 baris sunting di tempat (tabel berubah jadi textarea): tabel lima kolom menyempit di 390 px dan fokus berpindah tanpa batas jelas; dialog sudah teruji (P8 R2).
- "Terapkan" langsung menyimpan ke server: menggandakan jalur simpan dan membuat simpan otomatis/penjaga keluar (test CD-1) tidak lagi teruji. Ditolak.
- LD-4 menyimpan "sudah diajak/dikonfirmasi" per jenis di tabel baru: butuh migrasi dan tidak menambah perilaku karena batas 24 jam berlaku lintas jenis. Ditolak.
- LD-10 tetap `type=date` dan menerima gap: user meminta tutup sisa; bukti a11y mendukung input teks berlabel.

## 6. Test (test-first)
- API unit `apps/api/tests/unit/ld-domain.test.js`: pesan HR < 24 jam → tanpa aksi `remind`/`invite`/`confirm` tetapi insight tetap; ≥ 24 jam → aksi muncul; `open_training` tidak terpengaruh.
- API integrasi `ld.test.js`: sesudah `POST /trainings/:id/reminders` dengan `kind: confirm`, dasbor tidak lagi memuat `confirm:{id}`.
- Web e2e `li.spec.ts`: tabel lima kolom + chip "Terukur"/"Belum terukur"; "Ubah tujuan 1" membuka dialog, fokus di textarea, "Terapkan" memperbarui tabel, Esc/Batal tidak mengubah, fokus kembali ke tombol; draf `sme_review` tanpa tombol "Ubah"; langkah 2/3 kartu baca + "Ubah sesi 1"/"Ubah asesmen Knowledge"; test lama memakai helper sunting.
- Web e2e `ld.spec.ts`: placeholder mockup; "20 Jan 2027" → POST `startsOn: '2027-01-20'`; teks tak dikenal → galat; unit `parseTanggal` (spec Playwright murni `ld-tanggal.spec.ts`).
- Web e2e `admin-tenant.spec.ts`: kalimat JOB-1; kotak berkas + chip "3 key result" + teks "2 belum tercapai"; formulir tersembunyi sampai "Impor berkas" (`aria-expanded`), fokus ke field pertama.

## 7. Checklist perubahan file
- [ ] `apps/api/src/modules/ld/domain.js`: `REMINDER_GAP_MS`, penyaring 24 jam di `buildInsights`.
- [ ] `apps/api/src/modules/ld/index.js`: pakai `REMINDER_GAP_MS` dari domain.
- [ ] `apps/api/tests/unit/ld-domain.test.js`, `apps/api/tests/integration/ld.test.js`.
- [ ] `apps/web/src/screens/b13-li/DraftView.vue`: tabel baca, kartu baca, dialog sunting.
- [ ] `apps/web/src/screens/b14-ld/tanggal.ts` (baru), `OfflinePanel.vue`.
- [ ] `apps/web/src/screens/b11-admin/JobsView.vue`, `ConfigView.vue`.
- [ ] `apps/web/e2e/li.spec.ts`, `demo-alur.spec.ts` (penanda mendarat), `ld.spec.ts`, `ld-tanggal.spec.ts` (baru), `admin-tenant.spec.ts`.
- [ ] `docs/designs/paritas-mockup/gaps-modul.md`, `gaps-peran.md`: baris jadi **Ditutup** (rujuk spek ini).
- [ ] `CONTEXT.md`: istilah Tujuan terukur, Saran tindakan, Pesan HR, Kamus tersedia (langkah 0, sudah).

## 8. Asumsi dan risiko
- [⚠️ BELUM TERVERIFIKASI] `listTrainings` mengembalikan `lastRemindedAt` untuk baris dasbor (dibuktikan test integrasi).
- [⏳ DITERIMA] Saran pesan HR yang disembunyikan muncul lagi setelah 24 jam walau peserta sudah menanggapi; ELGOS tidak menyimpan jawaban peserta (spek C6). Test: unit ≥ 24 jam.
- [⏳ DITERIMA] Paket P-B dapat mengubah `UiDataTable`/`UiDialog`; paket ini hanya memakai prop yang ada. Bahaya merge dicatat di PR.
- [⚠️ BELUM TERVERIFIKASI] Mockup menampilkan chip "Terukur" untuk semua baris; tujuan tak terukur di ELGOS diberi chip "Belum terukur" (tone review) supaya status jujur.

## 9. Triase review (langkah 3)
(diisi setelah review spek)
