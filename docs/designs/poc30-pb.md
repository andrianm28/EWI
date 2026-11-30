# POC 30 Nov paket P-B: komponen bersama dan shell (B1–B8)

Status: spek paket, 30 Nov 2026. Branch lokal `poc30/pb` (basis scbrmb f9d500b + PR #69 `0ed75be` yang digabung atas permintaan sesi induk). Daftar tiket: `poc-selesai-30nov/daftar-sisa.md` paket P-B. Rincian gap: `paritas-mockup/gaps-shell.md` (T3, D4), `gaps-modul.md` (X-2, X-3, X-4), `gaps-lna.md` (IN-8), `gaps-peran.md` (TEN-3, TEN-4), UAT LG-01 (`demo-25nov/uat/hasil-uat.json`). Acuan layar: mockup final Pak Eji `project/Main.dc.html` (tidak di repo; nomor baris di bawah merujuk berkas itu).

## 1. Tujuan

Menutup sisa gap komponen bersama dan shell supaya layar modul sama dengan mockup, tanpa mengubah perilaku data:

| Tiket | Gap | Hasil yang diharapkan |
| --- | --- | --- |
| B1 | X-3 | Semua layar modul yang di mockup punya breadcrumb memakai `UiBreadcrumb` (12px, pemisah chevron "›", induk berupa tautan, `nav` berlabel, `aria-current`). Sisa: LIM. |
| B2 | X-2 | Status di LIM (daftar, tabel, hasil wawancara ulang) memakai chip terisi `UiChip` seperti mockup (`.chip c-ok/c-rv/c-n/c-er`); LD sudah (P7). |
| B3 | X-4 | Label filter/form LIM yang membungkus `<select>`/`<input>` diganti `UiField` (label blok); LD sudah (P7). |
| B4 | T3 | `UiChoiceGroup` (`.ac` mockup) dan `UiChatBubble` (`.msg.ai/.msg.me`) di `ui/`, menggantikan versi lokal `iv-ac`/`iv-msg` di B6, B10, B15 tanpa beda tampilan. |
| B5 | IN-8 | Chip status INA yang bisa diklik membuka menu status berikut (`UiMenu`, pola menu button WAI-ARIA, keyboard penuh), menggantikan `select` native. |
| B6 | TEN-4, TEN-3 | `UiSwitch` (`role="switch"`, `aria-checked`) di ui-kit; panel modul tenant memakai sakelar per modul + chip "Akses awal"; dua kartu berdampingan di bawah tabel ("Modul untuk {tenant}" dan "Buat tenant baru"); tenant pertama terpilih bawaan; baris tabel bisa dipilih. |
| B7 | D4 | Kartu status modul Dashboard HR seragam: chip/Modul n · judul+deskripsi · batang · metrik + Buka. Batang dan metrik hanya dari data API yang ada; tanpa angka palsu. |
| B8 | LG-01 | Halaman Masuk menampilkan informasi SSO perusahaan secara jujur; login tetap hanya link email (PD-10 B). |

**Bukan sasaran:** API/migrasi baru (paket ini hanya `apps/web` + dokumen); B9/S3 (tidak dikerjakan, keputusan Andrian); layar EliteMentor mockup (baris 900, "Rencana belajar › EliteMentor") karena layar itu milik EliteMentor, bukan ELGOS; isi layar paket lain (P-A suara/check-in, P-C LNA/peran, P-D DraftView/LD-4/LD-10/Admin).

## 2. Baris mockup yang dicakup

| Tiket | Baris mockup | Isi |
| --- | --- | --- |
| B1 | 1014 | `<div class="bc">Learning Impact Measurement</div>` |
| B2 | 1029, 1042, 1050, 1064, 1088, 1090, 1097, 1105 | `<span class="chip {{ c.chip }}">` untuk Cakupan, Kesimpulan, Kekuatan bukti, status antrean (`QST`: `none` c-n, `sched` c-rv, `done` c-ok), temuan benchmark, ringkasan bukti |
| B4 | CSS `.ac`, `.msg`, `.msg.ai`, `.msg.me`, `.chat`; 549–600, 1080–1083 | Gelembung chat dan tombol pilihan jawaban |
| B5 | 719 (`inaItems`), 1790-an | `<button class="chip {{ i.chip }}" onClick="{{ i.toggle }}">` (Berjalan c-rv, Selesai c-ok) |
| B6 | 1205–1216, CSS `.sw2` | Tabel tenant (baris `lk`, latar baris terpilih), grid `g2`: kartu modul dengan `sw2` + chip `c-rv` "Akses awal", kartu "Buat tenant baru" |
| B7 | 244–253, `modules` 1783 | Kartu: chip + "Modul n", h3 + deskripsi, `.bar`, metrik + "Buka" |
| B8 | 187 | `<button class="btn o"><span class="ms">badge</span>Masuk dengan SSO perusahaan</button>` |

## 3. Rancangan per tiket

### 3.1 B1 `UiBreadcrumb` (X-3)

Kondisi kode: `ui/UiBreadcrumb.vue` sudah ada dan dipakai di CC, DNA, TNA (+ Kelola, Detail gap), IV, Tinjauan, INA, LI (Library, Program, Requests, Draft), LD, CP, Wawancara AI. LIM (`b15-lim/LearningImpactView.vue`) belum. Tidak ada lagi gaya lokal `cc-crumb`/`tna-bc`/`el-muted` untuk breadcrumb di `screens/` (diperiksa `grep`); penyatuan gaya cukup dengan menjadikan `UiBreadcrumb` satu-satunya sumber.

Perubahan:
- LIM: `<UiBreadcrumb :items="[{ label: 'Learning Impact Measurement' }]" />` di atas H1 (mockup 1014).
- Komponen (modern-web-guidance `breadcrumbs`): pemisah tidak lagi `<span>` di markup, tetapi CSS `li + li::before { content: "›" / ""; }` sehingga keluar dari pohon aksesibilitas tanpa `aria-hidden`; tampilan sama (12px, jarak 6px, warna `on-surface-variant`). Label `nav` tetap "Lokasi" (unik per halaman). Butir terakhir `aria-current="page"`; induk dengan `to` jadi tautan bergaris bawah.
- Butir terakhir tetap teks (`span aria-current="page"`), bukan tautan seperti saran panduan: rute halaman sendiri tidak selalu punya alamat tunggal (tab/query), dan semua pemanggil memakai pola ini. [Penyimpangan kecil dari panduan, dicatat.]

### 3.2 B2 chip status LIM (X-2)

- `b15-lim/labels.ts`: tipe nada `COVERAGE`, `VERDICT`, `STRENGTH`, `QUEUE_STATUS`, `RETENTION`, `APPLICATION`, `STATUS` (wawancara ulang karyawan, bila ada) diganti `ChipTone`. Pemetaan dari mockup: sukses → `success` (c-ok), sebagian/peringatan → `review` (c-rv), kritis → `critical` (c-er), tanpa data → `neutral` (c-n), info → `training` (c-tr). `QUEUE_STATUS` ikut `QST` mockup: `none` netral, `scheduled` review, `done` sukses.
- `LearningImpactView.vue`, `ReinterviewResult.vue`, `ReinterviewView.vue`: `UiStatus` → `UiChip`.
- Aksesibilitas: teks status tetap di dalam chip (bukan warna saja); chip tanpa ikon seperti mockup. Keputusan R3 (p8) tetap: `UiStatus` global tidak diubah.
- Kontras: nada chip sudah dipakai LD/LI dan diuji di mode gelap lewat snapshot; tidak ada token baru.

### 3.3 B3 label LIM (X-4)

- Pemilih rencana (`label.el-label` membungkus `select`, LIM baris 150) → `UiField id="lim-rencana" label="Rencana"`.
- "Tanggal wawancara ulang" (baris 246) → `UiField id="lim-tanggal" label="Tanggal wawancara ulang"`.
- `lim-row` tetap `align-items: end` sehingga tombol "Jadwalkan …" sejajar bawah dengan input.
- `PlanForm.vue` memakai `legend.el-label` di `fieldset` (benar secara semantik) dan tidak diubah.

### 3.4 B4 `UiChoiceGroup` dan `UiChatBubble` (T3)

Antarmuka (modul kecil, perilaku di dalam):

```
UiChatBubble  props: from: 'ai' | 'me'; who?: string; pending?: boolean   slot: isi
  → <div class="el-msg el-msg--ai|me [el-msg--pending]"><small v-if="who">{{who}}</small><slot/></div>
UiChoiceGroup props: options: string[]; label: string; disabled?: boolean   emit: choose(option)
  → <div class="el-acs" role="group" :aria-label="label"><button type="button" class="el-ac" …>
```

- CSS disalin persis dari `b6-iv/iv.css` (`.iv-msg*`, `.iv-acs`, `.iv-ac*`) ke komponen, dengan nama `el-*`. Kontainer `.iv-chat` (grid) tetap lokal karena tata letaknya milik layar.
- Pemakai: B6 `PercakapanWawancara.vue` (gelembung + caption `pending`), B10 `InterviewSession.vue` (gelembung + pilihan jawaban), B15 `ReinterviewSession.vue` (gelembung). Tiga paket → memenuhi syarat "≥2 paket" di T3.
- `data-testid` per gelembung tetap di pemanggil (diteruskan sebagai atribut, `inheritAttrs` bawaan).
- Varian `.rad` (pilihan tunggal berbingkai) **tidak** dibuat: tidak ada pemakai di `screens/` saat ini (pola serupa `li-pick`/`aria-pressed` di LI/DNA bertata letak berbeda). Dicatat sebagai sisa T3.
- `.sw2` diselesaikan di B6 (`UiSwitch`).
- B17 `ShellExtra.vue` (`b17-msg`, panel asisten) tidak diubah: lebar maksimal 88% dan tata letak flex berbeda dari `.msg` layar.
- Bukti "tanpa beda tampilan": e2e membandingkan gaya terhitung (`getComputedStyle`: radius, latar, padding, max-width) gelembung AI dan karyawan di halaman wawancara dengan nilai sebelum refaktor.

### 3.5 B5 `UiMenu` + chip status INA (IN-8)

Antarmuka:

```
UiMenu props: items: { value: string; label: string }[]; label: string (nama aksesibel tombol);
       triggerClass?: string; disabled?: boolean
       emit: select(value)      slot default: isi tombol pemicu
```

Perilaku (modern-web-guidance `menu`, APG menu button):
- Pemicu `<button type="button" aria-haspopup="menu" :aria-expanded>` dengan `commandfor`/`command="toggle-popover"`; menu `<div popover="auto" role="menu">` tepat setelah pemicu, berisi `<button role="menuitem" tabindex="-1">`.
- `focusgroup` hanya didukung Chrome 150, jadi jalur cadangan panduan dipakai untuk semua peramban: peran `menu`/`menuitem` eksplisit dan skrip untuk ArrowUp/ArrowDown (melingkar), Home, End.
- Buka dengan Enter/Space (native lewat invoker) → fokus ke butir pertama; ArrowDown pada pemicu membuka dan masuk; klik penunjuk membuka tanpa memindahkan fokus. Escape (light dismiss native) menutup dan fokus kembali ke pemicu. Tab menutup menu (`focusout` ke luar menu). Memilih butir: `emit('select')`, tutup, fokus ke pemicu.
- `aria-expanded` disetel hanya di event `toggle`.
- Posisi: CSS anchor positioning (`position-area: block-end span-inline-end` + `position-try-fallbacks: flip-block`), dibungkus `@supports (position-area: block-end)`; tanpa dukungan, posisi dihitung di event `toggle` (`position: fixed`, `left/top` di bawah pemicu, dijepit ke viewport). Menu berada di top layer, jadi tidak terpotong wadah tabel yang bergulir.
- Tanpa animasi (opsional di panduan).
- Pemanggil INA: `manage` → `UiMenu` dengan pemicu bergaya chip (`el-chip el-chip--{tone}` + ikon `expand_more`), `label="Status {judul}: {status}. Ubah status"`, item = `NEXT_STATUS[status]`. Bukan `manage` → `UiChip` (bukan lagi `UiStatus`) dengan nada yang sama. Nada: `new` training, `in_progress` review (c-rv mockup), `done` success (c-ok), `rejected` neutral.
- `changeStatus(a, status)` menerima nilai langsung; galat → `formErrors` seperti sekarang (tidak ada `select` yang perlu dikembalikan).
- KPI "klik status untuk ubah" tetap.

### 3.6 B6 `UiSwitch` + tata letak Tenant (TEN-4, TEN-3)

`UiSwitch`:

```
props: modelValue: boolean; label: string; disabled?: boolean   emit: update:modelValue(boolean)
→ <button type="button" role="switch" :aria-checked="String(modelValue)" :aria-label="label" class="el-switch" :class="{ 'is-on': modelValue }"><i/></button>
```

- Tampilan `.sw2` mockup: 40×22, radius 11, latar `surface-3`, aktif `primary`, kenop putih 16px bergeser 3→21px (transisi hanya di `prefers-reduced-motion: no-preference`). Fokus `:focus-visible` outline 2px primary. Nonaktif: opasitas 0.38, `cursor: not-allowed`.
- Pilihan tombol `role="switch"` (APG) dan bukan `<input type="checkbox" switch>` (panduan `switch`): atribut `switch` hanya didukung Safari, sehingga di Chromium tetap butuh polyfill/peran manual; tiket meminta `role="switch"` + `aria-checked` dan mockup memakai `<button>`. [Penyimpangan dari panduan, dicatat.]

Tata letak `TenantsView.vue` (mockup 1205–1216):
- Tabel tenant: `selectedKey` = id tenant terpilih; klik baris → pilih tenant (memuat modulnya). Kolom Aksi tetap ada: tombol "Modul" (cara papan ketik untuk memilih; di grid kecil diberi `aria-pressed` saat terpilih) dan "Kirim ulang undangan".
- Di bawah tabel: `div.el-grid.el-grid-2` (rata atas) berisi dua `UiCard`:
  1. "Modul untuk {nama}" (`section` berlabel): satu baris per modul: nama + chip `review` "Akses awal" (bila `earlyAccess`) dan teks kecil abu-abu `{akses} · {status}` (dipindah dari kolom tabel lama, tetap jujur soal "Menyala, menunggu langganan" dan "Dimatikan darurat"); `UiSwitch` di kanan, `label="Aktifkan {modul}"`, `modelValue = flagOn`, `disabled = !available`. Memuat → "Memuat modul…"; galat → `UiNote critical`; catatan audit tetap di bawah. Tombol "Tutup" dihapus (kartu selalu tampil seperti mockup).
  2. "Buat tenant baru": formulir yang sekarang (nama, email admin, nama admin opsional, ID tenant bila KMS, Periksa → Buat tenant, hasil slug), selalu tampil; tombol "Buat tenant baru" di toolbar tabel dan "Batal" dihapus. Ringkasan galat formulir di dalam kartu ini; galat aksi tabel (kirim ulang) tetap di atas tabel.
- Tenant pertama terpilih bawaan (sudah ada: `autoOpened`, gap C8) dan tenant yang baru dibuat langsung terpilih dan modulnya tampil (C8). "Pertahankan centang 8 modul (C8)" dibaca sebagai perilaku C8 ini: spek demo 25 Nov §C8 mencatat form mockup tidak punya centang modul; delapan sakelar modul tampil tanpa klik untuk tenant terpilih, termasuk tenant baru. Form tidak ditambah field.
- R8-1 (Super Admin hanya memulihkan Admin Tenant) ada di API dan `UsersView`; tidak disentuh.
- NFR-01 (PR #69): grid dua kolom menjadi satu kolom di bawah 720px (aturan `el-grid-2` yang ada); tabel tenant tetap di wadah gulir `UiDataTable`. Wadah gulir tabel modul `sa__scroll` dihapus karena tabel modul diganti daftar; `nfr-ponsel.spec.ts` harus tetap hijau (tanpa gulir horizontal halaman pada 390px).

### 3.7 B7 kartu status modul Dashboard (D4)

Data yang ada di `GET /api/dashboard`: `modules[].active`, `modules[].parts[]` (LNA: cca/dna/tna/ina aktif atau tidak), `kpis.employeesAnalyzed`, `people`. Tidak ada angka per modul untuk LI, LD, LIM, CP.

Susunan kartu (tinggi seragam, `UiCard` flex kolom; baris bawah `margin-top: auto`):
1. Chip status + "Modul n" (sudah).
2. Judul + deskripsi (sudah).
3. Baris batang dengan tinggi tetap 8px:
   - LNA aktif, `employeesAnalyzed` bukan null, `people > 0`: `UiProgressBar value = round(employeesAnalyzed / people × 100)`, label "Pegawai dianalisis".
   - Selain itu: wadah kosong setinggi batang (`aria-hidden="true"`), **bukan** batang 0% (batang 0% berarti angka "nol", yang tidak benar).
4. Metrik + Buka:
   - LNA dengan angka: "{n} dari {people} pegawai dianalisis" (definisi sama dengan KPI "Pegawai dianalisis").
   - Modul aktif lain: daftar bagian aktif bila ada (LNA tanpa angka: "CCA · DNA · TNA · INA"), selain itu "Belum ada metrik".
   - Modul belum aktif: "Modul belum aktif".
   - "Buka" di kanan bila rute bisa dibuka (sudah).
- Nada chip tetap (aktif `success`, belum `neutral`); tidak ada status "Baru/Konsep" karena API tidak mengirimnya.
- Dashboard tim (atasan) memakai kartu yang sama; `people` sudah dibatasi `visibleEmployeeScope()` di API.

### 3.8 B8 SSO di halaman Masuk (LG-01)

Kondisi: tombol "Masuk dengan SSO perusahaan" sudah ada di balik `ssoEnabled` (flag organisasi `auth.sso`, default mati; endpoint `/auth/sso/start` stub). Pada flag mati (semua tenant hari ini) tidak ada apa pun tentang SSO, sehingga UAT LG-01 mencatat "badge SSO perusahaan (mockup) tidak ditemukan".

Keputusan (PD-10 B, tidak menambah tombol mati): bila `ssoEnabled` salah, tampilkan satu baris informasi di bawah tombol utama, dengan ikon `badge` seperti mockup:

> "SSO perusahaan belum diaktifkan untuk organisasi Anda. Masuk lewat link email."

- Bukan tombol, bukan tautan; `p` biasa dengan ikon dekoratif (`aria-hidden`). Tidak ada `role="status"` (bukan perubahan dinamis yang perlu diumumkan).
- Bila `ssoEnabled` benar, tombol SSO outlined yang ada tampil dan baris informasi hilang.
- Mode kata sandi (dev/staging) memakai aturan yang sama.
- Alternatif yang ditolak: tombol SSO nonaktif (`disabled`) — terlihat seperti fitur rusak dan tidak terbaca pembaca layar di sebagian peramban; tombol aktif yang memunculkan galat — melanggar "jangan menambah tombol yang tidak berfungsi".

## 4. Data, migrasi, endpoint, flag

Tanpa migrasi, tanpa endpoint baru, tanpa flag baru (perubahan tata letak/komponen paritas, sesuai brief). Tidak ada query data bisnis yang berubah; aturan tenant, `requireSubmodule()`, `visibleEmployeeScope()` tidak tersentuh. Kode bersama yang disentuh (reviewer Andrian, aturan 7): `apps/web/src/ui/*`.

## 5. Aturan dan keputusan yang dirujuk

- R3 (p8): chip terisi per layar, `UiStatus` global tetap.
- PD-10 B: login hanya link email; SSO di balik flag `auth.sso`.
- C8 (demo 25 Nov): panel modul selalu tampil untuk tenant pertama dan tenant baru; form tanpa centang.
- R8-1: tidak disentuh.
- B0 §4/§11: komponen bersama di `ui/`, ditampilkan di `/ui-kit`; sakelar ditunda B0 sampai paket pertama yang butuh (paket ini).
- K-D3 (gaps-shell): metrik modul butuh data API; paket ini hanya memakai data yang ada.

## 6. Test (ditulis dulu, merah lalu hijau)

E2E Playwright (API di-mock `page.route`):
- `ui-kit.spec.ts`: (a) `UiSwitch` peran `switch`, `aria-checked` berubah lewat klik dan Space, nonaktif tidak berubah; (b) `UiMenu` keyboard: Tab ke pemicu tidak membuka, ArrowDown membuka dan fokus butir pertama, ArrowUp melingkar ke butir terakhir, End/Home, Enter memilih (hasil tampil) dan fokus kembali ke pemicu, Escape menutup dan fokus kembali, `aria-expanded` sinkron; klik penunjuk membuka; (c) `UiBreadcrumb` pemisah tidak ada di pohon aksesibilitas (tidak ada teks "›" di markup) dan butir terakhir `aria-current="page"`; (d) `UiChoiceGroup` + `UiChatBubble` tampil di ui-kit.
- `lim.spec.ts`: breadcrumb "Learning Impact Measurement" (`nav` "Lokasi"); status antrean berupa chip (`.el-chip`) dengan teks; tidak ada `.el-status` di LIM; label "Tanggal wawancara ulang" dan "Rencana" memakai `UiField` (`label[for]`).
- `improvement-needs.spec.ts`: HR membuka menu status lewat chip, memilih "Selesai" → `PATCH` dengan `status: done`; keyboard (ArrowDown, Enter); tanpa `select` status; non-manage melihat chip tanpa tombol.
- `super-admin.spec.ts`: dua kartu berdampingan di bawah tabel; tenant pertama terpilih dan delapan sakelar `role="switch"` tampil tanpa klik; klik baris tenant kedua memilihnya (`aria-checked` mengikuti `flagOn`), sakelar memanggil `PUT` modul; chip "Akses awal"; formulir "Buat tenant baru" selalu tampil; tenant baru langsung terpilih (C8).
- `dashboard.spec.ts`: kartu LNA menampilkan batang + "n dari m pegawai dianalisis"; modul tanpa data tidak punya `progressbar` dan menampilkan "Belum ada metrik"/"Modul belum aktif"; tinggi lima kartu sama.
- `login.spec.ts`: flag SSO mati → teks "SSO perusahaan belum diaktifkan…" tampil, tidak ada tombol SSO; flag menyala → tombol SSO tampil, teks informasi tidak.
- `iv.spec.ts` / `lim-wawancara-ulang.spec.ts` / `cca-wawancara.spec.ts`: gaya terhitung gelembung (`border-radius`, latar, `max-width`) sama dengan nilai sebelum refaktor; pilihan jawaban `.el-ac` tetap tombol dalam `role="group"` "Pilihan jawaban".
- `nfr-ponsel.spec.ts` (PR #69) tetap hijau.
- Snapshot visual: `ui-kit-*.png` dan `dashboard-hr-*.png` diperbarui (komponen baru; baris batang D4). Snapshot lain tidak boleh berubah.

## 7. Daftar perubahan berkas

- [ ] `apps/web/src/ui/UiBreadcrumb.vue`: pemisah CSS.
- [ ] `apps/web/src/ui/UiSwitch.vue` (baru).
- [ ] `apps/web/src/ui/UiMenu.vue` (baru).
- [ ] `apps/web/src/ui/UiChatBubble.vue` (baru).
- [ ] `apps/web/src/ui/UiChoiceGroup.vue` (baru).
- [ ] `apps/web/src/ui/index.ts`: ekspor empat komponen baru.
- [ ] `apps/web/src/screens/ui-kit/UiKitView.vue`: contoh empat komponen baru.
- [ ] `apps/web/src/screens/b15-lim/{LearningImpactView,ReinterviewResult,ReinterviewView,ReinterviewSession}.vue`, `labels.ts`: breadcrumb, chip, `UiField`, `UiChatBubble`.
- [ ] `apps/web/src/screens/b6-iv/PercakapanWawancara.vue`, `iv.css`: `UiChatBubble`; hapus CSS gelembung/pilihan lokal yang sudah pindah.
- [ ] `apps/web/src/screens/b10-core-competencies/InterviewSession.vue`: `UiChatBubble`, `UiChoiceGroup`.
- [ ] `apps/web/src/screens/b9-ina/ImprovementNeedsView.vue`: `UiMenu` chip status.
- [ ] `apps/web/src/screens/b12-super-admin/TenantsView.vue`: dua kartu, `UiSwitch`, baris bisa dipilih.
- [ ] `apps/web/src/screens/b3-dashboard/DashboardView.vue`: kartu 3 baris + batang/metrik.
- [ ] `apps/web/src/views/LoginView.vue`: informasi SSO.
- [ ] E2E di bagian 6 + snapshot yang diperbarui.
- [ ] `CONTEXT.md`: istilah "Akses awal" (langkah 0).
- [ ] `docs/designs/paritas-mockup/gaps-*.md`: baris X-2, X-3, X-4, T3, IN-8, TEN-3, TEN-4, D4 → **Ditutup** (rujukan spek ini); LG-01 dicatat di `gaps-shell.md` bagian login.
- [ ] `docs/designs/poc30-pb-pr.md`.

## 8. Asumsi dan risiko

- [⚠️ BELUM TERVERIFIKASI] Chromium Playwright mendukung invoker command (`commandfor`); bila tidak, `UiMenu` memakai `popovertarget` (cadangan panduan). Diverifikasi oleh test keyboard ui-kit.
- [⏳ DITERIMA] P-A mungkin mengubah `PercakapanWawancara.vue`/`iv.css` (mode suara). Perubahan B4 di berkas itu dibatasi pada elemen gelembung; konflik merge, bila ada, kecil dan diselesaikan sesi induk. Test: `iv.spec.ts`, `iv-suara.spec.ts`.
- [⏳ DITERIMA] Snapshot visual `ui-kit` dan `dashboard-hr` diperbarui di mesin ini; toleransi 2% sama untuk CI.
- [⏳ DITERIMA] Varian `.rad` T3 tidak dibuat (tanpa pemakai); T3 ditutup dengan catatan.

## 9. Review egm

(diisi langkah 2–3)

## 10. Drift

(diisi langkah 6)
