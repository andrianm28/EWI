# Runbook: ELGOS ↔ API EliteMentor dan course Moodle (ADR 0005)

Spek: `docs/designs/em-api-moodle-lti.md`. Server ELGOS hanya etavm2 (bukan etavm1). Semua langkah per lingkungan (staging dulu, prod hanya setelah regresi dan UAT lulus).

## 1. API EliteMentor (sinkron course dan progres)

1. Tim EliteMentor membuat klien API untuk organisasi Moodle tenant (`scripts/create-api-client.js` di repo EliteMentor, PR elitery/lti-dashboard-backend#5), dengan `webhook_url = <APP_BASE_URL>/api/integrations/elitementor/webhook` dan secret webhook. Secret klien hanya tampil sekali.
2. Env API ELGOS (thread infra, `deploy/`): `ELITEMENTOR_API_URL=<root EM>`, `ELITEMENTOR_TOKEN_URL=<root EM>/api/ext/oauth/token`, `ELITEMENTOR_CLIENT_ID`, `ELITEMENTOR_CLIENT_SECRET`, `ELITEMENTOR_SCOPE=elgos.read`, `ELITEMENTOR_WEBHOOK_SECRET`.
3. Pemetaan tenant (satu organisasi EliteMentor = satu tenant aktif):
   `UPDATE ewi.tenants SET elitementor_organization_id = lower('<UUID organisasi EM>') WHERE slug = '<slug>';`
   Organisasi prod masih keputusan terbuka (spek §8).
4. Flag per tenant: `em.webhook_sync` (webhook), `em.api_sync` (tarik). Default mati.
5. Timer systemd tiap 15 menit (thread infra): `docker compose -p <proyek> exec -T api docker-entrypoint.sh node scripts/run-job.js em-sync` (entrypoint merakit `DATABASE_URL`). Kode keluar 1 bila ada tenant dengan galat; ringkasan per tenant di `ewi.em_sync_state.last_summary`; tenant yang dilewati (organisasi ambigu/bukan UUID) dan kode galat EliteMentor (`ORG_NOT_ALLOWED`, `NO_LMS_PLATFORM`, `INSUFFICIENT_SCOPE`, …) ada di `last_error`.
6. Uji cepat: Admin Tenant → `POST /api/tenant-admin/integrations/elitementor/sync` (Sinkron sekarang). 409 `SYNC_RUNNING` = jalan lain sedang berlangsung.

Catatan katalog: course hasil sinkron bersumber `elitementor` dengan ref = id course Moodle. Baris impor berkas lama dengan ref lain (mis. kode SD-BASIC) tidak diubah otomatis. HR memetakan kompetensi ke course hasil sinkron, lalu menonaktifkan baris lama bila tidak dipakai.

## 2. Course Moodle lewat LTI 1.3 (admin Moodle klien, sekali per klien)

1. Moodle: aktifkan plugin autentikasi "LTI" dan enrolment "Publish as LTI tool".
2. Site administration › Plugins › Enrolments › Publish as LTI tool › Tool registration › daftarkan platform secara manual:

   | Isian Moodle | Nilai ELGOS |
   | --- | --- |
   | Platform ID | `LTI_ISSUER` (staging `https://stg-elgos.eliteacademy.id`) |
   | Client ID | dipilih ELGOS, mis. `elgos-<lingkungan>-<slug>-moodle` |
   | Authentication request URL | `<APP_BASE_URL>/api/lti/authorize` |
   | Public keyset URL | `<APP_BASE_URL>/api/lti/jwks` |
   | Access token URL | `<APP_BASE_URL>/api/lti/token` |

   Di tab Deployments platform itu tambahkan Deployment ID (dipilih ELGOS, mis. `1`). ⚠️ Belum diuji pada Moodle klien: bila versi Moodle-nya membuat Client ID sendiri, pakai nilai Moodle. Dari tab "Tool details" salin Tool URL, Initiate login URL, JWKS URL.
3. Di tiap course: Participants › Published as LTI tools › tambah course itu. Grade sync boleh menyala (data tambahan), users sync mati. Mode akun karyawan masih keputusan terbuka (usulan spek induk: "Existing and new accounts (prompt)"). Salin "Custom properties" (`id=<UUID>`).
4. ELGOS (etavm2, container API):

   ```
   docker compose -p <proyek> exec -T api docker-entrypoint.sh node scripts/register-lti-tool.js --tenant <slug> --target moodle --nama Moodle \
     --client-id <Client ID> --deployment-id <Deployment ID> \
     --login-url <Initiate login URL> --launch-url <Tool URL> --jwks-url <JWKS URL> \
     --resource <id course Moodle>=<UUID> [--resource ...] [--aktifkan-flag]
   ```

   Client ID dan Deployment ID sama persis dengan yang dimasukkan di Moodle. Rencana lama yang dibuat dari impor berkas dengan ref lain (mis. `SD-BASIC`) ikut mendapat tombol bila ref itu juga dipetakan: `--resource SD-BASIC=<UUID>`.

   `--aktifkan-flag` menyalakan `lms.lti`. Selama `lms.lti` menyala dan tool Moodle aktif, tombol EliteMentor di kartu rencana tidak tampil dan skor AGS EliteMentor tidak memajukan rencana.

## 3. Yang harus dibuktikan di staging sebelum `lms.lti` menyala

- Moodle memanggil `/api/lti/authorize` sebagai navigasi top-level (cookie pengikat `SameSite=Lax`). Bila launch berakhir di halaman "Tautan Moodle sudah tidak berlaku", periksa metode HTTP permintaan itu.
- Karyawan mendarat di course yang benar (`custom.id`), akun Moodle ditautkan/dibuat, dan didaftarkan ke course.
- EliteMentor terbuka di dalam course; satu kuis dari dalam modul; progres tampil di Rencana belajar ELGOS (webhook atau tarik).
- Isi skor grade sync Moodle (audit `lti.score`, `kind: moodle_grade`).

## 4. Data pribadi (untuk DPIA/DPA)

- Ke Moodle klien saat launch: nama, email, sub LTI acak karyawan.
- Dari EliteMentor: email peserta, skor dan progres kuis per course. Isi chat tidak.
