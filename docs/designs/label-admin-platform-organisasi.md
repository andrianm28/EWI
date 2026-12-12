# Label peran: Admin Platform dan Admin Organisasi

Status: dibangun 13 Des 2026 untuk build uji ulang UAT Selasa 15 Des (D5). Basis: `claude/project-thread-15lhd0` (PR #81).

## 1. Tujuan

Keputusan user 13 Des 2026 (thread proyek, disetujui setelah usulan koordinator):

| Kode peran (tetap) | Label lama di layar | Label baru di layar |
| --- | --- | --- |
| `eta_admin` (tampilan `super`) | Super Admin | **Admin Platform** |
| `tenant_admin` (tampilan `admin`) | Admin Tenant / Admin | **Admin Organisasi** |

Alasan: "tenant" istilah teknis, klien mengenal "organisasi". "Super Admin" sering disangka admin tertinggi di sisi klien,
padahal perannya milik Elitery/ETA. Kata "tenant" di teks layar yang berarti perusahaan klien ikut menjadi "organisasi".

## 2. Bukan cakupan (tidak berubah)

- Kode peran (`eta_admin`, `tenant_admin`), kunci tampilan (`super`, `admin`), nama rute (`tenants`, `users`, ...), path URL
  (`/tenants`, `/api/platform/tenants`, `/api/tenant-admin/...`), flag (`admin.tenant`, `platform.console`), kode galat API
  (`TENANT_HAS_ADMIN`, `LAST_TENANT_ADMIN`, ...), skema DB. Tidak ada migrasi.
- `data-testid`, nama file, komentar kode, dan spek lama di `docs/designs/` (catatan sejarah).
- Teks untuk operator infra/skrip (log konsol, `scripts/onboard-tenant.js`, `undo-guard`), yang tidak tampil di layar pengguna.
- Tampilan visual: hanya teks. Mockup Pak Eji tetap acuan rupa 1:1; teks peran di mockup ("Super Admin", "Admin Tenant",
  "Tenant") sengaja berbeda karena keputusan ini.

## 3. Yang berubah

### 3.1 Label peran dan tampilan (satu sumber per sisi)

- Web `apps/web/src/shell/views.ts` `VIEW_LABEL`: `admin` → "Admin Organisasi", `super` → "Admin Platform".
  Dipakai pemilih tampilan bilah atas dan identitas.
- API `core/rbac/roles.js` `VIEWS[*].label`, `modules/assistant/views.js` (`VIEW_LABEL`, `ROLE_VIEWS`),
  `modules/tenant-admin/access.js` `ROLE_LABELS` (dropdown peran di Pengguna & peran): label sama dengan web.
- `modules/platform/service.js` `ACTOR_LABEL` → "Admin Platform ELGOS" (baris audit baru; baris lama tidak diubah).

### 3.2 Menu dan judul layar konsol platform

- Menu dan judul rute `tenants`: "Tenant" → "Organisasi". Breadcrumb dan judul tab ikut dari `meta.title`.
- Layar `TenantsView.vue`: kolom, KPI, kartu "Modul organisasi", "Buat organisasi baru", field "Email/Nama admin organisasi",
  pesan validasi, catatan kaki. Field ID infra: "ID organisasi dari infra (tenant UUID di Terraform)", karena operator
  mencocokkannya dengan Terraform.
- `PlatformView.vue`: teks "per tenant" / kolom "Tenant" / "Percobaan masuk tanpa tenant" → "organisasi".
  Baris "ID penyedia (hanya Admin Platform)".
- `AppTopBar.vue`: "Konsol platform ELGOS · semua organisasi".
- `api/platform.ts`: pesan galat baca data.

### 3.3 Teks lain di layar klien

- `KelolaDataAdmin.vue`: "Data diimpor oleh Admin Organisasi di menu Admin Organisasi › Impor data & integrasi."
- `UsersView.vue`: "Akun Admin Platform dikelola oleh ETA."
- Pesan galat API yang tampil di layar (`message` pada respons 4xx): `tenant-admin/index.js`, `tenant-admin/access.js`,
  `core/rbac/role-routes.js`, `core/rbac/index.js`, `imports/index.js`, `interviews/index.js`, `voice/eligibility.js`,
  `platform/service.js`, `platform/routes.js`, `app.js` (batas kirim ulang undangan), dan `report.detail` pratinjau
  onboarding yang tampil di form "Buat organisasi baru". Kode galat tetap.

## 4. Test

- Unit API (red dulu): `apps/api/tests/unit/label-peran.test.js` memeriksa label tiga sumber API sama dengan tabel §1, dan
  `assistant.test.js` diperbarui.
- Penjaga istilah (red dulu): test unit yang memindai teks tampil di `apps/web/src/**/*.{vue,ts}` dan pesan galat API
  (string, bukan komentar) untuk "Super Admin" dan "Admin Tenant"/"Admin tenant". Harus nol.
- e2e Playwright: selector teks diperbarui (shell, super-admin, admin-tenant, asisten, demo-alur, nfr-ponsel 390 px,
  menu-peran, jalur-utama, tna-gap, lim, core-competencies, poc-dna-tna). NFR-01 memastikan label lebih panjang
  "Admin Organisasi" tidak membuat bilah atas melebar di 390 px.
- Regresi penuh: jest API + vue-tsc + lint + seluruh e2e.

## 5. Dokumen di luar repo

- Panduan UAT (GDoc "Panduan UAT ELGOS 11 Des 2026" + mirror md): dikoordinasikan dengan thread panduan UAT, bukan diedit paralel.
- BRD/FSD: catatan istilah (tabel §1) untuk thread BRD/FSD.
- `CONTEXT.md`: istilah kanonik tetap **Tenant** di kode; label UI dicatat di glosarium.

## 6. Triase review egm spek (ikan mas, 13 Des)

| Temuan | Keputusan |
| --- | --- |
| MAJOR bilah atas 1280 px membungkus | Diperiksa: dengan label lama "Admin" bar akun tiga tampilan sudah dua baris (101 px) di 1280. Label baru tidak menambah baris. Yang benar-benar regresi ada di **390 px**: tombol "Karyawan (saya)" terpotong 1%. Perbaikan: padding tombol pengalih 10 px di ≤480 px (`AppTopBar.vue`). Test baru di `nfr-ponsel.spec.ts` untuk 1280 px. |
| MAJOR kata "Admin" polos | Diperbaiki: tampilan `admin` = "Admin Organisasi" di pengalih, identitas, dropdown peran, pesan "layar Admin", tombol "Kelola data di Admin Organisasi", jalur "Admin Organisasi › Impor data & integrasi". |
| MAJOR penjaga kata tenant | Diperbaiki: test `apps/api/tests/unit/label-peran.test.js` juga memindai kata `tenant` di teks web dan di tujuh file API konsol/admin/onboarding (pengecualian: petunjuk "tenant UUID di Terraform"). |
| MAJOR onboarding | Diperbaiki: `core/tenant/onboarding.js` ikut ("organisasi lain"); keluaran skrip onboarding ikut berubah karena memakai kode yang sama. |
| MINOR seed/contoh | Diperbaiki: nama akun seed "Admin Organisasi Demo", "Admin Platform Demo", contoh JSON. Akun yang sudah ada di staging tidak diubah (seed tidak menimpa). |
| MINOR CONTEXT.md | Diperbaiki: entri diganti nama dengan catatan label lama dan bentrok makna dengan Organisasi (Divisi/Departemen). |
| MINOR asisten | Hanya `super` yang berubah; `tenant_admin` memang tidak punya asisten (B17). |
| MINOR audit campur | Diterima: baris audit lama tetap "Super Admin ELGOS"; `meta.actor` tidak ditampilkan di layar web saat ini. |
| MINOR path test | Diperbaiki di §4. |

## 7. Checklist

- [x] Test merah label API + penjaga istilah
- [x] Label API (roles, assistant, access, platform actor) + pesan galat + onboarding
- [x] Web views/menu/rute/layar konsol/top bar/teks klien, pengalih muat 390 px
- [x] e2e selector + suite regresi `tests/regresi` diperbarui
- [x] CONTEXT.md, seed demo
- [ ] Regresi penuh hijau
