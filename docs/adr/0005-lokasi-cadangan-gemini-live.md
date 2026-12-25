# ADR 0005 · Gemini Live pindah ke lokasi cadangan di Amerika Serikat saat lokasi utama gagal

- Status: **Diusulkan** (11 Des 2026, paket B19b; menunggu review Andrian)
- Tanggal: 11 Des 2026
- Mengganti: konsekuensi "lokasi dipilih sekali saat deploy, bukan failover" di ADR 0004
- Diganti sebagian: pemeriksaan lokasi saat boot, oleh [ADR 0006](0006-katalog-teks-persetujuan.md) (25 Des 2026)

User meminta (11 Des) Gemini Live memakai lokasi `global` dengan cadangan AS. `gemini-3.8-live` tidak tersedia di `global`
(tabel lokasi Vertex 10 Des, smoke 25 Nov), jadi kami memakai daftar lokasi berurutan: `asia-south1` (Mumbai, latensi
terendah, PD-2b) lalu `us-central1`. Penyedia mencoba lokasi berikutnya hanya sebelum sambungan siap (`setupComplete`),
tidak pernah di tengah percakapan. Susunan lokasinya harus tercakup teks persetujuan suara terbaru. Semula ini dicek saat boot;
sejak ADR 0006, susunan tanpa kalimat di katalog membuat pilihan Suara tidak ditawarkan dan API tetap menyala.

## Pilihan yang ditimbang

- **Satu lokasi dipilih saat deploy** (ADR 0004): sederhana dan residensi pasti, tetapi gangguan satu wilayah atau billing
  wilayah mematikan semua wawancara suara. Ditolak atas permintaan user.
- **`global` lalu AS**: tidak mungkin saat ini; setiap sambungan membayar satu percobaan gagal ke `global`.
- **Daftar berurutan, Mumbai lalu AS** (dipilih). `global` tetap bisa dimasukkan ke daftar lewat env bila Google merilisnya.

## Konsekuensi

- Audio karyawan bisa diproses di AS. Teks persetujuan naik ke v0.3 (menyebut Mumbai atau AS), v0.2 dicabut, dan DPIA/DPA
  perlu ditambah transfer ke AS oleh legal sebelum flag `voice.realtime` dinyalakan untuk tenant sungguhan.
- Lokasi yang menerima data (`locationsContacted`, termasuk percobaan yang gagal setelah setup terkirim) dan yang melayani (`locationsServed`) dicatat di audit akhir sesi suara sebagai bukti residensi.
- Saat Mumbai mati, setiap sambungan menunggu sampai 4 detik sebelum pindah; tidak ada circuit breaker antarsesi.
