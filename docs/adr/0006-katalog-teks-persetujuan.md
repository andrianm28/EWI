# ADR 0006 · Teks persetujuan disimpan di katalog yang hanya bisa ditambah; server memilih kalimat lokasi AI-nya

- Status: **Diusulkan** (25 Des 2026, paket RV-1.4; menunggu review Andrian)
- Spek: `docs/designs/rv-1-4-persetujuan.md` (katalog, PR #102), `docs/designs/rv-1-4-pr2-layar-persetujuan.md` (layar, PR #105), dan `docs/designs/rv-1-4-pr3-setuju-ulang.md` (setuju ulang)
- Mengganti: pemeriksaan lokasi suara saat boot di ADR 0005

Teks persetujuan wawancara AI ditulis di lima layar dan kode versinya di tiga berkas lain. Akibatnya teks dari legal hanya
bisa dipasang lewat commit dan deploy, satu kode versi mewakili beberapa teks, dan kalimat "diproses di Singapura" tidak
terikat pada pengaturan AI server. Kami memutuskan teks persetujuan disimpan di satu katalog di basis data dan dipasang
Admin Platform lewat `/api/platform/consent-texts`. Versi yang sudah terbit tidak bisa diubah atau dihapus. Satu versi memuat
kalimat lokasi AI untuk tiap pengaturan yang mungkin, dan server memakai kalimat yang cakupannya sama persis dengan
pengaturannya. Tanpa kalimat yang cocok, tidak ada teks yang berlaku dan wawancara jenis itu tertutup.

Satu kode teks berarti tepat satu teks. Karena itu teksnya tidak punya isian: topik, jabatan, dan jumlah pertanyaan
ditampilkan aplikasi di atas teks, bukan di dalamnya. Layar menerima teks yang berlaku bersama jawaban sesi dan menampilkannya
apa adanya.

Persetujuan mengikat tepat satu teks. Bila teks yang berlaku berganti selagi wawancara berjalan, karyawan setuju ulang sebelum
menjawab, meringkas, atau mengirim, kecuali isi teksnya sama persis. Setelah wawancaranya selesai karyawan tidak menambah
jawaban lagi, jadi yang diperiksa tinggal lokasinya: bila lokasi AI yang ia setujui bukan lokasi server sekarang, analisisnya
tertahan sampai ia setuju ulang atau lokasinya cocok lagi.

Tiga aturan yang biasa tidak dipakai di sini. Dua yang pertama karena katalog ini berlaku untuk semua tenant:

- **Tanpa `tenant_id`.** Aturan arsitektur 2 di `CLAUDE.md` mengatur data bisnis tenant. Teks persetujuan adalah data platform, seperti `platform_settings`.
- **Dicatat di log audit platform saja.** ADR 0002 meminta perubahan lintas tenant juga dicatat di audit tenant sasaran. Pemasangan teks tidak punya tenant sasaran.
- **Tanpa flag baru.** Aturan arsitektur 3 meminta fitur baru di balik flag yang default mati. Rute memasang memakai flag `platform.console` yang sudah ada. Rute membaca tanpa flag, karena teks persetujuan harus terbaca di semua organisasi yang wawancaranya hidup (spek katalog 3.8). Perpindahan layar ke katalog juga tanpa flag, karena flag yang mati mengembalikan kalimat lokasi yang bisa salah (spek layar 3.10). Setuju ulang juga tanpa flag, karena flag yang mati membiarkan jawaban diproses di lokasi yang tidak disetujui (spek setuju ulang 3.9). Persetujuan Andrian atas butir ini adalah syarat gabung.

## Pilihan yang ditimbang

- **Teks tetap di kode, dirapikan ke satu berkas**: paling sedikit kode, tetapi teks final dari legal tetap butuh commit baru, sehingga SHA kandidat rilis yang sedang diuji berubah. Ditolak.
- **Tabel yang bisa diubah, dengan riwayat**: mudah memperbaiki salah ketik, tetapi bukti "teks mana yang disetujui karyawan" jadi bergantung pada riwayat yang harus dijaga sendiri. Ditolak.
- **Satu dokumen per pengaturan AI**: sekitar 18 dokumen yang hanya berbeda satu kalimat, dan versi lama bisa berlaku lagi saat pengaturan berganti. Ditolak.
- **Isian di dalam teks** (`{kompetensi}`): kalimat tujuan bisa menyebut topiknya, tetapi satu kode lalu mewakili banyak teks, dan nilai isiannya harus ikut disimpan sebagai bukti. Ditolak.
- **Wawancara yang sedang berjalan diselesaikan dengan teks lama**: karyawan tidak terganggu, tetapi jawabannya diproses di tempat atau dilihat pihak yang tidak ia setujui. Ditolak.
- **Wawancara yang sedang berjalan dikembalikan ke awal saat teksnya berganti**: memakai langkah persetujuan yang sudah ada, tetapi jawabannya hilang atau undangannya sudah berakhir. Ditolak.
- **Wawancara selesai yang lokasinya tidak cocok lagi ditugaskan ulang**: layar wawancara yang selesai tidak berubah, tetapi karyawannya menjawab semuanya lagi, dan beberapa alur penugasan tidak membolehkannya. Ditolak.
- **Aplikasi menolak boot bila ada jenis tanpa teks yang cocok**: satu teks yang kurang mematikan seluruh aplikasi, padahal memperbaikinya butuh aplikasi yang hidup. Ditolak; yang tertutup hanya jenis itu.

## Konsekuensi

- Teks yang salah diperbaiki dengan memasang versi baru. Tidak ada penarikan.
- Memasang versi yang isinya berubah membuat semua karyawan yang wawancaranya sedang berjalan setuju ulang. Memasang ulang teks yang sama, misalnya dari draf menjadi final, tidak.
- Tiap kalimat di teks persetujuan dipasangkan dengan penjaganya di tabel janji (`docs/ewi/janji-persetujuan.md`), dan test memeriksa bahwa tidak ada kalimat yang terlewat.
- Pemasangan langsung berlaku untuk semua tenant, jadi dua langkah: periksa dulu, lalu pasang dengan kode konfirmasi dari pemeriksaan itu.
- Sebelum mengganti pengaturan AI server, versi yang memuat kalimat untuk pengaturan baru harus terpasang. Bila tidak, wawancaranya tertutup. Wawancaranya tidak perlu ditutup lebih dulu: yang sedang berjalan dan analisis yang belum selesai menunggu karyawannya setuju ulang.
- Berkas teks versi 2 dan seterusnya disimpan di `docs/ewi/teks-persetujuan/`, dan dokumen pengesahan yang memuat hash-nya disimpan legal. Prosedurnya di `docs/ewi/teks-persetujuan.md`.
- Versi 1 tiap jenis dipasang migrasi, supaya wawancara tidak tertutup setelah deploy. Versi itu masih draf yang menunggu legal, dan tidak tercatat di log audit platform karena tidak dipasang oleh akun.
- Migrasinya tidak bisa diturunkan setelah ada karyawan yang menyetujui teks di katalog, karena teks itu bukti persetujuannya.
