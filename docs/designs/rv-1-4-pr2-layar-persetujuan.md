# RV-1.4 · Persetujuan dari satu sumber · PR 2: empat layar membaca teks dari katalog

Status: draf, review egm sedang berjalan (triase di bagian 10). Lanjutan dari [spek PR 1](rv-1-4-persetujuan.md), yang membangun katalog teks persetujuan. Istilah mengikuti [`CONTEXT.md`](../../CONTEXT.md), bagian "Privasi karyawan", dan spek PR 1 bagian 3.1.

Base: branch `claude/project-thread-cpsnet` (PR 1, yaitu PR #102). PR ini dibuka sebagai draf di atasnya.

**Syarat gabung:**

1. PR #102 lebih dulu.
2. PR #96 lebih dulu. PR itu membuat hasil wawancara ulang pelatihan tidak dipakai untuk rekomendasi promosi, kecuali teks yang disetujui karyawan mengizinkannya. Tanpa PR itu, kalimat "tidak dipakai untuk … keputusan promosi" di teks wawancara tersebut belum benar.
3. Dua orang menyetujui PR ini di GitHub, salah satunya Andrian, karena PR ini mengubah migrasi dan persetujuan karyawan. Andrian juga menyetujui bagian 3.10 (tanpa flag).

Rujukan dan tanda di dokumen ini:

- `P0-2`, `B-1`, dan sejenisnya: nomor temuan di review independen 24 Des 2026. `RV-x.y`: nomor paket di rencana perbaikannya. Keduanya dokumen internal di luar repo, begitu juga draf legal.
- `egm`: plugin review spek yang dipakai repo ini. Laporannya di `docs/designs/egm/rv-1-4/`.
- `[⚠️ BELUM TERVERIFIKASI]`: asumsi yang belum dikonfirmasi. `[⏳ DITERIMA]`: kekurangan yang sengaja diterima.
- **Kode teks** adalah penanda teks persetujuan, misalnya `tna-v1.1`. Program ditulis "kode sumber".

## 0. Ringkasan

| Sebelum | Sesudah |
| --- | --- |
| Empat layar menampilkan teks yang ditulis di berkas Vue. Tiga di antaranya mengirim kode teks dari konstanta web, dan Training Needs mengirim ulang kode yang disebut server | Server mengirim teks yang berlaku bersama kode teksnya di jawaban sesi. Layar menampilkan teks itu dan mengirim kodenya saat karyawan setuju |
| Kalimat lokasi AI selalu "di Singapura" | Kalimat lokasi AI mengikuti pengaturan AI server. Tanpa kalimat yang cocok, wawancara jenis itu tertutup |
| Satu kode teks mewakili beberapa varian teks | Satu kode teks berarti tepat satu teks. Nama kompetensi, jumlah pertanyaan, dan sejenisnya ditampilkan aplikasi di atas teks |
| Wawancara ukur dampak memakai kode wawancara biasa | Punya jenis sendiri, `tna-dampak` |
| Log audit mencatat kode teks | Log audit mencatat kode teks dan `textHash`-nya |

Delapan teks awal dipasang lewat migrasi data dengan status `draft`. Teks final dari legal dipasang lewat API di RV-2.3, tanpa rilis baru. Yang berubah di layar hanya isi teks, letak kalimat fakta sesi (3.2), dan pesan bila tidak ada teks yang berlaku (3.8).

## 1. Masalah

PR 1 menyediakan katalog, tetapi belum ada alur yang memakainya:

1. `PersetujuanTna.vue` (Training Needs), `InterviewSession.vue` (Core Competencies), `DnaInterviewSession.vue` (Developmental Needs), dan `ReinterviewSession.vue` (wawancara ulang hasil pelatihan) menulis lokasi AI sebagai kalimat tetap. `config.ai.processing` di server bisa berbeda (P0-2, B-1, C-1, F-01, H-01, LEG-2, DK-6).
2. Kode teks ada di `apps/web/src/content/consent.ts` dan `apps/api/src/core/consent/index.js`, terpisah dari isi teksnya. Tiga layar mengirim konstanta web tanpa melihat kode dari server (P1-23, B-7).
3. `topikPersetujuan` di `b6-iv/topik.ts` menyusun empat varian kalimat tujuan untuk satu kode teks (CR-SP3), dan sesi ukur dampak memakai kode yang sama dengan wawancara biasa (CR-ST3).
4. Beberapa kalimat fakta tidak lagi sama dengan yang dilakukan aplikasi, misalnya siapa yang melihat ringkasan (OC-1.4).

## 2. Tujuan dan bukan tujuan

Tujuan:

- Empat layar menampilkan teks dari katalog, dan server hanya menerima persetujuan untuk teks yang berlaku, dengan jawaban yang sama di semua modul.
- Persetujuan suara memakai katalog yang sama. Mengganti lokasi suara tidak lagi butuh mengubah kode sumber.
- Wawancara tetap bisa dibuka segera setelah deploy, tanpa langkah pasang.

Bukan tujuan: meminta setuju ulang untuk sesi yang sudah berjalan, dan tabel klaim yang memasangkan tiap kalimat fakta dengan mekanisme atau prosedurnya (PR 3); verifikasi tindakan Improvement Needs dan Asisten ELGOS (RV-3.26); hash di baris persetujuan dan pemeriksaan boot yang lengkap (RV-3.12); teks final (RV-2.3); layar untuk memasang teks.

## 3. Rancangan

### 3.1 Jenis, versi, dan kode teks

`KINDS` di `core/consent-texts/document.js` mendapat delapan jenis.

| Jenis | Wawancara | Layar (`apps/web/src/screens`) | Modul API dan tabel | Dipilih menurut |
| --- | --- | --- | --- | --- |
| `tna` | Akar masalah Training Needs | `b6-iv/PersetujuanTna.vue` | `modules/interviews`, `lna_interview_sessions` | Sesi yang bukan ukur dampak |
| `tna-dampak` | Ukur dampak: wawancara Training Needs lagi setelah tindakan perbaikan selesai | sama | sama | `isImpactLabel(focusLabel)` |
| `tna-suara` | Menjawab salah satu dari dua wawancara di atas dengan suara | sama | sama, kolom `voice_consent_version` | Karyawan memilih "Suara" |
| `cca-pimpinan`, `cca-karyawan` | Core Competencies | `b10-core-competencies/InterviewSession.vue` | `modules/cca/interview.js`, `cca_assignments` | `tier` penugasan: `leader` atau `employee` |
| `dna-validasi`, `dna-posisi` | Developmental Needs: atasan memeriksa kamus kompetensi jabatan, karyawan memetakan posisinya | `b4-dna/DnaInterviewSession.vue` | `modules/dna/interview.js`, `dna_assignments` | `tier` penugasan: `leader` atau `employee` |
| `lim` | Wawancara ulang hasil pelatihan (Learning Impact Measurement) | `b15-lim/ReinterviewSession.vue` | `modules/lim/reinterview.js`, `lim_reinterviews` | Selalu |

`tna-suara` bersaluran `voice`, yang lain `text`. `tna-dampak` semula direncanakan di PR 3. Jenis itu dikerjakan di sini karena satu kode teks kini berarti satu teks.

Dua jenis dari PR 1, `uji` dan `uji-suara`, tetap ada dan ditandai `practice: true`. Keduanya untuk mencoba cara memasang teks, dan tidak pernah ditampilkan ke karyawan. Wawancara lama di `/api/dna/sessions` (masa POC) tidak punya jenis, jadi persetujuannya tetap ditolak seperti sekarang. Verifikasi tindakan perbaikan tetap memakai konstanta `ina` di `core/consent` sampai RV-3.26.

**Satu versi, beberapa kode teks.** `tna-v1.json` adalah versi 1 jenis `tna`: isi teks, empat kalimat lokasi AI, dan pernyataan di kotak centang. Tiap kalimat lokasi menghasilkan satu teks utuh dengan kodenya sendiri, `tna-v1.1` sampai `tna-v1.4`. `hash` menghitung seluruh versi dan dicocokkan saat memasang. `textHash` menghitung satu teks seperti yang dibaca karyawan, dan nilai itu yang masuk log audit.

**Cakupan** menyebut di mana server ini memproses AI. Untuk `text` nilainya `config.ai.processing`, yang dihitung dari `BEDROCK_REGION` dan profil model, misalnya `in-region:ap-southeast-1`. Untuk `voice` nilainya isi `VOICE_LOCATION`, misalnya `asia-south1,us-central1`.

**Yang berlaku** adalah versi terbaru jenisnya, dengan kalimat lokasi yang cakupannya sama persis dengan cakupan server. Bila versi terbaru tidak punya kalimat itu, versi lama tidak dipakai sebagai pengganti: tidak ada teks yang berlaku dan wawancaranya tertutup. `draft` berarti belum disahkan legal, bukan belum dipakai. Karyawan menyetujui teks `draft` sampai teks final dipasang.

### 3.2 Fakta sesi ditampilkan di luar teks

Teks di katalog tidak punya isian. Fakta yang berbeda tiap sesi ditampilkan aplikasi sebagai satu paragraf di atas teks persetujuan:

| Sesi | Kalimat yang ditampilkan aplikasi |
| --- | --- |
| Training Needs, gap kompetensi | `Asisten AI akan membahas kompetensi "Analisis insiden" dan pekerjaan Anda yang terkait.` |
| Training Needs, gap target kerja (OKR, KPI, atau SLA) | `Asisten AI akan membahas target kerja KPI "Waktu respons" beserta target dan realisasinya. Bila angkanya salah, sampaikan saat wawancara.` |
| Training Needs, gap target kerja, tetapi karyawan ini tidak punya target yang meleset | `Asisten AI akan membahas target kerja KPI "Waktu respons" dan pekerjaan Anda yang terkait.` |
| Training Needs, undangan lama tanpa topik | `Asisten AI akan menyebut KPI Anda yang belum tercapai beserta target dan realisasinya. Bila angkanya salah, sampaikan saat wawancara.` |
| Training Needs, undangan lama tanpa topik dan tanpa target yang meleset | `Asisten AI akan membahas pekerjaan Anda dan kompetensi di jabatan Anda.` |
| Ukur dampak | `Ini wawancara ulang setelah tindakan perbaikan selesai. Asisten AI akan menanyakan apa yang berubah pada kompetensi "Analisis insiden" sejak itu.` |
| Core Competencies | `Asisten AI mengajukan 4 pertanyaan, sekitar 15 menit.` |
| Developmental Needs | `Jabatan: Service Desk. Asisten AI mengajukan 4 pertanyaan, sekitar 15 menit.` Bila kamusnya hanya dibahas sebagian: `60 dari 72 modul di kamus jabatan ini dibahas.` |
| Wawancara ulang hasil pelatihan | `Asisten AI mengajukan 5 pertanyaan tentang Analisis insiden, Eskalasi.` |

Dari enam kalimat Training Needs, empat sama dengan yang sekarang. Dua kalimat untuk sesi tanpa target yang meleset ditambahkan, karena pada sesi itu AI tidak menerima angka target. Keduanya dipilih bila `triggerRecordIds` di jawaban sesi kosong. `topikPersetujuan` hanya mengembalikan kalimat ini, tanpa kalimat tujuan.

Teks dari katalog tampil utuh di bawahnya, jadi yang di-hash sama persis dengan teks yang dibaca, dan tidak ada nilai isian yang harus ikut dicatat. Kalimat tujuan di teks `tna` menjadi umum ("memahami apa yang menghambat pekerjaan Anda"). Pemakaian target dan realisasi ditulis umum di teksnya, supaya ikut disetujui (3.7). Keputusan user 15 Des 2026 tetap berlaku: langkah persetujuan menyebut topik sesuai jenis gap.

### 3.3 Katalog: teks yang berlaku dan persetujuannya

Dua fungsi baru di `createConsentTextCatalog`:

```
current(kind)       -> { code, kind, blocks, statement, textHash } | null
agree(kind, sent)   -> { code, textHash }      // melempar bila `sent` bukan kode teks yang berlaku
```

`current` mengembalikan bentuk yang sama dengan `get(code)` di PR 1. Hasilnya `null` bila jenisnya tidak dikenal, belum punya versi, salurannya mati (penyedia suara `none`), atau tidak ada kalimat lokasi yang cocok.

Penolakan `agree`, sama untuk semua modul:

| Keadaan | Jawaban |
| --- | --- |
| Tidak ada teks yang berlaku | 409 `CONSENT_TEXT_PENDING` "Teks persetujuan untuk wawancara ini belum terbit" |
| Kode tidak dikirim | 400 `BAD_REQUEST` "consentVersion wajib diisi (versi berlaku: tna-v1.1)" |
| Kode lain, termasuk semua kode lama | 409 `CONSENT_VERSION_OUTDATED` "Teks persetujuan sudah berubah. Baca dan setujui versi tna-v1.1. Bila teksnya belum berganti, muat ulang halaman." |

Untuk jenis bersaluran `voice`, pesannya memakai "Teks persetujuan suara" dan `voiceConsentVersion`.

### 3.4 Perubahan di empat modul

Selama langkah persetujuan, jawaban sesi untuk karyawan yang diwawancarai memuat `consentText`, hasil `current(kind)`. Di langkah lain field itu tidak dikirim.

| Modul | Langkah persetujuan | `POST …/consent` |
| --- | --- | --- |
| `modules/interviews` (Training Needs) | `status` `scheduled`; ditambah `voiceConsentText` (3.5) | `agree`, lalu simpan |
| `modules/cca/interview.js`, `modules/dna/interview.js`, `modules/lim/reinterview.js` | `step` `consent` | `agree`, lalu simpan (sebelumnya 400 `CONSENT_VERSION_INVALID`) |

- **Field lama dihapus:** `consentVersionRequired` dan `voiceConsentVersionRequired`. Halaman Training Needs versi lama mengirim ulang kode apa pun yang disebut server di field itu. Bila field itu tetap ada, tab yang terbuka sejak sebelum deploy bisa menyetujui kode baru sambil menampilkan teks lama. Tanpa field itu, halaman lama mengirim kode lama dari konstantanya dan ditolak sampai dimuat ulang.
- Badan permintaan (`consentVersion`, `voiceConsentVersion`) dan kolom basis datanya tidak berubah. Kode baru paling panjang 22 karakter, kolomnya `varchar(64)`.
- Log audit organisasi untuk tiap persetujuan mendapat `textHash` di samping kode teksnya: `{ consentVersion, textHash }`, dan `{ voiceConsentVersion, textHash }` untuk suara. Nama aksinya tidak berubah.
- `modules/my` berhenti mengirim `consentVersionRequired` di daftar undangan. Tidak ada layar yang membacanya.
- `core/consent/index.js` tersisa `ina` dan `isAcceptedConsentVersion`. `apps/web/src/content/consent.ts` dihapus.
- `createApp` meneruskan katalog lewat `deps.consentTexts` ke modul, dan `app.locals.consentTexts` untuk `server.js`. `modules/tna` dan `modules/dna` meneruskannya ke `interviewRouter`.

### 3.5 Suara

Alurnya sudah ada ([spek B19](b19-wawancara-suara.md), [ADR 0004](../adr/0004-gateway-suara-gemini-live.md)):

1. Di langkah persetujuan, karyawan memilih "Ketik" atau "Suara". Pilihan "Suara" menampilkan teks `tna-suara` dengan kotak centangnya sendiri, di samping persetujuan utama.
2. Setelah setuju, halaman meminta tiket sekali pakai ke API, lalu menyambung dengan tiket itu ke gateway suara, yaitu WebSocket di API yang meneruskan suara ke Gemini Live.
3. Selama tersambung, gateway memeriksa ulang kelayakan sesi tiap 30 detik.
4. Karyawan bisa pindah ke mengetik, lalu kembali ke suara selama sambungannya terputus karena gangguan.

Yang berubah:

- Suara ditawarkan (`voiceAvailable`) hanya bila penyedianya ada, flag `voice.realtime` menyala, dan `tna-suara` punya teks yang berlaku. Bila tidak, `voiceConsentText` `null` dan hanya "Ketik" yang tersedia.
- Persetujuan suara sebuah sesi sah (`hasVoiceConsent`) bila kode teksnya sama dengan kode `tna-suara` yang berlaku. Ini diperiksa di langkah 2, saat meminta tiket dan saat gateway menerima sambungan, dan saat kembali ke suara di langkah 4.
- **Percakapan yang sedang berlangsung tidak terputus oleh versi baru.** Pemeriksaan di langkah 3 tidak memeriksa kode teks. Versi baru berlaku pada sambungan berikutnya.
- Saat kembali ke suara (langkah 4), halaman tidak mengirim kode teks, jadi yang diperiksa adalah persetujuan suara yang sudah tersimpan. Bila teksnya sudah berganti, jawabannya 409 `CONSENT_VERSION_OUTDATED` "Teks persetujuan suara sudah berubah. Lanjutkan dengan mengetik.", bukan 400 seperti sekarang. Halaman lalu memuat ulang sesi, dan tombol "Kembali ke suara" hilang.
- **Syarat menyalakan suara untuk tenant sungguhan tidak berubah artinya.** ADR 0004 dan spek B19 menulis "sampai teks v1.0 terbit". Sekarang itu berarti: versi terbaru `tna-suara` di katalog berstatus `final`, dan DPIA serta DPA sudah memuat transfer ke AS (ADR 0005). `tna-suara-v1` berstatus `draft`, jadi `voice.realtime` tetap mati untuk tenant sungguhan. Aplikasi tidak memaksakan aturan ini, seperti sebelumnya.
- Sesi suara dengan kode lama `tna-voice-consent-id-v0.3` tidak bisa menyambung suara lagi dan dilanjutkan dengan mengetik, seperti saat v0.2 dicabut. Setuju ulang untuk sesi yang berjalan ada di PR 3.
- Pemeriksaan saat boot di `config/env.js` yang membandingkan `VOICE_LOCATION` dengan konstanta dihapus bersama konstantanya. Lokasi tanpa kalimat di katalog membuat suara tidak ditawarkan, bukan aplikasi gagal menyala (ADR 0006). Aturan lain untuk `VOICE_LOCATION` tetap.

### 3.6 Teks awal lewat migrasi data

Migrasi `20261225010410-consent-text-drafts.js` memasang versi 1 untuk kedelapan jenis, supaya wawancara tidak tertutup setelah deploy.

- Dokumennya delapan berkas JSON di [`apps/api/migrations/20261225010410-consent-text-drafts/`](../../apps/api/migrations/20261225010410-consent-text-drafts/), dalam bentuk yang sama dengan yang diterima API (spek PR 1 bagian 3.2). Berkas ini juga menjadi contoh untuk versi berikutnya. `sequelize-cli` hanya menjalankan berkas `.js` di tingkat teratas folder migrasi, dan image API memuat seluruh foldernya.
- `up` mengubah tiap dokumen ke bentuk kanonik, mencocokkan hash-nya dengan nilai tetap di migrasi, lalu `INSERT` biasa ke `consent_texts (kind, sequence, document, hash, legal_status)`. Hash yang berbeda menggagalkan migrasi, sehingga berkas yang diubah setelah rilis ketahuan. Baris yang sudah ada juga menggagalkannya, dan tidak ada yang tertimpa. Fungsi kanoniknya salinan beku di migrasi, supaya migrasi tidak bergantung pada kode aplikasi yang bisa berubah.
- `down` menghapus tepat kedelapan baris itu dalam satu transaksi. Tabelnya hanya bisa ditambah, jadi transaksi itu memakai mode pemeliharaan dari PR 1 (`SET LOCAL ewi.audit_maintenance = 'on'`), yang hanya berlaku untuk pemilik tabel.
- **Pengaman turun** (`db/undo-guard.js`, dijalankan `npm run migrate:undo` sebelum `down`) untuk migrasi ini dan migrasi katalog dari PR 1 menolak bila ada versi jenis sungguhan selain kedelapan teks awal, atau ada persetujuan yang kode teksnya menunjuk versi di katalog: `consent_version` dan `voice_consent_version` di `lna_interview_sessions`, serta `consent_version` di `cca_assignments`, `dna_assignments`, dan `lim_reinterviews`. Teks awal dikenali dari nomor urut 1 dan hash-nya. Versi 2 dengan isi yang sama dihitung sebagai versi lain. Kedua hitungannya, lewat `rowsCheck` yang sudah ada:

  ```sql
  -- versi selain teks awal; delapan hash dibaca dari migrasinya (DRAFT_HASHES)
  SELECT count(*)::int AS n FROM consent_texts
   WHERE kind NOT IN ('uji', 'uji-suara') AND (sequence > 1 OR hash NOT IN (…));
  -- persetujuan yang menunjuk katalog
  SELECT count(*)::int AS n FROM (
    SELECT consent_version AS code FROM lna_interview_sessions
    UNION ALL SELECT voice_consent_version FROM lna_interview_sessions
    UNION ALL SELECT consent_version FROM cca_assignments
    UNION ALL SELECT consent_version FROM dna_assignments
    UNION ALL SELECT consent_version FROM lim_reinterviews
  ) c JOIN consent_texts t ON starts_with(c.code, t.kind || '-v' || t.sequence || '.');
  ```
- Versi 1 tidak punya baris di log audit platform. Log itu mencatat tindakan akun Admin Platform, sedangkan versi 1 datang bersama rilis. `publishedAt` di ringkasan katalog tetap menunjukkan waktunya. Ini ditulis di `docs/ewi/teks-persetujuan.md`.
- `scripts/seed-demo-data.js` tidak diubah. Data demonya mencatat persetujuan dengan kode lama, seperti sesi yang memang disetujui sebelum rilis ini.

### 3.7 Isi teks awal

Teks lengkapnya ada di delapan berkas JSON di atas, semuanya berstatus `draft`: disusun tim produk, menunggu legal. Aturan penulisannya:

- **Satu teks berlaku untuk semua organisasi, apa pun flag-nya.** Yang dijanjikan ke karyawan harus selalu tersedia. Yang ditulis untuk HR, atasan, dan pihak lain adalah batas paling banyak.
- **Kalimat fakta dicocokkan dengan kode sumber saat ditulis.** Pengecualiannya kalimat promosi di `lim`, yang baru benar setelah PR #96, dan tiga janji organisasi di bagian 5. Tabel klaim lengkap, termasuk kalimat fakta sesi di 3.2, ada di PR 3.
- Pernyataan di samping kotak centang tidak berubah.

Yang berbeda dari teks di layar sekarang:

| Jenis | Sekarang | Di teks awal | Alasan |
| --- | --- | --- | --- |
| Semua, kecuali suara | "…di Singapura" | Kalimat lokasi AI menurut cakupan server, di bawah | P0-2, B-1, C-1, F-01, H-01, LEG-2, DK-6 |
| `tna`, `tna-dampak`, `dna-*` | Tujuan menyebut nama kompetensi, target, atau jabatan | Tujuan umum | 3.2 |
| `tna` | Target dan realisasi hanya disebut di kalimat topik | "Asisten AI memakai daftar kompetensi jabatan Anda dan, bila wawancara membahas target kerja, target beserta realisasinya." | Data itu memang dikirim ke AI, jadi ikut disetujui |
| `tna-dampak` | (tidak ada) | "Asisten AI memakai daftar kompetensi jabatan Anda." | Sama. Angka target tidak dikirim pada sesi ukur dampak |
| `tna-suara` | (tidak ada) | "Google Gemini Live juga menerima daftar kompetensi jabatan Anda dan, bila wawancara membahas target kerja, target beserta realisasinya." | Sama, dan penerimanya berbeda dari wawancara ketik |
| `tna`, `tna-dampak` | "Anda bercakap lewat teks" | "Anda bercakap" | Teks yang sama dibaca karyawan yang memilih suara |
| `tna`, `tna-dampak` | "AI menyusun ringkasan, temuan, dan rekomendasi" | "AI menyusun temuan dari jawaban Anda. Temuan bisa memuat kutipan singkat dari jawaban Anda." | Hasil wawancara adalah temuan, dan AI diminta menyertakan buktinya. Ringkasan yang diperiksa karyawan berisi temuan yang sama, dan rekomendasi course dibuat di langkah lain |
| `tna`, `tna-dampak` | "Anda: seluruh percakapan, ringkasan, dan rekomendasi untuk Anda" | "Anda: seluruh percakapan, dan temuan pelatihan setelah ditinjau HR" | Dua hal ini terlihat pada semua susunan flag |
| `tna`, `tna-dampak` | "Atasan langsung dan HR: ringkasan dan temuan" | HR: temuan dan catatan untuk HR. Atasan langsung: status wawancara dan temuan yang sudah ditinjau HR | Yang dilihat keduanya berbeda |
| `tna`, `tna-dampak` | (tidak ada) | "Penanggung jawab tindakan perbaikan: tindakan yang dibuat HR dari temuan itu" | Penanggung jawabnya bisa orang lain di organisasi |
| `tna`, `tna-dampak` | "Tim teknis ETA: …, dan setiap akses tercatat" | "Tim teknis ETA (Elite Academy): hanya untuk memperbaiki masalah teknis" | Kalimat tentang pencatatan masuk bersama RV-2.8 |
| `lim` | "Atasan Anda: hanya angka gabungan tim" | "Atasan Anda: angka rata-rata tim, bukan percakapan atau alasan skor Anda. Bila baru Anda yang diwawancara di tim itu, angkanya sama dengan skor Anda." | Disamakan dengan yang tampil di layar atasan ([spek B15](b15-impact-measurement.md) bagian 6.5) |
| `tna-suara` | "…bukan oleh Claude di Singapura seperti wawancara ketik" | Dihapus | Teks suara tidak menyebut lokasi wawancara ketik (spek PR 1 bagian 3.3 butir 7) |

Lama penyimpanan, batas waktu jawaban HR, dan alamat kontak tidak ditulis, karena itu keputusan legal dan HR (RV-2.3).

Kalimat lokasi AI jenis `text`, dengan awalan "Percakapan Anda diproses oleh model AI Claude melalui Amazon Web Services" ("Percakapan diproses …" selain di `tna` dan `tna-dampak`, seperti sekarang):

| Cakupan | Lanjutannya |
| --- | --- |
| `in-region:ap-southeast-1` | " di Singapura." |
| `in-region:ap-southeast-3` | " di Jakarta, Indonesia." |
| `cross-region:apac` | ". Pemrosesannya bisa terjadi di pusat data AWS di negara lain di Asia Pasifik." |
| `cross-region:global` | ". Pemrosesannya bisa terjadi di pusat data AWS di negara lain, termasuk Amerika Serikat dan Eropa." |

Server dengan AI Bedrock hanya menyala dengan salah satu dari empat cakupan ini, kecuali `AI_ALLOWED_REGIONS` diisi region lain atau `AI_ALLOW_CROSS_REGION=true` membuka profil lain, misalnya `eu`. Kalimat untuk profil global berasal dari draf legal. Bagian "Permintaan dikirim lewat Singapura" di draf itu tidak dibawa, karena cakupan `cross-region:global` tidak memuat region asal, sehingga kalimatnya bisa salah di server yang memakai Jakarta.

Kalimat ini juga menyebut Claude, sedangkan cakupan hanya memuat lokasi. Mengganti ke model selain Claude karena itu butuh versi teks baru lebih dulu. Aturan ini ditulis di `docs/ewi/teks-persetujuan.md`.

Kalimat lokasi AI `tna-suara`, dengan awalan "Selama wawancara suara, suara dan percakapan Anda diproses oleh Google Gemini Live di Google Cloud":

| Cakupan | Lanjutannya |
| --- | --- |
| `asia-south1,us-central1` (bawaan) | " wilayah Mumbai, India, atau, bila wilayah itu sedang tidak tersedia, wilayah Amerika Serikat." |
| `asia-south1` | " wilayah Mumbai, India." |
| `us-central1` | " wilayah Amerika Serikat." |
| `us-central1,asia-south1` | " wilayah Amerika Serikat, atau, bila wilayah itu sedang tidak tersedia, wilayah Mumbai, India." |

Itu semua susunan yang diterima pemeriksaan boot sekarang.

### 3.8 Layar

Komponen baru `apps/web/src/components/TeksPersetujuan.vue` menampilkan satu teks katalog beserta kotak centangnya. Keempat layar memakainya, dan `PersetujuanTna.vue` memakainya dua kali (teks utama dan teks suara).

- **Props:** `text` (isi `consentText`, atau `null`), `id` kotak centang, `titleClass` untuk judul. `v-model` adalah centangnya. Atribut lain, misalnya `data-testid`, diteruskan ke kotak centang.
- **Id isi teks:** `<id>-text`, misalnya `iv-voice-consent-text` seperti sekarang. Kotak centang suara menunjuknya lewat `aria-describedby`, yang ikut diteruskan. Kotak centang utama tidak, karena teksnya panjang dan sudah dibaca sebagai bagian halaman.
- **Urutan tampil:** judul (`h2`), isi teks (subjudul `h3`, paragraf, daftar), kotak centang dengan pernyataannya, slot untuk "Cara menjawab" dan tombol, lalu kode teks dengan ukuran huruf kecil. Sama dengan susunan sekarang. Paragraf fakta sesi (3.2) ditulis layarnya sendiri di atas komponen.
- **Isi teks dirender sebagai teks biasa**, tanpa `v-html`. `**tebal**` menjadi `<strong>`.
- **Bila `text` `null`:** hanya "Teks persetujuan untuk wawancara ini belum terbit. Hubungi HR." Tanpa kotak centang dan tanpa isi slot, jadi tidak ada tombol mulai.
- **Bila kode teksnya berganti,** centang dihapus. Itu terjadi saat server menjawab 409: keempat layar sudah memuat ulang sesi sesudahnya, dan teks baru datang bersama sesi itu.

Id dan `data-testid` yang dipakai test dan panduan UAT tidak berubah: `iv-consent`, `iv-voice-consent`, `cc-consent`, `dn-consent`, `wu-consent`, `consent-check`, `voice-consent-check`.

### 3.9 Log galat saat boot

Setelah aplikasi dirakit, `server.js` memanggil `checkConsentTexts(app.locals.consentTexts)` tanpa menunggunya. Fungsi itu ada di `server.js` seperti `checkDbRole`, membaca `overview()` dari PR 1, dan mencatat dengan `console.error` satu baris untuk tiap jenis selain latihan yang `status`-nya `no_version` atau `no_matching_location`:

```
Teks persetujuan tna: tidak ada kalimat lokasi untuk pengaturan AI server ini (cross-region:eu). Wawancaranya tertutup sampai teksnya dipasang (docs/ewi/teks-persetujuan.md).
```

Suara yang sengaja dimatikan (`channel_off`) tidak dicatat. Aplikasi tetap menyala, karena memasang teksnya butuh API yang hidup. Pemeriksaan boot yang lengkap, termasuk hash di baris persetujuan, tetap di RV-3.12.

### 3.10 Flag

**Pengecualian flag** (CLAUDE.md aturan 3, alasan yang sama dengan spek PR 1 bagian 3.8). Tidak ada flag baru: flag yang mati akan mengembalikan kalimat lokasi yang salah. Persetujuan Andrian adalah syarat gabung. Mengembalikan perilaku lama berarti mengembalikan PR ini.

## 4. Alternatif yang ditimbang

1. **Isian di dalam teks** (`{kompetensi}`, garis besar di spek PR 1 bagian 9). Kalimat tujuan bisa menyebut nama kompetensi. Ditolak karena satu kode teks lalu mewakili banyak teks: nilai isian harus ikut disimpan sebagai bukti, daftar isian per jenis harus dijaga di kode sumber dan di dokumen legal, dan nama dari data tenant masuk ke tengah kalimat yang disahkan legal. Pesan "kurung kurawal belum didukung" di PR 1 menjadi larangan biasa.
2. **Jenis per topik** (`tna-kompetensi`, `tna-target`). Tanpa isian, isinya sama persis dengan `tna`. Ditolak.
3. **Sesi hanya menyebut kode teks, layar mengambil isinya lewat `GET /api/consent-texts/:code`** (garis besar di spek PR 1 bagian 3.7 dan 9). Ditolak karena menambah permintaan kedua di tiap layar, keadaan memuat dan gagal memuat, dan jawaban terlambat setelah teks berganti, tanpa keuntungan: modul sudah memegang teks lengkapnya saat menghitung kode yang berlaku. Sumbernya tetap katalog yang sama. Rute itu tetap ada untuk membaca teks yang pernah disetujui menurut kodenya.
4. **Versi 1 dipasang lewat API setelah deploy.** Tidak ada migrasi data. Ditolak karena wawancara tertutup di antara deploy dan pemasangan, juga di tiap stack uji dan CI.
5. **Teks bawaan di kode sumber bila katalog kosong.** Ditolak karena teks kembali punya dua sumber.
6. **Kolom `source`** untuk membedakan versi dari migrasi dan dari API (garis besar PR 1). Tidak diperlukan: versi 1 jenis sungguhan selalu dari migrasi, karena API menolak nomor yang sudah dipakai.
7. **Cara memasang kembali versi lama sebagai riwayat** setelah basis data dipulihkan. Tidak diperlukan: teks dan persetujuan yang menunjuknya ada di basis data yang sama, jadi backup lama kehilangan keduanya sekaligus. Buktinya tetap di arsip dokumen legal.

## 5. Asumsi

- AWS Bedrock tidak memakai masukan dan keluaran untuk melatih model ([AWS re:Post](https://repost.aws/knowledge-center/amazon-bedrock-model-data-use)), dan Google Cloud tidak memakai data pelanggan untuk melatih model tanpa izin ([Google Cloud](https://cloud.google.com/security/compliance/ai-trust-and-transparency)). AWS bisa menyimpan masukan dan keluaran sampai 30 hari untuk deteksi penyalahgunaan ([dokumentasi Bedrock](https://docs.aws.amazon.com/bedrock/latest/userguide/data-retention.html)), jadi teks awal tidak menulis bahwa AWS tidak menyimpannya. Catatan ini diteruskan ke legal di RV-2.3.
- `[⚠️ BELUM TERVERIFIKASI]` Pengaturan AI tiap server (RV-0.7). Aplikasi membacanya dari konfigurasi. Staging dan produksi yang memakai cakupan di 3.7 langsung punya teks yang berlaku setelah migrasi.
- `[⏳ DITERIMA]` Sesi yang sudah disetujui dengan kode lama berjalan terus dengan mengetik sampai PR 3.
- `[⏳ DITERIMA]` Kalimat "tidak berdampak pada penilaian atau status kerja Anda", "tidak dipakai untuk sanksi", dan "hanya untuk memperbaiki masalah teknis" adalah janji organisasi, bukan perilaku aplikasi. PR 3 memasangkannya dengan prosedur tertulis di tabel klaim.

## 6. Test

Tempat pengujian: API lewat HTTP di Postgres, berkas teks awal lewat fungsi murni `document.js`, dan layar lewat Playwright dengan API tiruan.

Test pertama membuktikan temuan dan merah di base PR ini: jawaban sesi tidak memuat teks yang bisa dibandingkan dengan pengaturan server.

### 6.1 API, unit

- `consent-text-drafts.test.js` (baru): untuk tiap berkas teks awal, `prepare()` menghasilkan hash yang sama dengan nilai tetap di migrasi dan `locationWarnings` kosong. Tiap jenis selain latihan punya tepat satu teks awal. Tiap berkas `text` memuat keempat cakupan di 3.7, dan `tna-suara` memuat keempat cakupan suaranya.
- `consent-text-document.test.js`: daftar jenis dan pesan kurung kurawal; kode lama tetap `null` di `parseCode`, ditulis sebagai nilai tetap.
- `voice-config.test.js`: `gemini-vertex` dengan lokasi di luar katalog tidak lagi gagal boot; aturan lain tetap.
- `consent-versi.test.js` dan bagian persetujuan di `voice-prompt.test.js` dihapus bersama konstantanya.

### 6.2 API, integrasi · `persetujuan-dari-katalog.test.js` (baru)

Server dengan pengaturan berbeda dirakit dari variabel lingkungan yang sebenarnya, seperti di `consent-texts.test.js`. Dengan `AI_PROVIDER=stub`, region dan model tidak dibatasi, jadi cakupan apa pun bisa dicoba. Tidak ada versi jenis sungguhan yang dipasang, karena suite lain memakai basis data yang sama.

1. **Bukti temuan.** Sesi Training Needs yang sama dibuka lewat server Singapura, Jakarta, dan profil global. `consentText` menyebut lokasi server itu dan tidak menyebut lokasi lain. Untuk tiap jenis, teks di balik `currentCode` katalog memenuhi hal yang sama. Untuk suara: Mumbai saja, Mumbai dengan cadangan AS, dan sebaliknya.
2. Sesi ukur dampak mendapat teks `tna-dampak`, sesi lain `tna`.
3. Persetujuan dengan kode yang berlaku tersimpan, dan log auditnya memuat kode serta `textHash` yang sama dengan jawaban sesi dan rute baca. Kode lama, kode jenis lain, dan kode untuk pengaturan server lain ditolak 409 `CONSENT_VERSION_OUTDATED`; tanpa kode 400. Tidak ada yang tersimpan.
4. Server dengan `BEDROCK_REGION=eu-west-1`: `consentText` `null`, `POST …/consent` 409 `CONSENT_TEXT_PENDING`, dan sesi tetap `scheduled`.
5. Suara: `voiceAvailable` `false` dan `voiceConsentText` `null` bila lokasinya tidak punya kalimat, walau penyedia dan flag menyala. Setuju dengan mode suara di server itu 409 `CONSENT_TEXT_PENDING`.
6. Setelah persetujuan, jawaban sesi tidak lagi memuat `consentText`.
7. `checkConsentTexts` mencatat jenis yang tertutup di server itu, dan diam di server yang lengkap. Jenis latihan tidak pernah dicatat.

Test modul yang sudah ada diperluas di berkasnya masing-masing: `cca-wawancara`, `dna-wawancara`, dan `lim-wawancara-ulang` (teks per `tier`, penolakan 409, `textHash` di log audit), `b19-suara` (kode suara lama ditolak saat meminta tiket, saat menyambung, dan 409 saat kembali ke suara; percakapan yang sedang berlangsung tetap jalan pada pemeriksaan berkala walau kodenya sudah bukan yang berlaku), `db-app-role` (pengaman turun menolak karena versi dari API, termasuk versi 2 dengan isi yang sama, dan karena persetujuan), `my-karyawan`, dan test lain yang menulis kode lama.

### 6.3 Web, e2e

API tiruan mengisi `consentText` dari berkas teks awal yang sebenarnya, sehingga e2e menampilkan teks yang sama dengan karyawan.

1. Training Needs: topik di atas teks, isi teks, dan kode tampil dari jawaban API, dan kode yang dikirim sama. Dua sesi dengan kalimat lokasi berbeda menampilkan kalimatnya masing-masing. Sesi tanpa target yang meleset tidak menyebut target dan realisasi.
2. Teks berganti di tengah jalan: setuju ditolak 409, layar menampilkan teks dan kode baru, centang terhapus, galatnya dibacakan, dan setuju berikutnya mengirim kode baru.
3. Tanpa teks yang berlaku: pesan "belum terbit", tanpa kotak centang dan tombol mulai.
4. Suara: teks suara dari katalog menjadi deskripsi kotak centangnya, dan tidak menyebut Singapura.
5. Core Competencies, Developmental Needs (dua `tier`), dan wawancara ulang: fakta sesi, teks dari katalog, dan kode yang dikirim.

## 7. Daftar perubahan file

Keempat fase berada di satu PR. Fase 2 menghapus field yang masih dibaca layar sampai fase 3, jadi tidak dirilis terpisah.

**Fase 1, katalog dan teks awal**

- [ ] ubah · `apps/api/src/core/consent-texts/document.js` (jenis, pesan kurung kurawal), `index.js` (`current`, `agree`)
- [ ] baru · `apps/api/migrations/20261225010410-consent-text-drafts.js` dan delapan berkas JSON di folder bernama sama
- [ ] ubah · `apps/api/src/db/undo-guard.js`
- [ ] baru · `apps/api/tests/unit/consent-text-drafts.test.js`; ubah · `tests/unit/consent-text-document.test.js`, `tests/integration/consent-texts.test.js` (pesan), `tests/integration/db-app-role.test.js`

**Fase 2, API**

- [ ] baru · `apps/api/tests/integration/persetujuan-dari-katalog.test.js`
- [ ] ubah · `apps/api/src/app.js`, `modules/tna/index.js`, `modules/dna/index.js`, `modules/cca/index.js`, `modules/lim/index.js` (meneruskan `consentTexts`)
- [ ] ubah · `modules/interviews/index.js`, `modules/cca/interview.js`, `modules/dna/interview.js`, `modules/lim/reinterview.js`, `modules/my/index.js` (3.4)
- [ ] ubah · `modules/voice/index.js`, `modules/voice/eligibility.js`, `apps/api/src/config/env.js` (3.5), `apps/api/src/server.js` (3.9)
- [ ] ubah · `apps/api/src/core/consent/index.js`
- [ ] ubah · `tests/unit/voice-config.test.js`, `tests/unit/voice-prompt.test.js`, test lain yang menulis kode lama (6.2), dan `tests/alur/driver.js` (membaca kode dari sesi seperti klien sungguhan); hapus · `tests/unit/consent-versi.test.js`

**Fase 3, web**

- [ ] baru · `apps/web/src/api/consent-texts.ts` (tipe `ConsentText`), `apps/web/src/components/TeksPersetujuan.vue`
- [ ] ubah · `PersetujuanTna.vue`, `IvSessionView.vue` (meneruskan teks dan mengirim kodenya), `b6-iv/topik.ts`, `InterviewSession.vue`, `DnaInterviewSession.vue`, `ReinterviewSession.vue`
- [ ] ubah · tipe jawaban sesi di `b6-iv/api.ts`, `api/cca.ts`, `api/dna-interview.ts`, `api/lna.ts`, `b15-lim/api.ts`
- [ ] hapus · `apps/web/src/content/consent.ts`
- [ ] baru · `apps/web/e2e/support/teks-persetujuan.ts`; ubah · spek e2e dan API tiruan yang menulis kode lama

**Fase 4, dokumen**

- [ ] ubah · `docs/ewi/teks-persetujuan.md`: jenis sungguhan, teks awal, fakta sesi di luar teks, aturan "benar untuk semua organisasi", lokasi suara tanpa mengubah kode sumber, aturan sebelum mengganti pengaturan AI atau model, dan syarat menyalakan suara
- [ ] ubah · `docs/adr/0006-katalog-teks-persetujuan.md`: teks tanpa isian, katalog sudah dipakai; `docs/adr/0005-lokasi-cadangan-gemini-live.md`: pemeriksaan lokasi pindah ke katalog
- [ ] ubah · `docs/adr/0004-gateway-suara-gemini-live.md` dan `docs/designs/b19-wawancara-suara.md`: "teks v1.0" menjadi "versi terbaru `tna-suara` berstatus `final`"
- [ ] ubah · `docs/ewi/database-role-dan-migrasi.md` (pengaman turun), `.env.example` (catatan di samping pengaturan AI dan suara), `docs/ewi/privasi-audit-pk15.md` (rujukan ke katalog)
- [ ] ubah · `docs/designs/rv-1-4-persetujuan.md`: bagian 0, 3.2, 3.7, dan 9 merujuk ke spek ini

## 8. Risiko dan urutan gabung

| Risiko | Penanganan |
| --- | --- |
| Kalimat "tidak dipakai untuk … keputusan promosi" di `lim` belum benar tanpa PR #96 | PR #96 digabung lebih dulu (syarat gabung 2). Di PR itu, daftar kode teks yang mengizinkan hasilnya dipakai untuk rekomendasi promosi masih kosong, jadi hasil dengan kode `lim-v1.x` tidak dipakai |
| Pengaturan AI server di luar empat cakupan di 3.7 | Sebelum deploy, cocokkan lokasi di baris `AI:` dan `Suara:` pada log boot API dengan tabel di 3.7. Sesudah deploy, `GET /api/platform/consent-texts` menunjukkan `status` tiap jenis. Jenis yang tertutup juga tercatat di log saat boot (3.9) |
| Pengaturan AI diganti saat ada sesi yang sudah disetujui. Sampai PR 3, sesi itu tidak diminta setuju ulang | PR 3 sebaiknya dipasang ke server bersama PR ini. Bila pengaturannya harus diganti sebelum itu, lakukan saat tidak ada wawancara yang berjalan atau analisis yang menunggu. Aturannya ditulis di `docs/ewi/teks-persetujuan.md` bagian 5 |
| Aplikasi dikembalikan ke rilis sebelumnya setelah ada persetujuan baru | Rilis lama tidak memeriksa kode sesi yang sedang berjalan, jadi sesinya berlanjut. Mode suara jatuh ke mengetik. `down` ditolak pengaman |
| Bentrok saat digabung | PR #85, #94, dan #97 mengubah `IvSessionView.vue`; #85 juga `PersetujuanTna.vue`, `topik.ts`, dan `content/consent.ts`; #93 modul CCA, DNA, dan LIM; #96 `core/consent/index.js`; #92 `undo-guard.js`. Yang digabung belakangan mengganti kode teks lama dan field lama di berkasnya; test dan pemeriksaan tipe menunjukkannya |
| Panduan UAT memuat tangkapan layar teks lama | Diperbarui di paket panduan UAT (RV-1.25) |

## 9. Lanjutan

**PR 3:** sesi berjalan dengan kode lama diminta setuju ulang, kecuali `textHash`-nya sama, termasuk persetujuan suara; analisis sesi yang sudah selesai memeriksa bahwa lokasi yang disetujui cocok dengan server; tabel kode lama ke baru; tabel klaim, dengan mekanisme dan test atau prosedur bertanda tangan untuk tiap kalimat fakta, juga yang ditampilkan aplikasi (3.2).

**Paket lain:** RV-3.26 (verifikasi tindakan dan Asisten ELGOS), RV-3.12 (hash di baris persetujuan), RV-2.3 (teks final), RV-2.8 (pencatatan akses).

## 10. Triase review

Laporan: [`docs/designs/egm/rv-1-4/pr2-goldfish_review_report.md`](egm/rv-1-4/pr2-goldfish_review_report.md). Tahap 1 sampai 3 (zoom out, pemahaman, desain) sudah ditriase dan diperbaiki di naskah ini. Tahap 4 (kesiapan implementasi dan kecocokan dengan kode) sedang berjalan.
