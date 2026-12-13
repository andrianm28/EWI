# POC 30 Nov paket P-B: komponen bersama dan shell (tiket B1–B8)

Status: spek paket, 30 Nov 2026, direvisi setelah review spek egm (bagian 10). Branch lokal `poc30/pb`.

## 0. Konteks dan istilah

- **Basis kode**: branch `claude/project-thread-scbrmb` ("scbrmb") commit f9d500b, ditambah PR #69 (`claude/project-thread-u6ix2m` head 0ed75be, NFR-01 ponsel 390 px) yang digabung ke `poc30/pb` atas permintaan sesi induk karena mengubah `TenantsView.vue`; sesi induk menggabungkan `poc30/pb` bersama paket lain ke `claude/project-thread-kbo9sg`.
- **Sesi induk**: thread proyek yang membagi pekerjaan 30 Nov ke paket P-A..P-D dan menggabungkan hasilnya.
- **Nama tiket vs folder**: B1–B8 di spek ini adalah nomor tiket paket P-B (`/mnt/project-files/elgos-eksekusi/poc-selesai-30nov/daftar-sisa.md`). Layar disebut dengan nama foldernya (`screens/b6-iv`, `screens/b15-lim`, …), yang berasal dari paket bangun 19 Nov (B0–B19) dan tidak berhubungan dengan nomor tiket.
- **Sumber gap**: `docs/designs/paritas-mockup/gaps-shell.md` (T3, D4), `gaps-modul.md` (X-2, X-3, X-4), `gaps-lna.md` (IN-8), `gaps-peran.md` (TEN-3, TEN-4); UAT LG-01 di `/mnt/project-files/elgos-eksekusi/demo-25nov/uat/hasil-uat.json` (catatan "badge SSO perusahaan (mockup) tidak ditemukan").
- **Mockup**: `/mnt/project-files/elgos-eksekusi/mockup-final-pak-eji/project/Main.dc.html` (tidak di repo; nomor baris di bawah merujuk berkas itu).
- **Keputusan yang dirujuk**: R3 = chip terisi per layar, `UiStatus` global tetap ([p8-keputusan-r1-r22.md](paritas-mockup/p8-keputusan-r1-r22.md)); P7 = paket paritas sisa yang sudah memasang chip dan `UiField` di LD ([p7-sisa.md](paritas-mockup/p7-sisa.md)); PD-10 B = keputusan user 19 Nov: masuk produksi hanya lewat link email, SSO perusahaan di balik flag organisasi `auth.sso` ([b1-login.md](b1-login.md)); C8 = gap demo 25 Nov "modul tenant terlihat tanpa klik" ([demo-25nov-aksi-mockup.md](demo-25nov-aksi-mockup.md) §C8); K-D3 = metrik modul dashboard butuh data API (`gaps-shell.md`).
- **modern-web-guidance**: panduan praktik web dari CLI `npx modern-web-guidance@latest retrieve <id>` (plugin `modern-web-guidance`); yang dipakai: `menu`, `switch`, `breadcrumbs`.
- **Akses awal**: label modul tenant (lihat `CONTEXT.md`). **CC** = layar Core Competencies (`screens/b10-core-competencies`); CCA = submodul asesmennya.
- Langkah 0–7 = alur egm di brief proyek (0 domain, 1 spek, 2 review spek, 3 triase, 4 TDD, 5 review diff, 6 drift, 7 badan PR).

## 1. Tujuan

| Tiket | Gap | Hasil |
| --- | --- | --- |
| B1 | X-3 | `UiBreadcrumb` di semua layar modul yang di mockup punya breadcrumb. Sisa satu-satunya: LIM. |
| B2 | X-2 | Status di LIM memakai chip terisi `UiChip` seperti mockup. LD sudah (P7). |
| B3 | X-4 | Label LIM yang membungkus `select`/`input` diganti `UiField`. LD sudah (P7). |
| B4 | T3 | `UiChatBubble` (`.msg.ai/.msg.me`) dan `UiChoiceGroup` (`.ac`) di `ui/`, dipakai CC (`b10`) dan LIM (`b15`). `b6-iv` menyusul setelah P-A digabung (bagian 3.4). |
| B5 | IN-8 | Chip status INA yang bisa diklik membuka menu status berikut (`UiMenu`, pola menu button WAI-ARIA), menggantikan `select` native. |
| B6 | TEN-4, TEN-3 | `UiSwitch` (`role="switch"`, `aria-checked`); panel modul tenant dengan sakelar + chip "Akses awal"; dua kartu berdampingan di bawah tabel; tenant pertama terpilih; baris bisa dipilih. |
| B7 | D4 | Kartu status modul Dashboard seragam 4 baris (chip/Modul n · judul+deskripsi · batang · metrik+Buka), tanpa angka palsu. |
| B8 | LG-01 | Halaman Masuk memberi informasi SSO perusahaan secara jujur; login tetap hanya link email. |

**Bukan sasaran:** API, migrasi, flag baru; B9/S3; layar EliteMentor mockup baris 900 (milik EliteMentor); panel asisten B17 (`b17-msg`, mockup 1240–1242) dan percakapan verifikasi INA (`verif__turn`, `ActionVerificationView.vue`) untuk B4; isi layar paket lain (P-A suara/check-in, P-C LNA/peran, P-D DraftView/LD-4/LD-10/Admin).

## 2. Baris mockup

| Tiket | Baris | Isi |
| --- | --- | --- |
| B1 | 1014 | `<div class="bc">Learning Impact Measurement</div>` |
| B2 | 1029 (Cakupan), 1043 (Kesimpulan), 1051 (Kekuatan bukti), 1067 (status antrean), 1090/1091 (tag sumber + temuan benchmark), 1098 (indikator bisnis), 1106 (ringkasan bukti); data 1550–1588 | `.chip c-ok/c-rv/c-er/c-n` |
| B4 | CSS `.msg`, `.msg.ai`, `.msg.me`, `.ac`; 1080–1081 (LIM) | Gelembung dan pilihan jawaban |
| B5 | 717–718 (render), 1953–1955 (`inaItems`) | `<button class="chip {{ i.chip }}" onClick="{{ i.toggle }}">`: Berjalan c-rv ⇄ Selesai c-ok |
| B6 | 1205–1216, CSS `.sw2` | Tabel tenant (baris `lk`), grid `g2`: kartu modul (`sw2` + `c-rv` "Akses awal"), kartu "Buat tenant baru" |
| B7 | 244–253, 1783–1789 | Kartu modul: chip, h3+deskripsi, `.bar`, metrik + Buka |
| B8 | 187 | Tombol outlined ikon `badge` "Masuk dengan SSO perusahaan" |

## 3. Rancangan

### 3.1 B1 breadcrumb LIM

`ui/UiBreadcrumb.vue` sudah dipakai di semua layar modul lain (CC, DNA, TNA, IV, Tinjauan, INA, LI ×4, LD, CP, Wawancara AI); tidak ada lagi gaya lokal `cc-crumb`/`tna-bc` di `screens/`. Perubahan hanya: LIM memakai `UiBreadcrumb` satu butir "Learning Impact Measurement" di atas H1 (mockup 1014 juga satu butir). Komponen tidak diubah (pemisah sudah `aria-hidden`).

### 3.2 B2 chip status LIM

Tipe nada di `screens/b15-lim/labels.ts` diganti `ChipTone` (tidak ada peta nada baru). Nilai per kunci, dari data mockup:

| Peta | Kunci → nada chip |
| --- | --- |
| `COVERAGE` | measured success (c-ok), partial review (c-rv), missing neutral |
| `VERDICT` | terkonfirmasi success, retensi_turun critical (c-er), belum_diukur neutral (c-n) |
| `STRENGTH` | strong success, moderate review (c-rv, "Indikasi sedang" 1563–1564), weak review, no_data neutral |
| `QUEUE_STATUS` | none neutral (`QST` c-n; sebelumnya warning, berubah sengaja), scheduled review (c-rv), done success |
| `RETENTION` | retention_drop critical, confirmed success, missing neutral |
| `APPLICATION` | application_gap review, applied success, missing neutral |
| `STATUS` (`ReinterviewView.vue`, daftar wawancara ulang karyawan) | open training, in_progress review, completed success |
| tag sumber benchmark (`ReinterviewResult.vue`) | neutral (`chip c-n`, 1090) |

`UiStatus` → `UiChip` di `LearningImpactView.vue`, `ReinterviewResult.vue`, `ReinterviewView.vue`. Teks status tetap di dalam chip. Kontras: nada chip yang sama sudah dipakai LI/LD; tidak ada token baru. [⏳ DITERIMA] kontras tidak diuji ulang otomatis (repo tidak memasang axe); risiko sama dengan chip LI/LD yang sudah ditinjau.

### 3.3 B3 label LIM

- Pemilih rencana (tetap hanya bila `plans.length > 1`) → `UiField id="lim-rencana" label="Rencana"`; teks kecil `lim-small` dipertahankan di wadah. `.lim-plan` diganti `align-items: end` supaya tombol "Rencana baru" sejajar dengan select.
- "Tanggal wawancara ulang" → `UiField id="lim-tanggal"`. `.lim-row` sudah `align-items: end`.
- `PlanForm.vue` (`fieldset` + `legend`) tidak diubah.

### 3.4 B4 `UiChatBubble` dan `UiChoiceGroup`

Antarmuka:

```
UiChatBubble  props: from: 'ai' | 'me'; who?: string    slot: isi
UiChoiceGroup props: options: string[]; label: string; disabled?: boolean    emit: choose(option)
```

- Gaya disalin dari `screens/b6-iv/iv.css` (`.iv-msg`, `.iv-msg--ai/--me`, `.iv-acs`, `.iv-ac`): gelembung radius 16 dengan sudut 4 di sisi pengirim, padding 12px 16px, max-width 78%, font 14px, `small` 11px; AI latar `surface-2`, karyawan latar `primary` teks `on-primary`; pilihan min-height 36, padding 8px 14px, radius 8, garis `outline`, latar `surface-card`.
- Pemakai: CC `InterviewSession.vue` (gelembung + pilihan, ganti `iv-msg`/`iv-ac`) dan LIM `ReinterviewSession.vue` (gelembung, dan pilihan jawaban yang kini `UiButton outlined` menjadi `UiChoiceGroup` seperti `.ac` mockup 1081). Dua paket → syarat T3 "≥2 paket" terpenuhi.
- `screens/b6-iv/PercakapanWawancara.vue` dan `iv.css` **tidak** diubah di paket ini: P-A sedang mengubah mode suara di berkas itu, dan iv.css punya selektor saudara (`.iv-acs + .iv-answer`, `.iv-chat + .iv-msg--pending`, `.iv-msg--pending.iv-msg--me`) serta tombol Ubah di dalam gelembung. [⏳ DITERIMA] gaya gelembung untuk sementara ada di dua tempat (iv.css untuk b6, `UiChatBubble` untuk b10/b15); migrasi b6 dicatat sebagai sisa T3 setelah P-A digabung.
- `b10`/`b15` tetap mengimpor `../b6-iv/iv.css` untuk kelas tata letak lain (`iv-chat`, `iv-actions`, `iv-answer`). Karena `.iv-acs + .iv-answer` tidak lagi cocok, `UiChoiceGroup.vue` membawa satu aturan `.el-acs + .iv-answer { margin-top: 0 }` (padanan aturan iv.css): jarak grup ke isian tetap 8px dari margin bawah grup, sama dengan sebelumnya (diperbarui setelah review diff; semula dua salinan di layar).
- Varian `.rad` tidak dibuat (tidak ada pemakai). Bukti tanpa beda tampilan: test e2e membandingkan gaya terhitung dengan nilai literal di atas.

### 3.5 B5 `UiMenu` dan chip status INA

Mockup memakai chip toggle dua keadaan (Berjalan ⇄ Selesai). ELGOS punya empat status dengan 1–3 tujuan sah (`NEXT_STATUS`, `api/ina.ts`, sama dengan `TRANSITIONS` API), jadi toggle tidak cukup; daftar tiket meminta menu bersama (`daftar-sisa.md` P-B B5 "chip status INA dengan menu (komponen menu bersama)"). Karena itu chip membuka menu.

Antarmuka:

```
UiMenu props: items: { value; label }[]; label (nama aksesibel pemicu dan menu); chip?: ChipTone; disabled?; pending?
       emit: select(value)   slot: isi pemicu   atribut lain → pemicu (inheritAttrs: false)
```

Perilaku (modern-web-guidance `menu`, APG menu button):
- Pemicu `button[aria-haspopup=menu][aria-expanded][aria-controls]` dengan `popovertarget` (jalur cadangan panduan untuk invoker command; dukungan lebih panjang dari `commandfor`). Menu `div[popover=auto][role=menu]` tepat setelah pemicu, dinamai `aria-labelledby` pemicu; butir `button[role=menuitem][tabindex=-1]`. Id unik per instans dari `useId()`.
- `focusgroup` baru di Chrome 150, jadi peran eksplisit dan skrip panah dipakai untuk semua peramban.
- Papan ketik vs penunjuk: klik yang berasal dari Enter/Space punya `event.detail === 0` → menu dibuka dan fokus ke butir pertama di event `toggle`; klik penunjuk membuka tanpa memindah fokus. ArrowDown pada pemicu membuka (lewat `click()`) dan masuk. Di menu: ArrowUp/ArrowDown melingkar, Home, End; Tab menutup dan fokus lanjut ke elemen berikut (tidak kembali ke pemicu). Tab pada pemicu saat menu terbuka (dibuka klik penunjuk) juga menutup. Escape: light dismiss bawaan, fokus kembali ke pemicu; klik luar: light dismiss. Memilih: `emit('select')`, tutup, fokus ke pemicu. `aria-expanded` disetel di event `toggle`. Fokus pindah ke luar menu (`focusout` dengan `relatedTarget` di luar) menutup menu; di Safari `relatedTarget` bisa null, menu lalu ditutup light dismiss saat klik berikutnya.
- Posisi: anchor positioning dengan `anchor-name`/`position-anchor` unik per instans (gaya inline), dibungkus `@supports (position-area: block-end)`. Tanpa dukungan: posisi `fixed` dihitung saat dibuka dan menu ditutup bila halaman digulir. Menu di top layer, tidak terpotong wadah tabel.
- `UiDataTable`: `[role="menu"]` dan `[popover]` ditambah ke daftar elemen interaktif supaya klik di menu (termasuk padding) tidak membuka formulir ubah baris INA.
- INA: level `manage` → `UiMenu` dengan `chip` = nada status (pemicu chip terisi 12px/500 + ikon `expand_more`, keduanya di dalam `UiMenu`), label "Status {judul}: {status}. Ubah status", item `NEXT_STATUS[status]`; `pending` selama `PATCH` berjalan (`aria-disabled`, pemicu tetap terfokus, menu tidak dibuka; bukan `disabled` yang menjatuhkan fokus). Galat ubah status di ringkasan galat halaman sendiri, tidak di ringkasan formulir yang mungkin terbuka. Level lain, atau status tanpa tujuan, → `UiChip` statis. Nada: new training, in_progress review (c-rv), done success (c-ok), rejected neutral.
- [⏳ DITERIMA] Hanya Chromium yang terpasang untuk e2e; Firefox/WebKit tidak diuji otomatis (popover + `popovertarget` Baseline 2025).

### 3.6 B6 `UiSwitch` dan tata letak Tenant

`UiSwitch` props `modelValue`, `label`, `disabled?`, `pending?` (`aria-disabled`, tetap terfokus); emit `update:modelValue`. Tombol `role="switch"` + `aria-checked` (APG, sesuai tiket dan `<button class="sw2">` mockup). Bukan `<input type="checkbox" switch>` (panduan `switch`): atribut `switch` hanya Safari, di Chromium tetap butuh peran manual. Tampilan `.sw2`: 40×22, radius 11, `surface-3`/`primary`, kenop 16px dengan `--el-shadow-sm`; kenop mati `--el-outline` dan trek mati bergaris `--el-outline` (inset 1px), kenop menyala `--el-on-primary` (review egm integrasi 30 Nov, WCAG 1.4.11 kontras >= 3:1; token `--el-thumb` dihapus); transisi hanya bila `prefers-reduced-motion: no-preference`; fokus outline 2px; nonaktif opasitas 0.38. Atribut lain (mis. `aria-describedby`) diteruskan.

`TenantsView.vue` (mockup 1205–1216):
- Tabel: `selectedKey` = tenant terpilih (latar baris), klik baris memilih. Tombol "Modul" di kolom Aksi tetap sebagai cara papan ketik dan memberi `aria-pressed="true"` pada tenant terpilih, sehingga pilihan tidak hanya warna. Klik ulang baris terpilih memuat ulang modulnya.
- Di bawah tabel `el-grid-2` rata atas (satu kolom di bawah 720px):
  1. Kartu `section` "Modul untuk {nama}". Pergantian tenant diumumkan lewat wilayah `aria-live="polite"` tersembunyi yang selalu ada di luar kartu (review diff: live region di dalam `v-if` tidak mengumumkan pilihan pertama). Satu baris per modul: nama + chip `review` "Akses awal", baris kecil `{akses} · {status}` (status tetap `UiStatus` berikon agar "Dimatikan darurat" tetap bernada peringatan), sakelar di kanan (`label="Aktifkan {modul}"`, lebih deskriptif dari mockup yang memakai nama modul; `aria-describedby` ke baris kecil). Tanpa tenant: kartu "Modul tenant" berisi "Pilih tenant di tabel untuk melihat modulnya."
  2. Kartu `section` "Buat tenant baru": formulir yang sama (nama, email, nama admin opsional, ID tenant bila KMS, Periksa → Buat tenant), selalu tampil; tombol "Buat tenant baru" dan "Batal" dihapus. Setelah berhasil formulir dikosongkan (`checked = null`).
- Sakelar tidak optimis: semua sakelar `pending` (`aria-disabled`) selama `PUT` berjalan, sehingga sakelar yang ditekan tetap terfokus; nilai baru dari jawaban API; galat → nilai lama tetap + `UiNote critical`. Token permintaan: bila tenant terpilih berganti sebelum jawaban, jawaban (dan galat) tidak ditulis ke panel tenant baru.
- Galat formulir (`formErrors`) dan galat aksi tabel (`errors`, kirim ulang undangan) dipisah. Pesan bentuk data modul salah: "Data modul tidak bisa dibaca. Pilih tenant lagi atau muat ulang halaman." (tidak ada lagi tombol Tutup).
- C8: tenant pertama terpilih bawaan dan tenant baru langsung terpilih (sudah ada, dipertahankan). Brief P-B "pertahankan centang 8 modul di form Buat tenant (gap C8)" dibaca sebagai perilaku C8 ini: spek demo 25 Nov §C8 mencatat form mockup tidak punya centang modul.
- R8-1 di API dan `UsersView` tidak disentuh. NFR-01: wadah gulir tabel modul lama dihapus karena diganti daftar.

### 3.7 B7 kartu status modul Dashboard

Batang di mockup adalah angka contoh (70/35/45/30/10) dengan kalimat kemampuan yang memuat angka contoh; API B3 hanya mengirim `active`, `parts` (LNA), `kpis.employeesAnalyzed`, `people`. Tiket meminta batang/metrik dari data yang ada dan baris konsisten tanpa angka palsu:

| Kasus | Baris batang | Baris metrik |
| --- | --- | --- |
| LNA aktif, `employeesAnalyzed` ada, `people > 0` | `UiProgressBar` = min(100, round(employeesAnalyzed/people×100)), label "Pegawai dianalisis" | "{n} dari {people} pegawai dianalisis" |
| LNA aktif tanpa angka | ruang kosong setinggi batang (`aria-hidden`) | bagian aktif ("CCA · DNA · TNA · INA") |
| Modul lain aktif | ruang kosong | "Metrik modul belum tersedia di dashboard" |
| Belum aktif | ruang kosong | "Modul belum aktif" |

Ruang kosong, bukan batang 0% (0% berarti angka nol). Kartu `display:flex; column`, baris metrik `margin-top:auto`, grid kartu `grid-auto-rows: 1fr` sehingga tinggi seragam. Ikon chip dihapus (mockup tanpa ikon; teks status tetap). Dashboard tim memakai kartu yang sama (`people` sudah dibatasi `visibleEmployeeScope()` di API).

### 3.8 B8 informasi SSO di halaman Masuk

Keadaan SSO tiga: `unknown` (organisasi kosong, sedang ditanya, atau API gagal), `on`, `off` (API menjawab `sso: false` untuk organisasi yang terisi).

| Keadaan | Tampil |
| --- | --- |
| `on` | tombol outlined "Masuk dengan SSO perusahaan" (yang ada; endpoint masih stub, [⏳ DITERIMA] di luar paket) |
| `off` | baris info berikon `badge`: "SSO perusahaan tidak aktif untuk kode organisasi ini. Masuk lewat link email." (mode kata sandi: "… Masuk dengan kata sandi atau link email.") |
| `unknown` + organisasi kosong | baris info: "Masuk dengan SSO perusahaan tersedia bila diaktifkan admin organisasi Anda." |
| `unknown` lain (sedang ditanya / API gagal) | tidak ada |

Baris info `p` biasa di bawah tombol (sebelum teks bantuan link), ikon `aria-hidden`, tanpa `role="status"`: isinya keterangan sekunder yang terbaca berurutan, dan live region akan menyela setiap kali organisasi diketik. Tidak ada tombol SSO nonaktif atau tombol yang memunculkan galat. Kalimat `off` tidak menyatakan organisasinya ada: API sengaja menjawab `sso: false` juga untuk kode yang tidak dikenal (tidak membocorkan daftar tenant), jadi kalimat menyebut "kode organisasi ini" (diperbarui setelah review diff). Pertanyaan SSO memakai token permintaan (jawaban untuk kode lama yang datang terlambat diabaikan) dan pengatur waktu dibersihkan saat layar ditutup; organisasi tunggal dari picker hanya ditanya sekali. Catatan UAT LG-01: badge SSO mockup ditampilkan sebagai informasi, bukan tombol (PD-10 B).

## 4. Data, migrasi, endpoint, flag

Tanpa migrasi, endpoint, atau flag baru (perubahan tata letak/komponen paritas). Query dan aturan tenant, `requireSubmodule()`, `visibleEmployeeScope()` tidak tersentuh. Kode bersama yang disentuh (reviewer Andrian, CLAUDE.md aturan 7): `apps/web/src/ui/*` termasuk `UiDataTable.vue`.

## 5. Test (merah dulu, lalu hijau)

E2E Playwright, API di-mock (`page.route`):
- `ui-kit.spec.ts`: sakelar (peran, `aria-checked` lewat klik dan Space, nonaktif); menu (Tab tidak membuka, ArrowDown membuka dan masuk, panah melingkar, Home/End, Enter memilih + fokus ke pemicu, Escape menutup + fokus ke pemicu, klik penunjuk membuka tanpa memindah fokus, dua menu di halaman yang sama punya id berbeda; pemicu chip 12px/500, atribut diteruskan ke pemicu, Tab dari pemicu menutup); gelembung dan pilihan jawaban (perilaku grup; gaya `.el-msg--me` dan `small` 11px = nilai literal).
- `cca-wawancara.spec.ts`, `lim-wawancara-ulang.spec.ts`: gaya terhitung gelembung AI dan pilihan jawaban = nilai literal 3.4.
- `super-admin.spec.ts`: dua kartu berdampingan di bawah tabel; tenant pertama terpilih; klik baris memilih; sakelar memanggil `PUT`; nonaktif selama berjalan; jawaban tenant lama tidak menimpa tenant baru; chip Akses awal; formulir selalu tampil dan dikosongkan setelah berhasil; C8.
- `improvement-needs.spec.ts`: chip membuka menu dengan transisi sah; klik pilihan → `PATCH`; keyboard; Escape; klik di menu tidak membuka formulir; level baca melihat chip statis.
- `lim.spec.ts`: breadcrumb; status antrean chip; tanpa `.el-status`; `UiField` untuk Rencana dan Tanggal.
- `dashboard.spec.ts`: empat kasus tabel 3.7; tinggi kartu seragam.
- `login.spec.ts`: tiga keadaan tabel 3.8.
- `nfr-ponsel.spec.ts` tetap hijau.
- Snapshot yang diperbarui: `ui-kit-terang/gelap.png` (bagian baru), `dashboard-hr-terang/gelap.png` (kartu modul). Snapshot lain tidak boleh berubah.

E2E dijalankan dengan config lokal tak dikomit (port 4194, `reuseExistingServer: false`) karena port 4174 dipakai worktree paket lain.

## 6. Daftar perubahan berkas

- [x] `apps/web/src/ui/UiSwitch.vue` (baru), `UiMenu.vue` (baru), `UiChatBubble.vue` (baru), `UiChoiceGroup.vue` (baru), `index.ts`, `UiDataTable.vue` (daftar elemen interaktif).
- [x] `apps/web/src/screens/ui-kit/UiKitView.vue`: contoh empat komponen baru.
- [x] `apps/web/src/api/platform.ts`: pesan bentuk data modul.
- [x] `apps/web/src/screens/b12-super-admin/TenantsView.vue`.
- [x] `apps/web/src/screens/b9-ina/ImprovementNeedsView.vue`.
- [x] `apps/web/src/screens/b15-lim/{LearningImpactView,ReinterviewResult,ReinterviewView,ReinterviewSession}.vue`, `labels.ts`, `lim.css`.
- [x] `apps/web/src/screens/b10-core-competencies/InterviewSession.vue`.
- [x] `apps/web/src/screens/b3-dashboard/DashboardView.vue`.
- [x] `apps/web/src/views/LoginView.vue`.
- [x] `apps/web/src/style.css`: token `--el-shadow-sm` (`--el-thumb` dihapus saat integrasi, kenop memakai `--el-outline`/`--el-on-primary`) (terang dan gelap; review standar).
- [x] E2E (bagian 5) dan snapshot; `demo-alur.spec.ts` mengikuti kartu modul TEN-3/TEN-4.
- [x] `CONTEXT.md` (istilah Akses awal), `docs/designs/b0-fondasi-ui.md` §4 (komponen baru), `docs/designs/paritas-mockup/gaps-*.md` (X-2, X-3, X-4, T3, IN-8, TEN-3, TEN-4, D4 → Ditutup; LG-01 di `gaps-shell.md`), `docs/designs/poc30-pb-pr.md`.

## 7. Asumsi dan risiko

- [⏳ DITERIMA] P-A mengubah `screens/b6-iv`; paket ini tidak menyentuh berkas itu (3.4).
- [⏳ DITERIMA] Snapshot visual diperbarui di mesin ini; toleransi 2% di CI.
- [⏳ DITERIMA] Firefox/WebKit tidak diuji otomatis (3.5).
- [⏳ DITERIMA] Tombol SSO saat flag menyala masih memanggil stub (3.8, B1).
- [⏳ DITERIMA] Aturan 3 CLAUDE.md (fitur baru di balik flag): perubahan paket ini paritas tata letak mockup (kartu Tenant, kartu modul, keterangan SSO) dan tidak ditaruh di balik flag (bagian 4). Perlu persetujuan Andrian di PR.
- [⏳ DITERIMA] Aturan 7 CLAUDE.md: `src/ui/*` (komponen baru, `UiDataTable` INTERACTIVE, token `style.css`) adalah kode bersama → Andrian reviewer wajib.
- [⏳ DITERIMA] Klik ulang tenant yang sama selama `PUT` berjalan membuang jawaban `PUT` (token berganti); GET berikutnya memuat keadaan benar. Jarang, dicatat.
- [⏳ DITERIMA] Galat aksi INA lain (akses atasan, verifikasi) tetap memakai ringkasan galat formulir seperti sebelum paket ini; hanya ubah status yang dipisah.
- [⏳ DITERIMA] `UiChatBubble` menambah `align-self` (tidak ada di iv.css) supaya bekerja juga di wadah flex; di wadah grid b10/b15 tidak berpengaruh.

## 8. Drift

Langkah 6 (egm-drift-report, dibaca dari SKILL.md; spek ini vs kode di head akhir). Perbedaan yang ditemukan dan sudah dikoreksi di spek (bagian 3 dan 5 di atas) atau dicatat:

- 3.4: rencana awal "margin bawah grup 8px, `iv-answer` tetap margin atas 16px" diganti satu aturan `.el-acs + .iv-answer { margin-top: 0 }` di `UiChoiceGroup.vue` (tanpa beda tampilan dari b10 lama; semula dua salinan di layar). Spek diperbarui.
- 3.5: antarmuka `triggerClass?` diganti `chip?: ChipTone` (review standar: kelas chip tidak bocor ke layar; ikon panah ikut di komponen); `pending?` ditambah; atribut diteruskan ke pemicu; Tab pada pemicu menutup menu; `focusout` pada pemicu ditolak karena klik padding menu di dalam baris tabel memindah fokus ke baris. Spek diperbarui.
- 3.5/3.6: "nonaktif selama PATCH/PUT" berubah menjadi `pending` (`aria-disabled`): `disabled` menjatuhkan fokus dari kontrol yang baru ditekan (pola `pending` UiSegmented, B0 §4). Test merah 7e99b2c/9248fa0.
- 3.6: `aria-live` dipindah dari judul kartu (di dalam `v-if`) ke wilayah tersembunyi yang selalu ada; daftar modul tidak dirender saat galat muat.
- 3.6: kenop sakelar dan bayangan menu memakai token (`--el-thumb`, `--el-shadow-sm`, `--el-shadow`), sesuai B0 §4 "hanya memakai token".
- 3.7: LNA aktif tanpa angka dan tanpa bagian aktif → "Belum ada bagian modul yang aktif" (tabel 3.7 tidak menyebut kasus kosong). Dengan angka, kalimat bagian aktif ("DNA · TNA") tidak tampil lagi di kartu LNA; assertion lama di `dashboard.spec.ts` diganti.
- 3.8: kalimat `off` diganti "tidak aktif untuk kode organisasi ini"; token permintaan SSO dan pembersihan pengatur waktu ditambah (di luar tabel 3.8 semula).
- 5: test gaya terhitung gelembung/pilihan ada di `cca-wawancara.spec.ts` dan `lim-wawancara-ulang.spec.ts`, bukan `ui-kit.spec.ts`; ui-kit kini menguji `.el-msg--me` dan `small`. Spek diperbarui.
- 6: `style.css` dan `demo-alur.spec.ts` tidak ada di daftar semula. Ditambah.
- B0 §7 "status selalu ikon + teks" diperbarui: chip terisi tanpa ikon sah untuk status tabel/kartu (P8 R3), `UiStatus` tetap untuk status mandiri.
- Gerbang API memakai basis data `ewi_pb_test` selain `ewi_test_pb` yang diberikan: pengaman QA malam menolak nama basis data yang tidak berakhiran `_test`/`_qa` (bukan perubahan kode).

Tidak ada drift lain: B1–B3 dan B6 C8/R8-1 sesuai; tidak ada migrasi, endpoint, atau flag.

## 9. Review egm

### Review spek (ikan mas dijalankan sesi induk, 4 lensa, 30 Nov)

Sesi subagent P-B tidak punya tool Agent; sesi induk menjalankan subagent `egm-zoom-out`, `egm-comprehension`, `egm-design`, `egm-implementation-readiness` dengan bahan spek f6f6ae2, kode, mockup, dan dokumen sumber saja. Triase (`egm-resolve`):

| # | Lensa | Temuan | Keputusan |
| --- | --- | --- | --- |
| Z1 | zoom-out (berat) | B5 `UiMenu` berlebihan; mockup chip toggle; pakai `select` bergaya chip | **Tolak (CONTEST)**: `daftar-sisa.md` P-B B5 meminta "chip status INA dengan menu (komponen menu bersama)"; ELGOS punya 4 status dengan 1–3 tujuan (`NEXT_STATUS`), toggle dua keadaan tidak cukup. Bagian yang sah diperbaiki: jalur `popovertarget` (D10/R1), rincian di komponen, alasan beda dari mockup ditulis di 3.5 |
| Z2 | zoom-out (berat) | B4 `UiChoiceGroup` satu paket; konflik P-A di b6 | **Perbaiki sebagian**: b6 tidak disentuh (ditunda sampai P-A digabung); LIM memakai `UiChoiceGroup` untuk pilihan jawaban sesuai `.ac` mockup 1081 → dua paket |
| Z3 | zoom-out (berat) | B7 batang mockup = tingkat kematangan, bukan metrik | **Perbaiki sebagian**: tiket meminta batang/metrik dari data API yang ada; satu-satunya data nyata (pegawai dianalisis) dipakai untuk LNA, modul lain tanpa batang dan tanpa kalimat berangka (tabel 3.7). Kalimat kemampuan mockup ditolak karena memuat angka contoh |
| Z4/D17 | zoom-out, design | Tulis ulang pemisah breadcrumb tidak perlu | **Perbaiki**: komponen tidak diubah |
| Z5/C1/D11/R9 | semua (berat di comprehension) | Kalimat SSO salah saat organisasi kosong/memuat/galat; mode sandi | **Perbaiki**: tiga keadaan (3.8). Alasan tanpa `role="status"` ditulis ulang |
| Z6 | zoom-out | `input checkbox role=switch` | **Tolak**: mockup `<button>`, tiket meminta `aria-checked`; gaya `.sw2` langsung tanpa `appearance` |
| Z7/C6/D3/R7 | semua | Reset formulir dan pisah galat | **Perbaiki** + test |
| Z8/C3/C13/R13 | | Nomor baris dan letak `STATUS` | **Perbaiki** (bagian 2, 3.2) |
| Z9 | | Rincian implementasi di spek | **Perbaiki sebagian**: markup dipindah ke komponen; nilai acuan test tetap di spek karena jadi sumber kebenaran test |
| Z10/C7/D12/R10 | | Ikon chip dashboard, grid tinggi | **Perbaiki** (3.7) |
| Z11 | | Jangan tambah peta nada | **Perbaiki** (3.2) |
| Z12 | | Asisten juga pakai `.msg/.ac` | **Tolak**: tata letak panel beda (lebar 88%), di luar sasaran |
| C2 | comprehension | Kode "B" ganda | **Perbaiki** (bagian 0) |
| C4/D6/R5 | | LIM pilihan jawaban tidak konsisten | **Perbaiki**: diputuskan `UiChoiceGroup` |
| C5/D1 | comprehension, design (berat) | Sakelar saat PUT berjalan/gagal; tanpa token, jawaban tenant A menimpa B | **Perbaiki**: tidak optimis, nonaktif saat berjalan, token permintaan; test merah f99d5ef |
| C8/R2 | | Mekanisme Enter vs klik | **Perbaiki**: `event.detail === 0` |
| C9 | | Hubungan PR #69 | **Perbaiki** (bagian 0) |
| C10/C11/C20 | | Istilah dan path | **Perbaiki** (bagian 0) |
| C12/D4/R8 | | `aria-pressed`, pilihan hanya warna, pengumuman | **Perbaiki**: `aria-pressed` di semua ukuran, judul `aria-live` |
| C14/D7 | | Selektor saudara iv.css | **Perbaiki**: iv.css tidak diubah; selisih margin dicatat (3.4) |
| C15/R6 | | Nilai acuan test gaya | **Perbaiki** (3.4) |
| C16/D2 | comprehension, design (berat) | Klik di menu merambat ke baris INA | **Perbaiki**: `UiDataTable` INTERACTIVE + test |
| C17 | | Menu beda dari toggle mockup | **Perbaiki** (3.5) |
| C18 | | Nada "Dimatikan darurat" hilang | **Perbaiki**: status tetap `UiStatus` |
| C19 | | `v-if` pemilih rencana | **Perbaiki** (3.3) |
| D5 | design | Tanpa tenant; sakelar nonaktif keluar dari Tab; label | **Perbaiki sebagian**: kartu placeholder, `aria-describedby`; `disabled` tetap (sakelar nonaktif tidak bisa dipakai; keterangannya di teks baris); label dicatat |
| D8 | | `anchor-name` unik | **Perbaiki** + test dua menu |
| D9 | | busy saat PATCH, fokus setelah muat ulang, NEXT_STATUS kosong | **Perbaiki**: nonaktif saat berjalan, chip statis bila kosong; fokus kembali ke pemicu yang sama (baris berkunci id, komponen tidak dibuat ulang) |
| D10/R1 | design, readiness (berat) | `commandfor` tanpa cadangan runtime | **Perbaiki**: `popovertarget` jalur utama; tutup saat gulir pada posisi cadangan |
| D13 | | "12 dari 10", teks "Belum ada metrik" | **Perbaiki**: batang dijepit 100, teks baru |
| D14 | | Nada `none` antrean berubah; klaim kontras snapshot | **Perbaiki**: perubahan dicatat; klaim kontras dicabut, risiko ⏳ |
| D15 | | Tag sumber | **Perbaiki** (3.2) |
| D16/R11 | | `.lim-plan` align | **Perbaiki** (3.3) |
| D18/R14 | | Daftar snapshot dan berkas | **Perbaiki** (5, 6) |
| D19 | | Tombol SSO stub | **Dicatat** ⏳ |
| D20 | | Tanpa risiko multi-tenant lain | Diterima |
| R3 | readiness | `STRENGTH.moderate` salah | **Perbaiki**: review (c-rv) |
| R12 | | cadangan `content` | Gugur (Z4) |

### Review diff (sesi induk, 30 Nov): mattpocock-skills:code-review (Standards + Spec) dan egm `implementation-readiness` + `codebase-details`

Sesi induk menjalankan kedua sub-agent code-review dan dua lensa ikan mas atas diff `origin/claude/project-thread-scbrmb...HEAD` (1a0d873, lalu bagian yang berubah). Triase:

| # | Sumber | Temuan | Keputusan |
| --- | --- | --- | --- |
| S-H1 | Standards (keras) | Warna mentah kenop `UiSwitch` (`#fff`, `#0004`) melanggar B0 §4 "hanya token" | **Perbaiki**: token `--el-thumb`, `--el-shadow-sm` terang/gelap |
| S-H2 | Standards (keras) | Bayangan mentah `UiMenu` | **Perbaiki**: `var(--el-shadow)` |
| S-J3 | Standards | B0 §7 "status selalu ikon + teks" vs chip tanpa ikon | **Perbaiki**: B0 §7 diubah (R3) |
| S-J4 | Standards | Aturan 3 flag | **Dicatat** ⏳ bagian 7, keputusan Andrian di PR |
| S-J5 | Standards | Aturan 7 reviewer kode bersama | **Dicatat** ⏳ bagian 7 |
| S-D1 | Standards (smell) | Gaya `UiChatBubble`/`UiChoiceGroup` disalin dari iv.css yang masih dipakai b6 | **Dicatat** ⏳ 3.4 (P-A memegang b6-iv) |
| S-D2 | Standards (smell) | `.el-acs + .iv-answer` dua salinan | **Perbaiki**: satu aturan di `UiChoiceGroup.vue` |
| S-D3 | Standards (smell) | `AppTopBar` sembunyi visual buatan sendiri, bukan `el-sr-only` | **Tolak**: hanya di bawah 480px (media query), kelas statis `el-sr-only` tidak bisa dipakai; berasal dari PR #69 |
| S-SS | Standards (smell) | `trigger-class` membocorkan kelas chip ke layar | **Perbaiki**: prop `chip?: ChipTone` |
| S-RS | Standards (smell) | `moduleMetric` membaca `data.value!` dari closure; cabang `lna` | **Perbaiki sebagian**: data jadi parameter; cabang `lna` tetap (hanya LNA punya angka, tabel 3.7) |
| S-PO | Standards (smell) | Union `ssoState` ditulis dua kali | **Perbaiki**: tipe `SsoState` |
| P-a1/a2 | Spec | `-pr.md` belum ada, §8 kosong, §6 belum dicentang | **Perbaiki** |
| P-a3/c3 | Spec | §5 rujukan berkas test gaya; baris B0 UiMenu soal Tab | **Perbaiki** |
| P-b | Spec | Token SSO, fokus pointermove, hover pilihan di luar spek | **Diterima**, dicatat di §8 |
| P-c1 | Spec | §3.4 margin vs kode | **Perbaiki**: spek + satu aturan |
| P-c2 / CD-1 | Spec, codebase-details (berat) | `disabled` selama simpan menjatuhkan fokus | **Perbaiki**: `pending` (`aria-disabled`); test merah 7e99b2c |
| IR-B1 | readiness (berat) | Worktree berubah saat review | **Perbaiki**: semua dikomit, gerbang diulang di head akhir |
| IR-S1 / CD-2 | readiness, codebase-details | Kontrak §3.5/§3.6 dan B0 §4 tertinggal | **Perbaiki** |
| IR-S2 | readiness | Jalur galat `PUT` dan `aria-pressed` tanpa test | **Perbaiki**: test baru |
| IR-S3 | readiness | `UiField` Rencana LIM tanpa test | **Perbaiki**: test dua rencana (penjaga, hijau sejak awal) |
| IR-R1 | readiness | `UiMenu` fragmen membuang atribut | **Perbaiki**: `inheritAttrs: false` + `$attrs` ke pemicu |
| IR-R2 | readiness | Menu dibuka klik tetap terbuka saat Tab dari pemicu | **Perbaiki**: Tab pada pemicu menutup |
| IR-R3 | readiness | Galat ubah status masuk formulir yang terbuka | **Perbaiki**: ringkasan galat status sendiri |
| IR-R4 / CD-10 | readiness, codebase-details | Fokus saat urut Status | **Perbaiki**: test (penjaga, hijau: baris berkunci id dipindah tanpa kehilangan fokus) |
| IR-R5 / CD-6 | readiness, codebase-details | Kalimat metrik kosong | **Perbaiki**: "Belum ada bagian modul yang aktif" |
| IR-R6 | readiness | Klik ulang tenant saat `PUT` | **Dicatat** ⏳ bagian 7 |
| IR-R7 / CD-9 | readiness, codebase-details | Komentar basi INA | **Perbaiki** |
| IR-R8 | readiness | Gelembung `me` tanpa test gaya | **Perbaiki** |
| IR-R9 | readiness | `ssoTimer` tidak dibersihkan | **Perbaiki** |
| IR-R10 | readiness | Aturan saudara ganda | **Perbaiki** (S-D2) |
| CD-3 | codebase-details | Pemicu chip mewarisi `font` 14px | **Perbaiki**: `font` hanya untuk pemicu non-chip; test 12px/500 |
| CD-4 | codebase-details | Kalimat SSO `off` menyiratkan organisasi ada | **Perbaiki**: "kode organisasi ini" |
| CD-5 | codebase-details | `aria-live` di dalam `v-if` | **Perbaiki**: wilayah live selalu ada |
| CD-7 | codebase-details | `ul` kosong saat galat | **Perbaiki**: `v-else-if` + test |
| CD-8 | codebase-details | `.sa__between` tak terpakai | **Perbaiki**: dihapus |
| CD-11 | codebase-details | Dua permintaan `/auth/methods` untuk organisasi tunggal | **Perbaiki**: pengamat yang bertanya |
| CD-12 | codebase-details | Kunci `v-for` pilihan bertabrakan | **Perbaiki**: `${i}-${o}` |
| CD-13 | codebase-details | Baris B0 UiMenu | **Perbaiki** |
| CD-14 | codebase-details | `align-self` gelembung tidak di iv.css | **Dicatat** ⏳ bagian 7 |
