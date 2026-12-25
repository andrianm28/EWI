# Teks persetujuan: menulis, memeriksa, dan memasang

Paket RV-1.4. Teks persetujuan wawancara AI disimpan di satu katalog per server dan dipasang Admin Platform lewat API, tanpa build atau deploy. Alasannya di [ADR 0006](../adr/0006-katalog-teks-persetujuan.md), aturan lengkapnya di [spek RV-1.4](../designs/rv-1-4-persetujuan.md).

> **Sekarang baru untuk latihan.** Katalog hanya menerima jenis `uji` (wawancara ketik) dan `uji-suara` (menjawab dengan suara), yang tidak dibaca karyawan. Jenis yang sungguhan masuk bersama perpindahan layar persetujuan ke katalog, di PR berikutnya.

Tiga hal yang berbeda dari mengubah teks biasa:

- Begitu terpasang, teks berlaku untuk **semua organisasi** di server itu.
- Versi yang sudah terbit **tidak bisa diubah atau ditarik**. Teks yang salah diganti dengan versi baru.
- Dev, staging, dan produksi punya katalog masing-masing. Pasang **berkas yang sama** di tiap server.

## 1. Menulis dokumen

Satu versi adalah satu berkas JSON. Mulailah dengan menyalin contoh di `apps/api/tests/fixtures/consent-texts/`: `uji-v1.json` atau `uji-suara-v1.json`.

| Kunci | Isi |
|---|---|
| `kind` | Jenis persetujuan: `uji` atau `uji-suara` |
| `sequence` | Nomor urut versi. Satu lebih besar dari versi terbaru jenis itu di semua server tujuan (langkah 2.4) |
| `legalStatus` | `draft` bila belum diperiksa legal, `final` bila sudah |
| `legalReference` | Nomor atau tanggal dokumen persetujuan legal. Hanya untuk `final` |
| `text.blocks` | Isi teks menurut urutan tampil. `heading`, `subheading`, dan `paragraph` memakai `text`, `list` memakai `items`. Blok `ai_location` tanpa isi, tepat satu, menandai tempat kalimat lokasi AI |
| `text.aiLocations` | Kalimat lokasi AI. Tiap kalimat punya `text` dan `scopes`, yaitu pengaturan server yang membuat kalimat itu benar |
| `text.statement` | Kalimat di samping kotak centang |

Aturan menulis:

- `scopes` harus **sama persis** dengan nilai `serverScopes` server (langkah 2.4). Untuk `uji` contohnya `in-region:ap-southeast-1` atau `cross-region:global`. Untuk `uji-suara` contohnya `asia-south1`, atau `asia-south1,us-central1` bila ada lokasi cadangan.
- Tulis satu kalimat lokasi untuk setiap pengaturan di semua server tujuan, dan untuk pengaturan lain yang mungkin dipakai nanti.
- Lokasi AI hanya ditulis di `aiLocations`, dan hanya untuk jenis itu sendiri. Teks suara tidak menyebut lokasi wawancara ketik, dan sebaliknya.
- Tebal ditulis `**seperti ini**`. Baris baru, tab, spasi khusus dari Word, dan kurung kurawal ditolak.

## 2. Menyiapkan terminal

Butuh `curl` dan `jq`.

1. Masuk ke ELGOS di server tujuan sebagai Admin Platform. Menu **Konfigurasi platform** harus tampil.
2. Di tab yang sama, buka Console di alat pengembang browser dan jalankan `copy(sessionStorage.getItem('ewi.token'))`. Token sesi Anda sekarang ada di papan klip. Token ini sama dengan login Anda: jangan disimpan di berkas dan jangan dikirim ke siapa pun.
3. Di terminal, isi alamat server dan tempel tokennya:

   ```bash
   ALAMAT=https://alamat-elgos   # tanpa garis miring di akhir
   read -rs TOKEN                # tempel token, lalu Enter. Tidak tampil di layar
   katalog() { curl -sS "$ALAMAT/api/platform/consent-texts${1:-}" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' "${@:2}" | jq .; }
   ```

4. Lihat isi katalog dengan `katalog`. `serverScopes` adalah pengaturan AI server ini, `versions` adalah semua versi yang pernah terbit, dan `kinds` menunjukkan teks yang berlaku untuk tiap jenis.

## 3. Memasang

1. **Hitung hash dokumen** dari berkasnya:

   ```bash
   jq -cjS '{kind, text}' uji-v1.json | sha256sum
   ```

   Untuk teks final, kirim berkas dan hash ini ke legal supaya hash-nya tercantum di dokumen persetujuan mereka. Nomor urut, status, dan rujukan legal tidak ikut dihitung, jadi hash tidak berubah saat draf menjadi final.

2. **Periksa.** Langkah ini tidak menyimpan apa pun:

   ```bash
   katalog '?dryRun=1' --data-binary @uji-v1.json
   ```

   Pastikan semuanya benar sebelum lanjut:

   - `server` adalah server yang Anda tuju.
   - `hash` sama dengan hasil langkah 1, dan untuk teks final sama dengan yang tercantum di dokumen legal.
   - `aiLocation` benar untuk `serverScope`. Kalimat inilah yang akan dibaca karyawan di server ini.
   - `replaces` adalah teks yang akan digantikan (`null` bila belum ada).
   - `warnings` kosong, atau setiap isinya memang disengaja.

3. **Pasang** berkas yang sama dengan kode `confirm` dari hasil periksa:

   ```bash
   katalog '?confirm=3f0c9a51be72' --data-binary @uji-v1.json
   ```

   `created: true` berarti terpasang, dan `currentCode` adalah kode teks yang sekarang berlaku. Mengulang perintah yang sama aman: jawabannya `created: false`.

4. **Ulangi** bagian 2 dan 3 di server lain dengan berkas yang sama. `version`, `legalStatus`, dan `hash` harus sama di semua server.
5. **Arsipkan** berkas JSON dan hash-nya bersama dokumen legal, di luar basis data.

Setiap pemasangan tampil di **Konfigurasi platform › Log audit platform**.

## 4. Bila ditolak

| Jawaban | Artinya | Tindakan |
|---|---|---|
| 400 `BAD_REQUEST` | Dokumen belum sah | `details` menyebut letak dan sebab setiap masalah. Perbaiki semuanya, lalu periksa lagi |
| 409 `CONSENT_TEXT_SCOPE_MISSING` | Tidak ada kalimat lokasi untuk pengaturan AI server ini | Tambah kalimat lokasi dengan `scopes` yang sama dengan nilai di dalam kurung pada pesannya |
| 409 `CONSENT_TEXT_NOT_NEWER` | Nomor urut sudah dipakai atau terlewati | Pakai nomor yang lebih besar dari versi yang disebut di pesannya |
| 409 `CONSENT_TEXT_NOT_CHECKED` | Belum diperiksa di server ini, atau ada yang berubah sejak diperiksa | Ulangi langkah periksa, baca lagi hasilnya, lalu pakai `confirm` yang baru |
| 401 | Sesi login berakhir | Masuk lagi dan ambil token baru |
| 403 | Bukan Admin Platform, atau konsol platform belum dinyalakan | Masuk dengan akun Admin Platform |

## 5. Keadaan khusus

**Draf disahkan legal tanpa perubahan.** Pasang teks yang sama dengan nomor berikutnya, `legalStatus: "final"`, dan `legalReference`. Hash-nya tidak berubah.

**Teks yang terpasang ternyata salah.** Pasang versi baru yang sudah diperbaiki. Bila perbaikannya belum siap, pasang lagi isi versi sebelumnya dengan nomor baru. Hash-nya sama dengan yang dulu disetujui legal.

**Sebelum mengganti pengaturan AI server atau menyalakan suara.** Pasang dulu versi yang memuat kalimat untuk pengaturan barunya, baru ganti pengaturannya. Sesudahnya, `status` tiap jenis yang dipakai harus `active`:

- `active`: ada teks yang berlaku.
- `no_version`: jenis ini belum punya versi.
- `no_matching_location`: versi terbarunya tidak punya kalimat untuk pengaturan server ini, jadi tidak ada teks yang berlaku.
- `channel_off`: suara mati di server ini.

**Teks final: pastikan pengaturan AI server sesuai kenyataan.** `serverScopes` dibaca dari konfigurasi server. Bila `BEDROCK_MODEL_ID` berupa ARN application inference profile, cakupannya berasal dari isian `BEDROCK_PROFILE_SCOPE`. Cocokkan dengan `aws bedrock get-inference-profile` sebelum memasang.

**Basis data dipulihkan dari backup.** Versi yang dipasang setelah backup itu hilang. Periksa ulang semua berkas arsip mulai dari nomor terkecil. `publishedAt` terisi berarti versinya masih ada. Bila `null`, pasang lagi.
