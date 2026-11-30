# Goldfish Annotated Review Report (poc30-pa, review spek)

**Target:** `docs/designs/poc30-pa.md` (full file, commit `c28702b`)
**Reviewer:** empat lensa egm (zoom-out, comprehension, design-critic, implementation-readiness), dijalankan sesi induk sebagai
subagent baru (subagent paket tidak punya tool Agent). Triase: egm-resolve oleh gajah (sesi paket P-A), 30 Nov 2026.
Bukti tiap PROPOSE FIX = commit di branch `poc30/pa`.

## Berat (Blocker)

### [1] zoom-out #1: gerbang rute memakai semua peran akun
* Deskripsi: `passesGates` (`router/index.ts:80`) memakai `session.roles`, jadi sesi aktif `pimpinan` lolos gerbang Dashboard tim lalu 403; motivasi "akun impor" justru dikecualikan.
* Saran AI: **PROPOSE FIX**. Gerbang `meta.roles` kini menilai `rolesFor(view)`: peran aktif untuk tampilan aktif, peran bawaan (`viewDefault`) untuk tampilan lain; API lama tetap semua peran. Test e2e merah `a80ad80` (`role-switch.spec.ts` "sesi aktif pimpinan…"), hijau `7075f3d`. Spek A1 diperbarui.

### [2] design #1: pimpinan tak terjangkau lewat tombol tampilan
* Deskripsi: satu tombol per tampilan; setelah A1 akun supervisor + pimpinan tidak bisa mengaktifkan pimpinan (INA ringkasan, `ina/access.js:20`).
* Saran AI: **ESCALATE** (keputusan produk/auth, bukan bukti kode). Sebelum A1 justru supervisor yang tak terjangkau dan layar beranda Atasan 403; A1 memilih peran yang membuat beranda bekerja. Pemilih peran di dalam tampilan Atasan = UI baru di luar mockup. Dicatat ⏳ DITERIMA di spek A1 dan di -pr.md untuk Andrian/sesi induk.

### [3] design #2: `Promise.all` mengubah galat `/auth/me` menjadi logout paksa
* Saran AI: **PROPOSE FIX**. `/auth/me` ditangkap sendiri (`.then(r => r.user, () => null)`); hanya `/me/access` yang menggagalkan `loadAccess`. Test e2e `/auth/me` 500 tetap di halaman, merah `d60d0f4` lalu hijau `499827b`.

## Sedang (Major)

| # | Lensa | Ringkas | Saran | Keputusan / bukti |
| --- | --- | --- | --- | --- |
| 4 | zoom-out #2, readiness #1 | `ROLE_ORDER` + `viewDefault` ganda; cabang API lama YAGNI | CONTEST sebagian | Urutan saja membuat kontrak implisit (web harus "tahu" urutan); `viewDefault` membuat pilihan API eksplisit dan teruji di seam web. Cabang "entri pertama" tetap dibutuhkan untuk tampilan berperan tunggal (tanpa tanda, `roles.js describeRoles`). Spek menyatakan kapan tanda dipasang (hanya tampilan >1 peran). |
| 5 | zoom-out #2, readiness #2, design #11 | urutan tombol tampilan / daftar peran admin berubah | PROPOSE FIX (dokumen) | Spek menyatakan urutan baru (ROLE_ORDER = urutan mockup `ORDER` super, admin, hr, atasan, karyawan di `shell/views.ts`); e2e penuh hijau. |
| 6 | zoom-out #3, design #3/#4, readiness #5 | chip vs kuota tidak sinkron; dirancang dari artefak mikrofon palsu | PROPOSE FIX (dokumen) + ⏳ | Chip tampilan saja; kuota server tetap B19 §6 (disengaja, biaya dibatasi `voiceTimeLimitMs`). ⏳ DITERIMA di spek A2 + butir checklist "uji headset nyata" untuk UAT sesi induk. `IvSessionView.vue:65` tidak diubah (hanya mode teks). |
| 7 | zoom-out #4, readiness #11 | gzip terverifikasi mati; pengungkit terbesar | PROPOSE FIX (dokumen) | ⚠️ diganti "terverifikasi": `deploy/dev-public/nginx.conf` tanpa `gzip`, `nginx:1.27-alpine` bawaan mati. Usulan prioritas di -pr.md untuk thread infra. |
| 8 | zoom-out #5 | dashboard basi bukan milik P-B D4 | PROPOSE FIX | `App.vue` `RouterView :key` = tampilan + peran aktif; e2e merah lalu hijau (`role-switch.spec.ts` "HR → Atasan di /dashboard"). |
| 9 | zoom-out #6, design #5 | A5 tidak menjawab E-06 (filter tetap satu divisi) | PROPOSE FIX | Dua karyawan Sales dan Finance; test HR `/dna/career/map` divisi = Finance, Sales, Service Delivery (merah `caf3026`, hijau `28f2cc7`). |
| 10 | design #6, readiness #6 | jabatan baru tanpa jenjang | PROPOSE FIX (dokumen) | `career-routes.js` memberi status `no_path` untuk jabatan tanpa jenjang (tidak galat); dinyatakan di spek A5. |
| 11 | readiness #8 | prefetch tidak membantu rute masuk `/` | DECLINE | Muat ulang biasanya di rute dalam; `/` setelah login sudah memuat akses. Dicatat di spek A6. |
| 12 | readiness #10, design #8 | kriteria A6 dan asersi e2e paralel | PROPOSE FIX | Kriteria dan angka di spek A6; e2e menahan `/me/access` dan memastikan `/auth/me` datang sebelum dilepas. A6 tidak menutup E-11 sampai gzip + ukur ulang Jakarta. |
| 13 | comprehension #1–#7 | rujukan "TDD" tak ada, nasib workaround PR #60, contoh JSON, kutipan E-11/E-12, contoh urutan giliran, istilah | PROPOSE FIX | Spek ditulis ulang: bagian hasil ukur, contoh JSON, contoh urutan giliran, glosarium singkat. Komentar seed PR #60 diperbarui. |

## Ringan (Nit)

| # | Ringkas | Saran |
| --- | --- | --- |
| 14 | zoom-out #7: `tools/ukur-muat` permanen | PROPOSE FIX: skrip tidak masuk repo; perintah dan angka di -pr.md |
| 15 | zoom-out #8 / design #7 / readiness #14: `session_code = courseRef = course_code` | PROPOSE FIX: catatan keamanan A4 diperbarui ("kode check-in harus nilai terpisah dari courseRef") |
| 16 | design #10: aktif pimpinan menekan Atasan tidak pindah; role_leader + pimpinan tanpa supervisor | PROPOSE FIX (dokumen): kasus tepi di spek A1 (gerbang kini membawa ke Beranda, bukan 403) |
| 17 | design #12: prefetch setelah isAuthenticated, telan galat | sudah: prefetch di cabang `!session.access` setelah cek publik/login, `loadRouteLocation(...).catch` |
| 18 | design #13: Andrian juga untuk `session.ts`/router | PROPOSE FIX: -pr.md |
| 19 | comprehension #8–#13, readiness #3/#4/#7/#12/#13 | PROPOSE FIX (dokumen) |
