# ADR 0005 · Paket DACUM: satu workbook, pengenal form ETA sebelum AI, jenjang hanya ditambah, tanpa sahkan otomatis

- Status: **Diusulkan** (11 Des 2026, PK-U3; keputusan user D1 11 Des 20.54 WIB; menunggu review Andrian)
- Spek: `docs/designs/pk-u3-paket-dacum.md`

Di UAT 11 Des HR mengunggah DACUM asli ke impor kamus dan ditolak, lalu harus memakai empat berkas hasil konversi tangan
dengan urutan yang rapuh (jabatan tanpa jenjang tidak bisa dilengkapi). Kami memutuskan model kompetensi satu jabatan masuk
lewat **satu workbook Paket DACUM** (Jabatan, Jenjang, Job Function, Kamus, Modul) yang dipratinjau lalu disimpan dalam
**satu transaksi**. DACUM mentah diubah ke paket itu: form DACUM ETA (layout v2.x) dikenali **tanpa AI** lebih dulu, dan agen
AI (Bedrock) hanya dipakai untuk format lain di balik flag terpisah. Keluaran keduanya lewat jalur validasi yang sama dengan
unggahan paket biasa, dan nama jabatan selalu pilihan pengguna, bukan keluaran AI.

## Pilihan yang ditimbang

- **Tetap impor per jenis berkas**: tidak ada kode baru, tetapi urutan dan ketergantungan antar berkas yang membuat UAT gagal tetap ada. Ditolak.
- **Agen AI untuk semua DACUM**: satu jalur, tetapi Bedrock di akun ELGOS belum terbuka (kasus AWS 179557208200016), biaya per unggah, dan hasil tidak deterministik untuk berkas yang formatnya sudah kita kenal. Ditolak; AI jadi jalur kedua.
- **Paket menimpa jabatan (hapus lalu tulis ulang)**: sederhana, tetapi menghapus asesmen, rencana, dan tautan modul yang menunjuk kompetensi lama. Ditolak; paket tidak pernah menghapus.

## Konsekuensi

- Jenjang baru hanya ditambah **di atas** jenjang tertinggi; menyisipkan atau mengubah urutan jenjang lewat paket adalah galat, karena `level_order` dipakai promosi dan data karyawan.
- Paket **tidak mengesahkan** kamus. Kompetensi baru atau berubah tetap menunggu Sahkan HR (A8), dan perubahan isi mereset pengesahan (A7).
- Modul LI unik per tenant: tautan modul ke jabatan lain dipertahankan dan pratinjau memberi peringatan bila butirnya ikut berubah untuk jabatan itu. Satu kunci paket per tenant mencegah dua paket menulis modul yang sama bersamaan.
- Tugas Ubah DACUM berjalan di memori proses API (satu instance di etavm2); restart menghapus tugas yang sedang berjalan.
