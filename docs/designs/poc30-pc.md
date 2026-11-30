# POC 30 Nov · Paket P-C: layar LNA dan peran

*   **Penulis:** sesi P-C (thread "Selesaikan POC ELGOS", subagen paket P-C)
*   **Status:** Diimplementasikan (langkah 4), review diff ditriase (bagian 14), drift diperbarui (bagian 15). Direvisi setelah review spek (langkah 2–3, bagian 13). Basis `origin/claude/project-thread-scbrmb` (f9d500b), branch lokal `poc30/pc`.
*   **Tanggal:** 2026-11-30

**Sumber.** Paket dan tiket: `/mnt/project-files/elgos-eksekusi/poc-selesai-30nov/brief-paket.md` (cara kerja paket P-A sampai P-D, gerbang, aturan) dan `daftar-sisa.md` (tiket C1–C5, keputusan user 30 Nov 10:52 WIB "Tutup sisa + R16 saja"). Baris gap: `docs/designs/paritas-mockup/gaps-lna.md` (TD-1, DN-7, DN-8, DN-15), `gaps-peran.md` (MY-4, MY-5, AIV-3, AIV-5), `gaps-modul.md` (CP-4, CP-7, CP-9). Keputusan lama: `paritas-mockup/p8-keputusan-r1-r22.md` (R16), `p5-lna.md` (K-P5-1, K-P5-6). Spek induk: `b4-developmental-needs.md`, `b5-training-needs.md`, `b8-karyawan.md`, `b10-core-competencies.md`, `b15-impact-measurement.md`, `b16-career-promotion.md`. Mockup final `/mnt/project-files/elgos-eksekusi/mockup-final-pak-eji/project/Main.dc.html` (baris disebut `M:<n>`). Istilah domain di `CONTEXT.md`: Persyaratan kompetensi inti, Indikator perilaku, Divisi, Departemen, Contoh rekomendasi.

**Istilah proses dan kode keputusan yang dirujuk.**

| Istilah | Arti |
| --- | --- |
| Aturan 11, langkah 0–7 | Alur kerja wajib thread (`brief-bangun-penuh-19nov.md`): 0 pahami domain, 1 spek, 2 review spek oleh subagen tanpa konteks ("ikan mas"), 3 triase temuan, 4 bangun test-first, 5 review diff, 6 cek drift spek–kode, 7 badan PR. |
| P-A, P-B, P-D | Paket paralel thread yang sama (bug/seed, komponen `ui/` bersama, modul LI/LD/Admin). P-A A5 = seed divisi akun demo; P-B B1 = breadcrumb CP; P-B D4 = kartu modul Dashboard. |
| E-04 | Temuan UAT 25 Nov: tombol "Lihat contoh rekomendasi" yang ada di mockup belum ada di `/my`. Dulu ditutup oleh R16 (tombol disembunyikan); dibuka lagi oleh keputusan user 30 Nov. |
| KY-01 | Kasus UAT "Hasil saya: skor, undangan, rencana belajar"; penjaganya e2e `b8-karyawan.spec.ts` "P8 R3/R16/R17". |
| RG-3 | Aturan visibilitas data karyawan (`visibleEmployeeScope`): karyawan dirinya, atasan timnya, HR semua. |
| C11 | Aturan B16: Career & Promotion terbuka untuk HR dan atasan (tim langsung) sesuai pengaturan tenant. |
| LIM-9 / E-09 | Hasil wawancara ulang dan antrean LIM dikelola HR; atasan tidak melihatnya (keputusan 24 Nov, tetap). |
| R9 / R10 | Aturan B5: penugasan wawancara akar masalah hanya untuk gap kompetensi jabatan dan gap OKR. |
| R15 | Keputusan P8: induk breadcrumb hanya menjadi tautan bila rutenya terbuka untuk tampilan aktif. |
| K-P5-1 | Keputusan P5: klik baris CC membuka panel ubah (karena belum ada layar detail). Diganti paket ini (6.1). |
| K-P5-6 | Keputusan P5: copy khusus klien (nama kantor, penyelenggara, "5C") tidak dipakai di layar produk. |
| Tampilan aktif / `session.views` | Akun bisa punya beberapa tampilan (HR, Atasan, Karyawan, Admin Tenant, Super Admin). `session.activeView` = tampilan yang sedang dipakai; `session.views` = semua tampilan akun. Tautan ke rute tampilan lain membuat penjaga router (`apps/web/src/router/index.ts`, `beforeEach`) memanggil `session.setView` ke tampilan pertama akun yang diizinkan rute itu, lalu membuka rute. |

--------------------------------------------------------------------------------

## 1. Ringkasan

Sebelas baris gap paritas di layar LNA (Training Needs, Core Competencies, Developmental Needs), layar karyawan (Hasil saya, Wawancara AI) dan Career & Promotion masih Terbuka/Sebagian setelah demo 25 Nov, ditambah butir R16 yang dibalik user 30 Nov. Paket ini menutup semuanya dengan perubahan web, tiga tambahan respons API (`department` di Career & Promotion dan ekspor data karyawan, `reinterview` di bukti promosi, `questionCount` di daftar penugasan CCA), satu kolom baru `users.department` beserta kolom impor, dan satu halaman statis "Contoh rekomendasi".

## 2. Masalah

1. **TD-1**: breadcrumb Detail gap selalu "Training Needs". Mockup memakai asal: `M:1329` menyimpan layar asal (`back`), `M:1774` (`BL`) dan `M:2106` memetakan label `tna` → "Training Needs", `ccvm` → "Corporate Vision & Mission", `ccval` → "Corporate Values", `dash` → "Dashboard utama". Baris gap `gaps-lna.md:113` menulis "Core Competencies"; itu keliru terhadap mockup final dan diperbaiki saat baris ditutup. Baris tabel Core Competencies (`M:1879-1886`, cabang `vg`) membuka Detail gap persyaratan itu. Di aplikasi, baris CC adalah **persyaratan kompetensi inti** B10 (tingkat perusahaan, bukan gap per karyawan), sehingga klik baris membuka panel ubah (K-P5-1).
2. **DN-7**: tautan "Impor data dan hasil asesmen per karyawan" menuju halaman POC lama `/m/dna`; B11 `cfg` (`/admin/impor`, Impor data & integrasi) kini ada.
3. **DN-8**: kartu job function menulis "Nama · N kompetensi"; mockup `M:424` hanya "JF{n}" + nama.
4. **DN-15**: kartu tingkat rencana pegawai yang kosong berisi "Belum ada modul."; mockup kartu kosong.
5. **MY-4/MY-5 (R16 dibalik, E-04)**: kartu Rencana belajar kosong di Hasil saya memakai copy lain dan tidak punya tombol "Lihat contoh rekomendasi" (`M:292`). Tombol mockup membuka layar `li` (Rencana belajar, `M:885-896`) yang di mockup berisi tiga modul demo.
6. **AIV-3/AIV-5**: kartu wawancara karyawan memakai label bersama ("Ditugaskan", "Belum ditugaskan"), tanpa tombol saat belum ditugaskan, dan tanpa jumlah pertanyaan (`M:639-645`, `M:1443`, `M:2141-2143`).
7. **CP-4/CP-9**: tabel Career & Promotion dan sub karyawan di Keputusan tidak punya departemen (mockup "Divisi · Departemen"); tidak ada kolom departemen di basis data. **CP-7**: bukti "Wawancara ulang AI" tetap "Belum tersedia" padahal B15 tahap 3 (wawancara ulang AI karyawan setelah pelatihan, flag `lim.reinterview`) sudah ada.

## 3. Tujuan

1. C1 TD-1: Detail gap TNA menerima `?asal=` (`tna` bawaan, `dash`) dan breadcrumb mengikuti mockup. Baris tabel CC membuka layar Detail gap persyaratan baru dengan breadcrumb "Corporate Vision & Mission" / "Corporate Values".
2. C2: DN-7 tautan ke `cfg` hanya bila akun punya tampilan yang boleh membuka `cfg`; DN-8 kartu "JFn" + nama; DN-15 kartu tingkat kosong tanpa teks tampak.
3. C3: MY-4 copy mockup; AIV-3 label tampilan karyawan + tombol nonaktif "Menunggu penugasan atasan"; AIV-5 "Sekitar 10 menit, N pertanyaan singkat." dengan `questionCount` dari `GET /api/cca/assignments`.
4. C4: `users.department` (migrasi `20261130030100`), diisi lewat impor Karyawan (kolom opsional "Departemen"), dikirim API Career & Promotion dan ekspor data karyawan; kolom "Divisi · Departemen" dan sub karyawan Keputusan; bukti wawancara ulang dari hasil LIM untuk HR.
5. C5: tombol "Lihat contoh rekomendasi" di kartu Rencana belajar kosong, membuka halaman statis berlabel jelas "Contoh"; R16 di `p8-keputusan-r1-r22.md`, README, gaps-peran, dan e2e "P8 R3/R16/R17" (KY-01) diperbarui.

## 4. Bukan tujuan

*   Komponen `ui/` baru atau perubahan `UiBreadcrumb` (milik P-B). Paket ini hanya memakai `UiBreadcrumb` yang ada.
*   Wawancara akar masalah atau tinjauan HR untuk persyaratan CC (R9/R10). CTA "Cari akar masalah" tidak ditampilkan di Detail gap persyaratan.
*   Menghapus rute POC `dna-poc`: masih tujuan alih `b4Open` untuk peran tanpa layar B4. Hanya tautan DN-7 yang dipindah.
*   Seed akun demo dengan departemen (P-A hanya mengisi divisi; keputusan sesi induk 30 Nov). Paket ini menyediakan kolom dan jalur impornya.
*   Menghapus jabatan di bawah nama di tabel CP.

## 5. Perjalanan pengguna (CUJ)

### CUJ 1: HR membuka gap dari Dashboard lalu kembali
*   **Given**: HR, flag `tna.gap_board` dan `dashboard.main` menyala.
*   **When**: HR mengklik baris Pareto di Dashboard.
*   **Then**: Detail gap terbuka dengan breadcrumb "Dashboard utama › Detail gap"; tautan induk ke `/dash`.

### CUJ 2: HR membuka persyaratan dari Core Competencies
*   **Given**: HR di `/cc` tab Corporate Vision & Mission dengan persyaratan bernilai aktual.
*   **When**: HR mengklik nama persyaratan.
*   **Then**: `/cc/gap?id=<uuid>&asal=ccvm` menampilkan chip "Gap visi & misi", judul, sub "Corporate Vision"/"Corporate Mission", chip klasifikasi, KPI Target/Aktual/Gap, kartu Bukti, kartu Hipotesis awal, tombol "Ubah persyaratan", dan breadcrumb "Corporate Vision & Mission › Detail gap" kembali ke `/cc`. "Ubah persyaratan" membuka panel ubah lama (`/cc?ubah=<id>`, atau `/cc?tab=val&ubah=<id>`) tempat Validasi/Tolak.

### CUJ 3: Karyawan tanpa penugasan wawancara visi
*   **Given**: Karyawan, flag `cca.interview` menyala, belum ditugaskan.
*   **When**: membuka `/aiv`.
*   **Then**: chip "Belum ada penugasan", kalimat "Atasan Anda belum menugaskan wawancara ini.", tiga butir dengan "Sekitar 10 menit, 4 pertanyaan singkat.", tombol nonaktif "Menunggu penugasan atasan".

### CUJ 4: Karyawan melihat contoh rekomendasi
*   **Given**: Karyawan dengan rencana belajar kosong di `/my`.
*   **When**: menekan "Lihat contoh rekomendasi".
*   **Then**: `/my/contoh-rekomendasi` menampilkan breadcrumb "Hasil saya › Contoh rekomendasi", catatan "Ini contoh ilustratif…", tiga kartu contoh tanpa tombol aksi. Tidak ada permintaan API.

### CUJ 5: HR melihat bukti promosi lengkap
*   **Given**: HR, flag `promotion.recommendation` menyala; karyawan punya departemen dan satu wawancara ulang LIM selesai di rencana aktif; modul LIM aktif (entitlement + `module.lim`) dan `lim.reinterview` menyala.
*   **When**: HR memilih karyawan di Peta karier.
*   **Then**: kolom "Divisi · Departemen" berisi divisi dengan departemen di bawahnya; sub bukti "Divisi · Departemen · Jabatan · Jenjang"; "Wawancara ulang AI" = "Terkonfirmasi" / "Perlu penguatan" / "Data belum lengkap" / "Belum ada". Atasan yang membuka karyawan yang sama melihat "Belum ada" (hasil LIM khusus HR).

## 6. Rencana teknis

### 6.1 C1 TD-1: asal Detail gap

Pemetaan asal → breadcrumb ditulis di layar masing-masing (dua entri per layar), bukan modul bersama: kedua layar tidak berbagi asal (triase zoom-out #8).

**Detail gap TNA** (`TnaGapView.vue`): `asal` dari query; `dash` → label "Dashboard utama" (label `BL` mockup), tautan `{ name: 'dash' }` bila `routeOpen('dash', activeView)` (R15; selain itu label tanpa tautan); nilai lain atau kosong → "Training Needs" ke `{ name: 'tna', query: { tab } }` seperti sekarang. `DashboardView.vue` `paretoTo` menambah `asal: 'dash'` (satu baris). `TnaScreen.vue` tidak berubah.

**Detail gap persyaratan CC** (rute baru `cc-gap`, `/cc/gap`, `meta: { views: ['hr'], submodule: 'cca', menuKey: 'cc', title: 'Detail gap' }`, komponen `screens/b10-core-competencies/RequirementGapView.vue`):

*   Data: tanpa endpoint baru. Layar memanggil `cca.overview(group)` yang ada (`GET /api/cca/overview`: `requireSubmodule('cca')`, `requireRole(HR_ADMIN)`, `req.tenantId`). Grup pertama dari asal (`ccval` → `values`, selain itu `vm`); bila baris `id` tidak ada di grup itu, grup lain juga dicari, dan breadcrumb mengikuti grup tempat baris ditemukan (triase design #5). Tidak ketemu di keduanya → `UiErrorSummary` "Persyaratan tidak ditemukan. Buka dari tabel Core Competencies." Persyaratan bukan data per karyawan, jadi `visibleEmployeeScope` tidak berlaku; akses HR saja seperti `/cc`.
*   Breadcrumb: `vm` → "Corporate Vision & Mission" ke `{ name: 'cc' }`; `values` → "Corporate Values" ke `{ name: 'cc', query: { tab: 'val' } }` (kunci tab di `CoreCompetenciesView.vue`: `vm` bawaan, `val`).
*   Isi (cabang `vg` mockup `M:1882`, `M:1884-1885`), dari `OverviewGroup` (`kind`: `vision`/`mission`/`value`, `title`) dan `OverviewRow` (`name`, `targetScore`, `actualScore`, `gap`, `classification`):
    *   chip netral: grup `values` → "Gap nilai korporasi", selain itu "Gap visi & misi";
    *   h1 `row.name`; sub: `kind === 'value'` → `Nilai: <group.title>`, `vision` → "Corporate Vision", `mission` → "Corporate Mission";
    *   chip kanan: klasifikasi B10 `CLASS_LABEL` dengan nada sama dengan tabel (mockup memakai label tipe TNA; dipakai klasifikasi CC supaya sama dengan tabel asal; perbedaan label dicatat di PR untuk Pak Eji);
    *   KPI Target, Aktual (`fmt`, "–" bila null), Gap (`−n` bila `gap > 0`, "0" bila 0 (API sudah membatasi `max 0`), "–" bila null; nada critical bila gap ≥ 20, ambang merah yang sama dengan bar tabel CC-5);
    *   kartu "Bukti yang terdeteksi": "Skor asesmen A dari target T." bila aktual ada, selain itu "Nilai aktual belum diisi."; kartu "Hipotesis awal (belum terverifikasi)": tiga hipotesis tetap `M:1885` + catatan "Gap hanya menunjukkan adanya masalah. Penyebabnya dicari lewat wawancara."; markup `tna-iconlist` dari `b5-tna/tna.css`;
    *   tombol outlined "Ubah persyaratan" ke panel ubah (`?ubah=`).
*   `RequirementsTab.vue`: `row-to` menjadi `{ name: 'cc-gap', query: { id, asal } }`. Mekanisme `?ubah=` tetap.
*   **Keputusan triase (zoom-out #2): K-P5-1 diganti.** Klik baris CC kini mengikuti mockup (Detail gap); Validasi/Tolak tetap di panel ubah, satu klik lebih jauh lewat "Ubah persyaratan". Diterima karena tiket C1 meminta detail gap dari baris CC dan validasi jarang (sekali per persyaratan). `p5-lna.md` K-P5-1 diberi catatan diganti.

### 6.2 C2 Developmental Needs

*   DN-7: `cfgTo = session.views.some((v) => routeOpen('cfg', v)) ? { name: 'cfg' } : null`. Tautan "Impor data dan hasil asesmen per karyawan" dan tautan di catatan kosong (`dn-empty`) hanya bila `cfgTo`; tanpa akses, kalimat catatan kosong tetap tanpa tautan. `cfg` saat ini untuk tampilan `admin`/`super` (B11, interim HR dicabut 24 Nov), jadi HR murni tidak melihat tautan. Mengklik tautan dari tampilan HR pada akun HR + Admin Tenant memindahkan tampilan ke Admin Tenant (penjaga router, lihat tabel istilah); ini perilaku B0 yang sudah berlaku untuk semua tautan lintas tampilan (E-07, tetap).
*   DN-8: kartu JF hanya `JF{order}` + nama.
*   DN-15: di kartu tingkat rencana pegawai, "Belum ada modul." menjadi `<span class="el-sr-only">Belum ada modul.</span>` (tampilan kosong seperti mockup; pembaca layar tetap tahu kartu kosong). Kartu Kurikulum tidak berubah.

### 6.3 C3 Hasil saya dan Wawancara AI karyawan

*   MY-4: copy kosong "Modul dari EliteMentor akan muncul di sini setelah HR menyetujui hasil wawancara." (`M:292`). [⏳ DITERIMA] tenant yang memakai LMS lain tetap melihat "EliteMentor": `/my/results` tidak mengirim `delivery`, dan mockup final menulis EliteMentor. Test e2e 9 memeriksa kalimatnya.
*   AIV-3 (kartu karyawan `InterviewAssignmentView.vue` saja; `STATUS_LABEL` bersama dan tabel atasan/HR tidak berubah). Status dari `mine.employee.status` respons `GET /api/cca/assignments` (null = belum pernah ditugaskan). Fungsi murni `employeeCard(a)` di `screens/b10-core-competencies/employee-card.ts`, nada chip dari `TONE` yang ada:

| Status | Chip | Kalimat | Tombol |
| --- | --- | --- | --- |
| null / `none` / `cancelled` | "Belum ada penugasan" | "Atasan Anda belum menugaskan wawancara ini." | nonaktif "Menunggu penugasan atasan" |
| `assigned` | "Ditugaskan atasan" | "Atasan Anda menugaskan wawancara singkat tentang pemahaman Anda terhadap visi, misi, dan nilai perusahaan. Hasilnya dibandingkan dengan hasil wawancara pimpinan." | "Mulai wawancara" |
| `in_progress` | "Sedang berjalan" | sama dengan `assigned` | "Lanjutkan wawancara" |
| `completed` | "Selesai" | sama dengan `assigned` | "Lihat ringkasan" |

    Butir selalu tampil: (1) AIV-5 "Sekitar {durationMinutes ?? 10} menit, {questionCount} pertanyaan singkat." (tanpa `questionCount`: "Sekitar N menit."), (2) "Dipakai untuk rencana belajar, bukan penilaian kinerja.", (3) "Atasan hanya melihat status selesai atau belum.", (4) "Batas waktu {tanggal}." bila ada `dueDate` dan status `assigned`/`in_progress`/`completed` (penugasan dibatalkan tidak menampilkan tenggat). Tombol nonaktif memakai `aria-disabled="true"` tanpa handler klik (bukan `disabled`), agar tetap bisa difokus dan pembaca layar mengumumkan alasannya (modern-web-guidance `accessibility`); `UiButton` tidak diubah, atribut diteruskan ke `<button>`, tampilan disamakan lewat `.cc-btn-wait` di `cc.css`.
*   API: `GET /api/cca/assignments` menambah `questionCount: QUESTION_COUNT` (diimpor dari `cca/interview.js`, nilai 4) di ketiga bentuk respons. Triase zoom-out #7 (YAGNI, hanya respons karyawan) ditolak: kartu karyawan juga dirender untuk akun pimpinan/HR di tampilan karyawan (`InterviewAssignmentView.vue` cabang `v-else` memakai `mine.employee` apa pun `data.role`).

### 6.4 C4 Career & Promotion

**Data**: migrasi `apps/api/migrations/20261130030100-departemen-karyawan.js`: `up` `ALTER TABLE users ADD COLUMN department varchar(255)`; `down` `DROP COLUMN IF EXISTS department`. Departemen melekat pada karyawan (jabatan sama, departemen beda di peta karier mockup); divisi tetap dari jabatan (`lna_job_roles.division`). Nullable, tanpa indeks, tanpa flag (kolom pasif). Tabel `users` dipakai auth: review Andrian wajib (aturan 7). Pemilik kolom: P-C (keputusan sesi induk).

**Masukan**: impor Karyawan menambah kolom opsional "Departemen" (sinonim `department`, `dept`; "unit kerja" tidak dipakai karena di berkas HR sering berarti divisi, review diff). Kolom tidak ada di berkas → nilai lama dibiarkan; sel kosong yang dipetakan → null; lebih dari 255 karakter → galat baris "Departemen maksimal 255 karakter" (triase zoom-out #3, design #2, readiness #1).

**API**: `promotion.people` dan `people.get` memilih `u.department`; `/map`, `/decisions` (`employee`), evidence (`person`), profil DNA `GET /api/dna/employees/:userId` (`person` dari `people.get`, scope atasan tetap RG-3; review diff spek (b)1), dan ekspor data karyawan (`profile`, hak subjek data PK-15) memuat `department`. Scope tetap `scopeFor` (RG-3), audit `readIndividual` tetap.

**CP-7 wawancara ulang**:
*   Skor LIM berskala 0–100: `post_score` = asesmen pasca-pelatihan, `reinterview_score` = skor wawancara ulang AI per kompetensi (ditulis `completeReinterview` ke `lim_measurements` bersama `reinterview_session_id`).
*   `retentionOf(post, reinterview)` di `modules/lim/reinterview-rules.js` (satu fungsi, dipakai juga oleh `employeeResult` LIM): `missing` bila salah satu kosong, `retention_drop` bila turun lebih dari `GAP_THRESHOLD` (10), selain itu `confirmed`.
*   `reinterviewVerdict(rows)` = agregat satu sesi: `missing` bila tanpa baris atau ada `missing` (urutan sama dengan keyakinan `employeeResult` yang mendahulukan data kosong), lalu `retention_drop`, lalu `confirmed` (triase design #3). Hanya dimensi retensi; dimensi penerapan (skor kinerja) tetap di layar LIM.
*   Store `stores.lim.latestReinterviewScores(tenantId, userId)`: wawancara ulang `completed` terbaru karyawan pada rencana LIM `active` (rencana `archived` diabaikan), `tenant_id` difilter, beserta baris ukur sesi itu. Satu baris per kompetensi sesi (`unnest(competency_ids)` LEFT JOIN baris ukur sesi itu): kompetensi tanpa baris ukur → skor kosong → `missing` (triase design #4, review diff). "Terbaru dari semua rencana aktif" karena bukti promosi menanyakan kondisi kemampuan karyawan saat ini, bukan satu rencana. Ringkasan terenkripsi (alasan AI) tidak dibuka.
*   Evidence: `reinterview = { verdict, completedAt } | null`. Null bila pemanggil bukan `hr_admin` (Super Admin sudah ditolak `denyEmployeeContent` sebelum router modul; review diff), modul LIM tidak aktif (`submoduleActive`), flag `lim.reinterview` mati, atau belum ada sesi. **Atasan selalu null** (keputusan sesi induk 30 Nov, triase zoom-out #1 / design #1): hasil LIM khusus HR (LIM-9/E-09). `completedAt` tidak ditampilkan di web (hanya untuk pengurutan/test).
*   `entitlements` masuk objek `deps` global di `app.js` (dipakai `dna` → `careerRoutes`; modul lain mengabaikannya). Kode bersama: review Andrian.
*   Web: `REINTERVIEW_TEXT = { confirmed: 'Terkonfirmasi', retention_drop: 'Perlu penguatan', missing: 'Data belum lengkap' }` (copy LIM `RETENTION` dan `M:1632`); null → "Belum ada". Tipe `api.ts`: `reinterview: { verdict: 'confirmed' | 'retention_drop' | 'missing'; completedAt: string } | null`.

**Web CP**: kolom peta `{ key: 'division', label: 'Divisi · Departemen' }`, sel divisi (atau "Tanpa divisi") dan departemen di baris kecil muted bila ada. Sub karyawan Keputusan: `[division ?? 'Tanpa divisi', department].filter(Boolean).join(' · ')`. Sub bukti: `[division, department, jobRoleName, level]`.

### 6.5 C5 Contoh rekomendasi

*   Rute `my-contoh` `/my/contoh-rekomendasi`, `meta: { views: ['karyawan'], flag: 'learner.home', menuKey: 'my', title: 'Contoh rekomendasi' }` (gerbang sama dengan `my`).
*   `screens/b8-karyawan/ContohRekomendasiView.vue`: statis, tanpa panggilan API. `UiBreadcrumb` "Hasil saya" (ke `my`) › "Contoh rekomendasi"; h1 "Contoh rekomendasi"; sub "Modul dan course untuk Anda berdasarkan gap kompetensi dan hasil wawancara." (layar `li` mockup); `UiNote` info "**Ini contoh ilustratif**, bukan rencana belajar Anda dan bukan data karyawan lain. Rencana Anda muncul di Hasil saya setelah HR menyetujui hasil wawancara."; grid tiga kartu dari `contoh.ts` dengan bentuk kartu mockup (chip level, chip mode, chip "Contoh", judul, deskripsi, tempat, kode) tetapi isi lintas industri dan kode netral (triase zoom-out #10, design #7, K-P5-6):
    1. "Komunikasi dengan pelanggan", Basic, Online, "Menyampaikan informasi dan menangani keluhan dengan jelas dan sopan.", "Online · dipelajari kapan saja", `CONTOH-1`;
    2. "Analisis akar masalah", Intermediate, Offline, "Menelusuri penyebab masalah berulang sampai akarnya.", "Workshop offline · jadwal dan lokasi dari HR", `CONTOH-2`;
    3. "Perencanaan dan prioritas kerja", Intermediate, Online, "Menyusun prioritas mingguan dan mengelola tenggat.", "Online · dipelajari kapan saja", `CONTOH-3`.
    Tanpa tombol aksi; tombol outlined "Kembali ke Hasil saya".
*   `MyResultsView.vue`: tombol outlined kecil "Lihat contoh rekomendasi" ke `my-contoh` hanya di cabang `!res.plan.total` (rencana kosong) dan bila `routeOpen('my-contoh', activeView)`. Bila `res.plan` null (TNA tidak aktif), kartu Rencana belajar tidak dirender, jadi tombol juga tidak.

## 7. Aturan arsitektur

| Aturan | Penerapan |
| --- | --- |
| Tenant | `latestReinterviewScores` memfilter `tenant_id` dari `req.tenantId` di sesi, rencana, dan baris ukur. `people`/`people.get` tetap. |
| requireSubmodule | Endpoint yang diubah sudah di balik `requireSubmodule('dna')`/`('cca')`. Data LIM di bukti CP hanya bila `submoduleActive(lim)` + `lim.reinterview`. |
| visibleEmployeeScope | CP memakai `scopeFor` (tidak berubah); verdict LIM khusus HR. Detail gap CC tidak memuat data per karyawan. `/cca/assignments` hanya menambah konstanta. |
| Flag | Tidak ada flag baru: paritas copy/tata letak, kolom pasif, halaman statis di balik `learner.home`, data LIM di balik `lim.reinterview` yang ada. |
| Migrasi | `20261130030100` raw SQL dengan `down`; naik-turun-naik. |
| Reviewer Andrian | Migrasi (`users`), `app.js` `deps`, store bersama `lna-stores.js`. |

## 8. Alternatif yang ditolak

*   **Endpoint `GET /api/cca/requirements/:id`** untuk Detail gap CC: data sudah ada di `/cca/overview` (beberapa puluh baris per tenant). Ditolak oleh penulis: menambah permukaan API dan test otorisasi tanpa manfaat.
*   **Detail gap CC di `TnaGapView` (`kind=cc`)**: rute `tna-gap` di balik submodul `tna`, `tna.gap_board`, dan peran supervisor; persyaratan CC hanya HR + `cca`, dan isinya (karyawan, penugasan) tidak berlaku. Ditolak.
*   **Departemen di `lna_job_roles`**: mockup menunjukkan jabatan sama dengan departemen berbeda. Ditolak.
*   **Verdict dari ringkasan terenkripsi** (`completedReinterviews` + `employeeResult` penuh): membuka alasan AI dan butuh data rencana (`planData`); `lim_measurements` sudah menyimpan skor per sesi. Ditolak.
*   **Contoh rekomendasi sebagai dialog**: mockup berpindah layar (`go.li`); tiga kartu lebar tidak muat baik di dialog 390 px. Ditolak.
*   **Membuka `/li` sungguhan dari tombol contoh**: rencana kosong hanya menampilkan "Belum ada rencana", tidak menjawab E-04. Ditolak.
*   **Modul bersama `origin.ts` untuk asal breadcrumb**: kedua layar tidak berbagi asal; pemetaan dua entri per layar lebih lokal. Ditolak (triase zoom-out #8).

## 9. Test (test-first, commit merah terpisah)

API (Jest, Postgres `ewi_test_pc`):
1. `tests/unit/lim-reinterview-verdict.test.js`: ambang 10 (selisih 10 terkonfirmasi, 11 turun), data kosong menang atas turun, tanpa baris = missing.
2. `tests/integration/dna-career.test.js`: departemen di `/map`, `/decisions`, evidence, dan ekspor data karyawan; verdict null tanpa modul LIM, null dengan flag mati, `confirmed`/`retention_drop` untuk HR, null untuk atasan, sesi tanpa baris ukur = `missing`, rencana diarsipkan diabaikan, tenant lain 404.
3. `tests/integration/cca.test.js`: `questionCount === 4` di respons karyawan, pimpinan, HR.
4. `tests/integration/imports.test.js`: kolom "Departemen" mengisi; sel kosong null; kolom tidak ada membiarkan nilai lama; > 255 karakter galat.
5. Migrasi naik-turun-naik.

Web (Playwright e2e, API mock; `apps/web` tidak punya runner test unit, jadi `employee-card.ts`, `contoh.ts`, dan pemetaan asal diuji lewat e2e). E2E dijalankan dengan config lokal tak dikomit (port sendiri, `reuseExistingServer: false`) agar tidak menguji server worktree lain.
6. `e2e/tna-gap.spec.ts`: `asal=dash` → "Dashboard utama" ke `/dashboard` (tanpa akses dasbor: teks tanpa tautan); asal lain → "Training Needs". `dashboard.spec.ts` "P3 D1": href Pareto memuat `asal=dash`.
7. `e2e/core-competencies.spec.ts`: klik nama persyaratan → `/cc/gap?id=…&asal=ccvm`, h1, chip, KPI, breadcrumb kembali ke `/cc`; tab nilai → "Corporate Values"; asal salah tetap menemukan baris; "Ubah persyaratan" membuka panel ubah; id tak dikenal → galat.
8. `e2e/b4-dna.spec.ts`: DN-8 kartu JF tanpa "kompetensi"; DN-15 kartu tingkat kosong tanpa teks tampak; DN-7 tautan untuk akun bertampilan admin ke `/admin/impor`, tidak ada untuk HR murni.
9. `e2e/b8-karyawan.spec.ts`: "P8 R3/R16/R17" menjadi "… dengan Lihat contoh rekomendasi (R16 dibalik 30 Nov, KY-01)": copy MY-4, tombol membuka halaman contoh berlabel "Ini contoh ilustratif", tiga kartu, tanpa permintaan `/api/` baru; kartu berisi rencana tanpa tombol contoh.
10. `e2e/cca-wawancara.spec.ts`: karyawan tanpa penugasan → chip, kalimat, tombol nonaktif, "Sekitar 10 menit, 4 pertanyaan singkat."; ditugaskan → "Ditugaskan atasan" + batas waktu.
11. `e2e/b16-cp.spec.ts`: header "Divisi · Departemen", departemen di sel; sub Keputusan; bukti "Terkonfirmasi" dan "Belum ada".

## 10. Daftar perubahan berkas (checklist)

- [x] `CONTEXT.md` istilah (langkah 0)
- [x] `apps/api/migrations/20261130030100-departemen-karyawan.js`
- [x] `apps/api/src/db/lna-stores.js` `promotion.people`, `people.get`, `importEmployees`
- [x] `apps/api/src/modules/imports/kinds/employees.js` kolom Departemen
- [x] `apps/api/src/modules/lim/reinterview-rules.js` `retentionOf`, `reinterviewVerdict`
- [x] `apps/api/src/db/lim-stores.js` `latestReinterviewScores`
- [x] `apps/api/src/modules/dna/career-routes.js`, `dna/index.js`, `app.js`
- [x] `apps/api/src/modules/cca/index.js` `questionCount`
- [x] test API (unit verdict, dna-career, cca, imports)
- [x] `apps/web/src/screens/b5-tna/TnaGapView.vue`, `b3-dashboard/DashboardView.vue`
- [x] `apps/web/src/screens/b10-core-competencies/RequirementGapView.vue` (baru), `routes.ts`, `RequirementsTab.vue`
- [x] `apps/web/src/screens/b10-core-competencies/employee-card.ts` (baru), `InterviewAssignmentView.vue`, `apps/web/src/api/cca.ts`
- [x] `apps/web/src/screens/b4-dna/DevelopmentNeedsView.vue`
- [x] `apps/web/src/screens/b8-karyawan/MyResultsView.vue`, `routes.ts`, `ContohRekomendasiView.vue`, `contoh.ts` (baru)
- [x] `apps/web/src/screens/b16-cp/CareerPromotionView.vue`, `api.ts`
- [x] e2e 6–11
- [x] `p8-keputusan-r1-r22.md` R16, `README.md` R16, `p5-lna.md` K-P5-1, `gaps-lna.md`/`gaps-peran.md`/`gaps-modul.md` → **Ditutup**
- [x] `docs/designs/poc30-pc-pr.md`

## 11. Verifikasi

`npm run lint -w apps/api`; migrasi naik-turun-naik; `npm test -w apps/api`; `npm run lint -w apps/web`; `npm run build -w apps/web`; e2e dengan config lokal port terpisah.

## 12. Bahaya merge (untuk sesi induk)

*   `users.department`: pemilik P-C; P-A tidak menambah kolom (keputusan sesi induk).
*   `DashboardView.vue` (P-B D4) satu baris; `CareerPromotionView.vue` (P-B B1) beberapa sel; `CONTEXT.md` (P-B, P-D juga menambah istilah); `app.js` satu baris `deps`.

## 13. Triase review spek (langkah 3, egm-resolve)

Review empat lensa oleh sesi induk (ikan mas). Rincian per temuan di `poc30-pc-pr.md` bagian "Review egm".

| # | Lensa | Berat | Temuan | Keputusan |
| --- | --- | --- | --- | --- |
| Z1/D1 | zoom-out, design | Berat | Verdict LIM terbuka untuk atasan lewat CP | PROPOSE FIX (keputusan sesi induk): khusus HR, atasan null + test (6.4) |
| Z2 | zoom-out | Sedang | C1 melebar, mengganti K-P5-1 | PROPOSE FIX: dicatat sebagai keputusan triase eksplisit (6.1), `p5-lna.md` diberi catatan |
| Z3/D2/R1 | zoom-out, design, readiness | Sedang | Impor: header tidak ada vs sel kosong | PROPOSE FIX: nilai lama dibiarkan vs null + test |
| Z4 | zoom-out | Sedang | Kepemilikan kolom department | PROPOSE FIX: P-C pemilik (keputusan sesi induk) |
| Z5/D3 | zoom-out, design | Ringan/Sedang | Satu fungsi retensi, urutan sama dengan LIM | PROPOSE FIX: `retentionOf` bersama; missing lebih dulu + test |
| Z6 | zoom-out | Ringan | `entitlements` di deps global | PROPOSE FIX: disebut di 6.4 dan tabel 7 |
| Z7 | zoom-out | Ringan | `questionCount` hanya karyawan | CONTEST: kartu karyawan juga untuk akun pimpinan/HR (`InterviewAssignmentView.vue` cabang `v-else`) |
| Z8 | zoom-out | Ringan | `origin.ts` lintas layar | PROPOSE FIX: pemetaan per layar |
| Z9 | zoom-out | Ringan | Potongan kode di spek | PROPOSE FIX: diganti antarmuka/perilaku |
| Z10/D7 | zoom-out, design | Ringan | Isi contoh C5 domain klien | PROPOSE FIX: isi lintas industri, kode netral |
| C1–C3 | comprehension | Sedang | Istilah proses, kode keputusan, konsep tampilan | PROPOSE FIX: tabel istilah di awal |
| C4 | comprehension | Sedang | Skala skor, alasan "terbaru", agregat | PROPOSE FIX: 6.4 diperjelas |
| C5–C11 | comprehension | Ringan | Field overview, ambang 20, jumlah API, baris mockup DN-8, sumber status AIV, kalimat tanya, checklist, label gaps-lna:113 | PROPOSE FIX semua |
| D4 | design | Sedang | Rencana mana yang dihitung; sesi tanpa baris ukur | PROPOSE FIX: hanya rencana `active`; tanpa baris = missing + test |
| D5 | design | Ringan | Asal tidak cocok grup | PROPOSE FIX: cari di kedua grup |
| D6 | design | Ringan | DN-7 memicu ganti tampilan | PROPOSE FIX: dicatat (perilaku B0, E-07) |
| D8 | design | Ringan | Andrian untuk `users`; ekspor memuat departemen | PROPOSE FIX: tabel 7; ekspor memuat `department` + test |
| R2 | readiness | Sedang | Teks final AIV per status | PROPOSE FIX: tabel 6.3 |
| R3 | readiness | Sedang | Cabang tombol contoh, `res.plan` null | PROPOSE FIX: 6.5 |
| R4 | readiness | Ringan | `withNulls`, impor konstanta, tipe `reinterview`, `completedAt` | PROPOSE FIX (department ditangani eksplisit `?? null` + penanda `keepDepartment`, karena undefined bermakna "biarkan") |
| R5 | readiness | Ringan | Gap 0, rujukan mockup | PROPOSE FIX: "0"; rujukan `M:1882-1885` |
| R6 | readiness | Ringan | Kalimat catatan kosong DN-7 tanpa akses | DECLINE sebagian: kalimat penjelasan tetap (berguna untuk HR), hanya tautan yang digerbang |

## 14. Triase review diff (langkah 5, egm-resolve)

Empat review atas `f8e65da` oleh sesi induk (ikan mas): egm-codebase-details, egm-implementation-readiness, dan dua sub-agen `mattpocock-skills:code-review` (Standards, Spec). Tidak ada temuan berat.

| # | Sumber | Berat | Temuan | Keputusan |
| --- | --- | --- | --- | --- |
| CD-S1 | codebase-details | Sedang | Sesi dengan kompetensi tanpa baris ukur bisa "confirmed" | PROPOSE FIX (TDD c12e856 → 53bf8df): `latestReinterviewScores` satu baris per `unnest(competency_ids)` LEFT JOIN baris ukur; kosong → `missing`. Invarian `score()` (semua kompetensi wajib dinilai) tidak cukup karena `completeReinterview` hanya menulis baris yang belum `done`. |
| CD-S2 | codebase-details | Sedang | Cabang `ETA_ADMIN` di `reinterviewOf` mati (`denyEmployeeContent`) | PROPOSE FIX: hanya `HR_ADMIN`, 6.4 diperbaiki (keputusan sesi induk) |
| CD-S3 / IR-R2 | codebase-details, readiness | Sedang | Watcher Detail gap memuat saat meninggalkan layar | PROPOSE FIX: muat hanya bila `route.name === 'cc-gap'` + penanda permintaan; e2e menghitung satu muat overview. Catatan: perilaku lama tidak terulang di e2e (komponen dilepas sebelum watcher jalan), penjaga tetap dipasang |
| IR-S1 | readiness | Sedang | "Terbaru dari semua rencana aktif" belum diuji | PROPOSE FIX: test sesi baru di rencana aktif lain (c12e856) |
| R1 | tiga review | Ringan | Komentar migrasi "dan seed demo" | PROPOSE FIX: "seed demo diisi saat integrasi (sesi induk)" |
| R2 | tiga review | Ringan | JSDoc `employeeResult` terpisah oleh `retentionOf` | PROPOSE FIX |
| CD-R3 | codebase-details | Ringan | Sinonim "unit kerja" sering berarti divisi | PROPOSE FIX: dihapus |
| SP-b1 / CD-R4 | spec, codebase-details | Ringan | `people.get` membawa departemen ke `GET /api/dna/employees/:id` | PROPOSE FIX: dicantumkan di 6.4 + test (scope RG-3 tetap) |
| SP-a2 / IR-R3 | spec, readiness | Ringan | "Dashboard tim" untuk atasan tanpa e2e | PROPOSE FIX: varian atasan dihapus, label `BL` mockup "Dashboard utama" untuk semua (kembali ke spek awal) |
| IR-R3 | readiness | Ringan | e2e verdict `missing` | PROPOSE FIX: b16-cp "Data belum lengkap" |
| SP-c2 | spec | Ringan | Fallback kartu karyawan menutupi status baru | PROPOSE FIX: `CHIP: Record<AssignmentStatus, …>` lengkap (status baru wajib dipetakan) |
| ST smells | standards | Ringan | `CRITICAL_GAP` ganda, `ACTION` ganda, bentuk person 3x, `CLASS_TONE` ganda | PROPOSE FIX: `GAP_CRITICAL`, `CLASS_TONE` di `@/api/cca`; `ACTION` diekspor `employee-card.ts`; `personRef` di `career-routes.js` |
| ST smells | standards | Ringan | Format divisi/departemen beda di tiga tempat CP | DECLINE: tiga penyajian berbeda menurut mockup (sel dua baris, sub "Tanpa divisi · Dept", baris bukti dengan jabatan/jenjang) |
| ST smells | standards | Ringan | `keepDepartment` tri-state undefined/null | DECLINE: semantik impor (kolom tidak ada = biarkan) sudah eksplisit di `employees.js` dan diuji; penanda baru menambah permukaan lintas lapisan |
| ST smells | standards | Ringan | Penjaga `!entitlements \|\| !stores.lim`, `durationMinutes ?? 10`, impor `../b5-tna/tna.css` | DECLINE: penjaga murah untuk router yang dirakit tanpa dependensi; `?? 10` untuk kartu tanpa penugasan; impor CSS lintas layar punya preseden (b6-iv) |
| ST-1 | standards | Judgement | Aturan 3: layar `cc-gap`, `my-contoh`, verdict CP-7 tanpa flag baru | ESCALATE ke Andrian di PR: paritas mockup (keputusan user 30 Nov "Tutup sisa + R16 saja"; P-B/P-D sama), layar tetap di balik gerbang submodul/flag yang ada (`cca`, `learner.home`, `lim.reinterview`) |
| IR-R4 | readiness | Ringan | Kartu selesai "Lihat ringkasan" vs mockup "Sudah selesai" | DECLINE (ikut 6.3): tombol membuka ringkasan yang ada; dicatat di PR untuk Pak Eji |
| IR-R5 | readiness | Ringan | `gaps-lna.md` daftar layar tidak ada | PROPOSE FIX: ditandai Ditutup |
| CD-R5 | codebase-details | Ringan | `reviewTo` TnaGapView tidak membawa `asal` | DECLINE (di luar janji TD-1): tinjauan HR punya breadcrumb sendiri; dicatat |
| SP-a1 / CD-R6 | spec, codebase-details | Ringan | Placeholder PR, checklist | PROPOSE FIX (langkah 7) |

## 15. Drift (langkah 6, egm-drift-report)

Spek dibandingkan dengan kode di head `poc30/pc` setelah triase. Selisih yang ditemukan dan sudah diselaraskan di spek ini: test 6 (`/dashboard`, bukan `/dash`); tombol AIV `aria-disabled` (6.3, bukan `disabled`); "Batas waktu" hanya untuk status aktif (6.3); verdict khusus `hr_admin` (6.4); satu baris per kompetensi sesi (6.4); sinonim impor (6.4); profil DNA memuat departemen (6.4); label "Dashboard utama" untuk semua tampilan (6.1). Konstanta bersama baru (tidak mengubah perilaku): `GAP_CRITICAL`, `CLASS_TONE` (`@/api/cca`), `ACTION` (`employee-card.ts`), `personRef` (`career-routes.js`). Sisa: tidak ada drift.

*Drafted with EGM (egm-draft; gerbang persetujuan interaktif diganti brief paket dan keputusan sesi induk, karena paket berjalan sebagai subagen)*
