# POC30 paket P-A: bug dan alur (A1, A2, A4, A5, A6)

Status: spek langkah 1, 30 Nov 2026. Branch lokal `poc30/pa` dari scbrmb `f9d500b`. A3 (PR #69) dikerjakan sesi induk.
Sumber: `/mnt/project-files/elgos-eksekusi/poc-selesai-30nov/daftar-sisa.md` (P-A), UAT `uat/suite/temuan.json`
(E-05, E-06, E-11, E-12), mockup `Main.dc.html`, `aksi-mockup-per-layar.txt`, catatan commit PR #60 (`7de8c85`).

Tidak ada migrasi dan tidak ada flag baru: semua butir adalah perbaikan bug, data seed, atau kinerja tanpa fitur baru
(CLAUDE.md aturan 3 hanya mewajibkan flag untuk fitur baru).

## A1. Akun Atasan + Pimpinan: pindah Karyawan → Atasan ditolak 403

### Gejala
Akun yang memegang `supervisor` dan `pimpinan` sekaligus, di tampilan "Karyawan (saya)", menekan "Atasan": Dashboard tim
menampilkan galat "Peran Anda tidak punya akses ke fitur ini" (403 `ROLE_FORBIDDEN`) dan datanya kosong.

### Diagnosis (mattpocock-skills:diagnosing-bugs)
Loop umpan balik: test unit `tests/unit/switch-role.test.js` blok "A1 poc30" (2 detik, deterministik). Akun
`roles: ['learner','pimpinan','supervisor']` (urutan yang sama dengan database), ambil `/me/access`, pilih peran pertama
yang tampilannya `atasan` (persis aturan web `stores/session.ts` `setView`), lalu ganti peran. Merah: peran terpilih
`pimpinan`, bukan `supervisor`.

Hipotesis, urut kemungkinan:
1. **Urutan peran dari database alfabetis** (`ORDER BY ur.role` di `db/stores.js` `findActive`), `switchableRoles` dan
   `describeRoles` mempertahankannya, dan web memilih entri pertama bertampilan Atasan, yaitu `pimpinan`. `GET /dashboard`
   hanya menerima `hr_admin` dan `supervisor` (`requireRole` di `modules/dashboard/index.js`) → 403. Prediksi: bila
   `supervisor` diletakkan lebih dulu, test hijau. **Terbukti** (lihat TDD).
2. Web menurunkan tampilan dari peran tanpa tahu peran mana yang membuka beranda tampilan itu. Bagian dari sebab yang
   sama: aturan "peran mana yang mewakili tampilan" tidak ada di satu tempat.
3. Sesi menolak `supervisor` setelah kembali dari `learner` (versi peran). Ditolak: test seed-dev PR #60 sudah
   menjalankan learner → supervisor → dashboard 200.

PR #60 hanya menghindari gejala di seed (pimpinan@ dibuat supervisor saja); akun nyata hasil impor (`pimpinan` + atasan
lewat `supervisor_id`) atau peran yang diberi Admin Tenant tetap kena.

### Perbaikan (seam di API, web mematuhi)
- `core/rbac/roles.js`: urutan peran tetap `ROLE_ORDER` (eta_admin, tenant_admin, hr_admin, supervisor, role_leader,
  pimpinan, learner, sme). `switchableRoles` mengurutkan menurut daftar ini, dan `describeRoles` menandai **satu** peran
  per tampilan dengan `viewDefault: true` (peran pertama tampilan itu menurut urutan). Untuk tampilan Atasan:
  `supervisor` dulu karena layar beranda Atasan (Dashboard tim, Developmental Needs, Career & Promotion) memakai cakupan
  RG-3 `supervisor`.
- `apps/web/src/stores/session.ts` `setView`: peran tujuan = entri `viewDefault` tampilan itu; API lama tanpa tanda
  memakai entri pertama (perilaku lama).
- **Akses tidak diperluas**: tidak ada peran baru, `requireRole` dan `visibleEmployeeScope` tidak berubah. Akun tetap
  hanya bisa mengaktifkan peran yang dimilikinya (`sessions.switchRole`). Yang berubah hanya peran mana yang dipilih
  otomatis saat menekan tombol tampilan. ⚠️ Reviewer auth: **Andrian** (CLAUDE.md aturan 7).

### Di luar cakupan [⏳ DITERIMA]
- Akun yang **peran utamanya** (`users.role`) `pimpinan` tetapi juga `supervisor` masuk pertama kali dengan peran aktif
  `pimpinan` (login memakai peran utama), jadi Dashboard tim tetap 403 sampai ia pindah tampilan. Mengubah peran aktif saat
  login adalah perubahan sesi/auth yang lebih luas; dicatat untuk Andrian.
- Pindah HR → Atasan pada rute yang sama (`/dash`) tidak memasang ulang `DashboardView`, sehingga angka HR bisa tampil
  sampai muat ulang (gejala "basi"). Layar dashboard milik paket P-B (D4); dicatat, tidak diubah di sini.

## A2. Penghitung "Pertanyaan n dari 8" di mode suara (E-12)

### Gejala
UAT INT-08: AI sudah bertanya 3 kali, chip tetap "Pertanyaan 0 dari 8". Semua giliran AI berakhiran "(disela)" karena
suara masuk memotong AI.

### Sebab
`PercakapanWawancara.vue` menghitung giliran AI yang tidak `interrupted`. Ini disengaja di B19 §6 untuk **kuota** server
(`modules/voice/session.js`), tetapi chip tampilan ikut aturan itu, sehingga giliran yang disela tidak pernah terhitung.

### Aturan baru (tampilan saja; kuota server tidak berubah)
"Giliran pertanyaan AI" = satu rangkaian giliran AI berturut-turut sebelum jawaban karyawan berikutnya. Chip menampilkan
`min(jumlah rangkaian, batas)`.
- Mode teks: AI tidak pernah disela dan selalu berselang dengan jawaban, jadi angkanya sama dengan aturan lama (e2e
  `iv.spec.ts` "Pertanyaan 1 dari 5", "5 dari 5" tetap).
- Mode suara: AI "(disela)" lalu jawaban karyawan = satu pertanyaan. AI disela lalu AI bicara lagi tanpa jawaban di antaranya
  (mengulang pertanyaan) = tetap satu.
- [⏳ DITERIMA] Penutup AI setelah jawaban terakhir dihitung sebagai satu rangkaian (aturan lama juga menghitungnya bila tidak
  disela); dibatasi `min(…, batas)`. Kuota tidak terpengaruh.
- Fungsi murni `questionTurnCount(turns)` di `screens/b6-iv/turns.ts`, dipakai `PercakapanWawancara.vue`.

## A4. Check-in ujian: tombol "Isi otomatis" kode sesi (E-05) — DITUNDA

Mockup (`Main.dc.html` baris 921, aksi `karyawan--em--ST-A2-checkin`): di bawah isian "Kode sesi dari instruktur" ada
"Demo: kode sesi RCA-0812. Isi otomatis".

Bukti letak layar:
- Keputusan R12/K-1 (`paritas-mockup/gaps-peran.md` K-1, `p8-keputusan-r1-r22.md`): layar EliteMentor (belajar online,
  check-in offline) **tetap di produk EliteMentor** lewat LTI, bukan di shell ELGOS. ELGOS tidak punya layar check-in.
- Layar check-in yang dipakai demo ada di simulasi `deploy/dev-worktree/em-sim/server.js` (`learnPage`, langkah `checkin`),
  yang sudah menampilkan "Demo: kode sesi …" tanpa tombol isi.
- Brief paket melarang menyentuh `deploy/`. Karena itu A4 **ditunda** dan diserahkan ke sesi induk.

Keputusan keamanan (untuk sesi induk bila mengizinkan perubahan em-sim):
- Sumber kode: `custom.session_code` di klaim LTI yang dikirim ELGOS (`modules/lti/domain.js` baris 81: `link.courseRef`
  untuk pelatihan offline). Simulasi menampilkannya sebagai bantuan demo.
- Kode check-in seharusnya rahasia dari karyawan (bukti hadir: kode dari instruktur). Tombol "Isi otomatis" hanya mengisi
  kode yang **sudah** ditampilkan simulasi, jadi tidak membuka apa pun yang baru, dan hanya pantas di em-sim (demo). EliteMentor
  produksi tidak boleh menampilkan atau mengisi kode.
- ⚠️ Temuan untuk Andrian: karena `session_code` ikut di `id_token` LTI yang lewat browser karyawan (form POST), karyawan yang
  membuka devtools bisa membaca kodenya. Check-in hanya membuktikan pemegang tautan, bukan kehadiran. Bila kehadiran harus
  terbukti, kode jangan dikirim di klaim peluncuran (EliteMentor memeriksa kode lewat API server ke server atau kode harian
  dari instruktur). Tidak diubah di paket ini.
- Usulan patch em-sim (tidak diterapkan): tambah `<button class="o" name="aksi" value="isi_kode">Isi otomatis</button>` di
  formulir check-in; `act` kasus `isi_kode` menyimpan `sess.prefill = sess.sessionCode`, dan `value` isian diisi `prefill`.

## A5. Seed demo: semua akun karyawan punya divisi (E-06)

Divisi karyawan diturunkan dari jabatannya (`users.job_role_id` → `lna_job_roles.division`); kolom departemen belum ada di
skema basis (CP-4/CP-9 milik paket P-C), jadi hanya divisi yang diisi. [⚠️ BELUM TERVERIFIKASI] bila P-C menambah kolom
departemen, seed departemen menjadi tugas P-C atau sesi induk saat menggabung.

Akun demo tanpa jabatan di basis: `hr@`, `admin@`, `spv@`, `pimpinan@` (tampil "Tanpa divisi" di Career & Promotion dan
daftar pimpinan CC). `eta@` (Super Admin) bukan karyawan tenant dan tetap tanpa jabatan.

Perubahan `scripts/seed-dev.js`:
- Jabatan baru `Service Delivery Lead` (divisi `Service Delivery`) untuk `spv@` dan `pimpinan@`.
- Jabatan baru `HR & People` (divisi `Human Capital`) untuk `hr@` dan `admin@` (K2: HR dan Admin Tenant juga karyawan).
- `COALESCE(job_role_id, …)`: jabatan yang sudah diubah lewat aplikasi di staging tidak ditimpa; tetap idempoten.
- Cakupan wawancara TNA (`interviewJobRoleId` = Service Delivery L1) tidak berubah, jadi jabatan baru tidak menambah
  karyawan yang diwawancarai.

## A6. Waktu muat < 3 detik (E-11 / NFR-02)

### Ukuran sebelum (vite build, `f9d500b`)
Entri `index-*.js` 131,76 kB (gzip 49,75 kB), CSS entri 17,32 kB (gzip 4,58 kB); 111 berkas, total gzip semua chunk
257 kB. Isi entri hampir seluruhnya kerangka (`@vue/*` ±434 kB sumber, `vue-router` 107 kB, `pinia` 74 kB); kode aplikasi
di entri hanya `session.ts`, `menu.ts`, `router/index.ts`, dan berkas `routes.ts`. Semua layar sudah `import()` dinamis.
Ikon SVG inline, font Roboto lokal subset latin (5 berkas woff2, total 92 kB). Tidak ada impor berat yang bisa dibuang.

### Cache
`deploy/dev-public/nginx.conf` (dipakai `apps/web/Dockerfile`) sudah: `/assets/` `Cache-Control: public, max-age=31536000,
immutable`, `index.html` `no-cache`. Tidak ada konfigurasi nginx di `apps/web`. [⚠️ BELUM TERVERIFIKASI] nginx tidak
menyalakan `gzip`; bila Cloudflare tidak mengompres, JS dikirim mentah (entri 132 kB, bukan 50 kB). Perubahan `gzip on`
ada di `deploy/` (dilarang di paket ini), diusulkan ke sesi induk.

### Sebab waktu muat yang bisa diperbaiki di web: air terjun permintaan
Muat halaman pertama (token di sessionStorage): `index.html` → entri JS → penjaga rute memanggil `GET /me/access`,
**lalu** `GET /auth/me` (berurutan), **lalu** vue-router baru mengunduh chunk layar (komponen async diselesaikan setelah
`beforeEach`), lalu layar memanggil API datanya. Dari luar Indonesia (RTT ±250 ms) dua langkah berurutan itu memakan
±0,5–0,8 detik.

Perbaikan:
1. `stores/session.ts` `loadAccess`: `/me/access` dan `/auth/me` paralel (`Promise.all`) bila profil belum ada.
2. `router/index.ts` `beforeEach`: sebelum menunggu `loadAccess`, mulai unduh komponen async rute tujuan
   (`to.matched[].components`) supaya chunk layar datang bersamaan dengan API akses. Hanya `import()` (cache modul
   browser); gerbang rute dan otorisasi tidak berubah.

Pengukuran: skrip `tools/ukur-muat/ukur.mjs` (Playwright, build `vite preview`, API di-mock dengan jeda 250 ms per
panggilan, latensi jaringan CDP 100 ms) mengukur waktu sampai judul layar tampil untuk beberapa rute, sebelum dan
sesudah. Angka di bagian TDD/bukti PR.

## Test yang ditulis

| Butir | Test | Merah dulu |
| --- | --- | --- |
| A1 | unit `tests/unit/switch-role.test.js` "A1 poc30": peran Atasan bawaan = supervisor, switch 200 | ya |
| A1 | integrasi `tests/integration/seed-dev.test.js`: Atasan Demo diberi `pimpinan` tambahan, learner → peran bawaan Atasan → `GET /dashboard` 200 | ya (403) |
| A1 | e2e `e2e/role-switch.spec.ts`: `/me/access` mengirim `[learner, pimpinan, supervisor(viewDefault)]`, klik Atasan → body `{role:'supervisor'}` | ya |
| A2 | e2e `e2e/iv-suara.spec.ts`: gateway mengirim AI disela, jawaban, AI disela → "Pertanyaan 2 dari N" | ya |
| A5 | integrasi `seed-dev.test.js`: tidak ada akun karyawan aktif (selain eta_admin) tanpa divisi | ya |
| A6 | e2e `e2e/role-switch.spec.ts` atau baru: muat ulang memanggil `/me/access` dan `/auth/me` serentak | ya |

## Checklist

- [ ] A1 test unit merah → `roles.js` `ROLE_ORDER` + `viewDefault` → hijau
- [ ] A1 test integrasi merah → hijau
- [ ] A1 e2e merah → `session.ts` `setView` memakai `viewDefault` → hijau
- [ ] A2 e2e merah → `turns.ts` `questionTurnCount` + `PercakapanWawancara.vue` → hijau
- [ ] A5 test integrasi merah → `seed-dev.js` jabatan + divisi → hijau
- [ ] A6 ukur sebelum → e2e paralel merah → `loadAccess` paralel + prefetch rute → hijau → ukur sesudah
- [ ] A4 ditunda dengan bukti (bagian A4)
- [ ] Baris gap paritas terkait diperbarui
- [ ] Gerbang: lint api, test api, lint web, build web, e2e web

## Triase review spek (langkah 3)

(diisi setelah review)
