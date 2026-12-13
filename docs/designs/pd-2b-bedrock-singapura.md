# PD-2b terjawab: AI teks dan QA malam di Bedrock Singapura

Status: spek kecil thread integrasi (23 Nov), direvisi siang itu (bagian 7). Pemilik keputusan: user, kartu di thread
infra 23 Nov 11.01 WIB, lalu pesan di thread infra 23 Nov 12.27 WIB ("ganti penuh ke 5.5", "lwt singapur").
Reviewer wajib: Andrian (`apps/api/src/config/env.js` dimuat seluruh API, kode bersama).

Sumber tunggal nilai region dan model: `docs/ewi/ai-teks.md`. Berkas lain menautkannya, kecuali contoh perintah dan
nilai variabel yang harus bisa langsung dipakai (`.env.example`, `docs/ewi/qa-malam.md`).

## 1. Konteks

PD-2b (user, 19 Nov 20.28 WIB) memilih lokasi pemrosesan AI teks dengan urutan: Jakarta `ap-southeast-3` bila model
Claude tersedia in-region, lalu Singapura `ap-southeast-1`, lalu profil lintas region `apac.`. Profil lain (`global.`,
`us.`, `eu.`, ...) ditolak saat boot kecuali `AI_ALLOW_CROSS_REGION=true`.

Thread infra mengecek akun AWS ELGOS pada 23 Nov:

- Jakarta: Claude hanya bisa dipanggil lewat profil `global.anthropic.*`. Tidak ada model in-region dan tidak ada profil `apac.`.
- Singapura: `anthropic.claude-sonnet-5` tersedia on-demand (in-region).

Jadi langkah pertama PD-2b gagal dan langkah kedua berhasil. User memilih Singapura dengan `anthropic.claude-sonnet-5`
on-demand untuk QA malam (kartu 23 Nov 11.01 WIB). Aplikasi memakai lokasi dan model yang sama, karena QA malam
harus menguji model yang dipakai produksi.

Masalahnya: bawaan `BEDROCK_REGION` di `apps/api/src/config/env.js` masih Jakarta. Dengan bawaan itu, model
in-region Singapura salah region, dan satu-satunya jalan di Jakarta (profil `global.`) ditolak tanpa
`AI_ALLOW_CROSS_REGION`. Setiap lingkungan yang lupa mengisi `BEDROCK_REGION` akan gagal.

## 2. Perubahan

| Berkas | Sebelum | Sesudah |
|---|---|---|
| `apps/api/src/config/env.js` | `BEDROCK_REGION` bawaan `ap-southeast-3` | bawaan `ap-southeast-1`; komentar mencatat hasil cek 23 Nov |
| `apps/api/tests/unit/config.test.js` | mengharapkan bawaan Jakarta | mengharapkan bawaan Singapura (`in-region:ap-southeast-1`) |
| `.env.example` | `BEDROCK_REGION=ap-southeast-3`, `BEDROCK_MODEL_ID=` | `BEDROCK_REGION=ap-southeast-1`, `BEDROCK_MODEL_ID=anthropic.claude-sonnet-5` (dipakai bila `AI_PROVIDER=bedrock`; diganti di bagian 7) |
| `docs/ewi/ai-teks.md` | PD-2b tanpa hasil, "belum bisa dicek" | hasil cek 23 Nov, bawaan baru, model terpilih |
| `docs/ewi/qa-malam.md` | contoh `<region QA>`, `<ID model atau profil apac.>` | `ap-southeast-1`, `anthropic.claude-sonnet-5`; nilai variabel repo QA malam (diganti di bagian 7) |
| `.github/workflows/qa-malam.yml` | `BEDROCK_REGION` dan `aws-region` hanya dari `vars.QA_MALAM_BEDROCK_REGION` | jatuh ke `ap-southeast-1` bila variabel repo kosong (pola `QA_MALAM_MAX_TOKENS`); variabel repo tetap menang |
| `docs/designs/b18-e2e-qa-malam.md` | PD-2b tanpa hasil | baris PD-2b mencatat hasil Singapura dan menautkan `ai-teks.md` |
| `docs/ewi/poc-dna-tna.md` | "lokasi PD-2b: Jakarta, Singapura, atau profil apac." | ditambah hasil 23 Nov (Singapura) dengan tautan ke `ai-teks.md` |

Yang tidak berubah, dengan alasan:

- `AI_ALLOWED_REGIONS` tetap `ap-southeast-3,ap-southeast-1`. PD-2b masih mengutamakan Jakarta bila suatu saat Claude
  tersedia in-region di sana, dan daftar ini hanya pagar, bukan pilihan.
- `BEDROCK_MODEL_ID` tetap wajib diisi (tanpa bawaan di kode). Model bisa berganti tanpa rilis, dan boot yang gagal
  karena model kosong lebih aman daripada diam-diam memakai model lama. Workflow QA malam juga tanpa bawaan model:
  role `elgos-qa-malam` hanya dibuat bila model QA diisi di Terraform, jadi variabel model kosong berarti job dilewati.
- Penjaga profil lintas region tidak berubah pada revisi pagi (bagian 7 mengubahnya untuk `global.`). Catatan:
  `AI_ALLOW_CROSS_REGION=true` juga melewati pemeriksaan `AI_ALLOWED_REGIONS`, bukan hanya penjaga profil.

## 3. Bukan cakupan (milik thread infra, PR #3)

`infra/` dan `deploy/` milik thread infra (aturan di `docs/ewi/ai-teks.md`). Thread integrasi tidak mengubahnya agar
tidak bentrok dengan commit PR #3 yang masih berjalan. Diserahkan ke thread infra:

- `infra/live/shared/qa-malam.tf`: bawaan `qa_bedrock_region` masih `ap-southeast-3` dan deskripsinya masih "Jakarta;
  Singapura bila Claude tidak tersedia di Jakarta" (wizard mengirim nilai eksplisit, jadi bawaan ini hanya berlaku bila
  Terraform dijalankan tanpa wizard).
- `infra/setup-akun-elgos.sh`: teks pertanyaan region QA, petunjuk "isi juga ID profil (mis. apac.anthropic...)", dan
  langkah mengaktifkan region opt-in Jakarta "agar Bedrock Jakarta bisa dicek" yang kini tidak dibutuhkan untuk AI teks.
- `deploy/vps/.env.example`: `BEDROCK_MODEL_ID` kosong dan komentar "dicek saat akun AWS ELGOS ada" (kini
  `global.anthropic.claude-sonnet-5-5`, bagian 7).
- `docs/infra/vps-etavm2.md`: paragraf region QA malam.

Thread infra menyelaraskan butir-butir ini di PR #3 head `9e5dfb5` (23 Nov), yang lalu digabung ulang ke branch integrasi.

`deploy/vps/docker-compose.yml` sudah memasang `BEDROCK_REGION: ap-southeast-1`, dan IAM aplikasi
(`infra/modules/app-crypto`) sudah mengizinkan `foundation-model/anthropic.*` di region stack (ap-southeast-1).

Diserahkan ke legal (PK-17, Fasha): `docs/ewi/ai-teks.md` mewajibkan lokasi teks dan suara yang akhirnya dipakai ditulis
di DPIA dan teks persetujuan. Teks persetujuan (`apps/web/src/content/consent.ts`, `apps/api/src/core/consent`) sekarang
tidak menyebut lokasi sama sekali. Menambah lokasi berarti versi persetujuan baru, dan semua versi masih draf yang
menunggu legal, jadi spek ini tidak mengubahnya. DPIA dan teks persetujuan perlu menulis Singapura untuk AI teks
(diganti di bagian 7: profil global, region tujuan bisa di luar Indonesia dan APAC).

## 4. Test

- Diubah, `config.test.js`: tanpa `BEDROCK_REGION`, `loadConfig` menghasilkan `region: 'ap-southeast-1'` dan
  `processing: 'in-region:ap-southeast-1'` (test produksi kini memakai model `anthropic.claude-sonnet-5`, diganti di
  bagian 7, dan memeriksa `allowCrossRegion: false`, dan test PD-2b).
- Baru: `BEDROCK_REGION=ap-southeast-3` eksplisit tetap diterima (`in-region:ap-southeast-3`).
- Baru: `BEDROCK_REGION=''` (mis. baris kosong di `.env`) jatuh ke Singapura.
- Baru: `AI_ALLOWED_REGIONS=ap-southeast-3` tanpa `BEDROCK_REGION` kini menolak boot (lihat risiko).
- Tetap: `us-east-1` ditolak, profil `us.`/`eu.` ditolak kecuali diizinkan (`global.` diizinkan sejak bagian 7).
- Gerbang penuh pada hasil gabungan.

## 5. Risiko

- Lingkungan yang sengaja memakai Jakarta tanpa mengisi `BEDROCK_REGION` akan pindah ke Singapura. Saat ini tidak ada:
  compose VPS mengisi Singapura, dev memakai `stub`, dan QA malam mengisi region dari variabel repo.
- Lingkungan yang membatasi `AI_ALLOWED_REGIONS=ap-southeast-3` tanpa mengisi `BEDROCK_REGION` kini gagal boot dengan
  pesan PD-2b. Tidak ada lingkungan seperti itu di repo; pesannya menyebut region yang diizinkan.
- Harga token Singapura untuk model ini diisi wizard ke variabel repo QA malam (bukan dari repo).

## 6. Review

Review spek oleh goldfish `egm:egm-codebase-details` (tanpa riwayat percakapan), 23 Nov. Tidak ada blocker.

| Temuan | Bobot | Triase |
|---|---|---|
| Bagian 3 bilang teks persetujuan tidak berubah, padahal `ai-teks.md` mewajibkan lokasi di teks persetujuan | Major | Diterima: diserahkan ke legal (bagian 3), tidak diubah karena butuh versi persetujuan baru |
| Bagian 4 menyebut test Jakarta eksplisit sebagai test lama | Major | Diterima: dicatat sebagai test baru |
| `docs/ewi/poc-dna-tna.md:52` belum mencatat hasil | Minor | Diterima: diperbarui |
| Penyerahan infra belum menyebut langkah opt-in Jakarta di wizard dan deskripsi variabel tf | Minor | Diterima: bagian 3 |
| `AI_ALLOW_CROSS_REGION` juga melewati daftar region | Minor | Diterima: dicatat di bagian 2, perilaku tidak diubah |
| Butir test "unit baru" mengulang butir pertama | Minor | Diterima: bagian 4 disusun ulang |
| Kasus `BEDROCK_REGION=''` dan `AI_ALLOWED_REGIONS=ap-southeast-3` tanpa region belum diuji | Minor | Diterima: dua test baru, risiko kedua dicatat |

Review diff `mattpocock-skills:code-review`, titik tetap `ab81a82` (sumbu Standards):

| Temuan | Bobot | Triase |
|---|---|---|
| Dua test di `fa83fa7` ditulis setelah hijau, jadi test karakterisasi | Judgement call | Diterima apa adanya, dicatat jujur di PR #8; perilakunya sudah ada sebelum perubahan |
| `env.js` kode bersama, spek tidak menyebut reviewer | Judgement call | Diperbaiki: baris "Reviewer wajib" |
| Nama branch bukan `feat/ewi-ELITMEN-xxx` | Judgement call | Ditolak: pekerjaan thread integrasi hanya boleh di branch integrasi; bukan tiket ELITMEN |
| Nilai region dan model tertulis di 7 berkas (Shotgun Surgery) | Judgement call | Sebagian: `ai-teks.md` jadi sumber tunggal, spek B18 dan `poc-dna-tna.md` menautkannya; `.env.example` dan `qa-malam.md` tetap memuat nilai karena harus bisa langsung disalin |
| Test produksi dan test "PD-2b terjawab" hampir sama | Judgement call | Diperbaiki: digabung jadi satu test produksi |
| Judul test PD-2b menyesatkan; judul memakai tanggal | Judgement call | Diperbaiki: judul menyebut perilaku |
| Komentar log keputusan di `env.js` akan basi | Judgement call | Diperbaiki: komentar satu baris yang menautkan spek |

Sumbu Spec:

| Temuan | Bobot | Triase |
|---|---|---|
| Alasan test `BEDROCK_REGION=''` keliru: di QA malam job dilewati atau `configure-aws-credentials` gagal lebih dulu | Diterima | Alasan di bagian 4 dan komentar test diperbaiki; test tetap untuk `.env` dengan nilai kosong |
| Region QA malam di repo sepenuhnya bergantung pada variabel repo | Diterima | `qa-malam.yml` jatuh ke `ap-southeast-1` bila kosong (bagian 2); model tetap tanpa bawaan (alasan di bagian 2) |
| Penyerahan infra belum menyebut petunjuk `apac.` di wizard | Diterima | Ditambah di bagian 3; dikerjakan thread infra di PR #3 `9e5dfb5` |
| Gerbang penuh belum terbukti | Info | Dijalankan pada hasil gabungan sebelum push |
| `qa-malam-cli.test.js` memakai Jakarta sebagai data uji dengan penyedia palsu | Info | Tidak diubah, tanpa dampak |

## 7. Revisi 23 Nov siang: Sonnet 5.5 lewat profil global dari Singapura

User mengganti model penuh ke Sonnet 5.5 (thread infra, 23 Nov 12.27 WIB: "ganti penuh ke 5.5", lalu "lwt singapur").
Di Singapura Sonnet 5.5 tidak tersedia on-demand, hanya lewat profil `global.anthropic.claude-sonnet-5-5`. Jadi
panggilan dan tagihan lewat endpoint `ap-southeast-1`, dan `BEDROCK_MODEL_ID` berisi ID profil itu. Keputusan ini
menggantikan pilihan Sonnet 5 in-region pukul 11.01 WIB.

Masalahnya: penjaga profil di `env.js` menolak semua profil selain `apac.`, jadi staging dan produksi gagal boot dengan
model terpilih kecuali `AI_ALLOW_CROSS_REGION=true`.

### Perubahan

| Berkas | Sebelum | Sesudah |
|---|---|---|
| `apps/api/src/config/env.js` | profil selain `apac.` ditolak tanpa `AI_ALLOW_CROSS_REGION` | `apac.` dan `global.` diterima (`DEFAULT_ALLOWED_PROFILES`), `global.` hanya dengan `AI_ALLOW_GLOBAL_PROFILE=true` (keputusan user 24 Nov); `us.`, `eu.`, dst. tetap ditolak; pesan galat menyebut `apac./global.` |
| `apps/api/tests/unit/config.test.js` | test produksi `anthropic.claude-sonnet-5`, `global.` di daftar yang ditolak | test produksi `global.anthropic.claude-sonnet-5-5` (`cross-region:global`, `allowCrossRegion: false`); bentuk ARN profil `global.` diterima; `global.` dengan `us-east-1` tetap ditolak |
| `.env.example` | `BEDROCK_MODEL_ID=anthropic.claude-sonnet-5` | `BEDROCK_MODEL_ID=global.anthropic.claude-sonnet-5-5`, komentar implikasi lintas region |
| `docs/ewi/ai-teks.md` | Sonnet 5 in-region | Sonnet 5.5 lewat profil global, izin IAM profil, implikasi UU PDP di "Batas yang diketahui" |
| `docs/ewi/qa-malam.md` | perintah dan variabel repo dengan Sonnet 5 | ID profil `global.anthropic.claude-sonnet-5-5` sebagai `BEDROCK_MODEL_ID` dan `QA_MALAM_BEDROCK_MODEL_ID` |
| `docs/designs/b18-e2e-qa-malam.md`, `docs/ewi/poc-dna-tna.md` | hasil "Singapura", profil `apac.` | Sonnet 5.5 lewat profil global dari Singapura; daftar profil PD-2b `apac./global.` |
| komentar `env.js` dan `bedrock-provider.js` | profil `apac.` | profil `apac./global.` (nilai model hanya di `ai-teks.md`) |

`qa-malam.yml` tidak berubah: model tetap dari variabel repo, dan wizard (PR #3) mengisi `QA_MALAM_BEDROCK_MODEL_ID`
dengan ID profil bila ada.

### Kenapa tidak memakai `AI_ALLOW_CROSS_REGION=true`

- Variabel itu juga melewati `AI_ALLOWED_REGIONS` dan menerima profil `us.`/`eu.`. Satu salah ketik region atau model
  akan lolos boot tanpa peringatan.
- Variabel itu harus dipasang di `deploy/` (milik thread infra) dan di setiap lingkungan. Bila lupa, staging atau
  produksi gagal boot pada hari rilis.
- Keputusan user (Sonnet 5.5 lewat Singapura) hanya bisa dipenuhi dengan profil `global.`, karena Sonnet 5.5 tidak
  tersedia in-region atau lewat `apac.` di Singapura. Profil lain tidak ikut dibuka. Menulisnya di kode membuat pilihan
  itu terlihat di review dan di test. Andrian bisa meminta opt-in eksplisit saat review PR #8.

**Pembaruan 24 Nov (keputusan user, review PR #8):** dipilih opt-in sempit `AI_ALLOW_GLOBAL_PROFILE=true`, bukan
`AI_ALLOW_CROSS_REGION`. Opt-in ini hanya membuka `global.` (tidak membuka `us.`/`eu.` dan tidak melonggarkan
`AI_ALLOWED_REGIONS`). Risiko "lupa variabel lalu gagal boot pada hari rilis" diterima sebagai harga pilihan sadar dan
ditekan oleh pre-flight `deploy.sh` (PR #3 `1464690`) yang menolak deploy sebelum container lama dihentikan. Prod
dengan ID `global.` baru boleh mengisi `true` setelah DPIA dan teks persetujuan diperbarui; sebelum itu prod tidak
punya model cadangan in-region untuk Sonnet 5.5 (pilihan cadangan: `anthropic.claude-sonnet-5` in-region Singapura).

Yang tetap dijaga: `BEDROCK_REGION` harus ada di `AI_ALLOWED_REGIONS` juga untuk profil `global.` (endpoint tetap
Singapura atau Jakarta), dan `processing` tercetak `cross-region:global` saat boot untuk log dan DPIA.

### Implikasi lintas region (untuk Andrian dan legal)

- Profil `global.` meneruskan prompt ke region AWS mana pun, termasuk di luar APAC. Prompt berisi jawaban wawancara
  karyawan, jadi ini transfer data pribadi lintas negara menurut UU PDP. Langkah sebelumnya (Singapura in-region) juga
  lintas negara, tetapi tujuannya satu negara yang diketahui; dengan `global.` negara tujuan tidak bisa dipastikan.
- DPIA dan teks persetujuan (PK-17, Fasha) harus menyebut "diproses Amazon Bedrock lewat profil global, region tujuan
  bisa di luar Indonesia". Teks persetujuan di repo masih draf dan tidak diubah di sini (alasan di bagian 3).
- Harga dari thread infra (Pricing API 23 Nov): profil global US$2/US$10 per juta token input/output, lebih murah dari
  Sonnet 5 in-region (US$2,20/US$11). Harga QA malam tetap dari variabel repo yang diisi wizard.
- IAM (PR #3): user aplikasi (`infra/modules/app-crypto`, statement `ModelLewatProfil`) boleh memanggil model dasar
  `anthropic.*` di region mana pun hanya lewat inference profile di akun ini dan region stack. Role QA malam
  (`infra/live/shared/qa-malam.tf`) lebih sempit: satu ID model dan satu ARN profil persis.

### Test

- Merah dulu (commit `1b9102d`): test produksi dengan `global.anthropic.claude-sonnet-5-5` gagal dengan pesan penjaga
  profil. Hijau di commit berikutnya.
- Baru: bentuk ARN `inference-profile/global.` diterima; `global.` dengan `BEDROCK_REGION=us-east-1` tetap ditolak.
- Diubah: daftar yang ditolak kini hanya `us.` dan ARN `eu.`; jalan keluar `AI_ALLOW_CROSS_REGION` diuji dengan `us.`.
- Setelah review (test karakterisasi, perilakunya sudah ada di `1d77cab`): pesan galat menyebut `apac./global.`;
  `GLOBAL.` huruf besar diterima sebagai `cross-region:global`; test `global.` + `us-east-1` hanya menerima galat region.

### Risiko

- ARN profil tidak diperiksa region-nya: `arn:aws:bedrock:us-east-1:...:inference-profile/global.x` lolos boot bila
  `BEDROCK_REGION` diizinkan. Endpoint tetap `BEDROCK_REGION` dan IAM aplikasi membatasi profil ke region stack, jadi
  risikonya kecil; perilaku ini sudah ada untuk `apac.` sebelum revisi.
- ~~Lingkungan yang memakai profil `global.` tanpa sadar kini boot tanpa peringatan.~~ Ditutup 24 Nov: `global.` wajib `AI_ALLOW_GLOBAL_PROFILE=true`. Lokasi pemrosesan tetap tercetak
  saat boot (`server.js`).
- Urutan rollout: `BEDROCK_MODEL_ID=global...` hanya boot pada kode yang memuat `1d77cab`. QA malam menguji `dev`,
  jadi variabel repo `QA_MALAM_BEDROCK_MODEL_ID=global...` baru berguna setelah PR #8 masuk `dev`; sebelum itu
  `loadConfig` gagal (kode 2). Staging dan produksi di etavm2 baru boleh memakai ID global setelah image dengan
  `1d77cab` terpasang (diserahkan ke thread infra).
- Model yang tersedia lewat profil bisa berubah tanpa rilis. Uji asap `ai-smoke.js` (`docs/ewi/ai-teks.md` langkah 3)
  perlu dijalankan dengan ID profil sebelum QA malam pertama.

### Review

Review spek oleh goldfish `egm:egm-codebase-details` (tanpa riwayat percakapan), 23 Nov. Tidak ada blocker.

| Temuan | Bobot | Triase |
|---|---|---|
| Urutan rollout tidak tertulis: ID global gagal boot pada `dev` sebelum PR #8 dan pada image lama di etavm2 | Major | Diterima: risiko di atas dan langkah 4 `qa-malam.md`; etavm2 diserahkan ke thread infra |
| Prosedur lokasi `ai-teks.md` berhenti di Sonnet 5 in-region, tanpa langkah `global.` | Minor | Diterima: langkah 2d |
| Sel komentar `bedrock-provider.js` di tabel tidak cocok dengan isi komentar | Minor | Diterima: baris tabel dipisah |
| Role QA malam digambarkan sama longgar dengan user aplikasi | Minor | Diterima: dijelaskan terpisah |
| Pesan galat `apac./global.` dan `GLOBAL.` huruf besar belum diuji; log boot belum diuji | Minor | Sebagian: dua test karakterisasi ditambah; log boot tidak diuji (satu baris `console.log`) |
| Tag sisa `</content>` sebelum bagian 7 | Minor | Diterima: dihapus |
| Baris lama bagian 3 dan 4 basi tanpa penanda; dua butir setelah paragraf penutup | Minor | Diterima: penanda "diganti di bagian 7" dan butir dipindah ke daftar |
| `poc-dna-tna.md:52` masih menyebut hanya `apac.` | Minor | Diterima |
| `ModelLewatProfil` tanpa syarat `aws:SourceIp`, padahal header modul menyebut semua izin hanya dari IP etavm2 | Minor | Diserahkan ke thread infra |

Review diff `mattpocock-skills:code-review`, titik tetap `a8e48b6`, sumbu Standards:

| Temuan | Bobot | Triase |
|---|---|---|
| `env.js` kode bersama, reviewer Andrian harus disebut di PR | Judgement call | Diterima: dicatat di PR #8 |
| Nama branch bukan `feat/ewi-ELITMEN-xxx` | Judgement call | Ditolak: pekerjaan thread integrasi hanya di branch integrasi; bukan tiket ELITMEN |
| `ALLOWED_PROFILES` tidak menyebut "tanpa flag"; `allowCrossRegion: false` untuk model lintas region membingungkan | Judgement call | Sebagian: diganti `DEFAULT_ALLOWED_PROFILES` dengan komentar; nama `AI_ALLOW_CROSS_REGION` tetap (variabel lingkungan yang sudah ada) |
| Profil dari `BEDROCK_MODEL_ID` dihitung dua kali; pesan galat mengulang daftar | Judgement call | Diperbaiki: dihitung sekali, pesan dibangun dari daftar |
| Daftar profil di regex dan di `DEFAULT_ALLOWED_PROFILES` (Primitive Obsession) | Judgement call | Ditolak: dua daftar kecil, tabel profil berlebihan |
| Hasil model diulang di komentar kode dan dokumen lain (Shotgun Surgery) | Judgement call | Sebagian: komentar `env.js` kini menautkan spek tanpa nama model; dokumen lain tetap menyebut hasil singkat dan menautkan `ai-teks.md` |
| Tag sisa `</content>` | Judgement call | Diperbaiki |

Sumbu Spec:

| Temuan | Bobot | Triase |
|---|---|---|
| Bagian 3 masih meminta legal menulis Singapura tanpa penunjuk ke bagian 7 | Minor | Diterima |
| Prosedur uji asap tidak mencapai konfigurasi terpilih | Minor | Diterima: langkah 2d |
| Mekanisme berbeda dari "lewat `AI_ALLOW_CROSS_REGION` atau serupa"; alasan "user hanya menyebut `global.`" berlebihan | Judgement call | Alasan diperbaiki (5.5 di Singapura hanya lewat `global.`); mekanisme tetap. ✅ 24 Nov: user memilih opt-in eksplisit per lingkungan (`AI_ALLOW_GLOBAL_PROFILE=true`) |
| Region di ARN profil tidak diperiksa | Judgement call | Dicatat di risiko; tidak diubah (perilaku lama untuk `apac.`, IAM membatasi) |
| Test `global.` + `us-east-1` bisa lulus karena alasan salah | Judgement call | Diperbaiki: hanya galat region yang diterima |

## Tambahan 30 Nov: application inference profile bertag dan kunci Bedrock terpisah

Keputusan user 30 Nov 11.41 WIB (thread infra): AI prod sementara memakai Claude di akun AWS management sampai kasus AWS Support akun ELGOS selesai; KMS dan SES tetap di akun ELGOS. Biaya dialokasikan ke ELGOS lewat application inference profile bertag (Project=ELGOS, Environment=<env>) yang disalin dari `global.anthropic.claude-sonnet-5-5`.

- `BEDROCK_MODEL_ID` boleh berupa ARN `arn:aws:bedrock:<region>:<akun 12 digit>:application-inference-profile/<id>`. ARN tidak memuat awalan `global.`/`apac.`, jadi operator wajib menyatakan cakupan profil sumber di `BEDROCK_PROFILE_SCOPE` (`global` | `apac` | `in-region`). Aturan bagian 7 berlaku pada nilai itu: `global` wajib `AI_ALLOW_GLOBAL_PROFILE=true`; region di ARN wajib sama dengan `BEDROCK_REGION`.
- ARN yang menyebut `application-inference-profile` tetapi tidak sesuai pola ditolak saat boot (gagal tertutup). `BEDROCK_PROFILE_SCOPE` untuk ID model biasa juga ditolak.
- Risiko diterima: cakupan dinyatakan operator dan tidak diverifikasi ke AWS (`GetInferenceProfile`) saat boot. Untuk DPIA, profil prod yang dipakai harus dicatat bersama profil sumbernya di runbook infra.
- ARN memuat ID akun management. ID akun bukan rahasia, tetapi ikut tampil di log boot, catatan pemakaian, pesan galat AI, dan tampilan model AI untuk peran yang sudah bisa melihat nama model. Diterima untuk POC; samarkan bila nanti dianggap sensitif.
- `BEDROCK_ACCESS_KEY_ID` + `BEDROCK_SECRET_ACCESS_KEY` (berpasangan, opsional) hanya dipasang di klien BedrockRuntime. Kosong = rantai kredensial bawaan SDK. Kunci harus milik IAM user permanen (tanpa `sessionToken`); kebijakannya perlu izin invoke pada ARN profil aplikasi dan pada profil/model sumber.
