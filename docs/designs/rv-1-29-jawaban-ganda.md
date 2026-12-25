# RV-1.29 Jawaban ganda di wawancara

Paket RV-1.29 dari rencana perbaikan review 24 Des. Menutup sebagian G1-4. Sisanya, yaitu jalur wawancara lain dan test CCA yang flaky, ada di RV-3.23. Bergantung pada RV-1.1 (PR #90 dan #89 masuk `scbrmb`); keputusan KP-1 (b) dijawab pengguna 25 Des (paket kode boleh dikerjakan sebagai PR draf).

## 1. Masalah dan buktinya

`POST /api/{tna,dna}/sessions/:id/turns` (router bersama `apps/api/src/modules/interviews/index.js`, dipakai wawancara TNA `/iv/:id` dan wawancara DNA lama `/m/dna/sessions/:id`) hanya menerima `{ text }`. Server tidak tahu pertanyaan mana yang dijawab. Penjaga yang ada (`addTurn` dengan `guard`) hanya memeriksa status sesi, `summary_at`, `restart_count`, dan mode, tanpa urutan giliran. Penjaga itu memakai `FOR SHARE`, yang tidak menahan permintaan lain dengan `FOR SHARE`.

- **Kiriman ulang berurutan.** Karyawan menekan Kirim, respons pertama hilang di jaringan, lalu jawaban dikirim lagi. Kiriman pertama sudah tersimpan bersama pertanyaan AI berikutnya. Kiriman kedua tersimpan sebagai jawaban untuk pertanyaan yang belum dibaca karyawan.
- **Kiriman bersamaan.** Dua permintaan membaca giliran yang sama, keduanya memanggil AI, lalu keduanya menyimpan jawaban dan pertanyaan.

Review hanya menyimpulkan masalah ini untuk TNA dari pola klien. Paket meminta bukti dulu: test T1 dan T2 di bagian 5 di-commit lebih dulu dan **merah** di kode lama (T1 menerima 200 untuk kiriman ulang; T2 menerima `[200, 200]`). Jadi temuan terbukti untuk TNA dan diperbaiki.

## 2. Perubahan

### 2.1 Kontrak API

`POST /:id/turns` menerima field baru `afterTurnId`: id giliran terakhir yang dilihat klien saat karyawan menulis jawabannya, biasanya pertanyaan AI yang sedang dijawab. Nilainya `null` bila sesi belum punya giliran.

Paket menyebut "nomor giliran". Spek ini memakai id giliran (`lna_interview_turns.id`, `bigserial`) karena id itu sudah ada di setiap giliran yang dikirim ke klien, sehingga tidak perlu kolom posisi atau migrasi. Id juga menunjuk pertanyaan yang dijawab secara langsung, termasuk sesudah pindah mode suara/teks.

| Masukan | Hasil |
| --- | --- |
| `afterTurnId` tidak dikirim | Perilaku lama, tanpa pemeriksaan urutan. Untuk klien lama, suite regresi, dan skrip demo. |
| Bukan `null`, bukan string `^[1-9]\d{0,18}$` dalam rentang bigint, dan bukan angka JSON bilangan bulat aman (`Number.isSafeInteger`) | 400 `BAD_REQUEST` |
| Sama dengan id giliran terakhir sesi | Jawaban diproses seperti biasa |
| Berbeda, dan giliran sesudah `afterTurnId` adalah jawaban karyawan dengan teks yang sama (teks sekarang atau teks asli sebelum dikoreksi) | 409 `TURN_DUPLICATE`, "Jawaban ini sudah tersimpan." Tidak ada yang tersimpan. |
| Berbeda, selain itu (pertanyaan berganti, mis. sesudah pindah mode atau ulangi di tab lain) | 409 `TURN_STALE`, "Pertanyaan sudah berganti sebelum jawaban ini terkirim." Tidak ada yang tersimpan. |

Nilai dikanonkan menjadi string sebelum dibandingkan, karena Sequelize mengembalikan `bigint` sebagai string. Aturan ini ada di `apps/api/src/modules/interviews/turn-order.js`.

Pemeriksaan dilakukan dua kali:

1. **Sebelum memanggil AI**, dari daftar giliran yang sudah dibaca route. Kiriman ulang berurutan ditolak tanpa memakai token AI.
2. **Saat menyimpan jawaban**, secara atomik di store (bagian 2.2). Ini menutup kiriman bersamaan, yang keduanya lolos pemeriksaan pertama. Pada kiriman bersamaan AI tetap dipanggil dua kali; biaya token ganda untuk kasus yang jarang ini diterima.

Bila store menjawab `{ error: 'TURN_STALE' }`, route membaca giliran lagi hanya untuk memilih kode `TURN_DUPLICATE` atau `TURN_STALE`. Bila store menjawab `null`, sebabnya perubahan sesi (ringkasan atau ulangi), jadi tetap 409 `INVALID_STATE` seperti sekarang.

### 2.2 Store `addTurn`

`opts.guard.afterTurnId` (bila bukan `undefined`) membuat `addTurn` berjalan dalam satu transaksi:

1. `SELECT id FROM lna_interview_sessions WHERE tenant_id = :tenantId AND id = :sessionId FOR NO KEY UPDATE`. Permintaan kedua menunggu sampai transaksi pertama commit. `NO KEY UPDATE` tidak menahan kunci `FOR KEY SHARE` dari pemeriksaan foreign key saat giliran disisipkan.
2. `SELECT max(t.id)::text` giliran sesi (JOIN ke sesi dengan `tenant_id`). Bila tidak sama dengan `afterTurnId`, kembalikan `{ error: 'TURN_STALE' }`. Pernyataan ini terpisah dari kunci karena di READ COMMITTED tiap pernyataan memakai snapshot baru, sehingga giliran yang baru di-commit transaksi pertama terlihat. Polanya sama dengan `saveSummary`.
3. `INSERT … SELECT` yang sama seperti sekarang, dengan penjaga yang sama. `null` bila penjaga gagal.

`max(id)` adalah giliran terakhir karena `turns()` mengurutkan dengan `ORDER BY t.id`.

Penulis giliran lain dan hubungannya dengan kunci ini:

| Penulis | Butuh kunci ini? |
| --- | --- |
| Pertanyaan AI sesudah jawaban (route yang sama) | Tidak. Disimpan sesudah jawaban; permintaan lain dengan `afterTurnId` yang sama sudah ditolak di langkah 2. |
| `/consent` (pertanyaan pertama) | Tidak. Berjalan saat sesi `scheduled`, ketika `/turns` belum bisa menulis. |
| `/voice/switch` dan gateway suara | Tidak. Mengubah mode atau menulis di mode suara, ketika `/turns` ditolak `VOICE_ACTIVE`. Bila switch terjadi di antara layar dibuka dan jawaban dikirim, giliran terakhir berubah dan jawaban mendapat `TURN_STALE`, yang memang benar. |
| Ulangi wawancara | Menghapus giliran sambil memegang `FOR UPDATE`; jawaban sesudahnya mendapat `TURN_STALE` atau `INVALID_STATE`. |

### 2.3 Klien web

- `screens/b6-iv/api.ts` `iv.answer(id, text, afterTurnId?)` dan `api/lna.ts` `lna.answer(key, id, text, afterTurnId?)` mengirim field ini bila diberikan.
- `afterTurnIdOf(turns)` di `api/lna.ts` (diekspor ulang dari `screens/b6-iv/api.ts`): `null` bila daftar kosong, id giliran terakhir, atau `undefined` bila giliran terakhir belum punya id. Kasus terakhir terjadi bila giliran terakhir adalah jawaban karyawan yang ditambahkan layar sendiri (respons tidak membawa id jawaban), yaitu sesudah AI selesai bertanya. Di keadaan itu kotak jawaban sudah tertutup, jadi kembali ke perilaku lama aman.
- `IvSessionView.vue` (TNA) dan `views/InterviewView.vue` (DNA lama) mengambil nilai itu sebelum menambahkan jawaban ke layar.
- Saat galat, jawaban dihapus dari layar. Teks dikembalikan ke kotak jawaban **kecuali** untuk `TURN_DUPLICATE`, karena jawaban itu sudah tersimpan dan mengirimnya lagi akan menggandakan.
- Percakapan dimuat ulang untuk `TURN_DUPLICATE` dan `TURN_STALE`. `IvSessionView.vue` sudah memuat ulang untuk semua 409 lewat `run()`. `InterviewView.vue` tidak punya perilaku itu, jadi memuat ulang daftar giliran sendiri untuk dua kode ini.

### 2.4 Flag

Tidak memakai flag. Ini perbaikan keutuhan data yang harus selalu aktif (aturan kerja 10 di rencana perbaikan: perbaikan keamanan, privasi, atau keutuhan data tidak memakai flag, dicatat di PR bagian "Pengecualian flag" untuk disetujui Andrian). Router ini kode bersama TNA dan DNA, jadi PR butuh review Andrian (CLAUDE.md aturan 7).

### 2.5 Migrasi

Tidak ada.

## 3. Yang tidak dicakup

- Jalur wawancara lain (`cca`, `ina`, wawancara DNA baru `dna-interview` di `/dna/wawancara`, `lim`) dan test konkurensi CCA yang flaky: RV-3.23.
- Mewajibkan `afterTurnId`. Banyak test API, suite regresi, dan skrip demo masih mengirim `{ text }` saja. Bila diwajibkan nanti, cukup ganti baris "tidak dikirim" di tabel 2.1 menjadi 400.
- Klik ganda di klien. Tombol Kirim sudah nonaktif selama `busy`; perbaikan ini tidak bergantung padanya.

## 4. Keputusan dari review spek

Dua reviewer egm (desain, zoom out + pemahaman). Yang diperbaiki di spek dan kode: pindah mode atau ulangi tidak boleh membuang jawaban (kode `TURN_DUPLICATE` dipisah dari `TURN_STALE`), layar DNA lama memuat ulang sendiri, kanonisasi id bigint, store mengembalikan alasan penolakan, daftar penulis giliran, pesan server tidak lagi menyebut perilaku klien, langkah bukti, alasan memakai id. Yang diterima apa adanya: biaya AI ganda pada kiriman bersamaan.

Code review diff (`mattpocock-skills:code-review`, sumbu Standards dan Spec). Diperbaiki: query giliran terakhir ikut memfilter `tenant_id` (CLAUDE.md aturan 2), duplikat juga dikenali bila jawaban tersimpan sudah dikoreksi, muat ulang di layar DNA lama tidak menimpa pesan galat aslinya, `afterTurnIdOf` dipindah ke `api/lna.ts`. Tidak diubah: konstanta bersama untuk kode galat (string kode galat dipakai langsung di seluruh repo), tipe kembalian campuran `addTurn` (pola `{ error }` sudah dipakai `correctTurn`). Tanpa flag: lihat 2.4.

## 5. Test

API (Postgres, `apps/api/tests/integration/rv-1-29-jawaban-ganda.test.js`):

- [x] T1 kiriman ulang berurutan: jawaban kedua dengan `afterTurnId` yang sama → 409 `TURN_DUPLICATE`; transkrip `ai, human, ai`; AI dipanggil satu kali; jawaban untuk pertanyaan berikutnya tetap diterima. Merah di kode lama.
- [x] T2 kiriman bersamaan: kedua permintaan lolos pemeriksaan awal dan menunggu AI tiruan; AI dilepas; satu menunggu kunci baris → status `[200, 409]`, kode `TURN_DUPLICATE`, transkrip `ai, human, ai`. Deterministik karena urutan diatur kunci, bukan waktu. Merah di kode lama (`[200, 200]`).
- [x] T3 `afterTurnId: null` pada sesi yang sudah punya giliran → 409 `TURN_STALE`.
- [x] T4 nilai tidak valid (`'abc'`, `-1`, `1.5`, `'0'`, `'007'`, di atas rentang bigint, `true`, objek) → 400.
- [x] T5 tanpa `afterTurnId` → perilaku lama (200).
- [x] Unit `tests/unit/turn-order.test.js`: kanonisasi `afterTurnId`, `lastTurnId`, pemilihan kode termasuk jawaban yang dikoreksi.
- [x] T6 jawaban berbeda untuk pertanyaan yang sudah berganti → 409 `TURN_STALE`; id sebagai angka JSON dan sebagai string sama-sama diterima.

Web e2e (API tiruan):

- [x] E1 `iv.spec.ts`: jawaban mengirim `afterTurnId` = id pertanyaan terakhir.
- [x] E2 `iv.spec.ts`: `TURN_DUPLICATE` → kotak jawaban kosong, percakapan dimuat ulang dengan satu jawaban dan pertanyaan berikutnya.
- [x] E3 `iv.spec.ts`: `TURN_STALE` → teks kembali ke kotak jawaban, pertanyaan baru tampil.
- [x] E4 `poc-dna-tna.spec.ts`: layar DNA lama mengirim `afterTurnId` dan menangani `TURN_DUPLICATE`.

## 6. Berkas

- [x] `apps/api/src/modules/interviews/turn-order.js` (baru), `index.js`
- [x] `apps/api/src/db/lna-stores.js` (`addTurn` saja)
- [x] `apps/web/src/screens/b6-iv/api.ts`, `IvSessionView.vue`
- [x] `apps/web/src/api/lna.ts`, `apps/web/src/views/InterviewView.vue`
- [x] test di atas, mock `e2e/support/wawancara.ts`
