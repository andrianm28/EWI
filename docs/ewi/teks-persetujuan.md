# Teks persetujuan: menulis, memeriksa, dan memasang

Paket RV-1.4. Teks persetujuan wawancara AI disimpan di satu katalog per server dan dipasang Admin Platform lewat API, tanpa build atau deploy. Alasannya di [ADR 0006](../adr/0006-katalog-teks-persetujuan.md), aturan lengkapnya di [spek RV-1.4](../designs/rv-1-4-persetujuan.md).

> **Sekarang baru untuk latihan.** Katalog hanya menerima jenis `uji` (wawancara ketik) dan `uji-suara` (menjawab dengan suara), yang tidak dibaca karyawan. Jenis yang sungguhan masuk bersama perpindahan layar persetujuan ke katalog, di PR berikutnya.

Tiga hal yang berbeda dari mengubah teks biasa:

- Begitu terpasang, teks berlaku untuk **semua organisasi** di server itu.
- Versi yang sudah terbit **tidak bisa diubah atau ditarik**. Teks yang salah diganti dengan versi baru.
- Dev, staging, dan produksi punya katalog masing-masing. Pasang **berkas yang sama** di tiap server.

## 1. Menyiapkan terminal

Butuh terminal bash atau zsh dengan `curl`, `jq`, dan `sha256sum` (di macOS boleh `shasum -a 256`).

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

4. Kembali ke tab ELGOS, buka Console di alat pengembang browser, dan jalankan `copy(sessionStorage.getItem('ewi.token'))`. Ketik sendiri bila browser menolak tempelan. Token sesi Anda sekarang ada di papan klip.
5. Tempel di terminal, lalu tekan Enter. Token tidak tampil di layar. Token ini sama dengan login Anda: jangan disimpan di berkas dan jangan dikirim ke siapa pun.
6. Lihat isi katalog:

   ```bash
   katalog
   ```

   `serverScopes` adalah pengaturan AI server ini, `versions` semua versi yang pernah terbit, dan `kinds` teks yang berlaku untuk tiap jenis. Bila jawabannya `error`, lihat bagian 4.

Ulangi bagian ini untuk tiap server tujuan, dan catat `serverScopes` serta versi terbarunya. Keduanya dipakai di bagian 2.

## 2. Menulis dokumen

Satu versi adalah satu berkas JSON. Mulailah dengan menyalin contoh di `apps/api/tests/fixtures/consent-texts/`: `uji-v1.json` atau `uji-suara-v1.json`.

| Kunci | Isi |
|---|---|
| `kind` | Jenis persetujuan: `uji` atau `uji-suara` |
| `sequence` | Nomor urut versi. Satu lebih besar dari versi terbaru jenis itu di semua server tujuan |
| `legalStatus` | `draft` bila belum diperiksa legal, `final` bila sudah |
| `legalReference` | Nomor atau tanggal dokumen persetujuan legal. Hanya untuk `final` |
| `text.blocks` | Isi teks menurut urutan tampil. `heading`, `subheading`, dan `paragraph` memakai `text`, `list` memakai `items`. Blok `ai_location` tanpa isi, tepat satu, menandai tempat kalimat lokasi AI |
| `text.aiLocations` | Kalimat lokasi AI. Tiap kalimat punya `text` dan `scopes`, yaitu pengaturan server yang membuat kalimat itu benar |
| `text.statement` | Kalimat di samping kotak centang |

Aturan menulis:

- `scopes` harus **sama persis** dengan `serverScopes` server. Untuk `uji` contohnya `in-region:ap-southeast-1` atau `cross-region:global`. Untuk `uji-suara` contohnya `asia-south1`, atau `asia-south1,us-central1` bila ada lokasi cadangan.
- Tulis kalimat lokasi untuk pengaturan semua server tujuan, dan untuk pengaturan lain yang mungkin dipakai nanti. Satu kalimat boleh dipakai beberapa pengaturan.
- Lokasi AI hanya ditulis di `aiLocations`, dan hanya untuk jenis itu sendiri. Teks suara tidak menyebut lokasi wawancara ketik, dan sebaliknya.
- Tebal ditulis `**seperti ini**`. Baris baru, tab, spasi khusus dari Word, dan kurung kurawal ditolak.

## 3. Memeriksa dan memasang

1. **Hitung hash dokumen.** Perintah pertama harus selesai tanpa pesan galat. Bila tidak, berkasnya bukan JSON yang sah dan hash di baris kedua tidak berarti apa-apa.

   ```bash
   jq empty uji-v1.json
   jq -cjS '{kind, text}' uji-v1.json | sha256sum
   ```

   Untuk teks final, kirim berkas dan hash ini ke legal supaya hash-nya tercantum di dokumen persetujuan mereka. Nomor urut, status, dan rujukan legal tidak ikut dihitung, jadi hash tidak berubah saat draf menjadi final.

2. **Periksa di semua server tujuan** sebelum memasang di server mana pun. Langkah ini tidak menyimpan apa pun:

   ```bash
   katalog '?dryRun=1' --data-binary @uji-v1.json
   ```

   Pastikan di tiap server:

   - `server` adalah server yang Anda tuju.
   - `hash` sama dengan hasil langkah 1, dan untuk teks final sama dengan yang tercantum di dokumen legal.
   - `aiLocation` benar untuk `serverScope`. Kalimat inilah yang akan dibaca karyawan di server ini.
   - `replaces` adalah teks yang akan digantikan (`null` bila belum ada).
   - `warnings` kosong, atau setiap isinya memang disengaja.

   Bila suara mati di server itu (`VOICE_PROVIDER=none`), `serverScope`, `aiLocation`, `currentCode`, dan `replaces` untuk `uji-suara` selalu `null`, dan server tidak bisa memeriksa cakupannya. Bandingkan sendiri `texts[].scopes` dengan `VOICE_LOCATION` yang akan dipakai.

3. **Pasang** berkas yang sama dengan kode `confirm` dari hasil periksa di server itu:

   ```bash
   katalog '?confirm=3f0c9a51be72' --data-binary @uji-v1.json
   ```

   `created: true` berarti terpasang, dan `currentCode` adalah kode teks yang sekarang berlaku. Mengulang perintah yang sama aman: jawabannya `created: false`.

4. **Pasang di server lain** dengan berkas yang sama dan kode `confirm` dari server itu. `version`, `legalStatus`, dan `hash` harus sama di semua server.
5. **Arsipkan** berkas JSON dan hash-nya bersama dokumen legal, di luar basis data.

Setiap pemasangan tampil di **Konfigurasi platform › Log audit platform**.

## 4. Bila ditolak

Cari `error.code` di jawabannya. Tidak ada yang tersimpan pada semua keadaan ini.

| `error.code` | Artinya | Tindakan |
|---|---|---|
| `BAD_REQUEST` | Dokumen belum sah | `details` menyebut letak dan sebab setiap masalah. Perbaiki semuanya, lalu periksa lagi |
| `INTERNAL` dengan pesan tentang JSON | Berkasnya bukan JSON yang sah | Jalankan `jq empty` atas berkas itu; pesannya menyebut baris yang salah |
| `INTERNAL` "Terjadi kesalahan" | Server gagal menyimpan | Coba lagi. Bila tetap gagal, periksa log aplikasi |
| `CONSENT_TEXT_SCOPE_MISSING` | Tidak ada kalimat lokasi untuk pengaturan AI server ini | Tambah kalimat lokasi dengan `scopes` yang sama dengan nilai di dalam kurung pada pesannya. Bila nomor ini sudah terpasang di server lain, pakai nomor baru dan pasang juga di sana |
| `CONSENT_TEXT_NOT_NEWER` | Nomor urut sudah dipakai atau terlewati | Untuk teks baru, pakai nomor yang lebih besar dari versi yang disebut di pesannya |
| `CONSENT_TEXT_NOT_CHECKED` | Belum diperiksa di server ini, atau ada yang berubah sejak diperiksa | Ulangi langkah periksa, baca lagi hasilnya, lalu pakai `confirm` yang baru |
| `UNAUTHORIZED`, `SESSION_IDLE`, atau `ROLE_VIEW_CHANGED` | Token tidak berlaku lagi | Masuk lagi dan ulangi langkah 3 sampai 5 di bagian 1 |
| `ROLE_FORBIDDEN` | Akun yang dipakai bukan Admin Platform | Masuk dengan akun Admin Platform |
| `FEATURE_DISABLED` | Konsol platform belum dinyalakan untuk organisasi akun ini | Nyalakan flag `platform.console` dengan perintah di bawah, lalu ulangi |

```bash
curl -sS -X PUT "$ALAMAT/api/admin/flags/platform.console" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"enabled":true}' | jq .
```

## 5. Keadaan khusus

**Sebelum memasang teks final yang pertama.** Dua hal ini dikerjakan pemilik infra server itu:

- Daftar tabel hanya-tambah di skrip hak basis data server sama dengan `AUDIT_TABLES` di `apps/api/src/db/app-role.js`.
- `serverScopes` sesuai kenyataan. Nilainya dibaca dari konfigurasi server. Bila `BEDROCK_MODEL_ID` berupa ARN application inference profile, cakupannya berasal dari isian `BEDROCK_PROFILE_SCOPE`, jadi cocokkan dengan region di `models` pada jawaban perintah ini:

  ```bash
  aws bedrock get-inference-profile --inference-profile-identifier <isi BEDROCK_MODEL_ID> --region <isi BEDROCK_REGION>
  ```

**Draf disahkan legal tanpa perubahan.** Pasang teks yang sama dengan nomor berikutnya, `legalStatus: "final"`, dan `legalReference`. Hash-nya tidak berubah.

**Teks yang terpasang ternyata salah.** Pasang versi baru yang sudah diperbaiki. Bila perbaikannya belum siap, pasang lagi isi versi sebelumnya dengan nomor baru. Hash-nya sama dengan yang dulu disetujui legal.

**Sebelum mengganti pengaturan AI server atau menyalakan suara.** Pasang dulu versi yang memuat kalimat untuk pengaturan barunya, baru ganti pengaturannya. Sesudahnya, `status` tiap jenis yang dipakai harus `active`:

- `active`: ada teks yang berlaku.
- `no_version`: jenis ini belum punya versi.
- `no_matching_location`: versi terbarunya tidak punya kalimat untuk pengaturan server ini, jadi tidak ada teks yang berlaku.
- `channel_off`: suara mati di server ini.

**Basis data dipulihkan dari backup.** Versi yang dipasang setelah backup itu hilang. Periksa berkas arsip satu per satu mulai dari nomor terkecil, **tanpa mengubah nomor atau isinya**:

- `publishedAt` terisi: versinya masih ada, lanjut ke berkas berikutnya.
- `publishedAt` `null`: pasang lagi, baru lanjut ke berkas berikutnya.
- Ditolak `CONSENT_TEXT_SCOPE_MISSING` atau `CONSENT_TEXT_NOT_NEWER`: lewati. Versi itu tidak akan berlaku lagi di server ini, dan buktinya tetap ada di arsip. Versi sesudahnya lalu memberi peringatan `sequence: melompat`, dan itu wajar.

Sesudahnya `status` tiap jenis yang dipakai harus `active`.
