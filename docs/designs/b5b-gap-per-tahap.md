# B5b Gap per tahap Plan–Evaluate dan Curriculum Mismatch

Status: draf v1, 10 Des 2026. Thread "Tutup gap uji TNA terhadap BRD". Keputusan user 10 Des 09.24 WIB: "bangun sebelum
uat". Base: `claude/project-thread-8m4hk7` (PR #72). Uji acuan: `docs/designs/uji-tna-brd.md` (UJI-TNA-05, 05b, 06).

## 1. Tujuan

BRD TNA (Functional Scope, Gap Identification, AC TNA; usulan amandemen butir 4, 6, 9) meminta:

1. **Competency Lag per tahap** alur kerja Plan, Organize, Implement, Monitor, Evaluate (POIME).
2. **Tahap dengan gap terbesar** dibanding standar DACUM, untuk tim dan per karyawan (AC TNA, dibandingkan rescoring ETA).
3. **Curriculum Mismatch**: gap yang tidak punya materi di katalog dilaporkan ke HR sebagai kebutuhan materi baru (BT-10).

Kode sekarang menghitung gap per kompetensi saja (`competencyGaps`, spek B5 R2–R4) dan kamus tidak punya dimensi tahap.

Di luar cakupan (tetap dilaporkan sebagai gap): wawancara yang menggali tiap tahap, pemilihan modul per learner (BT-3)
selain yang sudah dilakukan Learning Intervention, Pareto berbobot kepentingan (BT-30), label bukti pemahaman/eksekusi
(BT-7), dimensi Job Function pada lag (BT-8), handoff otomatis ke EliteMentor.

## 2. Flag

`tna.stage_lag` (`FLAGS.TNA_STAGE_LAG`), default mati. Mati = perilaku sekarang persis: kolom Tahap tidak tampil di
template impor, endpoint baru 403 `FEATURE_DISABLED`, kartu baru tidak dirender. Endpoint juga butuh `tna.gap_board`.

## 3. Data dan migrasi

Migrasi `20261210000100-tna-tahap-kompetensi`:

```sql
ALTER TABLE lna_competencies ADD COLUMN stage varchar(16)
  CHECK (stage IN ('plan','organize','implement','monitor','evaluate'));
-- down: ALTER TABLE lna_competencies DROP COLUMN IF EXISTS stage;
```

Nullable: kompetensi tanpa tahap tetap dihitung di papan gap biasa, tidak ikut lag per tahap, dan dihitung sebagai
`untaggedCompetencies`.

## 4. Impor kamus (kolom Tahap)

Jenis impor `dna_competencies` mendapat field `stage`, judul **Tahap**, alias `tahap kerja`, `tahapan`, `poime`, `stage`,
`flag: 'tna.stage_lag'`. Nilai diterima (tanpa beda huruf besar/kecil): plan/perencanaan, organize/pengorganisasian,
implement/implementasi/pelaksanaan, monitor/pemantauan, evaluate/evaluasi. Nilai lain ditolak:
"Tahap harus Plan, Organize, Implement, Monitor, atau Evaluate".

Baris untuk kompetensi yang sudah ada dan menambah/mengubah Tahap memperbarui kolom itu lewat `updateCompetency` dan
**mereset pengesahan** seperti kolom lain (aturan A7 tidak dikecualikan; keputusan triase review, bagian 11 butir 1).
Akibatnya, setelah impor ulang kamus dengan kolom Tahap, HR perlu mengesahkan ulang sekaligus lewat aksi sahkan kamus
yang sudah ada (`approveDictionary`). Papan gap kosong untuk kompetensi itu sampai disahkan ulang; ini dicatat di
rencana rilis bagian 10.

## 5. Aturan hitung (fungsi murni di `modules/tna/gaps.js`)

Urutan tahap tetap: `STAGES = ['plan','organize','implement','monitor','evaluate']`.

- **S1 Lag tahap tim** = rata-rata `gap` baris kompetensi (hasil `competencyGaps`, sudah dalam cakupan pemanggil) yang
  bertahap itu, 2 desimal. Tahap tanpa kompetensi bertahap: `lag: null`. [⚠️ aturan agregasi default: rata-rata; alternatif
  jumlah atau maks belum diputuskan BRD]
- **S2 Tahap gap terbesar tim** = tahap dengan lag tertinggi > 0. Seri: jumlah `importance` kompetensi tahap itu
  terbesar, lalu urutan POIME. Semua lag 0/null: `null`.
- **S3 Lag tahap per karyawan** = rata-rata `max(0, requiredScore − skor terbaru)` atas kompetensi bertahap yang sudah
  disahkan dan sudah dinilai untuk orang itu. Tahap terbesar per karyawan memakai aturan S2 dengan importance kompetensi
  yang dinilai. Karyawan tanpa penilaian bertahap: `largestStage: null`.
- **S4 Curriculum Mismatch** = baris kompetensi dengan `gap > 0` yang tidak punya satu pun item katalog aktif (sumber
  apa pun) terpetakan ke kompetensi itu (`lna_catalog_item_competencies`). Urut seperti papan gap (gap menurun).

Baris kompetensi dari `competencyGaps` membawa `stage` dan `importance` tambahan (perubahan aditif).

## 6. Endpoint

Dipasang di `gap-routes.js` (sudah di balik auth, tenantContext, `requireSubmodule('tna')`), peran HR/Admin ETA/atasan,
cakupan sama dengan papan gap (`scopeFor`, RG-3).

| Metode | Path | Respons `data` |
|---|---|---|
| GET | `/api/tna/gaps/stages` | `{ stages: [{ stage, label, lag, competencies, gapCompetencies, importance }], largestStage, untaggedCompetencies, learners: [{ id, name, largestStage, lags: { plan: n|null, … } }] }` |
| GET | `/api/tna/gaps/curriculum-mismatch` | `{ rows: [{ competencyId, code, name, stage, gap, gapPct, peopleWithGap }], total }` |

`learners` memuat data individu, jadi pembacaan dicatat `audit.readIndividual(req, 'tna.stage_lag', { employeeIds })`.
Query `jobRoleId` diterima seperti papan gap. Atasan hanya melihat anggota timnya (diri sendiri tidak dihitung bila tidak
punya kompetensi, sama dengan papan gap).

## 7. Layar

Tab **Ringkasan** Training Needs (HR dan atasan), hanya bila flag menyala, di bawah kartu yang ada:

- Kartu "Competency Lag per tahap": lima baris POIME berurutan, tiap baris label tahap, `UiProgressBar` (label
  aksesibel "Lag Plan: 0,2"), angka lag, dan tanda "Gap terbesar" pada tahap S2. Teks bila belum ada tahap: "Kamus belum
  punya data tahap. Impor kolom Tahap di kamus kompetensi."
- Tabel "Tahap gap terbesar per karyawan" (`UiDataTable`, caption tersembunyi): Karyawan, Tahap gap terbesar, lima kolom lag.
- Kartu "Curriculum Mismatch": daftar kompetensi gap tanpa materi (kode, nama, tahap, gap) dan kalimat "Gap ini belum
  punya materi di katalog. Siapkan materi baru atau pilih vendor." Kosong: "Semua gap sudah punya materi di katalog."

Mockup Pak Eji tidak punya layar ini, jadi tampilan memakai komponen dan token UI yang ada tanpa mengubah layar lain.
modern-web-guidance: tabel semantik, label progress, heading berurutan (h2 di kartu), tidak ada informasi yang hanya
lewat warna (tanda "Gap terbesar" berupa teks).

## 8. Uji

- Unit `tests/unit/tna-acuan.test.js`: UJI-TNA-05/05b/06 menjadi uji nyata memakai data acuan (`HARAPAN.lagPerTahapHr`,
  `tahapGapTerbesarHr`, `tahapGapTerbesarPerLearner`, `curriculumMismatch`), plus kasus seri dan tahap tanpa kompetensi.
- Unit impor kamus: kolom Tahap diterima/ditolak, sinonim Indonesia dipetakan, kolom tersembunyi bila flag mati.
- Integrasi `tests/integration/tna-acuan.test.js`: impor kamus dengan kolom Tahap → endpoint stages (HR, atasan, flag
  mati 403) dan curriculum-mismatch (katalog acuan berisi materi ST-A2 dan ST-B3).
- Migrasi naik-turun-naik di CI.
- E2E web (mock API): kartu tampil bila flag menyala, tidak tampil bila mati; tahap terbesar bertanda teks.
- Regresi gerbang: TNA-05 (lag per tahap + tahap terbesar di layar HR), TNA-06 (Curriculum Mismatch di layar HR).

## 9. Daftar perubahan

- [x] migrasi `20261210000100-tna-tahap-kompetensi.js`
- [x] `src/core/flags/index.js` flag `tna.stage_lag`
- [x] `src/db/lna-stores.js` kolom `stage` di COMPETENCY_COLS/create/update; `catalog.coveredCompetencyIds`
- [x] `src/modules/imports/kinds/competencies.js` field Tahap
- [x] `src/modules/tna/gaps.js` S1–S4
- [x] `src/modules/tna/gap-routes.js` dua endpoint
- [x] web: `screens/b5-tna` api + kartu Ringkasan
- [x] fixture acuan: kolom tahap + katalog; seed regresi; kasus TNA-05/06
- [x] `scripts/demo-flags.js`: flag baru TIDAK dimasukkan (staging/demo tidak berubah tanpa keputusan)

## 10. Rencana rilis ke UAT

Butuh: review Andrian (migrasi + kode bersama, CLAUDE.md aturan 7), gabung PR #72 lalu PR ini ke scbrmb → dev → main,
deploy staging, nyalakan flag `tna.stage_lag` di tenant UAT, impor ulang kamus SD L1 dengan kolom Tahap (pemetaan 48
kompetensi ke tahap belum ada; pemiliknya perlu ditentukan user), lalu HR mengesahkan ulang kamus (bagian 4).

## 11. Triase review spek dan diff

| # | Temuan | Keputusan |
|---|---|---|
| 1 | Pengecualian A7 untuk kolom Tahap melemahkan aturan pengesahan | Diterima: A7 tetap berlaku; HR sahkan ulang sekaligus (bagian 4) |
| 2 | S1 (lag tim = rata-rata gap kompetensi) dan S3 (lag per karyawan) bisa menunjuk tahap berbeda | Dicatat: AC BRD "tahap gap terbesar vs rescoring ETA" dibandingkan per karyawan (S3); S1 untuk papan tim |
| 3 | S4 memakai gap tim, bukan gap per karyawan | Dicatat: Curriculum Mismatch = laporan ke HR (BT-10); pemilihan modul per karyawan (BT-3) tetap UJI-TNA-06b tertunda |
| 4 | Pengelompokan per Job Role belum ada | Ditunda: POC hanya SD L1; dicatat untuk tiket lanjutan |
| 5 | Endpoint tahap memuat data individu | Diterima: audit `readIndividual` resource `tna.stage_lag` hanya bila ada daftar karyawan |
| 6 | Galat endpoint tahap jangan menjatuhkan papan gap | Diterima: panel memuat datanya sendiri, galat tampil di panel (e2e) |
| 7 | Penanda tahap terbesar hanya warna | Diterima: chip teks "Gap terbesar" + label batang "Lag Evaluate: 1,6" |
| 8 | Seri tahap | Diterima: kepentingan lebih besar, lalu urutan POIME (S2), diuji unit |
| 9 | Flag baru masuk demo | Ditolak: flag tidak masuk `demo-flags.js`; hanya tenant `acuan` di seed regresi |
| 10 | Kolom Tahap terlihat saat flag mati | Diterima: field ber-`flag`, disembunyikan dan diabaikan bila mati (unit impor) |

Triase review diff (egm-design, code review Standards dan Spec, 10 Des):

| # | Temuan | Keputusan |
|---|---|---|
| 11 | Panel menyuruh impor ulang padahal kamus bertahap hanya menunggu pengesahan/penilaian | Diterima: API kirim `taggedCompetencies` (atas kamus anggota, tanpa syarat pengesahan); layar tampilkan "Sahkan kamus dan lengkapi hasil asesmen" (e2e) |
| 12 | `untaggedCompetencies` hanya menghitung baris dinilai | Diterima: dihitung atas kompetensi disahkan di kamus anggota |
| 13 | Section tanpa nama aksesibel saat memuat/galat | Diterima: `aria-label` tetap + `aria-busy` saat memuat |
| 14 | Kolom tahap terbesar diurutkan alfabet | Diterima: kolom tidak bisa diurutkan |
| 15 | Skor 0-100 tampil dengan "%" | Diterima: `gapScore(gapPct)` tanpa "%" (P8 R4) |
| 16 | JSDoc `findForCompetency` tergeser | Diterima: dipindah |
| 17 | Komentar B4 "baris yang sudah ada selalu ditolak" basi karena Tahap | Diterima: komentar diperbarui; perilaku sesuai bagian 4 (A7 tetap) |
| 18 | Endpoint memakai `scopeFor` lewat `membersInScope`, bukan `visibleEmployeeScope()` | Ditunda: pola sama dengan endpoint B5 lain; penyeragaman = tiket terpisah, perlu Andrian |
| 19 | Rantai members→assessments→competencyGaps berulang; daftar 5 tahap di 4 tempat; kunci flag string | Ditunda: refactor kecil setelah UAT; CHECK migrasi dan UI memang perlu salinan sendiri |
| 20 | `self`, catatan kompetensi tanpa tahap, `gapPct`/orang di daftar mismatch melebihi spek | Diterima sebagai bagian spek (bagian 6-7 dianggap diperluas) |
| 21 | Uji unit belum menjalankan penyembunyian kolom saat flag mati | Sebagian: integrasi tenant b membuktikan nilai diabaikan; `kindView` tidak diekspor, uji langsung ditunda |
| 22 | Uji integrasi SPV-A memakai angka tertulis, bukan HARAPAN | Ditunda: angka dicek tangan (spec axis menghitung ulang sama) |
