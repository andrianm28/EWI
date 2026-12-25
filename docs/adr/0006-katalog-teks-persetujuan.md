# ADR 0006 · Teks persetujuan disimpan di katalog yang hanya bisa ditambah; server memilih kalimat lokasi AI-nya

- Status: **Diusulkan** (25 Des 2026, paket RV-1.4, PR #102; menunggu review Andrian)
- Spek: `docs/designs/rv-1-4-persetujuan.md`

Teks persetujuan wawancara AI ditulis di lima layar dan kode versinya di tiga berkas lain. Akibatnya teks dari legal hanya
bisa dipasang lewat commit dan deploy, satu kode versi mewakili beberapa teks, dan kalimat "diproses di Singapura" tidak
terikat pada pengaturan AI server. Kami memutuskan teks persetujuan disimpan di satu katalog di basis data dan dipasang
Admin Platform lewat `/api/platform/consent-texts`. Versi yang sudah terbit tidak bisa diubah atau dihapus. Satu versi memuat
kalimat lokasi AI untuk tiap pengaturan yang mungkin, dan server memakai kalimat yang cakupannya sama persis dengan
pengaturannya. Tanpa kalimat yang cocok, tidak ada teks yang berlaku dan wawancara jenis itu tertutup.

Tiga aturan yang biasa tidak dipakai di sini. Dua yang pertama karena katalog ini berlaku untuk semua tenant:

- **Tanpa `tenant_id`.** Aturan arsitektur 2 di `CLAUDE.md` mengatur data bisnis tenant. Teks persetujuan adalah data platform, seperti `platform_settings`.
- **Dicatat di log audit platform saja.** ADR 0002 meminta perubahan lintas tenant juga dicatat di audit tenant sasaran. Pemasangan teks tidak punya tenant sasaran.
- **Tanpa flag baru.** Aturan arsitektur 3 meminta fitur baru di balik flag yang default mati. Rute memasang memakai flag `platform.console` yang sudah ada. Rute membaca tanpa flag, karena teks persetujuan harus terbaca di semua organisasi yang wawancaranya hidup (spek 3.8). Persetujuan Andrian atas butir ini adalah syarat gabung.

## Pilihan yang ditimbang

- **Teks tetap di kode, dirapikan ke satu berkas**: paling sedikit kode, tetapi teks final dari legal tetap butuh commit baru, sehingga SHA kandidat rilis yang sedang diuji berubah. Ditolak.
- **Tabel yang bisa diubah, dengan riwayat**: mudah memperbaiki salah ketik, tetapi bukti "teks mana yang disetujui karyawan" jadi bergantung pada riwayat yang harus dijaga sendiri. Ditolak.
- **Satu dokumen per pengaturan AI**: sekitar 18 dokumen yang hanya berbeda satu kalimat, dan versi lama bisa berlaku lagi saat pengaturan berganti. Ditolak.
- **Aplikasi menolak boot bila ada jenis tanpa teks yang cocok**: satu teks yang kurang mematikan seluruh aplikasi, padahal memperbaikinya butuh aplikasi yang hidup. Ditolak; yang tertutup hanya jenis itu.

## Konsekuensi

- Teks yang salah diperbaiki dengan memasang versi baru. Tidak ada penarikan.
- Pemasangan langsung berlaku untuk semua tenant, jadi dua langkah: periksa dulu, lalu pasang dengan kode konfirmasi dari pemeriksaan itu.
- Sebelum mengganti pengaturan AI server, versi yang memuat kalimat untuk pengaturan baru harus terpasang. Bila tidak, wawancaranya tertutup.
- Berkas teks dan hash-nya diarsipkan bersama dokumen legal, di luar basis data. Prosedurnya di `docs/ewi/teks-persetujuan.md`.
- Katalog baru dipakai layar persetujuan di PR berikutnya. Sampai itu, teks yang dibaca karyawan masih yang ditulis di layar.
