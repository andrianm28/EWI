# Suite regresi ELGOS (gerbang staging dan prod)

Keputusan user 10 Des 2026: suite regresi otomatis penuh adalah gerbang wajib untuk staging dan prod, dan prod
juga butuh gerbang UAT. Suite ini berasal dari master UAT 25 Nov (110 kasus, semua peran) dan diperbaiki di
regresi 8 Des (ID sesi dinamis, selektor terbaru).

| Berkas | Isi |
| --- | --- |
| `kasus.mjs` | 110 kasus (smoke per peran, HR, Atasan, Karyawan, Admin Organisasi, Admin Platform, Pimpinan, keamanan/privasi, validasi, EliteMentor lewat LTI) + kasus dari `kasus-tna.mjs` |
| `kasus-uat-11des.mjs` | UAT-1a..8b: 8 fungsi UAT 11 Des berurutan dari DB kosong (tenant `uat`, `apps/api/scripts/seed-uat-kosong.js`); semua data masuk lewat layar impor dengan berkas dari `berkas-uat/bangun.mjs`, termasuk jebakan yang ditemukan di staging 10 Des (`docs/designs/uat-11des-temuan.md`) |
| `berkas-uat/bangun.mjs` | berkas impor sintetis UAT (jenjang, kamus per jabatan, katalog berkolom LMS, karyawan, hasil DNA, kinerja OKR/KPI/SLA, status lulus); dibuat ulang tiap run di folder sementara |
| `kasus-tna.mjs` | TNA-01..06: angka papan gap Training Needs di layar terhadap data acuan plus lag per tahap dan Curriculum Mismatch B5b (tenant `acuan`, flag `tna.stage_lag` hanya di tenant itu, `docs/designs/uji-tna-brd.md`) |
| `uat-penuh.mjs` | runner Playwright, satu konteks + video per kasus; kode keluar 1 bila ada kasus tidak PASS |
| `nfr.mjs` | NFR-01 lebar ponsel 390 px, NFR-02 waktu muat < 3 dtk, NFR-03 nama aksesibel |
| `token.mjs` | JWT akun seed lewat alur link email sungguhan (token dibaca dari log API, `MAIL_PROVIDER=log`); tiap akun memakai alamat bayangan sendiri (`X-Forwarded-For`, `TRUST_PROXY=loopback` di stack sementara) karena batas link masuk 10 per IP per 15 menit |
| `jalankan.sh` | stack sementara: migrasi, `seed:dev`, `seed:lti-demo`, `seed-regresi-tna.js` (tenant acuan), `seed-uat-kosong.js` (tenant uat kosong), simulator EliteMentor (dua client LTI lewat `EXTRA_CLIENTS`), API, web build produksi, lalu suite + NFR |
| `cek-lingkungan.mjs` | cek baca-saja setelah deploy ke staging/prod (GET publik, tanpa login) |
| `gerbang-sha.sh` | syarat SHA: `staging` (lulus `ci / regresi`) untuk Run workflow dengan image_tag, `prod` (+ deploy staging + cek baca-saja) |

## Di mana suite dijalankan

Staging dan prod berisi data asli, jadi 110 kasus (yang menulis data dan meminta link email) **tidak** dijalankan
di sana. Suite jalan di stack sementara yang dibangun dari SHA yang sama (job `regresi` di `ci.yml`), lalu staging
hanya diperiksa baca-saja (`cek-lingkungan` di `deploy.yml`, juga setelah deploy prod). Dipilih user 10 Des: suite berjalan di salinan stack dari SHA yang sama, bukan di staging.

Gerbang memeriksa SHA, belum digest image (tindak lanjut: deploy per digest). Gerbang UAT bertumpu pada penyetuju environment `prod` (Settings > Environments, di luar repo); dokumen bukti UAT wajib menyebut SHA.

| Gerbang | Syarat | Tempat |
| --- | --- | --- |
| PR ke main | `api`, `web`, `e2e`, `infra`, `regresi` hijau (PR lain menjalankan `regresi` bila diberi label `regresi`) | `ci.yml` |
| Staging | CI penuh termasuk `ci / regresi` lulus untuk SHA, lalu `cek-lingkungan` | `deploy.yml` (push ke main) |
| Prod | `gerbang-sha.sh prod` (run staging SHA yang sama lulus) + `uat_bukti` + penyetuju environment `prod` | `deploy.yml` (Run workflow) |

## Menjalankan lokal

```bash
createdb elgos_regresi        # nama wajib berakhiran _regresi
DATABASE_URL=postgres://<user>:<sandi>@localhost:5432/elgos_regresi OUT=/tmp/regresi tests/regresi/jalankan.sh
# sebagian kasus saja, pada stack yang sudah jalan:
node tests/regresi/uat-penuh.mjs http://localhost:4180 /tmp/regresi/tokens.json /tmp/regresi HR-16 SEC-
```

Butuh Node 24, `npm ci`, dan chromium Playwright (`npx playwright install chromium` di `apps/web`).
Kasus UAT-xx saling bergantung: jalankan berurutan dari UAT-1a pada DB baru (`node uat-penuh.mjs ... UAT-`).
Kasus baru: tambahkan ke `kasus.mjs` (atau modul kasus yang diimpor `kasus.mjs`, mis. `kasus-tna.mjs`) dengan `id` unik; runner menolak run penuh yang tidak menjalankan semua kasus.
