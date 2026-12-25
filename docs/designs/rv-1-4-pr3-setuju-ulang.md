# RV-1.4 · Persetujuan dari satu sumber · PR 3: setuju ulang dan tabel janji

Status: draf, sedang direview. Lanjutan dari [spek PR 1](rv-1-4-persetujuan.md) (katalog teks persetujuan) dan [spek PR 2](rv-1-4-pr2-layar-persetujuan.md) (empat layar menampilkan teks dari katalog). Istilah mengikuti [`CONTEXT.md`](../../CONTEXT.md), bagian "Privasi karyawan".

Base: branch `claude/project-thread-cpsnet-pr2` (PR 2, yaitu PR #105). PR ini dibuka sebagai draf di atasnya.

**Syarat gabung:**

1. PR #105 lebih dulu, beserta syarat gabungnya sendiri (PR #102, #96, dan #92).
2. Dua orang menyetujui PR ini di GitHub, salah satunya Andrian, karena PR ini mengubah persetujuan karyawan. Andrian juga menyetujui bagian 3.9 (tanpa flag).

Rujukan dan istilah:

- `RV-x.y`, `P0-2` dan sejenisnya, `[⚠️ BELUM TERVERIFIKASI]`, `[⏳ DITERIMA]`, dan **kode teks** berarti sama seperti di spek PR 2.
- **Panduan operator** adalah [`docs/ewi/teks-persetujuan.md`](../ewi/teks-persetujuan.md), panduan untuk Admin Platform yang memasang teks.
- **Lokasi AI server** adalah tempat server itu menyuruh AI memproses data, menurut pengaturannya, bukan tempat servernya berada. Misalnya `in-region:ap-southeast-1` (Singapura) atau `cross-region:global` (berbagai negara). "Server Singapura" di dokumen ini berarti server yang lokasi AI-nya Singapura.
- **Tabel janji** disebut "tabel klaim" di spek PR 1 dan PR 2.

## 0. Ringkasan

| Sebelum | Sesudah |
| --- | --- |
| Karyawan yang sudah mulai wawancara meneruskannya dengan teks yang dulu ia setujui, walau teks atau lokasi AI servernya sudah berganti | Sebelum menjawab, meringkas, atau mengirim, ia membaca dan menyetujui teks yang berlaku. Jawabannya tetap ada. Bila isi teksnya sama persis, ia tidak ditanya lagi |
| HR bisa menutup wawancara yang masih berjalan dan mengirim jawabannya ke AI, walau teksnya sudah berganti | HR baru bisa menutupnya setelah karyawannya menyetujui teks yang berlaku |
| Setelah wawancara selesai, jawabannya dianalisis AI di mana pun lokasi AI servernya | Dianalisis hanya bila lokasi AI yang disetujui karyawan masih lokasi AI server sekarang |
| Mengganti lokasi AI server butuh mematikan sementara fitur wawancara di semua organisasi | Cukup memasang teksnya, menunggu analisis yang tersisa selesai, lalu mengganti pengaturannya |
| Tidak ada yang menunjukkan apa yang membuat sebuah kalimat di teks persetujuan tetap benar | Tiap kalimat di berkas teks punya baris di tabel janji: test otomatis, prosedur yang dikerjakan orang, atau bukan janji. CI gagal bila ada kalimat tanpa baris |

Tidak ada migrasi basis data, endpoint baru, atau flag baru.

## 1. Masalah

1. **Wawancara yang sudah berjalan tidak ikut berubah.** Sejak PR 2, karyawan yang baru memulai wawancaranya membaca lokasi AI yang sebenarnya. Karyawan yang sudah menyetujui teks lama ("di Singapura") terus menjawab, dan jawabannya dikirim ke AI di mana pun lokasi AI servernya. Hal yang sama terjadi setiap kali versi teks baru dipasang atau pengaturan AI server diganti. Ini bagian yang tersisa dari P0-2, B-1, C-1, F-01, H-01, dan LEG-2.
2. **Jawaban juga dikirim ke AI setelah wawancaranya selesai.** Analisis Training Needs dan usulan skor Developmental Needs berjalan di latar setelah karyawan mengirim, dan HR bisa mengulangnya berhari-hari kemudian. Keduanya tidak memeriksa teks yang disetujui.
3. **Kalimat di teks persetujuan tidak terikat pada apa pun.** Aplikasi bisa berubah sehingga sebuah kalimat tidak benar lagi, tanpa ada yang tahu (OC-1.4, B-6, C-9). Beberapa kalimat bahkan bukan perilaku aplikasi, melainkan janji organisasi, misalnya bahwa menolak wawancara tidak berdampak pada penilaian kerja, dan belum ada pemiliknya.

## 2. Tujuan dan bukan tujuan

Tujuan:

- Selama wawancara berjalan, jawaban karyawan dikirim ke AI hanya bila teks yang ia setujui masih berlaku. Setelah selesai, hanya bila lokasi AI yang ia setujui masih lokasi AI server. Pengecualiannya dua: percakapan suara yang sudah tersambung (3.5), dan permintaan ke AI yang sedang berjalan saat teksnya berganti (bagian 5).
- Karyawan yang diminta setuju ulang tidak kehilangan jawaban, termasuk yang sedang diketik.
- Tiap kalimat di teks persetujuan punya penjaga yang bisa ditunjuk. Kalimat tanpa penjaga di berkas teks yang ada di repo menggagalkan CI.

Bukan tujuan:

- Memberi tahu karyawan lewat email bahwa teksnya berganti, dan layar HR untuk keadaan persetujuan.
- Menarik persetujuan di modul selain Training Needs (RV-3.29).
- Pengungkapan AI untuk saran tindakan, verifikasi tindakan, dan Asisten ELGOS (RV-3.26). Ketiganya tidak mengirim jawaban wawancara ke AI: yang dikirim judul temuan, percakapan verifikasinya sendiri, dan angka yang boleh dilihat penanyanya.
- Menyimpan `textHash` di baris sesinya (RV-3.12). Sekarang nilainya hanya ada di log audit organisasi.
- Teks final dan tanda tangan prosedurnya (RV-2.3).

## 3. Rancangan

### 3.1 Dua pertanyaan tentang persetujuan lama

Dua aturan dari spek PR 2 bagian 3.1 menjadi dasarnya:

- Tiap kalimat lokasi AI menyimpan **cakupan**, yaitu daftar lokasi AI yang membuat kalimat itu benar. Karyawan tidak membacanya, jadi cakupan tidak ikut dihitung di `textHash`.
- **Teks yang berlaku** untuk sebuah jenis adalah versi terbarunya, dengan kalimat lokasi yang cakupannya memuat lokasi AI server. Bila versi terbaru tidak punya kalimat seperti itu, tidak ada teks yang berlaku, walaupun versi sebelumnya punya.

| Pertanyaan | Dipakai untuk | Jawabannya "ya" bila |
| --- | --- | --- |
| Apakah teks yang disetujui masih berlaku? | Wawancara yang sedang berjalan. Karyawannya bisa ditanya lagi | Ada teks yang berlaku untuk jenis itu, dan kodenya sama dengan yang disetujui, atau `textHash` keduanya sama |
| Apakah lokasi AI yang disetujui masih lokasi AI server ini? | Wawancara yang sudah selesai. Karyawannya tidak bisa ditanya lagi lewat aplikasi | Lokasi AI server termasuk cakupan kalimat lokasi di teks yang disetujui, atau teks itu masih berlaku |

Yang menentukan pertanyaannya hanya status wawancara, bukan siapa yang meminta atau rute mana yang dipanggil.

`textHash` menghitung teks seperti yang dibaca karyawan. Karena itu memasang ulang teks yang sama sebagai versi baru, misalnya draf yang disahkan legal tanpa perubahan, tidak membuat siapa pun ditanya lagi.

Untuk wawancara yang selesai, versi baru di lokasi yang sama tidak menghentikan analisisnya. Yang mengikat tetap teks yang disetujui karyawan itu. Bagian "atau teks itu masih berlaku" di baris kedua menjamin bahwa wawancara yang boleh dilanjutkan juga boleh dianalisis. Contohnya: versi 1 menulis "di pusat data Asia Pasifik" untuk satu lokasi AI, dan versi 2 memakai kalimat yang sama untuk dua lokasi. Di lokasi yang kedua, teksnya sama persis dengan yang disetujui, tetapi cakupan versi 1 tidak memuatnya.

Keduanya menjadi fungsi di `createConsentTextCatalog`, ditambah dua fungsi yang menolak:

```
stillAgreed(code)               -> boolean
requireAgreed(code, message)    // melempar bila tidak lagi berlaku
agreeAgain(kind, code, sent)    -> { code, textHash }
locationAgreed(code)            -> boolean
```

| Fungsi | Keadaan | Jawaban |
| --- | --- | --- |
| `requireAgreed` | Teks yang disetujui tidak berlaku lagi, atau tidak ada teks yang berlaku | 409 `CONSENT_VERSION_OUTDATED`. Pesan bawaannya untuk karyawan: "Langkah tadi belum dijalankan, karena persetujuan Anda untuk wawancara ini perlu diperbarui." |
| `agreeAgain` | Persetujuan lama masih berlaku | 409 `INVALID_STATE` "Persetujuan Anda masih berlaku" |
| `agreeAgain` | Selain itu | Sama dengan `agree` (spek PR 2 bagian 3.3) |

`code` adalah kode teks yang tersimpan di sesi. Tiga fungsi yang hanya memeriksa tidak butuh jenisnya, karena jenis terbaca dari kodenya (`tna-v1.2` berjenis `tna`).

**Kode dari sebelum ada katalog** tidak punya `textHash`, jadi wawancara yang berjalan dengan kode itu selalu diminta setuju ulang. Untuk `locationAgreed`, lokasinya diambil dari daftar tetap berisi tiga kode: `tna-consent-id-v1.0`, `tna-consent-id-v1.1`, dan `dna-posisi-consent-id-v1.0`. Ketiganya `in-region:ap-southeast-1` (spek PR 2 bagian 9). Kode lama lain tidak perlu ada di sana, karena wawancaranya tidak punya pekerjaan AI setelah selesai (3.6). Daftar ini tidak akan bertambah, karena kode lama tidak bisa disetujui lagi. Kode lain dan sesi tanpa kode dianggap tidak cocok.

### 3.2 Wawancara yang sedang berjalan

Satu aturan untuk semua modul: permintaan yang mengirim jawaban karyawan ke AI atau ke HR memanggil `requireAgreed` lebih dulu, siapa pun yang meminta. Pemeriksaannya tepat setelah hak akses dan status sesi, sebelum ada yang disimpan atau dikirim.

| Modul | Diperiksa |
| --- | --- |
| Training Needs | `…/turns`, `…/summary`, `…/summary/confirm`, `…/complete`, `…/voice/switch`. Sambungan suara punya galatnya sendiri (3.5) |
| Core Competencies, Developmental Needs | `…/turns`, `…/summary`, `…/summary/confirm` |
| Wawancara ulang, yaitu wawancara setelah pelatihan untuk mengukur hasilnya (LIM) | `…/turns`, termasuk giliran terakhir yang memberi skor |

`…/summary/confirm` ikut diperiksa walau tidak semuanya memanggil AI. Langkah itu mengirim hasilnya ke HR, dan teks persetujuan juga menyebut siapa yang melihat hasilnya.

`…/complete` juga dipakai HR untuk menutup wawancara yang tidak diselesaikan karyawannya, dan jawabannya langsung dianalisis AI. Pesan untuk HR: "Persetujuan karyawan untuk wawancara ini perlu diperbarui. Minta karyawan membuka wawancaranya dan menyetujui teks yang baru, lalu tutup lagi." Akibatnya, setelah teksnya berganti HR tidak bisa menutup wawancara karyawan yang tidak merespons. Itu diterima, karena menutupnya berarti mengirim jawabannya ke AI tanpa persetujuan yang berlaku.

Yang tidak diperiksa, dan alasannya:

- Membaca sesi, ringkasan, dan transkrip. Tidak ada yang dikirim ke AI, dan hak bacanya tidak berubah: transkrip hanya untuk karyawannya sendiri.
- Memulai wawancara dari awal (`…/restart`) dan menarik persetujuan. Keduanya mengakhiri percakapan yang lama.
- Membetulkan jawaban terakhir (`PATCH …/turns/:turnId`). Yang berubah hanya jawaban yang sudah tersimpan. Bila suaranya sedang tersambung, pembetulannya juga sampai ke AI, sebagai bagian dari percakapan yang tidak diputus (3.5).

Wawancara lama di `/api/dna/sessions` (masa POC) tidak pernah punya teks persetujuan. Aturan yang sama menolaknya, baik dari karyawan maupun HR, dan teksnya tidak bisa disetujui ulang. Wawancara seperti itu tidak bisa dimulai sejak 17 November 2026, jadi hanya mungkin tersisa di basis data yang lebih tua dari itu.

### 3.3 Yang dilihat karyawan

Alurnya sama di keempat layar:

1. Karyawan mengirim jawaban, dan server menolaknya karena teksnya sudah berganti. Layar memuat ulang sesinya, seperti pada setiap penolakan 409 sekarang.
2. Layar menampilkan langkah persetujuan dengan teks yang berlaku.
3. Karyawan menyetujuinya, lalu kembali ke langkah semula. Percakapannya utuh, dan jawaban yang tadi ditolak masih ada di kotak jawaban.

Karyawan yang baru membuka wawancaranya langsung mulai dari butir 2.

**Respons `GET` sesi.** Bila teksnya tidak berlaku lagi, karyawan yang diwawancarai menerima `step` `consent`, field baru `reconsent: true`, dan `consentText` yang berlaku (atau `null`). Pada keadaan lain dan untuk pembaca lain, `reconsent` tidak ada. Field lain, termasuk percakapan dan hitungan jawabannya, tidak berubah. `voiceConsentText` `null`, karena cara menjawab tidak dipilih ulang. HR dan atasan tetap menerima langkah yang sebenarnya.

**Layar.** `TeksPersetujuan.vue` mendapat prop `reconsent`:

| Keadaan | Yang tampil |
| --- | --- |
| Ada teks yang berlaku | Catatan di atas teksnya: "Teks persetujuan wawancara ini sudah berubah. Jawaban Anda tetap tersimpan. Setujui teks yang baru untuk melanjutkan." |
| Tidak ada | Hanya "Wawancara ini belum bisa dilanjutkan karena teks persetujuannya belum terbit. Jawaban Anda tetap tersimpan. Hubungi HR." |

Di Core Competencies, Developmental Needs, dan wawancara ulang, tombolnya "Lanjutkan wawancara", bukan "Mulai wawancara". Layar Training Needs berubah lebih banyak:

- Setelah setuju ulang, sesinya dimuat ulang dari server. Sebelum PR ini, layarnya menyusun sendiri keadaan "baru mulai" setelah karyawan setuju, dan mengosongkan percakapannya. Itu tetap dipakai untuk persetujuan pertama.
- Jawaban yang sedang diketik disimpan di `IvSessionView.vue`, bukan lagi di `PercakapanWawancara.vue`, supaya tidak hilang saat langkahnya berganti. Isinya dikosongkan saat wawancara dimulai dari awal dan saat karyawan membuka wawancara lain. Ketiga layar lain sudah menyimpannya di tempat yang bertahan.
- Baris kecil "log audit: …" di bawah kartu wawancara menulis "persetujuan perlu diperbarui", bukan "persetujuan belum".
- Tombolnya tetap "Lanjut ke wawancara".

### 3.4 `POST …/consent` untuk setuju ulang

Rute yang sama dipakai lagi. Yang membedakan adalah status sesinya:

| | Persetujuan pertama | Setuju ulang |
| --- | --- | --- |
| Status sesi | Belum mulai | Sedang berjalan, dan teksnya tidak berlaku lagi (`agreeAgain`) |
| Batas undangan Training Needs | Diperiksa | Tidak. Wawancara yang sudah berjalan boleh diselesaikan |
| Pertanyaan pertama; potret persyaratan (Core Competencies) atau kamus kompetensi (Developmental Needs); baris wawancara ulang (LIM) | Dibuat | Tidak disentuh |
| `mode` dan `voiceConsentVersion` | Dibaca | Diabaikan |
| Yang disimpan | Kode teks, waktu, dan status berjalan | Kode teks dan waktunya saja |
| Respons | Pertanyaan pertama | `question: null` |
| Log audit organisasi | `…interview_consent` dengan `consentVersion` dan `textHash` | Sama, ditambah `replaces`: kode sebelumnya, atau `null` |

Kode sebelumnya ditimpa di baris sesinya. Riwayatnya ada di log audit organisasi: satu baris untuk tiap persetujuan, dengan kode, `textHash`, dan waktunya.

Keempat store memakai satu fungsi dari `db/renew-consent.js`, yang dibuat sekali untuk tabel sesinya masing-masing: `renewConsent(tenantId, id, { from, to })`. Isinya satu `UPDATE` atas `consent_version` dan `consent_at`, dengan syarat sesinya masih berjalan dan kodenya masih `from`. Bila tidak ada baris yang berubah, misalnya karena tab lain lebih dulu setuju, responsnya 409 `INVALID_STATE` dan layar memuat ulang.

### 3.5 Suara

Wawancara Training Needs bisa dijawab dengan suara ([spek B19](b19-wawancara-suara.md), dan spek PR 2 bagian 3.5). Halaman meminta tiket sekali pakai ke API, lalu menyambung dengan tiket itu ke gateway suara, yang meneruskan percakapannya ke AI. Selama tersambung, gateway memeriksa kelayakan sesinya tiap 30 detik. Sesi seperti itu punya dua persetujuan: teks utama (`tna` atau `tna-dampak`) dan teks suara (`tna-suara`).

- **Teks suara.** `hasVoiceConsent` di `modules/voice/eligibility.js` memakai `stillAgreed` atas kode teks suara yang disetujui, jadi teks suara yang isinya sama tetap sah. Bila isinya berganti, wawancaranya dilanjutkan dengan mengetik, seperti sejak PR 2. Tidak ada setuju ulang untuk suara. Ini menggantikan kalimat di spek PR 2 bagian 3.5 bahwa setuju ulang memakai kode suara yang dikirim ke `…/voice/switch`.
- **Teks utama** ikut diperiksa saat tiket diminta dan saat gateway menerima sambungan. Bila sudah berganti, galatnya sama dengan pemeriksaan kelayakan lain di sana (409 `INVALID_STATE`, kode tutup 4409), dengan pesan "Teks persetujuan wawancara ini sudah berubah. Setujui teks yang baru untuk melanjutkan."
- **Percakapan yang sedang tersambung tidak diputus**, seperti di PR 2. Pemeriksaan tiap 30 detik tetap tidak melihat teksnya.
- **`…/voice/switch`** memindahkan sesi antara suara dan mengetik. Pindah ke mengetik bisa meminta pertanyaan berikutnya ke AI, jadi rute ini ikut aturan di 3.2, sebelum mode sesinya diubah. Halaman sudah menutup sambungan suaranya sebelum memanggil rute ini. Setelah ditolak, karyawan membaca dan menyetujui teks utama, lalu panel suara terbuka lagi, dan ia bisa menekan "Ketik saja" sekali lagi.

### 3.6 Setelah wawancara selesai

`locationAgreed` diperiksa di setiap tempat yang mengirim jawaban wawancara selesai ke AI. **Penyapu** adalah pekerjaan berkala di API yang menjalankan pekerjaan yang tertinggal.

| Tempat | Bila lokasinya tidak cocok |
| --- | --- |
| Analisis Training Needs (`processJob`), dari permintaan, penyapu, dan `scripts/run-analysis.js` | AI tidak dipanggil. Pekerjaannya gagal dengan kode `CONSENT_LOCATION_CHANGED`, dan penyapu tidak mengulangnya |
| Usulan skor Developmental Needs (`score`), dari permintaan dan penyapu | AI tidak dipanggil. `scoring_error` berisi kode yang sama, dan penyapu tidak mengulangnya |
| HR mengulang: `…/analysis/retry` dan `…/assignments/:id/score` | 409 `CONSENT_LOCATION_CHANGED` "Lokasi AI yang disetujui karyawan berbeda dengan lokasi AI server sekarang, jadi jawabannya tidak dikirim ke AI. Tugaskan ulang wawancaranya bila hasilnya masih dibutuhkan." |

Core Competencies dan wawancara ulang tidak punya pekerjaan AI setelah selesai. Sintesis Core Competencies memakai ringkasan yang sudah ada, tanpa AI.

Pesan untuk HR tampil di layar Developmental Needs lewat tombol "Nilai ulang" yang sudah ada. Untuk Training Needs, tombol mengulang analisis baru ada di RV-3.22, jadi sampai itu pesannya hanya terlihat lewat API.

### 3.7 Yang tidak bisa dilanjutkan

| Keadaan | Yang terjadi | Jalan keluar |
| --- | --- | --- |
| Karyawan tidak mau menyetujui teks yang baru | Wawancaranya tetap berstatus berjalan. Jawabannya tidak dikirim ke AI atau HR | Training Needs: karyawan menarik persetujuannya di "Hasil saya", seperti sekarang. `[⏳ DITERIMA]` Di modul lain belum ada tombolnya (RV-3.29) |
| Karyawan tidak merespons | Sama, dan HR tidak bisa menutupnya (3.2) | `[⏳ DITERIMA]` Menunggu karyawannya. Di semua modul, wawancara yang masih berjalan menghalangi penugasan baru, seperti sekarang. Yang baru: di Training Needs HR dulu bisa mengakhirinya dengan menutupnya |
| Server tidak punya teks yang berlaku | Wawancaranya tidak bisa dimulai atau dilanjutkan. Jawabannya tetap tersimpan | Admin Platform memasang versi yang memuat lokasi AI server. Jenis yang tidak punya teks tercatat di log saat API menyala (spek PR 2 bagian 3.9) |
| Wawancaranya selesai, tetapi lokasinya tidak cocok | Analisis atau usulan skornya gagal dengan `CONSENT_LOCATION_CHANGED` | HR menugaskan ulang wawancaranya bila hasilnya masih dibutuhkan. Panduan operator bagian 5 mencegah keadaan ini: pekerjaan yang menunggu diselesaikan sebelum lokasinya diganti |

Mengembalikan pengaturan lama untuk sementara, supaya HR bisa mengulang analisisnya, bukan jalan keluar. Pengaturannya berlaku untuk seluruh server, jadi semua wawancara lain ikut diminta setuju ulang dua kali.

### 3.8 Tabel janji

**Isi dan letak.** `docs/ewi/janji-persetujuan.md`, dibaca orang dan diperiksa test. Ada tiga tabel:

1. **Kalimat teks persetujuan.** Satu baris untuk tiap kalimat, dengan jenis persetujuan yang memuatnya dan penjaganya. Versi 1 kedelapan jenis (`apps/api/migrations/20261225010410-consent-text-drafts/*.json`) memuat 68 kalimat yang berbeda. Contohnya:

   | Kalimat | Jenis | Penjaga |
   | --- | --- | --- |
   | Atasan Anda: hanya status selesai atau belum. | `cca-karyawan`, `cca-pimpinan` | Test 7 |
   | Menolak atau berhenti tidak berdampak pada penilaian atau status kerja Anda. | `cca-karyawan`, …, `tna` | Prosedur 1 |
   | Wawancara ini bukan penilaian kinerja dan tidak dipakai untuk sanksi atau keputusan promosi. | `cca-karyawan`, …, `tna` | Test 3, Prosedur 2 |
   | Mohon tidak menuliskan informasi kesehatan, keyakinan, atau data pribadi orang lain. | `cca-karyawan`, …, `tna` | Bukan janji: permintaan kepada karyawan |

   Satu kalimat boleh punya beberapa penjaga. Di baris ketiga, test membuktikan bahwa bukti di rekomendasi promosi tidak memuat hasil wawancara itu, dan prosedur mengikat orang yang memutuskan di luar aplikasi.
2. **Test.** Nomornya, berkasnya, dan judulnya persis seperti di berkas itu.
3. **Kalimat fakta sesi**, yaitu kalimat yang ditampilkan aplikasi di atas teks (spek PR 2 bagian 3.2) dan catatan di 3.3. Bagian yang berubah tiap sesi ditulis `…`. Kolomnya: kalimat, berkas e2e yang memeriksa tampilannya, dan penjaganya.

**Cara memecah kalimat.** Tanda tebal dibuang, lalu teks dipecah setelah titik atau tanda tanya yang diikuti spasi dan huruf besar. Judul dan subjudul tidak dihitung. Kalimat lokasi AI dan pernyataan di kotak centang dihitung.

**Yang diperiksa test** (`unit/janji-persetujuan.test.js`):

- Tiap kalimat di berkas teks versi mana pun punya tepat satu baris, dan jenis di baris itu sama dengan jenis yang memuatnya. Baris yang kalimatnya tidak ada di berkas mana pun ditolak.
- Tiap baris punya penjaga. Tiap nomor test dan prosedur yang disebut ada, dan yang ada disebut.
- Tiap judul test ada di berkasnya, dan tiap kalimat fakta sesi ada di berkas e2e-nya.

Test ini membuktikan bahwa pasangannya ada, bukan bahwa test yang ditunjuk cukup membuktikan kalimatnya. Ia juga tidak menemukan kalimat fakta sesi yang belum didaftarkan. Keduanya dinilai orang saat review PR.

**Versi 2 dan seterusnya** dipasang lewat API, bukan lewat repo. Supaya ikut diperiksa, urutannya:

1. Berkas JSON-nya disimpan di `docs/ewi/teks-persetujuan/<versi>.json` lewat PR, bersama baris untuk kalimat yang memang baru, dan test baru bila kalimat itu membutuhkannya. Versi teks tidak ditulis di tabel janji, jadi baris lain tidak berubah. Baris versi lama tetap ada, karena karyawan yang menyetujuinya masih punya data di ELGOS.
2. Teksnya dipasang dari berkas itu. Folder ini sekaligus menjadi arsip isi teksnya, dan legal menyimpan dokumen pengesahan yang memuat hash-nya.

`[⏳ DITERIMA]` Aplikasi tidak bisa memeriksa bahwa teks yang dipasang berasal dari sana. Panduan operator yang mewajibkannya.

**Prosedur janji.** Kalimat yang tidak bisa dijaga aplikasi dipasangkan dengan prosedur di `docs/ewi/prosedur-janji-persetujuan.md`: siapa pemiliknya, langkahnya, buktinya, dan status tanda tangannya.

| Prosedur | Kalimat yang dijaga | Pemilik |
| --- | --- | --- |
| 1 | Wawancara sukarela, dan menolak atau berhenti tidak berdampak pada penilaian atau status kerja | HR organisasi |
| 2 | Hasilnya bukan penilaian kinerja, dan tidak dipakai untuk sanksi atau keputusan promosi | HR organisasi |
| 3 | Tim teknis hanya untuk memperbaiki masalah teknis | Elite Academy |
| 4 | Menarik persetujuan, meminta salinan, koreksi, atau penghapusan lewat HR | HR organisasi |
| 5 | Percakapan tidak dipakai untuk melatih model AI | Elite Academy |

`[⚠️ BELUM TERVERIFIKASI]` Pemilik di tabel ini usulan. Pemiliknya dipastikan dan prosedurnya ditandatangani sebelum teks final dipasang (RV-2.3). Lembar bertanda tangan disimpan bersama dokumen legal, bukan di repo.

Kalimat "setiap akses tercatat", yang dulu tampil di layar Training Needs, sudah dihapus di PR 2. Bila RV-2.8 membuatnya benar dan kalimat itu masuk ke versi berikutnya, test di atas menuntut barisnya.

### 3.9 Flag

**Pengecualian flag** (CLAUDE.md aturan 3), dengan alasan yang sama dengan spek PR 2 bagian 3.10. Flag yang mati membiarkan jawaban karyawan diproses di lokasi yang tidak ia setujui. Persetujuan Andrian adalah syarat gabung. Mengembalikan perilaku lama berarti mengembalikan PR ini.

## 4. Alternatif yang ditimbang

1. **Mengembalikan sesi ke "belum mulai"** saat teksnya berganti, seperti memulai dari awal. Tidak butuh aturan baru di `POST …/consent`. Ditolak karena jawabannya hilang, dan undangan Training Needs bisa sudah berakhir.
2. **Langkah baru, `step` `reconsent`.** Ditolak karena halaman yang sudah terbuka saat deploy tidak mengenal langkah itu dan menjadi kosong. Dengan `consent`, halaman lama sudah bisa menampilkannya.
3. **Untuk wawancara berjalan pun cukup memeriksa lokasinya.** Lebih jarang bertanya. Ditolak karena versi baru juga bisa mengubah siapa yang melihat hasilnya atau data apa yang dikirim ke AI, dan karyawan itu masih akan menambah jawaban.
4. **Memutus percakapan suara yang tersambung.** Ditolak seperti di PR 2: paling lama satu wawancara, dan memutusnya menghilangkan jawaban yang sedang diucapkan.
5. **Menyimpan persetujuan sebelumnya di tabel riwayat.** Log audit organisasi sudah menyimpannya. Bila RV-3.12 menambah hash di baris sesi, riwayat bisa ditimbang lagi di sana.
6. **Tabel janji sebagai data (YAML atau di katalog).** Ditolak karena pembacanya HR, legal, dan reviewer. Markdown bisa dibaca langsung, dan test tetap bisa memeriksanya.
7. **Menulis nomor janji di judul test**, seperti `PM-5: …`, dan tabelnya hanya menyebut nomor itu. Kelebihannya, orang yang mengubah test langsung tahu bahwa test itu menjaga sebuah janji. Ditunda karena mengubah judul sekitar 50 test di berkas yang sedang diubah PR lain yang masih terbuka, dan karena HR dan legal ikut membaca apa yang diuji dari judulnya di tabel. Mengganti judul test menggagalkan test tabel janji, dan pesannya menyebut kalimat yang dijaga.
8. **Tabel janji di PR keempat.** Bisa mempercepat setuju ulang. Ditolak karena paketnya menetapkan tiga PR. Tabelnya ditaruh di commit sendiri, tanpa menyentuh kode aplikasi, jadi bisa direview terpisah.

## 5. Asumsi dan batas yang diterima

- Teks di balik ketiga kode lama di 3.1 menyebut Singapura. Sudah dicocokkan dengan riwayat git (spek PR 2 bagian 9).
- `[⚠️ BELUM TERVERIFIKASI]` Lokasi AI tiap server (RV-0.7). Di server Singapura, wawancara selesai dengan kode lama tetap bisa dianalisis. Di server lain, tidak.
- `[⏳ DITERIMA]` Permintaan ke AI yang sedang berjalan saat teksnya berganti diselesaikan. Yang diperiksa permintaan berikutnya. Percakapan suara yang sudah tersambung juga diselesaikan dengan teks lama, paling lama sampai batas waktu wawancaranya (3.5).
- `[⏳ DITERIMA]` Mengganti nama model atau penyedia AI tanpa mengganti teksnya tidak terdeteksi, karena cakupan hanya memuat lokasi. Untuk keadaan itu, panduan operator bagian 5 tetap menyuruh mematikan fitur wawancara sampai teks barunya terpasang.
- `[⏳ DITERIMA]` HR tidak diberi tahu bahwa sebuah wawancara menunggu setuju ulang. Statusnya tetap "berjalan", dan karyawannya melihat teksnya begitu membuka wawancara.

## 6. Test

Tempat pengujian: katalog lewat fungsinya dengan store di memori, API lewat HTTP di Postgres, layar lewat Playwright dengan API tiruan, dan tabel janji lewat fungsi pemeriksanya.

Test pertama membuktikan temuan dan merah di base PR ini: karyawan menyetujui teks di server Singapura, lalu mengirim jawaban saat server memakai profil global. Jawabannya harus ditolak, tidak tersimpan, dan AI tidak dipanggil.

### 6.1 Unit

`consent-text-catalog.test.js` (baru), dengan store di memori yang diisi dari berkas versi 1:

- Versi 2 dengan isi yang sama: persetujuan versi 1 masih berlaku, dan `agreeAgain` menolak dengan "masih berlaku".
- Versi 2 dengan isi berbeda: `requireAgreed` menolak. `agreeAgain` menerima kode versi 2 dan menolak kode versi 1. Lokasi persetujuan versi 1 tetap cocok.
- Versi 2 yang menambah cakupan server pada kalimat lokasi yang sama: persetujuan versi 1 masih berlaku, dan lokasinya cocok.
- Ketiga kode lama di 3.1: tidak berlaku lagi, dan lokasinya hanya cocok di server Singapura. Tanpa kode dan kode yang tidak dikenal tidak pernah cocok.

Store di memori dipakai karena versi 2 dari jenis yang dibaca karyawan tidak bisa dipasang di basis data uji: katalognya hanya bisa ditambah, dan suite lain membacanya.

`janji-persetujuan.test.js` (baru): isi tabel sekarang tidak punya masalah, dan pemeriksanya menemukan masalah pada salinan yang sengaja dirusak (kalimat diubah, baris hilang, jenis salah, penjaga tidak dikenal, judul test salah, kalimat fakta sesi berubah).

### 6.2 Integrasi · `persetujuan-ulang.test.js` (baru)

Server dengan lokasi AI berbeda dirakit dari variabel lingkungan, seperti di `persetujuan-dari-katalog.test.js`.

1. **Tiap rute di tabel 3.2**, satu baris tabel test untuk tiap rute: ditolak 409 `CONSENT_VERSION_OUTDATED`, tidak ada giliran, ringkasan, atau status yang berubah, dan AI tidak dipanggil. Rute yang sama diterima di server Singapura.
2. **Respons sesi**: karyawan menerima `step` `consent`, `reconsent`, dan teks server itu beserta percakapannya. HR dan atasan menerima langkah yang sebenarnya, tanpa `reconsent`.
3. **Setuju ulang** di keempat modul: kode dan waktunya berganti, percakapan dan ringkasannya utuh, log audit memuat `textHash` dan `replaces`, dan langkah semula kembali. Undangan yang sudah berakhir tidak menghalangi. Persetujuan yang masih berlaku, kode yang salah, dan kode yang tidak dikirim ditolak. Dari dua permintaan bersamaan, satu yang diterima.
4. **Kode lama dan sesi tanpa kode** diminta setuju ulang di server Singapura juga.
5. **Tanpa teks yang berlaku** (`BEDROCK_REGION=eu-west-1`): `consentText` `null`, dan setiap rute di tabel 3.2 ditolak.
6. **HR menutup wawancara yang berjalan**: ditolak dengan pesan untuk HR selama teksnya belum disetujui ulang, dan diterima sesudahnya.
7. **Setelah selesai**: analisis dan usulan skor tidak memanggil AI dan mencatat `CONSENT_LOCATION_CHANGED`, dan HR mendapat 409 saat mengulang. Pekerjaan yang sama berhasil bila dijalankan server Singapura.
8. **Suara**: tiket dan sambungan ditolak bila teks utamanya berganti, dan percakapan yang tersambung tetap jalan pada pemeriksaan tiap 30 detik.

Penyapu diuji di `ai-review.test.js`. Di sana `scripts/run-analysis.js` juga dijalankan sebagai skrip dengan `--limit 0`, yang membuktikan perakitannya tanpa mengambil pekerjaan milik suite lain. Test yang sudah ada dan membuat wawancara berjalan langsung di basis data memakai kode teks yang berlaku.

### 6.3 Test baru untuk tabel janji

Lima kalimat belum punya test:

| Kalimat | Test |
| --- | --- |
| "… tidak dipakai untuk sanksi atau keputusan promosi" (Training Needs, Core Competencies). Yang diuji bagian promosinya di aplikasi; selebihnya Prosedur 2 | `dna-career`: bukti di rekomendasi promosi tidak memuat apa pun dari wawancara karyawan itu di kedua modul |
| "ELGOS tidak menyimpan rekaman suara …" | `b19-suara`: suara yang dikirim selama percakapan tidak ada di tabel mana pun |
| "Percakapan disimpan terenkripsi …" (Core Competencies, Developmental Needs) | `cca-wawancara`, `dna-wawancara`: isi kolom giliran di basis data bukan teks aslinya |
| "Wawancara tidak bisa diulang." (teks `lim`) | `lim-wawancara-ulang`: setelah selesai tidak bisa dimulai lagi |
| "Atasan langsung: status selesai atau belum." (Developmental Needs) | `dna-wawancara`: setelah selesai, respons untuk atasan hanya memuat status |

### 6.4 Layar, e2e

1. Keempat layar: catatan, teks yang berlaku, percakapan yang utuh setelah setuju ulang, kode yang dikirim, dan label tombolnya.
2. Jawaban yang ditolak karena teksnya berganti masih ada di kotak jawaban setelah setuju ulang.
3. Tanpa teks yang berlaku: pesannya, tanpa kotak centang dan tombol.
4. Training Needs: ringkasan yang sudah dibuat tampil lagi setelah setuju ulang, dan "Cara menjawab" tidak ditawarkan.

## 7. Daftar perubahan file

Kode API ada di `apps/api/src`, test API di `apps/api/tests`, layar di `apps/web/src/screens`, komponen di `apps/web/src/components`, dan e2e di `apps/web/e2e`. Path lain ditulis lengkap.

**Fase 1, API**

- [ ] ubah · `core/consent-texts/index.js` (3.1)
- [ ] baru · `db/renew-consent.js`; ubah · `db/lna-stores.js`, `db/cca-stores.js`, `db/dna-interview-stores.js`, `db/lim-stores.js` (3.4)
- [ ] ubah · `modules/interviews/index.js`, `modules/cca/interview.js`, `modules/dna/interview.js`, `modules/lim/reinterview.js`, `modules/voice/eligibility.js` (3.2–3.5)
- [ ] ubah · `modules/interviews/analysis.js`, `modules/dna/interview.js`, `app.js`, `apps/api/scripts/run-analysis.js` (3.6)
- [ ] baru · `unit/consent-text-catalog.test.js`, `integration/persetujuan-ulang.test.js`
- [ ] ubah · test yang membuat wawancara berjalan langsung di basis data atau merakit penganalisisnya sendiri: `ai-review`, `interview-summary`, `asisten`, `tinjauan-hr`, `tna-gaps`, `my-karyawan`, `poc-dna-tna`

**Fase 2, layar**

- [ ] ubah · `TeksPersetujuan.vue` (komponen); `b6-iv/PersetujuanTna.vue`, `b6-iv/IvSessionView.vue`, `b6-iv/PercakapanWawancara.vue`, `b10-core-competencies/InterviewSession.vue`, `b4-dna/DnaInterviewSession.vue`, `b15-lim/ReinterviewSession.vue`, dan tipe respons sesinya
- [ ] ubah · API tiruan dan e2e keempat layar

**Fase 3, tabel janji**

- [ ] baru · `docs/ewi/janji-persetujuan.md`, `docs/ewi/prosedur-janji-persetujuan.md`
- [ ] baru · `unit/janji-persetujuan.test.js` dan pemeriksanya, `apps/api/tests/pemeriksa-janji.js`
- [ ] ubah · test di 6.3

**Fase 4, dokumen**

- [ ] ubah · panduan operator (`docs/ewi/teks-persetujuan.md`): yang dialami karyawan setelah versi baru; baris tabel janji dan berkas di repo sebelum memasang; tabel "Mengganti pengaturan AI server", yang tidak lagi mematikan fitur wawancara bila hanya lokasinya berganti; kuerinya; dan yang dilakukan bila masih ada analisis yang tertahan
- [ ] ubah · `CONTEXT.md` (setuju ulang, tabel janji, prosedur janji, kalimat lokasi AI), `docs/adr/0006-katalog-teks-persetujuan.md`
- [ ] ubah · `docs/designs/rv-1-4-persetujuan.md` dan `rv-1-4-pr2-layar-persetujuan.md`: "tabel klaim" menjadi "tabel janji", rujukan ke spek ini, dan kalimat tentang `…/voice/switch` di spek PR 2 bagian 3.5. Rute itu tetap menerima kode suara menurut spek B19 7.1, tetapi setuju ulang tidak memakainya

## 8. Risiko dan urutan gabung

| Risiko | Penanganan |
| --- | --- |
| Karyawan yang wawancaranya sedang berjalan dengan kode dari sebelum ada katalog diminta setuju ulang sekali setelah deploy | Disengaja. Jawabannya tetap ada |
| Halaman yang sudah terbuka saat deploy menampilkan langkah persetujuan tanpa catatan "teksnya berubah", dan layar Training Needs yang lama mengosongkan percakapan di layar setelah setuju | Datanya di server utuh. Memuat ulang halaman menampilkannya lagi |
| Di server yang lokasi AI-nya bukan Singapura, analisis dan usulan skor yang belum selesai dari wawancara dengan kode lama berhenti | Disengaja, karena karyawannya menyetujui Singapura. Jumlahnya dihitung sebelum PR ini dipasang, dengan kueri di panduan operator bagian 5, tetapi pekerjaannya tidak diselesaikan lebih dulu: di server seperti itu, menyelesaikannya berarti memproses jawabannya di luar Singapura. HR menugaskan ulang wawancara yang hasilnya masih dibutuhkan |
| Bentrok dengan PR lain yang mengubah rute giliran (#94), dialog konfirmasi (#97), analisis (#92), modul wawancara (#93), atau test yang disebut di tabel janji | Diuji dengan penggabungan percobaan sebelum PR ini dibuka. Judul test yang berganti menggagalkan test tabel janji, dan barisnya disesuaikan |
| Prosedur janji belum ditandatangani | Versi 1 berstatus `draft`, yaitu belum disahkan legal. Tanda tangan adalah syarat memasang teks `final` (RV-2.3) |

## 9. Lanjutan

RV-2.3 (teks final dan tanda tangan prosedur), RV-2.8 (pencatatan akses), RV-3.12 (hash di baris sesi), RV-3.22 (tombol mengulang analisis), RV-3.26 (pengungkapan AI untuk saran tindakan, verifikasi tindakan, dan Asisten ELGOS), RV-3.29 (menarik persetujuan di semua modul, layar HR untuk permintaan data), RV-1.25 (panduan UAT).

RV-6.1 (satu mesin wawancara untuk Core Competencies, Developmental Needs, dan wawancara ulang) berpemicu "perubahan berikutnya yang harus dibuat di ketiga salinan". PR ini perubahan seperti itu, jadi pemicunya sudah terjadi. Penyatuannya tidak dikerjakan di sini, supaya perubahan persetujuan tetap mudah direview.

## 10. Triase review

Lima tahap review spek (`egm`, 25 Des 2026). Keputusan tiap temuan ada di [laporannya](egm/rv-1-4/pr3-goldfish_review_report.md).

| Tahap | Temuan | Hasil |
| --- | --- | --- |
| 1, `egm-zoom-out` | 1 Blocker, 4 Major, 9 Nit | 11 diperbaiki, 3 ditolak atau ditunda dengan alasan |
| 2, `egm-comprehension` | 13 Major, 14 Nit, dan 12 istilah | Semua diperbaiki |
