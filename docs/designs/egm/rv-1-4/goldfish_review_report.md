# RV-1.4 PR 1 · Review egm dan keputusan tiap temuan (25 Des 2026)

Target putaran 1 dan 2: `docs/designs/rv-1-4-persetujuan.md`. Target review perubahan: diff PR ini terhadap `claude/project-thread-e9ajwy`. Reviewer spek hanya diberi path spek, daftar bacaan kode, `CLAUDE.md`, dan isi paket RV-1.4. Laporan mereka dipadatkan menjadi satu baris per temuan. Tidak ada temuan ESCALATE.

Kategori menurut `egm-resolve`: **PROPOSE FIX** (diperbaiki; di spek untuk putaran 1 dan 2, di kode, test, atau dokumen untuk review perubahan), **CONTEST** (tidak tepat, dengan rujukan), **DECLINE** (dicatat, tidak diperbaiki).

| Putaran | Lensa | Temuan | Berat |
| --- | --- | --- | --- |
| 1 | pemahaman, zoom out, desain, kesiapan implementasi, kecocokan dengan kode | 67 | 1 |
| 2 (jatah ulangan) | pemahaman, desain, kesiapan implementasi | 38 | 1 |
| Review perubahan | standar repo, kesesuaian dengan spek, kecocokan dengan kode, kesiapan implementasi | 34 | 1 |
| Ulangan atas prosedur | kesiapan implementasi | 15 | 6 |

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

## Review perubahan

Dijalankan setelah kode, test, dan dokumen selesai (commit `7381e66`). Dua lensa pertama dari `mattpocock-skills:code-review` (standar repo 11 temuan, kesesuaian dengan spek 6 temuan), dua lainnya agent egm (`egm:egm-codebase-details` 7 temuan, `egm:egm-implementation-readiness` 10 temuan). Tidak ada temuan pada tingkat Blocker, satu pada tingkat Major, dan tidak ada pekerjaan di luar spek. Temuan yang sama dari beberapa lensa digabung di tabel ini.

| Temuan | Keputusan |
| --- | --- |
| Berat (Major). Urutan langkah di prosedur tidak bisa dijalankan sekali tempel: token diminta di tengah blok, dan langkah sesudahnya bergantung padanya | PROPOSE FIX: `docs/ewi/teks-persetujuan.md` ditulis ulang, tiap blok satu langkah, dan semua perintahnya dijalankan persis di stack lokal |
| Prosedur: hash dihitung atas berkas yang belum tentu JSON sah; pemeriksaan sebaiknya di semua server dulu; arti `null` saat suara mati; arti tiap penolakan; pemulihan dari backup; langkah pemilik infra sebelum teks final | PROPOSE FIX di prosedur dan spek 3.10 |
| Syarat `if (consentTexts)` di rute platform tidak pernah salah | PROPOSE FIX: dihapus, spek 3.6 disamakan |
| Pemeriksaan "harus objek" ditulis berulang di `document.js` | PROPOSE FIX: satu fungsi yang juga mengembalikan hasilnya |
| Batas 8 kalimat lokasi ditulis di dua tempat | PROPOSE FIX: satu konstanta, dipakai juga oleh pola kode teks |
| Keadaan yang belum diuji: hanya rujukan legal yang berubah, membaca versi lama dan kalimat kedua, katalog kosong, cakupan yang cocok bukan di urutan pertama | PROPOSE FIX: empat test, masing-masing dibuktikan dengan merusak kodenya |
| Test bergantung pada isi basis data atau baris log suite lain | PROPOSE FIX: `warnings` pada test pertama tidak lagi dianggap kosong, dan baris log contoh diganti |
| Hak role aplikasi diberikan dan dicabut enam kali di `db-app-role.test.js` | PROPOSE FIX: satu kali untuk semua kasus |
| ADR 0006 belum menyebut pengecualian flag (CLAUDE.md aturan 3) | PROPOSE FIX: ditambahkan sebagai aturan ketiga yang tidak dipakai |
| `database-role-dan-migrasi.md` belum menyebut daftar tabel di skrip deploy | PROPOSE FIX |
| Spek tidak sama dengan kode atau test: klaim `textHash`, perakitan rute, langkah prosedur, isi test, satu istilah, dan nasib versi lama setelah pemulihan | PROPOSE FIX di 3.2, 3.6, 3.10, 6.1 sampai 6.3, dan bagian 9 |
| Pengaman turun belum ada untuk tabel baru | DECLINE: spek 3.5. PR 1 hanya bisa menyimpan teks latihan; PR 2 menambahkannya |
| Cara membaca `dryRun` berbeda dari rute `/tenants` | DECLINE: rute itu sudah ada dan di luar paket. Di sini nilai yang salah ketik ditolak, supaya tidak dianggap memasang |
| Nama `AUDIT_TABLES` sekarang mencakup tabel yang bukan log audit | DECLINE: kode bersama; arti daftarnya ditulis di komentarnya |
| Label baris log di web memakai percabangan per jenis | DECLINE: pola yang sudah ada di `PlatformView.vue` |
| Pernyataan INSERT dan hash contoh ditulis ulang di beberapa berkas test | DECLINE: tiap suite berdiri sendiri |

## Ulangan atas prosedur

Satu reviewer baru (`egm:egm-implementation-readiness`) membaca prosedur yang sudah ditulis ulang sebagai operator, karena temuan berat di review perubahan ada di sana. Tidak ada Blocker. Enam temuan Major semuanya tentang keadaan di luar "teks latihan di satu server": beberapa server, teks final, dan pemulihan. Tidak ada temuan pada kode.

| # | Temuan | Keputusan |
| --- | --- | --- |
| 1 | Major. Berkas dikirim ke legal sebelum diperiksa server, padahal memperbaikinya mengubah hash | PROPOSE FIX: periksa sebagai draf dulu, baru ke legal; spek 3.10 langkah 3 dan 4 |
| 2 | Major. Daftar periksa tidak memuat `version`, `legalStatus`, dan `legalReference`, yang tidak ikut di-hash | PROPOSE FIX |
| 3 | Major. Alamat dan token satu terminal hanya menunjuk satu server | PROPOSE FIX: satu jendela terminal per server |
| 4 | Major. Syarat sebelum teks final pertama tidak dirujuk dari langkah memasang | PROPOSE FIX: dirujuk di bagian 3 langkah 3. Menyebut berkas skrip servernya DECLINE: daftar itu milik pemilik infra dan disampaikan langsung ke sana |
| 5 | Major. `publishedAt: null` juga muncul untuk versi yang memang belum pernah dipasang di server itu | PROPOSE FIX: arsip mencatat server penerimanya, dan hanya itu yang dipulihkan |
| 6 | Major. Lokasi suara baru membuat API menolak menyala walau teksnya sudah terpasang | PROPOSE FIX: peringatan di bagian 5; kodenya pekerjaan PR 2 |
| 7–13 | Nomor urut bila server tertinggal, nomor yang sama di semua server, tidak ada `confirm` bila sudah terpasang, `NOT_FOUND` dan jawaban yang bukan JSON, arti kode lokasi, tab tempat token berada, letak masalah yang mulai dari 0 | PROPOSE FIX |
| 14 | Spek 3.10 langkah 9: jenis yang tidak dipakai tidak perlu `active` | PROPOSE FIX |
| 15 | Spek 6.2 butir 5: pesan untuk `legalReference` tidak diperiksa test | PROPOSE FIX: kalimat spek dipersempit |

Setelah perbaikan, semua perintah di prosedur dijalankan lagi di stack lokal, termasuk urutan draf ke final, versi yang sudah terpasang, jawaban yang bukan JSON, pemulihan dari backup, dan suara mati.
