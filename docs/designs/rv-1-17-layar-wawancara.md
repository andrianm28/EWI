# RV-1.17 Layar wawancara: konfirmasi kirim dan penanda pertanyaan

Paket S (jalur ringan `egm-lite`) dari rencana perbaikan review 24 Des. Ditumpuk di atas RV-1.29 karena layarnya sama (`apps/web/src/screens/b6-iv/`). Menutup sebagian P1-13, P1-44, C-7, F-03, AI-6, UX-3, dan seluruh U8-2, U8-3. Jumlah minimum pertanyaan dan aturan cakupan wawancara ada di RV-3.23. Bergantung pada RV-1.1. Hanya mengubah web, tanpa API, migrasi, atau flag.

## Masalah

- Tombol yang mengirim wawancara ke HR langsung bekerja dengan satu klik: "Sesuai, kirim ke HR", "Kirim ringkasan dengan catatan", dan saat flag ringkasan mati "Selesai dan kirim" atau "Akhiri wawancara". Sesudah terkirim, jawaban tidak bisa diubah lagi.
- "Ulangi wawancara" menghapus semua jawaban dan ringkasan dengan satu klik.
- Chip "Pertanyaan 4 dari 8" dibaca peserta UAT 23 Des sebagai nilai 4/8. Angka 8 adalah batas atas (5 untuk sesi 15 menit), dan AI boleh selesai lebih cepat.

## Perubahan

1. **Konfirmasi.** Keempat aksi kirim dan "Ulangi wawancara" membuka `UiDialog` lebih dulu. Aksi baru berjalan sesudah tombol utama di dialog ditekan. "Batal" atau Esc menutup dialog tanpa aksi. Fokus awal ada di "Batal" (aksi aman), sesuai modern-web-guidance `dialog`: "put `autofocus` on the safe action (such as Cancel or Keep) in a destructive confirmation". Fokus kembali ke tombol pembuka saat dialog ditutup, karena `<dialog>` bawaan melakukannya.

   | Aksi | Judul dialog | Isi | Tombol utama |
   | --- | --- | --- | --- |
   | Sesuai, kirim ke HR | Kirim ringkasan ke HR? | Sesudah dikirim, jawaban dan ringkasan tidak bisa diubah lagi. | Kirim ke HR |
   | Kirim ringkasan dengan catatan (catatan valid) | Kirim ringkasan dengan catatan? | sama | Kirim ke HR |
   | Selesai dan kirim (flag ringkasan mati, AI selesai) | Kirim wawancara ke HR? | sama | Kirim ke HR |
   | Akhiri wawancara (flag ringkasan mati, AI belum selesai) | Akhiri wawancara sekarang? | AI belum selesai bertanya. Sesudah dikirim, Anda tidak bisa menjawab lagi. | Akhiri dan kirim |
   | Ulangi wawancara | Ulangi wawancara? | Semua jawaban dan ringkasan di wawancara ini akan dihapus, lalu Anda mulai lagi dari persetujuan. Sisa ulangi sesudah ini: n kali. | Hapus dan ulangi |

   Catatan yang tidak valid tetap ditolak di form sebelum dialog terbuka.

2. **Penanda pertanyaan.** Chip menjadi "Pertanyaan ke-n", dan di bawah judul Percakapan ada kalimat "AI bertanya paling banyak M pertanyaan dan bisa selesai lebih cepat." Batas n tetap `min(n, M)`. Komponen `PercakapanWawancara` juga dipakai contoh HR (`IvContohView`), jadi perubahan ini ikut tampil di sana.

3. **Pesan selesai sesudah jawaban terakhir.** Catatan "AI sudah selesai bertanya…" (T10) sudah tampil bila AI selesai lebih cepat. Paket ini menambah test untuk jawaban terakhir saat kuota pertanyaan habis, supaya pesan itu tampil juga di sana dan kotak jawaban hilang.

Yang tidak diubah: layar INA dan LIM yang memakai penanda serupa (bukan layar wawancara TNA ini), dan tampilan lain yang sudah sama dengan mockup.

## Test (e2e, API tiruan, `apps/web/e2e/iv.spec.ts`)

- [ ] K1 "Sesuai, kirim ke HR" membuka dialog; Batal tidak mengirim apa pun; fokus awal di Batal; "Kirim ke HR" mengirim.
- [ ] K2 "Ulangi wawancara" membuka dialog yang menyebut jawaban akan dihapus; Esc menutup tanpa permintaan; "Hapus dan ulangi" mengulang.
- [ ] K3 "Kirim ringkasan dengan catatan" dan "Selesai dan kirim" (flag mati) baru mengirim sesudah dikonfirmasi.
- [ ] P1 chip "Pertanyaan ke-1" dan kalimat batas "paling banyak 5 pertanyaan"; teks "dari 5" tidak ada lagi.
- [ ] S1 jawaban terakhir saat kuota habis: kotak jawaban hilang dan pesan "AI sudah selesai bertanya" tampil.

Test lama yang memakai "Pertanyaan n dari 5" dan klik kirim tanpa konfirmasi disesuaikan.

## Berkas

- [ ] `apps/web/src/screens/b6-iv/IvSessionView.vue`
- [ ] `apps/web/src/screens/b6-iv/PercakapanWawancara.vue`
- [ ] `apps/web/e2e/iv.spec.ts`, `iv-suara.spec.ts`, dan e2e lain yang menekan tombol kirim
