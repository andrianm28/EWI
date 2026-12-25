# RV-1.4 · Persetujuan dari satu sumber · PR 3: setuju ulang dan tabel janji

Status: spek final, sesudah satu review spek dalam lima tahap (bagian 10), dan sudah dibangun. Lanjutan dari [spek PR 1](rv-1-4-persetujuan.md) (katalog teks persetujuan) dan [spek PR 2](rv-1-4-pr2-layar-persetujuan.md) (empat layar menampilkan teks dari katalog). Istilah mengikuti [`CONTEXT.md`](../../CONTEXT.md), bagian "Privasi karyawan".

Base: branch `claude/project-thread-cpsnet-pr2` (PR 2, yaitu PR #105). PR ini dibuka sebagai draf di atasnya.

**Syarat gabung:**

1. PR #105 lebih dulu, beserta syarat gabungnya sendiri (PR #102, #96, dan #92). Perbaikan dari uji gabungan (baris terakhir bagian 10) dipasang sesudah PR #93, #94, dan #97 juga masuk. Setelah #96 masuk, satu baris tabel janji diganti (3.8), dan CI merah sampai itu dikerjakan.
2. Dua orang menyetujui PR ini di GitHub, salah satunya Andrian, karena PR ini mengubah persetujuan karyawan. Andrian juga menyetujui bagian 3.9 (tanpa flag).

Rujukan dan istilah:

- `RV-x.y`, `P0-2` dan sejenisnya, `[⚠️ BELUM TERVERIFIKASI]`, `[⏳ DITERIMA]`, dan **kode teks** berarti sama seperti di spek PR 2.
- **Panduan operator** adalah [`docs/ewi/teks-persetujuan.md`](../ewi/teks-persetujuan.md), panduan untuk Admin Platform yang memasang teks.
- **Lokasi AI server** adalah tempat server itu menyuruh AI memproses data, menurut pengaturannya, bukan tempat servernya berada. Misalnya `in-region:ap-southeast-1` (Singapura) atau `cross-region:global` (berbagai negara). "Server Singapura" di dokumen ini berarti server yang lokasi AI-nya Singapura.
- **Tabel janji** dulu disebut "tabel klaim" di spek PR 1 dan PR 2.

## 0. Ringkasan

| Sebelum | Sesudah |
| --- | --- |
| Karyawan yang sudah mulai wawancara meneruskannya dengan teks yang dulu ia setujui, walau teks atau lokasi AI servernya sudah berganti | Sebelum menjawab, meringkas, atau mengirim, ia membaca dan menyetujui teks yang berlaku. Jawabannya tetap ada. Bila isi teksnya sama persis, ia tidak ditanya lagi |
| HR bisa menutup wawancara yang masih berjalan dan mengirim jawabannya ke AI, walau teksnya sudah berganti | HR baru bisa menutupnya setelah karyawannya menyetujui teks yang berlaku |
| Setelah wawancara selesai, jawabannya dianalisis AI di mana pun lokasi AI servernya | Dianalisis hanya bila lokasi AI yang disetujui karyawan masih lokasi AI server. Bila tidak, analisisnya tertahan sampai karyawannya setuju ulang atau lokasinya cocok lagi |
| Mengganti lokasi AI server butuh mematikan sementara fitur wawancara di semua organisasi | Cukup memasang teksnya, lalu mengganti pengaturannya. Wawancara yang sedang berjalan dan analisis yang belum selesai menunggu karyawannya setuju ulang |
| Tidak ada yang menunjukkan apa yang membuat sebuah kalimat di teks persetujuan tetap benar | Tiap kalimat di berkas teks punya baris di tabel janji: test otomatis, prosedur yang dikerjakan orang, atau bukan janji. CI gagal bila ada kalimat tanpa baris |

Tidak ada migrasi basis data, endpoint baru, atau flag baru.

## 1. Masalah

1. **Wawancara yang sudah berjalan tidak ikut berubah.** Sejak PR 2, karyawan yang baru memulai wawancaranya membaca lokasi AI yang sebenarnya. Karyawan yang sudah menyetujui teks lama ("di Singapura") terus menjawab, dan jawabannya dikirim ke AI di mana pun lokasi AI servernya. Hal yang sama terjadi setiap kali versi teks baru dipasang atau pengaturan AI server diganti. Ini bagian yang tersisa dari P0-2, B-1, C-1, F-01, H-01, dan LEG-2.
2. **Jawaban juga dikirim ke AI setelah wawancaranya selesai.** Analisis Training Needs dan usulan skor Developmental Needs berjalan di latar setelah karyawan mengirim, dan HR bisa mengulangnya berhari-hari kemudian. Keduanya tidak memeriksa teks yang disetujui.
3. **Kalimat di teks persetujuan tidak terikat pada apa pun.** Aplikasi bisa berubah sehingga sebuah kalimat tidak benar lagi, tanpa ada yang tahu (OC-1.4, B-6, C-9). Beberapa kalimat bahkan bukan perilaku aplikasi, melainkan janji organisasi, misalnya bahwa menolak wawancara tidak berdampak pada penilaian kerja, dan belum ada pemiliknya.

## 2. Tujuan dan bukan tujuan

Tujuan:

- Selama wawancara berjalan, jawaban karyawan dikirim ke AI hanya bila teks yang ia setujui masih berlaku. Setelah selesai, hanya bila lokasi AI yang ia setujui masih lokasi AI server. Pengecualiannya dua: percakapan suara yang sudah tersambung (3.5), dan permintaan ke AI yang sedang berjalan saat teksnya berganti (bagian 5).
- Karyawan yang diminta setuju ulang tidak kehilangan jawaban, termasuk yang sedang diketik, dan wawancara yang sudah selesai tidak perlu diulang.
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
| Apakah teks yang disetujui masih berlaku? | Wawancara yang sedang berjalan | Ada teks yang berlaku untuk jenis itu, dan `textHash`-nya sama dengan yang disetujui |
| Apakah lokasi AI yang disetujui masih lokasi AI server ini? | Wawancara yang sudah selesai, selama jawabannya masih akan dikirim ke AI | Ada teks berjenis sama, di versi mana pun, yang `textHash`-nya sama dengan yang disetujui dan cakupannya memuat lokasi AI server |

Bila jawabannya "tidak", jawaban karyawan tidak dikirim ke AI, dan ia diminta setuju ulang (3.3). Yang menentukan pertanyaannya hanya status wawancara, bukan siapa yang meminta atau rute mana yang dipanggil.

`textHash` menghitung teks seperti yang dibaca karyawan. Karena itu memasang ulang teks yang sama sebagai versi baru, misalnya draf yang disahkan legal tanpa perubahan, tidak membuat siapa pun ditanya lagi.

Untuk wawancara yang selesai, versi baru di lokasi yang sama tidak menghentikan analisisnya. Yang mengikat tetap teks yang disetujui karyawan itu. Baris kedua melihat semua versi, karena kalimat yang sama bisa mendapat cakupan baru. Contohnya: versi 1 menulis "di pusat data Asia Pasifik" untuk satu lokasi AI, dan versi 2 memakai kalimat yang sama untuk dua lokasi. Karyawan yang menyetujui versi 1 sudah membaca teks yang benar untuk lokasi kedua, juga setelah versi 3 terpasang.

Keduanya menjadi fungsi di `createConsentTextCatalog`:

```
stillAgreed(code)             -> boolean
requireAgreed(code, message)  // melempar bila stillAgreed menjawab tidak
locationAgreed(code)          -> boolean
```

`code` adalah kode teks yang tersimpan di sesi. Jenisnya terbaca dari kodenya (`tna-v1.2` berjenis `tna`). `requireAgreed` melempar 409 `CONSENT_VERSION_OUTDATED`, juga bila tidak ada teks yang berlaku. Pesan bawaannya untuk karyawan: "Langkah tadi belum dijalankan, karena persetujuan Anda untuk wawancara ini perlu diperbarui." Menyetujui teksnya tetap lewat `agree` (spek PR 2 bagian 3.3).

**Kode dari sebelum ada katalog** tidak punya `textHash`, jadi wawancara yang berjalan dengan kode itu selalu diminta setuju ulang. Untuk `locationAgreed`, lokasinya diambil dari daftar tetap berisi tiga kode: `tna-consent-id-v1.0`, `tna-consent-id-v1.1`, dan `dna-posisi-consent-id-v1.0`. Ketiganya `in-region:ap-southeast-1`. Tabel lengkap kode lama dan jenisnya sekarang, yang diminta paket ini, ada di spek PR 2 bagian 9. Kode lama lain tidak perlu ada di sana, karena wawancaranya tidak punya pekerjaan AI setelah selesai (3.6). Daftar ini tidak akan bertambah, karena kode lama tidak bisa disetujui lagi. Kode lain dan sesi tanpa kode dianggap tidak cocok.

### 3.2 Wawancara yang sedang berjalan

Satu aturan untuk semua modul: permintaan yang mengirim jawaban karyawan ke AI atau ke HR memanggil `requireAgreed` lebih dulu, siapa pun yang meminta. Pemeriksaannya tepat setelah hak akses dan status sesi, sebelum ada yang disimpan atau dikirim. Satu pengecualian: `…/turns` Training Needs lebih dulu memeriksa langkah, isi, dan urutan jawabannya, termasuk mengenali kiriman ulang (RV-1.29), supaya jawaban yang sudah tersimpan tidak kembali ke kotak jawaban lalu terkirim dua kali. RV-3.23 memakai urutan yang sama saat modul lain mulai mengenali kiriman ulang.

| Modul | Diperiksa |
| --- | --- |
| Training Needs | `…/turns`, `…/summary`, `…/summary/confirm`, `…/complete`, `…/voice/switch`. Sambungan suara punya galatnya sendiri (3.5) |
| Core Competencies, Developmental Needs | `…/turns`, `…/summary`, `…/summary/confirm`, `…/restart` |
| Wawancara ulang, yaitu wawancara setelah pelatihan untuk mengukur hasilnya (LIM) | `…/turns`, termasuk giliran terakhir yang memberi skor |

`…/summary/confirm` ikut diperiksa walau tidak semuanya memanggil AI. Langkah itu mengirim hasilnya ke HR, dan teks persetujuan juga menyebut siapa yang melihat hasilnya. Wawancara yang sudah terkirim tetap dijawab seperti sekarang, karena yang diperiksa hanya wawancara yang masih berjalan. Di Core Competencies dan Developmental Needs rute ini tidak memeriksa statusnya sendiri, jadi `requireAgreed` di sana dipanggil hanya bila statusnya `in_progress`.

`…/restart` di Core Competencies dan Developmental Needs mengosongkan percakapan, lalu layar meminta pertanyaan pertamanya lewat `…/turns`. Rute itu ikut diperiksa supaya percakapan tidak terhapus untuk langkah yang akan ditolak.

`…/complete` juga dipakai HR untuk menutup wawancara yang tidak diselesaikan karyawannya, dan jawabannya langsung dianalisis AI. Pesan untuk yang menutup wawancara orang lain: "Persetujuan karyawan untuk wawancara ini perlu diperbarui. Minta karyawan membuka wawancaranya dan menyetujui teks yang baru, lalu tutup lagi. Bila teks yang baru belum terbit, hubungi Admin Platform." Akibatnya, setelah teksnya berganti HR tidak bisa menutup wawancara karyawan yang tidak merespons. Itu diterima, karena menutupnya berarti mengirim jawabannya ke AI tanpa persetujuan yang berlaku.

Yang tidak diperiksa, dan alasannya:

- Membaca sesi, ringkasan, dan transkrip. Tidak ada yang dikirim ke AI, dan hak bacanya tidak berubah: transkrip hanya untuk karyawannya sendiri.
- Memulai wawancara Training Needs dari awal (`…/restart`) dan menarik persetujuan. Keduanya tidak mengirim apa pun, dan `…/restart` di sana kembali ke langkah persetujuan.
- Membetulkan jawaban terakhir (`PATCH …/turns/:turnId`). Yang berubah hanya jawaban yang sudah tersimpan. Bila suaranya sedang tersambung, pembetulannya juga sampai ke AI, sebagai bagian dari percakapan yang tidak diputus (3.5).

Wawancara lama di `/api/dna/sessions` (masa POC) tidak pernah punya teks persetujuan. Aturan yang sama menolaknya, baik dari karyawan maupun HR, dan teksnya tidak bisa disetujui ulang. Wawancara seperti itu tidak bisa dimulai sejak 17 November 2026, jadi hanya mungkin tersisa di basis data yang lebih tua dari itu. `[⏳ DITERIMA]` Analisisnya yang belum selesai tertahan seterusnya (3.6), dan karyawannya tidak diminta setuju ulang.

### 3.3 Yang dilihat karyawan

Karyawan diminta setuju ulang pada dua keadaan:

| Keadaan | Yang ia lihat saat membuka wawancaranya |
| --- | --- |
| Wawancaranya sedang berjalan, dan teksnya tidak berlaku lagi | Langkah persetujuan dengan teks yang berlaku. Setelah setuju, ia kembali ke langkah semula |
| Wawancaranya sudah selesai, dan analisis atau usulan skornya tertahan (3.6) | Blok persetujuan yang sama di layar hasilnya, menggantikan catatan bahwa wawancaranya sudah terkirim. Percakapan dan ringkasan yang biasa tampil di layar itu tetap terbaca. Setelah setuju, analisisnya berjalan lagi |

Bila teksnya berganti saat karyawan sedang mengisi, server menolak jawaban berikutnya. Layar memuat ulang sesinya, seperti pada setiap penolakan 409 sekarang, dan langkah persetujuan tampil. Jawaban yang ditolak masih ada di kotak jawaban setelah ia setuju.

Wawancara Training Needs yang persetujuannya sudah ditarik tidak pernah diminta setuju ulang.

**Respons `GET` sesi.** Pada kedua keadaan itu, karyawan yang diwawancarai menerima field baru `reconsent: true`, dan `consentText` yang berlaku (atau `null`). `step` menjadi `consent` hanya untuk wawancara yang sedang berjalan. Untuk yang selesai, `step` tetap `done`. Pada keadaan lain dan untuk pembaca lain, `reconsent` tidak ada. Field lain, termasuk percakapan dan hitungan jawabannya, tidak berubah. `voiceConsentText` `null`, karena cara menjawab tidak dipilih ulang. Sesi Training Needs juga bisa dibuka HR dan atasan, dan mereka tetap menerima langkah yang sebenarnya. Sesi di modul lain hanya bisa dibuka karyawannya.

**Layar.** `TeksPersetujuan.vue` mendapat prop `reconsent`:

| Keadaan | Yang tampil |
| --- | --- |
| Ada teks yang berlaku | Catatan di atas teksnya: "Teks persetujuan wawancara ini sudah berubah. Jawaban Anda tetap tersimpan, dan baru diproses lagi setelah Anda menyetujui teks yang baru." |
| Tidak ada | Hanya "Teks persetujuan yang baru untuk wawancara ini belum terbit. Jawaban Anda tetap tersimpan. Hubungi HR." |

Tombolnya "Setujui dan lanjutkan" di keempat layar, dan "Tidak sekarang" di Training Needs tetap ada. Kalimat fakta sesi di atas teks (spek PR 2 bagian 3.2) tetap tampil selama wawancaranya berjalan. Untuk wawancara yang sudah selesai kalimat itu tidak tampil, karena menyebut pertanyaan yang tidak akan diajukan lagi.

Layar Training Needs berubah lebih banyak:

- Setelah setuju ulang, sesinya dimuat ulang dari server. Sebelum PR ini, layarnya menyusun sendiri keadaan "baru mulai" setelah karyawan setuju, dan mengosongkan percakapannya. Itu tetap dipakai untuk persetujuan pertama.
- Jawaban yang sedang diketik disimpan di `IvSessionView.vue`, bukan lagi di `PercakapanWawancara.vue`, supaya tidak hilang saat langkahnya berganti. Isinya dikosongkan saat wawancara dimulai dari awal dan saat karyawan membuka wawancara lain. Ketiga layar lain sudah menyimpannya di tempat yang bertahan.
- Tiap wawancara mendapat pemasangan layarnya sendiri (`IvSessionPage.vue`), seperti ketiga layar lain. Jadi balasan server yang terlambat, dialog yang terbuka, dan pesan dari wawancara yang ditinggalkan tidak muncul di wawancara lain, dan karyawannya tidak dipindahkan ke daftar wawancara.
- Selama `reconsent`, baris kecil "log audit: …" di bawah kartu wawancara menulis "persetujuan perlu diperbarui", bukan "persetujuan belum" atau "persetujuan tercatat".

### 3.4 `POST …/consent` untuk setuju ulang

Rute yang sama dipakai lagi. Yang membedakan adalah keadaan sesinya:

| | Persetujuan pertama | Setuju ulang |
| --- | --- | --- |
| Keadaan sesi | Belum mulai | Salah satu dari dua keadaan di 3.3. Pada keadaan lain tetap ditolak 409 `INVALID_STATE` |
| Batas undangan (Training Needs); masih peserta rencana pengukuran (LIM) | Diperiksa | Tidak. Wawancara yang sudah berjalan boleh diselesaikan |
| Pertanyaan pertama; potret persyaratan (Core Competencies) atau kamus kompetensi (Developmental Needs); baris wawancara ulang (LIM) | Dibuat | Tidak disentuh |
| `mode` dan `voiceConsentVersion` | Dibaca | Diabaikan |
| Yang disimpan | Kode teks, waktu, dan status berjalan | Kode teks dan waktunya saja |
| Setelah tersimpan | Tidak ada | Untuk wawancara yang selesai, analisis atau penilaiannya dijalankan lagi |
| Respons | Pertanyaan pertama | `question: null`, di Training Needs beserta `status` dan `consentVersion` seperti sekarang. Layar memuat ulang sesinya |
| Log audit organisasi | `…interview_consent` dengan `consentVersion` dan `textHash` | Sama, ditambah `replaces`: kode sebelumnya, atau `null` |

Kode sebelumnya ditimpa di baris sesinya, jadi riwayatnya hanya ada di log audit organisasi: satu baris untuk tiap persetujuan, dengan kode, `textHash`, dan waktunya. Karena itu baris auditnya ditulis dalam transaksi yang sama dengan penggantian kodenya, seperti pada penarikan persetujuan. Bila auditnya gagal, kodenya tidak berganti.

Keempat rute memakai satu fungsi di `core/consent-texts/reconsent.js`. Isinya `agree`, lalu penggantian kode beserta auditnya:

```
reconsent(req, { consentTexts, audit, store, kind, session, sent, resource, meta, andThen }) -> kode teks yang baru
store.renewConsent(tenantId, id, { from, to, status }, { beforeCommit }) -> boolean
```

`renewConsent` dibuat sekali di `db/renew-consent.js` untuk keempat tabel sesi. Fungsi itu membuka transaksinya sendiri: satu `UPDATE` atas `consent_version` dan `consent_at`, lalu `beforeCommit(transaction)`, tempat `reconsent` menulis audit dan memanggil `andThen`.

- **Syaratnya:** `tenant_id`, `id`, dan status serta kode yang masih seperti yang dibaca. Kodenya dibandingkan dengan `IS NOT DISTINCT FROM`, karena sesi lama bisa tidak punya kode. Di Training Needs ditambah `consent_withdrawn_at IS NULL`, karena menarik persetujuan wawancara yang selesai tidak mengubah status atau kodenya.
- **Kolom lain** mengikuti tabelnya: `updated_at` ikut diisi bila ada (`lna_interview_sessions` tidak punya), dan `scoring_error` di `dna_assignments` dikosongkan.
- **`andThen`** di Training Needs mengantrekan lagi analisis yang gagal. Karena itu terjadi di transaksi yang sama, dan `scoring_error` juga, pekerjaannya tetap dijalankan penyapu bila API berhenti tepat sesudahnya.

Bila tidak ada baris yang berubah, misalnya karena tab lain lebih dulu setuju, responsnya 409 `INVALID_STATE` dan layar memuat ulang.

### 3.5 Suara

Wawancara Training Needs bisa dijawab dengan suara ([spek B19](b19-wawancara-suara.md), dan spek PR 2 bagian 3.5). Halaman meminta tiket sekali pakai ke API, lalu menyambung dengan tiket itu ke gateway suara, yang meneruskan percakapannya ke AI. Selama tersambung, gateway memeriksa kelayakan sesinya tiap 30 detik. Sesi seperti itu punya dua persetujuan: teks utama (`tna` atau `tna-dampak`) dan teks suara (`tna-suara`).

- **Teks suara.** `hasVoiceConsent` di `modules/voice/eligibility.js` memakai `stillAgreed` atas kode teks suara yang disetujui, jadi teks suara yang isinya sama tetap sah. Bila isinya berganti, wawancaranya dilanjutkan dengan mengetik, seperti sejak PR 2. Tidak ada setuju ulang untuk suara. Ini menggantikan kalimat di spek PR 2 bagian 3.5 bahwa setuju ulang memakai kode suara yang dikirim ke `…/voice/switch`.
- **Teks utama** ikut diperiksa saat tiket diminta dan saat gateway menerima sambungan. Bila sudah berganti, keduanya menjawab `CONSENT_VERSION_OUTDATED` (409, atau kode tutup 4409), dengan pesan "Teks persetujuan wawancara ini sudah berubah. Setujui teks yang baru untuk melanjutkan." Halaman lalu memuat ulang sesinya, jadi langkah persetujuan langsung tampil bersama pesan itu. Bila yang berganti hanya teks suaranya, galatnya `INVALID_STATE` seperti pemeriksaan kelayakan lain, dan halaman pindah ke mengetik.
- **Percakapan yang sedang tersambung tidak diputus**, seperti di PR 2. Pemeriksaan tiap 30 detik tetap tidak melihat teksnya.
- **`…/voice/switch`** memindahkan sesi antara suara dan mengetik. Pindah ke mengetik bisa meminta pertanyaan berikutnya ke AI, jadi rute ini ikut aturan di 3.2, sebelum mode sesinya diubah. Halaman sudah menutup sambungan suaranya sebelum memanggil rute ini.
- **Pindah ke mengetik yang ditolak diulang halaman setelah karyawan setuju**, baik karena ia menekan "Ketik saja" maupun karena sambungannya berakhir sendiri. Urutannya: setuju, lalu pindah ke mengetik, yang memuat ulang sesinya sendiri. Dengan begitu panel suara tidak tampil lagi dan mikrofon tidak diminta lagi. Bila AI gagal menyusun pertanyaan berikutnya, modenya tetap suara (RV-1.19): galatnya tampil, panel suaranya tampil dan menyambung lagi dengan mikrofon, dan "Ketik saja" bisa ditekan lagi. `[⏳ DITERIMA]` Halaman hanya mengingat pindah yang ditolak selama tetap terbuka. Bila karyawan memuat ulang halaman sebelum setuju, wawancaranya kembali di mode suara, dan ia menekan "Ketik saja" sekali lagi. Bila sambungannya tadi hanya terputus, tombol "Kembali ke suara" tetap ditawarkan. Bila yang ditolak tiket atau sambungannya sendiri, karena teks utamanya berganti sebelum suara tersambung, tidak ada pindah yang diulang: setelah karyawan setuju, panel suara tampil lagi.
- **Mikrofon dilepas** setiap kali sesi dimuat dan langkahnya bukan percakapan. Tanpa itu, mikrofon tetap menyala di langkah persetujuan bila "Akhiri wawancara" ditekan saat bersuara dan ditolak. Dalam keadaan itu wawancara kembali ke mode suara setelah karyawan setuju, dan ia menekan tombolnya sekali lagi.

### 3.6 Setelah wawancara selesai

`locationAgreed` diperiksa di setiap tempat yang mengirim jawaban wawancara selesai ke AI:

| Tempat | Yang menjalankannya | Kode galatnya disimpan di |
| --- | --- | --- |
| Analisis Training Needs (`processJob`), sesudah pemeriksaan penarikan persetujuan | Permintaan, penyapu, dan `scripts/run-analysis.js` | `lna_analysis_jobs.last_error` |
| Usulan skor Developmental Needs (`score`), sebelum panggilan AI yang pertama | Permintaan dan penyapu | `dna_assignments.scoring_error` |

**Penyapu** adalah pekerjaan berkala di API yang menjalankan pekerjaan yang tertinggal.

Bila lokasinya tidak cocok, AI tidak dipanggil dan pekerjaannya dicatat gagal dengan kode `CONSENT_LOCATION_CHANGED`. Itu tidak dihitung sebagai percobaan, dan penyapu memeriksa lokasinya lagi tiap jam. Jadi pekerjaannya berjalan sendiri bila lokasinya cocok lagi tanpa setuju ulang, misalnya karena pengaturan AI-nya dikembalikan, atau karena versi baru menambah lokasi server ke kalimat yang sudah disetujui karyawan.

Rilis sebelum PR ini tidak memeriksa lokasinya. Supaya rilis seperti itu tidak memproses hasil yang tertahan bila dipasang kembali di atas basis data yang sama, yang tertahan disimpan dalam bentuk yang tidak diulangnya: `locked_until` kosong di `lna_analysis_jobs`, dan `scoring_error` terisi di `dna_assignments`. Penyapu di rilis ini mengenalinya dari kode galatnya.

**Tertahan** adalah keadaan, bukan kode galat. Hasil sebuah wawancara tertahan bila keempatnya benar:

1. wawancaranya selesai, dan persetujuannya tidak ditarik;
2. hasilnya belum ada;
3. pekerjaannya sudah gagal, **apa pun sebabnya**;
4. lokasi AI yang disetujui karyawan bukan lokasi AI server.

Butir 3 mencakup pekerjaan yang gagal karena AI-nya terganggu, lalu lokasi AI-nya diganti. Pekerjaan seperti itu tidak pernah mendapat kode `CONSENT_LOCATION_CHANGED`, karena penyapu sudah berhenti mengulangnya. Satu fungsi di tiap modul menjawab apakah sebuah wawancara tertahan, dan dipakai di ketiga tempat ini:

- `GET` sesi (3.3) dan `POST …/consent` (3.4).
- `…/analysis/retry` dan `…/assignments/:id/score`, bila HR mengulangnya lebih dulu: 409 `CONSENT_LOCATION_CHANGED`, "Hasil wawancara ini menunggu persetujuan karyawannya, karena lokasi AI server sudah berganti. Minta karyawan membuka wawancaranya dan menyetujui teks yang baru. Analisisnya lalu berjalan sendiri." Pada keadaan lain kedua rute itu menjawab seperti sekarang.

Setelah karyawannya setuju ulang, pekerjaannya langsung dijalankan.

Core Competencies dan wawancara ulang tidak punya pekerjaan AI setelah selesai. Sintesis Core Competencies memakai ringkasan yang sudah ada, tanpa AI.

Di Developmental Needs, HR melihat yang tertahan di daftar "Belum dinilai AI" yang sudah ada, dan pesannya tampil saat ia menekan "Nilai ulang". `[⏳ DITERIMA]` Di Training Needs belum ada layar HR untuk analisis yang gagal, apa pun sebabnya, jadi yang tertahan juga belum tampil. Layarnya dibuat di RV-3.22. Sampai itu, pemilik infra menghitungnya per organisasi dengan kueri di panduan operator. Nama karyawannya terbaca HR lewat `GET /api/tna/sessions`, yang hanya menulis `analysisStatus` `failed`. Sebabnya ada di `lastError` dari `GET /api/tna/sessions/:id/analysis`.

### 3.7 Bila karyawannya tidak setuju ulang

| Keadaan | Yang terjadi | Jalan keluar |
| --- | --- | --- |
| Karyawan tidak mau menyetujui teks yang baru | Jawabannya tidak dikirim ke AI atau HR. Wawancaranya tetap berstatus berjalan, atau analisisnya tetap tertahan | Ia tidak perlu melakukan apa pun lagi. Di Training Needs ia juga bisa menarik persetujuannya di halaman "Hasil saya". Halaman itu berada di balik flag `learner.home`, jadi flag itu harus menyala di organisasi yang memakai Training Needs (Prosedur 4 di 3.8). Penarikan itu berlaku untuk semua wawancara Training Needs miliknya, termasuk yang sudah selesai, dan tidak bisa dibatalkan. `[⏳ DITERIMA]` Menarik satu wawancara saja, dan menarik di modul lain, menunggu RV-3.29 |
| Karyawan tidak merespons | Sama, dan HR tidak bisa menutup wawancaranya (3.2) | `[⏳ DITERIMA]` Menunggu karyawannya. Di semua modul, wawancara yang masih berjalan menghalangi penugasan baru, seperti sekarang. Yang baru: di Training Needs HR dulu bisa mengakhirinya dengan menutupnya |
| Server tidak punya teks yang berlaku | Wawancaranya tidak bisa dimulai atau dilanjutkan, dan yang tertahan tetap tertahan. Jawabannya tetap tersimpan | Admin Platform memasang versi yang memuat lokasi AI server. Setelah itu karyawan bisa setuju ulang. Jenis yang tidak punya teks tercatat di log saat API menyala (spek PR 2 bagian 3.9) |

### 3.8 Tabel janji

**Isi dan letak.** `docs/ewi/janji-persetujuan.md`, dibaca orang dan diperiksa test. Ada tiga tabel:

1. **Kalimat teks persetujuan.** Satu baris untuk tiap kalimat, dengan jenis persetujuan yang memuatnya dan penjaganya. Versi 1 kedelapan jenis (`apps/api/migrations/20261225010410-consent-text-drafts/*.json`) memuat 68 kalimat yang berbeda. Contohnya:

   | Kalimat | Jenis | Penjaga |
   | --- | --- | --- |
   | Atasan Anda: hanya status selesai atau belum. | `cca-karyawan`, `cca-pimpinan` | Test 26, Test 33 |
   | Menolak atau berhenti tidak berdampak pada penilaian atau status kerja Anda. | `cca-karyawan`, …, `tna-dampak` | Prosedur 1 |
   | Wawancara ini bukan penilaian kinerja dan tidak dipakai untuk sanksi atau keputusan promosi. | `cca-karyawan`, …, `tna-dampak` | Test 11, Prosedur 2 |
   | Mohon tidak menuliskan informasi kesehatan, keyakinan, atau data pribadi orang lain. | `cca-karyawan`, …, `tna-dampak` | Bukan janji: permintaan kepada karyawan |

   Satu kalimat boleh punya beberapa penjaga. Di baris ketiga, test membuktikan bahwa bukti di rekomendasi promosi tidak memuat hasil wawancara itu, dan prosedur mengikat orang yang memutuskan di luar aplikasi.

   Bagian promosi di kalimat serupa milik teks `lim` baru dijaga test setelah PR #96, karena PR itu yang mengeluarkan hasil wawancara ulang dari bukti promosi. Sampai PR #96 masuk, penjaganya ditulis "Test 10, Menunggu PR #96, Prosedur 2". Pemeriksa di bawah gagal begitu kode PR #96 ada sedangkan barisnya masih menunggu, jadi barisnya tidak bisa terlupa. Penggantinya dua baris:

   - di tabel test, nomor berikutnya (sekarang 71): `apps/api/tests/integration/dna-career.test.js`, "bukti wawancara ulang dari LIM: verdict saja, khusus HR, di balik modul dan flag, per tenant";
   - di baris kalimatnya, penjaganya menjadi "Test 10, Test 71, Prosedur 2".
2. **Test.** Nomornya, berkasnya, dan judulnya persis seperti di berkas itu.
3. **Kalimat fakta sesi**, yaitu kalimat yang ditampilkan aplikasi di atas teks (spek PR 2 bagian 3.2) dan catatan di 3.3. Bagian yang berubah tiap sesi ditulis `…`. Kolomnya: kalimat, berkas e2e yang memeriksa tampilannya, dan penjaganya.

**Cara memecah kalimat.** Tanda tebal dibuang, lalu teks dipecah setelah titik atau tanda tanya yang diikuti spasi dan huruf besar. Judul dan subjudul tidak dihitung. Kalimat lokasi AI dan pernyataan di kotak centang dihitung.

**Yang diperiksa test** (`unit/janji-persetujuan.test.js`). "Berkas teks" di sini berarti semua JSON di dua folder: berkas versi 1 di folder migrasi, dan versi berikutnya di `docs/ewi/teks-persetujuan/`.

- Tiap kalimat di berkas teks mana pun punya tepat satu baris, dan jenis di baris itu sama dengan semua jenis yang memuatnya. Baris yang kalimatnya tidak ada di berkas mana pun ditolak.
- Tiap baris punya penjaga: `Test N`, `Prosedur N`, `Menunggu PR #N`, atau `Bukan janji: alasannya`. Tiap nomor test dan prosedur yang disebut ada, yang ada disebut, dan tidak ada nomor kembar. Untuk tiap `Menunggu PR #N`, test-nya tahu cara mengenali kode PR itu; tanpa itu barisnya ditolak.
- Tiap judul test ada di berkasnya, sebagai test yang dijalankan. Test yang dilewati atau dijadikan komentar ditolak. Berkas yang memuat kelompok test yang dilewati dianggap tidak menjalankan apa pun.
- Tiap kalimat fakta sesi ada di berkas e2e-nya. Berkas e2e menulis nilai contohnya, jadi `…` cocok dengan tulisan apa pun.

Test ini membuktikan bahwa pasangannya ada, bukan bahwa test yang ditunjuk cukup membuktikan kalimatnya. Ia juga tidak menemukan kalimat fakta sesi yang belum didaftarkan. Keduanya dinilai orang saat review PR.

**Versi 2 dan seterusnya** dipasang lewat API, bukan lewat repo. Supaya ikut diperiksa, urutannya:

1. Dokumennya diperiksa sebagai draf di semua server tujuan, tanpa dipasang, lalu disahkan legal.
2. Berkas JSON finalnya disimpan di `docs/ewi/teks-persetujuan/<versi>.json` lewat PR, bersama baris untuk kalimat yang memang baru, dan test baru bila kalimat itu membutuhkannya. Versi teks tidak ditulis di tabel janji. Di baris yang sudah ada, yang bisa berubah hanya kolom jenisnya, bila jenis lain mulai memakai kalimat itu. Baris versi lama tetap ada, karena karyawan yang menyetujuinya masih punya data di ELGOS.
3. Setelah PR-nya masuk, teksnya dipasang dari berkas itu. Folder ini sekaligus menjadi arsip isi teksnya, dan legal menyimpan dokumen pengesahan yang memuat hash-nya.
4. Tim produk mencatat versi, hash, server yang menerimanya, tanggal, dan rujukan legalnya di `README.md` folder itu, lewat PR kedua di hari yang sama. Catatan ini dibutuhkan saat basis data dipulihkan dari backup, karena katalognya ikut mundur.

Bila teksnya harus segera diganti, teksnya boleh dipasang lebih dulu dan PR-nya menyusul di hari yang sama. Jenis latihan (`uji`, `uji-suara`) tidak ikut, karena tidak dibaca karyawan.

`[⏳ DITERIMA]` Aplikasi tidak bisa memeriksa bahwa teks yang dipasang berasal dari sana. Panduan operator yang mewajibkannya.

**Versi yang mengubah siapa yang melihat hasilnya, atau untuk apa hasilnya dipakai,** hanya berlaku untuk wawancara yang kode teksnya sudah memuat perubahan itu. Aplikasi memeriksanya lewat kode teks yang disetujui, seperti PR #96 untuk hasil wawancara ulang di rekomendasi promosi. Baris dan test kalimat lama tetap ada, dan test-nya tetap berjalan dengan kode lama.

**Prosedur janji.** Kalimat yang tidak bisa dijaga aplikasi dipasangkan dengan prosedur di `docs/ewi/prosedur-janji-persetujuan.md`: siapa pemiliknya, langkahnya, buktinya, dan status tanda tangannya.

| Prosedur | Kalimat yang dijaga | Pemilik |
| --- | --- | --- |
| 1 | Wawancara sukarela, dan menolak atau berhenti tidak berdampak pada penilaian atau status kerja | HR organisasi |
| 2 | Hasilnya bukan penilaian kinerja, dan tidak dipakai untuk sanksi atau keputusan promosi | HR organisasi |
| 3 | Tim teknis hanya untuk memperbaiki masalah teknis | Elite Academy |
| 4 | Menarik persetujuan, meminta salinan, koreksi, atau penghapusan lewat HR | HR organisasi |
| 5 | Percakapan tidak dipakai untuk melatih model AI | Elite Academy |

`[⚠️ BELUM TERVERIFIKASI]` Pemilik di tabel ini, serta langkah dan bukti di berkas itu, adalah usulan. Semuanya dipastikan dan ditandatangani di RV-2.3. Prosedur 3 dan 5 ditandatangani sekali, sebelum teks final yang pertama dipasang. Prosedur 1, 2, dan 4 dijalankan HR tiap organisasi, jadi ditandatangani per organisasi, sebelum fitur wawancaranya dinyalakan untuk karyawan sungguhan di sana. Lembar bertanda tangan disimpan bersama dokumen legal, bukan di repo.

Prosedur 4 bergantung pada halaman "Hasil saya", karena HR belum punya tombol untuk menarik persetujuan atas nama karyawan (RV-3.29). Atasan dan HR membuka halaman itu lewat tampilan karyawannya, akun yang nonaktif diaktifkan di "Pengguna & peran", dan karyawan yang datanya dihapus ditugaskan lagi dari "Detail gap". Karena itu flag `learner.home`, `auth.multi_role`, `admin.tenant`, `tna.gap_board`, dan `tna.interview_assignment` menyala di tiap organisasi yang memakai Training Needs. Kedua contoh berkas onboarding (`apps/api/scripts/tenants/*.example.json`) sudah memuatnya, dan panduan operator menyebut cara menyalakannya di organisasi yang sudah ada.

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
9. **Menugaskan ulang wawancara yang analisisnya tertahan**, bukan meminta setuju ulang. Tidak ada yang berubah di layar wawancara yang selesai. Ditolak karena karyawannya harus menjawab semuanya lagi, dan beberapa alur tidak membolehkannya: wawancara yang mengukur dampak sebuah tindakan hanya boleh sekali, undangan massal melewati karyawan yang wawancaranya sudah selesai, dan wawancara posisi Developmental Needs hanya bisa ditugaskan atasan langsungnya.
10. **Menyimpan temuan dari ringkasan yang sudah dikonfirmasi karyawan, tanpa penilaian kedua**, bila analisis Training Needs tertahan. HR langsung menerima hasilnya. Ditolak karena temuannya akan tampil dengan keterangan "Dua penilaian AI berbeda", padahal penilaian keduanya tidak pernah berjalan. Wawancara yang ditutup HR juga tetap butuh jalan lain.

## 5. Asumsi dan batas yang diterima

- Teks di balik ketiga kode lama di 3.1 menyebut Singapura. Sudah dicocokkan dengan riwayat git (spek PR 2 bagian 9).
- `[⚠️ BELUM TERVERIFIKASI]` Lokasi AI tiap server (RV-0.7). Di server Singapura, wawancara selesai dengan kode lama tetap bisa dianalisis. Di server lain, analisisnya tertahan (3.6).
- `[⏳ DITERIMA]` Permintaan ke AI yang sedang berjalan saat teksnya berganti diselesaikan. Yang diperiksa permintaan berikutnya. Percakapan suara yang sudah tersambung juga diselesaikan dengan teks lama, paling lama sampai batas waktu wawancaranya (3.5).
- `[⏳ DITERIMA]` Mengganti nama model atau penyedia AI tanpa mengganti teksnya tidak terdeteksi, karena cakupan hanya memuat lokasi. Untuk keadaan itu, panduan operator bagian 5 tetap menyuruh menutup wawancara, menyelesaikan analisis yang tersisa, lalu memasang teks barunya.
- `[⏳ DITERIMA]` Bila karyawan setuju ulang tepat saat penyapu memeriksa hasil yang sama, hasil itu bisa tetap tertahan sampai pemeriksaan berikutnya, paling lama sekitar satu jam. Sesudah itu diproses sendiri, tanpa langkah lagi dari karyawannya.
- `[⏳ DITERIMA]` Karyawan dan HR tidak diberi tahu bahwa sebuah wawancara menunggu setuju ulang. Statusnya tetap "berjalan" atau "selesai", dan karyawannya melihat teksnya begitu membuka wawancara.

## 6. Test

Tempat pengujian: katalog lewat fungsinya dengan store di memori, API lewat HTTP di Postgres, layar lewat Playwright dengan API tiruan, dan tabel janji lewat fungsi pemeriksanya.

Test pertama membuktikan temuan dan merah di base PR ini: karyawan menyetujui teks di server Singapura, lalu mengirim jawaban saat server memakai profil global. Jawabannya harus ditolak, tidak tersimpan, dan AI tidak dipanggil.

### 6.1 Unit

`consent-text-catalog.test.js` (baru), dengan store di memori yang diisi dari berkas versi 1:

- Versi 2 dengan isi yang sama: persetujuan versi 1 masih berlaku.
- Versi 2 dengan isi berbeda: persetujuan versi 1 tidak berlaku lagi, tetapi lokasinya tetap cocok.
- Versi 2 yang menambah cakupan server pada kalimat lokasi yang sama: persetujuan versi 1 masih berlaku, dan lokasinya cocok. Setelah versi 3 dengan isi lain terpasang, persetujuannya tidak berlaku lagi, dan lokasinya tetap cocok.
- Tanpa teks yang berlaku: tidak ada persetujuan yang masih berlaku.
- Ketiga kode lama di 3.1: tidak berlaku lagi, dan lokasinya hanya cocok di server Singapura. Tanpa kode dan kode yang tidak dikenal tidak pernah cocok.

- Teks suara: versi 2 dengan isi yang sama tetap sah untuk menyambung suara, dan yang isinya berbeda tidak.

Store di memori dipakai karena versi 2 dari jenis yang dibaca karyawan tidak bisa dipasang di basis data uji: katalognya hanya bisa ditambah, dan suite lain membacanya.

`janji-persetujuan.test.js` (baru): isi tabel sekarang tidak punya masalah, dan pemeriksanya (`tests/pemeriksa-janji.js`) menemukan masalah pada contoh yang sengaja salah: kalimat tanpa baris atau dengan dua baris, baris tanpa kalimat, jenis yang tidak sama, penjaga yang tidak dikenal, nomor test atau prosedur yang tidak ada atau tidak disebut, judul test yang tidak ada di berkasnya, dilewati (`skip`), atau dijadikan komentar, kalimat fakta sesi yang tidak ada di berkas e2e-nya, dan baris yang masih menunggu PR yang kodenya sudah ada.

### 6.2 Integrasi · `persetujuan-ulang.test.js` (baru)

Server dengan lokasi AI berbeda dirakit dari variabel lingkungan, seperti di `persetujuan-dari-katalog.test.js`.

1. **Tiap rute di tabel 3.2**, satu baris tabel test untuk tiap rute: ditolak 409 `CONSENT_VERSION_OUTDATED`, tidak ada giliran, ringkasan, atau status yang berubah, dan AI tidak dipanggil. Rute yang sama diterima di server Singapura. Langkah yang dikecualikan di 3.2 tetap jalan, dan wawancara yang sudah terkirim tetap dijawab "sudah dikirim" di Core Competencies dan Developmental Needs. Jawaban Training Needs yang sudah tersimpan lalu dikirim ulang dijawab `TURN_DUPLICATE`, sedangkan jawaban baru yang menyebut giliran terakhir, seperti dari layar, tetap ditolak.
2. **Respons sesi**: karyawan menerima `step` `consent`, `reconsent`, dan teks server itu beserta percakapannya. HR dan atasan menerima langkah yang sebenarnya, tanpa `reconsent`.
3. **Setuju ulang** di keempat modul: kode dan waktunya berganti, percakapannya utuh, ringkasan yang sudah dibuat tampil lagi, log audit memuat `textHash` dan `replaces`, dan langkah semula kembali. Undangan yang sudah berakhir tidak menghalangi, dan `mode` yang ikut dikirim diabaikan. Persetujuan yang masih berlaku, kode yang salah, dan kode yang tidak dikirim ditolak. Dari dua permintaan bersamaan, satu yang diterima. Bila log auditnya gagal ditulis, kodenya tidak berganti.
4. **Kode lama dan sesi tanpa kode** diminta setuju ulang di server Singapura juga, dan keduanya bisa menyelesaikannya.
5. **Tanpa teks yang berlaku** (`BEDROCK_REGION=eu-west-1`): `consentText` `null`, dan setiap rute di tabel 3.2 ditolak.
6. **HR menutup wawancara yang berjalan**: ditolak dengan pesan untuk HR selama teksnya belum disetujui ulang, dan diterima sesudahnya.
7. **Setelah selesai**, untuk analisis Training Needs dan usulan skor Developmental Needs: AI tidak dipanggil, pekerjaannya tertahan, HR mendapat 409 saat mengulang, dan karyawannya menerima `reconsent` dengan `step` `done`. Setelah ia setuju, pekerjaannya berjalan sendiri dan hasilnya tersimpan. Hal yang sama berlaku untuk pekerjaan yang gagal karena AI-nya terganggu, baru sesudah itu lokasinya berganti. Pekerjaan yang tertahan tidak kehilangan jatah percobaannya, baru diperiksa lagi setelah satu jam, dan langsung berhasil bila lokasinya sudah cocok. Rilis sebelum PR ini tidak mengulangnya bila dipasang kembali. Wawancara yang persetujuannya ditarik tidak diminta setuju ulang.
8. **Suara** (di `b19-suara.test.js`, yang sudah punya sambungan WebSocket-nya): tiket dan sambungan ditolak `CONSENT_VERSION_OUTDATED` bila teks utamanya berganti dan `INVALID_STATE` bila hanya teks suaranya, dan percakapan yang tersambung tetap jalan pada pemeriksaan tiap 30 detik. `…/voice/switch` yang ditolak tidak mengubah mode sesinya; ini diuji di `persetujuan-ulang.test.js` bersama rute lain di tabel 3.2.
9. **Wawancara lama di `/api/dna/sessions`** ditolak untuk karyawan dan HR (`poc-dna-tna.test.js`).

`scripts/run-analysis.js` mengekspor perakitannya, seperti `scripts/run-job.js`, dan test memakainya untuk satu pekerjaan yang lokasinya tidak cocok. Test baru di PR ini hanya mengambil pekerjaan organisasinya sendiri. Tanpa itu, penyapu di server yang lokasi AI-nya lain ikut menahan pekerjaan milik suite lain di basis data yang sama.

Tiga test yang sudah ada membuat wawancara berjalan tanpa kode yang berlaku: `ai-review`, `interview-summary`, dan `poc-dna-tna`. Dua yang pertama memakai kode yang berlaku. Yang ketiga menguji wawancara lama, jadi bagian percakapannya diganti dengan penolakan di nomor 9.

### 6.3 Test baru untuk tabel janji

Enam kalimat belum punya test yang memeriksanya:

| Kalimat | Test |
| --- | --- |
| "… tidak dipakai untuk sanksi atau keputusan promosi" (Training Needs, Core Competencies). Yang diuji bagian promosinya di aplikasi; selebihnya Prosedur 2 | `dna-career`: bukti di rekomendasi promosi tidak memuat apa pun dari wawancara karyawan itu di kedua modul |
| "ELGOS tidak menyimpan rekaman suara …" | `b19-suara`: suara dengan isi yang bisa dikenali tidak ada di tabel mana pun, di penyimpanan berkas, atau di data yang diserahkan untuk dienkripsi |
| "Percakapan disimpan terenkripsi …" (Core Competencies, Developmental Needs) | `cca-wawancara`, `dna-wawancara`: isi kolom giliran di basis data bukan teks aslinya |
| "Wawancara tidak bisa diulang." (teks `lim`) | `lim-wawancara-ulang`: setelah selesai tidak bisa dimulai lagi |
| "Atasan langsung: status selesai atau belum." (Developmental Needs) | `dna-wawancara`: setelah selesai, respons untuk atasan hanya memuat status |
| "Asisten AI memakai topik wawancara ini dan daftar kompetensi jabatan Anda." (teks `tna-dampak`) | `ina-wawancara-dampak`: sesi ukur dampak dibuat tanpa catatan target kinerja, jadi AI tidak menerimanya |

Satu kalimat fakta sesi juga belum punya test: jumlah modul yang dibahas bila kamus jabatannya lebih besar dari batas (Developmental Needs). Test-nya di `dna-wawancara`.

Lima test yang sudah ada ditunjuk tabel janji tetapi belum memeriksa seluruh kalimatnya, jadi pemeriksaannya ditambah:

- `dna-wawancara`, dua test: alasan singkat tampil bersama usulannya, tanpa percakapannya.
- `lim-wawancara-ulang`: karyawan membaca percakapannya selama wawancara berlangsung.
- `lim`: skor wawancara ulang dihitung ke rata-rata tim.
- `poc-dna-tna`: atasan melihat rencana belajar anggota timnya.

Review perubahan menambah tiga penjaga lagi:

- `interview-summary` dan `voice-prompt` (unit): pertanyaan AI untuk karyawan tanpa target yang meleset dan tanpa topik. Prompt mengetiknya, dan kalimat tujuan di prompt suaranya, tetap menyebut target yang meleset, berbeda dari kalimat di layarnya. Keduanya ikut diperbaiki di `ai/prompts.js`.
- `dn1-wawancara` (e2e): karyawan memilih jawaban yang disarankan, lalu menulis jawabannya sendiri.
- `alur-tna` dan `lim-ai`: isi yang disebut kalimatnya diperiksa nilainya, yaitu nama dan angka target kerja, dan panjang alasan skornya.

### 6.4 Layar, e2e

1. Keempat layar: catatan, teks yang berlaku, percakapan yang utuh setelah setuju ulang, kode yang dikirim, dan label tombolnya.
2. Jawaban yang ditolak karena teksnya berganti masih ada di kotak jawaban setelah setuju ulang. Kotaknya kosong bila jawaban itu ternyata sudah tersimpan (RV-1.29), setelah wawancara dimulai dari awal, dan setelah karyawan membuka wawancara lain.
3. Tanpa teks yang berlaku: pesannya, tanpa kotak centang dan tombol.
4. Training Needs: ringkasan yang sudah dibuat tampil lagi setelah setuju ulang, "Cara menjawab" tidak ditawarkan, dan baris log auditnya menulis "persetujuan perlu diperbarui".
5. Wawancara Training Needs dan Developmental Needs yang selesai dan tertahan: blok persetujuan tampil bersama percakapan atau ringkasannya, tanpa kalimat fakta sesi, dan catatan "terkirim" kembali setelah karyawan setuju.
6. "Ketik saja" yang ditolak karena teksnya berganti: setelah setuju ulang, wawancaranya di mode mengetik, dan tiket suara serta mikrofon tidak diminta lagi. Mikrofonnya juga dilepas bila yang ditolak "Akhiri wawancara".
7. Tiket atau sambungan suara yang ditolak karena teks utamanya berganti: langkah persetujuan langsung tampil bersama pesannya. Bila pindah ke mengetik gagal sesudah setuju ulang, galatnya tampil, dan "Ketik saja" bisa diulang.
8. Dari wawancara yang sudah ditinggalkan, tidak ada yang muncul di wawancara lain yang sedang dibuka: isi, jawaban, galat (juga bila yang ditolak sambungan suaranya), dialog konfirmasi, ringkasan, dan pesan suara yang terputus. Karyawannya juga tidak dipindahkan ke daftar wawancara. "Ketik saja" yang ditolak di satu wawancara tidak dijalankan di wawancara lain, juga bila wawancara lain itu dibuka selagi setuju ulangnya dikirim.

## 7. Daftar perubahan file

Kode API ada di `apps/api/src`, test API di `apps/api/tests`, layar di `apps/web/src/screens`, komponen di `apps/web/src/components`, dan e2e di `apps/web/e2e`. Path lain ditulis lengkap.

**Fase 1, API**

- [x] ubah · `core/consent-texts/index.js` (3.1); baru · `core/consent-texts/reconsent.js` (3.4)
- [x] baru · `db/renew-consent.js`; ubah · `db/lna-stores.js`, `db/cca-stores.js`, `db/dna-interview-stores.js`, `db/lim-stores.js` (3.4, 3.6)
- [x] ubah · `modules/interviews/index.js`, `modules/cca/interview.js`, `modules/dna/interview.js`, `modules/lim/reinterview.js`, `modules/voice/eligibility.js` (3.2–3.5)
- [x] ubah · `modules/interviews/analysis.js`, `modules/dna/interview.js`, `app.js`, `apps/api/scripts/run-analysis.js` (3.6)
- [x] ubah · `ai/prompts.js`: tujuan wawancara Training Needs untuk karyawan tanpa target yang meleset dan tanpa topik (6.3)
- [x] baru · `unit/consent-text-catalog.test.js`, `integration/persetujuan-ulang.test.js`
- [x] ubah · `integration/b19-suara.test.js` (6.2 nomor 8), dan tiga test yang wawancaranya tanpa kode yang berlaku: `ai-review`, `interview-summary`, `poc-dna-tna`
- [x] ubah · `integration/galat-ai-wawancara.test.js` milik PR #93: log penyapu diperiksa dengan pekerjaan tiruan, karena penyapu di berkas test lain bisa lebih dulu mengambil pekerjaannya

**Fase 2, layar**, dengan `modern-web-guidance`. Yang bertambah di tampilan hanya catatan di atas teks, label tombol, dan blok persetujuan di layar hasil.

- [x] ubah · `TeksPersetujuan.vue` (komponen); `b6-iv/PersetujuanTna.vue`, `b6-iv/IvSessionView.vue`, `b6-iv/PercakapanWawancara.vue`, `b6-iv/PanelSuara.vue` (3.5), `b10-core-competencies/InterviewSession.vue`, `b4-dna/DnaInterviewSession.vue`, `b15-lim/ReinterviewSession.vue`
- [x] baru · `b6-iv/IvSessionPage.vue`; ubah · `b6-iv/routes.ts` (3.3)
- [x] ubah · tipe respons sesinya: `apps/web/src/api/consent-texts.ts` (yang dipakai bersama), `apps/web/src/api/cca.ts`, `apps/web/src/api/dna-interview.ts`, `b6-iv/api.ts`, `b15-lim/api.ts`
- [x] ubah · API tiruan `support/wawancara.ts` dan `support/teks-persetujuan.ts`; e2e `iv`, `iv-suara`, `cca-wawancara`, `dn1-wawancara`, `lim-wawancara-ulang`

**Fase 3, tabel janji**

- [x] baru · `docs/ewi/janji-persetujuan.md`, `docs/ewi/prosedur-janji-persetujuan.md`, `docs/ewi/teks-persetujuan/README.md`
- [x] baru · `unit/janji-persetujuan.test.js` dan pemeriksanya, `apps/api/tests/pemeriksa-janji.js`
- [x] ubah · test di 6.3: `dna-career`, `b19-suara`, `cca-wawancara`, `dna-wawancara`, `lim-wawancara-ulang`, `ina-wawancara-dampak`, `lim`, `poc-dna-tna`, `alur-tna`, `lim-ai`, `interview-summary` (unit), `voice-prompt`

**Fase 4, dokumen**

- [x] ubah · panduan operator (`docs/ewi/teks-persetujuan.md`): yang dialami karyawan setelah versi baru; baris tabel janji dan berkas di repo sebelum memasang; mengganti lokasi AI server, yang tidak lagi menutup wawancara, dan mengganti nama model atau penyedia AI, yang masih menutupnya; kembali ke rilis sebelum setuju ulang; memulihkan basis data dari backup; kueri yang menghitung analisis yang belum selesai dan yang tertahan; dan yang dikerjakan HR untuk yang tertahan
- [x] ubah · `CONTEXT.md` (setuju ulang, analisis tertahan, tabel janji, prosedur janji, kalimat lokasi AI), `docs/adr/0006-katalog-teks-persetujuan.md`
- [x] ubah · `docs/ewi/onboarding-tenant.md` dan kedua contoh berkas onboarding: flag yang dibutuhkan Prosedur 4 (3.8)
- [x] ubah · `docs/ewi/privasi-audit-pk15.md` (baris Persetujuan) dan `docs/ewi/poc-dna-tna.md` (analisis sebagai job): pemeriksaan ulang dan analisis tertahan
- [x] ubah · `docs/designs/rv-1-4-persetujuan.md` dan `rv-1-4-pr2-layar-persetujuan.md`: "tabel klaim" menjadi "tabel janji", rujukan ke spek ini, dan kalimat tentang `…/voice/switch` di spek PR 2 bagian 3.5. Rute itu tetap menerima kode suara menurut spek B19 7.1, tetapi setuju ulang tidak memakainya

## 8. Risiko dan urutan gabung

| Risiko | Penanganan |
| --- | --- |
| Karyawan yang wawancaranya sedang berjalan dengan kode dari sebelum ada katalog diminta setuju ulang sekali setelah deploy | Disengaja. Jawabannya tetap ada |
| Dipasang bersama PR #105: halaman yang terbuka dari sebelum PR #105 mengirim kode lama, dan persetujuannya ditolak | Pesannya menyuruh memuat ulang halaman, seperti sejak PR #105 |
| Halaman yang sudah terbuka saat deploy menampilkan langkah persetujuan tanpa catatan "teksnya berubah", dan layar Training Needs yang lama mengosongkan percakapan di layar setelah setuju. Jawaban yang ditolak saat itu juga hilang dari kotak jawabannya | PR ini dipasang di luar jam kerja. Jawaban yang sudah terkirim utuh di server, dan memuat ulang halaman menampilkannya lagi |
| Di server yang lokasi AI-nya bukan Singapura, analisis dan usulan skor yang belum selesai dari wawancara dengan kode lama tertahan | Disengaja, karena karyawannya menyetujui Singapura. Pekerjaannya tidak diselesaikan sebelum PR ini dipasang, karena di server seperti itu menyelesaikannya berarti memproses jawabannya di luar Singapura. Jumlahnya dihitung dengan kueri di panduan operator bagian 5, dan HR meminta karyawannya setuju ulang |
| Bentrok dengan PR lain yang mengubah modul yang sama: galat AI (#93), rute giliran (#94), dialog konfirmasi (#97), dan suara (#103) | Dicoba 26 Des di dua keadaan, sesudah PR #105 menurut urutan gabung calon kandidat dan di atas PR uji #98, dengan 8 dan 10 berkas bentrok. Test API dan test layar lulus di keduanya. **Yang tidak ditandai git:** tiga berkas test milik #93 dan #94 membuat sesi tanpa kode teks atau menjalankan analisis tanpa katalognya, tiga test layar menekan tombol yang sekarang lewat dialog #97, dan baris "Menunggu PR #96" di tabel janji harus diganti (3.8). Ketiganya membuat test merah bila terlewat. Urutan pemeriksaan di `…/turns` juga tidak ditandai git, dan diperbaiki oleh perbaikan dari uji gabungan (3.2, bagian 10). #92 dan #91 sesudahnya tidak menambah bentrok |
| Server dikembalikan ke rilis sebelum PR ini. Rilis itu tidak memeriksa persetujuan lagi: wawancara yang berjalan diteruskan dengan teks lama, dan hasil yang selesai diproses di lokasi AI yang sekarang | Panduan operator bagian 5, "Kembali ke rilis sebelum setuju ulang": wawancaranya ditutup selama rilis itu terpasang, dan rilisnya dipasang setelah tidak ada analisis yang belum selesai. Hasil yang tertahan tidak diulang rilis itu (3.6). Langkahnya dicoba dengan rilis PR #105 di atas basis data yang sama |
| Prosedur janji belum ditandatangani | Versi 1 berstatus `draft`, yaitu belum disahkan legal. Waktu tanda tangannya ada di 3.8, dan dikerjakan di RV-2.3 |

## 9. Lanjutan

RV-2.3 (teks final dan tanda tangan prosedur), RV-2.8 (pencatatan akses), RV-3.12 (hash di baris sesi), RV-3.22 (layar HR untuk analisis yang gagal, termasuk yang tertahan beserta nama karyawannya), RV-3.26 (pengungkapan AI untuk saran tindakan, verifikasi tindakan, dan Asisten ELGOS), RV-3.29 (menarik persetujuan di semua modul, layar HR untuk permintaan data), RV-1.25 (panduan UAT).

RV-6.1 (satu mesin wawancara untuk Core Competencies, Developmental Needs, dan wawancara ulang) berpemicu "perubahan berikutnya yang harus dibuat di ketiga salinan". PR ini perubahan seperti itu, jadi pemicunya sudah terjadi. Penyatuannya tidak dikerjakan di sini, supaya perubahan persetujuan tetap mudah direview.

## 10. Triase review

Lima tahap review spek (`egm`, 25 Des 2026). Keputusan tiap temuan ada di [laporannya](egm/rv-1-4/pr3-goldfish_review_report.md).

| Tahap | Temuan | Hasil |
| --- | --- | --- |
| 1, `egm-zoom-out` | 1 Blocker, 4 Major, 9 Nit | 11 diperbaiki, 3 ditolak atau ditunda dengan alasan |
| 2, `egm-comprehension` | 13 Major, 14 Nit, dan 12 istilah | Semua diperbaiki |
| 3, `egm-design` | 8 Major, 6 Nit | Semua ditanggapi, sebagian dengan cara lain dari sarannya. Yang paling berubah: analisis yang tertahan dilanjutkan dengan setuju ulang (3.3, 3.4, 3.6) |
| 4, `egm-codebase-details` | 1 Blocker, 4 Major, 13 Nit | Semua ditanggapi, bersama tahap 5. Blocker-nya: pekerjaan yang sudah gagal karena sebab lain sebelum lokasinya berganti tidak punya jalan keluar. Sekarang tertahan adalah keadaan, bukan kode galat (3.6) |
| 5, `egm-implementation-readiness` | 8 Major, 17 Nit. "Siap dikerjakan setelah perbaikannya" | Semua ditanggapi. Yang paling berubah: pekerjaan yang tertahan diperiksa lagi tiap jam, `…/restart` ikut diperiksa di dua modul, dan bentuk fungsi di 3.4 ditulis |

Setelah kodenya selesai, seluruh perubahan PR ini direview lagi (26 Des 2026), dengan satu ulangan. Rinciannya ada di laporan yang sama, kecuali baris terakhir, yang rinciannya ada di pesan commitnya.

| Review | Temuan | Hasil |
| --- | --- | --- |
| `mattpocock-skills:code-review`, standar repo dan spek | 13 | 11 diperbaiki sepenuhnya atau sebagian, 2 ditolak dengan alasan |
| `egm-codebase-details` | 2 Major, 13 Nit | Semua ditanggapi. Yang mengubah kode: tujuan wawancara ketik untuk karyawan tanpa target dan tanpa topik |
| `egm-implementation-readiness` | 1 Blocker, 12 Major, 8 Nit | Semua ditanggapi. Blocker-nya: hasil yang tertahan diulang lagi bila server dikembalikan ke rilis lama. Sekarang tidak (3.6) |
| Ulangan oleh dua agen egm baru | 14 Major, 16 Nit | 28 diperbaiki, 2 milik pemilik infra. Yang mengubah kode: isi wawancara yang ditinggalkan tidak lagi muncul di wawancara lain (6.4 nomor 8) |
| Uji gabungan dengan PR lain, oleh thread lain | 8 celah, 1 test yang bisa gagal acak | Semua diperbaiki sesudah PR #93, #94, dan #97 masuk, karena sebagian baru muncul saat bertemu PR ini. Kiriman ulang dikenali lebih dulu (3.2), dan tiap wawancara mendapat pemasangan layarnya sendiri (3.3) |
