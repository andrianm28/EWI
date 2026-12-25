# RV-1.4 PR 1 · Review spek egm dan keputusan tiap temuan (25 Des 2026)

Target: `docs/designs/rv-1-4-persetujuan.md`. Reviewer hanya diberi path spek, daftar bacaan kode, `CLAUDE.md`, dan isi paket RV-1.4. Laporan mereka dipadatkan menjadi satu baris per temuan. Tidak ada temuan ESCALATE.

Kategori menurut `egm-resolve`: **PROPOSE FIX** (diperbaiki di spek), **CONTEST** (tidak tepat, dengan rujukan), **DECLINE** (dicatat, tidak diperbaiki).

| Putaran | Lensa | Temuan | Berat |
| --- | --- | --- | --- |
| 1 | pemahaman, zoom out, desain, kesiapan implementasi, kecocokan dengan kode | 67 | 1 |
| 2 (jatah ulangan) | pemahaman, desain, kesiapan implementasi | 38 | 1 |

## Putaran 1

Dijalankan atas dua naskah: lensa pemahaman atas naskah pertama, empat lensa lain atas naskah yang sudah memperbaiki 14 temuan pemahaman.

### `egm:egm-comprehension` (14)

Semua PROPOSE FIX: aturan saat suara dimatikan, "versi berlaku" menurut nomor urut, arti draf dan final, bentuk yang di-hash, klaim penutupan masalah per PR, dua jalur pasang, prasyarat dan pemulihan, istilah yang belum diartikan (saluran, isian, berlaku, Admin Platform), kode rujukan, kode jenis, "SHA kandidat", akibat `CONSENT_TEXT_PENDING`, dua arti `current`, dan "bukan tujuan" yang bertentangan dengan perubahan layar log.

### `egm:egm-zoom-out` (10)

| # | Temuan | Keputusan |
| --- | --- | --- |
| 1 | Cakupan melekat pada seluruh teks, sehingga perlu belasan dokumen yang hampir sama dan draf lama bisa berlaku lagi | PROPOSE FIX: satu dokumen memuat semua kalimat lokasi; hanya versi terbaru yang bisa berlaku |
| 2 | Teks suara menyebut lokasi wawancara ketik; perlu peringatan yang tidak memblokir | PROPOSE FIX |
| 3 | Keterangan legal ikut di-hash, padahal dokumen legal memuat hash itu | PROPOSE FIX: hash atas `{ kind, text }` |
| 4 | Kode dan nomor urut menyatakan hal yang sama | PROPOSE FIX: kode diturunkan |
| 5 | Sifat hanya-tambah harus tetap berlaku bila hak role di server berbeda dari daftar di kode | PROPOSE FIX: trigger hanya mengenal pemilik tabel |
| 6 | Jenis dan isian dibekukan sebelum layarnya dikerjakan | PROPOSE FIX: masuk bersama layarnya |
| 7 | Pemeriksaan boot suara membaca konstanta di kode | PROPOSE FIX: catatan PR 2 |
| 8 | Nomor urut bisa bentrok dengan migrasi draf di PR 2 | PROPOSE FIX, diselesaikan di putaran 2 |
| 9 | Adapter di memori dan penanganan balapan berlebihan | PROPOSE FIX: adapter dihapus |
| 10 | Kolom `id` tidak terpakai, batasan meloloskan nilai kosong, aturan spasi dan bentuk Unicode tidak berguna | PROPOSE FIX |
| – | Usul tandingan: perbaiki dulu kalimat di empat layar | CONTEST: urutan PR ditetapkan paket RV-1.4 yang sudah disetujui, dan tidak ada PR yang dipasang ke server sebelum semuanya selesai |

### `egm:egm-design` (13)

| # | Temuan | Keputusan |
| --- | --- | --- |
| 1 | Berat. Sifat hanya-tambah bergantung pada hak role di server | PROPOSE FIX: ditegakkan trigger; dicoba di Postgres 16 dan diuji di `db-app-role.test.js` |
| 2 | Draf atau teks lama bisa berlaku | PROPOSE FIX: hanya versi terbaru, dan peringatan bila draf menggantikan final |
| 3 | Pemasangan langsung berlaku, tidak bisa ditarik, cukup satu akun, dan tidak tercatat di audit organisasi | PROPOSE FIX: dua langkah dan `replaces`. Tabel penarikan DECLINE (memasang ulang isi lama memberi hasil yang sama). Audit organisasi: lihat putaran 2, desain 10 |
| 4 | Cakupan dan kalimat bisa tidak cocok | PROPOSE FIX: peringatan |
| 5 | Hash memuat keterangan pemasangan | PROPOSE FIX |
| 6 | Jalur migrasi PR 2 bisa bentrok atau bergeser | PROPOSE FIX: catatan PR 2 |
| 7 | Pemulihan dari backup menghilangkan versi | PROPOSE FIX: prosedur arsip |
| 8 | Batasan meloloskan nilai kosong | PROPOSE FIX: `IS TRUE` |
| 9 | `down` dengan batasan lama menghalangi penghapusan akun pelaku | PROPOSE FIX |
| 10 | Rute baca memuat keterangan legal | PROPOSE FIX: tidak lagi |
| 11 | Karakter tak terlihat; kode dan jenis tidak cocok; nomor melompat jauh | PROPOSE FIX untuk dua yang pertama. Lompatan nomor: peringatan (putaran 2, desain 8) |
| 12 | Catatan untuk PR 2 dan PR 3 | PROPOSE FIX: bagian 9 |
| 13 | Tidak ada tabel risiko | PROPOSE FIX: bagian 8 |

### `egm:egm-implementation-readiness` (15) dan `egm:egm-codebase-details` (15)

Semua PROPOSE FIX. Kesiapan: tabel pesan galat, aturan teks sebagai kode, nilai kosong di batasan, test log yang gagal, isi fixture dan hash dari `jq`, fase kerja, test pertama, konfigurasi dan pembersihan test, asersi `platform.test.js`, nilai batas, kalimat perakitan, nilai `dryRun` lain, bukti di stack uji, pengecualian flag, dan kata yang dihindari di `CONTEXT.md`. Kode: hak role, nilai kosong, kalimat suara, nama kunci suara, klaim perakitan, `config.voice.locations` tetap berisi saat suara mati, `processing` dihitung untuk stub, `platform.test.js`, konfigurasi yang dibekukan, header JSON, pola `details`, balasan modul lain, batas 32 karakter di INA, daftar di `database-role-dan-migrasi.md`, dan penanda "baru" atau "ubah".

## Putaran 2

### `egm:egm-comprehension` (14)

| # | Temuan | Keputusan |
| --- | --- | --- |
| 1 | "Yang di-hash hanya yang dibaca karyawan" tidak benar: semua kalimat lokasi ikut | PROPOSE FIX: `textHash` terpisah dari `hash` |
| 2 | Nomor dan keterangan legal bisa berubah setelah diperiksa | PROPOSE FIX: `confirm` |
| 3 | Memasang jenis sungguhan sebelum PR 2 tampak aman | PROPOSE FIX: PR 1 hanya memuat jenis latihan |
| 4 | "Wawancara tertutup" bisa dibaca menutup wawancara ketik; tiga sebab `currentCode: null` tidak dibedakan | PROPOSE FIX: `status` per jenis |
| 5 | Judul aturan 5 terlalu luas; langkah sebelum mengganti pengaturan AI tidak ada | PROPOSE FIX |
| 6 | Langkah mengirim hash ke legal, mengambil token, dan header tidak ada | PROPOSE FIX |
| 7 | Tidak ada contoh jawaban periksa | PROPOSE FIX |
| 8 | Arti "versi terbaru" | PROPOSE FIX |
| 9 | 409 atau 400 di modul lain | PROPOSE FIX: PR 2 menyamakan |
| 10 | Urutan memasang ulang setelah pemulihan | PROPOSE FIX |
| 11 | Skrip deploy: apakah API gagal sebelum disesuaikan | PROPOSE FIX: tidak |
| 12 | Test pertama merah melewati fase | PROPOSE FIX: ditulis sebagai pengecualian |
| 13 | Latihan di server menahan `down` | PROPOSE FIX: pengaman turun pindah ke PR 2 dan tidak menghitung jenis latihan |
| 14 | Istilah profil dan kode jenis | PROPOSE FIX |

### `egm:egm-design` (12)

| # | Temuan | Keputusan |
| --- | --- | --- |
| 1 | Berat. "Kalimat pertama yang memuat semua lokasi" memilih kalimat yang terlalu luas untuk suara, dan kalimat sempit sesudahnya tidak pernah terpakai | PROPOSE FIX: cakupan server satu nilai yang harus sama persis, dan satu cakupan hanya boleh di satu kalimat |
| 2 | Dua kode dari satu versi punya hash yang sama; nilai isian tidak dicatat | PROPOSE FIX: `textHash`; isian dicatat mulai PR 2 |
| 3 | Hash saja tidak membuktikan dokumen diperiksa di server ini; dua pemasangan bersamaan mencatat penggantian yang tidak terjadi | PROPOSE FIX: `confirm` dan kunci per jenis |
| 4 | Jenis sungguhan bisa dipasang sebelum alurnya ada, lalu berbeda antar-lingkungan | PROPOSE FIX: `tna` dan `tna-suara` keluar dari PR 1 |
| 5 | Pengaturan AI diganti: jenisnya tertutup tanpa tanda; alternatif gagal boot tidak ditimbang | PROPOSE FIX: `status`, prosedur, log galat saat boot di PR 2, dan alternatif 6. Mencocokkan lokasi suara saat suara mati DECLINE: sudah dicakup `status` dan langkah 9 prosedur |
| 6 | Sesi yang sudah selesai dianalisis setelah pengaturan berganti | PROPOSE FIX sebagai pekerjaan PR 3. Fungsi tambahan di katalog DECLINE sampai ada pemakainya; tidak butuh migrasi |
| 7 | Cakupan ARN application inference profile adalah pernyataan operator | PROPOSE FIX: asumsi dan langkah prosedur |
| 8 | Nomor 999999 menghabiskan nomor | PROPOSE FIX: peringatan saat nomor melompat. Penolakan DECLINE: nomor memang boleh berbeda langkah antar-lingkungan |
| 9 | Latihan menahan `down` | PROPOSE FIX, sama dengan pemahaman 13 |
| 10 | ADR 0002 meminta perubahan lintas tenant dicatat di audit tenant | PROPOSE FIX: pengecualian ditulis di ADR 0006 |
| 11 | Spasi ganda, spasi tepi, dan huruf beraksen dua karakter lolos | DECLINE: beda hash ketahuan saat dicocokkan dengan dokumen legal; putaran 1 (zoom out 10) meminta aturan itu dihapus |
| 12 | Log audit platform bukan pembanding yang tepat untuk isi tabel | PROPOSE FIX: pembandingnya arsip dokumen legal |

### `egm:egm-implementation-readiness` (12)

Semua PROPOSE FIX: keadaan sebelum test pertama, bentuk jawaban `publish`, teks dan cara mencocokkan peringatan, test saluran suara, 409 untuk keterangan legal yang berbeda dan nomor terlewati, jenis dan pembersihan baris yang ditulis langsung, pola `parseCode`, urutan pesan `details`, log yang digagalkan lewat injeksi, `limit=200` di `platform.test.js`, cabang `down` saat ada riwayat, dan letak token serta penulis folder ini. Test untuk `current()` tidak dibuat karena fungsi itu baru ada di PR 2.
