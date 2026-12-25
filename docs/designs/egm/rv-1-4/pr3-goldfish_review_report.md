# RV-1.4 PR 3 · Review egm dan keputusan tiap temuan (25 Des 2026)

Target: [`docs/designs/rv-1-4-pr3-setuju-ulang.md`](../../rv-1-4-pr3-setuju-ulang.md). Reviewer hanya diberi path spek, standar egm, daftar bacaan kode, `CLAUDE.md`, `CONTEXT.md`, ADR 0006, spek PR 1 dan PR 2, dan isi paket RV-1.4. Tiap tahap dikerjakan atas naskah yang sudah memperbaiki temuan tahap sebelumnya. Laporan dipadatkan menjadi satu baris per temuan.

Kategori menurut `egm-resolve`: **PROPOSE FIX** (diperbaiki di spek), **CONTEST** (tidak tepat, dengan rujukan), **DECLINE** (dicatat, tidak diperbaiki). Tidak ada temuan ESCALATE.

## Tahap 1 · `egm:egm-zoom-out` (1 Blocker, 4 Major, 9 Nit)

| # | Temuan | Keputusan |
| --- | --- | --- |
| 1 | Blocker. Syarat gabung 3 menyuruh menyelesaikan analisis yang menunggu sebelum PR ini dipasang, padahal pekerjaan itulah yang seharusnya berhenti | PROPOSE FIX: dibalik. Jumlahnya dihitung, pekerjaannya tidak diselesaikan lebih dulu, dan HR menugaskan ulang yang masih dibutuhkan (bagian 8) |
| 2 | Major. HR yang menutup wawancara berjalan hanya diperiksa lokasinya, jadi jawaban karyawan yang belum menyetujui teks baru tetap dikirim | PROPOSE FIX: yang menentukan hanya status wawancara. `…/complete` oleh HR juga butuh persetujuan yang berlaku, dan akibatnya untuk HR ditulis di 3.2 |
| 3 | Major. Mengembalikan pengaturan AI lama untuk sementara membuat semua wawancara lain diminta setuju ulang dua kali | PROPOSE FIX: jalan keluarnya hanya menugaskan ulang (3.7). DECLINE untuk opsi baru di `run-analysis.js`: panduan operator sudah mencegah keadaannya |
| 4 | Major. Memasangkan test lewat judulnya tidak terlihat oleh orang yang mengubah test itu | DECLINE untuk sekarang: nomor di judul berarti mengubah sekitar 50 judul di berkas yang sedang diubah PR lain, dan judul di tabel dibaca HR dan legal (bagian 4 nomor 7). PROPOSE FIX untuk penomorannya: "Test 7" dan "Prosedur 1", karena `T-7` sudah dipakai spek lain |
| 5 | Major. Setuju ulang dan tabel janji sebaiknya dua PR | DECLINE: paketnya menetapkan tiga PR. Tabelnya di commit sendiri (bagian 4 nomor 8) |
| 6 | Daftar versi di tiap baris tabel janji bisa dihitung | PROPOSE FIX: kolomnya menjadi jenis persetujuan, dan versi baru hanya menambah baris untuk kalimat baru |
| 7 | Mencocokkan kalimat fakta sesi dengan kode layar lemah, karena kalimatnya disusun dari potongan | PROPOSE FIX: dicocokkan dengan e2e yang memeriksa tampilannya |
| 8 | Tiga dari enam kode lama tidak pernah diperiksa lokasinya | PROPOSE FIX: daftarnya tiga kode |
| 9 | Parameter jenis di `stillAgreed` berlebih | PROPOSE FIX: dibaca dari kodenya, dan berkas `consent-kind.js` tidak jadi dibuat. Satu galat untuk "sudah berubah" dan "belum terbit" |
| 10 | Kode suara di `…/voice/switch` tidak dipakai setuju ulang | PROPOSE FIX untuk kalimat di spek PR 2. DECLINE untuk menghapusnya: rute itu bagian dari spek B19 7.1 |
| 11 | Alasan tidak memeriksa pembetulan jawaban kurang tepat saat suara tersambung | PROPOSE FIX |
| 12 | Wawancara lama di `/api/dna/sessions` tidak bisa ditutup HR seperti yang ditulis | PROPOSE FIX: tertutup juga untuk HR |
| 13 | Dua salinan JSON versi 2 dan seterusnya dibandingkan dengan tangan | PROPOSE FIX: dipasang dari berkas di repo, dan folder itu menjadi arsipnya |
| 14 | RV-6.1 terpicu oleh perubahan ini dan tidak disebut | PROPOSE FIX: dicatat di bagian 9, tidak dikerjakan di sini |

## Tahap 2 · `egm:egm-comprehension` (13 Major, 14 Nit, dan 12 istilah)

Semua PROPOSE FIX. Reviewer hanya membaca spek dan glosarium, dan bisa menceritakan ulang setiap bagian. Yang diperjelas:

- **Definisi:** teks yang berlaku, cakupan, lokasi AI server, penyapu, panduan operator, teks utama dan teks suara, serta letak berkas versi 1. Entri "Kalimat lokasi AI" di `CONTEXT.md` ikut dibetulkan.
- **Yang bertentangan atau punya dua arti:** cara memanggil `stillAgreed`, galat untuk sambungan suara, "menutup" (kini hanya untuk `…/complete`), "kode lama", "wawancara ulang" dan "memulai dari awal", dan satu kalimat yang punya dua penjaga.
- **Batas yang belum disebut di tujuan:** percakapan suara yang tersambung, permintaan AI yang sedang berjalan, dan teks yang dipasang dari luar repo.
- **Yang dikerjakan orang:** pesan untuk HR menyebut langkahnya sendiri, karyawan yang menolak dan yang tidak merespons dipisah, dan alasan tidak menyelesaikan analisis lebih dulu di server yang lokasi AI-nya bukan Singapura.
- **Hubungan dengan spek lain:** koreksi atas spek PR 2 disebut di tempatnya (3.5), dan alasan tiap langkah yang tidak diperiksa ditulis di 3.2.
