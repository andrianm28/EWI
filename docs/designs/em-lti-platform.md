# EM-LTI: ELGOS sebagai LTI 1.3 Platform untuk EliteMentor (demo 25 Nov)

Status: draf 25 Nov 2026, direvisi setelah review egm spek (12 temuan; triase di §11). Sumber: brief `demo-25nov/brief-elitementor-lti.md` (keputusan user 25 Nov 01.19 WIB "EliteMentor simulasi di stack demo" dan "elitementor pake lti"), ADR 0003, kontrak tool EliteMentor di repo `lti-dashboard-backend` (`src/lti/oidc.js`, `src/lti/jwt.js`), mockup Pak Eji layar "Rencana belajar" (liCards) dan "EliteMentor" (langkah belajar, tanya jawab, check-in, kuis, hasil).

## 1. Tujuan

Karyawan membuka modul EliteMentor langsung dari ELGOS (online: "Belajar dengan EliteMentor"; offline: "Ujian di EliteMentor" dengan check-in kode sesi), lalu progres, kehadiran, dan skor kembali ke ELGOS (Learning Delivery, Rencana belajar). "Tugaskan di EliteMentor" di tinjauan HR bekerja tanpa API REST EliteMentor: penugasan = membuat resource link LTI.

EliteMentor adalah LTI 1.3 Tool. ELGOS menjadi LTI 1.3 Platform. Di stack demo, tool diperankan `em-sim` (berlabel "EliteMentor (simulasi)") yang meniru kontrak tool asli.

Prioritas dan garis potong (review egm #6): P0 peluncuran online + skor + rencana belajar; P1 check-in dan skor offline; P2 penugasan HR mode LTI. Bila waktu habis, P2 lalu P1 dipotong lewat kartu keputusan.

Celah kontrak dengan EliteMentor asli (dicatat, bukan dibangun): (1) AGS belum ada di EliteMentor, jadi AGS di sini hanya dipakai simulator sampai EliteMentor membuat klien AGS; (2) EliteMentor membuat Organization per `issuer` saja, sehingga semua tenant ELGOS akan jatuh ke satu organisasi sampai EliteMentor memakai (issuer, client_id); (3) state EliteMentor disimpan di `express-session`; cookie SameSite=Lax tidak ikut pada form_post lintas situs, jadi launch dari domain ELGOS ke EliteMentor asli kemungkinan gagal "state mismatch" (simulator satu origin tidak mengalaminya).

Di luar cakupan: layar Admin Tenant untuk mendaftarkan tool (demo memakai seed; isian lewat SQL/skrip), Deep Linking, NRPS, AGS `results` GET, perubahan di repo EliteMentor (AGS belum ada di sana; ELGOS harus didaftarkan di `lti_platforms` EliteMentor).

## 2. Istilah

Lihat `CONTEXT.md`: **Tool LTI**, **Resource link**, **Tiket peluncuran**, **AGS**.

## 3. Alur

### 3.1 Peluncuran (OIDC third-party initiated login, LTI 1.3 Core §5.1)

1. Web: karyawan menekan tombol di kartu Rencana belajar. `POST /api/my/elitementor/launch { linkId }` (Bearer sesi ELGOS).
2. API memeriksa: flag `em.lti`, link milik tenant dan milik karyawan ini (online: `user_id` link; offline: karyawan peserta pelatihan), tool aktif. Membuat **tiket peluncuran** (acak 32 byte, yang disimpan hanya SHA-256-nya, berlaku 5 menit, sekali pakai) dan pengikat browser (acak 32 byte, cookie `elgos_lti_<16 heksadesimal pertama hash tiket>` HttpOnly, Secure bila https, SameSite=Lax, Path=/api/lti/authorize, 5 menit; hash-nya di tiket, review egm #9), lalu menjawab `{ url }` = `login_url` tool + query `iss`, `login_hint` (= `sub` karyawan), `target_link_uri` (= `launch_url` tool), `client_id`, `lti_deployment_id`, `lti_message_hint` (= tiket).
3. Web membuka `url` di tab baru (UAT 15 Des: Rencana belajar tetap di tab asal). Tab kosong dibuka sinkron saat klik agar tidak diblokir pemblokir pop-up, `opener` diputus (setara noopener), lalu diarahkan ke `url`; bila API gagal, tab kosong ditutup dan galat diumumkan; bila browser menolak tab baru, peluncuran jatuh ke tab yang sama. Tombol "Kembali ke ELGOS" di halaman tool membuka Rencana belajar di tab itu; karyawan tetap masuk karena tab baru menerima salinan sessionStorage (token) dari tab asal. Header Referer (`/li`) tetap terkirim ke tool (tidak ada data pribadi di URL itu). Saat karyawan kembali ke tab asal, Rencana belajar dimuat ulang (`visibilitychange`) sehingga status kartu terbaru tampil.
4. Tool membuat state + nonce, lalu mengarahkan browser ke `GET|POST /api/lti/authorize` dengan `scope=openid`, `response_type=id_token`, `response_mode=form_post`, `prompt=none`, `client_id`, `redirect_uri`, `login_hint`, `lti_message_hint`, `state`, `nonce`.
5. ELGOS authorize (tanpa Bearer, karena navigasi browser): parameter wajib lengkap dan bernilai sesuai spek; tiket ditemukan lewat hash, belum dipakai, belum kedaluwarsa; `client_id` = tool tiket; `login_hint` = `sub` tiket; `redirect_uri` sama persis (string) dengan salah satu `redirect_uris` tool setelah diselesaikan terhadap `APP_BASE_URL`; cookie tiket itu cocok dengan pengikatnya (nama per tiket, supaya klik ulang tidak menggagalkan tab lain). Tiket ditandai terpakai secara atomik (`UPDATE ... WHERE used_at IS NULL RETURNING`) sebelum pemeriksaan lain, jadi permintaan yang gagal pemeriksaan apa pun juga menghanguskan tiket (lebih aman terhadap tebakan berulang; karyawan cukup menekan tombol lagi). Flag `em.lti` dicek ulang.
6. ELGOS menjawab halaman HTML yang mem-POST `id_token` + `state` ke `redirect_uri` (form auto-submit dengan skrip ber-nonce CSP, plus tombol "Lanjutkan ke EliteMentor" untuk browser tanpa JS). Header CSP helmet **diganti seluruhnya**: `default-src 'none'; script-src 'nonce-…'; style-src 'unsafe-inline'; form-action <origin redirect_uri>; base-uri 'none'; frame-ancestors 'none'`, plus `Cache-Control: no-store` dan `Referrer-Policy: no-referrer`. Rute authorize dan token memasang `express.urlencoded({ extended: false, limit: '16kb' })` sendiri (app hanya punya `express.json`, review egm #1).
7. Gagal di langkah 5: halaman galat HTML 400 berbahasa Indonesia ("Tautan EliteMentor sudah tidak berlaku. Kembali ke ELGOS dan tekan tombolnya lagi."), tanpa redirect ke tool (tidak ada `redirect_uri` yang tervalidasi).

### 3.2 id_token (RS256, kid = thumbprint JWK, umur 5 menit)

| Klaim | Isi |
| --- | --- |
| `iss` | `LTI_ISSUER` (default `APP_BASE_URL`), tanpa garis miring akhir. Dev: nilai tetap `https://elgos-dev.local`, tidak ikut URL tunnel (review egm #5) |
| `aud` | `client_id` tool |
| `sub` | id pengguna LTI acak (32 hex) yang disimpan di `lti_user_subs` saat peluncuran pertama. Stabil per karyawan, tidak membuka id internal, tidak bergantung pada rotasi secret; AGS mencari karyawan langsung lewat tabel ini (review egm #11) |
| `nonce`, `iat`, `exp` | dari permintaan tool; `exp = iat + 300` |
| `name`, `email` | nama dan email karyawan (EliteMentor membutuhkan identitas; data pribadi yang keluar dicatat di §8) |
| `…/claim/message_type` | `LtiResourceLinkRequest` |
| `…/claim/version` | `1.3.0` |
| `…/claim/deployment_id` | `deployment_id` tool |
| `…/claim/target_link_uri` | `launch_url` tool |
| `…/claim/roles` | `http://purl.imsglobal.org/vocab/lis/v2/membership#Learner` |
| `…/claim/resource_link` | `{ id: linkId, title }` |
| `…/claim/context` | `{ id: "<HMAC tenant 16 hex>:<courseRef>", label: courseRef, title }` (tanpa UUID tenant, review egm #7) |
| `…/claim/custom` | `{ course_code, mode: "online"/"offline", session_code? (offline), training_title?, em_start? }`. `em_start = "next_module"` hanya pada launch online saat flag `em.module_start` menyala (25 Des, `em-mulai-modul.md`): EliteMentor mendaratkan karyawan di modul berikutnya yang belum lulus dan mentor membuka pelajaran |
| `…/claim/launch_presentation` | `{ document_target: "window", return_url: APP_BASE_URL + "/li" }` |
| `lti-ags/claim/endpoint` | `{ scope: [lineitem, score], lineitems: <base>/api/lti/ags/links/:id/lineitems, lineitem: <base>/api/lti/ags/links/:id/lineitem }` |

### 3.3 Nilai balik (AGS 2.0)

- `POST /api/lti/token`: `grant_type=client_credentials`, `client_assertion_type=urn:ietf:params:oauth:client-assertion-type:jwt-bearer`, `client_assertion` (JWT RS256 dari tool, `algorithms: ['RS256']` dipaku, `kid`/`jti`/`iat`/`exp` wajib: `iss = sub = client_id`, `aud` ∈ {`<base>/api/lti/token`, `LTI_ISSUER/api/lti/token`, `LTI_ISSUER`}, `exp` ≤ 5 menit ke depan, `jti` sekali pakai sampai `exp`), `scope` (scope AGS yang dikenal disaring: lineitem.readonly, lineitem, score; tanpa satu pun scope dikenal = `invalid_scope`). id_token hanya mengiklankan scope `score` dan URL `lineitem`. Kunci tool diambil dari `jwks_url` tool (cache 5 menit, timeout 5 detik, maksimal 64 KB). Jawaban `{ access_token, token_type: "Bearer", expires_in: 3600, scope }`. Token = JWT RS256 kunci platform dengan `aud = "elgos-lti-ags"` (berbeda dari audience sesi `ewi`, jadi tidak pernah diterima sebagai sesi), `sub = toolId`, `tid = tenantId`, `scope`.
- Satu lineitem implisit per resource link (URL di klaim). `GET lineitems`/`lineitem` tidak dibangun untuk demo (review egm #6): tool membaca URL lineitem dari klaim.
- `POST …/links/:id/lineitem/scores` (`application/vnd.ims.lis.v1.score+json` atau JSON): `userId` (= `sub`), `scoreGiven`, `scoreMaximum`, `activityProgress`, `gradingProgress`, `timestamp`, opsional `comment`, dan ekstensi non-standar `progressPct` (0–100) untuk progres belajar. Jawaban 204.

Pemetaan skor ke ELGOS (`toSyncEvent`, fungsi murni):

| Link | activityProgress / gradingProgress | Efek |
| --- | --- | --- |
| online | Initialized, Started, InProgress | `learning.progress` status `in_progress`, `progressPct` dari ekstensi bila ada; rencana belajar `new` → `in_progress` |
| online | Completed + FullyGraded | `learning.progress` status `completed` (lulus) atau `failed` (skor < 70), `score` = scoreGiven/scoreMaximum×100; rencana `completed` bila lulus; `lna_catalog_completions` passed/failed bila item katalog ada |
| offline | Started (check-in) | kehadiran peserta = hadir (`attendance=true`), tanpa skor |
| offline | Completed + FullyGraded | `assessment.result` skor ke peserta (logika `applyAssessment` B14, dicocokkan `assessment_ref`) dan kehadiran = hadir |
| lainnya | — | 204, dicatat `ignored` |

Idempotensi: `event_id = "lti:" + linkId + ":" + sub + ":" + timestamp ISO ternormalisasi + ":" + activityProgress` lewat `ld_sync_events` (B14). `timestamp` lebih dari 5 menit di depan jam server ditolak 400 (sama dengan `MAX_CLOCK_SKEW_MS` B14, review egm #4).

Penerapan ke B14 (review egm #3, ditolak sebagian): event dibentuk langsung oleh `toSyncEvent`, tidak lewat `normalizeEvent` (tanpa `organizationId`). `applySyncEvent` dipakai apa adanya: karyawan dicocokkan lewat email (unik per tenant, karyawan sudah ditentukan dari `sub`), dan asesmen offline dicocokkan lewat `assessment_ref` = `course_ref` link pada pelatihan `source='manual'`. Kehadiran memakai fungsi store baru `markAttendance`. Skor lebih lama dari event terakhir diabaikan (aturan `last_event_at` B14). Ambang lulus 70 `[⚠️ BELUM TERVERIFIKASI]` (EliteMentor menghitung `passing_score` per kuis, tidak dikirim AGS); jadi konstanta `PASSING_SCORE` di `modules/lti/domain.js`.

Gerbang AGS: token valid untuk tool aktif, link milik tenant tool itu, `userId` = sub karyawan yang berhak atas link (online: pemilik; offline: peserta), flag `em.lti`, entitlement + flag `module.ld` untuk efek Learning Delivery (tanpa itu rencana belajar tetap diperbarui).

### 3.4 Penugasan HR ("Tugaskan di EliteMentor")

`POST /api/tna/plan-items/:id/assign` tetap satu jalur. Cek `lms_export` (ASSIGN_VIA_EXPORT) dan `catalogSource` (COURSE_NOT_IN_TARGET) tetap lebih dulu (review egm #12). Sejak RV-1.20 course rencana juga harus aktif di katalog organisasi (COURSE_NOT_IN_CATALOG), karena EliteMentor membuat program kosong untuk kode yang tidak dikenalnya. `assignGate` memilih adapter: (a) mode LTI: flag `em.lti` + tool aktif untuk tenant, atau (b) jalur lama (adapter REST + `elitementorOrganizationId` + `em.gaps_autosend`). Mode LTI didahulukan; keduanya memakai antarmuka `assign()` yang sama. Di mode LTI `assign()` membuat resource link `kind=plan_item` (idempoten per rencana) dan mengembalikan `ref = linkId`; status rencana `sent`, target `elitementor` (kolom yang sudah ada). Tidak ada panggilan jaringan, jadi tidak ada galat 502.

### 3.5 Rencana belajar karyawan

`GET /api/my/learning-plan` menambah per kartu: `lti: { linkId, label }` bila link ada dan flag `em.lti` menyala; plus kartu pelatihan offline (`ld_trainings.mode='offline'`, `assessment_mode='elitementor'`, karyawan peserta, status bukan cancelled/done) dengan `mode: 'Offline'`, `code: assessment_ref`, dan `lti` (link `kind=offline_training` dibuat saat seed atau saat HR memilih asesmen EliteMentor; untuk demo: seed). Kartu dengan `lti` menampilkan tombol "Belajar dengan EliteMentor" (online) atau "Ujian di EliteMentor" (offline) yang memanggil §3.1. Tanpa `lti`, perilaku lama (tautan katalog atau "Tautan belum tersedia").

## 4. Data dan migrasi (`20261125000100-lti-platform.js`, dengan `down`)

- `lti_tools`: id, tenant_id, name, client_id (unik global), deployment_id, login_url, launch_url, redirect_uris text[], jwks_url, status (`active`/`disabled`), timestamps. Unik (tenant_id, name). URL yang diawali `/` diselesaikan terhadap `APP_BASE_URL` (simulator di origin yang sama); `jwks_url` boleh URL internal (hanya dipanggil server).
- `lti_resource_links`: id, tenant_id, tool_id, kind (`plan_item`/`offline_training`), plan_item_id (FK, unik per tenant), training_id (FK, unik per tenant), user_id (untuk plan_item), course_ref, title, created_by, created_at. CHECK kind ↔ kolom.
- `lti_launch_tickets`: id, tenant_id, user_id, link_id, ticket_hash (unik), expires_at, used_at, created_at. Baris kedaluwarsa dihapus saat tiket baru dibuat (lebih tua dari 1 hari).
- `lti_used_jti`: tool_id, jti, expires_at; PK (tool_id, jti). Dibersihkan saat insert.
- `lti_user_subs`: tenant_id, user_id (PK bersama), sub (unik). Kolom tiket tambahan: binder_hash.
- Tidak ada kunci privat di DB: kunci platform dari env `ELGOS_LTI_PRIVATE_KEY` (PEM). `dev.sh` membuat kunci sekali ke file env dev (tool asli meng-cache JWKS 1 jam). Bila tetap kosong dan bukan produksi, API membuat kunci sementara saat start (log peringatan; peluncuran yang sedang berjalan gagal setelah restart). Produksi tanpa kunci: rute LTI menjawab 503 `LTI_NOT_CONFIGURED`.

## 5. Endpoint dan flag

Flag baru `em.lti` (default mati; dinyalakan seed demo). Publik (dipasang sebelum router `/api` berotentikasi): `GET /api/lti/jwks`, `GET|POST /api/lti/authorize`, `POST /api/lti/token`, `GET /api/lti/ags/links/:id/lineitems`, `GET …/lineitem`, `POST …/lineitem/scores`. Berotentikasi: `POST /api/my/elitementor/launch`.

## 6. Simulator `em-sim` (deploy/dev-worktree, bukan kode produk)

Node 24 tanpa dependensi, `deploy/dev-worktree/em-sim/`. Dilayani lewat nginx web di path `/em-sim/` (resolver Docker, jadi stack tanpa em-sim tetap jalan). Kontrak sama dengan tool asli: `GET|POST /lti/login` → redirect ke `auth_login_url` platform; `POST /lti/launch` memverifikasi id_token (RS256 via JWKS platform internal, `iss`, `aud`, `nonce`, `deployment_id`, `message_type`, `version`); `GET /lti/keys`. Halaman belajar meniru layar "EliteMentor" mockup: langkah (Materi, Tanya jawab, Mini quiz, Hasil; offline: Check-in, Ujian, Hasil), video/bacaan (teks), tanya jawab berbasis kata kunci, kuis 3 soal, check-in kode sesi. Label "EliteMentor (simulasi)" di judul dan header. Mengirim skor lewat AGS (Started/InProgress saat mulai, Completed saat kuis selesai). Konten modul untuk kode course seed (SD-B1, SD-I1, kode offline) plus konten umum untuk kode lain.

## 7. Seed demo (`scripts/seed-lti-demo.js`, idempoten, dev saja)

Tenant `demo`: tool "EliteMentor (simulasi)" (`client_id` tetap, login/launch relatif `/em-sim/lti/...`, `jwks_url` internal `http://em-sim:4300/lti/keys`), flag `em.lti` menyala, resource link untuk rencana SD-B1 karyawan demo (status penugasan `sent`), pelatihan offline "Workshop Automation & IaC" (assessment EliteMentor, kode `IAC-1512`, karyawan demo + tim sebagai peserta) dengan resource link. Dijalankan `dev.sh up` setiap kali (bukan hanya saat seed pertama).

## 8. Keamanan dan privasi

- Data pribadi ke tool: nama, email, `sub`, kode course. Sama dengan kontrak tool EliteMentor yang ada (membaca nama/email dari klaim).
- Tiket: hanya hash di DB, 5 menit, sekali pakai, terikat karyawan + link + tool. Kebocoran URL login setelah dipakai tidak bisa diulang.
- authorize tidak pernah mem-POST ke URL yang tidak terdaftar. Galat tidak membocorkan apakah tiket ada.
- Token AGS punya audience sendiri; tiap permintaan AGS memeriksa `aud`, `iss`, scope, dan tool masih `active`. `jwks_url` rawan SSRF begitu ada layar Admin; saat ini hanya seed/SQL. `userId` asing → 403. Isolasi tenant dari tool di token, bukan dari body.
- Audit: peluncuran (`lti.launch`, karyawan sendiri), penugasan (jalur lama sudah), skor masuk (`lti.score`, tanpa isi komentar).

## 9. Test (ditulis dulu)

- Unit `lti-domain.test.js`: `toSyncEvent` (tabel §3.3), `subOf` stabil dan beda per tenant, validasi parameter authorize, pembentukan klaim id_token.
- Unit `lti-keys.test.js`: JWKS dari PEM, tanda tangan id_token terverifikasi dengan JWK publik, kunci sementara di non-produksi, galat di produksi.
- Integrasi `lti.test.js` (Postgres): alur penuh dengan tool palsu di test (kunci RSA test, JWKS lewat `fetchImpl` palsu): launch → authorize → verifikasi id_token → token AGS → skor online (rencana + LD) → skor offline (kehadiran + skor) ; tiket dipakai ulang 400; tiket kedaluwarsa 400; redirect_uri asing 400; flag mati 403/400; tenant lain ditolak; userId asing 403; jti ulang 401; token sesi ELGOS ditolak di AGS; penugasan HR mode LTI membuat link dan idempoten.
- Web: label tombol dibentuk API (diuji di integrasi `lti.test.js`), jadi tanpa unit `view.ts`; e2e mock rute untuk kartu dengan `lti` (tombol memanggil launch dan berpindah).

## 10. Daftar perubahan

Semua selesai di PR EM-LTI. Smoke lokal ujung ke ujung (API + em-sim + proxy) lulus: rencana SD-B1 menjadi selesai, Learning Delivery menerima skor, check-in offline mencatat kehadiran, kode sesi salah diumumkan.

- [x] `docs/adr/0003-elgos-lti-platform.md`, `CONTEXT.md` istilah
- [x] migrasi `20261125000100-lti-platform.js`
- [x] `src/core/flags`: `em.lti`
- [x] `src/integrations/elitementor/lti/keys.js` (kunci, JWKS, sign/verify RS256), `jwks-client.js`
- [x] `src/modules/lti/domain.js` (murni), `index.js` (layanan, rute publik, adapter penugasan mode LTI)
- [x] `src/db/lti-stores.js`, sambungkan di `stores.js`
- [x] `src/app.js` pasang rute; `config/env.js` `LTI_ISSUER`, `ELGOS_LTI_PRIVATE_KEY`
- [x] `modules/tna/review-workspace.js` gate + adapter LTI
- [x] `modules/my/index.js` kartu `lti`, kartu offline, `POST /elitementor/launch`
- [x] web: `api/lna.ts` tipe, `LearningPlanView.vue` tombol
- [x] `deploy/dev-worktree/em-sim/*`, compose, `dev.sh`, `deploy/dev-public/nginx.conf` lokasi `/em-sim/`
- [x] `scripts/seed-lti-demo.js`, `package.json` skrip
- [x] test di atas

## 11. Triase review egm spek

| # | Temuan | Keputusan |
| --- | --- | --- |
| 1 | body form-urlencoded | perbaiki (§3.1) |
| 2 | CSP helmet, cache | perbaiki (§3.1) |
| 3 | jalur B14 tidak pas | tolak sebagian: email + assessment_ref cukup; tambah `markAttendance` (§3.3) |
| 4 | timestamp masa depan | perbaiki (§3.3) |
| 5 | issuer ikut tunnel | perbaiki: `LTI_ISSUER` tetap di dev |
| 6 | terlalu besar | perbaiki: garis potong §1, GET lineitem dibuang |
| 7 | organisasi EliteMentor per issuer, UUID tenant di context | perbaiki context; celah kontrak dicatat §1 |
| 8 | ADR vs aturan 1/2 | perbaiki: ADR mengubah aturan 1 dan 2, `CLAUDE.md` diperbarui (review Andrian) |
| 9 | tiket tanpa ikatan browser | perbaiki: cookie pengikat, redirect_uri persis |
| 10 | pin alg/klaim assertion | perbaiki (§3.3, §8) |
| 11 | sub dari EWI_JWT_SECRET, kunci sementara | perbaiki: `lti_user_subs`, kunci dibuat dev.sh |
| 12 | urutan cek penugasan | perbaiki (§3.4) |
| lain | celah state cookie EliteMentor asli | dicatat §1 |

## 12. Triase review diff (egm implementation-readiness + mattpocock code-review)

| # | Temuan | Keputusan |
|---|---|---|
| D1 | Peluncuran hanya jalan dari origin `APP_BASE_URL`; `dev.sh up --local` gagal | Diperbaiki: mode lokal menulis `http://127.0.0.1:<WEB_PORT>` ke `APP_BASE_URL`; `dev.sh url` menandai URL publik sebagai satu-satunya origin tombol EliteMentor |
| D2 | Skor lama/duplikat bisa menurunkan hasil lulus | Diperbaiki: efek rencana hanya bila B14 menerapkan event; `recordCompletion` hanya hasil lebih baru dan lulus tidak diturunkan |
| D3 | Skor offline dicari ulang lewat `assessment_ref` | Diperbaiki: `trainingId` dari link dibawa ke `applySyncEvent` (B14 memakai id bila ada); alasan tidak diterapkan masuk audit |
| D4 | Kehadiran ditulis walau LD mati | Diperbaiki: semua efek offline di balik gate `ld` |
| D5 | `kid` acak memicu fetch JWKS tiap permintaan; `jwks_url` relatif | Diperbaiki: jeda minimal 30 detik antar-ambil ulang; `jwks_url` diselesaikan terhadap `APP_BASE_URL`. Rate limit `/api/lti/*` ditunda (pasca demo) |
| D6 | Kode sesi = kode course yang tampil di kartu | Diterima sebagai batas demo: em-sim tidak membuktikan kehadiran fisik. Kode sesi terpisah dari instruktur = pekerjaan lanjutan bersama EliteMentor |
| D7 | Klaim AGS mengiklankan GET lineitems | Diperbaiki: klaim hanya scope `score` + URL `lineitem` |
| D8 | §10, urutan `COURSE_NOT_IN_TARGET`, `training_title` | §10 diperbarui; `training_title` dikirim; urutan cek penugasan dibiarkan (kode galat berbeda hanya untuk tenant tanpa LTI dan tanpa REST) |
| D9 | Rencana beku/ditolak masih bisa diluncurkan | Diperbaiki: `userMayUse` menolak rencana beku (`planFrozen`), `rejected`, `requested` |
| S1 | Launch dan efek rencana tanpa gate TNA; exp assertion 10 menit | Diperbaiki: gate `tna` pada launch dan efek rencana; exp ≤ 5 menit |
| S2 | Rename `userId` → `actorId` di adapter penugasan; `require` di dalam handler | Diperbaiki |
| S3 | Kunci HMAC context memakai `EWI_JWT_SECRET`; prefix env `ELGOS_`/`LTI_` | Ditunda: perlu keputusan Andrian (rotasi kunci, penamaan env) |

## 13. Aktivasi EliteMentor sungguhan (regresi 8 Des T-03)

Keputusan user 8 Des: UAT 11 Des dan pilot 16–31 Des memakai integrasi EliteMentor, bukan jalur "Buat rencana" + unduh daftar gap. Semua langkah di etavm2 (staging lalu prod); etavm1 tidak dipakai.

Endpoint platform ELGOS dilayani dari `APP_BASE_URL` (`modules/lti/index.js`); `LTI_ISSUER` bawaannya sama dengan `APP_BASE_URL` dan harus persis sama dengan issuer yang disimpan EliteMentor.

| # | Pemilik | Langkah | Cek selesai |
| --- | --- | --- | --- |
| 1 | infra (etavm2) | Isi `.env` staging dan prod: `ELGOS_LTI_PRIVATE_KEY` (RSA 2048, satu per lingkungan, disimpan sebagai satu baris base64: `openssl genrsa 2048 \| base64 -w0`; `keys.js` menerima base64 atau PEM dengan `\n`) dan `LTI_ISSUER` = `APP_BASE_URL` lingkungan itu. Lalu buat ulang kontainer (`docker compose -p <proyek> up -d api`), karena `env_file` hanya dibaca saat kontainer dibuat. Tanpa kunci, rute LTI menjawab 503 `LTI_NOT_CONFIGURED`. Mengganti kunci memutus peluncuran sampai cache JWKS EliteMentor diperbarui. | `curl -s <APP_BASE_URL>/api/lti/jwks` berisi satu kunci RSA ber-`kid`, bukan 503. |
| 2 | infra bersama Admin ETA (butuh shell etavm2) | Tentukan client_id dan deployment_id baru per lingkungan (ELGOS sebagai platform yang menerbitkannya), lalu `docker compose -p <elgos-staging\|elgos-prod> exec api docker-entrypoint.sh node scripts/register-lti-tool.js --tenant <slug> --client-id <id> --deployment-id <id> --login-url <APP_URL EM>/lti/login --launch-url <APP_URL EM>/lti/launch --jwks-url <APP_URL EM>/lti/keys --aktifkan-flag`. Entrypoint merakit `DATABASE_URL`. Skrip berjalan dalam satu transaksi, idempoten, wajib https di luar development/test, menolak client_id milik tenant lain, menonaktifkan tool aktif lain di tenant (mis. simulator dari `seed:lti-demo`), dan mencatat audit `lti_tool` + `feature_flag`. Resource link lama yang menunjuk tool simulator tidak dipindah: tugaskan ulang dari Rencana belajar. Kirim ke tim EliteMentor: client_id, deployment_id, `LTI_ISSUER`, `APP_BASE_URL`. | `SELECT name, client_id, status FROM lti_tools WHERE tenant_id = …` tepat satu baris `active`; `SELECT enabled FROM feature_flags WHERE key = 'em.lti' AND tenant_id = …` = true. |
| 3 | tim EliteMentor | Jalankan `scripts/register-elgos-platform.js` EliteMentor (runbook `docs/elgos-lti-runbook.md` di `elitery/lti-dashboard-backend`) dengan nilai langkah 2; `--elgos-base` harus persis `APP_BASE_URL` ELGOS (aud token = `<APP_BASE_URL>/api/lti/token`). Skrip itu juga membuat Program per tenant; kursus dibaca dari klaim custom `course_code`. Uji dengan `--apply --check-token`. | `--check-token` berhasil mengambil token AGS ber-scope score. |
| 4 | tim EliteMentor | Deploy EliteMentor dengan pengiriman AGS (`elitery/lti-dashboard-backend` PR #3, `lti-dashboard-vue` PR #3): online = Started/InProgress + `progressPct`, semua modul selesai = Completed/FullyGraded; offline = check-in Started, kuis pertama = Completed/FullyGraded. Sesuai kontrak §3 dan `modules/lti/domain.js`. | Satu skor AGS dari EliteMentor muncul di ELGOS. |
| 5 | QA | Uji INT-06 (Tugaskan di EliteMentor), KY-04..06 (belajar, ujian offline) di staging dengan EliteMentor sungguhan. | Peluncuran karyawan dari Rencana belajar membuka course EliteMentor. |

**Go/no-go:** langkah 1–5 lulus di staging paling lambat 10 Des 17.00 WIB untuk UAT 11 Des. **Jalur mundur** bila belum lulus: matikan `em.lti` di konsol platform, set tool ke `disabled` (`UPDATE lti_tools SET status = 'disabled', updated_at = now() WHERE tenant_id = (SELECT id FROM tenants WHERE slug = '<slug>');` lewat `docker compose -p <proyek> exec db psql`), dan UAT/pilot memakai jalur "Buat rencana" + unduh daftar gap (perilaku tanpa flag).

Langkah 3 dan 4 ada di repo EliteMentor (basis dev-2.3.1), dikerjakan thread terpisah.
