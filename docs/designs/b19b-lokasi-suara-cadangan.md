# B19b · Lokasi cadangan Gemini Live (Mumbai, lalu Amerika Serikat)

Status: draf, 11 Des 2026. Permintaan user 11 Des 13.51 WIB: "ganti jadi global dan fallback ke us".
Paket induk: [B19 wawancara suara](b19-wawancara-suara.md) (bagian 4.5 Lokasi), ADR 0004, ADR 0005.

## 1. Tujuan

Wawancara suara tidak boleh mati hanya karena satu wilayah Vertex AI menolak atau tidak menjawab. Gateway mencoba
lokasi berikutnya dalam daftar berurutan sebelum menyerah ke "Lanjutkan dengan mengetik".

## 2. Fakta yang membatasi (sumber primer)

- Tabel lokasi Vertex AI (diperbarui 10 Des 2026, https://docs.cloud.google.com/vertex-ai/generative-ai/docs/learn/locations):
  `gemini-3.8-live` tersedia di `asia-south1` (Mumbai), `us-central1` (Iowa), dan multi-region `us`/`eu`. **Tidak ada di
  `global`**, dan tidak ada model Live lain di `global`.
- Smoke etavm2 25 Nov: `global` dan `asia-southeast1` menutup sambungan dengan 1008 "model ... was not found";
  `asia-south1` suara pertama 501–567 ms, `us-central1` 717 ms.
- Host multi-region `us` untuk WebSocket Live belum pernah diuji [⚠️ BELUM TERVERIFIKASI], jadi tidak dipakai sebagai bawaan.

Karena itu permintaan "global" tidak bisa dipenuhi apa adanya. Bawaan paket ini: **`asia-south1` lalu `us-central1`**
(rekomendasi di kartu keputusan 11 Des; bila user memilih lain, hanya bawaan dan teks persetujuan yang berubah).

## 3. Perilaku

| Hal | Aturan |
| --- | --- |
| Konfigurasi | `VOICE_LOCATION` kini daftar berurutan dipisah koma, bawaan `asia-south1,us-central1`. Satu nilai tetap sah (tanpa cadangan), jadi `.env` lama tetap boot. Paling banyak 2 lokasi, tanpa duplikat, tiap lokasi `^[a-z0-9-]+$`. `global` tetap perlu `VOICE_ALLOW_GLOBAL=true`. `VOICE_ATTEMPT_TIMEOUT_MS` (bawaan 4000, 1000–8000) membatasi tiap percobaan selain yang terakhir; boot menolak bila `VOICE_ATTEMPT_TIMEOUT_MS x (jumlah lokasi - 1)` tidak lebih kecil dari batas siap gateway 10 000 ms. |
| Kecocokan persetujuan | Untuk `VOICE_PROVIDER=gemini-vertex`, setiap lokasi wajib tercakup teks persetujuan suara versi terbaru (`VOICE_CONSENT_LOCATIONS` di `src/core/consent`). Bila tidak, boot gagal dengan pesan yang menyebut lokasinya. `fake`/`none` tidak dicek (tidak ada audio keluar). |
| Kapan pindah lokasi | Hanya **sebelum `setupComplete`**, di dalam satu `openSession` tanpa handle: upgrade ditolak 404, 429, atau 5xx; galat jaringan; sambungan ditutup sebelum siap (mis. 1008 model tidak ditemukan atau billing); atau tidak siap dalam `VOICE_ATTEMPT_TIMEOUT_MS`. **Tidak pindah** untuk 401 (token) dan 403 (IAM): keduanya berlaku untuk semua lokasi. Kode yang sampai ke gateway setelah percobaan terakhir sama dengan B19 6.4: 401/403/404/429 → `VOICE_UPSTREAM_REJECTED`, lainnya `VOICE_UPSTREAM`. |
| Kontrak event antarpercobaan | Emitter luar tidak meneruskan event apa pun dari percobaan yang gagal dan bukan terakhir. Percobaan yang ditinggalkan: semua pendengar dilepas, pendengar `error` kosong dipasang, soket di-`terminate()`, timernya dibatalkan. `close()` dari gateway saat percobaan masih berjalan membatalkan timer dan menghentikan percobaan berikutnya. Pesan klien yang dikirim sebelum siap diantre di emitter luar dan baru dikirim setelah `setupComplete` di sambungan pemenang. |
| Setelah siap | Lokasi tidak pernah berganti di tengah sambungan. Galat setelah siap mengikuti B19 6.4 (sambung ulang). Sambungan baru tanpa handle mulai lagi dari lokasi pertama. |
| Handle resumption | Handle hanya berlaku di lokasi penerbitnya. Event `resumption` membawa `{ handle, location }`; sesi gateway menyimpan lokasinya bersama handle dan memanggil `openSession({ resumptionHandle, location })`. Penyedia lalu mencoba **hanya** lokasi itu (tanpa cadangan); bila gagal, aturan B19 6.4 yang sudah ada berlaku (beberapa kali dengan handle, lalu sambungan baru dengan transkrip, yang kembali memakai daftar penuh). Penyedia tetap tanpa status. |
| Jejak lokasi | Event `attempt { location }` saat pesan setup (berisi instruksi sistem dan transkrip) dikirim; `ready { location }` saat siap. Audit `create tna.voice_session` mencatat `locations` (daftar terkonfigurasi). Audit akhir (`update`) mencatat `locationsContacted` (lokasi yang menerima setup, termasuk yang kemudian gagal) dan `locationsServed` (yang melayani), berurutan tanpa duplikat. Log server mencatat setiap perpindahan lokasi tanpa isi percakapan. |
| Penyedia `none`/`fake` | `locations` berupa array (`[]` untuk `none`, daftar terkonfigurasi untuk `fake`); `ready`/`attempt` fake membawa lokasi pertama. |
| Persetujuan lama di sesi berjalan | Persetujuan suara sah hanya bila `voice_consent_at` ada **dan** versinya masih diterima. Kelayakan suara (tiket, auth gateway, pemeriksaan ulang 30 detik) menolak versi lama dengan pesan "Teks persetujuan suara sudah berubah. Lanjutkan dengan mengetik.", sehingga sesi v0.2 yang sedang berjalan berhenti di pemeriksaan berikutnya dan tidak pernah jatuh ke AS. `hasVoiceConsent` di tampilan sesi ikut aturan ini. Pindah ke suara dengan versi baru menimpa versi dan waktu persetujuan lama. |

## 4. Persetujuan suara v0.3

Teks v0.2 hanya menyebut Mumbai, jadi audio yang jatuh ke AS tidak tercakup. Teks v0.3 (draf, menunggu legal Fasha
seperti v0.2):

> Selama wawancara suara, suara dan percakapan Anda diproses oleh Google Gemini Live di Google Cloud wilayah Mumbai,
> India, atau, bila wilayah itu sedang tidak tersedia, wilayah Amerika Serikat, bukan oleh Claude di Singapura seperti
> wawancara ketik.

- Versi `tna-voice-consent-id-v0.3`, mencakup `asia-south1` dan `us-central1`. v0.2 dicabut dari daftar yang diterima,
  sehingga karyawan yang sudah setuju v0.2 diminta setuju ulang (aturan konsen: perubahan isi menaikkan versi).
- Layar: hanya kalimat di `PersetujuanTna.vue` yang berubah. Struktur, kontrol, dan tampilan tetap (1:1 mockup).
- DPIA (draf PK-17) dan B19 bagian 7.1 mengasumsikan pemrosesan regional Mumbai. Ini perubahan residensi data:
  transfer ke AS harus ditambahkan ke DPIA/DPA oleh legal sebelum `voice.realtime` dinyalakan untuk tenant sungguhan
  [⏳ DITERIMA: flag tetap mati untuk tenant sungguhan sampai teks v1.0, sama seperti B19].

## 5. Di luar cakupan

- `global`: tidak dipakai karena model tidak tersedia. Mekanisme daftar sudah mendukungnya bila Google merilis
  (`VOICE_LOCATION=global,us-central1` + `VOICE_ALLOW_GLOBAL=true` + teks persetujuan baru).
- `deploy/` dan `.env` server (milik thread infra): nilai `VOICE_LOCATION` staging/prod diganti setelah UAT dan dengan
  persetujuan user. Paket ini hanya mengubah kode dan dokumen (`.env.example` root tidak memuat `VOICE_*`; contoh server ada di `deploy/vps/.env.example` milik thread infra).
- Pengingat lokasi sehat antarsesi (circuit breaker). Saat Mumbai tidak menjawab, setiap sambungan baru (termasuk sambung ulang goAway kira-kira tiap 10 menit) menunggu sampai 4 detik [⏳ DITERIMA, ADR 0005].
- Pilihan per tenant untuk menolak cadangan AS [⏳ DITERIMA]: saat ini tenant yang menolak transfer ke AS mematikan `voice.realtime`. Pemilik: legal (Fasha) saat menyusun teks v1.0.
- Smoke nyata jalur cadangan (lokasi pertama sengaja salah) di etavm2 setelah UAT, dengan persetujuan user.

## 6. Test (ditulis dulu)

- [ ] unit config: bawaan `['asia-south1','us-central1']`; satu nilai sah; koma + spasi dirapikan; duplikat, >2 lokasi,
      karakter ilegal ditolak; `global` tanpa izin ditolak; gemini-vertex dengan lokasi di luar cakupan persetujuan ditolak;
      batas `VOICE_ATTEMPT_TIMEOUT_MS`.
- [ ] unit provider: lokasi pertama siap → tidak ada percobaan kedua; 404/429/500/galat jaringan/close sebelum siap →
      lokasi kedua dengan `locations/us-central1`; 401/403 → tidak pindah; timeout percobaan → pindah, soket lama
      di-terminate; semua gagal → hanya event percobaan terakhir yang diteruskan; antrean dikirim setelah siap ke pemenang;
      galat setelah siap tidak pindah; `attempt`/`ready` membawa lokasi; handle + lokasi → hanya lokasi itu;
      `close()` saat percobaan berjalan menghentikan percobaan berikutnya.
- [ ] unit consent: versi terbaru v0.3, v0.2 ditolak, cakupan lokasi v0.3.
- [ ] unit session: handle disimpan bersama lokasinya dan dipakai saat sambung ulang; ringkasan memuat
      `locationsContacted` dan `locationsServed`.
- [ ] integrasi: sesi dengan persetujuan v0.2 ditolak kelayakan suara; pindah ke suara dengan v0.3 menimpa versi.
- [ ] integrasi/e2e yang menyebut `v0.2` diperbarui ke v0.3.

## 7. Daftar perubahan file

- [ ] `apps/api/src/config/env.js` (daftar lokasi, batas percobaan, cek cakupan persetujuan)
- [ ] `apps/api/src/voice/gemini-vertex-provider.js` (percobaan berurutan), `fake-provider.js`, `index.js` (`locations`)
- [ ] `apps/api/src/core/consent/index.js` (v0.3 + `VOICE_CONSENT_LOCATIONS`)
- [ ] `apps/api/src/modules/voice/session.js` (lokasi handle, jejak lokasi), `index.js` (audit), `eligibility.js` (versi)
- [ ] `apps/api/src/modules/interviews/index.js` (`hasVoiceConsent`, pindah ke suara), `src/db/lna-stores.js` (`setMode` menimpa versi), `src/server.js` (log)
- [ ] `apps/web/src/screens/b6-iv/PersetujuanTna.vue` (kalimat persetujuan)
- [ ] test unit/integrasi/e2e terkait
- [ ] `docs/designs/b19-wawancara-suara.md` 2 + 4.5 + 6.4 + 7.1 + 9, `docs/adr/0005-*.md`

## 8. Triase review spek (ikan mas, 11 Des)

| # | Temuan | Keputusan |
| --- | --- | --- |
| 1 | Persetujuan v0.2 tidak pernah ditegakkan pada sesi berjalan (kelayakan hanya cek `voiceConsentAt`, `setMode` memakai COALESCE) | Perbaiki: baris "Persetujuan lama di sesi berjalan" |
| 2 | Handle bisa terkirim ke lokasi lain | Perbaiki: handle hanya ke lokasi penerbit |
| 3 | Map handle di penyedia berlebihan | Perbaiki: lokasi disimpan sesi, penyedia tanpa status |
| 4 | Aturan pindah bertentangan dengan B19 6.4 | Perbaiki: 401/403 tidak pindah; kode akhir tetap 6.4 |
| 5 | Kontrak event antarpercobaan kabur | Perbaiki: baris "Kontrak event antarpercobaan" |
| 6 | `locationsUsed` menyembunyikan lokasi yang sempat menerima setup | Perbaiki: `locationsContacted` + `locationsServed` |
| 7 | Antrean terkirim ke percobaan yang gagal | Perbaiki: antre di emitter luar sampai siap |
| 8 | Tidak ada pilihan per tenant menolak AS | Tunda [⏳ DITERIMA], bagian 5 |
| 9 | Hitungan batas waktu | Perbaiki: env + cek saat boot |
| 10 | Arti `provider.location` | Perbaiki: `locations` array |
| 11 | Jalur cadangan belum diuji nyata | Tunda: smoke setelah UAT, bagian 5 |
| 12 | Tidak ada jalur cepat saat Mumbai mati | Tolak untuk sekarang, dicatat di ADR 0005 dan bagian 5 |
