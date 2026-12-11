# PK-U7: format impor kinerja OKR yang sederhana

Status: v2, 11 Des 2026 (setelah review spek egm, triase di bagian 7). Thread "Sederhanakan format impor kinerja OKR". Base: `claude/project-thread-zb738a` (PR #76, rantai #72 → #75 → #76).
Sumber: rencana perbaikan UAT 11 Des bagian 4 (GDoc `1alOgZVAMs9aov5GcuhXLPG_knCSJ3sRgtKlYSr9Bdns`, salinan `elgos-eksekusi/uat-11des/rencana-perbaikan-uat-11des.html`), analisa UAT §3 butir 4 dan transkrip 1:35:00–1:41:25 (`elgos-eksekusi/uat-11des/`).

## 1. Tujuan

Abdan (HR Elitery) bisa mengunggah ekspor OKR HappyFive per kuartal langsung ke impor **Kinerja KPI/OKR/SLA** (`tna_performance`) tanpa menambah kolom buatan ELGOS.

**Keputusan user D2 (kartu 11 Des):** format sederhana diterima, jenis metrik opsional.

- Kolom wajib: ID Karyawan (atau Email, seperti semua impor karyawan), **Nama OKR**, **Target**, **Realisasi**, **Periode**. Periode wajib per baris, tetapi boleh dari kolom berkas atau isian layar, jadi kolomnya tidak wajib dipetakan (F6).
- Kolom opsional: Jenis Metrik (kosong = `okr`), Tipe Nilai (kosong = `angka`), Arah (kosong = aturan tersimpan, lalu lebih tinggi lebih baik), Toleransi (kosong = aturan tersimpan, lalu 0), Satuan.
- Aturan promosi T6 (`settings.dna.promotion.metricTypes`, default `['okr','kpi','sla']`, PR #75) tetap menghitung jenis metrik yang ada di data saja.

Di luar cakupan: memindah impor ke menu Admin (D4, thread PK-U4, branch `claude/project-thread-15lhd0`); perubahan layar web. Paket ini hanya parser, validasi, dan template di API.

## 2. Perubahan perilaku

| # | Sebelum | Sesudah | Alasan |
|---|---|---|---|
| F1 | Jenis Metrik wajib; kosong ditolak "Jenis Metrik harus okr, kpi, atau sla" | Opsional; kosong = `okr`. Nilai yang diisi tetap harus okr/kpi/sla | D2 |
| F2 | Judul kolom "Nama Metrik" | "Nama OKR" (wajib). Berkas lama berjudul "Nama Metrik" tetap terpetakan lewat sinonim | D2: peserta menyebutnya nama OKR/goal |
| F3 | Urutan template: identitas, Jenis Metrik, Nama, Tipe Nilai, Target, Realisasi, Arah, Toleransi, Satuan, Periode | Identitas, Nama OKR, Target, Realisasi, Periode, lalu kolom opsional | Template baru: kolom wajib di depan. Lembar Petunjuk menandai kolom opsional "Tidak" beserta default-nya |
| F4 | Sinonim `goal` dipetakan ke Target; alias `name` | Alias Nama OKR berurutan `nama metrik` (berkas lama), `key result`, `kr`, `goal`, `goal name`, `nama goal`, `nama okr`, `objective`, `okr`, `metrik`, `nama kpi`, `indikator`; Target mendapat `target value`, `nilai target`; Realisasi mendapat `current value`, `progress`, `nilai akhir`, `hasil akhir`; Periode mendapat `quarter`, `kuartal`, `triwulan`, `cycle`, `siklus`, `q` | Di HappyFive "goal" adalah nama OKR (transkrip 1:38:27–1:38:34). Urutan alias = prioritas (`mapping.js` memakai alias pertama yang ada di berkas), jadi berkas berkolom Objective + Key Result memetakan Key Result (review egm #3). Alias `name` dibuang supaya kolom "Name" (nama karyawan) tidak terambil (review egm #4). Pemetaan tetap hanya saran; HR bisa mengubahnya di layar pemetaan |
| F5 | Periode disimpan apa adanya | Periode kuartal dinormalkan ke `YYYY-Qn` oleh `values.period()`, untuk kolom berkas **dan** isian layar/`POST /tna/performance/import` (keduanya lewat `validate`): `Q1 2026`, `2026 Q1`, `Q1-2026`, `Q1/2026`, `2026-q1`, `TW1 2026`, `TW I 2026`, `Triwulan 1 2026`, `Triwulan I 2026`, `Kuartal 1 2026` → `2026-Q1` (pola: penanda `q`/`tw`/`triwulan`/`kuartal`/`quarter`, nomor 1–4 atau I–IV, tahun 4 digit sebelum atau sesudah). Kuartal tanpa tahun (`Q1`, `TW 2`) **ditolak**: "Periode kuartal harus menyertakan tahun, mis. Q1 2026 (tertulis "…")". Teks yang tampak seperti kuartal tetapi tidak cocok pola (`Q5 2026`, `Q1 26`, `Quarter 1 FY2026`, `2026 Q5`) **ditolak**: "Periode kuartal tidak dikenali, tulis mis. Q1 2026". Isian Periode di layar yang salah dihentikan sekali di `checkOptions`, bukan per baris. Format lain (mis. `2026-11`) tetap apa adanya | T6 memilih periode terbaru per jenis metrik dengan perbandingan teks: `Q4 2025` > `Q1 2026` secara teks, sehingga kuartal lama dianggap terbaru. `2026-Q1` < `2026-Q2` < `2027-Q1` benar |
| F4b | Pesan galat "Nama Metrik wajib diisi", "Arah/Toleransi KPI ..." | "Nama OKR wajib diisi", "Arah/Toleransi metrik ..." | Istilah sama dengan judul kolom |
| F4c | — | Baris tanpa Jenis Metrik: bila tidak ada aturan tersimpan `okr\|<nama>` tetapi ada **tepat satu** aturan tersimpan `kpi`/`sla` dengan nama sama, jenis itu dipakai (arah/toleransi ikut). Lebih dari satu = `okr` | Review egm #2: berkas sederhana untuk metrik yang dulu diimpor sebagai KPI berarah "lebih rendah" tidak boleh diam-diam dinilai "lebih tinggi" dan membuat gap ganda |
| F6 | Periode wajib dari kolom atau isian layar | Tetap (kolom Periode atau isian "Periode (bila kolom kosong)"). Kolom Periode tidak dijadikan wajib dipetakan supaya berkas tanpa kolom periode + isian layar tetap jalan | Keputusan D2 menyebut periode wajib; aturan C5 yang ada sudah menolak baris tanpa periode |

T6 (F7): `okrAchievement()` (`modules/dna/career.js`) sudah memfilter ke jenis yang dikonfigurasi lalu merata-rata baris yang ada. Periode terbaru dihitung per jenis yang punya baris. Jadi berkas yang hanya berisi OKR menghasilkan pencapaian dari OKR saja, tanpa mensyaratkan KPI/SLA. `[⚠️ BELUM TERVERIFIKASI]` sebelum paket ini, tidak ada test yang mengunci perilaku "hanya OKR dengan default tiga jenis" dan "satu jenis punya periode lebih baru dari jenis lain". Paket ini menambah test unit untuk keduanya. Tidak ada perubahan kode di `career.js` kecuali test membuktikan sebaliknya. **Hasil:** dua test baru di `dna-career.test.js` lulus tanpa mengubah `career.js`, jadi T6 tidak mewajibkan ketiga jenis.

## 3. Data, migrasi, flag

Tidak ada flag baru: ini perubahan perilaku impor yang sudah ada dan kompatibel ke belakang (semua berkas yang lolos sebelumnya tetap lolos dengan hasil sama, kecuali kuartal tanpa tahun dan normalisasi kuartal F5), bukan fitur baru (CLAUDE.md aturan 3). Pengecualian yang disengaja: (1) judul kolom `Goal` dulu disarankan ke Target, sekarang ke Nama OKR (di HappyFive goal = nama OKR); (2) kolom berjudul `Name` tidak lagi disarankan ke Nama OKR. Keduanya hanya saran pemetaan otomatis: HR bisa memetakan ulang di layar, dan template ELGOS tidak pernah memakai judul itu.

Tidak ada migrasi. `lna_performance_records.metric_type` sudah menerima `okr`. Aturan KPI tersimpan (`lna_kpi_rules`) tetap berkunci `metricType|metricKey`. Baris tanpa Jenis Metrik memakai jenis hasil F4c (aturan tersimpan dan baris sebelumnya di berkas yang sama), lalu aturan jenis itu.

## 4. Risiko dan asumsi

- `[⏳ DITERIMA]` Data lama tidak dinormalkan (review egm #1). Bukti: semua berkas kinerja yang pernah dipakai (UAT 11 Des `berkas-impor/final/1d ...`, regresi `bangun.mjs`, demo) memakai periode bulan `2026-11`, dan staging baru diisi data UAT 11 Des. Bila kelak ada tenant dengan periode kuartal teks bebas, migrasi data menyusul.
- `[⏳ DITERIMA]` Tenant yang mengatur `dna.promotion.metricTypes` tanpa `okr` tidak menghitung baris format sederhana di promosi (review egm #7). Default `['okr','kpi','sla']` mencakupnya; setelan itu hanya diubah ETA.
- Dasar Nama OKR wajib: kartu D2 dan transkrip 1:38:27–1:38:54 ("per OKR-nya ... per karyawan ada sepuluh"); ringkasan analisa §3 butir 4 yang tidak menyebut nama ditimpa keputusan D2.

- `[⚠️ BELUM TERVERIFIKASI]` Judul kolom asli ekspor HappyFive belum ada (contoh dari Abdan masih ditunggu, rencana §6). Sinonim F4 adalah tebakan dari transkrip; layar pemetaan tetap jadi jaring pengaman.
- `[⚠️ BELUM TERVERIFIKASI]` Bila HappyFive mengekspor "progress" sebagai persen capaian (bukan nilai realisasi), HR mengisi Target 100 dan Tipe Nilai persen. Dicatat di Petunjuk template.
- `[⏳ DITERIMA]` Periode bulan (`2026-11`) dan kuartal (`2026-Q4`) dicampur dalam satu jenis metrik akan dibandingkan sebagai teks (`2026-Q4` > `2026-12`). Untuk pilot satu sumber (HappyFive per kuartal) tidak terjadi. Test unit mengunci normalisasi kuartal.
- Template lama (dengan Jenis Metrik terisi) tetap valid: semua kolom lama masih dikenali.

## 5. Test yang ditulis lebih dulu (TDD)

Unit `apps/api/tests/unit/imports.test.js`:
- Baris tanpa Jenis Metrik → `metricType: 'okr'`, arah `higher`; baris dengan `KPI` tetap `kpi`; nilai `nps` tetap ditolak.
- Pemetaan: berkas `ID Karyawan, Nama OKR, Target, Realisasi, Periode` lolos `checkMapping` tanpa Jenis Metrik; berkas lama `Nama Metrik` terpetakan; ekspor bergaya HappyFive (`Employee ID, Goal, Target Value, Current Value, Quarter`) terpetakan otomatis.
- Normalisasi periode kuartal (F5) dan periode bulan tidak berubah; kuartal tanpa tahun ditolak; isian layar ikut dinormalkan.
- F4c: aturan KPI tersimpan tunggal dipakai untuk baris tanpa Jenis Metrik.
- Berkas Objective + Key Result memetakan Key Result; kolom `Name` tidak terpetakan ke Nama OKR (field `matchKey: false` di `mapping.js`: kunci internal `name` tidak dipakai sebagai sinonim judul).
- Test integrasi lama yang memakai judul `Goal` sebagai Target diganti judul `Target` (F4).
- Urutan dan status wajib field template (F3).

Unit `apps/api/tests/unit/dna-career.test.js` (T6, F7):
- Hanya baris OKR dengan default tiga jenis → pencapaian OKR, tidak null.
- OKR periode `2025-Q4` dan `2026-Q1` plus KPI periode `2026-11`: OKR memakai `2026-Q1` (rata-rata OKR 100 dan KPI 80 = 90), jadi tiap jenis memakai periode terbarunya sendiri.

Integrasi `apps/api/tests/integration/imports.test.js` (Postgres): unggah CSV format sederhana lima kolom → pratinjau tanpa galat, commit menyimpan `okr`, baris merah dihitung.

Regresi: berkas kinerja sintetis `tests/regresi/berkas-uat/bangun.mjs` sengaja tetap memakai format lama lengkap (OKR+KPI+SLA): menjaga T6 sekaligus membuktikan kompatibilitas ke belakang. Format sederhana diuji di integrasi, bukan kasus layar baru, karena UAT-1d menguji layar impor yang sama. Seluruh suite regresi + validasi panduan semua peran dijalankan sebelum PR siap.

## 6. Daftar perubahan

- [x] `apps/api/src/modules/imports/kinds/performance.js` (F1–F6)
- [x] `apps/api/src/modules/imports/mapping.js`: opsi field `matchKey: false` (F4)
- [x] `apps/api/src/modules/imports/values.js`: `period()` fungsi murni normalisasi kuartal (F5), punya test sendiri
- [x] `apps/api/tests/unit/imports.test.js`, `apps/api/tests/unit/dna-career.test.js`, `apps/api/tests/integration/imports.test.js`
- [x] `CONTEXT.md`: tidak berubah (istilah Gap OKR tetap)

## 7. Triase review spek egm (ikan mas `egm-design`, 11 Des)

| # | Temuan | Keputusan |
|---|---|---|
| 1 | Data lama/`focus_period` tidak dinormalkan | Tunda (⏳ bagian 4): semua data yang ada berperiode bulan |
| 2 | Aturan KPI tersimpan terlewat bila jenis kosong | Perbaiki: F4c |
| 3 | Objective vs Key Result | Perbaiki: urutan alias F4 + test |
| 4 | Alias `name`, `progress` | Perbaiki `name` (dibuang); `progress` tetap dengan ⚠️ bagian 4 |
| 5 | Kuartal tanpa tahun, triwulan/TW | Perbaiki: F5 |
| 6 | Normalisasi isian layar | Perbaiki: F5 berlaku untuk keduanya |
| 7 | Tenant tanpa `okr` di metricTypes | Tolak dengan alasan (⏳ bagian 4) |
| 8 | Pesan galat istilah lama | Perbaiki: F4b |
| 9 | Lokasi fungsi | Perbaiki: `values.period()` |
| 10 | Flag | Perbaiki: alasan di bagian 3 |
| 11 | Analisa vs spek | Perbaiki: dasar dikutip di bagian 4 |

## 8. Triase code review (mattpocock-skills:code-review, 11 Des)

| Sumbu | Temuan | Keputusan |
|---|---|---|
| Standards + Spec | Klaim kompatibel ke belakang keliru (`Goal`, `Name`) | Perbaiki dokumen: pengecualian disengaja di bagian 3 |
| Standards | Kuartal tak dikenali (`Q5 2026`, `Q1 26`) disimpan mentah | Perbaiki: ditolak (F5) + test |
| Standards + Spec | `checkOptions` tidak memeriksa isian Periode | Perbaiki + test |
| Standards | F4c mengabaikan baris sebelumnya di berkas | Perbaiki: `typeForBlank` membaca aturan tersimpan dan `fileRules` + test |
| Spec | Test integrasi tidak memeriksa isi pratinjau | Perbaiki: `valid: 2, rejectedCount: 1` + alasan |
| Spec | Drift (alias, pesan, §1 Periode, §3 aturan, Arah) | Perbaiki dokumen dan teks bantuan Arah |
| Standards | Kunci aturan `${metricType}\|${key}` berulang; jenis metrik tertulis di dua tempat | Tolak: pola lama di file ini, di luar cakupan paket kecil |
| Standards | Commit 66f6ca0 fitur tanpa commit merah terpisah; matchKey ikut commit test | Diterima: tercatat di PR (test `values.period` ditulis dan gagal lebih dulu di sesi, satu commit) |
| Spec | Alias `triwulan`, contoh template, pesan "(atau kosongkan untuk okr)" | Diterima: mendukung D2, dicatat di bagian 2 |
