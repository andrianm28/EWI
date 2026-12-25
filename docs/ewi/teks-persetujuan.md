# Teks persetujuan: menulis, memeriksa, dan memasang

Paket RV-1.4. Teks persetujuan wawancara AI disimpan di satu katalog per server dan dipasang Admin Platform lewat API, tanpa build atau deploy. Layar persetujuan menampilkan teks dari katalog ini apa adanya. Alasannya di [ADR 0006](../adr/0006-katalog-teks-persetujuan.md), aturan lengkapnya di spek RV-1.4 untuk [katalognya](../designs/rv-1-4-persetujuan.md), [layarnya](../designs/rv-1-4-pr2-layar-persetujuan.md), dan [setuju ulang](../designs/rv-1-4-pr3-setuju-ulang.md).

| Jenis | Dibaca di |
|---|---|
| `tna` | Wawancara akar masalah Training Needs |
| `tna-dampak` | Wawancara Training Needs yang diulang setelah tindakan perbaikan selesai (ukur dampak) |
| `tna-suara` | Pilihan "Suara" di kedua wawancara di atas. Disetujui terpisah, di samping teks utamanya |
| `cca-pimpinan`, `cca-karyawan` | Wawancara Core Competencies, untuk pimpinan dan untuk karyawan |
| `dna-validasi`, `dna-posisi` | Wawancara Developmental Needs, untuk atasan yang memeriksa kamus jabatan dan untuk karyawan |
| `lim` | Wawancara ulang hasil pelatihan (Learning Impact Measurement) |
| `uji`, `uji-suara` | Tidak ditampilkan ke karyawan. Untuk berlatih memasang teks |

Versi 1 semua jenis, kecuali kedua jenis latihan, terpasang sendiri lewat migrasi basis data. Statusnya `draft`: disusun tim produk dan menunggu legal, tetapi sudah berlaku dan disetujui karyawan. Versi 1 ini tidak ada di log audit platform, karena log itu mencatat tindakan akun Admin Platform. Waktu terpasangnya ada di `publishedAt` pada daftar katalog.

Empat hal yang berbeda dari mengubah teks biasa:

- Begitu terpasang, teks berlaku untuk **semua organisasi** di server itu.
- Versi yang sudah terbit **tidak bisa diubah atau ditarik**. Teks yang salah diganti dengan versi baru.
- Dev, staging, dan produksi punya katalog masing-masing. Pasang **berkas yang sama** di tiap server.
- Bila isinya berubah, **karyawan yang sedang menjalani wawancara jenis itu diminta setuju ulang** sebelum meneruskan. Jawabannya tetap ada (akhir bagian 3).

## 1. Menyiapkan terminal

Kerjakan bagian ini untuk tiap server tujuan, masing-masing di jendela terminal sendiri, dan biarkan semua jendelanya terbuka. Alamat dan token hanya berlaku di jendela itu. Terminalnya bash atau zsh dengan `curl`, `jq`, dan `sha256sum` (di macOS boleh `shasum -a 256`).

1. Tempel dua baris ini. Ganti alamatnya dengan server tujuan, tanpa garis miring di akhir:

   ```bash
   ALAMAT=https://alamat-elgos
   katalog() { curl -sS "$ALAMAT/api/platform/consent-texts${1:-}" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' "${@:2}" | jq .; }
   ```

2. Di browser, masuk ke ELGOS di server yang sama sebagai Admin Platform.
3. Ketik perintah ini di terminal dan tekan Enter. Terminal lalu menunggu token:

   ```bash
   read -rs TOKEN
   ```

4. Di tab tempat Anda masuk, buka Console di alat pengembang browser dan jalankan `copy(sessionStorage.getItem('ewi.token'))`. Ketik sendiri bila browser menolak tempelan. Token sesi Anda sekarang ada di papan klip. Token hanya ada di tab itu; link masuk dari email membuka tab baru.
5. Tempel di terminal, lalu tekan Enter. Token tidak tampil di layar. Token ini sama dengan login Anda: jangan disimpan di berkas dan jangan dikirim ke siapa pun.
6. Lihat isi katalog:

   ```bash
   katalog
   ```

   `serverScopes` adalah pengaturan AI server ini, `versions` semua versi yang pernah terbit, dan `kinds` teks yang berlaku untuk tiap jenis. Catat `serverScopes` dan nomor versi terbaru; keduanya dipakai di bagian 2. Bila jawabannya `error`, lihat bagian 4.

## 2. Menulis dokumen

Satu versi adalah satu berkas JSON. Mulailah dari salinan versi terakhir jenis itu:

- Versi 1 ada di `apps/api/migrations/20261225010410-consent-text-drafts/`, misalnya `tna-v1.json`. Salin ke luar folder itu. Berkas aslinya bagian dari migrasi dan tidak boleh diubah.
- Versi 2 dan seterusnya ada di [`docs/ewi/teks-persetujuan/`](teks-persetujuan/README.md).
- Untuk berlatih, pakai `uji-v1.json` atau `uji-suara-v1.json` di `apps/api/tests/fixtures/consent-texts/`.

| Kunci | Isi |
|---|---|
| `kind` | Jenis persetujuan, dari tabel di awal dokumen ini |
| `sequence` | Nomor urut versi. Satu lebih besar dari nomor terbesar jenis itu di antara semua server tujuan |
| `legalStatus` | `draft` bila belum diperiksa legal, `final` bila sudah |
| `legalReference` | Nomor atau tanggal dokumen persetujuan legal. Hanya untuk `final` |
| `text.blocks` | Isi teks menurut urutan tampil. `heading`, `subheading`, dan `paragraph` memakai `text`, `list` memakai `items`. Blok `ai_location` tanpa isi, tepat satu, menandai tempat kalimat lokasi AI |
| `text.aiLocations` | Kalimat lokasi AI. Tiap kalimat punya `text` dan `scopes`, yaitu pengaturan server yang membuat kalimat itu benar |
| `text.statement` | Kalimat di samping kotak centang |

Aturan untuk isinya:

- **Teksnya harus benar di semua organisasi**, apa pun modul dan flag yang menyala di sana. Yang dijanjikan ke karyawan harus selalu tersedia. Yang ditulis untuk HR, atasan, dan pihak lain adalah batas paling banyak yang bisa mereka lihat.
- **Tiap kalimat yang baru atau berubah butuh penjaga** di [tabel janji](janji-persetujuan.md): test, atau prosedur bila yang menepatinya orang. Tim produk mencocokkannya dengan aplikasi (siapa melihat apa, data apa yang dikirim ke AI, dan di mana data itu disimpan) sebelum teksnya dikirim ke legal, supaya kalimat yang ternyata tidak bisa ditepati masih bisa diubah.
- **Perubahan tentang siapa yang melihat hasilnya, atau untuk apa hasilnya dipakai,** hanya berlaku untuk wawancara yang menyetujui versi baru. Hasil wawancara dengan teks lama tetap mengikuti teks lama, dan tim produk memastikan aplikasinya begitu.
- **Yang berbeda tiap wawancara tidak ditulis di teks.** Topik, jabatan, jumlah pertanyaan, dan lama wawancara ditampilkan aplikasi sendiri di atas teks.

Aturan untuk kalimat lokasi AI:

- `scopes` harus **sama persis** dengan `serverScopes` server. Untuk wawancara ketik nilainya `serverScopes.text`, untuk `tna-suara` dan `uji-suara` nilainya `serverScopes.voice`. Keduanya dihitung dari pengaturan server, juga bila `AI_PROVIDER=stub`:

  | Pengaturan | Cakupannya |
  |---|---|
  | `BEDROCK_MODEL_ID` berawalan profil lintas region, misalnya `global.` atau `apac.`, juga bila awalannya di dalam ARN (`…:inference-profile/global.…`) | `cross-region:` ditambah awalannya, misalnya `cross-region:global`, apa pun isi `BEDROCK_REGION` |
  | `BEDROCK_MODEL_ID` tanpa awalan seperti itu, atau kosong | `in-region:` ditambah isi `BEDROCK_REGION`. Bila `BEDROCK_REGION` kosong, `in-region:ap-southeast-1` |
  | `BEDROCK_MODEL_ID` berupa ARN application inference profile | Menurut `BEDROCK_PROFILE_SCOPE`: `global` dan `apac` seperti baris pertama, `in-region` seperti baris kedua |
  | `VOICE_LOCATION` | Isinya tanpa spasi. Bila kosong, `asia-south1,us-central1`. Urutannya berarti: yang pertama lokasi utama, yang kedua cadangan |

- Arti lokasi yang sering dipakai: `ap-southeast-1` Singapura, `ap-southeast-3` Jakarta, `apac` pusat data di Asia Pasifik, `global` pusat data di berbagai negara, `asia-south1` Mumbai di India, dan `us-central1` Amerika Serikat.
- Tulis kalimat lokasi untuk pengaturan semua server tujuan, dan untuk pengaturan lain yang mungkin dipakai nanti. Satu kalimat boleh dipakai beberapa pengaturan. Versi 1 memuat keempat pengaturan wawancara ketik di atas (Singapura, Jakarta, Asia Pasifik, global), dan keempat susunan Mumbai dan Amerika Serikat untuk suara. Bawa semuanya ke versi berikutnya.
- Lokasi AI hanya ditulis di `aiLocations`, dan hanya untuk jenis itu sendiri. Teks suara tidak menyebut lokasi wawancara ketik, dan sebaliknya.

Tebal ditulis `**seperti ini**`. Baris baru, tab, spasi khusus dari Word, dan kurung kurawal ditolak.

## 3. Memeriksa dan memasang

Contoh di bawah memakai berkas latihan `uji-v1.json`. Ganti dengan nama berkas Anda, misalnya `tna-v2.json`.

1. **Hitung hash dokumen.** Perintah pertama harus selesai tanpa pesan galat. Bila tidak, berkasnya bukan JSON yang sah dan hash di baris kedua tidak berarti apa-apa.

   ```bash
   jq empty uji-v1.json
   jq -cjS '{kind, text}' uji-v1.json | sha256sum
   ```

   Nomor urut, status, dan rujukan legal tidak ikut dihitung, jadi hash tidak berubah saat draf menjadi final.

2. **Periksa di semua server tujuan** sebelum memasang di server mana pun. Langkah ini tidak menyimpan apa pun:

   ```bash
   katalog '?dryRun=1' --data-binary @uji-v1.json
   ```

   Pastikan di tiap server:

   - `server` adalah server yang Anda tuju.
   - `version`, `legalStatus`, dan `legalReference` benar. Ketiganya tidak ikut di-hash, dan tidak bisa diubah setelah terpasang.
   - `hash` sama dengan hasil langkah 1.
   - `aiLocation` benar untuk `serverScope`. Kalimat inilah yang akan dibaca karyawan di server ini.
   - `replaces` adalah teks yang akan digantikan (`null` bila belum ada).
   - `warnings` kosong, atau setiap isinya memang disengaja. Tiga yang wajar:
     - `sequence: melompat` di server yang nomor terbarunya tertinggal dari server lain.
     - `legalStatus: … sudah final` selama dokumennya masih menunggu legal.
     - `cakupan … belum ada di daftar tempat` untuk lokasi yang belum dikenal aplikasi. Pastikan sendiri bahwa kalimatnya menyebut tempat yang benar.

   Bila `publishedAt` terisi dan `confirm` tidak ada, versi ini sudah terpasang di server itu.

   Bila suara mati di server itu (`VOICE_PROVIDER=none`), `serverScope`, `aiLocation`, `currentCode`, dan `replaces` untuk `tna-suara` dan `uji-suara` selalu `null`, dan server tidak bisa memeriksa cakupannya. Bandingkan sendiri `texts[].scopes` dengan `VOICE_LOCATION` yang akan dipakai.

3. **Untuk teks final, minta pengesahan legal** setelah dokumennya lolos periksa sebagai `draft` di semua server. Kirim berkas dan hash-nya, supaya hash itu tercantum di dokumen persetujuan mereka. Setelah disahkan, ganti `legalStatus` menjadi `final`, isi `legalReference`, dan ulangi langkah 1 dan 2. Hash-nya harus sama dengan yang tercantum di dokumen legal. Untuk teks final yang pertama di sebuah server, selesaikan juga daftar di awal bagian 5.
4. **Simpan berkasnya di repo** lewat PR, sebagai `docs/ewi/teks-persetujuan/<versi>.json`, misalnya `tna-v2.json`. PR itu juga menambah baris untuk kalimat baru di tabel janji, dan `npm test` gagal bila ada yang terlewat. Teks latihan tidak perlu disimpan.

   Bila teksnya harus segera diganti, langkah 5 boleh lebih dulu dan PR-nya menyusul di hari yang sama.
5. **Pasang** di tiap server dari berkas di repo itu, dengan kode `confirm` dari hasil periksa di server tersebut:

   ```bash
   katalog '?confirm=3f0c9a51be72' --data-binary @uji-v1.json
   ```

   `created: true` berarti terpasang, dan `currentCode` adalah kode teks yang sekarang berlaku. Mengulang perintah yang sama aman: jawabannya `created: false`. `version`, `legalStatus`, dan `hash` harus sama di semua server.

6. **Catat** versi, hash, server, tanggal, dan rujukan legalnya di [README folder itu](teks-persetujuan/README.md). Tanpa catatan ini, tidak ada yang tahu versi mana yang harus dipasang kembali setelah basis data dipulihkan dari backup.

Setiap pemasangan tampil di **Konfigurasi platform › Log audit platform**.

Yang dialami karyawan setelah versi baru terpasang:

- **Belum setuju:** membaca teks yang baru. Bila teks lama sedang terbuka, tombol mulai menolak, teks baru tampil, dan kotak centangnya kosong lagi.
- **Sudah setuju, dan wawancaranya masih berjalan:** diminta menyetujui teks yang baru sebelum jawaban berikutnya dikirim, lalu meneruskan dari langkah semula. Jawabannya tetap ada, termasuk yang sedang diketik. Bila isi teksnya sama persis, misalnya draf yang disahkan legal tanpa perubahan, ia tidak ditanya lagi.
- **Sudah selesai:** tidak ada yang berubah. Hasilnya diproses menurut teks yang ia setujui.
- **Sedang menjawab dengan suara:** percakapan yang tersambung tidak terputus. Sesudah itu, bila yang dipasang teks utamanya (`tna` atau `tna-dampak`), ia diminta setuju ulang. Bila yang dipasang `tna-suara`, wawancaranya dilanjutkan dengan mengetik.

HR juga tidak bisa menutup wawancara Training Needs yang masih berjalan sebelum karyawannya menyetujui teks yang baru, karena menutupnya mengirim jawabannya ke AI.

## 4. Bila ditolak

Cari `error.code` di jawabannya. Tidak ada yang tersimpan pada semua keadaan ini. Memperbaiki isi teks mengubah hash-nya, jadi teks yang sudah disahkan legal harus disahkan lagi.

| `error.code` | Artinya | Tindakan |
|---|---|---|
| `BAD_REQUEST` | Dokumen belum sah | `details` menyebut letak dan sebab setiap masalah. Nomor letaknya mulai dari 0: `text.blocks[3]` adalah blok keempat. Perbaiki semuanya, lalu periksa lagi |
| `INTERNAL` dengan pesan tentang JSON | Berkasnya bukan JSON yang sah | Jalankan `jq empty` atas berkas itu; pesannya menyebut baris yang salah |
| `INTERNAL` "Terjadi kesalahan" | Server gagal menyimpan | Coba lagi. Bila tetap gagal, periksa log aplikasi |
| `CONSENT_TEXT_SCOPE_MISSING` | Tidak ada kalimat lokasi untuk pengaturan AI server ini | Tambah kalimat lokasi dengan `scopes` yang sama dengan nilai di dalam kurung pada pesannya. Bila nomor ini sudah terpasang di server lain, pakai nomor baru dan pasang juga di sana |
| `CONSENT_TEXT_NOT_NEWER` | Nomor urut sudah dipakai atau terlewati | Untuk teks baru, pakai nomor yang lebih besar dari versi yang disebut di pesannya, dan nomor yang sama di semua server |
| `CONSENT_TEXT_NOT_CHECKED` | Belum diperiksa di server ini, atau ada yang berubah sejak diperiksa | Ulangi langkah periksa, baca lagi hasilnya, lalu pakai `confirm` yang baru |
| `UNAUTHORIZED`, `SESSION_IDLE`, atau `ROLE_VIEW_CHANGED` | Token tidak berlaku lagi | Masuk lagi dan ulangi langkah 3 sampai 5 di bagian 1 |
| `ROLE_FORBIDDEN` | Akun yang dipakai bukan Admin Platform | Masuk dengan akun Admin Platform |
| `FEATURE_DISABLED` | Konsol platform belum dinyalakan untuk organisasi akun ini | Nyalakan flag `platform.console` dengan perintah di bawah, lalu ulangi |
| `NOT_FOUND` | Rilis di server itu belum punya katalog teks | Tunggu sampai rilisnya terpasang |
| Tidak ada; yang tampil `jq: parse error` atau pesan `curl` | Jawabannya bukan dari API: alamatnya salah atau servernya sedang tidak melayani | Periksa isi `ALAMAT`, dan pastikan ELGOS di alamat itu terbuka di browser |

```bash
curl -sS -X PUT "$ALAMAT/api/admin/flags/platform.console" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"enabled":true}' | jq .
```

## 5. Keadaan khusus

**Sebelum teks final yang pertama di sebuah server:**

- Prosedur 3 dan 5 di [prosedur janji](prosedur-janji-persetujuan.md) sudah ditandatangani Elite Academy. Legal menetapkan tempat menyimpan lembarnya, bersama dokumen pengesahan teks yang memuat hash-nya.
- Pemilik infra server itu memastikan daftar tabel hanya-tambah di skrip hak basis data server sama dengan `AUDIT_TABLES` di `apps/api/src/db/app-role.js`.
- Pemilik infra memastikan `serverScopes` sesuai kenyataan. Nilainya dibaca dari konfigurasi server. Bila `BEDROCK_MODEL_ID` berupa ARN application inference profile, cakupannya berasal dari isian `BEDROCK_PROFILE_SCOPE`, jadi cocokkan dengan region di `models` pada jawaban perintah ini:

  ```bash
  aws bedrock get-inference-profile --inference-profile-identifier <isi BEDROCK_MODEL_ID> --region <isi BEDROCK_REGION>
  ```

**Draf yang sudah terpasang disahkan legal tanpa perubahan.** Pasang teks yang sama dengan nomor berikutnya, `legalStatus: "final"`, dan `legalReference`. Hash-nya tidak berubah, jadi tidak ada karyawan yang diminta setuju ulang.

**Teks yang terpasang ternyata salah.** Pasang versi baru yang sudah diperbaiki. Bila perbaikannya belum siap, pasang lagi isi versi sebelumnya dengan nomor baru. Hash-nya sama dengan yang dulu disetujui legal.

**Sebelum merilis perubahan aplikasi yang membuat sebuah kalimat tidak benar lagi**, misalnya data baru yang dikirim ke AI atau peran lain yang bisa melihat hasilnya. Pasang versi yang sudah disesuaikan lebih dulu.

**Sebelum menyalakan wawancara untuk karyawan sungguhan di sebuah organisasi.** HR organisasi itu sudah menandatangani prosedur janji 1, 2, dan 4. Bila Training Needs dipakai, flag `learner.home` juga menyala di sana, karena karyawan menarik persetujuannya di halaman itu.

**Sebelum menyalakan suara untuk organisasi sungguhan** (flag `voice.realtime`). Versi terbaru `tna-suara` di server itu harus berstatus `final`, dan DPIA serta DPA sudah memuat transfer ke Amerika Serikat ([ADR 0005](../adr/0005-lokasi-cadangan-gemini-live.md)). Aplikasi tidak memeriksa ini. Versi 1 berstatus `draft`, jadi suara hanya untuk demo dan organisasi uji.

### Menutup dan membuka wawancara

Hanya untuk dua keadaan: nama model atau penyedia AI berganti, dan basis data dipulihkan dari backup. Memasang teks baru dan mengganti lokasi AI tidak membutuhkannya.

Perintah ini menutup semua wawancara AI di semua organisasi untuk sementara. Modul Training Needs ikut tertutup seluruhnya. Kerjakan di terminal dari bagian 1, sebagai Admin Platform.

1. Siapkan perintahnya, lalu lihat fitur yang sudah dimatikan sebelumnya:

   ```bash
   saklar() { for KUNCI in "${@:2}"; do curl -sS -X PUT "$ALAMAT/api/admin/kill-switches/$KUNCI" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d "{\"active\":$1,\"reason\":\"Menyesuaikan teks persetujuan\"}" | jq -c .; done; }
   curl -sS "$ALAMAT/api/admin/flags" -H "Authorization: Bearer $TOKEN" | jq -r '.data[] | select(.killSwitch) | .key'
   ```

   Catat hasilnya. Bila salah satu kunci di langkah 2 ada di sana, fitur itu dimatikan untuk alasan lain. Hapus kuncinya dari perintah tutup dan perintah buka, supaya tidak ikut menyala nanti.
2. Tutup. Tiap baris jawabannya harus memuat `"active":true`:

   ```bash
   saklar true module.tna cca.interview dna.interview lim.reinterview
   ```

3. Buka lagi, hanya bila prosedurnya sudah menyuruh. Tiap baris jawabannya harus memuat `"active":false`:

   ```bash
   saklar false module.tna cca.interview dna.interview lim.reinterview
   ```

### Mengganti lokasi AI server

Berlaku untuk `BEDROCK_REGION`, `BEDROCK_MODEL_ID`, `BEDROCK_PROFILE_SCOPE`, dan `VOICE_LOCATION`. Bila nama model atau penyedianya juga berganti, pakai prosedur sesudah ini.

Pengaturan dan basis data staging dan produksi dipegang pemilik infra, sedangkan katalog dipegang Admin Platform, jadi keduanya mengerjakan ini bersama. Kerjakan di luar jam kerja. Wawancaranya tidak perlu ditutup, dan yang sedang berjalan tidak perlu ditunggu selesai.

Tentukan dulu cakupan barunya dari tabel di bagian 2, lalu bandingkan dengan `serverScopes` sekarang:

| Yang berubah | Akibatnya untuk karyawan yang sudah setuju | Yang dikerjakan |
|---|---|---|
| Tidak ada, misalnya model Claude lain di region yang sama | Tidak ada | Langkah 2 |
| Hanya `serverScopes.voice` | Wawancara suaranya dilanjutkan dengan mengetik | Langkah 1 sampai 3 |
| `serverScopes.text` | Bila wawancaranya masih berjalan, ia diminta setuju ulang sebelum meneruskan. Bila sudah selesai tetapi hasilnya belum selesai diproses AI, hasil itu tertahan sampai ia setuju ulang. Jawabannya tetap ada | Semua langkah |

1. **Siapkan teksnya** (Admin Platform). Versi terbaru tiap jenis yang terkena harus punya kalimat untuk cakupan baru itu. Lihat `versions[].texts[].scopes` di daftar katalog. Bila belum ada, pasang versi yang memuatnya. Untuk lokasi suara yang baru, cara ini juga cukup, tanpa mengubah kode.
2. **Ganti pengaturannya, lalu nyalakan ulang API** (pemilik infra). Pengaturan baru dibaca saat API menyala.
3. **Periksa** dengan `katalog` (Admin Platform). `serverScopes` harus sama dengan cakupan yang ditentukan di awal. Bila masih yang lama, API-nya belum memakai pengaturan baru, dan `status` masih menilai lokasi yang lama. Setelah itu lihat `status` tiap jenis yang dipakai:

   | `status` | Artinya | Tindakan |
   |---|---|---|
   | `active` | Ada teks yang berlaku | Tidak ada |
   | `no_version` | Jenis ini belum punya versi, jadi wawancaranya tertutup | Pasang versinya |
   | `no_matching_location` | Versi terbarunya tidak punya kalimat untuk pengaturan server ini, jadi wawancaranya tertutup | Pasang versi yang memuatnya, atau kembalikan pengaturan lama |
   | `channel_off` | Suara mati di server ini | Tidak ada, bila memang disengaja |

   Untuk `tna-suara`, yang tertutup hanya pilihan Suara. Wawancaranya tetap bisa dijawab dengan mengetik. Jenis yang tertutup juga tercatat di log API saat menyala, dengan awalan `Teks persetujuan <jenis>:`.
4. **Hitung hasil yang belum selesai, lalu beri tahu HR organisasinya** (pemilik infra). Kueri ini hanya membaca:

   ```sql
   SELECT o.name AS organisasi, w.jenis, count(*) AS jumlah,
          count(*) FILTER (WHERE w.galat = 'CONSENT_LOCATION_CHANGED') AS tertahan
     FROM (
       SELECT tenant_id, 'Analisis Training Needs' AS jenis, last_error AS galat
         FROM ewi.lna_analysis_jobs WHERE status <> 'done' AND last_error IS DISTINCT FROM 'CONSENT_WITHDRAWN'
       UNION ALL
       SELECT tenant_id, 'Usulan skor Developmental Needs', scoring_error
         FROM ewi.dna_assignments WHERE tier = 'employee' AND status = 'completed' AND scored_at IS NULL
     ) w
     JOIN ewi.tenants o ON o.id = w.tenant_id
    GROUP BY 1, 2 ORDER BY 1, 2;
   ```

   `jumlah` adalah semua hasil yang belum selesai diproses AI. Setelah lokasinya berganti, hampir semuanya menunggu karyawannya setuju ulang, juga yang dulu gagal karena sebab lain. `tertahan` hanya bagian yang sudah diperiksa lagi oleh aplikasi.

   HR meminta karyawannya membuka wawancaranya dan menyetujui teks yang baru. Hasilnya lalu diproses sendiri. Untuk Developmental Needs, nama karyawannya ada di daftar **Belum dinilai AI** di halaman **Wawancara AI · Developmental Needs**. Untuk Training Needs daftarnya belum ada di layar (paket RV-3.22), jadi tim produk membantu HR membacanya dari `GET /api/tna/sessions`, di baris dengan `analysisStatus` `failed`.

Jangan mengembalikan pengaturan lama hanya supaya hasil yang tertahan selesai. Karyawan yang sudah menyetujui teks untuk lokasi baru akan diminta setuju lagi, dan sekali lagi saat lokasinya diganti kembali.

### Mengganti nama model atau penyedia AI

Berlaku bila model wawancara ketik bukan lagi Claude lewat Amazon Web Services, atau penyedia suara bukan lagi Google Gemini Live. Teksnya menyebut nama itu, sedangkan `scopes` hanya memuat lokasi, jadi aplikasi tidak tahu bahwa namanya berganti. Karena itu wawancaranya ditutup sebentar:

1. **Siapkan teksnya** (Admin Platform): versi yang menyebut nama barunya, untuk semua jenis yang terkena, sampai langkah 4 di bagian 3. Jangan dipasang dulu.
2. **Selesaikan hasil yang belum diproses** (pemilik infra dan HR). Hasil itu berasal dari karyawan yang menyetujui nama lama. Jalankan kueri di atas, tunggu yang masih diproses, dan minta HR mengulang yang gagal. Yang tersisa hanya boleh yang menunggu karyawannya setuju ulang: angka `tertahan`, dan yang saat diulang HR ditolak dengan pesan "menunggu persetujuan karyawannya". Langkah ini tidak perlu untuk penyedia suara.
3. **Tutup wawancaranya** (Admin Platform), tunggu beberapa menit, lalu ulangi kuerinya (pemilik infra). Bila ada hasil lain yang belum selesai, buka lagi, lalu ulangi dari langkah 2.
4. **Pasang teksnya** (Admin Platform), lalu **ganti pengaturannya dan nyalakan ulang API** (pemilik infra).
5. **Periksa** seperti langkah 3 di atas, lalu **buka lagi wawancaranya** (Admin Platform). Karyawan yang wawancaranya masih berjalan diminta menyetujui teks yang baru.

Bila lokasinya ikut berganti, minta tim produk memeriksa hasil yang tertahan sebelum langkah 4. Hasil dari karyawan yang dulu menyetujui lokasi itu langsung diproses begitu lokasinya cocok, padahal nama modelnya berbeda dari yang ia setujui.

### Memulihkan basis data dari backup

Versi teks yang dipasang setelah backup itu hilang, dan versi sebelumnya berlaku lagi tanpa pesan apa pun. Karena itu pemilik infra memanggil Admin Platform sebelum aplikasinya dibuka lagi, dan Admin Platform mengerjakan ini begitu aplikasinya menyala:

1. **Tutup wawancaranya**, supaya tidak ada yang menyetujui teks lama. Kill switch yang dinyalakan setelah backup itu juga ikut hilang; nyalakan lagi menurut catatan insidennya.
2. **Kembalikan versi yang hilang.** Versi 1 dari migrasi tidak perlu dipasang ulang. Untuk versi lain, ambil berkas yang menurut [catatan pemasangan](teks-persetujuan/README.md) pernah terpasang di server ini, lalu periksa satu per satu mulai dari nomor terkecil, **tanpa mengubah nomor atau isinya**:
   - `publishedAt` terisi: versinya masih ada, lanjut ke berkas berikutnya.
   - `publishedAt` `null`: pasang lagi, baru lanjut ke berkas berikutnya.
   - Ditolak `CONSENT_TEXT_SCOPE_MISSING` atau `CONSENT_TEXT_NOT_NEWER`: lewati. Versi itu tidak akan berlaku lagi di server ini, dan berkasnya tetap ada di repo. Versi sesudahnya lalu memberi peringatan `sequence: melompat`, dan itu wajar.
3. **Bandingkan** `versions` di jawaban `katalog` dengan catatan pemasangannya. Setiap versi yang tidak dilewati harus ada, dengan `version`, `legalStatus`, dan `hash` yang sama, dan `currentCode` tiap jenis harus menunjuk versi terbarunya. `status` `active` saja tidak cukup, karena versi lama juga `active`.
4. **Buka lagi wawancaranya.**

Bila `katalog` menjawab `INTERNAL`, backup itu berasal dari sebelum rilis yang membawa katalog teks. Minta pemilik infra memasang ulang rilis yang sama, supaya migrasinya dijalankan, lalu lanjutkan dari langkah 2. Wawancaranya tetap tertutup selama itu.

## 6. Kode teks dari sebelum ada katalog

Kode ini masih ada di wawancara dan log audit lama. Teksnya tidak ada di katalog dan tidak bisa disetujui lagi.

| Kode lama | Jenis sekarang | Lokasi AI di teksnya |
|---|---|---|
| `tna-consent-id-v1.0`, `tna-consent-id-v1.1` | `tna`, atau `tna-dampak` untuk ukur dampak | Singapura |
| `cca-consent-id-v1.0` | `cca-pimpinan` atau `cca-karyawan` | Singapura |
| `dna-validasi-consent-id-v1.0`, `dna-posisi-consent-id-v1.0` | `dna-validasi`, `dna-posisi` | Singapura |
| `lim-consent-id-v1.0` | `lim` | Singapura |
| `tna-voice-consent-id-v0.3` | `tna-suara` | Mumbai, atau Amerika Serikat bila Mumbai tidak tersedia |

Karyawan yang wawancaranya masih berjalan dengan kode ini diminta menyetujui teks yang sekarang, satu kali. Untuk wawancara yang sudah selesai, hasil yang belum diproses tetap diproses di server yang lokasi AI-nya Singapura, dan tertahan di server lain sampai karyawannya setuju ulang.
