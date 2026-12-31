# RV-1.17 Layar wawancara: konfirmasi kirim dan penanda pertanyaan

Paket S (jalur ringan `egm-lite`) dari rencana perbaikan review 24 Des. Ditumpuk di atas RV-1.29 karena layarnya sama (`apps/web/src/screens/b6-iv/`). Menutup sebagian P1-13, P1-44, C-7, F-03, AI-6, UX-3, dan seluruh U8-2, U8-3. Jumlah minimum pertanyaan dan aturan cakupan wawancara ada di RV-3.23. Bergantung pada RV-1.1. Hanya mengubah web, tanpa API, migrasi, atau flag.

## Masalah

- Tombol yang mengirim wawancara ke HR langsung bekerja dengan satu klik: "Sesuai, kirim ke HR", "Kirim ringkasan dengan catatan", dan saat flag ringkasan mati "Selesai dan kirim" atau "Akhiri wawancara". Sesudah terkirim, jawaban tidak bisa diubah lagi.
- "Ulangi wawancara" menghapus semua jawaban dan ringkasan dengan satu klik.
- Chip "Pertanyaan 4 dari 8" dibaca peserta UAT 23 Des sebagai nilai 4/8. Angka 8 adalah batas atas (5 untuk sesi 15 menit), dan AI boleh selesai lebih cepat.

## Perubahan

1. **Konfirmasi.** Keempat aksi kirim dan "Ulangi wawancara" membuka `UiDialog` lebih dulu. Aksi baru berjalan sesudah tombol utama di dialog ditekan. "Batal" atau Esc menutup dialog tanpa aksi. Fokus awal ada di "Batal" (aksi aman), sesuai modern-web-guidance `dialog`: "put `autofocus` on the safe action (such as Cancel or Keep) in a destructive confirmation". Batal atau Esc mengembalikan fokus ke tombol pembuka, karena `<dialog>` bawaan melakukannya. Sesudah tombol utama, tombol pembuka nonaktif lalu hilang (langkah berganti), jadi fokus dipindah ke judul halaman (`h1` dengan `tabindex="-1"`) setelah aksi selesai. Fokus awal di Batal hanya berlaku selama dialog ini tanpa field, karena `UiDialog` memfokuskan field pertama bila ada.

   | Aksi | Judul dialog | Isi | Tombol utama |
   | --- | --- | --- | --- |
   | Sesuai, kirim ke HR | Kirim ringkasan ke HR? | Sesudah dikirim, jawaban dan ringkasan tidak bisa diubah lagi. | Kirim ke HR |
   | Kirim ringkasan dengan catatan (catatan valid) | Kirim ringkasan dengan catatan? | sama | Kirim ke HR |
   | Selesai dan kirim (flag ringkasan mati, AI selesai) | Kirim wawancara ke HR? | sama | Kirim ke HR |
   | Akhiri wawancara (flag ringkasan mati, AI belum selesai) | Akhiri wawancara sekarang? | AI belum selesai bertanya. Sesudah dikirim, Anda tidak bisa menjawab lagi. | Akhiri dan kirim |
   | Ulangi wawancara | Ulangi wawancara? | Semua jawaban dan ringkasan di wawancara ini akan dihapus, lalu Anda mulai lagi dari persetujuan. (Sisa ulangi tidak disebut, karena server juga bisa menolak karena batas wawancara per gap atau undangan yang lewat.) | Hapus dan ulangi |

   Catatan yang tidak valid tetap ditolak di form sebelum dialog terbuka.

2. **Penanda pertanyaan (diganti 31 Des, lihat bagian MoM UAT 23 Des di bawah).** Chip menjadi "Pertanyaan ke-n", dan di bawah judul Percakapan ada kalimat "AI bertanya paling banyak M pertanyaan dan bisa selesai lebih cepat." Batas n tetap `min(n, M)`. Chip tidak tampil sebelum ada pertanyaan, dan kalimat batas hanya tampil selama karyawan masih bisa menjawab. Contoh HR (`IvContohView`) dan transkrip read-only tidak mengirim batas, jadi keduanya tidak menampilkan penanda.

3. **Pesan selesai sesudah jawaban terakhir.** Test S1 menemukan bug. Sesudah halaman dimuat ulang saat pertanyaan terakhir (pertanyaan ke-batas) masih menunggu jawaban, layar menganggap AI sudah selesai. Akibatnya kotak jawaban hilang dan pesan "AI sudah selesai bertanya" tampil sebelum jawaban terakhir. Penyebabnya, `load()` menandai selesai bila jumlah giliran AI **mencapai** batas, padahal server (`nextQuestion` di `apps/api/src/modules/interviews/index.js`) mengajukan pertanyaan ke-batas lalu menunggu jawabannya. Sekarang tanda selesai di mode teks dipasang bila giliran terakhir milik karyawan, atau bila giliran AI yang tidak disela **melewati** batas. Kasus kedua hanya penjaga untuk data lama (test triase P7); jalur teks yang sekarang tidak menghasilkannya. Pesan selesai baru tampil sesudah jawaban terakhir.

Risiko yang diketahui dan tidak ditangani di paket ini:

- Bila AI gagal saat `/voice/switch` membuat pertanyaan pertama di mode teks, giliran terakhir tetap jawaban karyawan dan layar menganggap AI selesai sesudah muat ulang. Ini perilaku lama. Perbaikannya butuh tanda selesai dari server untuk mode teks, dan masuk RV-3.23 (aturan selesai wawancara).
- Di mode suara, judul dialog "Akhiri wawancara" dipilih saat dialog dibuka. Bila AI selesai selama dialog terbuka, judulnya tidak berubah; aksinya tetap sama (`/complete`).

Yang tidak diubah: layar Core Competencies, Developmental Needs, dan LIM yang memakai penanda serupa (bukan layar wawancara TNA ini), dan tampilan lain yang sudah sama dengan mockup. Aksi satu klik yang tersisa di layar itu menjadi milik RV-3.37.

## Review

Review spek `egm-design` dan code review dua sumbu (`mattpocock-skills:code-review`). Diperbaiki: sisa ulangi dihapus dari dialog, fokus sesudah aksi dipindah ke judul halaman, pembuka dialog kirim disatukan (`askSend`), klaim tentang contoh HR dan kasus P7 dikoreksi, risiko mode suara dicatat. Tidak diubah: test klik ganda tombol dialog (dialog ditutup sinkron sebelum aksi berjalan).

Review independen PR #97 (25 Des, head 2cd4ca2), triase:

- PR97-1 diperbaiki: saat AI belum selesai, "Lihat ringkasan temuan" membuka dialog "Akhiri wawancara dan lihat ringkasan?" (isi: tidak bisa menambah jawaban kecuali mengulang dari awal). Batal menyimpan jawaban yang sedang diketik. Sesudah AI selesai tetap satu klik, karena tidak ada lagi yang terkunci.
- PR97-2 diperbaiki: fokus pindah ke judul hanya bila aksi berhasil; bila server menolak, ringkasan galat tetap memegang fokus. Pesan sukses berada di `role="status"`.
- PR97-3 diperbaiki: `UiDialog` menerima `describedby`; isi dialog konfirmasi jadi deskripsi dialog.
- PR97-5 diperbaiki: jalur flag ringkasan mati memakai "Kirim hasil wawancara ke HR?" dengan isi "Sesudah dikirim, Anda tidak bisa mengubah jawaban. HR melihat temuan, bukan percakapan Anda." Pesan "AI sudah selesai bertanya" tidak lagi menyebut "memeriksa jawaban" bila flag mati.
- PR97-6: push perbaikan ini menjalankan job `regresi` (label sudah terpasang).
- PR97-7 diperbaiki: test P7 memeriksa kotak jawaban, test baru untuk langkah ringkasan dengan flag mati dan chip/kalimat batas.
- PR97-8 diperbaiki: kalimat batas hanya tampil di mode ketik.
- PR97-9 diperbaiki: daftar layar lain di atas.
- PR97-4 tidak diubah: perilaku lama (batas 3 wawancara per gap vs tombol catatan), dicatat untuk paket batas wawancara.

## Test (e2e, API tiruan, `apps/web/e2e/iv.spec.ts`)

- [x] K1 "Sesuai, kirim ke HR" membuka dialog; Batal tidak mengirim apa pun; fokus awal di Batal; "Kirim ke HR" mengirim; fokus pindah ke judul.
- [x] K2 "Ulangi wawancara" membuka dialog yang menyebut jawaban akan dihapus; Esc menutup tanpa permintaan; "Hapus dan ulangi" mengulang.
- [x] K3 "Kirim ringkasan dengan catatan" dan "Selesai dan kirim" (flag mati) baru mengirim sesudah dikonfirmasi.
- [x] P1 (diganti 31 Des) tidak ada "Pertanyaan ke-n", "n dari M", atau "paling banyak M pertanyaan".
- [x] S1 sesi dibuka saat pertanyaan ke-batas: kotak jawaban masih ada; sesudah jawaban terakhir kotak hilang dan pesan "AI sudah selesai bertanya" tampil. Merah di kode lama.

- [x] PR97-1 dialog ringkasan sebelum AI selesai; Batal menyimpan teks dan tidak meminta ringkasan.
- [x] PR97-2 fokus tetap di galat saat 409; pesan sukses di `role="status"`.
- [x] PR97-3 deskripsi dialog ulangi menyebut jawaban akan dihapus.
- [x] PR97-5/7 flag mati: dialog "Kirim hasil wawancara ke HR?" dengan teks baru; chip dan kalimat batas disembunyikan pada saatnya (diganti 31 Des: tidak pernah tampil).

Test lama yang memakai "Pertanyaan n dari 5" dan klik kirim tanpa konfirmasi disesuaikan.

## Berkas

- [x] `apps/web/src/screens/b6-iv/IvSessionView.vue`
- [x] `apps/web/src/ui/UiDialog.vue` (prop `describedby`)
- [x] `apps/web/src/screens/b6-iv/PercakapanWawancara.vue`, `iv.css` (jarak kalimat batas dihapus; `.iv-next` 31 Des)
- [x] `apps/web/e2e/iv.spec.ts`, `iv-suara.spec.ts`, `alur/jalur-utama.spec.ts`, `poc-dna-tna.spec.ts`
- [x] `tests/regresi/kasus-uat-11des.mjs` (UAT-4 menekan Kirim ke HR di dialog)

Panduan UAT di luar repo ikut berubah (langkah konfirmasi dan teks penanda). Pembaruannya dikerjakan thread panduan (RV-1.25), bukan paket ini.

## Perubahan 31 Des: MoM UAT 23 Des butir 6

Sumber: transkrip UAT 23 Des [143:42]-[144:16] (elgos-eksekusi/uat-23des). Pak Eji: "Harusnya nggak usah lah. Baru
bingung ... Jadi interviewee-nya nggak usah tahu sebenarnya ada berapa tanya." Andrian: "jumlah pertanyaan di take all".
Penguji: tombol Lihat ringkasan "harus geser ... ke bawah ... ketutupan".

1. **Penanda pertanyaan dihapus seluruhnya.** Chip "Pertanyaan ke-n" dan kalimat "AI bertanya paling banyak M
   pertanyaan" tidak tampil lagi, di mode teks maupun suara. Urutan pertanyaan juga ikut hilang karena tetap memberi tahu
   karyawan sudah berapa pertanyaan, dan MoM meminta jumlah pertanyaan dihapus. Kuota tetap dihitung server; layar tetap
   memakai `questionLimit` dari API hanya untuk menentukan AI selesai (penjaga data lama). Prop `questionLimit` di
   `PercakapanWawancara` dan `turns.ts` (`questionTurnCount`, hanya dipakai chip) dihapus.
2. **Langkah berikutnya terlihat tanpa menggulir.** Sesudah jawaban terakhir terkirim (respons `done`) atau AI menutup
   sesi suara (`ended: done`), wadah tombol langkah berikutnya (`.iv-next`) digulir ke layar dengan
   `scrollIntoView({ block: 'nearest' })`, halus kecuali pengguna memilih gerak dikurangi. Hanya di jalur sukses itu:
   tidak digulir saat halaman dimuat atau sesudah galat (ringkasan galat memegang fokus, temuan review egm). Fokus tidak
   dipindah. `scroll-margin-block` 24px memberi ruang tanpa mengubah tampilan. Tinggi kotak percakapan tidak diubah.
   Catatan 31 Des: versi ea0605cb sempat membuang gulir ini karena test lokal tampak lulus tanpanya; ternyata test itu
   berjalan terhadap server preview basi. Diuji ulang terhadap build bersih: tanpa gulir test laptop merah.

Test: `iv.spec.ts` "MoM UAT 23 Des: layar wawancara tidak menampilkan ..." dan "... di layar laptop pesan selesai dan
tombol ringkasan terlihat tanpa menggulir" (1366x768, merah di kode lama: tombol 81-99% di layar), `iv-suara.spec.ts`
"MoM UAT 23 Des: mode suara tidak menampilkan penanda pertanyaan". Test A2 poc30-pa (penghitung mode suara) dihapus
karena perilakunya dicabut MoM.

Tidak berubah: kuota pertanyaan server, dialog konfirmasi RV-1.17, pesan selesai, teks dialog.
Panduan pengguna (RV-1.25): kalimat "Tulisan 'Pertanyaan 2 dari 8' menjadi 'Pertanyaan ke-2'" di 01-karyawan harus
diganti "Jumlah pertanyaan tidak ditampilkan".
