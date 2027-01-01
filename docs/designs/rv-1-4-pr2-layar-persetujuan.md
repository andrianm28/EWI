# RV-1.4 · Persetujuan dari satu sumber · PR 2: empat layar membaca teks dari katalog

Status: spek final dan sudah dibangun. Spek dan perubahannya masing-masing melewati satu review dan satu ulangan (triase di bagian 10). Perbedaan kecil antara rancangan dan kode sudah disamakan di sini dan dicatat di `docs/designs/egm/rv-1-4/`. Lanjutan dari [spek PR 1](rv-1-4-persetujuan.md), yang membangun katalog teks persetujuan. Istilah mengikuti [`CONTEXT.md`](../../CONTEXT.md), bagian "Privasi karyawan", dan spek PR 1 bagian 3.1.

Base: branch `claude/project-thread-cpsnet` (PR 1, yaitu PR #102). PR ini PR #105, dibuka sebagai draf di atasnya.

**Syarat gabung:**

1. PR #102 lebih dulu.
2. PR #96 lebih dulu. PR itu membuat hasil wawancara ulang pelatihan tidak dipakai untuk rekomendasi promosi, kecuali teks yang disetujui karyawan mengizinkannya. Tanpa PR itu, kalimat "tidak dipakai untuk … keputusan promosi" di teks wawancara tersebut belum benar.
3. Dua orang menyetujui PR ini di GitHub, salah satunya Andrian, karena PR ini mengubah migrasi dan persetujuan karyawan. Andrian juga menyetujui bagian 3.10 (tanpa flag).
4. Andrian memilih: PR 3 dipasang ke server bersama PR ini (disarankan), atau jeda di antara keduanya diterima. Selama jeda itu, wawancara yang sudah disetujui dengan teks lama ("di Singapura") berjalan terus tanpa diminta setuju ulang, apa pun lokasi AI servernya.
5. PR #92 masuk rilis yang sama. Sebelum PR itu, petunjuk ke AI untuk gap kompetensi masih menulis bahwa skor karyawannya di bawah target. Teks `tna` dan `tna-suara` tidak menyebut hal itu, karena tidak benar untuk semua yang diundang.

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

Bukan tujuan: meminta setuju ulang untuk sesi yang sudah berjalan, dan [tabel janji](../ewi/janji-persetujuan.md) yang memasangkan tiap kalimat fakta dengan test atau prosedurnya ([PR 3](rv-1-4-pr3-setuju-ulang.md)); verifikasi tindakan Improvement Needs dan Asisten ELGOS (RV-3.26); hash di baris persetujuan dan pemeriksaan boot yang lengkap (RV-3.12); teks final (RV-2.3); layar untuk memasang teks.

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

Kalimat undangan di "Hasil saya" berubah dengan alasan yang sama. HR bisa mengundang semua karyawan di satu jabatan, jadi undangannya menyebut `kompetensi "Analisis insiden" di jabatan Anda` atau `target kerja KPI "Waktu respons"`, tanpa "yang skornya di bawah target jabatan" dan "yang belum tercapai".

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
| Kode tidak dikirim | 400 `BAD_REQUEST` "consentVersion wajib diisi (kode teks yang berlaku: tna-v1.1)" |
| Kode lain, termasuk semua kode lama | 409 `CONSENT_VERSION_OUTDATED` "Teks persetujuan sudah berubah. Baca dan setujui teks tna-v1.1. Bila teksnya belum berganti, muat ulang halaman." |

Untuk jenis bersaluran `voice`, pesannya memakai "Teks persetujuan suara" dan `voiceConsentVersion`.

### 3.4 Perubahan di empat modul

Selama langkah persetujuan (`step` `consent`), jawaban sesi untuk karyawan yang diwawancarai memuat `consentText`, hasil `current(kind)`. Di langkah lain, termasuk undangan yang sudah berakhir (`step` `expired`), field itu tidak dikirim.

| Modul | Jawaban sesi | `POST …/consent` |
| --- | --- | --- |
| `modules/interviews` (Training Needs) | `consentText` dan `voiceConsentText` (3.5) | `agree`, lalu simpan |
| `modules/cca/interview.js`, `modules/dna/interview.js`, `modules/lim/reinterview.js` | `consentText` | `agree`, lalu simpan (sebelumnya 400 `CONSENT_VERSION_INVALID`) |

- **Field lama dihapus:** `consentVersionRequired` dan `voiceConsentVersionRequired`. Halaman Training Needs versi lama mengirim ulang kode apa pun yang disebut server di field itu. Bila field itu tetap ada, tab yang terbuka sejak sebelum deploy bisa menyetujui kode baru sambil menampilkan teks lama. Tanpa field itu, halaman lama mengirim kode lama dari konstantanya dan ditolak sampai dimuat ulang.
- Badan permintaan (`consentVersion`, `voiceConsentVersion`) dan kolom basis datanya tidak berubah. Kode baru paling panjang 22 karakter, kolomnya `varchar(64)`.
- Log audit organisasi untuk tiap persetujuan mendapat `textHash` di samping kode teksnya: `{ consentVersion, textHash }`, dan `{ voiceConsentVersion, textHash }` untuk suara. Nama aksinya tidak berubah.
- `modules/my` berhenti mengirim `consentVersionRequired` di daftar undangan. Tidak ada layar yang membacanya.
- `core/consent/index.js` tersisa `ina`, `isAcceptedConsentVersion`, dan daftar teks yang mengizinkan pemakaian untuk promosi dari RV-1.14 (`PROMOTION_USE_CONSENT_VERSIONS`, `consentPermitsPromotionUse`). `apps/web/src/content/consent.ts` dihapus.
- `createApp` meneruskan katalog lewat `deps.consentTexts` ke modul, dan `app.locals.consentTexts` untuk `server.js`. `modules/tna` dan `modules/dna` meneruskannya ke `interviewRouter`.
- **Dua jawaban API disamakan dengan teksnya**, yang menulis bahwa atasan melihat status wawancara dan temuan yang sudah ditinjau HR. Daftar temuan di luar pelatihan (`GET /api/tna/findings/non-training`) menyertakan judul temuan pelatihan yang terkait hanya bila HR sudah meninjaunya, sama seperti daftar temuan lainnya (PM-5). `GET …/sessions/:id` mengirim `summaryState` (sikap karyawan atas ringkasannya) hanya ke karyawan itu dan HR. Tidak ada layar atasan yang memakai nilai itu.

### 3.5 Suara

Alurnya sudah ada ([spek B19](b19-wawancara-suara.md), [ADR 0004](../adr/0004-gateway-suara-gemini-live.md)):

1. Di langkah persetujuan, karyawan memilih "Ketik" atau "Suara". Pilihan "Suara" menampilkan teks `tna-suara` dengan kotak centangnya sendiri, di samping persetujuan utama.
2. Setelah setuju, halaman meminta tiket sekali pakai ke API, lalu menyambung dengan tiket itu ke gateway suara, yaitu WebSocket di API yang meneruskan suara ke Gemini Live.
3. Selama tersambung, gateway memeriksa ulang kelayakan sesi tiap 30 detik.
4. Karyawan bisa pindah ke mengetik, lalu kembali ke suara selama sambungannya terputus karena gangguan.

Yang berubah:

- Suara ditawarkan (`voiceAvailable`) hanya bila penyedianya ada, flag `voice.realtime` menyala, dan `tna-suara` punya teks yang berlaku. Bila tidak, `voiceConsentText` `null` dan hanya "Ketik" yang tersedia.
- Persetujuan suara sebuah sesi sah (`hasVoiceConsent`) bila kode teksnya sama dengan kode `tna-suara` yang berlaku. Ini diperiksa di langkah 2, saat meminta tiket dan saat gateway menerima sambungan, dan saat kembali ke suara di langkah 4. Aturannya ada di satu tempat, `modules/voice/eligibility.js`, yang menerima katalog. `modules/interviews` memakai fungsi yang sama, tidak lagi `core/consent`. Galatnya tetap: 409 `INVALID_STATE` untuk tiket, kode tutup 4409 untuk sambungan.
- **Percakapan yang sedang berlangsung tidak terputus oleh versi baru.** Pemeriksaan di langkah 3 memanggil `assertVoiceEligible` dengan `checkConsentText: false`. Versi baru berlaku pada sambungan berikutnya.
- Kembali ke suara (langkah 4) lewat `POST …/voice/switch`:

  | Persetujuan suara di sesi | Kode di permintaan | Jawaban |
  | --- | --- | --- |
  | Sah | Tidak dibaca | Pindah ke suara |
  | Pernah diberikan, kodenya tidak lagi berlaku | Tidak ada, seperti halaman sekarang | 409 `CONSENT_VERSION_OUTDATED` "Teks persetujuan suara sudah berubah. Lanjutkan dengan mengetik." (sebelumnya 400) |
  | Pernah diberikan, kodenya tidak lagi berlaku | Ada | `agree`. Bila diterima, kode baru disimpan dan masuk log audit beserta `textHash` |
  | Belum pernah diberikan | Ada atau tidak | `agree`, seperti baris di atas |

  Setelah 409 halaman memuat ulang sesi, dan tombol "Kembali ke suara" hilang. Baris ketiga tidak dipakai layar mana pun. Rute ini tetap menerimanya menurut spek B19 bagian 7.1, dan setuju ulang di [PR 3](rv-1-4-pr3-setuju-ulang.md) tidak memakainya.
- **Syarat menyalakan suara untuk tenant sungguhan tidak berubah artinya.** ADR 0004 dan spek B19 menulis "sampai teks v1.0 terbit". Sekarang itu berarti: versi terbaru `tna-suara` di katalog berstatus `final`, dan DPIA serta DPA sudah memuat transfer ke AS (ADR 0005). `tna-suara-v1` berstatus `draft`, jadi `voice.realtime` tetap mati untuk tenant sungguhan. Aplikasi tidak memaksakan aturan ini, seperti sebelumnya.
- Sesi suara dengan kode lama `tna-voice-consent-id-v0.3` tidak bisa menyambung suara lagi dan dilanjutkan dengan mengetik, seperti saat v0.2 dicabut. Setuju ulang untuk sesi yang berjalan ada di PR 3.
- Pemeriksaan saat boot di `config/env.js` yang membandingkan `VOICE_LOCATION` dengan konstanta dihapus bersama konstantanya. Lokasi tanpa kalimat di katalog membuat suara tidak ditawarkan, bukan aplikasi gagal menyala (ADR 0006). Aturan lain untuk `VOICE_LOCATION` tetap.

### 3.6 Teks awal lewat migrasi data

Migrasi `20261225010410-consent-text-drafts.js` memasang versi 1 untuk kedelapan jenis, supaya wawancara tidak tertutup setelah deploy.

- Dokumennya delapan berkas JSON di [`apps/api/migrations/20261225010410-consent-text-drafts/`](../../apps/api/migrations/20261225010410-consent-text-drafts/), dalam bentuk yang sama dengan yang diterima API (spek PR 1 bagian 3.2). Berkas ini juga menjadi contoh untuk versi berikutnya. `sequelize-cli` hanya menjalankan berkas `.js` di tingkat teratas folder migrasi, dan image API memuat seluruh foldernya.
- `up` mengubah kedelapan dokumen ke bentuk kanonik dan mencocokkan hash-nya dengan nilai tetap di migrasi. Setelah semuanya cocok, kedelapan baris dipasang dengan `INSERT` biasa ke `consent_texts (kind, sequence, document, hash, legal_status)` dalam satu transaksi, jadi migrasi yang gagal tidak meninggalkan sebagian baris. Hash yang berbeda menggagalkan migrasi, sehingga berkas yang diubah setelah rilis ketahuan. Baris yang sudah ada juga menggagalkannya, dan tidak ada yang tertimpa. Fungsi kanoniknya salinan beku di migrasi, supaya migrasi tidak bergantung pada kode aplikasi yang bisa berubah.
- `down` menghapus tepat kedelapan baris itu dalam satu transaksi. Tabelnya hanya bisa ditambah, jadi transaksi itu memakai mode pemeliharaan dari PR 1 (`SET LOCAL ewi.audit_maintenance = 'on'`), yang hanya berlaku untuk pemilik tabel.
- **Pengaman turun** (`db/undo-guard.js`, dijalankan `npm run migrate:undo` sebelum `down`) untuk migrasi ini dan migrasi katalog dari PR 1 menolak bila ada versi jenis sungguhan selain kedelapan teks awal, atau ada persetujuan yang kode teksnya menunjuk versi di katalog: `consent_version` dan `voice_consent_version` di `lna_interview_sessions`, serta `consent_version` di `cca_assignments`, `dna_assignments`, dan `lim_reinterviews`. Teks awal dikenali dari nomor urut 1 dan hash-nya. Versi 2 dengan isi yang sama dihitung sebagai versi lain. Di basis data yang baru dimigrasi, kedua hitungannya nol, jadi langkah naik, turun, naik di CI tetap jalan. Keduanya lewat `rowsCheck` yang sudah ada, dengan label "versi teks persetujuan selain teks awal" dan "persetujuan yang menunjuk katalog":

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
- **Kalimat fakta dicocokkan dengan kode sumber saat ditulis.** Pengecualiannya kalimat promosi di `lim`, yang baru benar setelah PR #96, dan empat janji organisasi di bagian 5. [Tabel janji](../ewi/janji-persetujuan.md) lengkap, termasuk kalimat fakta sesi di 3.2, ada di PR 3.
- Pernyataan di samping kotak centang tidak berubah.

Yang berbeda dari teks di layar sekarang:

| Jenis | Sekarang | Di teks awal | Alasan |
| --- | --- | --- | --- |
| Semua, kecuali suara | "…di Singapura" | Kalimat lokasi AI menurut cakupan server, di bawah | P0-2, B-1, C-1, F-01, H-01, LEG-2, DK-6 |
| `tna`, `tna-dampak`, `dna-*` | Tujuan menyebut nama kompetensi, target, atau jabatan | Tujuan umum | 3.2 |
| `tna` | Target dan realisasi hanya disebut di kalimat topik | "Asisten AI memakai topik wawancara ini, daftar kompetensi jabatan Anda, dan, bila ada, target kerja Anda yang belum tercapai beserta angkanya." | Data itu memang dikirim ke AI (`ai/prompts.js`), jadi ikut disetujui. Daftar kompetensinya memuat skor yang diharapkan untuk jabatan itu. Skor karyawan tidak dikirim dan tidak disebut: HR bisa mengundang semua karyawan di satu jabatan, termasuk yang skornya sudah memenuhi target atau belum dinilai |
| `tna-dampak` | (tidak ada) | "Asisten AI memakai topik wawancara ini dan daftar kompetensi jabatan Anda." | Sama. Angka target kerja dan keterangan tentang skor karyawan tidak dikirim pada sesi ukur dampak |
| `tna-suara` | (tidak ada) | "Google Gemini Live juga menerima topik wawancara ini, daftar kompetensi jabatan Anda, dan, bila ada, target kerja Anda yang belum tercapai beserta angkanya." | Sama, dan penerimanya berbeda dari wawancara ketik |
| `tna`, `tna-dampak` | "Anda bercakap lewat teks" | "Anda bercakap" | Teks yang sama dibaca karyawan yang memilih suara |
| `tna`, `tna-dampak` | "AI menyusun ringkasan, temuan, dan rekomendasi" | "AI menyusun temuan dari jawaban Anda. Temuan bisa memuat kutipan singkat dari jawaban Anda." | Hasil wawancara adalah temuan, dan AI diminta menyertakan buktinya. Ringkasan yang diperiksa karyawan berisi temuan yang sama, dan rekomendasi course dibuat di langkah lain |
| `tna`, `tna-dampak` | "Anda: seluruh percakapan, ringkasan, dan rekomendasi untuk Anda" | "Anda: seluruh percakapan, dan rencana belajar yang dibuat HR dari temuan itu" | Transkripnya terlihat di halaman sesi pada semua susunan flag. Rencananya terlihat di "Rencana belajar", atau di halaman Training Needs bila `learner.home` mati. Bila `module.li` mati (profil tahap ukur, RV-1.14), rencana tidak bisa dibuat dan tidak tampil. Daftar temuannya sendiri tidak punya menu saat `learner.home` menyala, jadi tidak dijanjikan |
| `tna`, `tna-dampak` | "Atasan langsung dan HR: ringkasan dan temuan" | HR: status wawancara, temuan, dan catatan untuk HR. Atasan langsung: status wawancara, temuan yang sudah ditinjau HR, serta rencana belajar karyawan dan kemajuannya | Yang dilihat keduanya berbeda. Rencana belajar bawahan langsung tampil di layar atasan (`GET /api/tna/plan-items`), dan atasan bisa mengubah statusnya |
| `tna`, `tna-dampak` | (tidak ada) | "Penanggung jawab tindakan perbaikan dan atasannya: tindakan yang dibuat HR dari temuan itu, termasuk judul temuannya" | Penanggung jawabnya bisa orang lain di organisasi, HR bisa memberi akses baca ke atasannya, dan judul tindakannya berasal dari judul temuan |
| `tna`, `tna-dampak` | "Tim teknis ETA: …, dan setiap akses tercatat" | "Tim teknis ETA (Elite Academy): hanya untuk memperbaiki masalah teknis" | Kalimat tentang pencatatan masuk bersama RV-2.8 |
| `cca-*`, `dna-*` | "Anda: seluruh percakapan dan ringkasan" | "Anda: percakapan selama wawancara berlangsung, dan ringkasannya" | Setelah ringkasan dibuat, layarnya hanya menampilkan ringkasan |
| `lim` | "Anda: seluruh percakapan" | "Anda: percakapan selama wawancara berlangsung" | Setelah selesai, layarnya hanya menampilkan ucapan terima kasih |
| `cca-karyawan` | "HR: hanya angka gabungan seluruh karyawan" | "HR: status selesai atau belum, dan angka gabungan seluruh karyawan" | HR juga melihat hitungan karyawan yang selesai per tim |
| `dna-posisi` | "Anda memeriksa ringkasan sebelum dikirim" | Ditambah "Setelah Anda mengirimnya, AI mengusulkan skor per kompetensi dari seluruh percakapan, bukan dari ringkasan itu. HR meninjau usulan skor itu sebelum dipakai." | Skornya dihitung setelah wawancara dikirim, dari transkrip |
| `dna-posisi` | "HR: usulan skor per kompetensi dan alasan singkatnya" | Ditambah "status selesai atau belum" dan "yang bisa memuat kutipan singkat dari jawaban Anda" | HR melihat siapa yang sudah selesai, dan AI diminta menulis bukti dari jawaban karyawan |
| `cca-pimpinan` | "HR: ringkasan per tema" | "HR: status selesai atau belum, ringkasan per tema, dan angka kesepakatan para pimpinan" | HR melihat status tiap pimpinan, dan angka itu di kartu Sintesis AI |
| `dna-validasi` | "HR: usulan perubahan kamus" | "HR: status selesai atau belum, dan usulan perubahan kamus beserta alasan singkat yang diringkas AI dari jawaban Anda" | HR juga melihat status dan alasan itu |
| `lim` | "HR: skor dan alasan singkat per kompetensi" | Ditambah "status selesai atau belum" | Antrean HR menampilkan status tiap karyawan |
| `lim` | "Atasan Anda: hanya angka gabungan tim" | "Atasan Anda: jumlah anggota tim yang sudah diwawancara dan angka rata-rata tim per kompetensi, bukan percakapan atau alasan skor Anda. Bila rata-rata sebuah kompetensi baru berasal dari Anda sendiri, angkanya sama dengan skor Anda." | Disamakan dengan yang tampil di layar atasan ([spek B15](b15-impact-measurement.md) bagian 6.5) |
| `tna-suara` | "…bukan oleh Claude di Singapura seperti wawancara ketik" | Dihapus | Teks suara tidak menyebut lokasi wawancara ketik (spek PR 1 bagian 3.3 butir 7) |

Lama penyimpanan, batas waktu jawaban HR, dan alamat kontak tidak ditulis, karena itu keputusan legal dan HR (RV-2.3).

Kalimat lokasi AI jenis `text`, dengan awalan "Percakapan Anda diproses oleh model AI Claude melalui Amazon Web Services" ("Percakapan diproses …" selain di `tna` dan `tna-dampak`, seperti sekarang):

| Cakupan | Lanjutannya |
| --- | --- |
| `in-region:ap-southeast-1` | " di Singapura." |
| `in-region:ap-southeast-3` | " di Jakarta, Indonesia." |
| `cross-region:apac` | ". Pemrosesannya bisa terjadi di pusat data AWS di negara lain di Asia Pasifik." |
| `cross-region:global` | ". Pemrosesannya bisa terjadi di pusat data AWS di negara lain, termasuk Amerika Serikat dan Eropa." |

Server dengan AI Bedrock hanya menyala dengan salah satu dari empat cakupan ini, kecuali `AI_ALLOWED_REGIONS` diisi region lain atau `AI_ALLOW_CROSS_REGION=true` membuka profil lain (misalnya `eu`) dan region lain. Kalimat untuk profil global berasal dari draf legal. Bagian "Permintaan dikirim lewat Singapura" di draf itu tidak dibawa, karena cakupan `cross-region:global` tidak memuat region asal, sehingga kalimatnya bisa salah di server yang memakai Jakarta.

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

- **Props:** `text` (isi `consentText`, atau `null`), `id` kotak centang, `titleClass` untuk judul. Atribut lain, misalnya `data-testid`, diteruskan ke kotak centang.
- **`v-model` komponen berisi kode teks yang dicentang,** atau teks kosong bila tidak dicentang. Layar mengirim nilai itu, jadi kode yang dikirim selalu kode teks yang dicentang. Kotak centangnya memakai `:checked="model === text.code"`, sehingga centangnya hilang sendiri saat kode teks berganti. (`v-model` dengan `:true-value` di kotak centang tidak dipakai: Vue 3.5 tidak memperbarui centang bila hanya `true-value` yang berganti.)
- **Id isi teks:** `<id>-text`, misalnya `iv-voice-consent-text` seperti sekarang. Kotak centang suara menunjuknya lewat `aria-describedby`, yang ikut diteruskan. Kotak centang utama tidak, karena teksnya panjang dan sudah dibaca sebagai bagian halaman.
- **Urutan tampil:** judul (`h2`), isi teks (subjudul `h3`, paragraf, daftar), kotak centang dengan pernyataannya, slot untuk "Cara menjawab" dan tombol, lalu kode teks dengan ukuran huruf kecil. Sama dengan susunan sekarang. Paragraf fakta sesi (3.2) ditulis layarnya sendiri di atas komponen.
- **Isi teks dirender sebagai teks biasa**, tanpa `v-html`. `**tebal**` menjadi `<strong>`.
- **Bila `text` `null`:** hanya "Teks persetujuan untuk wawancara ini belum terbit. Hubungi HR." Tanpa kotak centang dan tanpa isi slot, jadi tidak ada tombol mulai.
- **Teks berganti di tengah jalan** terlihat saat server menjawab 409: keempat layar sudah memuat ulang sesi sesudahnya, dan teks baru datang bersama sesi itu. Yang dibandingkan saat "Mulai" ditekan adalah kode yang dicentang dengan kode teks yang tampil.
- **Pilihan "Suara" hanya dihitung selama `voiceConsentText` ada.** Bila teks suaranya hilang setelah sesi dimuat ulang, pilihannya kembali ke "Ketik" dan izin mikrofon tidak diminta.
- **Yang terkirim adalah yang masih disetujui setelah izin mikrofon dijawab.** Jendela izin browser bisa terbuka lama, dan selama itu pilihan di layar tetap bisa diubah. Karena itu centang dan pilihan "Suara" diperiksa lagi sesudahnya. Bila ada yang berubah, atau karyawan menekan "Tidak sekarang", tidak ada yang dikirim dan mikrofonnya langsung dimatikan. Karyawan yang pindah ke "Ketik" tidak perlu menunggu izin itu dijawab untuk memulai.
- **Mikrofon mati begitu wawancaranya ditinggalkan.** Mikrofon dipegang `IvSessionView` sejak sebelum persetujuannya dikirim, jadi menutup halaman atau pindah ke wawancara lain mematikannya, juga selagi server belum menjawab. Jawaban yang datang setelah karyawan pindah tidak mengubah wawancara yang baru dibuka. `PanelSuara`, yang meminta izinnya sendiri setelah halaman dimuat ulang, memeriksa hal yang sama setelah izinnya dijawab.

Id dan `data-testid` yang dipakai test dan panduan UAT tidak berubah: `iv-consent`, `iv-voice-consent`, `cc-consent`, `dn-consent`, `wu-consent`, `consent-check`, `voice-consent-check`.

### 3.9 Log galat saat boot

Setelah aplikasi dirakit, `server.js` memanggil `checkConsentTexts(app.locals.consentTexts)` tanpa menunggunya. Fungsi itu ada di `server.js` seperti `checkDbRole`, membaca `overview()` dari PR 1, dan mencatat dengan `console.error` satu baris untuk tiap jenis selain latihan (dibaca dari `KINDS`) yang `status`-nya `no_version` atau `no_matching_location`:

```
Teks persetujuan <jenis>: <sebab>. <akibat> sampai teksnya dipasang (docs/ewi/teks-persetujuan.md).
```

| Bagian | Isi |
| --- | --- |
| Sebab, `no_version` | `belum ada versi` |
| Sebab, `no_matching_location` | `tidak ada kalimat lokasi untuk pengaturan AI server ini (cross-region:eu)`, dengan cakupan server untuk saluran jenis itu |
| Akibat, saluran `text` | `Wawancaranya tertutup` |
| Akibat, saluran `voice` | `Pilihan Suara tidak ditawarkan` |

Suara yang sengaja dimatikan (`channel_off`) tidak dicatat. Aplikasi tetap menyala, karena memasang teksnya butuh API yang hidup. Bila `overview()` sendiri gagal, galatnya dicatat dan aplikasi tetap jalan. Pemeriksaan boot yang lengkap, termasuk hash di baris persetujuan, tetap di RV-3.12.

### 3.10 Flag

**Pengecualian flag** (CLAUDE.md aturan 3, alasan yang sama dengan spek PR 1 bagian 3.8). Tidak ada flag baru: flag yang mati akan mengembalikan kalimat lokasi yang salah. Persetujuan Andrian adalah syarat gabung. Mengembalikan perilaku lama berarti mengembalikan PR ini.

## 4. Alternatif yang ditimbang

1. **Isian di dalam teks** (`{kompetensi}`, garis besar di spek PR 1 bagian 9). Kalimat tujuan bisa menyebut nama kompetensi. Ditolak karena satu kode teks lalu mewakili banyak teks: nilai isian harus ikut disimpan sebagai bukti, daftar isian per jenis harus dijaga di kode sumber dan di dokumen legal, dan nama dari data tenant masuk ke tengah kalimat yang disahkan legal. Pesan "kurung kurawal belum didukung" di PR 1 menjadi larangan biasa: "kurung kurawal tidak boleh dipakai".
2. **Jenis per topik** (`tna-kompetensi`, `tna-target`). Tanpa isian, isinya sama persis dengan `tna`. Ditolak.
3. **Sesi hanya menyebut kode teks, layar mengambil isinya lewat `GET /api/consent-texts/:code`** (garis besar di spek PR 1 bagian 3.7 dan 9). Ditolak karena menambah permintaan kedua di tiap layar, keadaan memuat dan gagal memuat, dan jawaban terlambat setelah teks berganti, tanpa keuntungan: modul sudah memegang teks lengkapnya saat menghitung kode yang berlaku. Sumbernya tetap katalog yang sama. Rute itu tetap ada untuk membaca teks yang pernah disetujui menurut kodenya.
4. **Versi 1 dipasang lewat API setelah deploy.** Tidak ada migrasi data. Ditolak karena wawancara tertutup di antara deploy dan pemasangan, juga di tiap stack uji dan CI.
5. **Teks bawaan di kode sumber bila katalog kosong.** Ditolak karena teks kembali punya dua sumber.
6. **Kolom `source`** untuk membedakan versi dari migrasi dan dari API (garis besar PR 1). Tidak diperlukan: versi 1 jenis sungguhan selalu dari migrasi, karena API menolak nomor yang sudah dipakai.
7. **Cara memasang kembali versi lama sebagai riwayat** setelah basis data dipulihkan. Tidak diperlukan: teks dan persetujuan yang menunjuknya ada di basis data yang sama, jadi backup lama kehilangan keduanya sekaligus. Buktinya tetap di arsip dokumen legal.

## 5. Asumsi

- AWS Bedrock tidak memakai masukan dan keluaran untuk melatih model ([AWS re:Post](https://repost.aws/knowledge-center/amazon-bedrock-model-data-use)), dan Google Cloud tidak memakai data pelanggan untuk melatih model tanpa izin ([Google Cloud](https://cloud.google.com/security/compliance/ai-trust-and-transparency)). AWS bisa menyimpan masukan dan keluaran sampai 30 hari untuk deteksi penyalahgunaan ([dokumentasi Bedrock](https://docs.aws.amazon.com/bedrock/latest/userguide/data-retention.html)), jadi teks awal tidak menulis bahwa AWS tidak menyimpannya. Catatan ini diteruskan ke legal di RV-2.3.
- `[⚠️ BELUM TERVERIFIKASI]` Pengaturan AI tiap server (RV-0.7). Aplikasi membacanya dari konfigurasi. Staging dan produksi yang memakai cakupan di 3.7 langsung punya teks yang berlaku setelah migrasi.
- Sesi yang sudah disetujui dengan kode lama berjalan terus dengan mengetik sampai PR 3. Diterima atau tidaknya jeda itu diputuskan Andrian (syarat gabung 4).
- Catatan untuk legal (RV-2.3): course di rencana belajar yang ditugaskan HR dikirim ke EliteMentor beserta ID karyawan dan emailnya. Teks awal tidak menyebutnya, karena pengiriman itu terjadi setelah HR menyusun rencana belajar dan tidak memuat isi wawancara. Legal memutuskan apakah teks final perlu menyebutnya.
- `[⏳ DITERIMA]` Empat kalimat adalah janji organisasi, bukan perilaku aplikasi: "tidak berdampak pada penilaian atau status kerja Anda", "tidak dipakai untuk sanksi", "hanya untuk memperbaiki masalah teknis", dan "Anda bisa menarik persetujuan, meminta salinan, atau meminta data Anda dikoreksi atau dihapus dengan menghubungi HR". PR 3 memasangkannya dengan [prosedur tertulis](../ewi/prosedur-janji-persetujuan.md) yang ditandatangani. Untuk kalimat terakhir, layar HR yang melayani permintaan itu ada di RV-3.29.

## 6. Test

Tempat pengujian: API lewat HTTP di Postgres, berkas teks awal lewat fungsi murni `document.js`, dan layar lewat Playwright dengan API tiruan.

Test pertama membuktikan temuan dan merah di base PR ini: jawaban sesi tidak memuat teks yang bisa dibandingkan dengan pengaturan server.

### 6.1 API, unit

- `consent-text-drafts.test.js` (baru): untuk tiap berkas teks awal, `prepare()` menghasilkan hash yang sama dengan nilai tetap di migrasi dan `locationWarnings` kosong. Tiap jenis selain latihan punya tepat satu teks awal. Tiap berkas `text` memuat keempat cakupan di 3.7, dan `tna-suara` memuat keempat cakupan suaranya.
- `consent-text-document.test.js`: daftar jenis dan pesan kurung kurawal; kode lama tetap `null` di `parseCode`, ditulis sebagai nilai tetap.
- `db-roles.test.js`: kedua migrasi katalog punya pengaman turun, dan menolak atau tidak menolak sesuai hitungannya (kueri palsu, pola yang sudah ada di berkas itu).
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

Yang dilihat atasan (3.4) diuji di `business-rules-live` (judul temuan terkait untuk keempat status tinjauan, sebagai atasan dan HR) dan `interview-summary` (`summaryState` untuk karyawan, HR, dan atasan).

Test modul yang sudah ada diperluas di berkasnya masing-masing: `cca-wawancara`, `dna-wawancara`, dan `lim-wawancara-ulang` (teks per `tier`, penolakan 409, `textHash` di log audit), `b19-suara` (kode suara lama ditolak saat meminta tiket, saat menyambung, dan 409 saat kembali ke suara; percakapan yang sedang berlangsung tetap jalan pada pemeriksaan berkala walau kodenya sudah bukan yang berlaku), `my-karyawan`, dan test lain yang menulis kode lama.

SQL pengaman turun diuji di `db-app-role` pada Postgres. Suite lain memakai basis data yang sama, jadi hitungannya dibaca dalam satu transaksi `REPEATABLE READ` yang dibatalkan di akhir: angka sebelum dan sesudah menambah satu baris dibandingkan. Versi 2 `tna` dengan isi yang sama menambah satu versi, sesi dengan kode `tna-v1.1` menambah satu persetujuan, dan sesi dengan kode lama tidak menambah apa pun.

Pemeriksaan berkala suara berjalan tiap 30 detik. `createApp` menerima `voiceLimits` untuk test, supaya selangnya bisa dipendekkan.

### 6.3 Web, e2e

API tiruan mengisi `consentText` dari berkas teks awal yang sebenarnya, sehingga e2e menampilkan teks yang sama dengan karyawan.

1. Training Needs: topik di atas teks, isi teks, dan kode tampil dari jawaban API, dan kode yang dikirim sama. Dua sesi dengan kalimat lokasi berbeda menampilkan kalimatnya masing-masing. Sesi tanpa target yang meleset tidak menyebut target dan realisasi.
2. Teks berganti di tengah jalan: setuju ditolak 409, layar menampilkan teks dan kode baru, centang terhapus, galatnya dibacakan, dan setuju berikutnya mengirim kode baru.
3. Tanpa teks yang berlaku: pesan "belum terbit", tanpa kotak centang dan tombol mulai.
4. Suara: teks suara dari katalog menjadi deskripsi kotak centangnya, dan tidak menyebut Singapura. Bila teks suaranya hilang setelah 409, pilihan kembali ke "Ketik" dan setuju berikutnya mengirim mode teks. Selagi izin mikrofon diminta, pindah ke "Ketik", melepas centang suara, atau menekan "Tidak sekarang" membuat persetujuannya tidak terkirim dan mikrofonnya dimatikan, dan wawancara ketik bisa dimulai tanpa menjawab izinnya. Mikrofon juga mati bila halaman ditinggalkan atau karyawan pindah ke wawancara lain, selagi persetujuannya dikirim maupun selagi bersuara, dan bila "Ketik saja" ditekan selagi panel suara meminta izin.
5. Core Competencies, Developmental Needs (dua `tier`), dan wawancara ulang: fakta sesi, teks dari katalog, dan kode yang dikirim.
6. Kalimat tentang siapa melihat apa, sekurangnya satu untuk tiap jenis yang bersaluran `text`, ditulis utuh di test. Mengubah kalimat itu di berkas teks awal menggagalkan test-nya.

## 7. Daftar perubahan file

Keempat fase berada di satu PR. Fase 2 menghapus field yang masih dibaca layar sampai fase 3, jadi tidak dirilis terpisah. Folder test API adalah `apps/api/tests`, folder e2e adalah `apps/web/e2e`.

**Fase 1, katalog dan teks awal**

- [x] ubah · `apps/api/src/core/consent-texts/document.js` (jenis, pesan kurung kurawal), `index.js` (`current`, `agree`)
- [x] baru · `apps/api/migrations/20261225010410-consent-text-drafts.js` dan delapan berkas JSON di folder bernama sama
- [x] ubah · `apps/api/src/db/undo-guard.js`
- [x] baru · `unit/consent-text-drafts.test.js`
- [x] ubah · `unit/consent-text-document.test.js`, `unit/db-roles.test.js`, `integration/consent-texts.test.js` (daftar jenis dan pesan), `integration/db-app-role.test.js`

**Fase 2, API**

- [x] baru · `integration/persetujuan-dari-katalog.test.js`
- [x] ubah · `apps/api/src/app.js`, `modules/tna/index.js`, `modules/dna/index.js`, `modules/cca/index.js`, `modules/lim/index.js` (meneruskan `consentTexts`; `voiceLimits` di `app.js`)
- [x] ubah · `modules/interviews/index.js`, `modules/cca/interview.js`, `modules/dna/interview.js`, `modules/lim/reinterview.js`, `modules/my/index.js` (3.4)
- [x] ubah · `modules/interviews/summary.js` dan `apps/api/src/db/lna-stores.js` (yang dilihat atasan, 3.4), `docs/designs/b6-wawancara-akar-masalah.md` (A11)
- [x] ubah · `modules/voice/index.js`, `modules/voice/eligibility.js` dan `README.md`-nya, `apps/api/src/config/env.js` (3.5), `apps/api/src/server.js` (3.9)
- [x] ubah · `apps/api/src/core/consent/index.js`
- [x] ubah · `unit/voice-config.test.js`, `unit/voice-prompt.test.js`, `unit/interview-summary.test.js`; hapus · `unit/consent-versi.test.js`
- [x] ubah · test yang menulis kode lama: `alur/driver.js` (membaca kode dari sesi seperti klien sungguhan), dan di `integration/`: `alur-impact-measurement`, `b19-suara`, `business-rules-live`, `cca-wawancara`, `dna-wawancara`, `interview-summary`, `lim-wawancara-ulang`, `my-karyawan`, `poc-dna-tna`, `privacy-audit`
- Tidak berubah · `integration/b19-suara-store.test.js`, yang menguji penyimpanan tanpa memeriksa kode

**Fase 3, web**

- [x] baru · `apps/web/src/api/consent-texts.ts` (tipe `ConsentText`), `apps/web/src/components/TeksPersetujuan.vue`
- [x] ubah · `PersetujuanTna.vue`, `IvSessionView.vue` (meneruskan teks dan mengirim kodenya), `PanelSuara.vue` (izin mikrofon yang terlambat dijawab), `b6-iv/topik.ts`, `InterviewSession.vue`, `DnaInterviewSession.vue`, `ReinterviewSession.vue`, dan `b6-iv/iv.css` (jarak antarblok di dalam pembungkus isi teks)
- [x] ubah · tipe jawaban sesi di `b6-iv/api.ts`, `api/cca.ts`, `api/dna-interview.ts`, `api/lna.ts`, `b15-lim/api.ts`
- [x] hapus · `apps/web/src/content/consent.ts`
- [x] baru · `support/teks-persetujuan.ts`
- [x] ubah · API tiruan: `support/wawancara.ts`, `support/demo-modul.ts`, `support/hasil-saya.ts`
- [x] ubah · spek e2e: `alur/jalur-utama`, `b8-karyawan`, `cca-wawancara`, `dn1-wawancara`, `iv`, `iv-suara`, `lim-wawancara-ulang`, `poc-dna-tna`

**Fase 4, dokumen**

- [x] ubah · `docs/ewi/teks-persetujuan.md`: jenis sungguhan, teks awal, fakta sesi di luar teks, aturan "benar untuk semua organisasi", lokasi suara tanpa mengubah kode sumber, syarat menyalakan suara, dan langkah menutup wawancara, mengganti pengaturan AI atau model, dan memulihkan basis data
- [x] ubah · `docs/adr/0006-katalog-teks-persetujuan.md`: teks tanpa isian, katalog sudah dipakai; `docs/adr/0005-lokasi-cadangan-gemini-live.md`: pemeriksaan lokasi pindah ke katalog
- [x] ubah · `docs/adr/0004-gateway-suara-gemini-live.md`: "teks v1.0" menjadi "versi terbaru `tna-suara` berstatus `final`"
- [x] ubah · `CONTEXT.md`: istilah "Wawancara ukur dampak"
- [x] ubah · `docs/designs/b19-wawancara-suara.md` dan `docs/designs/b19b-lokasi-suara-cadangan.md`: catatan di awal dokumen yang menyebut bagian persetujuan suara dan pemeriksaan boot yang digantikan spek ini
- [x] ubah · `docs/ewi/database-role-dan-migrasi.md` (pengaman turun), `.env.example` di root dan `docs/ewi/ai-teks.md` (catatan di samping pengaturan AI: pasang teksnya dulu), `docs/ewi/privasi-audit-pk15.md` (rujukan ke katalog)
- [x] ubah · `docs/designs/rv-1-4-persetujuan.md`: bagian 0, 3.2, 3.7, dan 9 merujuk ke spek ini
- Diteruskan ke thread infra, pemilik berkasnya · catatan yang sama di `deploy/vps/.env.example` dan `docs/infra/vps-etavm2.md`
- Tidak berubah · bagian di spek modul lama yang menyebut kode persetujuan sebelumnya (`b6`, `b8`, `b10`, `b15`, `dn1`, `pd-2b`). Itu riwayat rancangan saat modulnya dibuat

## 8. Risiko dan urutan gabung

| Risiko | Penanganan |
| --- | --- |
| Kalimat "tidak dipakai untuk … keputusan promosi" di `lim` belum benar tanpa PR #96 | PR #96 digabung lebih dulu (syarat gabung 2). Di PR itu, daftar kode teks yang mengizinkan hasilnya dipakai untuk rekomendasi promosi masih kosong, jadi hasil dengan kode `lim-v1.x` tidak dipakai |
| Pengaturan AI server di luar empat cakupan di 3.7 | Sebelum deploy, cocokkan lokasi di baris `AI:` dan `Suara:` pada log boot API dengan tabel di 3.7. Sesudah deploy, `GET /api/platform/consent-texts` menunjukkan `status` tiap jenis. Jenis yang tertutup juga tercatat di log saat boot (3.9) |
| Wawancara yang sedang berjalan saat deploy disetujui dengan teks lama "di Singapura", dan sampai PR 3 tidak diminta setuju ulang | Syarat gabung 4 |
| Pengaturan AI diganti saat ada sesi yang sudah disetujui. Sampai PR 3, sesi itu juga tidak diminta setuju ulang | Lokasi wawancara ketik diganti hanya saat tidak ada wawancara yang berjalan atau analisis yang menunggu, dengan wawancara ditutup sampai lokasi barunya terpasang. Cara menghitung, menutup, dan memeriksanya ada di `docs/ewi/teks-persetujuan.md` bagian 5. Sejak [PR 3](rv-1-4-pr3-setuju-ulang.md) wawancaranya tidak perlu ditutup lagi |
| Basis data dipulihkan dari backup yang lebih lama dari teks terbaru | Versi lama berlaku lagi dan tetap berstatus `active`. Prosedur di `docs/ewi/teks-persetujuan.md` bagian 5 menutup wawancara, memasang ulang versi yang hilang, dan membandingkannya dengan arsip |
| Aplikasi dikembalikan ke rilis sebelumnya setelah ada persetujuan baru | Rilis lama tidak memeriksa kode sesi yang sedang berjalan, jadi sesinya berlanjut. Mode suara jatuh ke mengetik. `down` ditolak pengaman |
| Bentrok saat digabung | Percobaan gabung 25 Des 2026 dengan PR lain yang masih terbuka. Bentrok: #92 dan #104 (`undo-guard.js`), #93 (modul CCA, DNA, dan LIM), #94 dan #97 (`modules/interviews/index.js` dan e2e-nya), #95 dan #96 (`core/consent/index.js`), #103 (test suara). Tanpa bentrok: #85–#88, #90, #91, dan #99–#101. Yang digabung belakangan mengganti kode teks lama dan field lama di berkasnya; test dan pemeriksaan tipe menunjukkannya |
| Panduan UAT memuat tangkapan layar teks lama | Diperbarui di paket panduan UAT (RV-1.25) |

## 9. Lanjutan

**PR 3** terdiri dari dua bagian.

*Setuju ulang.* Sesi berjalan yang teksnya sudah tidak berlaku diminta setuju ulang sebelum percakapannya dikirim lagi ke AI, kecuali `textHash`-nya sama. Untuk sesi yang sudah selesai, yang diperiksa hanya apakah lokasi yang disetujui cocok dengan server. Aturan tiap pemanggil:

| Yang mengirim percakapan ke AI | Aturannya |
| --- | --- |
| Permintaan karyawan pada sesi berjalan: `…/turns` di keempat modul (di wawancara ulang termasuk giliran yang menilai skornya), `…/summary` di Training Needs, Core Competencies, dan Developmental Needs, dan `…/voice/switch` ke mengetik | Teks yang berlaku, atau `textHash` yang sama |
| Pekerjaan setelah sesi selesai: analisis Training Needs (dari `…/complete`, `…/summary/confirm`, penyapu, dan `…/analysis/retry`) dan usulan skor Developmental Needs (dari `…/summary/confirm`, penyapu, dan `…/score`) | Lokasi yang disetujui cocok dengan server |
| Suara: tiket, sambungan gateway, dan `…/voice/switch` ke suara, semuanya lewat `hasVoiceConsent` | Kode `tna-suara` yang berlaku (sudah di PR ini), ditambah `textHash` yang sama. Percakapan yang sedang tersambung tetap tidak terputus (3.5) |

Spek PR 3 perlu memutuskan:

1. **Bagaimana teksnya sampai ke sesi yang sudah berjalan.** Jawaban sesi sekarang hanya memuat teks di langkah `consent`. Arah yang disarankan: `step` kembali ke `consent` selama teksnya belum disetujui ulang, jadi layar dan field yang sama dipakai lagi, dan percakapannya dilanjutkan sesudahnya.
2. **`POST …/consent` untuk sesi berjalan.** Rute itu sekarang menolak sesi yang sudah dimulai, dan sekaligus memulai wawancaranya: meminta pertanyaan pertama, memeriksa batas undangan (Training Needs), mengambil potret persyaratan atau kamus (Core Competencies, Developmental Needs), atau membuat baris baru (wawancara ulang). Setuju ulang hanya boleh mengganti kode dan waktu persetujuannya.
3. **Kode galat** untuk permintaan karyawan di tabel di atas, supaya halaman yang sudah terbuka memuat ulang sesinya.
4. **Persetujuan lama**: ditimpa di baris sesi dengan riwayat di log audit, atau disimpan bersama yang baru.
5. **Sesi yang tidak bisa disetujui ulang**: karyawannya tidak setuju, server tidak punya teks yang berlaku, atau sesinya sudah selesai sedangkan lokasinya tidak cocok. Yang diputuskan: status sesinya, yang dilihat HR, dan jalan keluarnya. Sesi yang tertahan di `in_progress` juga menghalangi penugasan baru.
6. **Flag.** Flag baru yang bawaannya mati (CLAUDE.md aturan 3) membuat setuju ulang tidak berjalan setelah dipasang. Tanpa flag, PR 3 butuh pengecualian seperti 3.10.

Kode lama tidak ada di katalog dan tidak punya `textHash`. Sesi berjalan dengan kode lama karena itu selalu diminta setuju ulang, sedangkan sesi yang sudah selesai dinilai dari lokasi di tabel ini:

| Kode lama | Jenis sekarang | Lokasi yang disebut teksnya |
| --- | --- | --- |
| `tna-consent-id-v1.0`, `tna-consent-id-v1.1` | `tna`, atau `tna-dampak` untuk sesi ukur dampak | Singapura |
| `cca-consent-id-v1.0` | `cca-pimpinan` atau `cca-karyawan`, menurut `tier` | Singapura |
| `dna-validasi-consent-id-v1.0`, `dna-posisi-consent-id-v1.0` | `dna-validasi`, `dna-posisi` | Singapura |
| `lim-consent-id-v1.0` | `lim` | Singapura |
| `tna-voice-consent-id-v0.3` | `tna-suara` | Mumbai, atau Amerika Serikat bila Mumbai tidak tersedia |
| Tanpa kode (disetujui sebelum kode teks disimpan, 17 Nov 2026) | Menurut wawancaranya | Tidak tercatat, jadi dianggap tidak cocok |

Isi tabel ini dicocokkan dengan riwayat git: setiap kode menyebut lokasi itu sejak teksnya pertama kali ditampilkan. Spek PD-2b bagian 3 menulis bahwa teks persetujuan "tidak menyebut lokasi sama sekali". Yang dimaksud di sana adalah dua berkas yang hanya menyimpan kodenya, bukan teks di layar. Kode suara v0.1 dan v0.2 sudah dicabut sebelum rilis ini.

*Tabel janji* (di spek ini dulu disebut tabel klaim). Tiap kalimat di teks versi 1 mendapat satu baris: mekanisme beserta test-nya, prosedur manual bertanda tangan, atau tanda bahwa kalimat itu bukan janji. Kalimat fakta sesi yang ditampilkan aplikasi (3.2) ikut. Kuncinya versi teks ditambah kutipan kalimatnya. Satu test memeriksa dua arah: tiap kutipan ada di teksnya, dan tiap kalimat di teks punya baris, supaya kalimat yang diubah atau ditambah tanpa memperbarui tabelnya ketahuan. Spek PR 3 perlu memutuskan letak tabelnya, pemilik tiap prosedur manual, dan cara memeriksa versi 2 dan seterusnya, yang dipasang lewat API dan tidak ada di repo.

**Paket lain:** RV-3.26 (verifikasi tindakan dan Asisten ELGOS), RV-3.12 (hash di baris persetujuan), RV-2.3 (teks final, letak dan pemegang arsipnya), RV-2.8 (pencatatan akses).

## 10. Triase review

Review spek egm dengan lima reviewer goldfish, 53 temuan (2 Blocker, 29 Major, 22 Nit). Tiap tahap dikerjakan atas naskah yang sudah memperbaiki temuan tahap sebelumnya. Keputusan tiap temuan: [`docs/designs/egm/rv-1-4/pr2-goldfish_review_report.md`](egm/rv-1-4/pr2-goldfish_review_report.md).

| Tahap | Reviewer | Temuan | Hasil |
| --- | --- | --- | --- |
| 1 | `egm:egm-zoom-out` | 3 Major, 4 Nit | Semua diperbaiki. Dua mengubah rancangan: fakta sesi pindah ke luar teks (3.2), dan jawaban sesi membawa teksnya (3.4) |
| 2 | `egm:egm-comprehension` | 11 Major, 4 Nit | Semua diperbaiki |
| 3 | `egm:egm-design` | 5 Major, 6 Nit | Semua diperbaiki. Dua saran di dalamnya diserahkan ke PR 3 |
| 4 | `egm:egm-implementation-readiness` | 5 Major, 3 Nit | Semua diperbaiki |
| 4 | `egm:egm-codebase-details` | 2 Blocker, 5 Major, 5 Nit | Semua diperbaiki. Kedua Blocker adalah kalimat teks awal yang tidak cocok dengan aplikasi |

Satu ulangan dengan `egm:egm-codebase-details`, khusus mencocokkan teks awal dan bagian yang berubah dengan kode: 5 temuan (1 Blocker, 3 Major, 1 Nit), semuanya diperbaiki.

Review atas seluruh perubahan (kode, teks awal, dan dokumen) dengan `mattpocock-skills:code-review` dan dua agen egm: 29 temuan (1 Blocker, 8 Major, sisanya Nit atau pertimbangan).

| Pemeriksa | Temuan | Hasil |
| --- | --- | --- |
| `mattpocock-skills:code-review`, standar repo | 7 pertimbangan, tanpa pelanggaran aturan tertulis | 3 diperbaiki, 4 ditolak dengan alasan |
| `mattpocock-skills:code-review`, spek | 2 | Keduanya diperbaiki. Tidak ada perilaku yang keliru atau di luar spek |
| `egm:egm-codebase-details` | 1 Blocker, 1 Major, 6 Nit | Semua diperbaiki. Blocker-nya teks Training Needs yang belum menyebut bahwa atasan melihat rencana belajar |
| `egm:egm-implementation-readiness` | 7 Major, 5 Nit | 9 diperbaiki, 2 ditulis sebagai keputusan untuk spek PR 3, 1 diteruskan ke pemilik infra |

Satu ulangan atas perbaikan itu dengan kedua agen egm: 23 temuan (1 Blocker, 14 Major, 8 Nit).

| Pemeriksa | Temuan | Hasil |
| --- | --- | --- |
| `egm:egm-codebase-details` | 1 Blocker, 4 Major, 6 Nit | 10 diperbaiki, 1 menjadi catatan untuk legal (bagian 5). Blocker-nya satu daftar temuan yang belum mengikuti kalimat "temuan yang sudah ditinjau HR" (3.4) |
| `egm:egm-implementation-readiness` | 10 Major, 2 Nit | 11 diperbaiki, sebagian besar di panduan bagian 5 dan di bagian 9 spek ini. 1 tidak tepat, dibuktikan dengan riwayat git (bagian 9) |

Sesudah review, uji gabungan dengan PR lain (PR #98) menemukan satu kalimat di `tna` dan `tna-suara` yang tidak benar untuk karyawan yang skornya sudah memenuhi target. Diperbaiki test-first di berkas versi 1, karena teksnya belum pernah dirilis ke server mana pun.
