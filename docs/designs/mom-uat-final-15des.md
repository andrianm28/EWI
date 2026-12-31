# MoM final UAT 11 Des · tutup celah sisa (15 Des 2026)

Status: spek putaran 2, sesudah review egm putaran 1 (`docs/designs/egm/mom-final/`, triase di bagian 9). Thread "Tutup celah MoM final UAT". Sumber: MoM final "MoM UAT ELGOS 11 Des 2026" (bagian 5–7, difinalkan 15 Des; dokumen internal, tidak disalin ke repo publik ini) dan cek celah thread infra. User memilih "tutup semua" (kartu thread infra, 15 Des 09.55 WIB). Uji ulang UAT dan kickoff pilot harus minggu ini.

Base kandidat (branch `claude/project-thread-e9ajwy`): `claude/project-thread-scbrmb` 0b0c913 + PR #86 (PK-U6, flag `tna.review_per_employee`) + PR #87 (PK-U1, flag `tna.catalog_fallback`) + PR #88 (EliteMentor di tab baru). Konflik #86 × #87 di `TinjauanView.vue` diselesaikan di commit merge 3def44e: pemilih karyawan dan pilihan modul Pareto/vendor/unduh gap sama-sama dipertahankan, course pilihan HR direset saat pindah gap atau karyawan, dan "Unduh daftar gap" memakai temuan karyawan terpilih.

Penanda: `[⚠️ BELUM TERVERIFIKASI]` asumsi yang belum dikonfirmasi; `[⏳ DITERIMA]` kekurangan yang sengaja diterima.

## 0. Ringkasan cakupan

| Butir | MoM | Sudah ada di base | Celah yang ditutup di sini |
| --- | --- | --- | --- |
| (a) | Action item 4: "laporan ke HR" setelah atasan menyelesaikan tindakan | PK-U5: pemilik Tandai selesai (catatan + tautan bukti), HR melihat blok penyelesaian di dalam formulir "Ubah tindakan" | Laporan ke HR (item di aplikasi + email) dan ringkasan baca-saja untuk tindakan Selesai |
| (b) | Keputusan 5: "Semua impor data dipusatkan di menu Admin; HR cukup dengan dashboard dan aksi"; action item 3 | PK-U4: semua impor di Admin › Impor data & integrasi | Halaman kelola data yang masih di menu HR (Library, Program & Course) dan tombol "Sahkan kamus" pindah ke tampilan Admin Organisasi |
| (c) | Action item 7: "Batasi wawancara ulang 2–3 kali per karyawan" (biaya token) | `MAX_RESTARTS = 2` hanya membatasi "Ulangi wawancara" di dalam satu sesi | Batas jumlah sesi wawancara TNA per karyawan per gap per proyek |
| (d) | Action item 5 dan bagian 7 "modul belum tersedia" (sudah dibangun di #86/#87) | Flag default mati, tidak di `demo-flags.js` | Cara menyalakan kedua flag di staging tanpa seed |

Di luar cakupan: agent DACUM (sudah PK-U3), format kinerja (PK-U7), koneksi EliteMentor (#83/EM API, thread lain), deploy (bukti berkas dan wawancara ulang dampak masuk putaran 2, bagian 11) (thread infra).

## 1. (a) Laporan penyelesaian Improvement Needs ke HR

### 1.1 Alur

1. Pemilik (atasan) menekan **Tandai selesai** dengan catatan dan tautan bukti (`POST /api/ina/actions/:id/owner-status`, `status: 'done'`, sudah ada PK-U5).
2. Setelah UPDATE berhasil, server mengirim **email ke HR** (bagian 1.3). Gagal kirim tidak membatalkan penyelesaian; jawaban memuat `hrNotified: true|false`.
3. HR membuka ELGOS: pengingat melayang (`ShellExtra.vue`, pola yang sama dengan pengingat pemilik PK-U5) menampilkan **"N tindakan perbaikan diselesaikan atasan."** dengan tombol **Lihat** ke `/ina?selesai=1`.
4. Di Improvement Needs, baris yang diselesaikan pemilik dan belum dilihat HR bertanda chip **"Baru selesai"** di kolom Status (sebelah chip Selesai). `?selesai=1` menyaring daftar ke status Selesai.
5. Klik baris berstatus Selesai (HR, flag `ina.workflow` menyala) membuka **ringkasan baca-saja** (bagian 1.4), bukan formulir "Ubah tindakan". Membuka ringkasan menandai tindakan itu **sudah dilihat HR** (`POST /api/ina/actions/:id/completion-seen`), sehingga chip dan hitungan pengingat berkurang.
6. Ringkasan punya tombol **Tutup** dan tautan sekunder **Ubah tindakan** (`?ubah=<id>`, formulir lama). PATCH tanpa `status` mempertahankan laporan penyelesaian, jadi HR bisa membetulkan tenggat/pemilik tanpa menghapus laporan atasan. Membuka ulang lewat menu status (keluar dari `done`) tetap mengosongkan catatan, bukti, dan `completion_seen_at` (aturan PK-U5 bagian 5).

Tindakan yang ditandai Selesai oleh HR sendiri (lewat menu status, `PATCH`) tidak memicu email dan langsung dianggap sudah dilihat (`completion_seen_at = now()` di UPDATE yang sama). Pemilik yang berperan HR (`OWNER_ROLES` memuat `hr_admin`) dan menyelesaikan lewat `owner-status` diperlakukan sebagai pemilik: laporan dibuat, tetapi penyelesai tidak pernah menjadi penerima emailnya sendiri. Penanda "sudah dilihat" dibagi semua HR tenant: HR pertama yang membuka ringkasan menghapus pengingat untuk semua HR `[⏳ DITERIMA]` (tenant pilot punya 1–2 akun HR).

### 1.2 Data dan migrasi

Migrasi `20261215000100-ina-laporan-hr.js` (raw SQL, ada `down`):

```sql
SET search_path TO "${S}";
ALTER TABLE ina_actions ADD COLUMN completion_seen_at timestamptz;
-- baris Selesai lama dianggap sudah dilihat: tidak membanjiri pengingat HR sesudah deploy
UPDATE ina_actions SET completion_seen_at = COALESCE(completed_at, now()) WHERE status = 'done';
```

`down`: `SET search_path` lalu drop kolom. Tidak ada data yang hilang selain penanda. Tanpa index (tenant punya puluhan tindakan) dan tanpa `hr_notified_at` (tidak ada yang membacanya; `hrNotified` cukup di jawaban dan audit). Akibat backfill: di staging, langkah 6c-2 butuh penyelesaian baru oleh atasan sesudah deploy.

Store `ina-stores.js`:
- `ownerStatus(..., to = 'done')`: tetap satu UPDATE bersyarat; `completion_seen_at = NULL` (laporan baru).
- `updateAction` (PATCH HR) ke `done`: `completion_seen_at = now()`; keluar dari `done`: `completion_seen_at = NULL`. PATCH tanpa `status` tidak menyentuh kolom ini.
- `markCompletionSeen(tenantId, id)`: `UPDATE ... SET completion_seen_at = now() WHERE tenant_id AND id AND status = 'done' AND completion_seen_at IS NULL RETURNING id` (idempoten; 0 baris bukan galat).
- `countUnseenDone(tenantId)`: jumlah baris `status = 'done' AND completion_seen_at IS NULL AND NOT involves_individual AND approval_status = 'approved'`.
- `hrRecipients(tenantId, { exclude })`: semua akun tenant dengan `status <> 'disabled'` (definisi aktif yang dipakai `eligibleOwner`) yang punya peran `hr_admin` di `user_roles`, punya email, dan bukan `exclude` (penyelesai). Paling banyak 10, urut nama; lebih dari itu dipotong dan dicatat di log.
- Pemetaan baris: `completionSeenAt`.

### 1.3 Email ke HR

- Penerima: `hrRecipients` (1.2). Satu email per penerima, `to` satu alamat (tidak membocorkan alamat HR lain).
- Subjek: "Tindakan perbaikan selesai dilaporkan".
- Isi tanpa judul temuan, teks tindakan, catatan, dan tautan bukti (pola privasi email PK-U5 bagian 8: isi bisa memuat detail operasional atau individu). Memuat: kategori, tanggal selesai (WIB). Nama penyelesai tidak dimuat (konsisten dengan email PK-U5 yang hanya menyapa penerima), dan tautan `<APP_BASE_URL>/ina?selesai=1`.
- Hanya bila `mailer` ada; dikirim paralel (`Promise.allSettled`), gagal per penerima dicatat di log `[ina.notify-hr]`. `hrNotified = true` bila minimal satu terkirim.
- Audit: event `owner_status` yang sudah ada mendapat `hrNotified` (boolean). Alamat email tidak masuk audit.

### 1.4 API

- `GET /api/ina/access/me`: bila `ina.dashboard` (`dash`), level `manage`, dan `ina.workflow` → `completedForHr` = `countUnseenDone` (pola gerbang `assignedActions`). Peran lain tidak mendapat kolom ini.
- `POST /api/ina/actions/:id/completion-seen` (gerbang `dashboard`, `workflow`, `MANAGE`): 404 bila tidak ada di tenant (termasuk id tenant lain); 403 untuk level selain `manage` (`requireLevel`); 409 `NOT_DONE` bila status bukan `done`; selain itu 200 `{ data: publicAction }`. Audit `read` individu tidak perlu karena tidak membuka data baru selain yang sudah dibaca lewat detail; dicatat audit `update` event `completion_seen`.
- `publicAction` level `manage`: tambah `completionSeen` (boolean: `true` untuk tindakan yang belum Selesai, untuk tindakan Selesai = `completion_seen_at` tidak null) agar chip hanya muncul di laporan yang belum dibuka.
- Saringan Selesai dilakukan di layar atas daftar HR yang sudah dimuat penuh (server mendukung `?status=done`, tetapi KPI dihitung sebelum saringan; layar tidak mengubah panggilannya).

### 1.5 Layar (flag `ina.workflow` menyala)

- `ShellExtra.vue`: pengingat ketiga `data-testid="ina-laporan"`, teks "{n} tindakan perbaikan diselesaikan atasan.", tombol "Lihat" (`UiButton :to`), tidak tampil di rute `ina`.
- `ImprovementNeedsView.vue`:
  - `editTo` untuk HR: baris `status === 'done'` dan `completion` ada → `?lihat=<id>`; baris lain tetap `?ubah=<id>`. `?lihat` mengikuti siklus `?ubah`: id tidak dikenal atau baris tidak lagi `done` → dibuang dari URL; level selain `manage` → dibuang; ringkasan dan formulir tidak tampil bersamaan (membuka satu menutup yang lain). `completion-seen` dipanggil hanya bila `completionSeen === false`, lalu baris lokal diperbarui dari jawaban (tanpa muat ulang daftar).
  - Panel `UiCard` "Ringkasan penyelesaian" (`data-testid="ina-ringkasan"`), judul `h2` fokus (tabindex −1) seperti formulir: Temuan, Kategori, Tindakan, Pemilik, Tenggat, lalu blok penyelesaian yang sudah ada (`data-testid="ina-penyelesaian"`: catatan, "Oleh … , tanggal WIB", tautan bukti tab baru `rel="noopener noreferrer"`). Daftar istilah memakai `<dl>`. Tombol "Tutup" mengembalikan fokus ke baris asal.
  - Chip "Baru selesai" (tone `review`) di sel Status untuk `completionSeen === false`.
  - `?selesai=1` → saringan status Selesai di daftar (chip saringan yang sudah ada bila ada; bila tidak, saringan sederhana di `rows`).
- Tampilan tidak berubah untuk flag mati (B9: klik baris Selesai tetap membuka formulir).

### 1.6 Test (test-first)

- API integrasi `ina-laporan-hr.test.js`: pemilik selesai → email ke semua HR aktif kecuali penyelesai (1.3), `hrNotified: true`; mailer gagal atau daftar penerima gagal dibaca → 200 dan teraudit, `hrNotified: false`; `access/me.completedForHr` 1 → `completion-seen` → 0; HR menandai Selesai sendiri → tidak ada email, hitungan 0; buka ulang → status dan catatan kosong; non-HR memanggil `completion-seen` → 403/404; `involves_individual` tidak dihitung.
- Migrasi naik-turun-naik (CI yang ada).
- E2E `ina-alur.spec.ts`: HR melihat pengingat "ina-laporan", klik Lihat → daftar Selesai, chip "Baru selesai", klik baris → ringkasan baca-saja tanpa tombol "Simpan"/isian, tautan bukti `target=_blank`; Tutup mengembalikan fokus.
- Regresi `kasus-uat-11des.mjs` UAT-6c: langkah menjadi "pengingat Lihat → klik tindakan Selesai → ringkasan".

## 2. (b) Menu HR hanya dashboard dan aksi

Keputusan user (kartu 15 Des 10.11 WIB, "Library + Program & Course saja"): **Library dan Program & Course pindah ke menu Admin Organisasi. Sahkan kamus dan Permintaan data karyawan tetap di HR.** Paruh kedua action item 3 ("tombol menu untuk halaman yang kini hanya lewat URL") sudah ditutup PK-U4 (impor di Admin; `/m/dna` tidak butuh butir menu lagi).

### 2.1 Penempatan

| Halaman | Menu sekarang | Menu sesudah | Rute bisa dibuka dari |
| --- | --- | --- | --- |
| Library (`lib`) | HR, grup Learning Intervention | Admin Organisasi | HR dan Admin (tautan HR tetap jalan: "Pesan ke vendor" PK-U1 di Tinjauan HR, sejak RV-1.19 di balik flag `tna.new_module_options`, "Mulai dari Library" di Permintaan & pengembangan) |
| Program & Course (`prog`) | HR, grup Learning Intervention | Admin Organisasi | HR dan Admin |
| Permintaan & pengembangan (`req`, `req-draf`) | HR | HR (tetap) | HR |
| Permintaan data karyawan (`dsr`) | HR | HR (tetap) | HR (aksi atas hak subjek data; RG-3 dan DPIA menempatkan HR sebagai pemroses) |
| Sahkan kamus | HR › Developmental Needs | HR (tetap) | HR |

- `menu.ts`: hapus butir `lib`/`prog` tampilan HR; tambah `{ key: 'lib' | 'prog', views: ['admin'], flag: 'module.li' }` tanpa grup, sesudah `jobs` dan sebelum `cfg`. Grup HR "Learning Intervention" tinggal "Permintaan & pengembangan".
- `b13-li/routes.ts`: meta `lib` dan `prog` → `views: ['hr', 'admin']`; `req`, `req-draf` tetap `['hr']`. Flag `module.li` dan entitlement `full_suite` tetap.
- Menu server `apps/api/src/core/rbac/menu.js` (dikirim di `/me/access.menu`) disamakan, plus `tests/unit/roles.test.js`.
- Tanpa flag baru: penempatan menu dari keputusan MoM/user, bukan fitur baru.

### 2.2 Isi halaman di tampilan Admin

Kartu dan tata letak tidak berubah (1:1 mockup). Predikat: `session.activeView === 'admin'`.

- **Prioritas Pareto**: API menghitung Pareto dari gap TNA per karyawan dengan `visibleEmployeeScope` (RG-3), dan `tenant_admin` hanya punya datanya sendiri. Jadi untuk `tenant_admin` API **tidak menghitung Pareto** (`pareto.available = false`, seperti tenant tanpa data gap), dan layar menampilkan `UiNote` "Prioritas Pareto dari gap karyawan dilihat HR." di tempat blok prioritas. Tidak ada pengecualian RG-3.
- **Aksi permintaan** (HR saja, API tetap HR): disembunyikan di Admin. LibraryView: "Minta modul prioritas yang generik ke …", "Minta ke {vendor}", "Kembangkan dengan ELGOS" beserta petunjuknya, "Buka rancangan modul", tautan ke Permintaan & pengembangan. ProgramView: "Minta semua modul generik di program ini" dan aksi per baris "Kembangkan"/"Minta ke …". Gantinya satu `UiNote`: "Permintaan modul ke vendor dan pengembangan dilakukan HR di Permintaan & pengembangan." "Tautkan course"/"Lepas tautan" (PATCH modul) tetap tersedia di Admin.

### 2.3 API

- `li`: `GET /modules`, `GET /modules/:id`, `PATCH /modules/:id`, `GET /catalog`, `GET /programs` → `requireRole(HR_ADMIN, TENANT_ADMIN)`; untuk `TENANT_ADMIN`, `loadPareto` dilewati. Rute `/modules/:id/request`, `/requests*`, `/modules/:id/draft`, `/drafts*` tidak berubah. `denyEmployeeContent` tetap untuk Super Admin.

### 2.4 Test

- Unit web menu: HR tanpa Library/Program & Course; Admin dengan keduanya (flag `module.li`); `dsr` dan `req` tetap di HR. Unit API menu server.
- API: `tenant_admin` 200 di lima rute li tanpa data Pareto; `tenant_admin` 403 di `POST /modules/:id/request` dan `POST /modules/:id/draft`; `learner` 403.
- E2E: Admin membuka Library dan Program & Course dari menu, tanpa tombol permintaan, dengan catatan; HR masih membuka `/lib` lewat tautan.

## 3. (c) Batas wawancara TNA per karyawan per gap per proyek

### 3.1 Aturan

MoM: "Pak Eji meminta wawancara ulang dibatasi 2–3 kali per karyawan karena biaya token." Tujuannya biaya token, jadi yang dihitung adalah **run wawancara AI**, bukan sesi: setiap kali sesi dimulai (persetujuan → `started_at`) dan setiap "Ulangi wawancara" di dalam sesi. Batas: **paling banyak 3 run per karyawan per gap per proyek** (konstanta `MAX_INTERVIEW_RUNS_PER_GAP = 3` di samping `MAX_RESTARTS`, tanpa pengaturan tenant). Contoh: wawancara pertama + 2 kali diulang = 3; atau 3 penugasan yang masing-masing dimulai sekali = 3.

Run satu sesi = `restart_count + (started_at IS NOT NULL ? 1 : 0)`. `restart()` mengosongkan `started_at` tetapi menaikkan `restart_count`, jadi sesi yang diulang lalu dibatalkan tetap terhitung. Sesi yang tidak pernah dimulai (dibatalkan/digantikan sebelum persetujuan) = 0.

Gap yang sama = `focus_kind` + `focus_competency_id` (gap kompetensi) atau `focus_kind` + `focus_metric_type` + `focus_metric_key` + `focus_period` (gap OKR/KPI/SLA, identitas yang sama dengan papan gap).

Unit "per gap per proyek" dipilih karena satu karyawan pilot bisa punya beberapa gap OKR berbeda, dan proyek baru (periode baru) memang butuh wawancara baru. Kasus terburuk satu karyawan = 3 run × jumlah gap aktif × jumlah proyek `[⏳ DITERIMA]`; laporan biaya AI mingguan (PO-10) memantau.

### 3.2 Kode

- `assignment.js`: `planAssignments({ eligible, existing, used, limit, now })`: karyawan dengan `used.get(userId) >= limit` → `skipped` alasan `limit`. Konstanta `MAX_INTERVIEW_RUNS_PER_GAP` diekspor. Fungsi murni.
- Store `interviews.assign`: di transaksi dan kunci yang sama (`tna-assign:tenant:project`, cukup karena hitungan per proyek), hitung `used` per karyawan untuk fokus gap ini dengan satu query `SUM(restart_count + (started_at IS NOT NULL)::int) GROUP BY interviewee_id`.
- Store `interviews.runsUsed(tenantId, sessionId)` untuk rute restart: jumlah run sesi-sesi dengan proyek, karyawan, dan fokus yang sama dengan sesi itu.
- Rute `POST /tna/assignments`: jawaban memuat `limit`. Bila tidak ada yang ditugaskan **dan semua** yang dilewati beralasan `limit` → 409 `INTERVIEW_LIMIT` "Batas 3 wawancara untuk gap ini sudah tercapai. Tinjau hasil wawancara sebelumnya." Campuran alasan dengan 0 ditugaskan → 200 seperti sekarang.
- Rute `POST /sessions/:id/restart` (TNA saja, sesi yang punya fokus gap): bila run sudah ≥ batas → 409 `INTERVIEW_LIMIT` "Batas 3 wawancara untuk gap ini sudah tercapai. Kirim ringkasan ke HR, dengan catatan bila tidak sesuai." `MAX_RESTARTS` tetap berlaku.
- Layar `TnaGapView.vue`: pesan per alasan: "{a} wawancara ditugaskan, {b} dilewati (sudah punya sesi terbuka), {c} dilewati (batas 3 wawancara per gap)"; 409 tampil di ringkasan galat. Layar wawancara karyawan memakai pesan galat API apa adanya. "Wawancara ke-x dari n" tidak dibangun (di luar mockup) `[⏳ DITERIMA]`.
- Undangan massal lama (`POST /projects/:projectId/interviews`) sudah dipensiunkan saat `tna.interview_assignment` menyala (staging menyala); tidak diubah `[⏳ DITERIMA]`.
- Tanpa flag baru: ini pengaman biaya seperti `MAX_RESTARTS`, bukan fitur (pengecualian aturan 3 dicatat di PR).

### 3.3 Test

Unit `planAssignments` (di bawah batas, tepat batas). Integrasi: 3 run → penugasan berikutnya 409 `INTERVIEW_LIMIT`; sesi diulang lalu dibatalkan tetap terhitung; gap lain dan proyek lain tetap bisa; campuran alasan → 200 dengan `skipped[].reason`; restart saat run = 3 → 409.

## 4. (d) Flag #86 dan #87 untuk staging

Keputusan: **tidak** dimasukkan ke `scripts/demo-flags.js`. Seed-dev hanya mengisi tenant `demo` di setiap deploy staging, bukan tenant UAT `elitery`, dan memasukkannya mengubah e2e demo (`FLAG_DEMO` harus sama) tanpa keputusan. Tidak ada skrip baru (review egm: jalur yang diaudit sudah ada):

1. Jalur utama: Admin Platform yang masuk ke tenant `elitery` memanggil `PUT /api/admin/flags/tna.review_per_employee` dan `PUT /api/admin/flags/tna.catalog_fallback` dengan `{ "enabled": true }` (`core/flags/admin-routes.js`: idempoten, menolak kunci tak dikenal, mencatat audit `feature_flag` from/to). Bila Admin Platform tidak bisa masuk ke tenant itu, thread infra memakai prosedur yang sama dengan saat menyalakan `ina.workflow` (PK-U5 bagian 12) dan menulis baris audit `feature_flag` yang setara.
2. `seed-uat-kosong.js` (tenant `uat` suite regresi) menyalakan kedua flag, supaya suite regresi meniru staging sesudah langkah 1.

## 5. Suara #77 (lokasi cadangan AS), catatan merge

0b0c913 memuat #77: `VOICE_LOCATION` bawaan kode `asia-south1,us-central1` dan persetujuan suara v0.3 (Mumbai atau AS). Keputusan: **dipertahankan apa adanya**. Bawaan itu dipilih user (kartu 11 Des, lalu "Gabung dan deploy sekarang" 13 Des), jadi thread ini tidak mengubahnya. Di etavm2, staging dan prod `.env` saat ini menulis `VOICE_LOCATION=asia-south1` saja (memori infra 13 Des), jadi cadangan AS **tidak aktif** di sana sampai thread infra mengubah `.env`. DPIA/DPA belum mencakup transfer ke AS: thread infra tidak boleh menambah `us-central1` ke `.env` sebelum tim legal memperbarui DPIA. Risiko yang diterima `[⏳ DITERIMA]`: lingkungan baru yang `.env`-nya tidak menulis `VOICE_LOCATION` memakai bawaan kode dan bisa mengirim audio ke AS. Dicatat di PR bagian Merge Danger; thread infra diminta selalu menulis `VOICE_LOCATION` eksplisit.

## 6. Daftar perubahan file

- [ ] `apps/api/migrations/20261215000100-ina-laporan-hr.js`
- [ ] `apps/api/src/db/ina-stores.js` (kolom, `markCompletionSeen`, `countUnseenDone`, `hrRecipients`)
- [ ] `apps/api/src/modules/ina/index.js` (email HR, `completion-seen`, `access/me.completedForHr`, `completionSeen`)
- [ ] `apps/api/tests/integration/ina-laporan-hr.test.js`
- [ ] `apps/web/src/api/ina.ts`, `screens/b9-ina/ShellExtra.vue`, `screens/b9-ina/ImprovementNeedsView.vue`
- [ ] `apps/web/e2e/ina-alur.spec.ts`
- [ ] `apps/web/src/shell/menu.ts`, `screens/b13-li/routes.ts`, `screens/b13-li/LibraryView.vue`, `screens/b13-li/ProgramView.vue`
- [ ] `apps/api/src/modules/li/index.js`, `apps/api/src/core/rbac/menu.js`, `apps/api/tests/unit/roles.test.js`
- [ ] test API peran li, e2e shell/li
- [ ] `apps/api/src/modules/tna/assignment.js`, `apps/api/src/db/lna-stores.js` (`assign`, `runsUsed`), `apps/api/src/modules/tna/gap-routes.js`, `apps/api/src/modules/interviews/index.js` (restart), `apps/web/src/screens/b5-tna/TnaGapView.vue`, test
- [ ] `apps/api/scripts/seed-uat-kosong.js`
- [ ] `tests/regresi/kasus-uat-11des.mjs` (UAT-6c ringkasan + pengingat, UAT-5x pemilih karyawan bila perlu), `apps/web/e2e/ina-alur.spec.ts` (blok penyelesaian lewat `?lihat`)
- [ ] `CONTEXT.md` (istilah "Laporan penyelesaian", "Batas wawancara per gap")

## 7. Runbook staging (untuk thread infra, setelah persetujuan ketik user)

1. Backup DB staging (staging berisi data UAT nyata).
2. Deploy image kandidat; `db:migrate` menjalankan `20261215000100-ina-laporan-hr` (baris Selesai lama ditandai sudah dilihat).
3. Nyalakan `tna.review_per_employee` dan `tna.catalog_fallback` untuk tenant `elitery` lewat bagian 4 langkah 1 (diaudit).
4. `.env` tetap `VOICE_LOCATION=asia-south1` (bagian 5).
5. Cek: HR elitery melihat pemilih karyawan di Tinjauan HR; menu HR tanpa Library/Program & Course; menu Admin Organisasi dengan keduanya.

## 8. Dampak panduan UAT (thread "Buat panduan UAT e2e semua peran di env demo")

- 5-1..5-4: Tinjauan HR punya pemilih "Karyawan" (PK-U6) dan, bila tidak ada modul cocok, tiga pilihan (PK-U1).
- 6c-2: HR membuka pengingat "… tindakan perbaikan diselesaikan atasan." › Lihat › klik baris Selesai › ringkasan baca-saja (catatan, tautan bukti, oleh siapa, kapan).
- Teks menu HR: Library dan Program & Course tidak lagi di menu HR; ada di menu Admin Organisasi.
- Wawancara: maksimal 3 kali (termasuk "Ulangi wawancara") per karyawan per gap per proyek.

## 9. Triase review egm putaran 1

Laporan: `docs/designs/egm/mom-final/`. Z = zoom-out, D = design, R = readiness.

| Temuan | Keputusan |
| --- | --- |
| Z1 (b) salah baca MoM; D3 Sahkan di Admin mengunci HR | Diangkat ke user (kartu). User memilih Library + Program saja; Sahkan dan DSR tetap HR. |
| D1/R1 Pareto memakai scope RG-3 tenant_admin | Perbaiki: Pareto tidak dihitung untuk tenant_admin, catatan di layar (2.2). |
| R2/R3/D8 tombol aksi Library dan Program | Perbaiki: daftar tombol nyata, disembunyikan di Admin (2.2). |
| R4/D14 meta rute bersama, menu server | Perbaiki (2.1). |
| R5/R6/R7 Sahkan di JobsView, KelolaDataAdmin, teks "disahkan HR" | Tidak relevan lagi (Sahkan tetap HR). |
| Z2/D2/R11 batas tidak membatasi biaya, restart mengosongkan started_at | Perbaiki: hitung run (sesi dimulai + ulangi), maks 3, restart juga diperiksa (3). Unit per gap per proyek dipertahankan dengan kasus terburuk tertulis DITERIMA. |
| Z3/R12/D17 pengaturan tenant tanpa jalur tulis | Perbaiki: konstanta. |
| R10 INTERVIEW_LIMIT vs 200, teks layar | Perbaiki (3.2). |
| D16 identitas gap OKR memuat metricType | Perbaiki (3.1). |
| Z4 (a) berlebih | Sebagian: `hr_notified_at`, index, logika penyetuju-dulu dibuang. Item di aplikasi, ringkasan baca-saja, dan email tetap karena diminta eksplisit di cakupan thread ini. |
| D5 ringkasan memaksa buka ulang yang destruktif | Perbaiki: tautan sekunder "Ubah tindakan" (1.1). |
| D7/R8/R9 penerima email, HR sebagai pemilik, seen dibagi | Perbaiki: semua HR aktif kecuali penyelesai; seen dibagi DITERIMA (1.1, 1.2). |
| D9/R16 search_path, backfill vs 6c-2 | Perbaiki (1.2, 8). |
| D11/R17 gerbang `dash` | Perbaiki (1.4). |
| D12/R marker status=done | Perbaiki: saring di layar (1.4). |
| D13 email berurutan | Perbaiki: `Promise.allSettled` (1.3). |
| D15/R14 test dan siklus `?lihat` | Perbaiki (1.4, 1.5). |
| D19 nama penyelesai di email | Perbaiki: tidak dimuat (1.3). |
| Z5/D4/R13/R19 skrip flag baru | Perbaiki: tanpa skrip; pakai `PUT /api/admin/flags/:key` yang diaudit (4). |
| Z9/D6 flag baru untuk (a) dan (c) | Tolak dengan alasan: (a) melengkapi alur D3 yang sudah di balik `ina.workflow`; (c) pengaman biaya seperti `MAX_RESTARTS`. Dicatat di PR untuk Andrian. |
| Z6 pecah jadi beberapa PR | Tolak: koordinator meminta satu kandidat integrasi dengan regresi penuh hijau; urutan commit per butir memudahkan revert. |
| D10/Z8 bawaan suara AS | Tunda: keputusan user 11/13 Des; risiko DITERIMA dan dicatat di Merge Danger (5). |
| R15/R20 penomoran langkah | Perbaiki: spek memakai kode panduan (1a-4, 6c-2) dan id regresi (UAT-6c) terpisah. |
| Pembaca naif: singkatan | Sebagian: istilah baru ditambahkan ke `CONTEXT.md`; singkatan proyek lain dirujuk ke spek induknya. |

## 10. Triase review diff (egm codebase-details + implementation-readiness)

| Temuan | Keputusan |
| --- | --- |
| `notifyHr` tanpa pengaman: galat daftar penerima memberi 500 setelah penyelesaian tersimpan, audit hilang | Perbaiki: `.catch` → `hrNotified: false`, audit tetap ditulis; test baru. |
| Gerbang Pareto memakai daftar tolak peran | Perbaiki: Pareto hanya bila `scopeFor().all` (gagal-tertutup, helper RG-3 yang ada). |
| Test `involves_individual` tidak dihitung belum ada | Perbaiki: test baru. |
| Daftar test 1.6 masih menyebut penyetuju-dulu | Perbaiki (1.6). |
| `completionSeen` untuk tindakan belum Selesai | Perbaiki spek (1.4): `true`, supaya chip hanya di laporan. |
| `r.limit ?? 3` di layar | Perbaiki: `limit` wajib di tipe. |
| Cek batas di rute ulangi di luar transaksi | DITERIMA: `restart()` mengunci baris `FOR UPDATE ... status = 'in_progress'`, ulangi ganda menunggu lalu gagal. Sesi lama yang sudah ≥ 3 run masih bisa dimulai sekali. |
| Alasan `in_progress`/`open_session` didahulukan atas `limit` | DITERIMA dan dicatat: sesi yang masih terbuka lebih berguna untuk HR daripada batas. |
| Drift layar: baris filter "Prioritas" disembunyikan di tampilan Admin; spanduk "Menampilkan tindakan berstatus Selesai · Tampilkan semua" di `?selesai=1` | DITERIMA dan dicatat: filter Pareto selalu kosong untuk Admin; spanduk membuat saringan terlihat dan bisa dibatalkan. |
| HR pemilik melihat laporannya sendiri di pengingat | DITERIMA: jarang (tenant pilot 1–2 HR); emailnya tetap tidak dikirim ke dirinya. |
| Duplikasi kecil (teks catatan Admin, `withoutKeys`/`dropQuery`, kerangka email, kelas chip) | Tunda: perapian, tidak mengubah perilaku. |
| Kalimat pembuka Library menyebut "dapat diminta" di tampilan Admin | Tunda: teks mockup; catatan Admin di detail sudah menjelaskan siapa yang meminta. |


## 11. Putaran 2: sesuaikan penuh dengan MoM (user 15 Des 14.47 WIB)

User: "sesuaikan sepenuhnya dengan mom". Butir 3 MoM dibaca harfiah (kartu 15 Des 14.48 WIB, "Tetap di HR (sesuai teks MoM)"): impor di Admin (PK-U4), HR berisi dashboard dan aksi; Sahkan kamus dan Permintaan data karyawan adalah aksi, jadi tetap di HR. Tiga celah sisa:

### 11.1 Bukti berkas saat Selesai (MoM 3.4 "melampirkan bukti (misalnya SOP baru)", action item 4) · flag `ina.evidence_file`

- Satu berkas bukti per tindakan, kolom di `ina_actions`: `evidence_file_key`, `evidence_file_name`, `evidence_file_mime`, `evidence_file_size`, `evidence_file_at` (migrasi `20261215000200-ina-bukti-dampak.js`, ada `down`).
- Penyimpanan: port `storage` yang sama dengan dokumentasi Learning Delivery (B14): disk `EWI_UPLOAD_DIR` di etavm2, kunci `<tenantId>/<uuid>`, mode 0600; tipe dari isi berkas (`detectType`), hanya **PDF, JPEG, PNG, WebP**; batas ukuran `uploads.maxBytes`. Tanpa `EWI_UPLOAD_DIR` unggah menjawab 501 dan layar menyembunyikan isian berkas (`access/me.evidenceFile = false`).
- `POST /api/ina/actions/:id/evidence-file?filename=` (body mentah): hanya pemilik, tindakan disetujui, status `in_progress`. Mengganti berkas sebelumnya (berkas lama dihapus setelah baris diperbarui). Audit `create ina.action_evidence`.
- Ganti berkas: baris dikunci (`FOR UPDATE`), kunci lama dibaca di transaksi yang sama, berkas lama dihapus hanya setelah commit.
- Siklus hidup: HR mengubah status atau pemilik tindakan → berkas dilepas dan dihapus (sama dengan catatan dan tautan yang dikosongkan saat status berubah). Berkas yang diunggah lalu tidak jadi diselesaikan tetap menempel pada tindakan dan diganti unggahan berikutnya. Berkas tidak dienkripsi per tenant (sama dengan dokumentasi LD, mode 0600 di etavm2) `[⏳ DITERIMA]`; hapus data karyawan (DSR) tidak menyentuh tindakan karena tindakan milik pemilik, bukan karyawan asal temuan `[⏳ DITERIMA]`.
- Unduh: 404 bila tindakan menyangkut individu, flag mati (403 flag), atau pemanggil bukan pemilik sekarang; 501 tanpa storage; nama dari `safeFilename` + `filename*`; Content-Length diperiksa sebelum body dibaca.
- `owner-status` ke `done`: bukti wajib **salah satu**: tautan atau berkas (flag mati: tautan wajib seperti sekarang).
- `GET /api/ina/actions/:id/evidence-file`: HR (level manage) atau pemilik tindakan; atasan lain dan karyawan 404. `Content-Disposition: attachment`, `nosniff`, `no-store`. Audit `read`.
- Jawaban: `completion.evidenceFile = { name, mime, size }` atau null. Email ke HR tidak memuat berkas.
- Layar: panel "Tandai selesai" menambah isian "Berkas bukti (PDF atau gambar)"; berkas diunggah lebih dulu, lalu penyelesaian dikirim. Ringkasan HR menampilkan "Unduh berkas bukti (nama)".

### 11.2 Wawancara ulang dampak (MoM 3.4 "setelah itu, karyawan diwawancarai ulang untuk mengukur dampaknya") · flag `ina.impact_interview`

- Menggantikan penundaan D3 ("setelah pilot") atas permintaan user.
- `POST /api/ina/actions/:id/impact-interview` `{ dueDate? }`: HR (manage), tindakan `done`, temuan asal punya sesi TNA dengan fokus gap (selain itu 409 `NO_INTERVIEW`). Tenggat divalidasi sama dengan penugasan gap (besok sampai 30 hari). Membuat penugasan wawancara TNA baru lewat `stores.interviews.assign` untuk karyawan temuan itu, dengan proyek, fokus gap, dan label yang sama dengan sesi asal; durasi 15 menit; tenggat bawaan 7 hari (WIB). Proyek ditutup → 409 `PROJECT_CLOSED`. Akun karyawan nonaktif → 409 `EMPLOYEE_INACTIVE` (25 Des).
- **Tindakan dibuka lagi** (25 Des, `perbaikan-review-25des-pr89.md` bagian 6): wawancara dampak yang belum dimulai dibatalkan dan tautannya dilepas, jadi dampak bisa diukur lagi setelah Selesai berikutnya.
- **Batas wawancara**: satu wawancara dampak per tindakan, **di luar** batas 3 run per gap (bagian 3). Alasan: MoM meminta keduanya; bila dampak ikut batas, karyawan yang sudah mengulang dua kali tidak pernah bisa diukur dampaknya. Biaya tetap terbatas: satu run per kali tindakan ditandai Selesai (bisa diminta lagi hanya bila sesi dampak sebelumnya dibatalkan/digantikan, atau tindakan dibuka lagi lalu diselesaikan lagi; lihat 11.2). Run dampak tetap terhitung bila HR kemudian menugaskan wawancara gap biasa. Sesi terbuka karyawan di proyek itu (aturan satu sesi terbuka per orang per proyek) → 409 `OPEN_SESSION`; dampak sudah diminta → 409 `IMPACT_EXISTS`.
- Label fokus diberi akhiran " (ukur dampak)" supaya karyawan dan Tinjauan HR membedakannya.
- Kolom `ina_actions.impact_session_id` (FK `ON DELETE SET NULL`) dan `impact_requested_at`. Status dibaca dari sesi (bukan disalin). Jawaban manage: `impact = { sessionId, status } | null`, `impactAvailable` (temuan punya sesi fokus gap dan akun karyawannya aktif).
- Hasil wawancara dampak masuk tinjauan TNA seperti wawancara lain (HR melihat apakah masalah masih muncul). Audit `create tna.interview_assignment` dengan `reason: 'ina_impact'`.
- Layar: ringkasan HR menambah tombol "Wawancara ulang untuk ukur dampak" (bila tersedia), lalu status "Wawancara dampak: dijadwalkan/berjalan/selesai".

### 11.3 "Buat modul" saat tidak ada modul cocok (MoM 3.4 "menawarkan pembuatan modul atau pemesanan kepada vendor") · di balik `tna.catalog_fallback`

> Sejak RV-1.19 (rapat 23 Des), "Buat modul dengan ELGOS" dan "Pesan ke vendor" juga menunggu flag `tna.new_module_options`, bawaan mati. Alurnya belum siap dipakai, jadi disembunyikan dulu dan tidak dibuang.

- Kartu PK-U1 menambah pilihan "Buat modul dengan ELGOS" (bila Learning Intervention aktif): untuk sampai tiga modul Library terkait, tombol per modul memanggil `POST /api/li/modules/:id/draft` lalu membuka rancangan; galat API (mis. jalur permintaan aktif) tampil di ringkasan galat. Tanpa modul terkait atau lebih dari tiga: tautan ke Permintaan & pengembangan.
- Web saja; API li tidak berubah. Tombol nonaktif selama permintaan berjalan. Tetap di balik `tna.catalog_fallback` karena bagian dari kartu PK-U1 yang sama (MoM menyebut tiga jalan: buat, Pareto, vendor) `[⏳ DITERIMA]`.

### 11.4 Test

- API: berkas bukti (tipe ditolak, bukan pemilik 404, status bukan in_progress 409, selesai dengan berkas saja, unduh HR/pemilik, atasan lain 404, ganti berkas menghapus berkas lama, flag mati 403, storage null 501); wawancara dampak (201 dan sesi untuk karyawan temuan dengan fokus sama **walau batas 3 run sudah tercapai**, kedua kali 409 IMPACT_EXISTS, boleh lagi setelah sesi dampak dibatalkan, sesi terbuka 409 OPEN_SESSION, temuan tanpa sesi bergap 409 NO_INTERVIEW, proyek ditutup 409, bukan done 409, flag mati 403, bukan HR 403).
- E2E: atasan Selesai dengan berkas; HR unduh dan memicu wawancara dampak; kartu tanpa modul menampilkan "Buat modul dengan ELGOS" dan membuka rancangan.
- Regresi UAT: 6b melampirkan berkas PDF; 6c memicu wawancara dampak; seed uji ulang menyalakan dua flag baru.
