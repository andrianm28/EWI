# RV-1.4 · Persetujuan dari satu sumber dan sesuai kenyataan · PR 1: katalog teks persetujuan (data dan API)

Status: spek final dan sudah dibangun. Spek ini melewati dua putaran review egm, dan kodenya satu review perubahan (triase di bagian 10). Perbedaan kecil antara rancangan dan kode sudah disamakan di sini dan dicatat di `docs/designs/egm/rv-1-4/`. Sumber: rencana perbaikan temuan review independen 24 Des 2026, paket RV-1.4 (dokumen internal, tidak disalin ke repo).

Base: branch `claude/project-thread-e9ajwy` (PR #89, belum digabung). PR ini (#102) dibuka sebagai draf dengan base itu dan dipindah ke branch integrasi `claude/project-thread-scbrmb` setelah PR #90 dan #89 digabung.

Kode rujukan di dokumen ini:

- `P0-2`, `P1-23`, `B-1`, `B-6`, `B-7`, `C-1`, `C-9`, `F-01`, `H-01`, `LEG-2`, `CR-ST3`, `CR-SP3`, `OC-1.4`, `DK-6`, `LK-13`: nomor temuan di review independen.
- `RV-x.y`: nomor paket di rencana perbaikan. Paket yang disebut di sini dijelaskan di tempat pemakaiannya.
- `egm`: plugin review spek yang dipakai repo ini. Laporannya di `docs/designs/egm/rv-1-4/`.
- `[⚠️ BELUM TERVERIFIKASI]`: asumsi yang belum dikonfirmasi. `[⏳ DITERIMA]`: kekurangan yang sengaja diterima.

## 0. Ringkasan

Paket RV-1.4 dikerjakan dalam tiga PR bertumpuk. Spek ini merinci PR 1. PR 2 dan PR 3 hanya digariskan supaya antarmuka PR 1 bisa dinilai.

| PR | Isi | Yang berubah bagi karyawan |
| --- | --- | --- |
| 1 (spek ini, #102) | Katalog teks persetujuan: tabel yang hanya bisa ditambah, hash isi, kalimat lokasi AI yang dipilih menurut pengaturan server, API baca, dan API pasang untuk Admin Platform. Hanya memuat dua jenis latihan | Tidak ada. Belum ada alur yang memakai katalog |
| 2 | Empat layar persetujuan mengambil teks dari katalog; jenis yang sungguhan dan draf teksnya ditambahkan | Kalimat lokasi AI sesuai pengaturan server |
| 3 | Persetujuan ulang untuk sesi yang berjalan dengan teks lama, jenis sendiri untuk wawancara ukur dampak, tabel klaim, dan kode lama dipensiunkan | Sesi lama diminta setuju ulang |

PR 1 tidak menambah flag, tidak mengubah alur persetujuan yang ada, dan tidak memasang teks apa pun.

## 1. Masalah

Lima layar menampilkan teks persetujuan yang ditulis langsung di berkas Vue: `apps/web/src/screens/b6-iv/PersetujuanTna.vue`, `b10-core-competencies/InterviewSession.vue`, `b4-dna/DnaInterviewSession.vue`, `b15-lim/ReinterviewSession.vue`, dan `b9-ina/ActionVerificationView.vue`. Kode versinya ditulis terpisah di `apps/web/src/content/consent.ts`, `apps/web/src/api/ina.ts`, dan `apps/api/src/core/consent/index.js`. Akibatnya:

1. **Kalimat lokasi AI tidak terikat pada pengaturan server (P0-2, B-1, C-1, F-01, H-01, LEG-2, DK-6).** Empat layar menulis "diproses oleh model AI Claude melalui Amazon Web Services di Singapura", dan teks suara di `PersetujuanTna.vue` ikut menyebut "Claude di Singapura". Lokasi sebenarnya ditentukan pengaturan server: `loadAiConfig` (`apps/api/src/config/env.js`) mencatatnya sebagai `config.ai.processing`, yaitu `in-region:<region>` atau `cross-region:<profil>`. Profil adalah kelompok region yang dipakai AWS Bedrock bersama, misalnya `global`. Tidak ada kode yang membandingkan nilai itu dengan teks. Persetujuan suara sudah punya pembanding untuk lokasi Google Cloud (`VOICE_CONSENT_LOCATIONS` dan pemeriksaan saat boot di `env.js`); teks ketik belum.
2. **Kode versi tidak membuktikan teks yang disetujui (P1-23, B-7, CR-SP3, CR-ST3).** Yang disimpan saat karyawan setuju hanya kode versi dan waktunya (`POST /:id/consent` di `apps/api/src/modules/interviews/index.js`). Isi teks untuk kode itu tidak tersimpan di mana pun selain di berkas Vue pada commit tertentu. Satu kode `tna-consent-id-v1.1` dipakai empat varian teks (`topikPersetujuan` di `apps/web/src/screens/b6-iv/topik.ts`), padahal aturan di `core/consent/index.js` berbunyi "Setiap perubahan isi menaikkan versi".
3. **Mengubah teks berarti mengubah kode di banyak tempat dan membangun ulang (LK-13).** Teks final dari legal tidak bisa dipasang tanpa commit, build, dan deploy baru. Commit baru mengubah SHA kandidat rilis yang sedang diuji, sehingga pengujian harus diulang.
4. **Tidak ada aturan yang mewajibkan kalimat lokasi AI.** Layar verifikasi tindakan (`ActionVerificationView.vue`) tidak punya kalimat itu.

PR 1 menyediakan mekanisme untuk keempat butir. Bagi karyawan, butir 1 dan 3 tertutup setelah PR 2, butir 2 setelah PR 3, dan butir 4 setelah RV-3.26 (paket untuk layar verifikasi tindakan dan Asisten ELGOS, yaitu chat bantuan di aplikasi). Temuan lain di paket ini (OC-1.4, B-6, C-9) menyangkut isi teksnya, dan dikerjakan di PR 2, PR 3, dan RV-2.3.

## 2. Tujuan dan bukan tujuan

Tujuan PR 1:

- Satu tempat menyimpan setiap versi teks persetujuan beserta hash isinya. Versi yang sudah terbit tidak bisa diubah atau dihapus oleh aplikasi.
- Satu versi memuat kalimat lokasi AI untuk tiap pengaturan yang mungkin. Server memilih kalimat yang cocok dengan pengaturannya, dan tidak menyebut teks apa pun berlaku bila tidak ada yang cocok.
- Teks baru bisa dipasang Admin Platform lewat API tanpa build ulang, setelah diperiksa dulu tanpa menyimpan.
- Teks terbaca lewat kodenya oleh pengguna yang sudah login.
- Setiap pemasangan tercatat di log audit platform beserta hash-nya.

Bukan tujuan PR 1 (lihat bagian 9): mengubah layar persetujuan, menulis atau memasang teks yang sungguhan, persetujuan ulang, mencatat hash pada tiap persetujuan, pemeriksaan saat boot, layar untuk memasang teks, isian di dalam teks, teks per tenant, dan teks dalam bahasa lain.

## 3. Rancangan

### 3.1 Istilah

Enam istilah pertama masuk `CONTEXT.md`, bagian "Privasi karyawan", masing-masing dengan kata yang dihindari.

| Istilah | Arti | Hindari |
| --- | --- | --- |
| **Teks persetujuan** | Keterangan yang dibaca dan disetujui karyawan sebelum wawancara AI | consent, form persetujuan |
| **Jenis persetujuan** | Wawancara atau cara menjawab yang dimintai persetujuan sendiri, misalnya wawancara Training Needs atau menjawab dengan suara | tipe consent, modul |
| **Versi teks persetujuan** | Satu teks persetujuan bernomor urut untuk satu jenis, sudah terbit, tidak bisa diubah lagi. Ditulis `uji-v2` | revisi, edisi |
| **Kalimat lokasi AI** | Bagian teks persetujuan yang menyebut di mana jawaban karyawan diproses AI. Satu versi bisa memuat beberapa, satu untuk tiap pengaturan AI | klausul region, disclaimer |
| **Kode teks persetujuan** | Penanda tepat satu teks yang dibaca karyawan: versi ditambah nomor kalimat lokasi AI-nya. Ditulis `uji-v2.1` | ID consent |
| **Katalog teks persetujuan** | Kumpulan semua versi yang pernah terbit. Hanya bisa ditambah | tabel consent, CMS |

Istilah lain di dokumen ini:

- **Saluran**: jalur pemrosesan AI sebuah jenis. Saluran `text` (wawancara ketik, model Claude di AWS) dan saluran `voice` (menjawab dengan suara, Gemini Live di Google Cloud).
- **Cakupan**: satu nilai yang menyebut di mana satu saluran memproses AI. Untuk `text`: `in-region:ap-southeast-1` atau `cross-region:global`. Untuk `voice`: daftar lokasi menurut urutan pakainya, misalnya `asia-south1` atau `asia-south1,us-central1` (utama, lalu cadangan). **Cakupan server** adalah nilai yang sedang dipakai server (3.3 butir 3).
- **Berlaku**: teks yang harus disetujui karyawan sekarang di server ini (3.3 butir 3).
- **Pasang**: menyimpan versi baru ke katalog satu lingkungan. Sejak itu versinya **terbit**.
- **Admin Platform**: akun berperan `eta_admin` (`ROLES.ETA_ADMIN`), seperti di `CONTEXT.md`.

### 3.2 Dokumen versi

Satu versi ditulis sebagai satu dokumen JSON.

```json
{
  "kind": "uji",
  "sequence": 1,
  "legalStatus": "draft",
  "text": {
    "blocks": [
      { "type": "heading", "text": "Persetujuan sebelum mulai" },
      { "type": "paragraph", "text": "Wawancara ini **bukan penilaian kinerja**." },
      { "type": "subheading", "text": "Yang akan terjadi" },
      { "type": "list", "items": ["Anda bercakap lewat teks dengan asisten AI.", "Tim HR meninjau hasilnya."] },
      { "type": "ai_location" }
    ],
    "aiLocations": [
      { "scopes": ["in-region:ap-southeast-1"], "text": "Percakapan Anda diproses oleh model AI Claude melalui Amazon Web Services di Singapura." },
      { "scopes": ["cross-region:global"], "text": "Percakapan Anda diproses oleh model AI Claude melalui Amazon Web Services. Pemrosesannya bisa terjadi di pusat data AWS di negara lain, termasuk Amerika Serikat dan Eropa." }
    ],
    "statement": "Saya sudah membaca keterangan di atas dan setuju mengikuti wawancara."
  }
}
```

| Kunci | Aturan |
| --- | --- |
| `kind` | Jenis persetujuan, salah satu dari daftar 3.4 |
| `sequence` | Nomor urut versi, bilangan bulat 1 sampai 999999. Harus lebih besar dari versi terbaru jenis itu (3.3 butir 2) |
| `legalStatus` | `draft` (belum diperiksa legal) atau `final`. Hanya keterangan: tidak memengaruhi versi mana yang berlaku |
| `legalReference` | Wajib bila `final`, dilarang bila `draft`. Nomor atau tanggal dokumen persetujuan legal, 1 sampai 200 karakter |
| `text.blocks` | 1 sampai 60 blok. `heading`, `subheading`, dan `paragraph` punya `text`; `list` punya `items` (1 sampai 20 butir); `ai_location` tanpa isi, menandai tempat kalimat lokasi AI. Tepat satu blok `ai_location` |
| `text.aiLocations` | 1 sampai 8 kalimat lokasi AI, masing-masing dengan `text` dan `scopes`: 1 sampai 8 cakupan yang benar untuk kalimat itu. Satu cakupan hanya boleh ada di satu kalimat |
| `text.statement` | Kalimat di samping kotak centang, 1 sampai 500 karakter |

Bentuk `scopes` menurut saluran jenisnya: `text` memakai `^(in-region|cross-region):[a-z0-9-]{2,32}$` (nilai `config.ai.processing`), `voice` memakai `^[a-z0-9-]{2,32}(,[a-z0-9-]{2,32})?$` (isi `VOICE_LOCATION`, paling banyak dua lokasi).

Aturan untuk setiap teks (`text` blok dan kalimat lokasi, butir `items`, dan `statement`):

1. Panjang 1 sampai 2000 karakter (`String.length`), kecuali yang disebut lain di tabel, dan tidak hanya berisi spasi.
2. Tanpa karakter tak terlihat: karakter kontrol dan format, baris baru, tab, surrogate lepas, dan spasi selain spasi biasa (`/[\p{C}\p{Zl}\p{Zp}]|(?! )\p{Zs}/u`). Karakter seperti ini sering terbawa dari Word dan membuat dua teks yang tampak sama punya hash berbeda.
3. Tebal ditulis `**seperti ini**`. `teks.split('**')` harus menghasilkan jumlah potongan ganjil, dan potongan yang tebal tidak kosong.
4. Kurung kurawal ditolak. Bentuk `{nama}` disimpan untuk isian di PR 2.

`legalReference` hanya memakai aturan 1 dan 2. Kunci yang tidak dikenal di tingkat mana pun ditolak. Server menolak, tidak merapikan, supaya yang di-hash sama persis dengan yang ditulis.

**Dua hash.** Keduanya SHA-256 (hex, huruf kecil) dari byte UTF-8 sebuah JSON kanonik: tanpa spasi, kunci objek diurutkan, larik menurut urutan aslinya, dan teks seperti hasil `JSON.stringify`. Isinya hanya teks, larik, dan objek, sehingga bentuk ini sama dengan RFC 8785.

| Nama | Isi yang di-hash | Dipakai untuk |
| --- | --- | --- |
| `hash` (hash dokumen) | `{ kind, text }`: semua blok, semua kalimat lokasi, dan pernyataannya. Paling besar 32768 byte | Disimpan di basis data, dicantumkan di dokumen legal, dan dicocokkan saat memasang |
| `textHash` (hash teks) | `{ kind, blocks, statement }` untuk satu kode, dengan kalimat lokasinya sudah terisi | Penanda teks yang dibaca karyawan. Dua kode punya `textHash` yang sama hanya bila jenis dan teksnya sama persis, misalnya draf yang disahkan tanpa perubahan |

Siapa pun bisa menghitung `hash` sendiri dari berkas:

```
jq -cjS '{kind, text}' uji-v1.json | sha256sum
```

`sequence`, `legalStatus`, dan `legalReference` tidak ikut di-hash. Karena itu dokumen legal bisa mencantumkan hash sebelum nomor dan tanggalnya ada, dan teks yang sama tetap punya hash yang sama saat statusnya berubah dari draf menjadi final. Ketiganya dijaga oleh langkah konfirmasi saat memasang (3.3 butir 8).

### 3.3 Aturan bisnis

1. **Hanya bisa ditambah.** Versi yang sudah terbit tidak bisa diubah atau dihapus lewat aplikasi. Memperbaiki teks berarti memasang versi baru.
2. **Nomor urut selalu naik.** Versi terbaru sebuah jenis adalah yang `sequence`-nya terbesar. Versi baru harus bernomor lebih besar dari itu; nomor boleh melompat, dengan peringatan. Nomor ditulis di dokumen, bukan dibagikan server, supaya versi yang sama bernomor sama di dokumen legal dan di semua lingkungan. Memasang ulang dokumen yang sama persis (nomor, hash, dan keterangan legal sama) dijawab berhasil tanpa menulis apa pun. Selain itu, nomor yang sudah dipakai atau terlewati ditolak.
3. **Yang berlaku.** Untuk satu jenis, hanya versi terbaru yang dilihat. Di dalamnya dipakai kalimat lokasi AI yang `scopes`-nya memuat cakupan server untuk saluran jenis itu. Cakupan server untuk `text` adalah `config.ai.processing`; untuk `voice` adalah `config.voice.locations` yang digabung dengan koma, atau tidak ada bila `config.voice.provider` bernilai `none` (saluran mati). Tanpa kalimat yang cocok, tidak ada teks yang berlaku untuk jenis itu. Versi lama tidak pernah berlaku lagi, juga bila pengaturan AI server berganti.
4. **Tanpa teks yang berlaku, jenis itu tertutup.** Mulai PR 2, alur persetujuan jenis itu menjawab 409 `CONSENT_TEXT_PENDING` "Teks persetujuan untuk wawancara ini belum terbit", jawaban yang sekarang sudah dipakai `modules/interviews/index.js`. Jenis lain tidak terpengaruh: suara yang tertutup tidak menutup wawancara ketik. Karyawan tidak pernah diminta menyetujui kalimat lokasi yang tidak cocok dengan server.
5. **Versi yang akan menutup jenisnya di server ini tidak bisa dipasang di server ini.** API menolak dokumen yang tidak punya kalimat lokasi untuk cakupan server. Bila salurannya mati di server ini, dokumen diterima.
6. **Kode teks diturunkan, tidak ditulis.** Kodenya `<kind>-v<sequence>.<n>`, dengan `n` nomor kalimat lokasi AI mulai dari 1. Satu kode berarti tepat satu teks. Bentuk ini tidak bisa sama dengan kode lama di `core/consent`, karena tidak ada jenis yang namanya berakhir `-consent-id` atau `-verifikasi`.
7. **Lokasi hanya ditulis di `aiLocations`, dan hanya untuk saluran jenis itu.** Teks suara tidak menyebut lokasi wawancara ketik, dan sebaliknya. Kecocokan kata dengan `scopes` diperiksa orang. Server membantu dengan peringatan yang tidak memblokir (3.6).
8. **Pasang dua langkah.** Pemasangan langsung berlaku untuk semua organisasi dan tidak bisa ditarik. Karena itu dokumen diperiksa dulu dengan `?dryRun=1`. Jawabannya memuat `confirm`, kode singkat yang mewakili apa yang diperiksa: hash, nomor, keterangan legal, versi terbaru saat itu, cakupan server, dan alamat server. Pemasangan memakai `?confirm=<kode itu>`. Bila salah satunya sudah berubah, atau dokumen belum pernah diperiksa di server ini, pemasangan ditolak.
9. **Setiap pemasangan tercatat.** Baris katalog dan baris log audit platform ditulis dalam satu transaksi; gagal mencatat berarti pemasangan gagal.
10. **Katalog adalah data platform, bukan data bisnis tenant.** Tabelnya tanpa `tenant_id`, seperti `platform_settings`, dan semua organisasi membaca teks yang sama. Perubahannya dicatat di log audit platform saja. ADR 0002 meminta perubahan lintas tenant juga dicatat di audit tenant sasaran; pemasangan teks tidak punya tenant sasaran, dan pengecualian ini ditulis di ADR 0006.

### 3.4 Jenis persetujuan

Daftar ini ada di kode (`KINDS`) karena tiap jenis terikat pada satu alur. PR 1 hanya memuat dua jenis latihan. Jenis yang sungguhan masuk di PR 2 bersama layarnya (bagian 9), sehingga tidak ada teks sungguhan yang bisa terpasang sebelum alurnya ada.

| Jenis | Arti | Saluran |
| --- | --- | --- |
| `uji` | Latihan dan test pemasangan. Tidak dipakai alur mana pun | `text` |
| `uji-suara` | Sama, untuk saluran suara | `voice` |

Kedua jenis ini tetap ada setelah PR 2. Versi yang terbit tidak bisa ditarik, jadi Admin Platform berlatih dan test integrasi memasang versi di sini, tanpa menyentuh teks yang dibaca karyawan.

### 3.5 Data dan migrasi

Migrasi `20261225010400-consent-texts.js` (raw SQL, ada `down`). `S` dan `grants(qi)` ditulis sama dengan di `20261119001200-platform.js`.

`up`, lalu `await grants(qi)`:

```sql
SET search_path TO "${S}";

CREATE TABLE consent_texts (
  kind varchar(32) NOT NULL,
  sequence integer NOT NULL CHECK (sequence > 0),
  document text NOT NULL,
  hash char(64) NOT NULL,
  legal_status varchar(8) NOT NULL,
  legal_reference varchar(200) NULL,
  published_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, sequence),
  CONSTRAINT consent_texts_hash_check CHECK (hash = encode(sha256(convert_to(document, 'UTF8')), 'hex')),
  CONSTRAINT consent_texts_kind_check CHECK ((document::jsonb ->> 'kind' = kind) IS TRUE),
  CONSTRAINT consent_texts_legal_check CHECK (
    (legal_status = 'draft' AND legal_reference IS NULL) OR (legal_status = 'final' AND legal_reference IS NOT NULL))
);

-- Append-only. Mode pemeliharaan hanya berlaku untuk pemilik tabel (role migrasi) dan anggotanya.
CREATE FUNCTION consent_texts_immutable() RETURNS trigger AS $$
BEGIN
  IF coalesce(current_setting('ewi.audit_maintenance', true), '') = 'on'
     AND pg_has_role(current_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  RAISE EXCEPTION 'consent_texts bersifat append-only (%)', TG_OP USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER consent_texts_append_only BEFORE UPDATE OR DELETE ON consent_texts
  FOR EACH ROW EXECUTE FUNCTION consent_texts_immutable();
CREATE TRIGGER consent_texts_no_truncate BEFORE TRUNCATE ON consent_texts
  FOR EACH STATEMENT EXECUTE FUNCTION consent_texts_immutable();

ALTER TABLE platform_audit_logs DROP CONSTRAINT IF EXISTS platform_audit_logs_resource_check;
ALTER TABLE platform_audit_logs ADD CONSTRAINT platform_audit_logs_resource_check
  CHECK (resource IN ('tenant', 'tenant.invitation', 'tenant.module', 'platform.setting', 'consent.text'));
```

`down`:

```sql
SET search_path TO "${S}";
DROP TABLE IF EXISTS consent_texts;
DROP FUNCTION IF EXISTS consent_texts_immutable();
-- Daftar lama dipasang kembali hanya bila tidak ada riwayat pemasangan teks. Bila ada, daftar yang lebih
-- longgar dibiarkan supaya baris itu tidak menggagalkan pengosongan pelaku saat akun dihapus.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM platform_audit_logs WHERE resource = 'consent.text') THEN
    ALTER TABLE platform_audit_logs DROP CONSTRAINT IF EXISTS platform_audit_logs_resource_check;
    ALTER TABLE platform_audit_logs ADD CONSTRAINT platform_audit_logs_resource_check
      CHECK (resource IN ('tenant', 'tenant.invitation', 'tenant.module', 'platform.setting'));
  END IF;
END $$;
```

Catatan:

- `document` menyimpan bentuk kanonik `{ kind, text }` sebagai teks, sehingga basis data sendiri menolak hash yang tidak cocok dengan isinya. Sudah dicoba di Postgres 16 dan `jq` lokal: hash Node, `jq | sha256sum`, dan ekspresi SQL sama; hash salah, `kind` yang berbeda, dan dokumen `{}` ditolak; role lain yang diberi semua hak atas tabel tetap ditolak trigger walau menyalakan mode pemeliharaan.
- Tidak ada CHECK untuk daftar jenis: daftar itu ada di kode (3.4) dan bertambah di PR 2 tanpa migrasi skema.
- Mode pemeliharaan (`ewi.audit_maintenance`) memakai nama yang sama dengan milik tabel log audit. Test memakainya untuk membersihkan barisnya sendiri. `[⏳ DITERIMA]` Pemilik tabel bisa mengubah baris lewat mode itu. Pembandingnya arsip dokumen legal (3.10 langkah 6).
- Tabel tidak punya kolom pelaku. Pelaku tercatat di `platform_audit_logs.actor_user_id`, sehingga tidak ada foreign key ke `users` yang berbenturan dengan trigger saat akun dihapus.
- Hak role aplikasi: `consent_texts` ditambahkan ke `AUDIT_TABLES` di `apps/api/src/db/app-role.js`, sehingga `grantSql` memberi role aplikasi SELECT dan INSERT saja. Komentar di berkas itu diperbarui, karena daftar itu sekarang berarti "tabel hanya-tambah". Skrip deploy di server punya daftar tabel sendiri. API berjalan tanpa penyesuaian di sana; penyesuaiannya dikerjakan bersama berkas infra di luar PR ini, dan harus ada sebelum teks final dipasang (RV-2.3).
- Tidak ada entri baru di `apps/api/src/db/undo-guard.js` (pengaman yang menolak `down` bila data akan hilang), karena PR 1 hanya bisa menyimpan teks latihan. PR 2 menambahkannya bersama jenis yang sungguhan.

### 3.6 Modul

Modul baru `apps/api/src/core/consent-texts/`.

**`document.js`** (fungsi murni):

```
KINDS                      { uji: { channel: 'text' }, 'uji-suara': { channel: 'voice' } }
prepare(input)             -> { kind, sequence, legalStatus, legalReference, text, document, hash }   // document = teks kanonik; legalReference null bila draf
locationWarnings(text)     -> [teks]
versionOf(version)         -> 'uji-v2'            // version = { kind, sequence }
parseCode(code)            -> { kind, sequence, n } | null
textsOf(baris)             -> [{ code, scopes, aiLocation, kind, blocks, statement, textHash }]   // semua teks satu versi, urut kalimat lokasinya
canonicalJson(nilai), sha256(teks)                // dipakai juga untuk confirm
```

- `parseCode` memakai pola `^([a-z]+(?:-[a-z]+)*)-v([1-9]\d{0,5})\.([1-8])$` dan `Object.hasOwn(KINDS, kind)`. Selain itu `null`.
- `prepare` mengumpulkan semua masalah lalu melempar `Object.assign(badRequest('Dokumen teks persetujuan belum sah (N masalah)'), { details })`, dengan `details` larik teks `<letak>: <masalah>`:

  | Keadaan | Contoh `details` |
  | --- | --- |
  | Bukan objek | `dokumen: harus objek JSON` |
  | Kunci asing | `text.blocks[0].teks: kunci tidak dikenal` |
  | Jenis | `kind: harus salah satu dari uji, uji-suara` |
  | Nomor urut | `sequence: harus bilangan bulat 1 sampai 999999` |
  | Status legal | `legalStatus: harus draft atau final` |
  | Rujukan legal pada draf (juga `null`) | `legalReference: hanya diisi bila legalStatus final` |
  | Bukan objek di dalam | `text: harus objek`, `text.blocks[2]: harus objek` |
  | Larik | `text.blocks: harus larik berisi 1 sampai 60`, `text.blocks[3].items: harus larik berisi 1 sampai 20`, `text.aiLocations: harus larik berisi 1 sampai 8`, `text.aiLocations[0].scopes: harus larik berisi 1 sampai 8` |
  | Jenis blok | `text.blocks[1].type: harus salah satu dari heading, subheading, paragraph, list, ai_location` |
  | Blok lokasi | `text.blocks: harus memuat tepat satu blok ai_location` |
  | Bentuk cakupan | `text.aiLocations[0].scopes[0]: harus berbentuk in-region:<region> atau cross-region:<profil>`; untuk suara `harus berbentuk isi VOICE_LOCATION, misalnya asia-south1,us-central1` |
  | Cakupan berulang | `text.aiLocations: cakupan in-region:ap-southeast-1 ditulis lebih dari sekali` |
  | Panjang teks, termasuk hilang atau bukan teks | `text.statement: harus teks 1 sampai 500 karakter dan tidak hanya spasi` |
  | Karakter tak terlihat | `text.blocks[1].text: ada karakter tak terlihat (U+00A0)` |
  | Tebal | `text.blocks[1].text: tanda tebal ** tidak berpasangan atau isinya kosong` |
  | Kurung kurawal | `text.blocks[1].text: kurung kurawal belum didukung` |
  | Ukuran | `dokumen: lebih besar dari 32768 byte` |

  `legalReference` yang hilang pada dokumen final memakai pesan panjang teks. Bila `kind` tidak sah, bentuk cakupan tidak diperiksa. Isi larik diperiksa hanya bila jumlahnya sesuai, dan blok yang `type`-nya tidak dikenal hanya mendapat pesan `type`. Ukuran diperiksa hanya bila aturan lain lolos.
- `locationWarnings` mencocokkan nama tempat di teks (kata utuh, tanpa membedakan huruf besar dan kecil) dengan daftar kecil ini:

  | Tempat | Kata | Cakupan |
  | --- | --- | --- |
  | Singapura | singapura | `in-region:ap-southeast-1`, `asia-southeast1` |
  | Jakarta | jakarta | `in-region:ap-southeast-3`, `asia-southeast2` |
  | India | mumbai, india | `in-region:ap-south-1`, `asia-south1` |
  | Amerika Serikat | amerika | `in-region:us-…`, `us-…` |
  | negara lain | negara lain, luar negeri | `cross-region:…`, `global` |

  Peringatannya:
  - `text.aiLocations[0]: tidak menyebut Singapura (cakupan in-region:ap-southeast-1)`
  - `text.aiLocations[0]: menyebut Amerika Serikat, di luar cakupan asia-south1` (tidak untuk cakupan "negara lain")
  - `text.blocks[2]: menyebut Singapura; lokasi AI hanya ditulis di aiLocations`, juga untuk `text.statement`
  - `text.aiLocations[0]: cakupan in-region:eu-west-1 belum ada di daftar tempat; periksa sendiri`

  Daftar ini hanya untuk peringatan, jadi kata lain dari legal tetap bisa dipasang tanpa mengubah kode.

**`store.js`**: `createConsentTextStore(db)`. Kueri katalog tidak memfilter `tenant_id` (3.3 butir 10).

```
newest(kind, { transaction })          -> baris | null
find(kind, sequence, { transaction })  -> baris | null
list()                                 -> baris[]          // kind naik, sequence turun
lock(kind, { transaction })                                // pg_advisory_xact_lock(hashtext('consent_texts:' || kind))
insert(baris, { transaction })         -> baris
transaction(fn)                        -> db.transaction(fn)
```

`baris` = `{ kind, sequence, document, hash, legalStatus, legalReference, publishedAt }`.

**`index.js`** (katalog):

```
serverScopesOf(config)   -> { text: config.ai.processing, voice: provider 'none' ? null : config.voice.locations.join(',') }
createConsentTextCatalog({ store, platformLog, serverScopes, server })     // server = config.appBaseUrl
  publish(actor, input, { dryRun, confirm })  -> hasil di bawah
  get(code)                                   -> { code, kind, blocks, statement, textHash } | null
  overview()                                  -> { server, serverScopes, kinds: [{ kind, channel, status, currentCode }], versions: [versi] }
```

- `versi` = `{ version, kind, sequence, legalStatus, legalReference, hash, publishedAt, texts: [{ code, scopes, textHash }] }`.
- `actor` = `{ userId, tenantId }`, bentuk yang sama dengan `actorOf(req)` di `modules/platform/routes.js`.
- `status` di `overview` membedakan sebab `currentCode` kosong: `active` (ada teks yang berlaku), `channel_off` (saluran mati), `no_version` (belum ada versi), `no_matching_location` (versi terbaru tidak punya kalimat untuk cakupan server). `versions` memuat semua baris, termasuk jenis yang tidak dikenal kode ini (misalnya setelah rollback aplikasi).
- `publish` memakai satu fungsi penilaian untuk memeriksa dan memasang:
  1. `prepare(input)`.
  2. Versi bernomor sama sudah ada dan persis sama: jawab versi itu dengan `created: false`.
  3. Nomor tidak lebih besar dari versi terbaru: 409 `CONSENT_TEXT_NOT_NEWER`. Cakupan server ada dan tidak ada kalimat lokasi yang cocok: 409 `CONSENT_TEXT_SCOPE_MISSING`.
  4. Hitung `confirm`: 12 karakter pertama SHA-256 dari JSON kanonik `{ hash, sequence, legalStatus, legalReference, newest, serverScope, server }`, dengan `newest` versi terbaru sekarang atau `null`.
  5. Memeriksa (`dryRun`): jawab hasil langkah 2 sampai 4 tanpa menulis.
  6. Memasang: langkah 2 sampai 4 dijalankan di dalam transaksi setelah `store.lock(kind)`, sehingga dua pemasangan jenis yang sama berurutan. `confirm` berbeda atau kosong: 409 `CONSENT_TEXT_NOT_CHECKED`. Lalu `store.insert` dan `platformLog.record({ actor, action: 'create', resource: 'consent.text', targetTenantId: null, meta: { version, hash, legalStatus, legalReference, currentCode, replaces, warnings } }, { transaction })`.
- Hasil `publish` adalah `versi` ditambah:

  | Kunci | Isi |
  | --- | --- |
  | `created` | `true` hanya bila versi baru tersimpan |
  | `dryRun` | `true` saat memeriksa, selain itu tidak ada |
  | `confirm` | Kode konfirmasi, hanya saat memeriksa versi yang belum terbit |
  | `server`, `serverScope` | Alamat server, dan cakupan server untuk saluran jenis itu (`null` bila mati) |
  | `aiLocation` | Kalimat lokasi AI versi ini yang cocok dengan `serverScope`, supaya keduanya bisa dibandingkan; `null` bila salurannya mati |
  | `currentCode` | Kode yang berlaku di server ini setelah pemasangan (saat memeriksa: seandainya dipasang) |
  | `replaces` | Kode yang berlaku sebelumnya dan digantikan versi ini, atau `null` |
  | `warnings` | Hasil `locationWarnings`, ditambah `legalStatus: uji-v2 sudah final, sedangkan dokumen ini masih draf` dan `sequence: melompat dari 2 ke 5` bila keadaannya begitu. Jenis yang belum punya versi dihitung dari 0 |

**`routes.js`**: `consentTextRoutes({ consentTexts })`, router baca (3.7).

**Perakitan.** `stores.consentTexts` dibuat di `db/stores.js`. Di `app.js`, setelah `platformLog`:

```js
const consentTexts = stores.consentTexts && platformLog
  ? createConsentTextCatalog({ store: stores.consentTexts, platformLog, serverScopes: serverScopesOf(config), server: config.appBaseUrl }) : null;
```

Katalog diteruskan ke `platformRouter({ …, consentTexts })`. Di sana kedua rute dipasang sebelum penangkap 404 di akhir router, tanpa syarat: router itu hanya dirakit bila `stores.platform` ada, dan `createStores` selalu membuat `platform`, `platformLog`, dan `consentTexts` bersama. Di router `/api`, `if (consentTexts) api.use('/consent-texts', consentTextRoutes({ consentTexts }))`, pola yang sama dengan `if (stores.userRoles)`. Test unit tanpa basis data tidak punya `stores.consentTexts`, jadi rutenya tidak ada di sana.

### 3.7 API

Semua jawaban memakai bentuk yang sudah ada: `{ data }` atau `{ error: { code, message, details? } }`.

**`GET /api/consent-texts/:code`** · semua pengguna yang login. Menjawab `{ data: { code, kind, blocks, statement, textHash } }`. Blok `ai_location` di `blocks` sudah berisi `text` kalimat lokasinya. Keterangan legal tidak ikut, karena tidak diperlukan karyawan. Kode yang tidak ada atau salah bentuk: 404 `NOT_FOUND` "Teks persetujuan tidak ditemukan". Dipakai layar di PR 2: sesi menyebut kode yang berlaku, layar mengambil teksnya lewat kode itu. Layar tidak pernah memilih teks sendiri.

**`GET /api/platform/consent-texts`** · Admin Platform. Menjawab `{ data: overview }`.

**`POST /api/platform/consent-texts`** · Admin Platform. Isi permintaan adalah dokumen versi (3.2). Parameter: `dryRun` (`1` atau `true`) untuk memeriksa, atau `confirm` untuk memasang.

| Keadaan | Periksa (`?dryRun=1`) | Pasang (`?confirm=…`) |
| --- | --- | --- |
| Versi baru dan sah | 200, `created: false`, `publishedAt: null`, ada `confirm` | 201, `created: true` |
| Versi yang persis sama sudah terbit | 200, `created: false`, `publishedAt` terisi, tanpa `confirm` | 200, `created: false` |
| Dokumen tidak sah | 400 `BAD_REQUEST` dengan `details` | sama |
| Nomor sudah dipakai atau terlewati | 409 `CONSENT_TEXT_NOT_NEWER` | sama |
| Tidak ada kalimat lokasi untuk server ini | 409 `CONSENT_TEXT_SCOPE_MISSING` | sama |
| `confirm` kosong atau berbeda | tidak diperiksa | 409 `CONSENT_TEXT_NOT_CHECKED` |

Contoh jawaban periksa untuk dokumen 3.2 di server yang masih kosong:

```json
{ "data": {
  "version": "uji-v1", "kind": "uji", "sequence": 1, "legalStatus": "draft", "legalReference": null,
  "hash": "…64 karakter…", "publishedAt": null,
  "texts": [
    { "code": "uji-v1.1", "scopes": ["in-region:ap-southeast-1"], "textHash": "…" },
    { "code": "uji-v1.2", "scopes": ["cross-region:global"], "textHash": "…" }
  ],
  "created": false, "dryRun": true, "confirm": "3f0c9a51be72",
  "server": "https://elgos.contoh.id", "serverScope": "in-region:ap-southeast-1",
  "aiLocation": "Percakapan Anda diproses oleh model AI Claude melalui Amazon Web Services di Singapura.",
  "currentCode": "uji-v1.1", "replaces": null, "warnings": []
} }
```

Nilai `dryRun` lain dijawab 400 "dryRun harus 1 atau true". Badan yang bukan JSON ditolak `express.json` dengan 400 seperti di rute lain, dan tanpa header `Content-Type: application/json` semua kunci dilaporkan hilang; prosedurnya menyebut header itu.

Pesan:

- `CONSENT_TEXT_NOT_NEWER`: "Nomor urut <n> sudah dipakai atau terlewati. Versi terbaru jenis <jenis> adalah <versi>; pakai nomor yang lebih besar."
- `CONSENT_TEXT_SCOPE_MISSING`: "Dokumen ini tidak punya kalimat lokasi untuk pengaturan AI server ini (<cakupan>). Bila dipasang, tidak ada teks yang berlaku untuk jenis <jenis>."
- `CONSENT_TEXT_NOT_CHECKED`: "Periksa dokumen ini dulu dengan ?dryRun=1, lalu pasang dengan ?confirm= dari hasil periksa. Bila sudah diperiksa: dokumen, versi terbaru, atau pengaturan server berubah sejak itu, jadi periksa ulang."

### 3.8 Flag dan hak akses

- Dua rute Admin Platform ada di router `/api/platform`, yang sudah dijaga `requireRole(ROLES.ETA_ADMIN)` dan flag `platform.console` di `app.js`. Tidak ada penjaga baru.
- Rute baca tidak di balik flag. Isinya teks yang memang ditampilkan ke karyawan, dan karena versi langsung berlaku saat dipasang, tidak ada teks terpasang yang belum diumumkan.
- **Pengecualian flag** (CLAUDE.md aturan 3). PR ini tidak menambah flag baru. Persetujuan harus selalu memakai teks dari katalog begitu PR 2 masuk; flag yang bisa mematikannya mengembalikan masalah di bagian 1. Di PR 1 belum ada alur yang memakai katalog. Persetujuan Andrian (reviewer wajib untuk kode bersama dan migrasi, CLAUDE.md aturan 7) adalah syarat gabung, bukan syarat mulai. Bila ditolak, flag ditambahkan di PR 2 pada alur persetujuan; PR 1 tidak berubah.

### 3.9 Layar

Tidak ada layar baru, dan layar persetujuan tidak berubah. Satu perubahan teks di `apps/web/src/screens/b12-super-admin/PlatformView.vue`: tabel "Log audit platform" menampilkan baris `consent.text` sebagai "Teks persetujuan: `<versi>` diterbitkan", dari `meta.version`. Tanpa itu baris tampil sebagai "consent.text: dikirim". Markup tidak berubah.

`[⏳ DITERIMA]` Belum ada layar untuk memasang teks. Layar atau skrip pemasangan (pola `scripts/onboard-tenant.js` dengan `--periksa`) diusulkan sebagai pekerjaan sebelum RV-2.3, paket yang memasang teks final dari legal.

### 3.10 Prosedur pasang dan pemulihan

Ditulis lengkap dengan perintah `curl` di `docs/ewi/teks-persetujuan.md`. Sebelum PR 2 hanya jenis latihan yang bisa dipasang.

1. **Prasyarat.** Login di web sebagai Admin Platform. Flag `platform.console` menyala di organisasi akun itu (konsol "Admin Platform" bisa dibuka). Token sesi diambil dari `sessionStorage` kunci `ewi.token` di tab itu.
2. **Tulis dokumen.** Nomor urutnya satu lebih besar dari versi terbaru di semua lingkungan tujuan (`GET /api/platform/consent-texts`). Muat kalimat lokasi untuk `serverScopes` setiap lingkungan tujuan, dan untuk pengaturan AI lain yang mungkin dipakai.
3. **Periksa di semua lingkungan tujuan** dengan `?dryRun=1`, sebelum memasang di mana pun. Dengan begitu dokumen yang ditolak satu lingkungan masih bisa diperbaiki tanpa menghabiskan nomor di lingkungan lain. Baca `server`, `version`, `legalStatus`, `legalReference`, `aiLocation` di samping `serverScope`, `warnings`, dan `replaces`. Bila suara mati, `serverScope` dan `aiLocation` `null`, jadi `texts[].scopes` dibandingkan sendiri dengan `VOICE_LOCATION` yang akan dipakai.
4. **Untuk teks final:** setelah drafnya lolos periksa, hitung hash dokumen dengan perintah `jq` di 3.2 dan kirim bersama berkasnya ke legal, supaya hash itu tercantum di dokumen persetujuan legal. Berkas yang belum lolos tidak dikirim, karena memperbaikinya mengubah hash. Setelah disahkan, isi `legalStatus` dan `legalReference`, periksa lagi, dan cocokkan `hash` dengan dokumen legal. Cocokkan juga cakupan server dengan kenyataan (bagian 5, butir kedua).
5. **Pasang** berkas yang sama di tiap lingkungan dengan `?confirm=` dari hasil periksa lingkungan itu, lalu pastikan `created: true`. `version`, `legalStatus`, dan `hash`-nya harus sama di semuanya.
6. **Arsipkan** berkas JSON, hash-nya, dan daftar lingkungan yang menerimanya bersama dokumen legal, di luar basis data. Setelah basis data dipulihkan dari backup, periksa berkas arsip yang pernah terpasang di lingkungan itu, satu per satu mulai dari nomor terkecil dan tanpa mengubahnya: `publishedAt` terisi berarti versinya masih ada; `null` berarti pasang lagi; ditolak 409 berarti versi itu tidak akan berlaku lagi di server ini, jadi dilewati dan buktinya tetap arsipnya.
7. **Draf yang sudah terpasang menjadi final.** Pasang teks yang sama dengan nomor berikutnya, `legalStatus: final`, dan `legalReference`. Hash-nya tidak berubah.
8. **Teks salah.** Pasang versi baru. Bila perbaikannya belum siap, pasang ulang isi versi sebelumnya dengan nomor baru; hash-nya sama dengan yang dulu disetujui legal.
9. **Sebelum mengganti pengaturan AI atau menyalakan suara:** pasang dulu versi yang memuat cakupan barunya, lalu ganti pengaturannya. Sesudahnya `status` tiap jenis yang dipakai di `GET /api/platform/consent-texts` harus `active`. Lokasi suara baru juga masih butuh ubah kode (bagian 9, pemeriksaan boot suara).

## 4. Alternatif yang ditimbang

1. **Teks tetap di kode, satu berkas sumber, hash dihitung saat boot.** Menutup "satu sumber" dan "hash" tanpa tabel dan API, tetapi teks final dari legal tetap butuh commit, build, dan deploy, sehingga SHA kandidat rilis yang sedang diuji berubah. Ditolak karena paket mensyaratkan teks final terpasang tanpa membangun ulang.
2. **Tabel yang bisa diubah, dengan riwayat perubahan.** Lebih mudah memperbaiki salah ketik. Ditolak karena bukti "teks mana yang disetujui" bergantung pada riwayat yang harus dijaga sendiri.
3. **Satu dokumen per pengaturan AI** (rancangan putaran 1). Ditolak setelah review: PR 2 butuh sekitar 18 dokumen yang hanya berbeda satu kalimat, dan bila pengaturan AI berganti, versi lama yang cakupannya cocok bisa berlaku lagi.
4. **Kalimat pertama yang memuat semua lokasi server** (rancangan putaran 2). Ditolak setelah review: kalimat "Mumbai, atau Amerika Serikat" terpilih untuk server yang hanya memakai Mumbai, dan kalimat sempit yang ditulis setelahnya tidak pernah terpakai. Cakupan sekarang satu nilai yang harus sama persis.
5. **Yang berlaku adalah yang terakhir dipasang menurut waktu.** Ditolak karena dua lingkungan yang memasang dalam urutan berbeda akan menampilkan teks berbeda. Nomor urut di dalam dokumen yang harus naik menghilangkan itu.
6. **Aplikasi gagal boot bila ada jenis tanpa teks yang cocok**, seperti pemeriksaan suara sekarang. Ditolak karena satu teks yang kurang akan mematikan seluruh aplikasi, termasuk bagian tanpa AI, dan perbaikannya (memasang teks lewat API) justru butuh aplikasi yang hidup. Diganti `status` di ringkasan, dan log galat saat boot di PR 2.
7. **Konfirmasi dengan hash dokumen saja** (rancangan putaran 2). Ditolak setelah review: hash itu sama di semua lingkungan, bisa dihitung tanpa memeriksa, dan tidak mencakup nomor serta keterangan legal.
8. **Teks sebagai Markdown atau HTML.** Lebih bebas. Ditolak karena layar harus merender HTML dari basis data (butuh pustaka pembersih), dan "tepat satu tempat untuk kalimat lokasi" tidak bisa diperiksa. Blok bertipe dirender sebagai teks biasa.
9. **Kalimat lokasi dirakit dari kata-kata di kode.** Selalu cocok dengan server. Ditolak karena kata-kata yang disetujui legal jadi ada di kode. Rancangan ini mengambil sisi baiknya: server yang memilih, tetapi kalimatnya dari dokumen dan nomornya ikut di kode teks.
10. **Mengisi katalog dengan teks lama.** Ditolak karena satu kode lama mewakili beberapa teks. Kode lama tetap di `core/consent` sampai PR 3.
11. **Menolak pemasangan bila kata lokasi tidak cocok.** Ditolak karena legal boleh memakai kata lain, dan penolakan yang keliru hanya bisa dibuka dengan mengubah kode. Diganti peringatan yang tidak memblokir.
12. **Penarikan versi** (tabel penarikan yang hanya bisa ditambah). Ditolak karena langkah 8 di 3.10 memberi hasil yang sama dengan satu pemasangan, tanpa menghidupkan lagi versi lama.

## 5. Nilai bawaan dan asumsi

- `[⚠️ BELUM TERVERIFIKASI]` Pengaturan AI tiap server (diperiksa di RV-0.7) belum diperiksa ulang untuk spek ini. Kode tidak bergantung padanya: cakupan server dibaca dari konfigurasi saat aplikasi dirakit.
- Cakupan server sebenar pengaturannya. Bila `BEDROCK_MODEL_ID` berupa ARN application inference profile, `config.ai.processing` mengikuti pernyataan operator di `BEDROCK_PROFILE_SCOPE`. Sebelum teks final dipasang, profil sumbernya dicocokkan dengan `aws bedrock get-inference-profile` (3.10 langkah 4).
- `config.ai.processing` juga dihitung saat `AI_PROVIDER=stub`. Di CI nilainya `in-region:ap-southeast-1`; dev yang menyalin `.env.example` mendapat `cross-region:global`. Di PR 1 ini hanya terlihat di jawaban API; PR 2 menyesuaikan komentar `.env.example`.
- `[⚠️ BELUM TERVERIFIKASI]` PR lain bisa menambah migrasi yang juga mengganti batasan `resource` di `platform_audit_logs`. Bila dua migrasi masing-masing menulis "nilai lama + nilainya sendiri", yang terakhir menang dan nilai lain hilang (pernah terjadi pada batasan `ai_usage_logs`). Per 25 Des belum ada PR terbuka yang mengubahnya. Test 6.2 gagal bila `consent.text` tidak lagi diterima, jadi ketahuan saat digabung.
- `[⏳ DITERIMA]` Setelah PR 1 saja, teks masih ada di lima layar dan kode versi masih di tiga tempat.
- `[⏳ DITERIMA]` Dua teks yang tampak sama bisa punya hash berbeda karena spasi ganda, spasi di tepi, atau huruf beraksen yang ditulis dengan dua karakter. Bedanya ketahuan saat hash dicocokkan dengan dokumen legal, jadi tidak ada aturan tambahan.
- Katalog tidak memakai cache. Membaca satu teks adalah satu kueri lewat kunci utama dan satu `JSON.parse` paling besar 32 kB.
- Batas ukuran dipilih longgar terhadap teks terpanjang sekarang (`PersetujuanTna.vue` termasuk bagian suara, sekitar 1,9 kB teks).
- Nama migrasi memakai jam 01.04 (dari nomor paket) supaya tidak bentrok dengan migrasi paket lain di tanggal yang sama.

## 6. Test (test-first)

Test 6.2 butir 1 adalah bukti temuan: sebelum PR ini teks baru tidak bisa dipasang tanpa mengubah kode. Test itu ditulis setelah migrasi terpasang (fase 1) dan sebelum kode katalog ada, sehingga gagal dengan 404 di `POST /api/platform/consent-texts?dryRun=1`; keluarannya dilampirkan di PR. Berkas test integrasi tidak meng-import modul baru, supaya gagalnya karena perilaku, bukan "Cannot find module". Dijalankan dari `apps/api` setelah migrasi:

```
DATABASE_URL=postgres://… DB_SCHEMA=ewi NODE_ENV=test npx jest tests/integration/consent-texts.test.js
```

### 6.1 Unit · `apps/api/tests/unit/consent-text-document.test.js`

Fixture di `apps/api/tests/fixtures/consent-texts/`: `uji-v1.json` (dokumen contoh 3.2) dan `uji-suara-v1.json` (dua kalimat lokasi: `asia-south1` "di Google Cloud wilayah Mumbai, India", dan `asia-south1,us-central1` dengan tambahan cadangan di Amerika Serikat). Hash yang diharapkan dihitung dengan perintah `jq` di 3.2, bukan dengan kode yang diuji, lalu ditulis tetap di test.

- Fixture sah dan hash-nya sama dengan nilai tetap. Hash tidak berubah bila kunci diacak, `sequence` diganti, atau draf dijadikan final; berubah bila satu karakter `text` atau urutan bloknya berubah. Spasi di berkas JSON tidak diuji, karena yang masuk ke `prepare` sudah berupa objek; bahwa `kind` ikut di-hash dibuktikan nilai tetap dari `jq`.
- Setiap baris tabel `details` di 3.6 punya satu kasus dengan pesan persis. Ditambah nilai batas: 60 dan 61 blok, 20 dan 21 butir, 8 dan 9 kalimat lokasi, 8 dan 9 `scopes`, teks 2000 dan 2001 karakter, `statement` 500 dan 501, `legalReference` 200 dan 201, `sequence` 0, 1, 999999, 1000000, dan 1,5.
- Beberapa masalah sekaligus dikembalikan sekaligus.
- Karakter tak terlihat: U+00A0, U+200B, U+202E, tab, baris baru, dan surrogate lepas ditolak; huruf beraksen, tanda pisah, dan emoji diterima.
- `textsOf`: satu teks per kalimat lokasi, berurutan, dengan kalimatnya terisi di blok `ai_location`; dua teks dari versi yang sama punya `textHash` berbeda; `textHash` sama dengan hasil `jq -cjS '{kind, blocks, statement}'`. Pemilihan kalimat menurut cakupan server diuji lewat API (6.2 butir 2 dan 3).
- `parseCode` atas kode dari `textsOf` kembali ke asalnya; `uji-v1`, `uji-v0.1`, `uji-v01.1`, `uji-v1.0`, `uji-v1.9`, `uji-v99999999999.1`, dan jenis tak dikenal → `null`. Setiap kode di `CONSENT_VERSIONS` dan `VOICE_CONSENT_VERSIONS`, serta tiga kode yang pernah dicabut (`tna-consent-id-v1.0`, `tna-voice-consent-id-v0.1`, `tna-voice-consent-id-v0.2`), → `null`.
- `locationWarnings`: kedua fixture tanpa peringatan, dan tiap bentuk peringatan di 3.6 punya satu kasus dengan pesan persis.

### 6.2 Integrasi (Postgres) · `apps/api/tests/integration/consent-texts.test.js`

Persiapan mengikuti `platform.test.js`: aplikasi dirakit dengan `createStores` dan `createApp`, token dibuat `sessionSigner(config, stores.authSessions).sign(…)`, dan flag `platform.console` dinyalakan dengan baris `feature_flags` di organisasi akun Admin Platform. Server dengan pengaturan AI lain dirakit dengan `makeConfig` dan variabel lingkungan yang sebenarnya: `BEDROCK_MODEL_ID=global.…` untuk profil global, `VOICE_LOCATION` dan `VOICE_PROVIDER` untuk suara.

Semua versi di test ini berjenis `uji` atau `uji-suara`, dengan nomor dimulai dari versi terbaru ditambah satu. Suite lain berjalan paralel di basis data yang sama dan tidak memakai kedua jenis ini. Organisasi ujinya memakai stempel acak, bukan `Date.now()`: pembersihan `platform.test.js` menghapus semua organisasi yang slug-nya berakhir stempel waktunya, dan dua suite bisa mulai di milidetik yang sama.

1. **Bukti temuan:** Admin Platform memeriksa dokumen (200, ada `confirm`, tidak ada yang ditulis), memasangnya (201), lalu karyawan organisasi lain membacanya lewat `GET /api/consent-texts/:code` dengan isi dan `textHash` yang sama, tanpa perubahan kode. Setelah versi berikutnya terbit, versi sebelumnya dan kalimat lokasi kedua tetap terbaca lewat kodenya masing-masing.
2. **Kalimat lokasi mengikuti pengaturan server (P0-2 di tingkat katalog):** versi `uji` yang sama memberi `currentCode` `.1` di server Singapura dan `.2` di server profil global. Versi `uji-suara` yang sama memberi `.1` untuk `VOICE_LOCATION=asia-south1`, `.2` untuk `asia-south1,us-central1`, dan `channel_off` untuk `VOICE_PROVIDER=none`. Cakupan server juga dikenali bila bukan yang pertama di `scopes`, dan katalog yang masih kosong memberi `no_version` untuk tiap jenis.
3. Versi terbaru tanpa kalimat untuk server ini: periksa dan pasang ditolak 409 `CONSENT_TEXT_SCOPE_MISSING`; bila dipasang lewat server lain yang cakupannya cocok, `status` di server ini `no_matching_location` walau versi lama punya kalimat yang cocok. Bila salurannya mati, dokumen tetap bisa dipasang.
4. Baris log audit platform tertulis dengan `resource = 'consent.text'`, `action = 'create'`, pelaku akun itu, dan `meta` sesuai 3.6.
5. Pasang ulang dokumen yang sama → 200 `created: false`, tidak ada baris log kedua. Nomor sama dengan isi beda, nomor dan isi sama dengan `legalStatus` beda, dan nomor yang terlewati (pasang N+2, lalu N+1) → 409 `CONSENT_TEXT_NOT_NEWER` beserta pesannya, juga saat memeriksa; isi lama tetap. `legalReference` yang diganti setelah terbit ditolak dengan kode yang sama.
6. Pasang tanpa `confirm`, dengan `confirm` dokumen lain, dengan `sequence`, `legalStatus`, atau `legalReference` yang diubah setelah diperiksa, dengan `confirm` dari server lain, dan setelah versi lain terbit di antaranya → 409 `CONSENT_TEXT_NOT_CHECKED`, tidak ada yang ditulis. `dryRun=yes` → 400.
7. Dokumen tidak sah → 400 dengan `details`.
8. Draf menggantikan final dan nomor melompat → `warnings` menyebutnya, pemasangan tetap berhasil, dan peringatannya ada di `meta`.
9. Di berkas sendiri, `consent-texts-table.test.js`: `UPDATE`, `DELETE`, dan `TRUNCATE` langsung ke tabel ditolak trigger. `INSERT` langsung dengan hash salah, `kind` berbeda dari dokumen, dokumen `{}` dengan hash yang benar, dan `final` tanpa rujukan ditolak batasan.
10. Gagal saat mencatat (aplikasi dirakit dengan `stores.platformLog.insert` yang menulis lalu melempar galat, pola `my-karyawan.test.js`) → 500, dan versi maupun baris lognya tidak tersimpan.
11. Dua `POST` bersamaan dengan dokumen dan `confirm` yang sama → satu 201 dan satu 200, satu baris katalog, satu baris log.
12. HR, Admin Organisasi, dan karyawan → 403 di kedua rute platform. Tanpa login → 401 di rute baca. Kode tidak ada, salah bentuk, dan `%00` → 404.
13. `GET /api/platform/consent-texts` memuat versi baru, cakupan server, dan status tiap jenis, dan tidak gagal bila ada baris berjenis tidak dikenal (`uji-lama-<stamp>`, ditulis langsung ke tabel).

Pembersihan di `afterAll` dalam mode pemeliharaan, seperti `platform-log.test.js`: baris `consent_texts` dan `platform_audit_logs` milik test ini, lalu organisasi ujinya.

### 6.3 Test yang sudah ada dan diperluas

- `apps/api/tests/unit/db-roles.test.js`: SQL hak role aplikasi memuat `consent_texts` di daftar hanya-tambah.
- `apps/api/tests/integration/db-app-role.test.js`: role aplikasi bisa INSERT dan SELECT `consent_texts`; UPDATE, DELETE, dan TRUNCATE ditolak oleh hak. Bila hak itu diberikan ke role aplikasi, trigger tetap menolak, juga dalam mode pemeliharaan. Barisnya berjenis unik per proses dan dihapus di `afterAll`.
- `apps/api/tests/integration/platform.test.js`: asersi "baris teratas log milik saya" diganti dengan mencari baris milik akun uji di `/log?limit=200`, karena suite lain juga menulis log audit platform secara paralel.
- `apps/web/e2e/super-admin.spec.ts` (test 5): baris log `consent.text` tampil sebagai "Teks persetujuan: uji-v2 diterbitkan".

### 6.4 Bukti di stack uji

Paket meminta bukti "teks baru terpasang lewat API di stack uji tanpa membangun ulang, dan versi lama tidak bisa diubah". Bukti diambil di stack lokal sementara (API dan Postgres dari commit PR, data `seed:dev`), dengan `curl` dan jenis `uji`; keluarannya dilampirkan di PR. Di stack yang sama `down` dicoba satu kali saat sudah ada baris log `consent.text`, cabang yang tidak ditempuh CI. Staging tidak disentuh.

## 7. Daftar perubahan file

Tiap fase ditutup dengan lint dan test hijau, kecuali test 6.2 butir 1 yang ditulis di awal fase 2 dan merah sampai fase 3.

**Fase 1, basis data**

- [x] baru · `apps/api/migrations/20261225010400-consent-texts.js` (3.5)
- [x] ubah · `apps/api/src/db/app-role.js`: `consent_texts` di `AUDIT_TABLES`, komentar daftarnya
- [x] baru · `apps/api/tests/integration/consent-texts-table.test.js` (6.2 butir 9)
- [x] ubah · `apps/api/tests/unit/db-roles.test.js`, `apps/api/tests/integration/db-app-role.test.js` (6.3)

**Fase 2, dokumen versi**

- [x] baru · `apps/api/src/core/consent-texts/document.js`
- [x] baru · `apps/api/tests/fixtures/consent-texts/uji-v1.json`, `uji-suara-v1.json`
- [x] baru · `apps/api/tests/unit/consent-text-document.test.js` (6.1)

**Fase 3, katalog dan API**

- [x] baru · `apps/api/src/core/consent-texts/store.js`, `index.js`, `routes.js`
- [x] ubah · `apps/api/src/db/stores.js`: `consentTexts: createConsentTextStore(sequelize)`
- [x] ubah · `apps/api/src/app.js`: perakitan (3.6)
- [x] ubah · `apps/api/src/modules/platform/routes.js`: dua rute `consent-texts`
- [x] baru · `apps/api/tests/integration/consent-texts.test.js` (6.2)
- [x] ubah · `apps/api/tests/integration/platform.test.js` (6.3)

**Fase 4, web**

- [x] ubah · `apps/web/src/screens/b12-super-admin/PlatformView.vue`: label dan rincian baris log `consent.text`
- [x] ubah · `apps/web/e2e/super-admin.spec.ts`: baris log contoh dan pemeriksaannya

**Fase 5, dokumen**

- [x] baru · `docs/adr/0006-katalog-teks-persetujuan.md`: teks persetujuan sebagai data platform yang hanya bisa ditambah, kalimat lokasi dipilih server, dan tiga aturan yang tidak dipakai (3.3 butir 10, 3.8)
- [x] ubah · `CONTEXT.md`: enam istilah pertama di 3.1
- [x] baru · `docs/ewi/teks-persetujuan.md`: format dokumen dan prosedur 3.10
- [x] ubah · `docs/ewi/database-role-dan-migrasi.md`: `platform_audit_logs` dan `consent_texts` di daftar tabel yang hanya SELECT dan INSERT bagi role aplikasi; daftar tabel di skrip deploy disamakan dengan `AUDIT_TABLES`; daftar pengaman turun merujuk `GUARDS`
- [x] baru · `docs/designs/rv-1-4-persetujuan.md` (spek ini), `docs/designs/egm/rv-1-4/` (ringkasan review dan keputusan tiap temuan, ditulis pembuat PR)

## 8. Risiko

| Risiko | Penanganan |
| --- | --- |
| Teks salah terpasang dan langsung berlaku untuk semua organisasi | Pasang dua langkah yang terikat pada server dan keadaannya, peringatan lokasi, dan `replaces`; pemulihan dengan satu pemasangan (3.10 langkah 8) |
| Pengaturan AI server diganti ke cakupan yang tidak ada di versi terbaru | Jenis itu tertutup, bukan menampilkan kalimat yang salah (3.3 butir 4). Dicegah langkah 9 di 3.10, terlihat sebagai `status` di ringkasan, dan mulai PR 2 sebagai log galat saat boot |
| `scopes` di dokumen tidak cocok dengan kalimatnya | Peringatan tempat (3.6) dan `aiLocation` di samping `serverScope` saat memeriksa. Keputusan akhirnya tetap pada orang |
| Basis data dipulihkan dari backup lama | Versi setelah backup hilang; dipasang ulang dari arsip (3.10 langkah 6) |
| Hak role di server berbeda dari daftar di kode | Trigger menolak perubahan apa pun hak rolenya; daftar di skrip deploy disesuaikan bersama berkas infra (3.5) |
| Migrasi lain mengganti batasan `resource` tanpa `consent.text` | Test 6.2 gagal; periksa saat rebase |
| Bentrok saat digabung | `app.js` juga diubah PR #83 dan #93, perubahan di sini beberapa baris. Nomor ADR 0006 diganti bila sudah dipakai; `docs/adr` sudah punya dua berkas bernomor 0005. Berkas yang sering bentrok antarpaket (`db/lna-stores.js`, `modules/ina/index.js`, `TinjauanView.vue`, `ImprovementNeedsView.vue`) tidak disentuh |

## 9. Di luar cakupan dan lanjutan

**PR 2 (empat layar).** Katalog mendapat `current(kind)`, teks yang berlaku untuk satu jenis. Tiap sesi menyebut kodenya lewat `consentVersionRequired`, yang sudah ada di jawaban sesi (`modules/interviews`, `cca`, `dna`, `lim`, dan `my`). Layar mengambil teks lewat `GET /api/consent-texts/:code`, merender blok sebagai teks biasa (tanpa `v-html`), mengisi isian dari data sesi, dan mengirim kode itu saat setuju. Server menerima persetujuan hanya untuk kode yang berlaku, dan mencatat kode, `textHash`, dan nilai isiannya di log audit organisasi, supaya satu persetujuan tetap berarti satu teks. Kalimat untuk profil global memakai draf legal ("pemrosesannya bisa terjadi di pusat data AWS di negara lain, termasuk Amerika Serikat dan Eropa"). Bukti: test gagal bila kalimat lokasi berbeda dari pengaturan model.

Jenis dan isian yang ditambahkan ke `KINDS`:

| Jenis | Arti dan layarnya sekarang | Isian |
| --- | --- | --- |
| `tna` | Wawancara akar masalah Training Needs, `PersetujuanTna.vue` | tidak ada |
| `tna-kompetensi`, `tna-target` | Varian topik wawancara yang sama | nama kompetensi; jenis dan nama target |
| `tna-suara` | Menjawab wawancara Training Needs dengan suara, `PersetujuanTna.vue` | tidak ada |
| `tna-dampak` (PR 3) | Wawancara ulang setelah tindakan perbaikan (ukur dampak), `PersetujuanTna.vue` | nama kompetensi atau target |
| `cca-pimpinan`, `cca-karyawan` | Wawancara Core Competencies, `b10-core-competencies/InterviewSession.vue` | jumlah pertanyaan, durasi |
| `lim` | Wawancara ulang hasil pelatihan, `b15-lim/ReinterviewSession.vue` | jumlah pertanyaan, daftar kompetensi |
| `dna-validasi`, `dna-posisi` | Wawancara kebutuhan pengembangan untuk atasan dan karyawan, `b4-dna/DnaInterviewSession.vue` | jabatan, jumlah pertanyaan, durasi, jumlah modul, jumlah modul yang dibahas |
| `ina` (RV-3.26) | Verifikasi tindakan perbaikan, `b9-ina/ActionVerificationView.vue` | tidak ada |

Yang juga perlu ditangani PR 2:

- **Draf awal lewat migrasi data**, supaya wawancara tidak tertutup setelah deploy. Migrasi menyimpan bentuk kanonik dan hash sebagai nilai tetap (test memastikan `prepare()` menghasilkan nilai yang sama), dan menulis log audit platform tanpa pelaku. Kolom "Pelaku" di layar log menampilkan "Akun dihapus" untuk baris seperti itu dan perlu disesuaikan.
- **Pengaman turun** di `undo-guard.js`: `down` ditolak bila ada versi sungguhan yang dipasang lewat API atau persetujuan yang menunjuk versi di katalog. Untuk itu tabel mendapat kolom `source` yang membedakan versi dari API dan dari migrasi. Jenis latihan tidak dihitung.
- **Isi draf.** Kalimat fakta selain lokasi AI dicocokkan dengan sistem saat drafnya ditulis; yang tidak punya mekanisme tidak dibawa ke katalog (OC-1.4, B-6). Tabel klaim lengkapnya di PR 3.
- **Memulihkan versi lama.** Setelah basis data dipulihkan dari backup, versi yang tidak punya kalimat untuk pengaturan server sekarang ditolak saat dipasang lagi, dan hanya tersisa di arsip (3.10 langkah 6). Untuk jenis yang sungguhan, PR 2 memutuskan apakah arsip cukup, atau perlu cara memasangnya kembali sebagai riwayat.
- **Log galat saat boot** untuk tiap jenis yang `status`-nya `no_version` atau `no_matching_location`.
- **Pemeriksaan boot suara** di `env.js` membaca konstanta di kode, jadi lokasi suara baru masih butuh ubah kode sampai pemeriksaan itu membaca katalog.
- **Sesi suara yang sedang berjalan** diperiksa ulang berkala (`modules/voice`). Versi suara baru tidak boleh memutus percakapan yang sedang berlangsung; persetujuan ulang diminta saat sesi dilanjutkan.
- **Balasan modul lain.** Hanya `modules/interviews` yang memakai `CONSENT_TEXT_PENDING`; `cca`, `dna`, dan `lim` menjawab 400 `CONSENT_VERSION_INVALID` untuk kode apa pun yang tidak berlaku. PR 2 menyamakannya dengan 3.3 butir 4.

**PR 3 (persetujuan ulang).** Sesi berjalan yang kodenya bukan kode yang berlaku diminta setuju ulang, kecuali `textHash`-nya sama (draf yang disahkan tanpa perubahan). Analisis sesi yang sudah selesai juga memeriksa bahwa kalimat lokasi pada kode yang disetujui cocok dengan cakupan server sebelum memproses percakapan. Lampirannya: tabel kode lama ke baru, dan tabel klaim (tiap kalimat fakta dipasangkan dengan mekanisme dan test, atau prosedur manual bertanda tangan). Kode lama di `core/consent` dan konstanta web dipensiunkan.

**Paket lain.** Hash di baris tiap persetujuan dan pemeriksaan saat boot yang lengkap: RV-3.12. Teks final dari legal: RV-2.3, dipasang lewat API ini.

**Tidak direncanakan.** Teks per tenant (misalnya nama perusahaan dan kontak HR di dalam teks) dan teks dalam bahasa lain.

## 10. Triase review

Dua putaran review egm pada 25 Des. Putaran 1: lima lensa (pemahaman, zoom out, desain, kesiapan implementasi, kecocokan dengan kode), 67 temuan. Putaran 2, jatah satu ulangan karena ada temuan berat: tiga lensa (pemahaman, desain, kesiapan implementasi), 38 temuan. Yang mengubah rancangan:

| Perubahan | Putaran | Lensa yang mengusulkan |
| --- | --- | --- |
| Satu versi memuat semua kalimat lokasi; hanya versi terbaru yang bisa berlaku | 1 | zoom out, desain |
| Hash dokumen tanpa keterangan legal dan nomor urut | 1 | zoom out, desain |
| Kode teks diturunkan dari jenis dan nomor urut; daftar kode lama tidak diperlukan lagi | 1 | zoom out |
| Pasang dua langkah, `replaces`, dan peringatan lokasi yang tidak memblokir | 1 | desain, zoom out |
| Teks suara tidak boleh menyebut lokasi wawancara ketik | 1 | zoom out, desain, kode |
| Mode pemeliharaan hanya untuk pemilik tabel; batasan dokumen menolak kunci yang hilang | 1 | desain, zoom out, kode, kesiapan |
| Adapter penyimpanan di memori dihapus; perilaku penyimpanan diuji di Postgres | 1 | zoom out |
| Fase kerja, tabel pesan galat, nilai batas, dan isi fixture | 1 | kesiapan |
| Cakupan server satu nilai yang harus sama persis; satu cakupan hanya di satu kalimat | 2 | desain (temuan berat) |
| `textHash` untuk teks yang dibaca, terpisah dari hash dokumen | 2 | desain, pemahaman |
| `confirm` terikat pada nomor, keterangan legal, versi terbaru, dan server; pemasangan dikunci per jenis | 2 | desain, pemahaman |
| PR 1 hanya memuat jenis latihan; jenis sungguhan, kolom `source`, dan pengaman turun pindah ke PR 2 | 2 | desain, pemahaman |
| `status` per jenis, prosedur sebelum mengganti pengaturan AI, dan log galat saat boot di PR 2 | 2 | desain, pemahaman |
| Teks peringatan, pola kode, urutan pesan galat, dan cara test memasang serta membersihkan baris | 2 | kesiapan |

Setelah kodenya selesai, perubahannya direview sekali dengan empat lensa (standar repo, kesesuaian dengan spek, kecocokan dengan kode, kesiapan implementasi). Tidak ada temuan yang mengubah rancangan. Yang berubah: prosedur ditulis ulang, empat test ditambah, dan spek ini disamakan dengan kode.

Keputusan untuk tiap temuan ada di `docs/designs/egm/rv-1-4/goldfish_review_report.md`.
