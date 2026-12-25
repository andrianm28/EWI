# RV-1.4 · Persetujuan dari satu sumber · PR 2: empat layar membaca teks dari katalog

Status: draf untuk review egm. Lanjutan dari [spek PR 1](rv-1-4-persetujuan.md), yang membangun katalog teks persetujuan (data dan API). Istilah mengikuti `CONTEXT.md`, bagian "Privasi karyawan", dan spek PR 1 bagian 3.1.

Base: branch `claude/project-thread-cpsnet` (PR #102). PR ini dibuka sebagai draf di atasnya.

Kode rujukan: `P0-2`, `B-1`, dan sejenisnya adalah nomor temuan di review independen 24 Des; `RV-x.y` nomor paket di rencana perbaikan. `[⚠️ BELUM TERVERIFIKASI]` menandai asumsi yang belum dikonfirmasi, `[⏳ DITERIMA]` kekurangan yang sengaja diterima.

## 0. Ringkasan

| Sebelum | Sesudah |
| --- | --- |
| Empat layar menampilkan teks yang ditulis di berkas Vue dan mengirim kode versi dari konstanta web | Server menyebut kode teks yang berlaku, layar mengambil teksnya dari katalog dan mengirim kode itu saat karyawan setuju |
| Kalimat lokasi AI selalu "di Singapura" | Kalimat lokasi AI mengikuti pengaturan AI server. Tanpa kalimat yang cocok, wawancara jenis itu tertutup |
| Satu kode mewakili beberapa varian teks | Satu kode berarti tepat satu teks. Nama kompetensi, jumlah pertanyaan, dan sejenisnya ditampilkan aplikasi di luar teks |
| Wawancara ukur dampak memakai kode wawancara biasa | Punya jenis sendiri, `tna-dampak` |
| Log audit mencatat kode versi | Log audit mencatat kode teks dan `textHash`-nya |

Delapan teks awal dipasang lewat migrasi data dengan status `draft`. Teks final dari legal dipasang lewat API di RV-2.3, tanpa ubah kode. Tampilan layar tidak berubah selain isi teks.

## 1. Masalah

PR 1 menyediakan katalog, tetapi belum ada alur yang memakainya (spek PR 1 bagian 1):

1. `PersetujuanTna.vue`, `InterviewSession.vue` (Core Competencies), `DnaInterviewSession.vue`, dan `ReinterviewSession.vue` menulis lokasi AI sebagai kalimat tetap. `config.ai.processing` di server bisa berbeda (P0-2, B-1, C-1, F-01, H-01, LEG-2, DK-6).
2. Kode versi ada di `apps/web/src/content/consent.ts` dan `apps/api/src/core/consent/index.js`, terpisah dari teksnya. Tiga layar mengirim konstanta web, bukan kode dari server (P1-23, B-7).
3. `topikPersetujuan` di `b6-iv/topik.ts` menyusun empat varian kalimat tujuan untuk satu kode (CR-SP3), dan sesi ukur dampak memakai kode yang sama dengan wawancara biasa (CR-ST3).
4. Beberapa kalimat fakta tidak lagi sama dengan yang dilakukan aplikasi, misalnya siapa yang melihat ringkasan (OC-1.4).

## 2. Tujuan dan bukan tujuan

Tujuan:

- Empat layar mengambil teks lewat `GET /api/consent-texts/:code`, dengan kode dari server.
- Kode yang diterima server hanya kode yang berlaku untuk jenis wawancara itu di server ini, dengan jawaban yang sama di semua modul.
- Persetujuan suara memakai katalog yang sama, dan tidak lagi butuh perubahan kode saat lokasi suara berganti.
- Wawancara tetap bisa dibuka segera setelah deploy, tanpa langkah pasang.

Bukan tujuan: meminta setuju ulang untuk sesi yang sudah berjalan dan tabel klaim (PR 3); verifikasi tindakan Improvement Needs dan Asisten ELGOS (RV-3.26); hash di baris persetujuan (RV-3.12); teks final (RV-2.3); layar untuk memasang teks.

## 3. Rancangan

### 3.1 Jenis persetujuan

`KINDS` di `core/consent-texts/document.js` mendapat delapan jenis. Dua jenis latihan tetap ada dan diberi tanda `practice: true`.

| Jenis | Dipakai saat | Saluran |
| --- | --- | --- |
| `tna` | Wawancara akar masalah Training Needs | `text` |
| `tna-dampak` | Wawancara ulang setelah tindakan perbaikan selesai (`isImpactLabel(focusLabel)`) | `text` |
| `tna-suara` | Menjawab salah satu dari dua wawancara di atas dengan suara | `voice` |
| `cca-pimpinan`, `cca-karyawan` | Wawancara Core Competencies, menurut `tier` penugasan | `text` |
| `dna-validasi`, `dna-posisi` | Wawancara Developmental Needs, menurut `tier` penugasan | `text` |
| `lim` | Wawancara ulang hasil pelatihan | `text` |

Sesi `/api/dna/sessions` dari masa POC tidak punya jenis, sehingga tetap tertutup seperti sekarang. Verifikasi tindakan perbaikan tetap memakai konstanta `ina` di `core/consent` sampai RV-3.26.

### 3.2 Satu kode satu teks: fakta sesi di luar teks

Teks di katalog tidak punya isian. Fakta yang berbeda tiap sesi ditampilkan aplikasi tepat di bawah judul, sebelum isi teks:

| Layar | Kalimat yang ditampilkan aplikasi |
| --- | --- |
| Training Needs | Topik sesuai jenis gap, kalimat yang sama dengan sekarang: `Asisten AI akan membahas kompetensi "Analisis insiden" dan pekerjaan Anda yang terkait.` Untuk target kerja dan ukur dampak, kalimatnya sendiri-sendiri |
| Core Competencies | `Asisten AI mengajukan 4 pertanyaan, sekitar 15 menit.` |
| Developmental Needs | `Jabatan: Service Desk. Asisten AI mengajukan 4 pertanyaan, sekitar 15 menit.` Bila kamusnya hanya dibahas sebagian: `60 dari 72 modul di kamus jabatan ini dibahas.` |
| Wawancara ulang hasil pelatihan | `Asisten AI mengajukan 5 pertanyaan tentang Analisis insiden, Eskalasi.` |

Dengan begitu yang di-hash sama persis dengan teks yang dibaca, dan tidak ada nilai isian yang harus ikut dicatat. Kalimat tujuan di teks `tna` menjadi umum ("memahami apa yang menghambat pekerjaan Anda"). Keputusan user 15 Des tetap berlaku: langkah persetujuan menyebut topik sesuai jenis gap, sekarang lewat kalimat aplikasi di bawah judul.

### 3.3 Katalog: kode yang berlaku dan persetujuannya

Tiga fungsi baru di `createConsentTextCatalog`:

```
current(kind)       -> { code, textHash } | null     // null: jenis tidak dikenal, belum punya versi, salurannya mati, atau tidak ada kalimat yang cocok
agree(kind, sent)   -> { code, textHash }            // melempar bila `sent` bukan kode yang berlaku
closedKinds()       -> [{ kind, status, serverScope }]   // jenis selain latihan yang `no_version` atau `no_matching_location` (3.9)
```

Penolakan `agree`, sama untuk semua modul:

| Keadaan | Jawaban |
| --- | --- |
| Tidak ada teks yang berlaku | 409 `CONSENT_TEXT_PENDING` "Teks persetujuan untuk wawancara ini belum terbit" |
| Kode tidak dikirim | 400 `BAD_REQUEST` "consentVersion wajib diisi (versi berlaku: tna-v1.1)" |
| Kode lain, termasuk semua kode lama | 409 `CONSENT_VERSION_OUTDATED` "Teks persetujuan sudah berubah. Baca dan setujui versi tna-v1.1. Bila teksnya belum berganti, muat ulang halaman." |

Untuk jenis bersaluran `voice`, pesannya memakai "Teks persetujuan suara" dan `voiceConsentVersion`.

### 3.4 Perubahan di empat modul

| Modul | Jawaban sesi | `POST …/consent` |
| --- | --- | --- |
| `modules/interviews` (Training Needs) | `consentCode`, `voiceConsentCode` | `agree`, lalu simpan |
| `modules/cca/interview.js` | `consentCode` | `agree` (sebelumnya 400 `CONSENT_VERSION_INVALID`) |
| `modules/dna/interview.js` | `consentCode` | sama |
| `modules/lim/reinterview.js` | `consentCode` | sama |

- **Nama field diganti** dari `consentVersionRequired` dan `voiceConsentVersionRequired`. Halaman Training Needs versi lama mengirim ulang kode apa pun yang disebut server di field lama itu. Bila namanya tetap, tab yang terbuka sejak sebelum deploy bisa menyetujui kode baru sambil menampilkan teks lama. Dengan nama baru, halaman lama hanya bisa mengirim kode lama dan ditolak sampai dimuat ulang.
- Badan permintaan (`consentVersion`, `voiceConsentVersion`) dan kolom basis datanya tidak berubah. Kode baru paling panjang 22 karakter, kolomnya `varchar(64)`.
- Log audit organisasi untuk tiap persetujuan mendapat `textHash` di samping kodenya.
- `modules/my` berhenti mengirim `consentVersionRequired` di daftar undangan. Tidak ada layar yang membacanya.
- `core/consent/index.js` tersisa `ina` dan `isAcceptedConsentVersion`. `apps/web/src/content/consent.ts` dihapus.
- `createApp` meneruskan katalog lewat `deps.consentTexts` ke modul, dan `app.locals.consentTexts` untuk `server.js`.

### 3.5 Suara

- Suara ditawarkan (`voiceAvailable`) hanya bila penyedianya ada, flag `voice.realtime` menyala, dan `tna-suara` punya teks yang berlaku.
- Persetujuan suara sebuah sesi sah bila kodenya sama dengan kode `tna-suara` yang berlaku (`hasVoiceConsent` di jawaban sesi). Ini diperiksa saat meminta tiket, saat gateway menerima sambungan, dan saat pindah ke mode suara.
- **Percakapan yang sedang berlangsung tidak terputus oleh versi baru.** Pemeriksaan berkala tiap 30 detik di gateway tidak memeriksa kode teks. Versi baru berlaku pada sambungan berikutnya.
- Sesi suara dengan kode lama `tna-voice-consent-id-v0.3` tidak bisa menyambung suara lagi dan dilanjutkan dengan mengetik, seperti saat v0.2 dicabut. Setuju ulang untuk sesi yang berjalan ada di PR 3.
- Pemeriksaan saat boot di `config/env.js` yang membandingkan `VOICE_LOCATION` dengan konstanta dihapus bersama konstantanya. Lokasi tanpa kalimat di katalog membuat suara tidak ditawarkan, bukan aplikasi gagal menyala (ADR 0006). Aturan lain untuk `VOICE_LOCATION` tetap.

### 3.6 Teks awal lewat migrasi data

Migrasi `20261225010410-consent-text-drafts.js` memasang versi 1 untuk kedelapan jenis, supaya wawancara tidak tertutup setelah deploy.

- Dokumennya delapan berkas JSON di folder `apps/api/migrations/20261225010410-consent-text-drafts/`, dalam bentuk yang sama dengan yang diterima API (spek PR 1 bagian 3.2). Berkas ini juga menjadi contoh untuk versi berikutnya. `sequelize-cli` hanya menjalankan berkas `.js` di tingkat teratas folder migrasi, dan image API memuat seluruh foldernya.
- `up` mengubah tiap dokumen ke bentuk kanonik, mencocokkan hash-nya dengan nilai tetap di migrasi, lalu `INSERT` biasa. Hash yang berbeda menggagalkan migrasi, sehingga berkas yang diubah setelah rilis ketahuan. Fungsi kanoniknya salinan beku di migrasi, supaya migrasi tidak bergantung pada kode aplikasi yang bisa berubah.
- `down` menghapus tepat kedelapan baris itu, dalam satu transaksi dengan mode pemeliharaan (`SET LOCAL ewi.audit_maintenance = 'on'`).
- `db/undo-guard.js` menolak `down` bila ada versi jenis sungguhan yang dipasang lewat API (`sequence > 1`), atau ada persetujuan yang kodenya menunjuk versi di katalog: `consent_version` dan `voice_consent_version` di `lna_interview_sessions`, serta `consent_version` di `cca_assignments`, `dna_assignments`, dan `lim_reinterviews`.
- Versi 1 tidak punya baris di log audit platform. Log itu mencatat tindakan akun Admin Platform, sedangkan versi 1 datang bersama rilis. `publishedAt` di ringkasan katalog tetap menunjukkan waktunya. Ini ditulis di `docs/ewi/teks-persetujuan.md`.

### 3.7 Isi teks awal

Semua berstatus `draft`: disusun tim produk, menunggu legal. Setiap kalimat fakta sudah dicocokkan dengan kode. Pernyataan di samping kotak centang tidak berubah. Yang berbeda dari teks di layar sekarang:

| Sekarang | Di teks awal | Alasan |
| --- | --- | --- |
| "…di Singapura" di empat layar | Kalimat lokasi AI menurut cakupan server, tabel di bawah | P0-2, B-1, C-1, F-01, H-01, LEG-2, DK-6 |
| Tujuan menyebut nama kompetensi atau target | Tujuan umum | 3.2 |
| "Anda bercakap lewat teks" | "Anda bercakap" | Teks yang sama dibaca karyawan yang memilih suara |
| "AI menyusun ringkasan, temuan, dan rekomendasi" | "AI menyusun temuan dari jawaban Anda" | Wawancara menghasilkan temuan. Rekomendasi course dan tindakan dibuat di langkah lain |
| "Atasan langsung dan HR: ringkasan dan temuan" | HR dan atasan ditulis terpisah | Yang dilihat keduanya berbeda: atasan hanya temuan yang sudah ditinjau HR |
| (tidak ada) | "Penanggung jawab tindakan perbaikan: tindakan yang dibuat HR dari temuan itu" | Penanggung jawabnya bisa orang lain di organisasi |
| "Tim teknis ETA: …, dan setiap akses tercatat" | "Tim teknis ETA: hanya untuk memperbaiki masalah teknis" | Kalimat tentang pencatatan masuk bersama RV-2.8 |
| "…dengan menghubungi HR" | "…lewat Data saya di halaman Hasil saya atau dengan menghubungi HR" | Tempatnya sudah ada di aplikasi |
| `lim`: "hanya angka gabungan tim" | "angka rata-rata tim, bukan percakapan atau alasan skor Anda" | Disamakan dengan yang tampil di layar atasan |
| Suara: "bukan oleh Claude di Singapura seperti wawancara ketik" | Dihapus | Teks suara tidak menyebut lokasi wawancara ketik (spek PR 1 bagian 3.3 butir 7) |

Lama penyimpanan, batas waktu jawaban HR, dan alamat kontak tidak ditulis, karena itu keputusan legal dan HR (RV-2.3).

Kalimat lokasi AI untuk jenis `text`, dengan awalan "Percakapan Anda diproses oleh model AI Claude melalui Amazon Web Services":

| Cakupan | Lanjutannya |
| --- | --- |
| `in-region:ap-southeast-1` | " di Singapura." |
| `in-region:ap-southeast-3` | " di Jakarta, Indonesia." |
| `cross-region:apac` | ". Pemrosesannya bisa terjadi di pusat data AWS di negara lain di Asia Pasifik." |
| `cross-region:global` | ". Pemrosesannya bisa terjadi di pusat data AWS di negara lain, termasuk Amerika Serikat dan Eropa." |

Keempatnya adalah semua cakupan yang diterima `loadAiConfig` dengan `AI_ALLOWED_REGIONS` bawaan dan tanpa `AI_ALLOW_CROSS_REGION`. Kalimat untuk profil global berasal dari draf legal. Bagian "Permintaan dikirim lewat Singapura" di draf itu tidak dibawa, karena cakupan `cross-region:global` tidak memuat region asal, sehingga kalimatnya bisa salah di server yang memakai Jakarta.

Untuk `tna-suara` ada empat cakupan: `asia-south1,us-central1` (bawaan), `asia-south1`, `us-central1`, dan `us-central1,asia-south1`. Itu semua susunan yang diizinkan kode sekarang.

### 3.8 Layar

Komponen baru `apps/web/src/components/TeksPersetujuan.vue` dipakai keempat layar, dan dipakai dua kali di `PersetujuanTna.vue` (teks utama dan teks suara).

- **Props:** `code` (string atau `null`), `id` kotak centang, `titleClass` untuk judul. `v-model` adalah centangnya. Atribut lain, misalnya `data-testid` dan `aria-describedby`, diteruskan ke kotak centang.
- **Slot:** `facts` tepat setelah judul (3.2), dan slot bawaan setelah kotak centang untuk tombol dan "Cara menjawab".
- **Urutan tampil:** judul (`h2`), fakta sesi, isi teks (subjudul `h3`, paragraf, daftar), kotak centang dengan pernyataannya, slot bawaan, lalu kode teks dengan huruf kecil. Sama dengan susunan sekarang.
- **Isi teks dirender sebagai teks biasa**, tanpa `v-html`. `**tebal**` menjadi `<strong>`.
- **Kode berganti** (server menjawab 409, lalu layar memuat ulang sesi): centang dihapus dan teks baru diambil. Jawaban yang datang terlambat untuk kode sebelumnya diabaikan.

| Keadaan | Yang tampil |
| --- | --- |
| Memuat | "Memuat…" (`role="status"`) |
| `code` kosong | "Teks persetujuan untuk wawancara ini belum terbit. Hubungi HR." Tanpa kotak centang dan tanpa tombol mulai |
| Gagal memuat | "Teks persetujuan tidak bisa dimuat." dan tombol "Coba lagi" |
| Termuat | Urutan di atas |

Kotak centang dan tombol hanya ada bila teksnya tampil. Id dan `data-testid` yang dipakai test dan panduan UAT tidak berubah: `iv-consent`, `iv-voice-consent`, `cc-consent`, `dn-consent`, `wu-consent`, `consent-check`, `voice-consent-check`.

### 3.9 Log galat saat boot

Setelah aplikasi dirakit, `server.js` memanggil `checkConsentTexts(app.locals.consentTexts)` tanpa menunggunya. Tiap jenis dari `closedKinds()` dicatat dengan `console.error`, satu baris per jenis:

```
Teks persetujuan tna: tidak ada kalimat lokasi untuk pengaturan AI server ini (cross-region:eu). Wawancaranya tertutup sampai teksnya dipasang (docs/ewi/teks-persetujuan.md).
```

Aplikasi tetap menyala, karena memasang teksnya butuh API yang hidup.

### 3.10 Flag

**Pengecualian flag** (CLAUDE.md aturan 3, alasan yang sama dengan spek PR 1 bagian 3.8). Tidak ada flag baru: flag yang mati akan mengembalikan kalimat lokasi yang salah. Persetujuan Andrian adalah syarat gabung. Mengembalikan perilaku lama berarti mengembalikan PR ini.

## 4. Alternatif yang ditimbang

1. **Isian di dalam teks** (`{kompetensi}`, garis besar di spek PR 1 bagian 9). Kalimat tujuan bisa menyebut nama kompetensi. Ditolak karena satu kode lalu mewakili banyak teks: nilai isian harus ikut disimpan sebagai bukti, daftar isian per jenis harus dijaga di kode dan di dokumen legal, dan nama dari data tenant masuk ke tengah kalimat yang disahkan legal. Fakta sesi di luar teks memberi informasi yang sama.
2. **Jenis per topik** (`tna-kompetensi`, `tna-target`). Tanpa isian, isinya sama persis dengan `tna`. Ditolak.
3. **Teks dikirim di dalam jawaban sesi**, tanpa permintaan kedua. Menghapus keadaan memuat di layar. Ditolak karena empat modul harus menyusun teks di jawaban masing-masing, dan rute baca tetap perlu untuk layar lain (RV-3.26) serta untuk membaca teks yang pernah disetujui.
4. **Versi 1 dipasang lewat API setelah deploy.** Tidak ada migrasi data. Ditolak karena wawancara tertutup di antara deploy dan pemasangan, juga di tiap stack uji dan CI.
5. **Teks bawaan di kode bila katalog kosong.** Ditolak karena teks kembali punya dua sumber.
6. **Kolom `source`** untuk membedakan versi dari migrasi dan dari API (garis besar PR 1). Tidak diperlukan: versi 1 jenis sungguhan selalu dari migrasi, karena API menolak nomor yang sudah dipakai.
7. **Cara memasang kembali versi lama sebagai riwayat** setelah basis data dipulihkan. Tidak diperlukan: teks dan persetujuan yang menunjuknya ada di basis data yang sama, jadi backup lama kehilangan keduanya sekaligus. Buktinya tetap di arsip dokumen legal.

## 5. Asumsi

- AWS Bedrock tidak memakai masukan dan keluaran untuk melatih model ([AWS re:Post](https://repost.aws/knowledge-center/amazon-bedrock-model-data-use)), dan Google Cloud tidak memakai data pelanggan untuk melatih model tanpa izin ([Google Cloud](https://cloud.google.com/security/compliance/ai-trust-and-transparency)). AWS bisa menyimpan masukan dan keluaran sampai 30 hari untuk deteksi penyalahgunaan ([dokumentasi Bedrock](https://docs.aws.amazon.com/bedrock/latest/userguide/data-retention.html)), jadi teks awal tidak menulis bahwa AWS tidak menyimpannya. Catatan ini diteruskan ke legal di RV-2.3.
- `[⚠️ BELUM TERVERIFIKASI]` Pengaturan AI tiap server (RV-0.7). Kode membacanya dari konfigurasi. Staging dan produksi yang memakai cakupan di 3.7 langsung punya teks yang berlaku setelah migrasi.
- `[⏳ DITERIMA]` Sesi yang sudah disetujui dengan kode lama berjalan terus sampai PR 3.
- `[⏳ DITERIMA]` Kalimat "tidak berdampak pada penilaian atau status kerja Anda", "tidak dipakai untuk sanksi", dan "hanya untuk memperbaiki masalah teknis" adalah janji organisasi, bukan perilaku aplikasi. PR 3 memasangkannya dengan prosedur tertulis di tabel klaim.

## 6. Test

Tempat pengujian: API lewat HTTP di Postgres, berkas teks awal lewat fungsi murni `document.js`, dan layar lewat Playwright dengan API tiruan.

Test pertama membuktikan temuan dan merah di base PR ini: kode yang disebut sesi tidak ada di katalog (404), dan tidak ada tempat untuk membandingkan kalimat lokasinya dengan pengaturan server.

### 6.1 API, unit

- `consent-text-drafts.test.js` (baru): untuk tiap berkas teks awal, `prepare()` menghasilkan hash yang sama dengan nilai tetap di migrasi dan `locationWarnings` kosong. Tiap jenis selain latihan punya tepat satu teks awal, dan bersama-sama memuat kalimat untuk semua cakupan di 3.7.
- `consent-text-document.test.js`: daftar jenis di pesan galat; kode lama tetap `null` di `parseCode`, ditulis sebagai nilai tetap.
- `voice-config.test.js`: `gemini-vertex` dengan lokasi di luar katalog tidak lagi gagal boot; aturan lain tetap.
- `consent-versi.test.js` dan bagian persetujuan di `voice-prompt.test.js` dihapus bersama konstantanya.

### 6.2 API, integrasi · `persetujuan-dari-katalog.test.js` (baru)

Server dengan pengaturan berbeda dirakit dari variabel lingkungan yang sebenarnya, seperti di `consent-texts.test.js`. Tidak ada versi jenis sungguhan yang dipasang, karena suite lain memakai basis data yang sama.

1. **Bukti temuan.** Sesi Training Needs yang sama dibuka lewat server Singapura, Jakarta, dan profil global. Teks di balik `consentCode` menyebut lokasi server itu dan tidak menyebut lokasi lain. Untuk tiap jenis, `currentCode` di katalog memenuhi hal yang sama. Untuk suara: Mumbai saja, Mumbai dengan cadangan AS, dan sebaliknya.
2. Sesi ukur dampak menyebut kode `tna-dampak`, sesi lain `tna`.
3. Persetujuan dengan kode yang berlaku tersimpan dan log auditnya memuat kode dan `textHash` yang sama dengan jawaban rute baca. Kode lama, kode jenis lain, dan kode untuk pengaturan server lain ditolak 409 `CONSENT_VERSION_OUTDATED`; tanpa kode 400. Tidak ada yang tersimpan.
4. Server dengan `BEDROCK_REGION=eu-west-1`: `consentCode` `null`, `POST …/consent` 409 `CONSENT_TEXT_PENDING`, dan sesi tetap `scheduled`.
5. Suara: `voiceAvailable` `false` dan `voiceConsentCode` `null` bila lokasinya tidak punya kalimat, walau penyedia dan flag menyala. Setuju dengan mode suara di server itu 409 `CONSENT_TEXT_PENDING`.
6. `checkConsentTexts` mencatat jenis yang tertutup di server itu, dan diam di server yang lengkap. Jenis latihan tidak pernah dicatat.

Test modul yang sudah ada diperluas di berkasnya masing-masing: `cca-wawancara`, `dna-wawancara`, dan `lim-wawancara-ulang` (kode per `tier`, penolakan 409, `textHash` di log audit), `b19-suara` (kode suara lama ditolak saat meminta tiket dan saat menyambung; percakapan yang sedang berlangsung tetap jalan pada pemeriksaan berkala walau kodenya sudah bukan yang berlaku), `db-app-role` (pengaman turun menolak karena versi dari API dan karena persetujuan), `my-karyawan`, dan test lain yang menulis kode lama.

### 6.3 Web, e2e

Mock `GET /consent-texts/:code` membaca berkas teks awal yang sebenarnya, sehingga e2e menampilkan teks yang sama dengan karyawan.

1. Training Needs: teks, topik di bawah judul, dan kode tampil dari jawaban API. Kode yang dikirim sama dengan `consentCode`. Dua sesi dengan kode lokasi berbeda menampilkan kalimat lokasi yang berbeda.
2. Teks berganti di tengah jalan: setuju ditolak 409, layar menampilkan teks dan kode baru, centang terhapus, galatnya dibacakan, dan setuju berikutnya mengirim kode baru.
3. Tanpa teks yang berlaku: pesan "belum terbit", tanpa kotak centang dan tombol mulai. Gagal memuat: "Coba lagi" memuat teksnya.
4. Suara: teks suara dari katalog menjadi deskripsi kotak centangnya, dan tidak menyebut Singapura.
5. Core Competencies, Developmental Needs (dua `tier`), dan wawancara ulang: fakta sesi, teks dari katalog, dan kode yang dikirim.

## 7. Daftar perubahan file

**Fase 1, katalog dan teks awal**

- [ ] ubah · `apps/api/src/core/consent-texts/document.js` (jenis), `index.js` (`current`, `agree`, `closedKinds`)
- [ ] baru · `apps/api/migrations/20261225010410-consent-text-drafts.js` dan delapan berkas JSON di folder bernama sama
- [ ] ubah · `apps/api/src/db/undo-guard.js`
- [ ] baru · `apps/api/tests/unit/consent-text-drafts.test.js`; ubah · `consent-text-document.test.js`, `db-app-role.test.js`

**Fase 2, API**

- [ ] baru · `apps/api/tests/integration/persetujuan-dari-katalog.test.js`
- [ ] ubah · `apps/api/src/app.js`, `modules/interviews/index.js`, `modules/tna/index.js`, `modules/dna/index.js`, `modules/dna/interview.js`, `modules/cca/index.js`, `modules/cca/interview.js`, `modules/lim/index.js`, `modules/lim/reinterview.js`, `modules/my/index.js`
- [ ] ubah · `apps/api/src/modules/voice/index.js`, `eligibility.js`, `apps/api/src/config/env.js`, `apps/api/src/server.js`
- [ ] ubah · `apps/api/src/core/consent/index.js`
- [ ] ubah · test yang menulis kode lama (6.2) dan `tests/alur/driver.js`; hapus · `consent-versi.test.js`

**Fase 3, web**

- [ ] baru · `apps/web/src/api/consent-texts.ts`, `apps/web/src/components/TeksPersetujuan.vue`
- [ ] ubah · `PersetujuanTna.vue`, `IvSessionView.vue`, `b6-iv/topik.ts`, `b6-iv/api.ts`, `InterviewSession.vue`, `DnaInterviewSession.vue`, `ReinterviewSession.vue`, `api/cca.ts`, `api/dna-interview.ts`, `api/lna.ts`, `b15-lim/api.ts`
- [ ] hapus · `apps/web/src/content/consent.ts`
- [ ] baru · `apps/web/e2e/support/teks-persetujuan.ts`; ubah · spek e2e dan mock yang menulis kode lama

**Fase 4, dokumen**

- [ ] ubah · `docs/ewi/teks-persetujuan.md` (jenis sungguhan, teks awal, fakta sesi di luar teks, lokasi suara tanpa ubah kode), `docs/adr/0006-katalog-teks-persetujuan.md` (teks tanpa isian; katalog sudah dipakai), `docs/adr/0005-lokasi-cadangan-gemini-live.md` (pemeriksaan lokasi pindah ke katalog), `docs/ewi/database-role-dan-migrasi.md` (pengaman turun), `.env.example`, `docs/ewi/privasi-audit-pk15.md`
- [ ] ubah · `docs/designs/rv-1-4-persetujuan.md` bagian 9: rujukan ke spek ini

## 8. Risiko dan urutan gabung

| Risiko | Penanganan |
| --- | --- |
| Kalimat "tidak dipakai untuk … keputusan promosi" di `lim` belum benar tanpa PR #96 | PR #96 digabung lebih dulu. Daftar versi yang mengizinkan pemakaian untuk promosi di PR itu kosong, jadi kode `lim-v1.x` tetap tidak diizinkan |
| Pengaturan AI server di luar empat cakupan di 3.7 | Wawancaranya tertutup dan tercatat di log saat boot. Prosedurnya di `docs/ewi/teks-persetujuan.md`; `GET /api/platform/consent-texts` menunjukkan `status` tiap jenis sebelum dan sesudah deploy |
| Aplikasi dikembalikan ke rilis sebelumnya setelah ada persetujuan baru | Rilis lama tidak memeriksa kode sesi yang sedang berjalan, jadi sesinya berlanjut. Mode suara jatuh ke mengetik. `down` ditolak pengaman |
| Bentrok saat digabung | PR #85, #94, dan #97 mengubah `IvSessionView.vue`; #85 juga `PersetujuanTna.vue`, `topik.ts`, dan `content/consent.ts`; #93 modul CCA, DNA, dan LIM; #96 `core/consent/index.js`; #92 `undo-guard.js`. Yang digabung belakangan mengganti kode lama dan field lama di berkasnya; test dan pemeriksaan tipe menunjukkannya |
| Panduan UAT memuat tangkapan layar teks lama | Diperbarui di paket panduan UAT (RV-1.25) |

Syarat gabung: PR #102 dan #96 lebih dulu, dua persetujuan manusia (migrasi, persetujuan, audit), dan persetujuan Andrian atas bagian 3.10.

## 9. Lanjutan

**PR 3:** sesi berjalan dengan kode lama diminta setuju ulang, kecuali `textHash`-nya sama; analisis sesi yang sudah selesai memeriksa bahwa lokasi yang disetujui cocok dengan server; tabel kode lama ke baru; tabel klaim, dengan mekanisme dan test atau prosedur bertanda tangan untuk tiap kalimat fakta.

**Paket lain:** RV-3.26 (verifikasi tindakan dan Asisten ELGOS), RV-3.12 (hash di baris persetujuan), RV-2.3 (teks final), RV-2.8 (pencatatan akses).

## 10. Triase review

Diisi setelah review egm.
