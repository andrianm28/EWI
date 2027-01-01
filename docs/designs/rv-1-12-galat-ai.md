# RV-1.12 Galat AI ramah dan tercatat

Paket RV-1.12 (rencana perbaikan review 25 Des 2026). Ukuran S, jalur ringan `egm-lite`.

## Masalah

- Saat penyedia AI gagal di tengah wawancara TNA, karyawan menerima pesan teknis, misalnya nama model, nama variabel lingkungan, atau izin IAM. Pesan galat AI bersifat "disengaja" (`HttpError`), jadi `errorHandler` meneruskannya apa adanya.
- Kegagalan itu tidak meninggalkan satu baris log pun, karena `errorHandler` hanya mencatat 5xx yang tidak disengaja. Tidak ada request-id untuk mencocokkan laporan karyawan dengan log.
- Job analisis yang sedang `running` pada percobaan terakhir tidak pernah diambil lagi bila proses mati. Penyapu hanya mengambil job dengan `attempts < maxAttempts`, dan API analisis ulang (`POST /:id/analysis/retry`) hanya menerima job `failed`. Job itu macet `running` selamanya.

## Perilaku baru

1. **Pesan ramah.** `AiError(code, message, { status, cause, hint, sourceCode })` memisahkan `message` (untuk pengguna, Bahasa Indonesia, tanpa nama model, region, variabel, atau izin) dari `hint` (rincian untuk operator). Tanda tangan lama `(code, message)` tetap berlaku. Kode galat (`AI_ACCESS_DENIED` dan seterusnya) tidak berubah, jadi web dan QA malam tetap bekerja. `server.js` (`main().catch`), `qa:malam`, `scripts/run-analysis.js`, dan `scripts/ai-smoke.js` mencetak `hint` supaya operator tetap tahu apa yang harus diperbaiki.
2. **Request-id.** Middleware pertama di `createApp` memberi setiap permintaan `req.id`. Nilai header `X-Request-Id` dari proxy hanya dipakai bila `TRUST_PROXY` aktif dan formatnya aman (8–64 karakter `A-Za-z0-9._-`), selain itu dibuat UUID baru, jadi klien tidak bisa memilih id-nya sendiri. Nilainya dikembalikan di header respons `X-Request-Id` dan diizinkan dibaca web lewat CORS `exposedHeaders`.
3. **Satu baris log per kegagalan AI pada permintaan HTTP.** `errorHandler` menulis satu baris JSON untuk setiap galat bertanda `isAiError` (penanda properti, karena `core/errors` tidak bisa me-require `ai/errors`): `event: "ai_failure"`, `requestId`, `code`, `status`, `method`, `route`, `hint`, `sourceCode` bila ada, dan `cause` = nama galat asal saja. `route` adalah `originalUrl` tanpa query, dengan segmen UUID dan angka diganti `:id` (batas: segmen lain yang mirip id tidak diganti; rute AI saat ini hanya memakai UUID). Baris itu tidak pernah memuat isi jawaban, transkrip, pesan galat SDK (bisa menggemakan prompt), pemakaian token, atau parameter SQL.
   - `callAiOr502` (CCA, LIM, DNA) melempar `AiError` dengan kode `AI_UNAVAILABLE`, status 502, dan pesan ramah, membawa kode asal di `sourceCode` dan rinciannya di `hint`. Layar web yang memeriksa `AI_UNAVAILABLE` tidak berubah.
   - Rute persetujuan CCA, LIM, dan DNA yang sengaja menelan galat AI saat persetujuan tetap mencatat baris yang sama lewat `logAiFailure`.
   - Penilaian LIM yang tidak lengkap kini `AiError` (`AI_UNAVAILABLE`, `sourceCode: AI_BAD_OUTPUT`) supaya ikut tercatat.
   - Saran tindakan INA (`POST /api/ina/actions/:id/suggestion`) tetap jatuh ke saran aturan bila AI gagal, tetapi kini menulis baris `ai_failure` yang sama.
   - Saran kompetensi sertifikat (`POST /api/dna/certifications/:id/suggest` dan `/suggest-pending`) menulis baris yang sama dan menjawab 502 `AI_FAILED`.
   - Jalur latar: job analisis wawancara menulis baris `ai_failure` dengan `jobId` dan `attempt` sebagai ganti request-id, ditulis sebelum job ditandai gagal. Penilaian DNA dan Ubah DACUM di latar, verifikasi tindakan INA (`ina/verification-ai.js`), dan sesi suara belum diubah (RV-5.11); flag kedua yang terakhir mati di profil uji ulang dan tahap ukur.
4. **Job macet dipulihkan.** `stores.analysis.recoverInterrupted` menandai job `running` yang lease-nya habis dan percobaannya sudah habis sebagai `failed`, `last_error = INTERRUPTED`, `locked_until = NULL` (job `running` tanpa lease juga dihitung habis; `claim` selalu mengisi lease, jadi ini hanya pengaman). Query ini lintas tenant seperti `pending()`, karena dipakai penyapu latar, bukan permintaan. Runner memanggilnya di awal setiap `sweep()` (galatnya dicatat dan tidak menghentikan sapuan), termasuk sapuan pertama 5 detik sesudah server mulai, karena lease (600 detik) job yang terputus baru habis beberapa menit sesudah proses dimulai ulang. Penyapu menulis baris JSON `event: "analysis_interrupted"` dengan `jobId`, untuk alarm RV-2.12 dan runbook RV-2.5. HR lalu memakai analisis ulang yang sudah ada (layarnya belum ada, RV-3.22). Job yang masih punya sisa percobaan tetap diambil penyapu seperti sebelumnya.

## Di luar cakupan

Log terstruktur penuh, metrik, dan tracing (RV-5.11). Antrean di luar proses API (RV-5.9). Pencatatan biaya (RV-5.14). `analyzeTna` dan penyusun prompt tidak disentuh (RV-1.5).

## Pengecualian flag

Tanpa flag baru. Pesan galat yang membocorkan konfigurasi adalah perbaikan privasi dan keamanan (SEC-13, OB-J7). Pemulihan job macet adalah perbaikan keutuhan data. Keduanya harus selalu aktif. Perlu persetujuan Andrian.

## Temuan yang ditutup

P1-45 (sebagian), C-17, C-18 (sebagian), F-05 (sebagian), I-07 (sebagian), I-18, SEC-13 (sebagian), OB-J7.

## Review spek

Satu review `egm:egm-codebase-details` (25 Des). Temuan berat (pemulihan hanya saat boot tidak menangkap job yang lease-nya belum habis) dijawab dengan pemulihan di setiap sapuan. Temuan sedang (require melingkar, kode `AI_UNAVAILABLE` dan kode asal, galat yang ditelan CCA/LIM, jalur latar, pola rute, kebocoran pesan SDK) dan ringan (QA malam, boot, tanda tangan, CORS, LIM 502) dimasukkan ke bagian di atas.

Review diff `egm:egm-design` (25 Des): tidak ada temuan berat. Temuan sedang (persetujuan DNA belum mencatat, test pemulihan tanpa pembanding negatif, baris log job tanpa test) dan ringan (pemulihan yang gagal menghentikan sapuan, balapan antar berkas test, header dari klien tak tepercaya, urutan log sebelum `fail()`) sudah diperbaiki.

Review independen draf PR (25 Des, `review-draft-pr-25des/pr-93.md`): PR93-1 (saran INA tanpa log), PR93-2 (skrip operator), PR93-7 (baris pemulihan) diperbaiki; celah test request-id dari klien di `createApp` ditutup. PR93-3 (konfigurasi proxy, milik thread infra), PR93-4 (`mapError`), PR93-5 (respons `/complete`), PR93-6 (batas `AI_TIMEOUT_MS`), dan PR93-8 (id di layar) dicatat untuk paket lanjutan.

## Test pembukti

- `tests/unit/galat-ai.test.js`: galat penyedia yang dipaksa di rute memberi pesan ramah tanpa nama model atau variabel, header `X-Request-Id`, dan tepat satu baris log JSON dengan request-id yang sama, tanpa isi jawaban.
- `tests/integration/galat-ai-wawancara.test.js` (Postgres): kegagalan AI di `POST /api/tna/sessions/:id/turns` memberi pesan ramah dan satu baris log tanpa jawaban karyawan; job analisis yang macet `running` pada percobaan terakhir menjadi `failed`/`INTERRUPTED` setelah `sweep()` lalu bisa dianalisis ulang, sedangkan job dengan sisa percobaan atau lease yang masih hidup tidak disentuh.
- `tests/unit/galat-ai.test.js` juga menguji: header klien diabaikan tanpa proxy tepercaya, pemasangan di `createApp` (header dan CORS), dan baris `ai_failure` job analisis tanpa transkrip.
- `tests/integration/ina-alur.test.js`: AI gagal saat menyarankan tindakan INA memberi saran aturan dan satu baris `ai_failure` tanpa judul tindakan.
- `tests/unit/ai-provider.test.js`: rincian kredensial kini diperiksa di `hint`, bukan `message`.
