# POC 30 Nov · Paket P-C: layar LNA dan peran

*   **Penulis:** sesi P-C (thread "Selesaikan POC ELGOS", subagen paket P-C)
*   **Status:** Spek langkah 1 (aturan 11). Basis `origin/claude/project-thread-scbrmb` (f9d500b), branch lokal `poc30/pc`.
*   **Tanggal:** 2026-11-30

Sumber: `daftar-sisa.md` paket P-C (C1–C5) dan keputusan user 30 Nov 10:52 WIB "Tutup sisa + R16 saja"; baris gap `docs/designs/paritas-mockup/gaps-lna.md` (TD-1, DN-7, DN-8, DN-15), `gaps-peran.md` (MY-4, MY-5, AIV-3, AIV-5), `gaps-modul.md` (CP-4, CP-7, CP-9); keputusan lama `paritas-mockup/p8-keputusan-r1-r22.md` (R16), `p5-lna.md` (K-P5-1); spek induk `b4-developmental-needs.md`, `b5-training-needs.md`, `b8-karyawan.md`, `b10-core-competencies.md`, `b15-impact-measurement.md`, `b16-career-promotion.md`. Mockup final `/mnt/project-files/elgos-eksekusi/mockup-final-pak-eji/project/Main.dc.html` (baris disebut `M:<n>`). Istilah baru di `CONTEXT.md`: Persyaratan kompetensi inti, Indikator perilaku, Divisi, Departemen, Contoh rekomendasi.

--------------------------------------------------------------------------------

## 1. Ringkasan

Sebelas baris gap paritas di layar LNA (Training Needs, Core Competencies, Developmental Needs), layar karyawan (Hasil saya, Wawancara AI) dan Career & Promotion masih Terbuka/Sebagian setelah demo 25 Nov, ditambah butir R16 yang dibalik user 30 Nov. Paket ini menutup semuanya dengan perubahan web, dua tambahan respons API, satu kolom baru `users.department`, dan satu halaman statis "Contoh rekomendasi".

## 2. Masalah

1. **TD-1**: breadcrumb Detail gap selalu "Training Needs". Mockup memakai asal: `M:1329` menyimpan layar asal (`back`), `M:2106` dan `M:1774` memetakan label `tna` → "Training Needs", `ccvm` → "Corporate Vision & Mission", `ccval` → "Corporate Values", `dash` → "Dashboard utama". Baris tabel Core Competencies (`M:1879-1884`, cabang `vg`) membuka Detail gap persyaratan itu. Di aplikasi, baris CC adalah **persyaratan kompetensi inti** B10 (tingkat perusahaan, bukan gap per karyawan), sehingga klik baris membuka panel ubah (K-P5-1) karena belum ada layar detailnya.
2. **DN-7**: tautan "Impor data dan hasil asesmen per karyawan" menuju halaman POC lama `/m/dna`; B11 `cfg` (`/admin/impor`) kini ada.
3. **DN-8**: kartu job function menulis "Nama · N kompetensi"; mockup hanya "JF3" + nama (`M:` tab Kamus).
4. **DN-15**: kartu tingkat rencana pegawai yang kosong berisi "Belum ada modul."; mockup kartu kosong.
5. **MY-4/MY-5 (R16 dibalik)**: kartu Rencana belajar kosong di Hasil saya memakai copy lain dan tidak punya tombol "Lihat contoh rekomendasi" (`M:292`). Tombol mockup membuka layar `li` (Rencana belajar, `M:885-896`) yang di mockup berisi tiga modul demo.
6. **AIV-3/AIV-5**: kartu wawancara karyawan memakai label bersama ("Ditugaskan", "Belum ditugaskan"), tanpa tombol saat belum ditugaskan, dan tanpa jumlah pertanyaan (`M:639-645`, `M:1443`, `M:2141-2143`).
7. **CP-4/CP-9**: tabel Career & Promotion dan sub karyawan di Keputusan tidak punya departemen (mockup "Divisi · Departemen"); tidak ada kolom departemen di basis data. **CP-7**: bukti "Wawancara ulang AI" tetap "Belum tersedia" padahal B15 tahap 3 (wawancara ulang, flag `lim.reinterview`) sudah ada.

## 3. Tujuan

1. C1 TD-1: Detail gap TNA menerima `?asal=` (`tna` bawaan, `dash`) dan breadcrumb mengikuti mockup. Baris tabel CC membuka layar Detail gap persyaratan baru dengan breadcrumb "Corporate Vision & Mission" / "Corporate Values".
2. C2: DN-7 tautan ke `cfg` hanya bila akun punya tampilan yang boleh membuka `cfg`; DN-8 kartu "JFn" + nama; DN-15 kartu tingkat kosong tanpa teks tampak.
3. C3: MY-4 copy mockup; AIV-3 label tampilan karyawan + tombol nonaktif "Menunggu penugasan atasan"; AIV-5 "Sekitar 10 menit, N pertanyaan singkat." dengan `questionCount` dari `GET /api/cca/assignments`.
4. C4: `users.department` (migrasi `20261130030100`), diisi lewat impor Karyawan (kolom opsional "Departemen"), dikirim API Career & Promotion; kolom "Divisi · Departemen" dan sub karyawan Keputusan; bukti wawancara ulang dari hasil LIM.
5. C5: tombol "Lihat contoh rekomendasi" di kartu Rencana belajar kosong, membuka halaman statis berlabel jelas "Contoh"; R16 di `p8-keputusan-r1-r22.md`, README, gaps-peran, dan e2e "P8 R3/R16/R17" (kasus UAT KY-01) diperbarui.

## 4. Bukan tujuan

*   Komponen `ui/` baru atau perubahan `UiBreadcrumb` (milik P-B). Paket ini hanya memakai `UiBreadcrumb` yang ada.
*   Wawancara akar masalah atau tinjauan HR untuk persyaratan CC: penugasan B5 (R9/R10) hanya menerima gap kompetensi jabatan dan gap OKR. CTA "Cari akar masalah" tidak ditampilkan di Detail gap persyaratan (lihat 6.1, ⚠️).
*   Menghapus rute POC `dna-poc`: masih menjadi tujuan alih `b4Open` untuk peran tanpa layar B4. Hanya tautan DN-7 yang dipindah.
*   Seed akun demo dengan departemen (P-A, tiket A5). Paket ini menyediakan kolom dan jalur impornya.
*   Menghapus jabatan di bawah nama di tabel CP atau mengubah susunan sub bukti selain menyisipkan departemen.

## 5. Perjalanan pengguna (CUJ)

### CUJ 1: HR membuka gap dari Dashboard lalu kembali
*   **Given**: HR, flag `tna.gap_board` dan `dashboard.main` menyala.
*   **When**: HR mengklik baris Pareto di Dashboard.
*   **Then**: Detail gap terbuka dengan breadcrumb "Dashboard utama › Detail gap"; tautan induk ke `/dash`.

### CUJ 2: HR membuka persyaratan dari Core Competencies
*   **Given**: HR di `/cc` tab Corporate Vision & Mission dengan persyaratan bernilai aktual.
*   **When**: HR mengklik nama persyaratan.
*   **Then**: `/cc/gap?id=<uuid>&asal=ccvm` menampilkan chip "Gap visi & misi", judul, sub "Corporate Vision"/"Corporate Mission", chip klasifikasi, KPI Target/Aktual/Gap, kartu Bukti ("Skor asesmen A dari target T."), kartu Hipotesis awal (tiga hipotesis mockup), dan breadcrumb "Corporate Vision & Mission › Detail gap" kembali ke `/cc?tab=vm`. Tombol "Ubah persyaratan" membuka panel ubah lama (`/cc?ubah=<id>` atau `/cc?tab=val&ubah=<id>`), sehingga validasi/tolak tetap bisa.

### CUJ 3: Karyawan tanpa penugasan wawancara visi
*   **Given**: Karyawan, flag `cca.interview` menyala, belum ditugaskan.
*   **When**: membuka `/aiv`.
*   **Then**: chip "Belum ada penugasan", kalimat "Atasan Anda belum menugaskan wawancara ini.", daftar tiga butir dengan "Sekitar 10 menit, 4 pertanyaan singkat.", tombol nonaktif "Menunggu penugasan atasan".

### CUJ 4: Karyawan melihat contoh rekomendasi
*   **Given**: Karyawan dengan rencana belajar kosong di `/my`.
*   **When**: menekan "Lihat contoh rekomendasi".
*   **Then**: `/my/contoh-rekomendasi` menampilkan breadcrumb "Hasil saya › Contoh rekomendasi", catatan "Ini contoh ilustratif…", tiga kartu contoh tanpa tombol aksi. Tidak ada permintaan API.

### CUJ 5: HR melihat bukti promosi lengkap
*   **Given**: HR, flag `promotion.recommendation` menyala; karyawan punya departemen dan satu wawancara ulang LIM selesai; `module.lim` dan `lim.reinterview` menyala.
*   **When**: HR memilih karyawan di Peta karier.
*   **Then**: kolom "Divisi · Departemen" berisi divisi dengan departemen di bawahnya; sub bukti "Divisi · Departemen · Jabatan · Jenjang"; "Wawancara ulang AI" = "Terkonfirmasi" / "Perlu penguatan" / "Data belum lengkap" / "Belum ada".

## 6. Rencana teknis

### 6.1 C1 TD-1: asal Detail gap

**Seam**: modul murni `apps/web/src/screens/b5-tna/origin.ts`:

```
type GapOrigin = 'tna' | 'dash' | 'ccvm' | 'ccval'
gapOrigin(query): GapOrigin            // nilai tak dikenal → 'tna'
originCrumb(origin, tnaTab): { label, to }
  tna   → 'Training Needs',             { name: 'tna', query: { tab: tnaTab } }
  dash  → 'Dashboard utama',            { name: 'dash' }
  ccvm  → 'Corporate Vision & Mission', { name: 'cc', query: { tab: 'vm' } }
  ccval → 'Corporate Values',           { name: 'cc', query: { tab: 'val' } }
```

Dipakai dua pemanggil (Detail gap TNA dan Detail gap persyaratan) dan test unit, jadi pemetaan label mockup ada di satu tempat. Kunci tab CC dari `CoreCompetenciesView.vue`: `vm` (bawaan) dan `val`. Bila `dash` tidak terbuka untuk tampilan aktif (`routeOpen('dash')` false), induk tetap tampil tanpa tautan (pola R15).

*   `TnaGapView.vue`: breadcrumb dari `originCrumb(gapOrigin(route.query), backTab)`. Query `asal` ikut ke tautan "Langsung ke tinjauan HR"? Tidak: tinjauan punya breadcrumbnya sendiri; di luar lingkup.
*   `DashboardView.vue` `paretoTo`: tambah `asal: 'dash'` (satu baris; berkas P-B D4 → bahaya merge kecil, dicatat).
*   `TnaScreen.vue` `detailLink`: tidak berubah (`asal` bawaan `tna`).

**Detail gap persyaratan CC** (rute baru `cc-gap`, `/cc/gap`, `meta: { views: ['hr'], submodule: 'cca', menuKey: 'cc', title: 'Detail gap' }`, komponen `screens/b10-core-competencies/RequirementGapView.vue`).

*   Data: **tanpa endpoint baru**. Layar memanggil `cca.overview(group)` yang sudah ada (`GET /api/cca/overview`, `requireSubmodule('cca')`, `requireRole(HR_ADMIN)`, `req.tenantId`), dengan `group = asal === 'ccval' ? 'values' : 'vm'`, lalu mencari baris `id`. Persyaratan bukan data per karyawan, jadi `visibleEmployeeScope` tidak berlaku; akses tetap HR saja seperti `/cc`. Id tidak dikenal/hilang → `UiErrorSummary` "Persyaratan tidak ditemukan. Buka dari tabel Core Competencies." (tanpa permintaan lain).
*   Isi (cabang `vg` mockup `M:1882-1885`):
    *   chip netral: `group === 'values'` → "Gap nilai korporasi", selain itu "Gap visi & misi";
    *   h1 nama persyaratan; sub: nilai → `Nilai: <judul sumber>`, visi → "Corporate Vision", misi → "Corporate Mission";
    *   chip kanan: klasifikasi B10 yang sudah ada (`CLASS_LABEL`: "Dalam batas" / "Perlu ditinjau HR" / "Belum diukur") dengan nada yang sama dengan tabel. Mockup memakai label tipe TNA (`TYPE[ty]`); aplikasi memakai klasifikasi CC agar konsisten dengan tabel asal [⚠️ BELUM TERVERIFIKASI terhadap pilihan Pak Eji; perbedaan label kecil].
    *   tiga `UiKpiCard`: Target, Aktual (`fmt`, "–" bila null), Gap (`−n`, nada critical bila gap ≥ 20, "–" bila null);
    *   kartu "Bukti yang terdeteksi": satu butir "Skor asesmen A dari target T." bila aktual ada, selain itu "Nilai aktual belum diisi."; kartu "Hipotesis awal (belum terverifikasi)": tiga hipotesis tetap mockup `M:1885` + catatan kecil mockup. Markup `tna-iconlist` dipakai ulang dengan mengimpor `b5-tna/tna.css`.
    *   Tombol outlined "Ubah persyaratan" ke `{ name: 'cc', query: { tab, ubah: id } }`. ⚠️ Tambahan di luar mockup: tanpa tombol ini HR kehilangan jalan ke panel ubah/validasi yang sebelumnya dibuka lewat klik baris (K-P5-1). CTA "Cari akar masalah" tidak ditampilkan (bukan tujuan 4).
*   `RequirementsTab.vue`: `row-to` baris menjadi `{ name: 'cc-gap', query: { id, asal: group === 'values' ? 'ccval' : 'ccvm' } }`. Mekanisme `?ubah=` tidak berubah (tetap membuka panel saat datang dari Detail gap atau tautan lama). K-P5-1 diganti oleh keputusan ini (dicatat di p5-lna.md).

### 6.2 C2 Developmental Needs

*   DN-7: `cfgTo = computed(() => session.views.some((v) => routeOpen('cfg', v)) ? { name: 'cfg' } : null)`; tautan "Impor data dan hasil asesmen per karyawan" hanya bila `cfgTo`. Navigasi lintas tampilan ditangani penjaga router yang ada (memindahkan tampilan bila akun memilikinya). Catatan kosong `dn-empty` ("Buka impor dan data asesmen") memakai `cfgTo` yang sama; tanpa akses kalimat tetap tanpa tautan. Saat ini `cfg` hanya untuk tampilan `admin`/`super` (B11, interim HR dicabut 24 Nov), jadi HR murni tidak melihat tautan.
*   DN-8: kartu JF hanya `JF{order}` + nama.
*   DN-15: di kartu tingkat rencana pegawai, "Belum ada modul." diganti `<span class="el-sr-only">Belum ada modul.</span>` (tampilan kosong seperti mockup; pembaca layar tetap tahu kartu kosong). Kartu Kurikulum tidak berubah (bukan baris gap).

### 6.3 C3 Hasil saya dan Wawancara AI karyawan

*   MY-4: copy kosong "Modul dari EliteMentor akan muncul di sini setelah HR menyetujui hasil wawancara." (persis `M:292`). [⏳ DITERIMA] tenant yang memakai LMS lain tetap melihat "EliteMentor"; `/my/results` tidak mengirim `delivery`, dan mockup final menulis EliteMentor. Test e2e memeriksa kalimatnya.
*   AIV-3 (`InterviewAssignmentView.vue`, kartu karyawan saja; label bersama dan tabel atasan/HR tidak berubah): fungsi `employeeCard(a)` murni di `screens/b10-core-competencies/employee-card.ts`:
    *   `assigned` → chip "Ditugaskan atasan" (review), tombol "Mulai wawancara";
    *   `in_progress` → "Sedang berjalan", "Lanjutkan wawancara";
    *   `completed` → "Selesai", "Lihat ringkasan";
    *   `none`/`cancelled`/null → "Belum ada penugasan" (neutral), tombol nonaktif "Menunggu penugasan atasan".
    Kalimat: belum ditugaskan → "Atasan Anda belum menugaskan wawancara ini."; selain itu kalimat yang ada. Daftar tiga butir selalu tampil (seperti mockup). Tombol nonaktif memakai `disabled` bawaan (`UiButton` meneruskannya); nama tombol sudah menjelaskan alasannya.
*   AIV-5: butir pertama "Sekitar {durationMinutes ?? 10} menit, {questionCount} pertanyaan singkat." Batas waktu tetap ditampilkan sebagai butir sendiri bila ada ("Batas waktu …", gap: "batas waktu boleh tetap"). API: `GET /api/cca/assignments` menambah `questionCount: QUESTION_COUNT` (4) di `data` untuk ketiga bentuk respons (hr/leader/employee). Bila respons lama tanpa field, web menulis "Sekitar N menit." saja. Tidak ada data karyawan baru; tidak butuh flag (paritas copy, nilai konstanta).

### 6.4 C4 Career & Promotion

**Data**: migrasi `apps/api/migrations/20261130030100-departemen-karyawan.js`:
```
up:   ALTER TABLE users ADD COLUMN department varchar(255);
down: ALTER TABLE users DROP COLUMN IF EXISTS department;
```
Departemen melekat pada karyawan (dua karyawan berjabatan sama bisa berbeda departemen, mockup peta karier), divisi tetap dari jabatan (`lna_job_roles.division`). Kolom nullable, tanpa indeks (hanya ditampilkan). Tanpa flag: kolom pasif; tampil hanya di layar yang sudah di balik `promotion.recommendation`.

**Masukan**: impor Karyawan (`modules/imports/kinds/employees.js`) menambah kolom opsional `{ key: 'department', header: 'Departemen', aliases: ['departemen', 'department', 'dept', 'unit kerja'] }`; `validate` mengisi `department: v.text(row.department) || null` (maks 255, lebih panjang → galat baris "Departemen maksimal 255 karakter"); `importEmployees` menulis `department` pada INSERT dan UPDATE dengan semantik yang sama seperti `job_role_id` (berkas adalah sumber kebenaran; kosong = null). Template ekspor mengikuti daftar kolom kind. Seed demo (P-A A5) cukup mengisi `users.department`.

**API** (`modules/dna/career-routes.js`, `db/lna-stores.js promotion.people`): `people` memilih `u.department`; `mapRow`, `decisionRow.employee`, dan `evidence.person` menambah `department: x.person.department || null`. Scope tetap `scopeFor` (RG-3), audit `readIndividual` tetap.

**CP-7 wawancara ulang**: 
*   Fungsi murni `reinterviewVerdict(rows)` di `modules/lim/reinterview-rules.js`: `rows = [{ postScore, reinterviewScore }]` → `'retention_drop'` bila ada `post − reinterview > GAP_THRESHOLD` (10, ambang yang sama dengan `employeeResult`), selain itu `'missing'` bila ada nilai kosong atau `rows` kosong, selain itu `'confirmed'`.
*   Store `stores.lim.latestReinterviewScores(tenantId, userId)`: wawancara ulang `completed` terbaru karyawan (semua rencana, `completed_at DESC`, `tenant_id` difilter) beserta baris `lim_measurements` dengan `reinterview_session_id = r.id`: `{ completedAt, rows: [{ postScore, reinterviewScore }] }` atau `null`. Tidak membuka ringkasan terenkripsi (alasan AI tidak ikut).
*   Evidence: bila `module.lim` aktif untuk tenant (entitlement + flag, `submoduleActive`) dan flag `lim.reinterview` menyala, `reinterview = { verdict, completedAt }` atau `null` bila belum ada; bila modul/flag mati, `reinterview = null`. Untuk `submoduleActive`, `entitlements` ditambahkan ke `deps` di `app.js` dan diteruskan `dna` → `careerRoutes` (kode bersama, reviewer Andrian).
*   Privasi: atasan yang boleh membuka CP (C11, tim dalam scope) melihat verdict satu kata untuk anggota timnya, seperti mockup layar atasan. Skor dan alasan tidak dikirim. [⏳ DITERIMA] Hasil HR lengkap LIM tetap HR saja (E-09/LIM-9 tidak berubah). Test integrasi memastikan field berisi verdict saja.
*   Web: label `REINTERVIEW_TEXT = { confirmed: 'Terkonfirmasi', retention_drop: 'Perlu penguatan', missing: 'Data belum lengkap' }` (copy LIM `RETENTION` dan mockup `M:1632`); `null` → "Belum ada" (mockup "Belum").

**Web CP**: kolom peta `{ key: 'division', label: 'Divisi · Departemen' }`, sel: divisi (atau "Tanpa divisi") dan departemen di baris kecil muted bila ada. Sub karyawan Keputusan: `[division ?? 'Tanpa divisi', department].filter(Boolean).join(' · ')`. Sub bukti: `[division, department, jobRoleName, level]`.

### 6.5 C5 Contoh rekomendasi

*   Rute `my-contoh` `/my/contoh-rekomendasi`, `meta: { views: ['karyawan'], flag: 'learner.home', menuKey: 'my', title: 'Contoh rekomendasi' }` (gerbang sama dengan `my`).
*   `screens/b8-karyawan/ContohRekomendasiView.vue`: statis, tanpa panggilan API (tidak mungkin membocorkan data siapa pun). `UiBreadcrumb` "Hasil saya" (ke `my`) › "Contoh rekomendasi"; h1 "Contoh rekomendasi"; sub mockup layar `li` ("Modul dan course … berdasarkan gap kompetensi dan hasil wawancara."); `UiNote` info: "**Ini contoh ilustratif**, bukan rencana belajar Anda dan bukan data karyawan lain. Rencana Anda muncul di Hasil saya setelah HR menyetujui hasil wawancara."; grid `b8-grid` tiga `UiCard` dari konstanta `contoh.ts` (tiga modul mockup `M:1715-1720`/`M:1739`: Ticket Life Cycle Basic Online, Automation & Infrastructure as Code Intermediate Offline, RCA & Post-Incident Report Intermediate Offline) dengan chip level, mode, dan chip "Contoh" (pengganti status), deskripsi, keterangan tempat netral tenant ("Online · dipelajari kapan saja bersama EliteMentor", "Workshop offline · jadwal dan lokasi dari HR"; nama kantor/penyelenggara klien di mockup tidak dipakai, K-P5-6), kode. Tanpa tombol aksi; catatan EliteMentor mockup di bawah grid. Tombol "Kembali ke Hasil saya" (outlined).
*   `MyResultsView.vue`: di kartu kosong, `UiButton variant="outlined" size="sm" :to="{ name: 'my-contoh' }"` "Lihat contoh rekomendasi" bila `routeOpen('my-contoh', session.activeView)`.

## 7. Aturan arsitektur

| Aturan | Penerapan |
| --- | --- |
| Tenant | Store baru `latestReinterviewScores` memfilter `tenant_id` dari `req.tenantId`; join measurement juga `tenant_id`. `people` tetap. |
| requireSubmodule | Endpoint yang diubah sudah di balik `requireSubmodule('dna')`/`('cca')`. Data LIM di bukti CP hanya bila `submoduleActive(lim)` + `lim.reinterview`. |
| visibleEmployeeScope | CP memakai `scopeFor` (tidak berubah). Detail gap CC tidak memuat data per karyawan. `/cca/assignments` hanya menambah konstanta. |
| Flag | Tidak ada flag baru: perubahan paritas copy/tata letak, kolom pasif, halaman statis di balik `learner.home`, data LIM di balik flag `lim.reinterview` yang ada. |
| Migrasi | `20261130030100` raw SQL dengan `down`; uji naik-turun-naik. |

## 8. Alternatif yang ditolak

*   **Endpoint `GET /api/cca/requirements/:id`** untuk Detail gap CC. Menambah permukaan API untuk data yang sudah ada di `/cca/overview` (beberapa puluh baris per tenant). Ditolak oleh penulis: tanpa manfaat, menambah test otorisasi.
*   **Detail gap CC di `TnaGapView` (`kind=cc`)**. Rute `tna-gap` di balik submodul `tna`, flag `tna.gap_board`, dan peran supervisor, sementara persyaratan CC hanya HR + submodul `cca`; isinya (karyawan, penugasan) tidak berlaku. Ditolak.
*   **Departemen di `lna_job_roles`** seperti divisi. Mockup menunjukkan jabatan sama dengan departemen berbeda. Ditolak.
*   **Verdict wawancara ulang dari ringkasan terenkripsi** (`completedReinterviews` + `employeeResult` penuh). Membuka alasan AI tanpa perlu dan butuh data rencana (`planData`). `lim_measurements` sudah menyimpan skor post dan wawancara ulang per sesi. Ditolak.
*   **Contoh rekomendasi sebagai dialog di Hasil saya**. Mockup berpindah layar (`go.li`); halaman punya alamat sendiri dan breadcrumb. Dialog juga dipertimbangkan karena tidak menambah rute; ditolak karena tiga kartu lebar tidak muat baik di dialog 390 px.
*   **Membuka `/li` sungguhan dari tombol contoh**. Karyawan dengan rencana kosong hanya melihat "Belum ada rencana", yang tidak menjawab E-04. Ditolak.

## 9. Test (test-first, commit merah terpisah)

API (Jest, Postgres `ewi_test_pc`):
1. `tests/unit/lim-reinterview-verdict.test.js`: `reinterviewVerdict` konfirmasi (selisih 10 = terkonfirmasi), turun (selisih 11), kosong, nilai null, campuran turun+kosong = turun.
2. `tests/integration/dna-career.test.js`: (a) `department` di `/map`, `/decisions`, evidence; (b) `reinterview` null tanpa modul LIM; (c) dengan `module.lim` + entitlement + `lim.reinterview` dan satu wawancara ulang selesai → `{ verdict: 'confirmed', completedAt }`, tidak ada field skor/alasan; wawancara tenant lain tidak terbaca; (d) flag `lim.reinterview` mati → null.
3. `tests/integration/cca-wawancara.test.js` (atau `cca.test.js`): `questionCount === 4` di respons karyawan, pimpinan, HR.
4. `tests/integration/imports.test.js`: impor Karyawan dengan kolom "Departemen" mengisi `users.department`; baris tanpa departemen → null; > 255 karakter → galat baris.
5. Migrasi: `db:migrate` → `undo` satu langkah → `migrate`.

Web (Playwright e2e, API mock):
6. `e2e/tna-gap.spec.ts`: `asal=dash` breadcrumb "Dashboard utama" ke `/dash`; tanpa `asal` "Training Needs".
7. `e2e/core-competencies.spec.ts`: klik nama persyaratan → `/cc/gap?id=…&asal=ccvm`, h1, chip, KPI, breadcrumb "Corporate Vision & Mission" kembali ke tab vm; tab nilai → "Corporate Values"; "Ubah persyaratan" membuka panel ubah; id tak dikenal → galat.
8. `e2e/b4-dna.spec.ts`: DN-8 teks kartu JF tanpa "kompetensi"; DN-15 kartu tingkat kosong tanpa teks tampak; DN-7 tautan ada untuk akun dengan tampilan admin/super dan menuju `/admin/impor`, tidak ada untuk HR murni.
9. `e2e/b8-karyawan.spec.ts`: "P8 R3/R16/R17" diubah menjadi "… dengan Lihat contoh rekomendasi (R16 dibalik 30 Nov, UAT KY-01)": tombol ada di kartu kosong dengan copy MY-4, membuka halaman contoh berlabel "Ini contoh ilustratif", tiga kartu, tanpa permintaan `/api/` baru; kartu berisi rencana tidak menampilkan tombol contoh.
10. `e2e/cca-wawancara.spec.ts`: karyawan tanpa penugasan → chip "Belum ada penugasan", tombol "Menunggu penugasan atasan" nonaktif, "Sekitar 10 menit, 4 pertanyaan singkat."; ditugaskan → "Ditugaskan atasan".
11. `e2e/b16-cp.spec.ts`: header "Divisi · Departemen", departemen di sel; sub Keputusan "IT Service Delivery · Platform & Migration"; bukti "Terkonfirmasi" dan "Belum ada".
12. `apps/web` tidak punya runner test unit (hanya Playwright, `package.json`), jadi `origin.ts`, `employee-card.ts`, dan `contoh.ts` diuji lewat e2e 6, 7, 9, 10 (terverifikasi).

## 10. Daftar perubahan berkas (checklist)

- [ ] `CONTEXT.md` istilah (langkah 0, sudah)
- [ ] `apps/api/migrations/20261130030100-departemen-karyawan.js` (baru)
- [ ] `apps/api/src/db/lna-stores.js` `promotion.people` + `importEmployees` department
- [ ] `apps/api/src/modules/imports/kinds/employees.js` kolom Departemen
- [ ] `apps/api/src/modules/lim/reinterview-rules.js` `reinterviewVerdict`
- [ ] `apps/api/src/db/lim-stores.js` `latestReinterviewScores`
- [ ] `apps/api/src/modules/dna/career-routes.js` department + reinterview
- [ ] `apps/api/src/modules/dna/index.js` teruskan `entitlements`
- [ ] `apps/api/src/app.js` `entitlements` di `deps`
- [ ] `apps/api/src/modules/cca/index.js` `questionCount`
- [ ] test API (unit verdict, dna-career, cca, imports)
- [ ] `apps/web/src/screens/b5-tna/origin.ts` (baru) + `TnaGapView.vue`
- [ ] `apps/web/src/screens/b3-dashboard/DashboardView.vue` `asal: 'dash'`
- [ ] `apps/web/src/screens/b10-core-competencies/RequirementGapView.vue` (baru), `routes.ts`, `RequirementsTab.vue`
- [ ] `apps/web/src/screens/b10-core-competencies/employee-card.ts` (baru) + `InterviewAssignmentView.vue`, `apps/web/src/api/cca.ts` (`questionCount`)
- [ ] `apps/web/src/screens/b4-dna/DevelopmentNeedsView.vue` DN-7/8/15
- [ ] `apps/web/src/screens/b8-karyawan/MyResultsView.vue`, `routes.ts`, `ContohRekomendasiView.vue` + `contoh.ts` (baru)
- [ ] `apps/web/src/screens/b16-cp/CareerPromotionView.vue`, `api.ts`
- [ ] e2e: tna-gap, cc, dna, b8-karyawan, aiv, cp
- [ ] `docs/designs/paritas-mockup/p8-keputusan-r1-r22.md` R16 dibalik; `README.md` R16; `p5-lna.md` K-P5-1 diganti
- [ ] `docs/designs/paritas-mockup/gaps-lna.md`, `gaps-peran.md`, `gaps-modul.md` baris → **Ditutup** ([poc30-pc.md](../poc30-pc.md))
- [ ] `docs/designs/poc30-pc-pr.md` (langkah 7)

## 11. Verifikasi

`npm run lint -w apps/api`; migrasi naik-turun-naik; `npm test -w apps/api`; `npm run lint -w apps/web`; `npm run build -w apps/web`; `npm run e2e -w apps/web -- --trace off`.

## 12. Bahaya merge (untuk sesi induk)

*   `users.department` dipakai P-A (seed A5). Bila P-A juga menambah kolom departemen, pakai kolom ini dan hapus yang ganda.
*   `DashboardView.vue` (P-B D4) satu baris; `CareerPromotionView.vue` (P-B B1 breadcrumb CP) beberapa sel tabel; `CONTEXT.md` (P-B, P-D juga menambah istilah); `app.js` satu baris `deps`.

## 13. Triase review spek (langkah 3)

(diisi setelah review ikan mas)

*Drafted with EGM (egm-draft, tanpa gerbang persetujuan interaktif: keputusan bisnis sudah di brief paket dan kartu user 30 Nov)*
