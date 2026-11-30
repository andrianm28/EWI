# POC30 paket P-A: bug dan alur (A1, A2, A4, A5, A6)

Status: dibangun, 30 Nov 2026. Branch lokal `poc30/pa`, basis `origin/claude/project-thread-scbrmb` (disebut "scbrmb",
head `f9d500b`). A3 (gabung PR #69) dikerjakan sesi induk (thread yang membagi paket P-A..P-D dan menggabungkan branch).
Sumber: `/mnt/project-files/elgos-eksekusi/poc-selesai-30nov/daftar-sisa.md` (P-A) dan `brief-paket.md` (brief paket),
UAT `demo-25nov/uat/suite/temuan.json` (E-05, E-06, E-11, E-12), mockup `mockup-final-pak-eji/project/Main.dc.html`,
`demo-25nov/aksi-mockup-per-layar.txt`, catatan commit PR #60 (`7de8c85`).

Tidak ada migrasi dan tidak ada flag baru. CLAUDE.md aturan 3 mewajibkan flag untuk fitur baru; butir P-A memperbaiki perilaku
yang sudah ada dan rusak (UAT E-06, E-12, demo 26 Nov), tanpa layar atau kemampuan baru: `viewDefault` adalah field aditif yang
membuat tombol tampilan yang sudah ada memilih peran yang benar; gerbang rute web dipersempit agar sama dengan API (tidak membuka
apa pun); pemasangan ulang layar dan paralelisasi permintaan tidak mengubah apa yang boleh dilihat. Mematikan salah satunya lewat
flag berarti mengembalikan bug, jadi flag tidak dipakai. Reviewer wajib **Andrian** (CLAUDE.md aturan 7): auth (`core/rbac/roles.js`), kode bersama
(`stores/session.ts`, `router/index.ts`, `App.vue`).

Legenda: `[⚠️ BELUM TERVERIFIKASI]` = asumsi belum dibuktikan, pemeriksa disebut; `[⏳ DITERIMA]` = risiko diterima paket ini,
diserahkan ke pemilik yang disebut. Langkah 0–7 = aturan 11 brief 19 Nov (0 domain, 1 spek, 2 review spek, 3 triase, 4 TDD,
5 review diff, 6 drift, 7 badan PR).

Istilah: **peran** = kode otorisasi (`supervisor`, `pimpinan`, …); **tampilan** = lima nilai menu mockup (HR, Atasan,
Karyawan, Admin Tenant, Super Admin), diturunkan dari peran (`roles.js viewOf`, B2). Akun multi-peran punya satu **peran
aktif** per sesi; tombol "Tampilan" di top bar memanggil `POST /auth/switch-role`. `users.role` = peran utama; `user_roles` =
semua peran akun (trigger `users_role_sync` menyalin peran utama). **K2** = keputusan "HR, Atasan, Admin Tenant juga
karyawan" (API menambah `learner`). **Versi peran** = `rv` di JWT; token lama tidak berlaku setelah ganti peran.

## A1. Akun Atasan + Pimpinan: pindah Karyawan → Atasan ditolak 403

### Gejala
Akun yang memegang `supervisor` dan `pimpinan`, di tampilan "Karyawan (saya)", menekan "Atasan": Dashboard tim menampilkan
"Dashboard tidak bisa dimuat. Peran Anda tidak punya akses ke fitur ini" (403 `ROLE_FORBIDDEN`) tanpa angka.

### Diagnosis (skill `mattpocock-skills:diagnosing-bugs`)
Loop umpan balik: test unit `apps/api/tests/unit/switch-role.test.js` blok "A1 poc30" (±2 detik, deterministik): akun
`['learner','pimpinan','supervisor']` (urutan database), baca `/me/access`, pilih peran pertama bertampilan `atasan` (aturan web
lama `setView`). Merah: `pimpinan`.

Hipotesis (urut kemungkinan):
1. **Urutan peran alfabetis** dari `ORDER BY ur.role` (`db/stores.js` `findActive`), diteruskan `switchableRoles` dan
   `describeRoles`; web memilih entri pertama bertampilan Atasan = `pimpinan`; `GET /dashboard` hanya menerima `hr_admin` dan
   `supervisor` (`requireRole`, `modules/dashboard/index.js:50`) → 403. Prediksi: `supervisor` didahulukan → hijau. **Terbukti**
   (`0fc24a5` merah → `9bb1779` hijau).
2. **Gerbang rute web memakai semua peran akun** (`passesGates`, `router/index.ts`): sesi yang aktif sebagai `pimpinan` tetap
   lolos gerbang `meta.roles` Dashboard tim, jadi menu/beranda membuka layar yang ditolak API. Ditemukan review spek (zoom-out
   #1). **Terbukti** (`a80ad80` merah → `7075f3d` hijau).
3. Sesi menolak `supervisor` setelah kembali dari `learner`. Ditolak: test seed-dev PR #60 learner → supervisor → dashboard 200.

PR #60 hanya menghindari gejala di seed (pimpinan@ dibuat supervisor saja). Akun nyata (peran `pimpinan` dari impor atau Admin
Tenant, plus `supervisor`) tetap kena.

### Perbaikan
- API `core/rbac/roles.js`: `ROLE_ORDER` (baru) = eta_admin, tenant_admin, hr_admin, supervisor, role_leader, pimpinan,
  learner, sme (urutan tampilan sama dengan `ORDER` mockup di `shell/views.ts`: super, admin, hr, atasan, karyawan).
  `switchableRoles` mengurutkan menurut daftar ini (termasuk `learner` tambahan K2). `describeRoles` (tidak mengurutkan sendiri;
  memakai urutan masukan) memberi `viewDefault: true` pada peran **pertama** sebuah tampilan **hanya bila tampilan itu dimiliki
  lebih dari satu peran**; tampilan berperan tunggal tidak diberi tanda (bentuk lama tetap). Atasan: `supervisor` sebelum
  `role_leader` sebelum `pimpinan`, karena semua layar beranda Atasan (Dashboard tim, Developmental Needs, Career &
  Promotion) memakai cakupan RG-3 `supervisor`; `role_leader` (validator DACUM) lebih dekat ke layar Atasan daripada
  `pimpinan` (narasumber CC/penerima ringkasan INA).
  `/me/access` (`app.js:183`) dan `GET /users/:id/roles` (`role-routes.js`) memakai fungsi yang sama. Urutan peran di token
  tidak dipakai untuk otorisasi (sesi memeriksa keanggotaan).

  ```json
  // /me/access.roles sebelum (akun learner+pimpinan+supervisor)
  [{"role":"learner","view":"karyawan","label":"Karyawan (saya)"},{"role":"pimpinan","view":"atasan","label":"Atasan"},
   {"role":"supervisor","view":"atasan","label":"Atasan"}]
  // sesudah
  [{"role":"supervisor","view":"atasan","label":"Atasan","viewDefault":true},{"role":"pimpinan","view":"atasan","label":"Atasan"},
   {"role":"learner","view":"karyawan","label":"Karyawan (saya)"}]
  ```
- Web `stores/session.ts`: `AccessRole.viewDefault?`; `roleForView(v)` = entri `viewDefault`, selain itu entri pertama tampilan
  itu; dipakai `setView`. `rolesFor(v)` = peran aktif bila `v` tampilan aktif, selain itu peran `roleForView(v)`; Karyawan
  selalu memuat `learner`; API lama (tanpa daftar peran) = semua peran (perilaku lama).
- Web `router/index.ts` `passesGates(meta, params, session, view)`: gerbang `meta.roles` memakai `rolesFor(view)`. Tautan
  lintas tampilan dinilai untuk tampilan tujuan sebelum `setView`.
- Web `App.vue`: `RouterView :key` = tampilan + peran aktif **saat navigasi selesai** (diperbarui di `router.afterEach`, yang juga
  jalan untuk navigasi ke rute yang sama). HR → Atasan di `/dashboard` memasang ulang layar dan memuat data dengan token peran
  baru (sebelumnya angka HR tetap tampil, "basi"). Kunci tidak diambil langsung dari peran aktif: itu memasang ulang layar LAMA
  dengan token baru sebelum pindah rute (review diff: Atasan di /dashboard → Karyawan memanggil `/dashboard` dengan token learner
  = 403). Pemasangan ulang juga mereset isi shell (mis. panel Asisten B17) saat ganti tampilan; diterima.
- Efek sengaja urutan: tombol Tampilan akun Admin Tenant + HR kini HR/Admin Tenant/Karyawan menurut `ROLE_ORDER` (dulu
  alfabetis hr_admin, learner, tenant_admin), lebih dekat ke urutan mockup (`shell/views.ts` `ORDER`).
- **Akses tidak diperluas**: tidak ada peran baru; `requireRole`, `visibleEmployeeScope`, dan `sessions.switchRole` tidak berubah.
  Yang berubah: peran mana yang dipilih otomatis oleh tombol tampilan, dan gerbang web jadi lebih sempit (sesuai API).
- Komentar seed PR #60 (`seed-dev.js`) diperbarui: pimpinan@ tetap supervisor saja (lihat ⏳ pertama).

### Kasus tepi dan ⏳
- `[⏳ DITERIMA — keputusan Andrian/sesi induk]` Akun supervisor + pimpinan tidak bisa mengaktifkan `pimpinan` lewat tombol
  tampilan (satu tombol per tampilan). Wewenang khusus pimpinan yang hilang dari UI: ringkasan INA seluruh tenant
  (`ina/access.js:20`). Sebelum A1 justru `supervisor` yang tak terjangkau dan beranda Atasan 403. Pemilih peran di dalam
  tampilan Atasan = UI baru di luar mockup; tidak dibangun.
- `[⏳ DITERIMA — Andrian]` Akun yang peran **utamanya** `pimpinan` tetapi juga `supervisor` masuk dengan peran aktif `pimpinan`
  (login memakai peran utama). Kini gerbang web membawanya ke Beranda (bukan Dashboard tim 403), dan menekan "Atasan" tidak
  berganti karena tampilan sama. Mengubah peran aktif saat login = perubahan sesi/auth; tidak di paket ini.
- Akun `role_leader` + `pimpinan` tanpa `supervisor`: Atasan memakai `role_leader`; layar khusus supervisor tetap tertutup
  (benar, tidak ada cakupan tim).

## A2. Penghitung "Pertanyaan n dari N" di mode suara (E-12)

### Gejala dan sebab
UAT INT-08 (`temuan.json` E-12): AI bertanya 3 kali, chip tetap "Pertanyaan 0 dari 8". Semua giliran AI berakhiran "(disela)"
karena audio **mikrofon palsu** UAT yang berulang memotong suara AI. `PercakapanWawancara.vue` menghitung giliran AI yang tidak
`interrupted`, aturan yang di B19 §6 dibuat untuk **kuota** server (`modules/voice/session.js` `asked`), sehingga chip tidak
pernah naik bila semua giliran disela. Penyelaan nyata (karyawan memotong AI, gema, derau) menghasilkan pola yang sama, jadi
aturan tampilan juga harus benar untuk itu.

### Aturan baru (tampilan saja)
`questionTurnCount(turns): number` (`screens/b6-iv/turns.ts`, angka mentah; pemanggil membatasi `min(n, N)`) = jumlah rangkaian
giliran AI berturut-turut. Giliran karyawan memisahkan rangkaian. N = `questionLimit` sesi (bisa beda per sesi, B19 §6/`interviews/summary.js`).

| Urutan giliran | Chip lama | Chip baru |
| --- | --- | --- |
| teks: AI (sapaan + pertanyaan 1) | 1 | 1 |
| teks: AI, karyawan, AI | 2 | 2 |
| suara: AI disela | 0 | 1 |
| suara: AI disela, AI disela (mengulang tanpa jawaban) | 0 | 1 |
| suara: AI disela, AI disela, karyawan, AI disela | 0 | 2 (diuji e2e) |
| suara: AI, AI tak disela berturut (dua potong satu giliran) | 2 | 1 |

Sapaan pembuka tidak dihitung terpisah: di teks dan suara sapaan menjadi satu giliran AI bersama pertanyaan pertama.

- `[⏳ DITERIMA]` Penyelaan karyawan yang berupa giliran tersimpan (mis. "maaf, bisa diulang?" lalu AI mengulang) menghitung
  pertanyaan ulang sebagai rangkaian baru (+1). Chip bisa lebih tinggi dari pertanyaan berbeda yang sebenarnya; dibatasi N.
  Klaim "benar untuk penyelaan nyata" hanya untuk penyelaan tanpa giliran karyawan (AI disela lalu bicara lagi).
- `[⏳ DITERIMA — B19]` Chip dan kuota server memakai definisi berbeda (kuota = giliran AI tak disela, disengaja di B19 §6).
  Chip berhenti di N (`min`) walau server masih mengizinkan pertanyaan bila banyak giliran disela; biaya sesi tetap dibatasi
  `voiceTimeLimitMs`. Penutup AI sesudah jawaban terakhir dihitung satu rangkaian (aturan lama juga, bila tidak disela).
- `IvSessionView.vue:65` (penentu `aiDone` mode teks setelah muat ulang) tidak diubah: hanya berlaku mode teks, yang tidak punya
  giliran disela.
- Checklist UAT sesi induk: uji sekali dengan headset/suara manusia sungguhan sebelum demo (saran E-12).

## A4. Check-in ujian: tombol "Isi otomatis" kode sesi (E-05) — DITUNDA

Mockup (`Main.dc.html` baris 921, aksi `karyawan--em--ST-A2-checkin`): di bawah isian "Kode sesi dari instruktur" ada
"Demo: kode sesi RCA-0812. Isi otomatis".

Bukti letak layar:
- Keputusan R12 (`paritas-mockup/p8-keputusan-r1-r22.md`) atas pertanyaan K-1 (`paritas-mockup/gaps-peran.md`): layar
  EliteMentor (belajar online, check-in offline) **tetap di produk EliteMentor** lewat LTI; ELGOS tidak punya layar check-in.
- Layar check-in demo ada di simulasi `deploy/dev-worktree/em-sim/server.js` (`learnPage`, langkah `checkin`), yang sudah
  menampilkan "Demo: kode sesi …" tanpa tombol isi.
- Brief paket melarang menyentuh `deploy/`. A4 **ditunda** dan diserahkan ke sesi induk.

Keputusan keamanan:
- Sumber kode: `custom.session_code` di klaim LTI (`modules/lti/domain.js:81`) = `link.courseRef`, nilai yang **sama** dengan
  `custom.course_code` dan `context.label` di klaim yang sama (baris 80, 91).
- Kode check-in seharusnya rahasia dari karyawan (bukti hadir: kode dari instruktur). "Isi otomatis" hanya mengisi kode yang
  sudah ditampilkan simulasi, jadi tidak membuka hal baru dan hanya pantas di em-sim. EliteMentor produksi tidak boleh
  menampilkan atau mengisi kode.
- ⚠️ Temuan untuk Andrian: kode check-in = kode kursus dan ikut di `id_token` yang lewat browser karyawan, jadi **tidak rahasia
  sama sekali**; check-in hanya membuktikan pemegang tautan. Kode check-in harus nilai terpisah dari `courseRef`, tidak dikirim
  di klaim peluncuran (EliteMentor memeriksanya server ke server, atau kode harian dari instruktur). Tidak diubah di paket ini.
- Usulan patch em-sim (tidak diterapkan): `<button class="o" name="aksi" value="isi_kode">Isi otomatis</button>` di formulir
  check-in; `act` kasus `isi_kode` menyimpan `sess.prefill = sess.sessionCode`, dan `value` isian diisi `prefill`.

## A5. Seed demo: semua akun karyawan punya divisi (E-06)

UAT HR-23 dan AT-08 (Career & Promotion): sebagian akun tampil "Tanpa divisi" dan filter divisi tipis (mockup memberi contoh
beberapa divisi). Divisi karyawan = divisi jabatannya (`users.job_role_id` → `lna_job_roles.division`). Kolom departemen
(`users.department`) milik paket P-C (migrasi `20261130030100`, keputusan sesi induk); P-A hanya mengisi divisi, sesi induk
mengisi departemen seed setelah gabung bila perlu.

Akun demo tanpa jabatan di scbrmb (seed-dev + seed-demo-data, yang mengisi jabatan `learner@` di `seed-demo-data.js:51`):
`hr@`, `admin@`, `spv@`, `pimpinan@`. `eta@` (Super Admin) bukan karyawan tenant.

Perubahan `scripts/seed-dev.js` (setelah jabatan Service Delivery L1 dibuat):
- Jabatan `Service Delivery Lead` (divisi `Service Delivery`) untuk `spv@`, `pimpinan@`.
- Jabatan `HR & People` (divisi `Human Capital`) untuk `hr@`, `admin@` (K2). Keduanya tidak tampil di Career & Promotion
  (populasi tanpa HR/admin) tetapi tampil di daftar CC dan Admin Tenant.
- Karyawan baru `sari@` (Sales Executive, divisi Sales) dan `andi@` (Finance Analyst, divisi Finance), peran learner, tanpa
  atasan, supaya filter divisi HR berisi Finance, Sales, Service Delivery. Efek: angka demo HR (jumlah karyawan di Dashboard,
  CC, Admin Tenant) bertambah 2; perlu `seed:dev` ulang di stack demo (sesi induk/UAT).
- `UPDATE … SET job_role_id = COALESCE(job_role_id, …)` (juga di jalur konflik `sari@`/`andi@`): jabatan yang diubah lewat
  aplikasi di staging tidak ditimpa; upsert jabatan `ON CONFLICT DO UPDATE SET name = EXCLUDED.name` (tanpa menimpa divisi
  yang diubah di staging); idempoten (test "idempoten" hijau).
- Jabatan baru tanpa jenjang dan kamus: Career & Promotion memberi status `no_path` (`career-routes.js` `careerState`), DNA
  menampilkannya di daftar jabatan tanpa kompetensi. Cakupan wawancara TNA tetap Service Delivery L1.

## A6. Waktu muat < 3 detik (E-11 / NFR-02)

### Baseline UAT
E-11: diukur dari kontainer cloud di luar Indonesia, 7 dari 13 halaman butuh 3,0–3,8 detik sampai judul tampil (median 3,07
detik); termasuk jarak jaringan, belum mewakili Jakarta.

### Ukuran bundel (vite build, gzip)
| | Sebelum `f9d500b` | Sesudah |
| --- | --- | --- |
| Entri `index-*.js` | 131,76 kB (gzip 49,75 kB) | 132,73 kB (gzip 50,07 kB) |
| CSS entri | 17,32 kB (gzip 4,58 kB) | sama |
| Jumlah berkas / total gzip | 111 / 257,2 kB | 111 / 257,5 kB |
| Chunk layar terbesar (gzip) | CoreCompetencies 13,96; LearningDelivery 10,57; IvSession 9,99 kB | sama |

Isi entri hampir seluruhnya kerangka (`@vue/*`, `vue-router`, `pinia`); semua layar sudah `import()` dinamis, ikon SVG inline,
font Roboto lokal subset latin (5 woff2, 92 kB). Tidak ada impor berat yang bisa dibuang; ukuran bukan penyebab utama.

### Cache dan kompresi (terverifikasi, di luar paket)
`deploy/dev-public/nginx.conf` (dipakai `apps/web/Dockerfile`): `/assets/` `Cache-Control: public, max-age=31536000,
immutable`, `index.html` `no-cache` (sudah sesuai). **`gzip` tidak dinyalakan** dan bawaan `nginx:1.27-alpine` mati: JS dikirim
mentah (entri 132 kB, bukan 50 kB) kecuali Cloudflare mengompres `[⚠️ BELUM TERVERIFIKASI — thread infra memeriksa header
Content-Encoding di etavm2]`. Usulan prioritas ke thread infra di -pr.md (`deploy/` dilarang untuk paket ini).

### Perbaikan web: air terjun permintaan
Muat ulang halaman dengan token: `index.html` → entri JS → penjaga rute `GET /me/access` → (berurutan) `GET /auth/me` →
(sesudah penjaga) chunk layar → API data layar.
1. `stores/session.ts` `loadAccess`: `/auth/me` dimulai bersamaan dengan `/me/access`; galatnya tetap ditelan (tanpa profil),
   hanya galat `/me/access` yang menggagalkan `loadAccess` (dan membawa ke login).
2. `router/index.ts`: saat akses belum dimuat (setelah cek rute publik dan token), `loadRouteLocation(to)` dimulai sebelum
   menunggu `loadAccess`; galat unduh ditelan (vue-router memuat ulang dan melaporkan galatnya sendiri). Rute `/` (Beranda)
   tidak terbantu karena layar sebenarnya baru diketahui setelah akses (diterima).

### Hasil ukur (skrip Playwright di luar repo, perintah di -pr.md)
Build produksi `vite preview`, API tiruan jeda 250 ms per panggilan, latensi jaringan CDP 100 ms, 5 Mbps, 7 kali per rute,
waktu dari navigasi sampai `judul-layar` tampil (median):

| Rute | Sebelum | Hanya paralel | Paralel + prefetch |
| --- | --- | --- | --- |
| /dash | 1442 ms | 935 ms | 935 ms |
| /tna | 1423 ms | 1422 ms | 921 ms |
| /dna | 1440 ms | 1417 ms | 934 ms |

Kriteria paket: median skenario tiruan turun ≥ 1 RTT API di ketiga rute (terpenuhi, −500 ms). Angka tiruan ≠ UAT: **A6 tidak
menutup E-11** sampai gzip/Cloudflare diperiksa dan NFR-02 diukur ulang dari jaringan Jakarta (sesi induk/UAT).

## Test

| Butir | Test | Merah → hijau |
| --- | --- | --- |
| A1 | unit `tests/unit/switch-role.test.js` "A1 poc30" (urutan + `viewDefault`, bentuk lama tampilan tunggal) | `0fc24a5` → `9bb1779` |
| A1 | integrasi `tests/integration/seed-dev.test.js` "A1 poc30": Atasan Demo + `pimpinan` sementara (dihapus di `finally`), learner → peran bawaan Atasan → `GET /dashboard` 200 | `0fc24a5` → `9bb1779` |
| A1 | e2e `e2e/role-switch.spec.ts` "Karyawan (saya) → Atasan" body `{role:'supervisor'}` | `91a83d3` → `3b9499b` |
| A1 | e2e `role-switch.spec.ts` "sesi aktif pimpinan … tidak membuka rute khusus supervisor" | `a80ad80` → `7075f3d` |
| A1 | e2e `role-switch.spec.ts` "HR → Atasan di /dashboard memuat ulang dashboard" | `9be0cca` → `8b99152` |
| A2 | e2e `e2e/iv-suara.spec.ts` "A2: … walau AI disela" (1 lalu 2 dari 5) | `b49d641` → `8717fa9` |
| A2 | e2e `iv-suara.spec.ts` "dua giliran AI tak disela berturut-turut … satu"; mode teks tetap diuji `e2e/iv.spec.ts` ("Pertanyaan 1 dari 5", "5 dari 5", tidak "6 dari 5") | karakterisasi (hijau sejak ditulis) |
| A1 | e2e `role-switch.spec.ts` "Atasan di /dashboard → Karyawan (saya) tidak memanggil /dashboard dengan token learner" | `a5f1dff` → `280b20b` |
| A1 | e2e `role-switch.spec.ts` "tautan ke layar khusus supervisor dari Karyawan tanpa peran itu" | karakterisasi |
| A1 | unit `tests/unit/roles.test.js`: `ROLE_ORDER` memuat semua peran; `describeRoles` mengurutkan sendiri; role_leader + pimpinan; Admin Tenant + HR | `cb11317` (merah: `describeRoles` urut) → `d80101d`; sisanya karakterisasi |
| A5 | integrasi `seed-dev.test.js` "A5 poc30": tanpa akun tanpa divisi; HR `/dna/career/map` = Finance, Sales, Service Delivery | `0fc24a5`, `caf3026` → `28f2cc7` |
| A6 | e2e `role-switch.spec.ts` "A6": `/auth/me` datang saat `/me/access` ditahan; `/auth/me` 500 tetap di halaman | `d60d0f4` → `499827b` |

## Checklist

- [x] A1 unit + integrasi merah → `roles.js` `ROLE_ORDER` + `viewDefault` → hijau
- [x] A1 e2e merah → `session.ts` `roleForView` → hijau
- [x] A1 gerbang `rolesFor` (review spek #1) merah → hijau
- [x] A1 layar dipasang ulang saat peran aktif berganti (review spek #8) merah → hijau
- [x] A2 e2e merah → `turns.ts` + `PercakapanWawancara.vue` → hijau
- [x] A5 integrasi merah → `seed-dev.js` → hijau
- [x] A6 ukur sebelum → e2e paralel merah → `loadAccess` paralel + prefetch → hijau → ukur sesudah
- [x] A4 ditunda dengan bukti
- [x] Baris gap paritas: tidak ada baris `gaps-*.md` untuk A1/A2/A5/A6/E-05 (dicek: `grep` E-05/E-06/E-11/E-12, "check-in", "divisi", "pimpinan" di `docs/designs/paritas-mockup/gaps-*.md`); IV-8 (format chip) sudah Ditutup. Tidak ada baris yang diubah.
- [x] Gerbang: lint api, test api, lint web, build web, e2e web (angka di -pr.md)
- [ ] (sesi induk) uji headset nyata A2; ukur ulang NFR-02 Jakarta; gzip nginx; keputusan ⏳ A1

## Triase review spek (langkah 3, egm-resolve)

Laporan lengkap: [egm/poc30-pa-goldfish_review_report.md](egm/poc30-pa-goldfish_review_report.md). Empat lensa (zoom-out,
comprehension, design, implementation-readiness) dijalankan sesi induk sebagai subagent baru. Berat: #1 gerbang rute
(perbaiki), #2 pimpinan tak terjangkau (eskalasi, ⏳), #3 galat `/auth/me` (perbaiki). Sedang: `viewDefault` ganda (tolak
sebagian, alasan di laporan), chip vs kuota (⏳), gzip (dokumen + usulan infra), dashboard basi (perbaiki di P-A, bukan P-B),
A5 satu divisi (perbaiki: Sales, Finance), prefetch `/` (tolak), sisanya dokumen.
