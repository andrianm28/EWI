# RV-1.5 Analisis menerima topik sesi dan mencatat versi

Paket RV-1.5 dari rencana perbaikan review 24 Des (ukuran S, jalur `egm-lite`, review dua orang karena ada migrasi).
Base: `claude/project-thread-e9ajwy` (PR #89), sama dengan build staging 45e4eb5.

## Tujuan

1. Penganalisis AI (`analyzeTna`, Bedrock) tahu topik sesi yang ditugaskan dari papan gap. Sekarang topik itu
   hanya sampai ke pewawancara. Penganalisis menerima kalimat "Tidak ada target yang meleset. Karyawan diwawancarai
   karena seluruh anggota Job Role ikut TNA.", padahal sesi itu ditugaskan karena gap kompetensi.
2. Tiap analisis mencatat model, versi prompt, dan temperatur, supaya hasilnya bisa ditelusuri.

## Temuan yang ditutup

P1-15 (sebagian), C-6 (sebagian: topik dan kalimat konteks; kesimpulan dan rujukan ada di RV-3.24), C-13, G1-8
(sebagian: test kontrak pada penyusun prompt, bukan pada AI tiruan), AI-2, OC-1.3, SY-7 (sebagian), DK-16 (sebagian:
topik ke analisis; rumus prioritas ada di RV-3.19), LK-15.

## Cakupan

- Sesi dengan topik `focus.kind = 'competency'` (gap kompetensi) dan `focus.kind = 'okr'` (target tim yang meleset,
  karyawan sendiri tidak meleset). Keduanya ditugaskan dari papan gap dan sama-sama kena bug ini.
- Tidak termasuk: sesi ukur dampak (`focus.impact`). Sesi itu tetap mendapat kalimat lama di analisis, sesuai
  catatan paket. Pemilik sisa ini **belum ada** di rencana perbaikan (temuan review PR92-6); diusulkan masuk RV-3.28
  atau paket baru, diputuskan koordinator.
- Tidak termasuk: `assessCompetencies` (DNA), operasi AI lain, dan layar. Tidak ada perubahan web.

## Alur dan perubahan

1. `prompts.analyzeTnaPrompt({ transcript, triggers, competencies, focus })`
   - Bila tidak ada target meleset dan ada topik gap (bukan ukur dampak), blok konteks memakai kalimat topik yang
     sama dengan pewawancara (`triggerBlock(triggers, focus)`), dengan judul "Topik wawancara".
   - Judul blok "Target karyawan yang belum tercapai:" diganti "Konteks wawancara:" hanya untuk sesi bertopik,
     supaya kalimat "Topik wawancara: ..." dari `triggerBlock` tidak berulang.
   - Kalimat topik kompetensi tidak mengklaim skor karyawan di bawah target, karena pilihan penugasan "Semua karyawan
     di jabatan" (BT-19, BT-29) ikut mengundang karyawan yang skornya sudah cukup atau belum dinilai (temuan review
     PR92-1). Kalimat ini ada di `triggerBlock`, jadi pewawancara (teks dan suara) ikut memakai kalimat yang benar.
     Teks undangan di web (`apps/web/src/screens/b6-iv/topik.ts`) masih memuat klaim serupa; di luar PR ini.
   - Untuk topik kompetensi, prompt menyebut kode K kompetensi itu dan meminta temuan pada topik itu memakai kode
     tersebut. Kompetensi dicocokkan lewat `focus.competencyId` (kolom `focus_competency_id` sesi, diteruskan
     `aiContext`), dan lewat nama (tanpa beda huruf besar kecil) hanya bila ID tidak ada. Baris kode K ini hanya
     ditambahkan di `analyzeTnaPrompt`, tidak di `triggerBlock`, jadi prompt pewawancara (teks dan suara, yang
     melarang menyebut kode) tidak berubah sedikit pun.
   - Sesi dengan target meleset tidak berubah (topik diabaikan bila ada target, sama dengan pewawancara).
2. `ANALYZE_TNA_PROMPT_VERSION`: `tna-` + 12 karakter awal SHA-256 dari prompt yang dirender dengan masukan tetap
   (tujuh kasus tetap: target dua arah dengan dan tanpa satuan; kamus kompetensi kosong; topik kompetensi yang cocok
   dengan kompetensi di kamus; topik OKR; topik ukur dampak; tanpa target dan tanpa topik). Isi templat berubah, versinya berubah. Komentar kode tidak memengaruhi versi.
   Versi ini hanya mencakup teks prompt. Perubahan pengurai jawaban (`parseTnaFindings`) atau batas token tidak
   mengubahnya; perubahan seperti itu dilacak lewat commit dan catatan rilis.
3. `bedrock-provider.analyzeTna` meneruskan `focus` dan mengembalikan
   `meta: { model, promptVersion, temperature }`. Stub mengembalikan `{ model: 'stub', promptVersion: 'stub', temperature: null, extraFields: null }`.
4. Temperatur: **tidak dikirim** ke model (`temperature: null` di catatan = bawaan model). Alasannya, model yang
   dipakai (`global.anthropic.claude-sonnet-5-5`, keputusan PD-2b) menolak nilai temperatur selain bawaan dengan
   galat 400 menurut panduan migrasi Sonnet 5 Anthropic. Mengirim nilai tetap akan menggagalkan semua analisis.
   Nilai ini ditetapkan eksplisit di kode (`ANALYZE_TNA_TEMPERATURE = null`) dan dicatat per analisis, jadi bila
   model berganti ke model yang menerima temperatur, perubahan itu terlihat di catatan.
   `BEDROCK_EXTRA_FIELDS` (`additionalModelRequestFields`) bisa membawa pengaturan model lain. Karena itu catatan juga
   memuat `extraFields`: 12 karakter awal SHA-256 dari JSON-nya (null bila kosong), dan `temperature` diambil dari
   `extraFields.temperature` bila ada.
   Aturan keputusan: bila RV-1.2 menunjukkan model menerima temperatur tetap, nilai tetap dipasang di
   `ANALYZE_TNA_TEMPERATURE` dalam PR terpisah dan catatan per analisis menunjukkan perubahannya. Bila ditolak,
   bawaan model dipertahankan dan alasannya tetap di spek ini.
   [⚠️ BELUM TERVERIFIKASI] perilaku Bedrock Converse untuk Sonnet 5.5 bila temperatur dikirim; dicek di pemeriksaan
   model sungguhan (RV-1.2).
5. Penyimpanan (migrasi `20261225010500-rv-1-5-versi-analisis.js`, hanya menambah kolom, boleh kosong):
   - `lna_interview_sessions.summary_ai_meta jsonb`: catatan dari penilaian pertama saat ringkasan dibuat, ditulis
     di UPDATE bersyarat yang sama dengan `summary_findings`, jadi permintaan yang kalah balapan tidak menimpanya.
     Ikut dikosongkan saat ringkasan dihapus (ulangi wawancara, hapus data karyawan).
   - `lna_analysis_jobs.ai_meta jsonb`: `{ pass1, pass2 }`. `pass1` diambil dari ringkasan yang dikonfirmasi
     (atau dari panggilan model bila tidak ada ringkasan), `pass2` dari penilaian kedua. Sesi lama tanpa catatan
     ringkasan mendapat `pass1: null`. Ditulis di transaksi `saveTna`, sesudah `lockOwned`, di UPDATE yang sama
     dengan penandaan job selesai, jadi job yang diambil alih tidak menulis catatan yang berbeda dari temuannya.
   - Langkah mundur migrasi menolak berjalan bila sudah ada baris berisi catatan, supaya jejak tidak terhapus
     diam-diam. Untuk tetap mundur, kosongkan dulu kolomnya secara sadar. Pengaman yang sama didaftarkan di `GUARDS`
     (`src/db/undo-guard.js`), sehingga `migrate-undo.js` menolak sebelum menurunkan migrasi apa pun (PR92-3).
   - Temuan (`lna_findings`) sudah menunjuk job lewat `analysis_job_id`, jadi tiap temuan bisa ditelusuri ke model
     dan versi promptnya tanpa kolom per temuan.
   - Catatan ini tidak memuat data karyawan, jadi tidak dienkripsi, dan `ai_meta` job tidak ikut dihapus saat data
     karyawan dihapus.
   - Job DNA (`saveDna`) tidak menulis `ai_meta` (tetap null); DNA di luar cakupan.
6. Tidak ada endpoint baru dan tidak ada flag baru. Pengecualian flag: ini perbaikan keutuhan data (analisis
   memakai konteks yang salah), jadi selalu aktif (aturan 10 rencana perbaikan).

## Test

- Unit (`tests/unit/rv-1-5-analisis-topik.test.js`), pada penyusun prompt dan adapter Bedrock dengan klien palsu:
  1. Topik kompetensi tanpa target: prompt memuat nama topik dan kode K-nya, tidak memuat "Tidak ada target yang meleset".
  2. Topik OKR tanpa target: prompt memuat kalimat target tim.
  3. Ada target: blok target sama dengan sebelumnya, topik diabaikan.
  4. Ukur dampak: kalimat lama tetap (di luar cakupan, dikunci supaya perubahannya disengaja).
  5. Adapter Bedrock meneruskan topik ke prompt yang dikirim, tidak mengirim `temperature`, dan mengembalikan `meta`.
  6. Versi prompt: format `tna-` + 12 heksadesimal, stabil antar panggilan, sama dengan yang dikembalikan adapter.
  7. Topik kompetensi dengan ID cocok walau namanya sudah berubah; prompt pewawancara tidak berubah karena `competencyId`.
  8. `extraFields` dengan temperatur tercatat di `meta`.
- Integrasi Postgres (`tests/integration/interview-summary.test.js`): sesi topik kompetensi; ringkasan menyimpan
  `summary_ai_meta`; sesudah konfirmasi, job menyimpan `ai_meta.pass1` dan `pass2`; ulangi wawancara mengosongkan
  `summary_ai_meta`; ringkasan lama tanpa catatan memberi `pass1: null`; HR menutup lewat `/complete` tanpa ringkasan
  memberi `pass1` dari panggilan model; hapus data karyawan mengosongkan `summary_ai_meta`.
- Migrasi naik-turun-naik dijalankan CI (aturan 6 CLAUDE.md) dan lokal.
- Bukti dengan model sungguhan: satu wawancara gap kompetensi di stack uji menghasilkan temuan pada kompetensi
  yang ditugaskan. Diminta ke thread infra lewat "minta jalan di server" dan dijalankan di RV-1.2.

## Daftar perubahan

- [x] `apps/api/src/ai/prompts.js`: `analyzeTnaPrompt` menerima `focus`; `ANALYZE_TNA_PROMPT_VERSION`.
- [x] `apps/api/src/ai/bedrock-provider.js`: teruskan `focus`, kembalikan `meta`, temperatur eksplisit.
- [x] `apps/api/src/ai/stub-provider.js`: kembalikan `meta`.
- [x] `apps/api/src/ai/index.js`: perbarui komentar kontrak (termasuk `meta`).
- [x] `apps/api/src/modules/interviews/index.js`: simpan `meta` bersama ringkasan.
- [x] `apps/api/src/modules/interviews/analysis.js`: susun `ai_meta` job.
- [x] `apps/api/src/db/lna-stores.js`: `interviews.get` (`focusCompetencyId`), `saveSummary`, `summaryForAnalysis` (`{ findings, meta }`), restart, hapus data, `analysis.finish`, `saveTna`.
- [x] `apps/api/migrations/20261225010500-rv-1-5-versi-analisis.js` (dengan `down`).
- [x] `apps/api/src/modules/interviews/ai-calls.js`: `focus.competencyId`.
- [x] `apps/api/src/db/undo-guard.js`: pengaman turun migrasi RV-1.5.
- [x] Test unit dan integrasi di atas.

## Triase review spek (egm, satu ronde)

- Diperbaiki: catatan `extraFields`; cocok lewat ID kompetensi; lima kasus hash; pengaman langkah mundur migrasi;
  tempat penulisan catatan di transaksi yang sama; test tambahan (hapus data, `/complete`, ringkasan lama); baris
  kode K hanya di analisis; judul blok; aturan keputusan temperatur.
- Ditolak: "base harus `scbrmb`". Build staging 45e4eb5 berasal dari PR #89 + #90, dan `scbrmb` belum memuatnya.
  Koordinator dan rencana (fakta kerja thread perbaikan) menetapkan base `claude/project-thread-e9ajwy`, lalu PR
  diarahkan ulang ke `scbrmb` sesudah Andrian menggabung #89 dan #90 (RV-1.1).

## Triase review diff (code-review, satu ronde)

- Standards: tidak ada pelanggaran keras. Diperbaiki: nama `aiMeta`/`meta` diseragamkan (`summaryForAnalysis`
  mengembalikan `meta`). Ditolak: parameter `temperature` di `converse` dianggap generalisasi spekulatif; itu satu
  tempat yang menetapkan temperatur secara eksplisit, sesuai paket dan aturan keputusan di atas. Dibiarkan (nit):
  `JSON.stringify` catatan di dua tempat, argumen opsional `finish`.
- Spec: tidak ada pemblokir. Drift diperbaiki (daftar perubahan, bentuk `meta` stub, catatan DNA dan cakupan versi).
  Tetap terbuka di luar kode: verifikasi temperatur Sonnet 5.5 dan bukti model sungguhan, keduanya di RV-1.2.

## Triase review independen PR #92 (25 Des)

- PR92-1 (Sedang), diperbaiki: kalimat topik kompetensi netral soal skor; test unit untuk prompt analisis dan pewawancara.
- PR92-3 (Rendah), diperbaiki: pengaman didaftarkan di `GUARDS`, test di `db-roles.test.js`.
- PR92-4 (Rendah), diperbaiki: kasus kamus kosong dan target arah makin besar tanpa satuan masuk sidik versi.
- PR92-6 (Rendah), diperbaiki di spek: pemilik analisis sesi ukur dampak belum ada.
- Celah tes: topik OKR kini diuji dari sesi sampai kedua penilaian (integrasi).
