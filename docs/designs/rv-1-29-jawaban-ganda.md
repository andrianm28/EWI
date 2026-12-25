# RV-1.29 Jawaban ganda di wawancara

Paket RV-1.29 dari rencana perbaikan review 24 Des. Menutup sebagian G1-4 (sisanya, yaitu jalur wawancara lain dan test CCA yang flaky, ada di RV-3.23).

## 1. Masalah

`POST /api/{tna,dna}/sessions/:id/turns` (router bersama `apps/api/src/modules/interviews/index.js`) hanya menerima `{ text }`. Server tidak tahu pertanyaan mana yang dijawab. Akibatnya:

- **Kiriman ulang berurutan.** Karyawan menekan Kirim, jaringan lambat, respons pertama tidak sampai, lalu jawaban dikirim lagi. Kiriman pertama sudah tersimpan bersama pertanyaan AI berikutnya. Kiriman kedua lalu disimpan sebagai jawaban untuk pertanyaan berikutnya, yang belum dibaca karyawan. Transkrip dan hasil wawancara salah tanpa galat.
- **Kiriman bersamaan.** Dua permintaan membaca giliran yang sama, keduanya memanggil AI, lalu keduanya menyimpan jawaban dan pertanyaan. Transkrip menjadi `ai, human, human, ai, ai`, dan kuota pertanyaan terpakai dua kali.

Penjaga yang ada (`addTurn` dengan `guard`) hanya memeriksa status sesi, `summary_at`, `restart_count`, dan mode. Tidak ada pemeriksaan urutan giliran.

## 2. Perubahan

### 2.1 Kontrak API

`POST /:id/turns` menerima field baru `afterTurnId`: id giliran terakhir yang dilihat klien saat karyawan menulis jawabannya, biasanya pertanyaan AI yang sedang dijawab. Nilainya `null` bila sesi belum punya giliran.

| Masukan | Hasil |
| --- | --- |
| `afterTurnId` tidak dikirim | Perilaku lama (tanpa pemeriksaan urutan). Untuk klien lama, suite regresi, dan skrip demo. |
| `afterTurnId` bukan `null` dan bukan bilangan bulat positif (angka atau string digit) | 400 `VALIDATION` |
| `afterTurnId` sama dengan id giliran terakhir sesi | Jawaban diproses seperti biasa |
| `afterTurnId` berbeda dengan id giliran terakhir sesi | 409 `TURN_STALE`, "Jawaban ini sudah terkirim atau pertanyaannya sudah berganti. Layar dimuat ulang." Tidak ada yang tersimpan. |

Pemeriksaan dilakukan dua kali:

1. **Sebelum memanggil AI**, dari daftar giliran yang sudah dibaca route. Kiriman ulang berurutan ditolak tanpa memakai token AI.
2. **Saat menyimpan jawaban**, secara atomik di store (bagian 2.2). Ini menutup kiriman bersamaan, yang keduanya lolos pemeriksaan pertama.

Bila simpan atomik gagal, route membaca giliran lagi. Bila giliran terakhir sudah bukan `afterTurnId`, jawabannya 409 `TURN_STALE`. Bila sama, sebabnya perubahan sesi (ringkasan atau ulangi), jadi tetap 409 `INVALID_STATE` seperti sekarang.

### 2.2 Store `addTurn`

`opts.guard.afterTurnId` (bila bukan `undefined`) membuat `addTurn` berjalan dalam satu transaksi:

1. `SELECT id FROM lna_interview_sessions WHERE tenant_id = :tenantId AND id = :sessionId FOR UPDATE`. Permintaan kedua menunggu sampai transaksi pertama commit.
2. `INSERT … SELECT` yang sama seperti sekarang, ditambah syarat `(SELECT max(t.id) FROM lna_interview_turns t WHERE t.session_id = s.id) IS NOT DISTINCT FROM CAST(:afterTurnId AS bigint)`.

Syarat itu harus ada di pernyataan kedua. Di READ COMMITTED setiap pernyataan memakai snapshot baru, jadi giliran yang baru di-commit transaksi pertama ikut terlihat. Bila syarat ditaruh di satu pernyataan bersama kuncinya, subquery memakai snapshot dari awal pernyataan dan bisa lolos walaupun giliran baru sudah ada. Pola ini sama dengan `saveSummary` di berkas yang sama.

`max(id)` adalah giliran terakhir karena `turns()` mengurutkan dengan `ORDER BY t.id` (id `bigserial`).

Pertanyaan AI berikutnya disimpan tanpa `afterTurnId`, sama seperti sekarang. Selama jawaban dan pertanyaan disimpan, permintaan lain dengan `afterTurnId` yang sama sudah ditolak, dan jalur suara tidak bisa menulis karena penjaga mode.

### 2.3 Klien web

- `screens/b6-iv/api.ts` `iv.answer(id, text, afterTurnId?)` dan `api/lna.ts` `lna.answer(key, id, text, afterTurnId?)` mengirim field ini bila diberikan.
- `IvSessionView.vue` (wawancara TNA) dan `views/InterviewView.vue` (wawancara DNA lama) mengambil id giliran terakhir sebelum menambahkan jawaban ke layar. Daftar kosong berarti `null`. Bila giliran terakhir tidak punya id, field tidak dikirim.
- Bila server menjawab 409 `TURN_STALE`, jawaban dihapus dari layar dan **tidak** dikembalikan ke kotak teks, karena kemungkinan besar sudah tersimpan. Layar dimuat ulang (perilaku 409 yang sudah ada di `run()`), sehingga karyawan melihat transkrip yang sebenarnya.

### 2.4 Flag

Tidak memakai flag. Ini perbaikan keutuhan data yang harus selalu aktif (aturan kerja 10). Dicatat di PR bagian "Pengecualian flag" untuk disetujui Andrian.

### 2.5 Migrasi

Tidak ada.

## 3. Yang tidak dicakup

- Jalur wawancara lain (`cca`, `ina`, `dna-interview`, `lim`) dan test konkurensi CCA yang flaky: RV-3.23.
- Mewajibkan `afterTurnId`. Banyak test API, suite regresi, dan skrip demo masih mengirim `{ text }` saja. Bila diwajibkan nanti, cukup ganti baris "tidak dikirim" di tabel 2.1 menjadi 400.
- Mencegah klik ganda di klien. Tombol Kirim sudah nonaktif selama `busy`; perbaikan ini tidak bergantung padanya.

## 4. Test

API (Postgres, `apps/api/tests/integration/rv-1-29-jawaban-ganda.test.js`):

- [ ] T1 kiriman ulang berurutan: jawaban kedua dengan `afterTurnId` yang sama → 409 `TURN_STALE`; transkrip hanya punya satu jawaban sesudah pertanyaan itu; AI dipanggil satu kali. **Merah sebelum perbaikan** (200, jawaban kedua tersimpan untuk pertanyaan berikutnya).
- [ ] T2 kiriman bersamaan: dua kiriman dengan `afterTurnId` yang sama, AI ditahan sampai keduanya menunggu → status `[200, 409]`; transkrip `ai, human, ai`. Deterministik karena urutannya diatur kunci baris, bukan waktu. **Merah sebelum perbaikan** (`[200, 200]`).
- [ ] T3 `afterTurnId: null` pada sesi yang sudah punya giliran → 409 `TURN_STALE`.
- [ ] T4 `afterTurnId` tidak valid (`'abc'`, `-1`, `1.5`) → 400.
- [ ] T5 tanpa `afterTurnId` → perilaku lama tetap (200).

Web e2e (`apps/web/e2e/iv.spec.ts`, API tiruan):

- [ ] E1 kirim jawaban mengirim `afterTurnId` = id pertanyaan terakhir.
- [ ] E2 jawaban ditolak `TURN_STALE`: kotak teks tetap kosong dan sesi dimuat ulang.

## 5. Berkas

- [ ] `apps/api/src/modules/interviews/index.js`
- [ ] `apps/api/src/db/lna-stores.js` (`addTurn` saja)
- [ ] `apps/web/src/screens/b6-iv/api.ts`, `IvSessionView.vue`
- [ ] `apps/web/src/api/lna.ts`, `apps/web/src/views/InterviewView.vue`
- [ ] test di atas
