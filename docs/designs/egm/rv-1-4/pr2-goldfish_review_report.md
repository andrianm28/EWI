# RV-1.4 PR 2 · Review egm dan keputusan tiap temuan (25 Des 2026)

Target: [`docs/designs/rv-1-4-pr2-layar-persetujuan.md`](../../rv-1-4-pr2-layar-persetujuan.md) dan delapan teks awal di `apps/api/migrations/20261225010410-consent-text-drafts/`. Reviewer hanya diberi path spek, standar egm, daftar bacaan kode, `CLAUDE.md`, dan isi paket RV-1.4. Tiap tahap dikerjakan atas naskah yang sudah memperbaiki temuan tahap sebelumnya. Laporan dipadatkan menjadi satu baris per temuan.

Kategori menurut `egm-resolve`: **PROPOSE FIX** (diperbaiki di spek atau teks awal), **CONTEST** (tidak tepat, dengan rujukan), **DECLINE** (dicatat, tidak diperbaiki). Tidak ada temuan ESCALATE.

## Tahap 1 · `egm:egm-zoom-out` (3 Major, 4 Nit)

| # | Temuan | Keputusan |
| --- | --- | --- |
| 1 | Major. Kalimat fakta sesi tampil di dalam teks yang di-hash, jadi "yang di-hash sama persis dengan yang dibaca" tidak tepat | PROPOSE FIX: fakta sesi tampil di atas judul teks, di luar komponennya. Pemakaian target dan realisasi ditulis di teks `tna` |
| 2 | Major. Dua kalimat untuk karyawan hanya benar bila flag tertentu menyala | PROPOSE FIX: aturan "satu teks untuk semua organisasi" di 3.7, dan kedua kalimat diganti |
| 3 | Major. Alasan menolak "teks ikut di jawaban sesi" tidak cocok dengan kode | PROPOSE FIX: rancangan diganti. Jawaban sesi membawa teksnya, tanpa permintaan kedua |
| 4 | Fungsi pemeriksa jenis tertutup mengulang `overview()` | PROPOSE FIX: dihapus |
| 5 | `tna-dampak` pindah dari PR 3 tanpa penjelasan | PROPOSE FIX: ditulis di 3.1 beserta alasannya |
| 6 | "Kurung kurawal belum didukung" menyiratkan fitur yang akan datang | PROPOSE FIX: menjadi larangan biasa |
| 7 | Kode lama di seed demo | PROPOSE FIX: tidak diubah, alasannya ditulis di 3.6 |

## Tahap 2 · `egm:egm-comprehension` (11 Major, 4 Nit)

Semua PROPOSE FIX di spek: hubungan dokumen, versi, kode teks, `hash`, dan `textHash`; aturan teks yang berlaku dan arti `draft`; "kode teks" dan "kode sumber"; arti cakupan; isi tabel perubahan teks dan kalimat lokasi suara; pengecualian dari "tiap kalimat fakta sudah dicocokkan"; syarat gabung di kepala dokumen; alur suara dari sisi karyawan; tabel jenis, layar, modul, dan tabel; semua kalimat fakta sesi; asal kode yang dikirim layar lama; alasan tiap berkas di daftar perubahan; pengecualian dari "tampilan tidak berubah"; sumber di luar repo; dan sembilan istilah yang belum diartikan.

## Tahap 3 · `egm:egm-design` (5 Major, 6 Nit)

| # | Temuan | Keputusan |
| --- | --- | --- |
| 1 | Major. "Bukan percakapan Anda" di teks `tna` dan `tna-dampak` lebih kuat dari kenyataan, karena temuan bisa memuat kutipan jawaban | PROPOSE FIX: kembali ke "bukan percakapan lengkap Anda", dan teksnya menyebut kutipan singkat |
| 2 | Major. Pengaturan AI yang diganti sebelum PR 3 juga mengenai sesi yang sudah disetujui | PROPOSE FIX: baris risiko dan aturan di prosedur. Memeriksa lokasi yang disetujui pada tiap giliran DECLINE di sini: itu pekerjaan PR 3 |
| 3 | Major. Kalimat untuk atasan di `lim` belum tepat untuk tim dengan satu peserta | PROPOSE FIX: teksnya menyebut keadaan itu |
| 4 | Major. Teks suara dan teks ukur dampak belum menyebut data jabatan yang dikirim ke AI | PROPOSE FIX: satu kalimat di `tna-suara` dan satu di `tna-dampak` |
| 5 | Major. "Sampai teks v1.0 terbit" di ADR 0004 menjadi rancu setelah ada `tna-suara-v1` berstatus draf | PROPOSE FIX: syaratnya ditulis ulang di 3.5, ADR 0004, spek B19, dan prosedur |
| 6 | Pemeriksaan sebelum deploy di tabel risiko belum bisa dijalankan di server yang memakai rilis lama | PROPOSE FIX: memakai log boot |
| 7 | Kalimat lokasi menyebut Claude, sedangkan cakupan hanya memuat lokasi | PROPOSE FIX: aturan di 3.7 dan prosedur |
| 8 | "Kembali ke suara" buntu bila teks suara berganti di tengah sesi | PROPOSE FIX: 409, supaya halaman memuat ulang. Membandingkan `textHash` DECLINE di sini: aturan itu masuk bersama setuju ulang di PR 3 |
| 9 | Dua kalimat fakta sesi tidak benar untuk sesi tanpa target yang meleset | PROPOSE FIX: dua kalimat baru, dipilih dari data sesi |
| 10 | Id isi teks untuk `aria-describedby` belum disebut | PROPOSE FIX |
| 11 | Pengaman turun mengenali versi dari API hanya lewat nomor urut | PROPOSE FIX: nomor urut dan hash, untuk kedua migrasi katalog |
