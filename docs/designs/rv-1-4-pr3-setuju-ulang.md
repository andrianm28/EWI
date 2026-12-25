# RV-1.4 · Persetujuan dari satu sumber · PR 3: setuju ulang dan tabel janji

Status: draf, menunggu review spek. Lanjutan dari [spek PR 1](rv-1-4-persetujuan.md) (katalog teks persetujuan) dan [spek PR 2](rv-1-4-pr2-layar-persetujuan.md) (empat layar menampilkan teks dari katalog). Istilah mengikuti [`CONTEXT.md`](../../CONTEXT.md), bagian "Privasi karyawan".

Base: branch `claude/project-thread-cpsnet-pr2` (PR 2, yaitu PR #105). PR ini dibuka sebagai draf di atasnya.

**Syarat gabung:**

1. PR #105 lebih dulu, beserta syarat gabungnya sendiri (PR #102, #96, dan #92).
2. Dua orang menyetujui PR ini di GitHub, salah satunya Andrian, karena PR ini mengubah persetujuan karyawan. Andrian juga menyetujui bagian 3.9 (tanpa flag).
3. Di server yang AI-nya tidak diproses di Singapura, analisis dan usulan skor yang masih menunggu diselesaikan sebelum PR ini dipasang. Kuerinya ada di `docs/ewi/teks-persetujuan.md` bagian 5. Yang tersisa tidak akan dianalisis lagi (3.6).

`RV-x.y`, `P0-2` dan sejenisnya, `egm`, `[⚠️ BELUM TERVERIFIKASI]`, `[⏳ DITERIMA]`, dan **kode teks** berarti sama seperti di spek PR 2.

## 0. Ringkasan

| Sebelum | Sesudah |
| --- | --- |
| Karyawan yang sudah mulai wawancara meneruskannya dengan teks yang dulu ia setujui, walau teks atau lokasi AI servernya sudah berganti | Sebelum menjawab, meringkas, atau mengirim, ia membaca dan menyetujui teks yang berlaku. Jawabannya tetap ada. Bila isi teksnya sama persis, ia tidak ditanya lagi |
| Setelah wawancara selesai, jawabannya dianalisis AI di mana pun server memprosesnya | Dianalisis hanya bila lokasi AI yang disetujui karyawan masih lokasi server sekarang |
| Mengganti lokasi AI server butuh menutup semua wawancara di semua organisasi | Cukup memasang teksnya, menunggu analisis yang tersisa selesai, lalu mengganti pengaturannya |
| Tidak ada yang menunjukkan apa yang membuat sebuah kalimat di teks persetujuan tetap benar | Tiap kalimat punya baris di tabel janji: test otomatis, prosedur yang dikerjakan orang, atau bukan janji. CI gagal bila ada kalimat tanpa baris |

Tidak ada migrasi basis data, endpoint baru, atau flag baru.

## 1. Masalah

1. **Wawancara yang sudah berjalan tidak ikut berubah.** Sejak PR 2, karyawan yang baru mulai membaca lokasi AI server yang sebenarnya. Karyawan yang sudah menyetujui teks lama ("di Singapura") terus menjawab, dan jawabannya dikirim ke AI di mana pun server itu memprosesnya. Hal yang sama terjadi setiap kali versi teks baru dipasang atau pengaturan AI server diganti. Ini bagian yang tersisa dari P0-2, B-1, C-1, F-01, H-01, dan LEG-2.
2. **Jawaban juga dikirim ke AI setelah wawancaranya selesai.** Analisis Training Needs dan usulan skor Developmental Needs berjalan di latar setelah karyawan mengirim, dan HR bisa mengulangnya berhari-hari kemudian. Keduanya tidak memeriksa teks yang disetujui.
3. **Kalimat di teks persetujuan tidak terikat pada apa pun.** Aplikasi bisa berubah sehingga sebuah kalimat tidak benar lagi, tanpa ada yang tahu (OC-1.4, B-6, C-9). Beberapa kalimat bahkan bukan perilaku aplikasi, melainkan janji organisasi, misalnya "tidak dipakai untuk sanksi", dan belum ada pemiliknya.

## 2. Tujuan dan bukan tujuan

Tujuan:

- Selama wawancara berjalan, jawaban karyawan dikirim ke AI hanya bila teks yang ia setujui masih berlaku. Setelah selesai, hanya bila lokasi AI yang ia setujui masih lokasi server.
- Karyawan yang diminta setuju ulang tidak kehilangan jawaban, termasuk yang sedang diketik.
- Tiap kalimat di teks persetujuan punya penjaga yang bisa ditunjuk, dan kalimat baru tanpa penjaga menggagalkan CI.

Bukan tujuan: memberi tahu karyawan lewat email bahwa teksnya berganti; layar HR untuk keadaan persetujuan; menarik persetujuan di modul selain Training Needs (RV-3.29); saran AI, verifikasi tindakan, dan Asisten ELGOS (RV-3.26); hash di baris persetujuan (RV-3.12); teks final dan tanda tangan prosedurnya (RV-2.3).

## 3. Rancangan

### 3.1 Dua pertanyaan tentang persetujuan lama

| Pertanyaan | Dipakai untuk | Jawabannya "ya" bila |
| --- | --- | --- |
| Apakah teks yang disetujui masih berlaku? | Wawancara yang sedang berjalan. Karyawannya bisa ditanya lagi | Ada teks yang berlaku untuk jenis itu, dan kodenya sama dengan yang disetujui, atau `textHash` keduanya sama |
| Apakah lokasi AI yang disetujui masih lokasi server ini? | Wawancara yang sudah selesai. Karyawannya tidak bisa ditanya lagi lewat aplikasi | Lokasi server termasuk cakupan kalimat lokasi di teks yang disetujui, atau teks itu masih berlaku |

`textHash` menghitung teks seperti yang dibaca karyawan. Karena itu memasang ulang teks yang sama sebagai versi baru, misalnya draf yang disahkan legal tanpa perubahan, tidak membuat siapa pun ditanya lagi.

Untuk wawancara yang selesai, versi baru di lokasi yang sama tidak menghentikan analisisnya. Yang mengikat tetap teks yang disetujui karyawan itu. Bagian "atau teks itu masih berlaku" di baris kedua menjamin bahwa wawancara yang boleh dilanjutkan juga boleh dianalisis. Tanpa itu keduanya bisa berbeda bila versi baru hanya menambah cakupan pada kalimat lokasi yang sudah ada.

Keduanya menjadi fungsi di `createConsentTextCatalog`, ditambah dua fungsi yang menolak:

```
stillAgreed(kind, code)         -> boolean
requireAgreed(kind, code)       // melempar bila tidak lagi berlaku
agreeAgain(kind, code, sent)    -> { code, textHash }
locationAgreed(code)            -> boolean
```

| Fungsi | Keadaan | Jawaban |
| --- | --- | --- |
| `requireAgreed` | Tidak ada teks yang berlaku | 409 `CONSENT_TEXT_PENDING` "Teks persetujuan untuk wawancara ini belum terbit" |
| `requireAgreed` | Teks yang disetujui tidak berlaku lagi | 409 `CONSENT_VERSION_OUTDATED` "Langkah tadi belum dijalankan, karena teks persetujuan wawancara ini sudah berubah. Baca dan setujui teks yang baru, lalu ulangi." |
| `agreeAgain` | Persetujuan lama masih berlaku | 409 `INVALID_STATE` "Persetujuan Anda masih berlaku" |
| `agreeAgain` | Selain itu | Sama dengan `agree` (spek PR 2 bagian 3.3) |

**Kode lama**, dari sebelum ada katalog, tidak punya `textHash`, jadi wawancara yang berjalan dengan kode itu selalu diminta setuju ulang. Untuk `locationAgreed`, lokasinya diambil dari daftar tetap yang isinya sama dengan tabel di spek PR 2 bagian 9: enam kode teks ketik, semuanya `in-region:ap-southeast-1`. Daftar ini tidak akan bertambah, karena kode lama tidak bisa disetujui lagi. Kode lain dan sesi tanpa kode dianggap tidak cocok.

### 3.2 Wawancara yang sedang berjalan

Satu aturan untuk semua modul: permintaan karyawan yang mengirim jawabannya ke AI atau ke HR memanggil `requireAgreed` lebih dulu. Pemeriksaannya tepat setelah kepemilikan dan status sesi, sebelum ada yang disimpan atau dikirim.

| Modul | Diperiksa |
| --- | --- |
| Training Needs | `…/turns`, `…/summary`, `…/summary/confirm`, `…/complete` oleh karyawannya sendiri, `…/voice/switch`, dan sambungan suara (3.5) |
| Core Competencies, Developmental Needs | `…/turns`, `…/summary`, `…/summary/confirm` |
| Wawancara ulang hasil pelatihan | `…/turns`, termasuk giliran terakhir yang memberi skor |

`…/summary/confirm` ikut diperiksa walau tidak semuanya memanggil AI. Langkah itu mengirim hasilnya ke HR, dan teks persetujuan juga menyebut siapa yang melihat hasilnya.

Tidak diperiksa: membaca sesi, ringkasan, dan transkrip; mengulang wawancara; menarik persetujuan; dan membetulkan jawaban terakhir (`PATCH …/turns/:turnId`), yang hanya mengubah jawaban tersimpan.

Wawancara lama di `/api/dna/sessions` (masa POC) tidak punya jenis persetujuan, jadi aturan yang sama menutupnya dengan `CONSENT_TEXT_PENDING`. Teksnya tidak pernah terbit, jadi wawancara seperti itu sudah tidak bisa dimulai sejak versi teks mulai dicatat (17 Nov). HR masih bisa menutupnya lewat `…/complete` (3.6).

### 3.3 Yang dilihat karyawan

Alurnya sama di keempat layar:

1. Karyawan mengirim jawaban, dan server menolaknya karena teksnya sudah berganti. Layar memuat ulang sesinya, seperti pada setiap penolakan 409 sekarang.
2. Layar menampilkan langkah persetujuan dengan teks yang berlaku.
3. Karyawan menyetujuinya, lalu kembali ke langkah semula. Percakapannya utuh, dan jawaban yang tadi ditolak masih ada di kotak jawaban.

Karyawan yang baru membuka wawancaranya langsung mulai dari butir 2.

**Jawaban sesi.** Bila teksnya tidak berlaku lagi, karyawan yang diwawancarai menerima `step` `consent`, field baru `reconsent: true`, dan `consentText` yang berlaku (atau `null`). Field lain, termasuk percakapan dan hitungan jawabannya, tidak berubah. `voiceConsentText` `null`, karena cara menjawab tidak dipilih ulang. HR dan atasan tetap melihat langkah yang sebenarnya.

**Layar.** `TeksPersetujuan.vue` mendapat prop `reconsent`:

| Keadaan | Yang tampil |
| --- | --- |
| Ada teks yang berlaku | Catatan di atas teksnya: "Teks persetujuan wawancara ini sudah berubah. Jawaban Anda tetap tersimpan. Setujui teks yang baru untuk melanjutkan." |
| Tidak ada | Hanya "Wawancara ini belum bisa dilanjutkan karena teks persetujuannya belum terbit. Jawaban Anda tetap tersimpan. Hubungi HR." |

- Di Core Competencies, Developmental Needs, dan wawancara ulang, tombolnya "Lanjutkan wawancara". Di Training Needs tetap "Lanjut ke wawancara".
- Layar Training Needs memuat ulang sesinya setelah setuju ulang. Sekarang layar itu menyusun sendiri keadaan "baru mulai" dan mengosongkan percakapannya.
- Baris audit Training Needs menulis "persetujuan perlu diperbarui", bukan "persetujuan belum".
- Jawaban yang sedang diketik di Training Needs pindah dari `PercakapanWawancara.vue` ke `IvSessionView.vue`, supaya tidak hilang saat langkahnya berganti. Isinya dikosongkan saat wawancara diulang dan saat karyawan membuka wawancara lain. Ketiga layar lain sudah menyimpannya di tempat yang bertahan.

### 3.4 `POST …/consent` untuk setuju ulang

Rute yang sama dipakai lagi. Yang membedakan adalah status sesinya:

| | Persetujuan pertama | Setuju ulang |
| --- | --- | --- |
| Status sesi | Belum mulai | Sedang berjalan, dan teksnya tidak berlaku lagi (`agreeAgain`) |
| Batas undangan Training Needs | Diperiksa | Tidak. Wawancara yang sudah berjalan boleh diselesaikan |
| Pertanyaan pertama, potret kamus atau persyaratan, baris wawancara ulang | Dibuat | Tidak disentuh |
| `mode` dan `voiceConsentVersion` | Dibaca | Diabaikan |
| Yang disimpan | Kode teks, waktu, dan status berjalan | Kode teks dan waktunya saja |
| Jawaban | Pertanyaan pertama | `question: null` |
| Log audit organisasi | `…interview_consent` dengan `consentVersion` dan `textHash` | Sama, ditambah `replaces`: kode sebelumnya, atau `null` |

Kode lama ditimpa di baris sesinya. Riwayatnya ada di log audit organisasi: satu baris untuk tiap persetujuan, dengan kode, `textHash`, dan waktunya.

Keempat store memakai satu fungsi, `renewConsent(tenantId, id, { from, to })` di `db/renew-consent.js`. Isinya satu `UPDATE` atas `consent_version` dan `consent_at`, dengan syarat sesinya masih berjalan dan kodenya masih `from`. Bila tidak ada baris yang berubah, misalnya karena tab lain lebih dulu setuju, jawabannya 409 `INVALID_STATE` dan layar memuat ulang.

### 3.5 Suara

- `hasVoiceConsent` di `modules/voice/eligibility.js` memakai `stillAgreed('tna-suara', …)`, jadi teks suara yang isinya sama tetap sah. Teks suara yang berganti tetap berakibat sama seperti sejak PR 2: wawancaranya dilanjutkan dengan mengetik. Tidak ada setuju ulang untuk suara.
- Meminta tiket dan menyambung ke gateway juga memeriksa teks utamanya. Bila sudah berganti, jawabannya galat yang sama dengan pemeriksaan kelayakan lain (409 `INVALID_STATE`, kode tutup 4409) dengan pesan "Teks persetujuan wawancara ini sudah berubah. Setujui teks yang baru untuk melanjutkan."
- **Percakapan yang sedang tersambung tidak terputus**, seperti di PR 2. Pemeriksaan berkala tetap tidak melihat teksnya.
- `…/voice/switch` diperiksa sebelum sambungannya dihentikan. Karyawan yang ditolak menyetujui teks utama, lalu kembali ke panel suara dan memilih lagi.

### 3.6 Setelah wawancara selesai

`locationAgreed` diperiksa di setiap tempat yang mengirim jawaban wawancara selesai ke AI:

| Tempat | Bila lokasinya tidak cocok |
| --- | --- |
| Analisis Training Needs (`processJob`), dari permintaan, penyapu, dan `scripts/run-analysis.js` | AI tidak dipanggil. Pekerjaannya gagal permanen dengan kode `CONSENT_LOCATION_CHANGED` |
| Usulan skor Developmental Needs (`score`), dari permintaan dan penyapu | AI tidak dipanggil. `scoring_error` berisi kode yang sama, dan penyapu tidak mengulangnya |
| HR mengulang: `…/analysis/retry` dan `…/assignments/:id/score` | 409 `CONSENT_LOCATION_CHANGED` "Lokasi AI yang disetujui karyawan berbeda dengan lokasi AI server sekarang, jadi jawabannya tidak dikirim ke AI. Hubungi Admin Platform." |
| HR menutup wawancara Training Needs yang masih berjalan: `…/complete` | 409 dengan kode yang sama, sebelum wawancaranya ditutup: "Lokasi AI yang disetujui karyawan berbeda dengan lokasi AI server sekarang. Minta karyawan membuka wawancaranya dan menyetujui teks yang baru, lalu tutup lagi." |

Core Competencies dan wawancara ulang tidak punya pekerjaan setelah selesai. Sintesis Core Competencies memakai ringkasan yang sudah ada, tanpa AI.

Pesan untuk HR tampil di layar Developmental Needs lewat tombol "Nilai ulang" yang sudah ada. Untuk Training Needs, tombol mengulang analisis baru ada di RV-3.22, jadi sampai itu pesannya hanya terlihat lewat API.

### 3.7 Yang tidak bisa disetujui ulang

| Keadaan | Yang terjadi | Jalan keluar |
| --- | --- | --- |
| Karyawan tidak mau menyetujui teks yang baru | Wawancaranya tetap berstatus berjalan. Jawabannya tidak dikirim ke AI atau HR | Training Needs: karyawan menghentikan wawancaranya di "Hasil saya", seperti sekarang. `[⏳ DITERIMA]` Di modul lain belum ada tombolnya, dan wawancara yang tertahan menghalangi penugasan baru. Itu sudah begitu sebelum PR ini, dan dikerjakan di RV-3.29 |
| Server tidak punya teks yang berlaku | Wawancaranya tertutup, dan jawabannya tetap tersimpan | Admin Platform memasang versi yang memuat lokasinya. Jenis yang tertutup tercatat di log saat API menyala (spek PR 2 bagian 3.9) |
| Wawancaranya selesai, tetapi lokasinya tidak cocok | Analisis atau usulan skornya gagal dengan `CONSENT_LOCATION_CHANGED` | Pengaturan lama dipasang lagi untuk sementara dan HR mengulangnya, atau wawancaranya ditugaskan ulang. Langkahnya di panduan operator bagian 5 |

### 3.8 Tabel janji

**Isi dan letak.** `docs/ewi/janji-persetujuan.md`, dibaca orang dan diperiksa test. Ada tiga tabel:

1. **Kalimat teks persetujuan.** Satu baris untuk tiap kalimat, dengan versi teks yang memuatnya dan penjaganya. Teks awal punya 68 kalimat yang berbeda. Contohnya:

   | Kalimat | Teks | Penjaga |
   | --- | --- | --- |
   | Atasan Anda: hanya status selesai atau belum. | cca-karyawan-v1, cca-pimpinan-v1 | T-7 |
   | Menolak atau berhenti tidak berdampak pada penilaian atau status kerja Anda. | cca-karyawan-v1, …, tna-v1 | P-1 |
   | Mohon tidak menuliskan informasi kesehatan, keyakinan, atau data pribadi orang lain. | cca-karyawan-v1, …, tna-v1 | Bukan janji: permintaan kepada karyawan |

2. **Test.** Kode `T-n`, berkas, dan judul test-nya persis seperti di berkas itu.
3. **Kalimat fakta sesi**, yaitu kalimat yang ditampilkan aplikasi di atas teks (spek PR 2 bagian 3.2) dan catatan di 3.3. Bagian yang berubah tiap sesi ditulis `…`. Penjaganya sama: `T-n`, `P-n`, atau bukan janji.

**Cara memecah kalimat.** Tanda tebal dibuang, lalu teks dipecah setelah titik atau tanda tanya yang diikuti spasi dan huruf besar. Judul dan subjudul tidak dihitung. Kalimat lokasi AI dan pernyataan di kotak centang dihitung.

**Yang diperiksa test** (`unit/janji-persetujuan.test.js`):

- Tiap kalimat di tiap berkas teks punya tepat satu baris yang menyebut versinya, dan tiap baris menunjuk kalimat yang memang ada di versi itu.
- Tiap baris punya penjaga. Tiap `T-n` dan `P-n` yang disebut ada, dan yang ada disebut.
- Tiap judul test ada di berkasnya, dan tiap kalimat fakta sesi ada di berkas layarnya.

Test ini membuktikan bahwa pasangannya ada, bukan bahwa test yang ditunjuk cukup membuktikan kalimatnya. Itu dinilai orang saat review PR.

**Versi 2 dan seterusnya** dipasang lewat API. Supaya ikut diperiksa, berkas JSON-nya disimpan dulu di `docs/ewi/teks-persetujuan/<versi>.json` bersama barisnya di tabel janji, lewat PR yang hanya berisi dokumen. Kandidat rilis yang sedang diuji tidak berubah karenanya. Panduan operator mewajibkan hash berkas di repo sama dengan hash yang dipasang. Aplikasi tidak bisa memeriksa ini sendiri.

**Prosedur janji.** Kalimat yang tidak bisa dijaga aplikasi dipasangkan dengan prosedur di `docs/ewi/prosedur-janji-persetujuan.md`: siapa pemiliknya, langkahnya, buktinya, dan status tanda tangannya.

| Kode | Kalimat yang dijaga | Pemilik |
| --- | --- | --- |
| P-1 | Wawancara sukarela, dan menolak atau berhenti tidak berdampak pada penilaian atau status kerja | HR organisasi |
| P-2 | Hasilnya bukan penilaian kinerja, dan tidak dipakai untuk sanksi atau keputusan promosi | HR organisasi |
| P-3 | Tim teknis hanya untuk memperbaiki masalah teknis | Elite Academy |
| P-4 | Menarik persetujuan, meminta salinan, koreksi, atau penghapusan lewat HR | HR organisasi |
| P-5 | Percakapan tidak dipakai untuk melatih model AI | Elite Academy |

`[⚠️ BELUM TERVERIFIKASI]` Pemilik di tabel ini usulan. Pemiliknya dipastikan dan prosedurnya ditandatangani sebelum teks final dipasang (RV-2.3). Lembar bertanda tangan disimpan bersama dokumen legal, bukan di repo.

Kalimat "setiap akses tercatat" tidak ada di teks mana pun. Bila RV-2.8 membawanya kembali, test ini menuntut barisnya.

### 3.9 Flag

**Pengecualian flag** (CLAUDE.md aturan 3), dengan alasan yang sama dengan spek PR 2 bagian 3.10. Flag yang mati membiarkan jawaban karyawan diproses di lokasi yang tidak ia setujui. Persetujuan Andrian adalah syarat gabung. Mengembalikan perilaku lama berarti mengembalikan PR ini.

## 4. Alternatif yang ditimbang

1. **Mengembalikan sesi ke "belum mulai"** saat teksnya berganti, seperti mengulang wawancara. Tidak butuh aturan baru di `POST …/consent`. Ditolak karena jawabannya hilang, dan undangan Training Needs bisa sudah berakhir.
2. **Langkah baru, `step` `reconsent`.** Ditolak karena halaman yang sudah terbuka saat deploy tidak mengenal langkah itu dan menjadi kosong. Dengan `consent`, halaman lama sudah bisa menampilkannya.
3. **Untuk wawancara berjalan pun cukup memeriksa lokasinya.** Lebih jarang bertanya. Ditolak karena versi baru juga bisa mengubah siapa yang melihat hasilnya atau data apa yang dikirim ke AI, dan karyawan itu masih akan menambah jawaban.
4. **Memutus percakapan suara yang tersambung.** Ditolak seperti di PR 2: paling lama satu wawancara, dan memutusnya menghilangkan jawaban yang sedang diucapkan.
5. **Menyimpan persetujuan lama di tabel riwayat.** Log audit organisasi sudah menyimpannya. Bila RV-3.12 menambah hash di baris persetujuan, riwayat bisa ditimbang lagi di sana.
6. **Tabel janji sebagai data (YAML atau di katalog).** Ditolak karena pembacanya HR, legal, dan reviewer. Markdown bisa dibaca langsung, dan test tetap bisa memeriksanya.

## 5. Asumsi

- Teks di balik semua kode lama menyebut Singapura. Sudah dicocokkan dengan riwayat git (spek PR 2 bagian 9).
- `[⚠️ BELUM TERVERIFIKASI]` Lokasi AI tiap server (RV-0.7). Di server Singapura, wawancara selesai dengan kode lama tetap bisa dianalisis. Di server lain, tidak.
- `[⏳ DITERIMA]` Permintaan ke AI yang sedang berjalan saat teksnya berganti diselesaikan. Yang diperiksa permintaan berikutnya.
- `[⏳ DITERIMA]` Mengganti nama model atau penyedia AI tanpa mengganti teksnya tidak terdeteksi, karena cakupan hanya memuat lokasi. Panduan operator bagian 5 tetap mewajibkan menutup wawancara untuk keadaan itu.
- `[⏳ DITERIMA]` HR tidak diberi tahu bahwa sebuah wawancara menunggu setuju ulang. Statusnya tetap "berjalan", dan karyawannya melihat teksnya begitu membuka wawancara.

## 6. Test

Tempat pengujian: katalog lewat fungsinya dengan store di memori, API lewat HTTP di Postgres, layar lewat Playwright dengan API tiruan, dan tabel janji lewat fungsi pemeriksanya.

Test pertama membuktikan temuan dan merah di base PR ini: karyawan menyetujui teks di server Singapura, lalu mengirim jawaban saat server memakai profil global. Jawabannya harus ditolak, tidak tersimpan, dan AI tidak dipanggil.

### 6.1 Unit

- `consent-text-catalog.test.js` (baru), dengan store di memori yang diisi dari berkas teks awal. Versi baru jenis sungguhan tidak bisa dipasang di basis data uji, karena suite lain memakai katalog yang sama:
  - Versi 2 dengan isi yang sama: persetujuan versi 1 masih berlaku, dan `agreeAgain` menolak dengan "masih berlaku".
  - Versi 2 dengan isi berbeda: `requireAgreed` menolak. `agreeAgain` menerima kode versi 2 dan menolak kode versi 1. Lokasi persetujuan versi 1 tetap cocok.
  - Versi 2 yang menambah cakupan server pada kalimat lokasi yang sama: persetujuan versi 1 masih berlaku, dan lokasinya cocok.
  - Tiap kode lama: tidak berlaku lagi, dan lokasinya hanya cocok di server Singapura. Tanpa kode dan kode yang tidak dikenal tidak pernah cocok.
- `janji-persetujuan.test.js` (baru): isi tabel sekarang tidak punya masalah, dan pemeriksanya menemukan masalah pada salinan yang sengaja dirusak (kalimat diubah, baris hilang, penjaga tidak dikenal, judul test salah, kalimat fakta sesi berubah).

### 6.2 Integrasi · `persetujuan-ulang.test.js` (baru)

Server dengan lokasi AI berbeda dirakit dari variabel lingkungan, seperti di `persetujuan-dari-katalog.test.js`.

1. **Tiap rute di 3.2**, satu baris tabel test untuk tiap rute: ditolak 409 `CONSENT_VERSION_OUTDATED`, tidak ada giliran, ringkasan, atau status yang berubah, dan AI tidak dipanggil. Rute yang sama diterima di server Singapura.
2. **Jawaban sesi**: karyawan menerima `step` `consent`, `reconsent`, dan teks server itu beserta percakapannya. HR dan atasan menerima langkah yang sebenarnya.
3. **Setuju ulang** di keempat modul: kode dan waktunya berganti, percakapan dan ringkasannya utuh, log audit memuat `textHash` dan `replaces`, dan langkah semula kembali. Undangan yang sudah berakhir tidak menghalangi. Persetujuan yang masih berlaku, kode yang salah, dan kode yang tidak dikirim ditolak. Dari dua permintaan bersamaan, satu yang diterima.
4. **Kode lama dan sesi tanpa kode** diminta setuju ulang di server Singapura juga.
5. **Tanpa teks yang berlaku** (`BEDROCK_REGION=eu-west-1`): `consentText` `null`, dan semua rute 409 `CONSENT_TEXT_PENDING`.
6. **Setelah selesai**: analisis dan usulan skor tidak memanggil AI dan mencatat `CONSENT_LOCATION_CHANGED`. HR mendapat 409 saat mengulang dan saat menutup wawancara. Semuanya berjalan lagi di server Singapura.
7. **Suara**: tiket dan sambungan ditolak bila teks utamanya berganti, dan percakapan yang tersambung tetap jalan pada pemeriksaan berkala.

Penyapu dan `scripts/run-analysis.js` diuji di `ai-review.test.js`. Test yang sudah ada dan membuat wawancara berjalan langsung di basis data memakai kode teks yang berlaku.

### 6.3 Test baru untuk tabel janji

Lima kalimat belum punya test:

| Kalimat | Test |
| --- | --- |
| "… tidak dipakai untuk sanksi atau keputusan promosi" (Training Needs, Core Competencies) | `dna-career`: bukti di rekomendasi promosi tidak memuat apa pun dari wawancara karyawan itu di kedua modul |
| "ELGOS tidak menyimpan rekaman suara …" | `b19-suara`: suara yang dikirim selama percakapan tidak ada di tabel mana pun |
| "Percakapan disimpan terenkripsi …" (Core Competencies, Developmental Needs) | `cca-wawancara`, `dna-wawancara`: isi kolom giliran di basis data bukan teks aslinya |
| "Wawancara tidak bisa diulang." (wawancara ulang) | `lim-wawancara-ulang`: setelah selesai tidak bisa dimulai lagi |
| "Atasan langsung: status selesai atau belum." (Developmental Needs) | `dna-wawancara`: setelah selesai, jawaban untuk atasan hanya memuat status |

### 6.4 Layar, e2e

1. Keempat layar: catatan, teks yang berlaku, percakapan yang utuh setelah setuju ulang, kode yang dikirim, dan label tombolnya.
2. Jawaban yang ditolak karena teksnya berganti masih ada di kotak jawaban setelah setuju ulang.
3. Tanpa teks yang berlaku: pesannya, tanpa kotak centang dan tombol.
4. Training Needs: ringkasan yang sudah dibuat tampil lagi setelah setuju ulang, dan "Cara menjawab" tidak ditawarkan.

## 7. Daftar perubahan file

Folder test API adalah `apps/api/tests`, folder e2e adalah `apps/web/e2e`.

**Fase 1, API**

- [ ] ubah · `apps/api/src/core/consent-texts/index.js` (3.1)
- [ ] baru · `apps/api/src/db/renew-consent.js`; ubah · `lna-stores.js`, `cca-stores.js`, `dna-interview-stores.js`, `lim-stores.js` di folder yang sama
- [ ] baru · `apps/api/src/modules/interviews/consent-kind.js` (jenis persetujuan sebuah sesi, dipakai juga oleh pemeriksaan suara)
- [ ] ubah · `modules/interviews/index.js`, `modules/cca/interview.js`, `modules/dna/interview.js`, `modules/lim/reinterview.js`, `modules/voice/eligibility.js` (3.2–3.5)
- [ ] ubah · `modules/interviews/analysis.js`, `modules/dna/interview.js`, `apps/api/src/app.js`, `apps/api/scripts/run-analysis.js` (3.6)
- [ ] baru · `unit/consent-text-catalog.test.js`, `integration/persetujuan-ulang.test.js`
- [ ] ubah · test yang membuat wawancara berjalan langsung di basis data atau merakit penganalisisnya sendiri: `ai-review`, `interview-summary`, `asisten`, `tinjauan-hr`, `tna-gaps`, `my-karyawan`, `poc-dna-tna`

**Fase 2, layar**

- [ ] ubah · `components/TeksPersetujuan.vue`, `b6-iv/PersetujuanTna.vue`, `b6-iv/IvSessionView.vue`, `b6-iv/PercakapanWawancara.vue`, `b10-core-competencies/InterviewSession.vue`, `b4-dna/DnaInterviewSession.vue`, `b15-lim/ReinterviewSession.vue`, dan tipe jawaban sesinya
- [ ] ubah · API tiruan dan e2e keempat layar

**Fase 3, tabel janji**

- [ ] baru · `docs/ewi/janji-persetujuan.md`, `docs/ewi/prosedur-janji-persetujuan.md`
- [ ] baru · `unit/janji-persetujuan.test.js` dan pemeriksanya, `apps/api/tests/pemeriksa-janji.js`
- [ ] ubah · test di 6.3

**Fase 4, dokumen**

- [ ] ubah · `docs/ewi/teks-persetujuan.md`: yang dialami karyawan setelah versi baru, baris tabel janji dan berkas di repo sebelum memasang, tabel "Mengganti pengaturan AI server" yang tidak lagi menutup wawancara bila hanya lokasinya berganti, kuerinya, dan analisis yang tertahan
- [ ] ubah · `CONTEXT.md` (setuju ulang, tabel janji, prosedur janji), `docs/adr/0006-katalog-teks-persetujuan.md`
- [ ] ubah · `docs/designs/rv-1-4-persetujuan.md` dan `rv-1-4-pr2-layar-persetujuan.md`: "tabel klaim" menjadi "tabel janji", dan rujukan ke spek ini

## 8. Risiko dan urutan gabung

| Risiko | Penanganan |
| --- | --- |
| Semua karyawan yang wawancaranya sedang berjalan diminta setuju ulang sekali setelah deploy, karena kode lama tidak punya `textHash` | Disengaja. Jawabannya tetap ada |
| Halaman yang sudah terbuka saat deploy menampilkan langkah persetujuan tanpa catatan "teksnya berubah", dan layar Training Needs yang lama mengosongkan percakapan di layar setelah setuju | Datanya di server utuh. Memuat ulang halaman menampilkannya lagi |
| Di server yang bukan Singapura, analisis yang belum selesai dari wawancara dengan kode lama berhenti | Syarat gabung 3 |
| Bentrok dengan PR lain yang mengubah rute giliran (#94), dialog konfirmasi (#97), analisis (#92), modul wawancara (#93), atau test yang disebut di tabel janji | Diuji dengan penggabungan percobaan sebelum PR ini dibuka. Judul test yang berganti menggagalkan test tabel janji, dan barisnya disesuaikan |
| Prosedur janji belum ditandatangani | Teks awal berstatus `draft`. Tanda tangan adalah syarat memasang teks final (RV-2.3) |

## 9. Lanjutan

RV-2.3 (teks final, tanda tangan prosedur, letak arsipnya), RV-2.8 (pencatatan akses), RV-3.12 (hash di baris persetujuan), RV-3.22 (tombol mengulang analisis), RV-3.26 (verifikasi tindakan, saran AI, dan Asisten ELGOS), RV-3.29 (menarik persetujuan di semua modul, layar HR untuk permintaan data), RV-1.25 (panduan UAT).

## 10. Triase review

Diisi setelah review.
