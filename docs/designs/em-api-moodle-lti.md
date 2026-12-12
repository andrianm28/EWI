# Spek: ELGOS ↔ API EliteMentor dan peluncuran course Moodle (LTI 1.3)

Status: draf untuk review Andrian · 13 Des 2026 · thread "Sambungkan ELGOS ke API EliteMentor dan Moodle"

Sumber:

- Keputusan user 12 Des 2026: 11.18 WIB (EliteMentor = Tool LTI di dalam Moodle; ELGOS membaca user dan course dari EliteMentor), 11.26 WIB (arsitektur disetujui: ELGOS meluncurkan course Moodle lewat LTI, Moodle meluncurkan EliteMentor, progres balik lewat API + webhook EliteMentor), 11.41 WIB (definisi selesai = aturan kuis per modul EliteMentor, lulus ≥ 70; nilai Moodle lewat AGS = data tambahan saja).
- Spek lengkap: Claude Doc "Spek integrasi ELGOS ↔ EliteMentor lewat API" (salinan `elgos-eksekusi/em-api-12des/spek-elgos-em-api.md` di berkas proyek).
- Sisi EliteMentor: draft PR `elitery/lti-dashboard-backend#5` (branch `claude/elgos-em-api`), spek `docs/designs/elgos-em-api.md` di repo itu. §5a-nya mendaftar perubahan wajib di ELGOS.
- Moodle "Publish as LTI tool" (enrol_lti, LTI Advantage): dokumentasi https://docs.moodle.org/405/en/Publish_as_LTI_tool dan kode `enrol/lti/launch.php` (MOODLE_405_STABLE), dibaca 13 Des.
- ADR 0001 (ELGOS terpisah penuh), ADR 0003 (ELGOS sebagai Platform LTI), ADR 0005 baru (bagian 9).

## 1. Tujuan

1. ELGOS menerima kontrak API EliteMentor yang sebenarnya: id organisasi berupa UUID, scope OAuth2 `elgos.read`, event tanpa id user EliteMentor (cocok lewat email).
2. Katalog course ELGOS terisi otomatis dari course Moodle organisasi EliteMentor tenant (`GET /api/ext/v1/courses`), sehingga `catalog_item_ref` = id course Moodle.
3. Progres kuis EliteMentor menggerakkan Learning Delivery (B14, sudah ada) **dan** rencana belajar karyawan (baru), lewat webhook dan lewat tarik berkala `GET /api/ext/v1/progress/changes` sebagai jaring pengaman.
4. Karyawan menekan satu tombol di Rencana belajar dan course Moodle terbuka di tab baru lewat LTI 1.3, tanpa login ulang. EliteMentor terbuka di dalam course itu oleh Moodle sendiri. ELGOS tidak meluncurkan EliteMentor.

Di luar cakupan (keputusan terbuka, tidak diputuskan di sini, lihat bagian 8): penghapusan kode `em.lti` lama, pelatihan offline, organisasi prod, mode akun Moodle, alternatif Moodle WS langsung.

## 2. Fakta yang dipakai

| Fakta | Bukti |
| --- | --- |
| Event `learning.progress` EliteMentor: `{ id: "em-quiz-<id>", type, organizationId (UUID), course: { ref, title }, user: { email, elitementorUserId: null, lmsUserId }, progressPct, status (in_progress/completed/failed), score, passed, occurredAt }` | EM `src/ext/progressEvent.js` |
| `GET /courses` → `{ status: "success", data: { courses: [{ ref, title, shortName, lmsUrl, visibleModules }] } }` (semua course situs Moodle, tanpa course id 1) | EM `extApiController.getCourses`, `extApiService.listCourses` |
| `GET /progress/changes?since=&limit=` → `data: { items: [{ courseRef, email, lmsUserId, progressPct, modulesDone, modulesTotal, status (not_started/in_progress/completed), score, passed, lastActivityAt }], nextCursor }`. `since` pertama = waktu ISO, berikutnya `nextCursor` opak. `limit` maks 500. `nextCursor` **null** bila halaman tidak penuh (juga halaman pertama); item tidak memuat judul course maupun organisasi; `email` null bila peserta tidak ada di roster | EM `extApiService.listProgressChanges`, `extApiController.getProgressChanges` |
| Token: `POST /api/ext/oauth/token`, `grant_type=client_credentials`, scope default `elgos.read`. Header `X-Organization-Id` = UUID organisasi | EM spek §2 |
| Moodle membaca resource yang diterbitkan dari klaim custom `id`: `$launchdata['…/claim/custom']['id']`; tanpa `id` launch gagal `missingid` | Moodle `enrol/lti/launch.php` |
| URL tool, login, JWKS, deep linking diambil dari tab "Tool details" Moodle; tiap resource punya "Custom properties" yang ditempel ke platform | Dokumentasi Moodle |
| Grade sync Moodle (tugas terjadwal, bawaan 30 menit) mengirim nilai lewat AGS; isi persis tidak didokumentasikan | Dokumentasi Moodle `[⚠️ BELUM TERVERIFIKASI]` isi skor |
| Tabel `tenants.elitementor_organization_id` bertipe `integer`; `normalizeEvent` menolak id selain bilangan bulat | migrasi `20261111000001`, `ld/domain.js` |
| Klien OAuth2 ELGOS meminta scope `ewi` | `integrations/elitementor/client.js` |
| Handler webhook (`ld/sync.js`) hanya mengisi Learning Delivery; rencana belajar hanya maju lewat AGS `em.lti` | `ld/sync.js`, `lti/index.js` |

## 3. Alur

```
Karyawan ── klik "Buka course di Moodle" ──▶ ELGOS POST /api/my/lms/launch ──▶ tiket + cookie pengikat
   tab baru ──▶ Moodle /enrol/lti/login.php (OIDC) ──▶ ELGOS /api/lti/authorize ──▶ id_token (custom.id = resource Moodle)
   ──▶ Moodle /enrol/lti/launch.php ──▶ course Moodle (akun ditautkan/dibuat, didaftarkan) ──▶ EliteMentor (LTI Moodle, tidak berubah)

EliteMentor ── webhook learning.progress ──▶ ELGOS /api/integrations/elitementor/webhook ─┐
ELGOS job em-sync ── GET /progress/changes ─────────────────────────────────────────────┤──▶ Learning Delivery (B14) + rencana belajar
ELGOS job em-sync ── GET /courses ──▶ lna_catalog_items (source elitementor)
```

## 4. Data dan migrasi

Satu migrasi `20261213000100-em-api-moodle-lti.js` (raw SQL, dengan `down`):

1. `tenants.elitementor_organization_id` → `varchar(64)` (nilai lama `integer` dipertahankan sebagai teks). `down`: kembali ke `integer`, nilai yang bukan angka menjadi `NULL`. Tidak diberi indeks unik (test lama memakai id 77 di banyak tenant); ambiguitas ditolak di kode, sama dengan webhook.
2. `lna_catalog_items`: kolom baru `lti_resource_id varchar(64)` (UUID resource "Published as LTI tools" Moodle, isian admin), `synced_at timestamptz` (terakhir terlihat di `GET /courses`), dan `lms_missing_since timestamptz` (course hilang dari daftar LMS; `active` tetap milik HR).
3. `lti_tools`: kolom baru `target varchar(16) NOT NULL DEFAULT 'elitementor' CHECK (target IN ('elitementor','moodle'))`. Baris lama tetap EliteMentor.
4. `lti_resource_links`: kolom baru `resource_id varchar(64)`. Indeks parsial `lti_links_plan_idx` diganti `CREATE UNIQUE INDEX lti_links_plan_tool_idx ON lti_resource_links (tenant_id, plan_item_id, tool_id) WHERE plan_item_id IS NOT NULL`, agar satu rencana bisa punya link EliteMentor lama dan link Moodle. `down`: hapus link milik tool `moodle`, drop indeks baru, buat ulang `lti_links_plan_idx`, drop kolom `resource_id`, hapus tool `moodle`, drop kolom `target`.
5. Tabel baru `em_sync_state (tenant_id PK → tenants, progress_cursor text, progress_synced_at, catalog_synced_at, last_summary jsonb, last_error varchar(500), updated_at)`.

## 5. Perubahan kode

### 5.1 Kontrak EliteMentor (§5a EM)

- `ld/domain.js` `normalizeEvent`: `organizationId` boleh UUID (dinormalkan huruf kecil) atau bilangan bulat lama (jadi teks). Selain itu ditolak. `user.lmsUserId` dan `passed` diabaikan (belum ada pemakai; lihat triase #D11). Event tanpa email dan tanpa `elitementorUserId` tetap ditolak. `course.title` kosong tetap kosong di event (tidak diganti `ref`); judul diisi pemanggil.
- `ld-stores.tenantsByElitementorOrg`: bandingkan `lower(elitementor_organization_id) = :organizationId`.
- `client.js`: scope default `elgos.read`, bisa diganti env `ELITEMENTOR_SCOPE`. Header `X-Organization-Id` tetap `String(organizationId)`. Baru: galat membawa `status` HTTP; 401 membuang cache token lalu mengulang sekali.
- Modul baru `integrations/elitementor/ext-api.js`: `createExtApi(client, { timeoutMs = 15000 })` dengan `listCourses(orgId)` → `GET /api/ext/v1/courses` → `data.courses`, dan `progressChanges(orgId, { since, limit })` → `GET /api/ext/v1/progress/changes` → `data` (`{ items, nextCursor }`). Membuka amplop `{ status, data }`, melempar bila `status !== 'success'`, `AbortSignal.timeout` per panggilan. `ELITEMENTOR_API_URL` = root host EM, `ELITEMENTOR_TOKEN_URL` = `<root>/api/ext/oauth/token`.
- Klien dibuat bila `baseUrl`, `tokenUrl`, `clientId`, `clientSecret` terisi, lepas dari `ELITEMENTOR_ASSIGNMENTS_ENABLED`.

### 5.2 Sinkron tarik (flag baru `em.api_sync`, default mati)

Modul baru `modules/ld/em-sync.js`, `createEmSync({ stores, flags, entitlements, api, audit, log })`:

- `syncTenant(tenantId)`: syarat tenant aktif, `elitementor_organization_id` berupa UUID (id lama bukan UUID dilewati: EM menjawab 400 `ORG_REQUIRED`), organisasi itu dipetakan ke **tepat satu** tenant aktif (sama dengan webhook; ambigu → dilewati dengan `last_error`), dan flag `em.api_sync` menyala. Dijaga sewa `em_sync_state.locked_until` (10 menit; advisory lock transaksi tidak bertahan melintasi panggilan HTTP yang panjang). Sewa dilepas hanya oleh pemiliknya (token = `locked_until` saat klaim). Bila tersewa → `{ skipped: 'running' }` (rute manual menjawab 409 `SYNC_RUNNING`). Dua langkah berurutan, galat satu langkah dicatat ke `last_error` tanpa menghentikan langkah lain:
  1. **Katalog** (bila submodul `tna` aktif, `submoduleActive`): `listCourses` → upsert `lna_catalog_items (source 'elitementor', external_ref = ref, title, url = lmsUrl, synced_at = now(), lms_missing_since = NULL)`. Baris baru `active = true`; baris lama **tidak** mengubah `active` (keputusan HR). Baris `elitementor` yang punya `synced_at` tetapi tidak ada di daftar → `lms_missing_since = COALESCE(lms_missing_since, now())`, kecuali daftar kosong (dianggap galat LMS, tidak ada yang ditandai). Baris impor berkas yang belum pernah tersinkron tidak disentuh.
  2. **Progres**: mulai dari `progress_cursor` (kosong = tanpa `since`, EM mulai dari 1970). Ambil halaman `limit=200`, maksimal 20 halaman per jalan. Setelah tiap halaman simpan `progress_cursor = nextCursor ?? kursorHalamanIni` (null tidak pernah ditulis, agar jalan berikutnya tidak mulai dari 1970; halaman ekor dibaca ulang dan dibuang sebagai duplikat oleh id event yang deterministik). Berhenti bila `nextCursor` null. 429 → berhenti, lanjut di jalan berikutnya. Satu item yang gagal diterapkan dihitung `failed` (maks. 3 pesan di `last_error`) tanpa menahan kursor. `progress_synced_at` hanya diisi bila langkah progres selesai tanpa galat. Tenant ambigu/bukan UUID dicatat `last_error = 'dilewati: <alasan>'`. `syncAll` mengisolasi galat per tenant.
- Ringkasan per jalan `{ catalog: { upserted, missing }, progress: { applied, duplicate, skipped, userNotFound } }` disimpan di `last_summary` dan dicatat audit `em.sync`.
- Job `em-sync` di `src/jobs`: semua tenant aktif dengan organisasi terisi. `scripts/run-job.js` meneruskan `config` ke job; job merakit `createFlagService`, `createEntitlementService`, `createAuditService`, dan `createExtApi(createElitementorClient(config.elitementor))`. Tanpa konfigurasi klien → `{ skipped: 'not_configured' }`, kode keluar 0. Timer systemd tiap 15 menit milik thread infra (ditulis di PR).
- Endpoint `POST /api/tenant-admin/integrations/elitementor/sync` (peran tenant_admin, `req.tenantId`): "Sinkron sekarang" untuk tenant pemanggil, jawab ringkasan di atas. Tombol web-nya `[⏳ DITERIMA]` menyusul di layar Impor data & integrasi (PR #81 belum di base ini).

### 5.3 Progres → Learning Delivery dan rencana belajar

- Item tarik → event (`em-sync`): `id = 'em-pull:' + sha256(courseRef|email|lastActivityAt|status|progressPct|score)` (hex, tanpa email terbuka), `organizationId` = organisasi tenant, `course.title` dari `lna_catalog_items` (`external_ref = courseRef`, sumber `elitementor` lalu `moodle`), `occurredAt = lastActivityAt`. Dilewati (`skipped`): status `not_started`, tanpa `lastActivityAt`, tanpa email. Status: `completed` + `passed=true` → `completed`; `completed` + `passed=false` → `failed`; selain itu `in_progress`.
- Webhook (`ld/sync.js`) dan sinkron tarik memakai satu fungsi `applyEmProgress({ tenantId, event })` di `modules/ld/sync.js`:
  - "Aktif" = `submoduleActive` (entitlement + flag modul). Bila `ld` dan `tna` sama-sama tidak aktif → `ignored: 'disabled'`. Gerbang tambahan webhook tetap `em.webhook_sync`; tarik memakai `em.api_sync`.
  - Learning Delivery: seperti sekarang (`applySyncEvent`), hanya bila `ld` aktif. Bila judul event kosong, judul pelatihan tidak ditimpa.
  - Rencana belajar (baru), hanya bila `tna` aktif, **selalu** diterapkan, juga bila LD menjawab `duplicate`/`stale`, karena semua operasinya monoton (rencana hanya maju, hasil course hanya menerima yang lebih baru dan lulus tidak turun). Jadi ulangan setelah galat di tengah tetap memajukan rencana. Karyawan dicari lewat email (fungsi `findUserForEvent` yang diekspor dari store LD). Rencana karyawan itu dengan `catalog_source IN ('elitementor','moodle')` dan `upper(catalog_item_ref) = upper(course.ref)`, tidak `rejected`/`requested`, tidak dibekukan. `completed` → rencana `completed`, hasil `passed`; `failed` → rencana `in_progress`, hasil `failed`; `in_progress` → rencana `in_progress`, hasil `in_progress`. Hasil course ditulis ke item katalog yang dirujuk rencana itu (sumber dan ref rencana).
  - Ringkasan menghitung `userNotFound` agar pencocokan email yang gagal terlihat.

### 5.4 Peluncuran course Moodle (flag baru `lms.lti`, default mati)

- `lti-stores`: `TOOL_COLS` + `target`, `LINK_COLS` + `resource_id AS "resourceId"`. `activeToolForTenant(tenantId, target = 'elitementor')`. `ensureTrainingLink` memilih tool `target = 'elitementor'`. `linksForUser` hanya link milik tool `elitementor` (JOIN `lti_tools`). `ensurePlanItemLink` menerima `resourceId`, `ON CONFLICT (tenant_id, plan_item_id, tool_id) WHERE plan_item_id IS NOT NULL DO UPDATE SET resource_id = EXCLUDED.resource_id`, dan SELECT akhirnya memfilter `tool_id`. Baru `lmsPlans(tenantId, userId, planItemId?)` → rencana milik sendiri, tidak `rejected`/`requested`/dibekukan, dengan item katalog (sumber dan ref rencana) yang aktif, `lms_missing_since IS NULL`, dan `lti_resource_id` terisi; tanpa `planItemId` = semua rencana yang bisa diluncurkan (untuk kartu). `linksForUser` mengurutkan link tool aktif terakhir agar link tool lama setelah rotasi tidak menang.
- `lti/domain.buildIdToken`: untuk tool `moodle`, klaim custom = `{ id: link.resourceId }` (wajib bagi enrol_lti); klaim lain sama (sub acak per karyawan, nama, email, peran Learner, resource link, context, AGS lineitem untuk grade sync Moodle).
- `lti/index.createLtiService`: flag dipilih menurut `tool.target` (`moodle` → `lms.lti`, `elitementor` → `em.lti`) di `authorize`, `/token`, dan AGS. `startLaunch` (EliteMentor) menolak link milik tool `moodle`. Fungsi baru `lmsAvailable(tenantId)` (flag + kunci + tool `moodle` aktif) dan `startLmsLaunch({ tenantId, userId, planItemId })`. `authorize` mengembalikan `toolTarget`; halaman launch dan galat memakai nama "Moodle" atau "EliteMentor" sesuai target.
- AGS skor dari tool `moodle`: divalidasi seperti biasa, lalu **hanya dicatat** ke audit (`lti.score`, `kind: 'moodle_grade'`, skor persen dan activityProgress); tidak mengubah rencana atau Learning Delivery (keputusan 11.41 WIB). Penyimpanan terstruktur `[⏳ DITERIMA]` menyusul bila dibutuhkan.
- Saling eksklusif di runtime (keputusan 11.26: ELGOS tidak meluncurkan EliteMentor): bila `lms.lti` menyala untuk tenant, (a) `GET /my/learning-plan` tidak mengirim tombol EliteMentor untuk kartu rencana, dan (b) skor AGS dari tool `elitementor` untuk link `plan_item` tidak memajukan rencana (Learning Delivery tetap). Pelatihan offline tidak berubah.
- `my/index`: `GET /learning-plan` menambah `lms: { planItemId, label: 'Buka course di Moodle' } | null` per kartu bila `lmsAvailable` dan rencana ada di `lmsPlans`. `POST /my/lms/launch { planItemId }` → `{ data: { url } }` + cookie pengikat. Gerbang submodul `tna` sama dengan rute EliteMentor.
- `scripts/register-lti-tool.js`: opsi `--target moodle`. Penonaktifan "tool aktif lain" hanya untuk target yang sama. `--aktifkan-flag` menyalakan flag target (`lms.lti` untuk moodle). Opsi berulang `--resource <ref>=<uuid>` mengisi `lti_resource_id` item katalog tenant dengan `external_ref = ref` (sumber `elitementor` dan `moodle`); ref yang tidak ada → galat, transaksi batal.

Nilai yang ditukar dengan admin Moodle (Site administration › Plugins › Enrolments › Publish as LTI tool › Tool registration, pendaftaran manual):

| Diisi di Moodle | Nilai ELGOS |
| --- | --- |
| Platform ID (issuer) | `LTI_ISSUER` (staging `https://stg-elgos.eliteacademy.id`) |
| Client ID, Deployment ID | Dibuat Moodle saat pendaftaran; disalin ke `--client-id`, `--deployment-id` |
| Authentication request URL | `<APP_BASE_URL>/api/lti/authorize` |
| Public keyset URL | `<APP_BASE_URL>/api/lti/jwks` |
| Access token URL | `<APP_BASE_URL>/api/lti/token` |

| Diisi di ELGOS (`register-lti-tool.js --target moodle`) | Nilai Moodle ("Tool details") |
| --- | --- |
| `--login-url` | Initiate login URL |
| `--launch-url` (juga redirect URI) | Tool URL |
| `--jwks-url` | JWKS URL |
| `--resource <ref>=<uuid>` | "Custom properties" resource di "Published as LTI tools" (`id=<uuid>`) |

`[⚠️ BELUM TERVERIFIKASI]` di Moodle Elitery: Moodle mengirim permintaan OIDC ke `/api/lti/authorize` sebagai navigasi top-level (cookie pengikat `SameSite=Lax` ikut bila GET; bila POST lintas situs, cookie tidak ikut dan launch gagal), Client ID/Deployment ID memang dibuat Moodle, dan isi skor grade sync. Ketiganya dibuktikan di uji staging (spek induk "Pengujian" langkah 3) sebelum flag `lms.lti` dinyalakan.

### 5.5 Web (Rencana belajar)

- `LearningPlanView.vue`: bila `c.lms` ada, hanya tombol "Buka course di Moodle" (ikon `school`, teks layar-pembaca "(tab baru)") yang tampil; tanpa `c.lms` perilaku lama (tombol EliteMentor, tautan `launchUrl`) tetap. Klik membuka tab kosong secara sinkron (`window.open('', '_blank')`, lalu `opener = null`) agar tidak diblokir pemblokir pop-up, meminta URL, lalu mengarahkan tab itu. Bila `window.open` diblokir (null), halaman yang sama diarahkan. Gagal → tab ditutup, pesan `role="alert"` seperti sekarang. `aria-busy` dan teks "Membuka Moodle…" selama menunggu.
- `api/lna.ts`: tipe `lms` dan `launchLms(planItemId)`.
- Tampilan lain tidak berubah (mockup Pak Eji tidak punya tombol Moodle; label mengikuti gaya tombol EliteMentor yang sudah ada).

## 6. Keamanan, tenant, privasi

- Rute `/my/lms/launch` memakai `req.tenantId` dan `req.user.id`; rencana diperiksa milik pemanggil. Rute LTI publik tetap mengambil tenant dari tiket/token (ADR 0003).
- Sinkron tarik memakai `elitementor_organization_id` milik tenant di DB, tidak pernah dari input. Endpoint "Sinkron sekarang" hanya untuk tenant pemanggil.
- Data pribadi keluar ke Moodle saat launch: nama dan email karyawan, sub acak. Masuk dari EliteMentor: email, id user Moodle (tidak disimpan), skor. Perlu dicatat di DPIA/DPA (tugas legal, ditulis di PR).
- Secret tetap lewat env (`ELITEMENTOR_*`, `ELGOS_LTI_PRIVATE_KEY`). Tidak ada secret di repo.
- Audit: `lti.launch` (sudah ada), `lti.score` (kind baru), `em.sync` (ringkasan per jalan).

## 7. Test (ditulis lebih dulu)

Unit:

- `ld-domain.test.js`: `normalizeEvent` menerima UUID (huruf besar → kecil), menerima angka lama, menolak string acak; `lmsUserId` diteruskan; event EM nyata (`elitementorUserId: null`) lolos.
- `elitementor.test.js`: scope default `elgos.read`, env `ELITEMENTOR_SCOPE`; `createExtApi` membuka amplop dan melempar pada galat.
- `em-sync.test.js` (baru): item tarik → event (id hash tanpa email, judul dari katalog, organisasi tenant); `not_started`/tanpa `lastActivityAt`/tanpa email dilewati; paging berhenti di `nextCursor` null atau 20 halaman; halaman terakhir tidak mereset kursor; 429 berhenti; galat katalog tidak menghentikan progres; daftar course kosong tidak menandai course hilang.
- `lti-domain.test.js`: id_token tool `moodle` memuat `custom.id`; tool `elitementor` tidak berubah.

Integrasi (Postgres, `DATABASE_URL`):

- `em-api-moodle.test.js` (baru): migrasi kolom UUID; webhook dengan organizationId UUID memetakan tenant dan menggerakkan rencana belajar + hasil course (lulus/gagal, tidak turun), juga saat hanya `tna` aktif dan saat event LD duplikat; sinkron katalog upsert/`lms_missing_since` tanpa mengubah `active` dan tanpa menyentuh impor berkas; tenant ambigu dilewati; sewa berjalan → 409; `POST /my/lms/launch` → authorize → id_token `custom.id`, flag `lms.lti` mati → 403, rencana orang lain → 404, item tanpa resource → 404; AGS dari tool moodle tidak mengubah rencana; `em.lti` lama tetap jalan (link EliteMentor dan Moodle untuk rencana yang sama, `linksForUser` hanya EliteMentor); `lms.lti` menyala menyembunyikan tombol EliteMentor rencana dan AGS EliteMentor tidak memajukan rencana.
- Test lama yang memasukkan `elitementor_organization_id` angka tetap hijau.

E2E (Playwright, API mock `page.route`): kartu dengan `lms` → klik membuka tab baru ke URL login Moodle; galat → alert, tab ditutup.

Gerbang: `npm run lint`, `npm test`, `npm run build`, `npm run e2e`, migrasi naik-turun-naik, plus regresi penuh dan validasi panduan UAT (aturan user 11 Des).

## 8. Keputusan terbuka (tidak diputuskan di sini)

| Keputusan | Yang dibangun sekarang |
| --- | --- |
| Organisasi EliteMentor yang dipetakan di prod | Isian per tenant (`elitementor_organization_id`) lewat skrip; tidak ada nilai bawaan |
| Mode akun Moodle dan siapa admin "Publish as LTI tool" | Pengaturan di Moodle, bukan di ELGOS; runbook menyebut rekomendasi spek ("Existing and new accounts (prompt)") sebagai usulan |
| Pelatihan offline | Tidak disentuh; jalur `em.lti` offline tetap seperti sekarang |
| Penghapusan kode lama (`em.lti`, tool EliteMentor) | Tidak dihapus; dua jalur hidup berdampingan di balik flag masing-masing |
| Alternatif ringan (Moodle WS langsung) | Tidak diambil |

## 9. ADR

ADR 0005 "ELGOS meluncurkan course Moodle, bukan EliteMentor" (status Diusulkan): mengubah ADR 0003 sebagian. Kode Platform LTI dipakai untuk tool `moodle`; jalur EliteMentor via LTI tetap ada sampai keputusan penghapusan.

## 10. Checklist file

- [x] `apps/api/migrations/20261213000100-em-api-moodle-lti.js`
- [x] `apps/api/src/core/flags/index.js` (`em.api_sync`, `lms.lti`)
- [x] `apps/api/src/config/env.js` (`ELITEMENTOR_SCOPE`)
- [x] `apps/api/src/integrations/elitementor/client.js`, `ext-api.js` (baru)
- [x] `apps/api/src/modules/ld/domain.js`, `sync.js`, `em-sync.js` (baru)
- [x] `apps/api/src/db/ld-stores.js`, `lti-stores.js`, store `emSync` baru (`em-sync-stores.js`; `lna-stores.js` ternyata tidak perlu diubah)
- [x] `apps/api/src/modules/lti/domain.js`, `index.js`
- [x] `apps/api/src/modules/my/index.js`, `tenant-admin` (rute sinkron)
- [x] `apps/api/src/jobs/index.js`, `scripts/run-job.js`, `scripts/register-lti-tool.js`
- [x] `apps/api/src/app.js` (rakit)
- [x] `apps/web/src/api/lna.ts`, `screens/b8-karyawan/LearningPlanView.vue`
- [x] test unit, integrasi, e2e di bagian 7
- [x] `docs/adr/0005-elgos-luncurkan-course-moodle.md`, `CONTEXT.md` (istilah), `CLAUDE.md` aturan 1
- [x] runbook singkat `docs/runbook-em-api-moodle.md` (langkah admin Moodle, pemetaan tenant, timer)

## 11. Triase review spek egm (13 Des)

Dua ikan mas: `egm-design` (lensa zoom out + kritik desain, 12 temuan, kode D) dan `egm-implementation-readiness` (lensa pemahaman + siap implementasi, 12 temuan, kode R).

| Temuan | Keputusan | Di mana |
| --- | --- | --- |
| R1 bentuk `GET /courses` = `data.courses` | Perbaiki | §2, §5.1 |
| R2, D1 kursor null di halaman terakhir | Perbaiki: simpan `nextCursor ?? kursorHalamanIni`, ekor dibaca ulang (dedup id). Usulan ke EM (selalu kirim kursor + `hasMore`) ditulis di PR sebagai tindak lanjut, tidak memblokir | §5.2 |
| R3, D9 dua link per rencana merusak `em.lti` | Perbaiki: semua query link plan_item difilter tool/target, `startLaunch` menolak link moodle | §5.4 |
| R4 indeks parsial | Perbaiki: SQL persis + urutan `down` | §4 |
| R5, D3 gerbang/idempotensi/atomik progres → rencana | Perbaiki: `submoduleActive`; efek rencana selalu diterapkan (monoton), jadi ulangan setelah galat di tengah tetap memajukan rencana. Tolak transaksi gabungan: tidak perlu karena operasi monoton | §5.3 |
| R6 perakitan job/klien, path, id lama | Perbaiki | §5.1, §5.2 |
| R7, D6 konkurensi, timeout, 401, 429 | Perbaiki: sewa `locked_until` (lihat §12), 409, timeout, ulang sekali saat 401, berhenti saat 429. Tunda: batas tombol per 5 menit (tombol web belum ada) | §5.1, §5.2 |
| R8, D7 sumber katalog `elitementor` vs `moodle` | Perbaiki: course sinkron = `elitementor`; rencana dicocokkan di kedua sumber dengan ref sama; `--resource` mengisi kedua sumber. Baris impor lama dengan ref bukan id Moodle tidak diubah otomatis: runbook | §5.2–§5.4 |
| R9 nilai pendaftaran Moodle | Perbaiki: tabel nilai yang ditukar | §5.4 |
| R10, D4 `lmsUserId`, email di id event, id terpotong | Perbaiki: id = hash; `lmsUserId` diabaikan | §5.1, §5.3 |
| R11 UI dan halaman authorize | Perbaiki: hanya tombol Moodle bila ada; `toolTarget` | §5.4, §5.5 |
| R12 tenant ambigu, huruf besar/kecil ref | Perbaiki: ambigu dilewati; ref dicocokkan `upper()` | §5.2, §5.3 |
| D2 indeks unik organisasi | Tolak indeks unik di migrasi: test lama memakai id 77 di banyak tenant pada DB yang sama, migrasi akan gagal; ambiguitas ditolak di kode (webhook dan tarik sama) | §4, §5.2 |
| D5 judul pelatihan jadi id course | Perbaiki: judul dari katalog; judul kosong tidak menimpa | §5.1, §5.3 |
| D8 penonaktifan katalog | Perbaiki: `lms_missing_since`, `active` milik HR, daftar kosong tidak menandai. Tunda: filter course banjir (course tanpa pemetaan kompetensi tidak pernah masuk rencana) `[⏳ DITERIMA]` | §4, §5.2 |
| D10 dua jalur peluncuran | Perbaiki: saling eksklusif di runtime bila `lms.lti` menyala; penghapusan kode tetap keputusan terbuka | §5.4 |
| D11 simpan `lms_user_id`, tandai "belum terdaftar di LMS" | Tunda `[⏳ DITERIMA]`: butuh data pribadi baru di DPIA dan keputusan; sekarang `userNotFound` dihitung di ringkasan. Test dijadwalkan saat dibangun | §5.3 |
| D12 pecah PR, spike Moodle dulu | Tolak pemecahan: user meminta jalur lengkap (11.26 WIB) dan flag `lms.lti` default mati; risiko ditandai ⚠️ dan diuji di staging sebelum flag menyala | §5.4 |

## 12. Triase review diff (13 Des)

Dua ikan mas atas diff terhadap `origin/claude/project-thread-zb738a`: `egm-codebase-details` (kode C) dan `egm-implementation-readiness` (kode I).

| Temuan | Keputusan | Di mana |
| --- | --- | --- |
| C1 rotasi tool EliteMentor: dua link per rencana, link tool lama bisa menang; `down` gagal membuat ulang indeks unik | Perbaiki: `linksForUser` mengutamakan tool aktif terbaru; `down` menyisakan link terbaru per rencana. Test integrasi | §5.4, §4 |
| C2 spek advisory lock vs sewa kode; `release` menghapus sewa jalan lain | Perbaiki: spek ikut kode (sewa), `release` memakai token pemilik | §5.2 |
| C3, I5 tenant ambigu tanpa `last_error` | Perbaiki: `noteSkip` + log. Test unit | §5.2 |
| C4 AGS EliteMentor berhenti memajukan rencana walau tool Moodle belum terdaftar | Perbaiki: syarat sama dengan tombol (flag + tool Moodle aktif) | §5.4 |
| C5 ref > 128 karakter langsung ditandai hilang | Perbaiki: ref dipotong sama di upsert dan daftar | §5.2 |
| C6 hitungan `applied` termasuk event usang | Tunda `[⏳ DITERIMA]`: hanya angka ringkasan, tidak mengubah data | §5.2 |
| C7 `down` membuang id 10 digit | Perbaiki: `^[0-9]{1,10}$` dan ≤ 2147483647 | §4 |
| C8 `--nama` sama dengan tool EliteMentor menimpa tool itu | Perbaiki: pencarian nama per target; tabrakan nama ditolak dengan pesan. Test integrasi | §5.4 |
| C9 galat `login_hint` menyebut EliteMentor untuk Moodle | Perbaiki: `toolTarget` | §5.5 |
| I1 Client ID/Deployment ID: Moodle meminta platform mengisinya, bukan membuatnya | Perbaiki runbook: ELGOS memilih nilai, admin Moodle memasukkannya. ⚠️ tetap diverifikasi di staging | runbook §2 |
| I2 perintah runbook tanpa `docker-entrypoint.sh` (DATABASE_URL) | Perbaiki runbook | runbook |
| I3 satu item rusak menahan kursor selamanya | Perbaiki: galat per item dihitung `failed`, kursor maju. Test unit | §5.2 |
| I4 `syncAll` berhenti di tenant pertama yang galat | Perbaiki: isolasi per tenant. Test unit | §5.2 |
| I6 kode galat EM dibuang; `progress_synced_at` diisi walau gagal | Perbaiki: `error_code` EM masuk pesan galat; `progress_synced_at` hanya saat sukses. Test unit | §5.1, §5.2 |
| I7 rencana lama dengan ref impor (mis. SD-BASIC) tidak pernah mendapat tombol Moodle | Perbaiki runbook: `--resource <ref lama>=<UUID>` mengisi baris impor `moodle` dengan ref itu; rencana baru memakai ref sinkron | runbook §2 |
| I8 "Sinkron sekarang" sinkron penuh, risiko 504 di proxy | Tunda `[⏳ DITERIMA]`: tombol web belum ada (PR #81); saat dibangun, rute manual dibatasi halaman atau berjalan di latar (202) | §5.2 |
