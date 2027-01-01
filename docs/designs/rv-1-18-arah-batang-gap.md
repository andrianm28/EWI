# RV-1.18 bagian 1: arah batang gap

Paket RV-1.18 di rencana perbaikan 25 Des (berkas proyek `elgos-eksekusi/rencana-perbaikan-25des/paket-kerja.md`, di luar repo; isinya: batang gap dibalik, nama karyawan di baris gap, tampilan setuju lawan tolak), butir pertama saja. Butir nama karyawan dan tampilan setuju lawan tolak menyusul di PR lain.

## Tujuan

Batang di tabel gap dibaca seperti yang diminta Pak Eji di UAT 23 Des: batang penuh berarti kompetensi sudah terpenuhi, dan bagian kosong adalah gapnya. HR langsung melihat kompetensi mana yang paling kosong.

Sumber:

- Rapat UAT 23 Des [113:28] sampai [114:01], layar Training Needs tab Gap kompetensi. Transkrip hanya menulis nomor peserta; MoM UAT 23 Des mencatat pembicaranya Pak Eji: "Harusnya yang penuh ini adalah bahwa semua kompetensi itu sudah terpenuhi ... bar yang penuh adalah kompetensi yang penuh harusnya."
- MoM UAT 23 Des, action item 5: "Balik bar gap, sehingga bar penuh berarti kompetensi terpenuhi." Langkah 2-2 lulus dengan catatan.
- Formulir keputusan Ronde 5 Pak Eji, PE-26 butir A (arah yang sama). Rencana 25 Des KP-17 (a) sudah dibetulkan ke arah ini pada 29 Des.

Keadaan sekarang:

- `apps/web/src/screens/b5-tna/TnaScreen.vue`: lebar batang = gap baris dibagi gap terbesar di tabel (TN-9). Baris dengan gap terbesar selalu penuh.
- `apps/web/src/screens/b10-core-competencies/RequirementsTab.vue`: lebar batang = gap dibagi 35 (skala mockup CC-5). Gap 35 atau lebih penuh.

## Aturan baru

Fungsi bersama di `apps/web/src/ui/format.ts` (`gapFill` untuk isi batang, `gapTone` untuk warna, dan konstanta `GAP_CRITICAL` yang dipindah dari `api/cca.ts`; `api/cca.ts` mengekspor ulang supaya pemakai lama tidak berubah):

```
gapFill(gap) -> number | null
```

- `gap` kosong atau bukan angka: `null`. Pemanggil tidak menggambar `UiProgressBar` sama sekali (`v-if`), jadi tidak ada batang kosong yang terbaca 0.
- Selain itu: `100 − gap`, dibatasi 0 sampai 100. Pembulatan tetap di `UiProgressBar`.

Batang memakai skala tetap 0 sampai 100 yang sama dengan skor, sehingga bagian kosong batang sama persis dengan angka gap di sampingnya. Urutan panjang batang selalu sama dengan urutan gap, termasuk saat target tiap baris berbeda. Rasio aktual terhadap target tidak dipakai, karena dengan target berbeda baris yang gapnya lebih kecil bisa tampil lebih pendek.

Dipakai di dua layar:

| Layar | Nilai batang | Label aksesibel | Warna |
| --- | --- | --- | --- |
| Training Needs, tab Gap kompetensi (HR dan atasan, langkah 2-2 dan 2-5) | `gapFill(gapPct)`; `gapPct` adalah selisih target dan aktual dalam skor 0 sampai 100 yang sudah dibulatkan API | `Terpenuhi <nama kompetensi>, gap <angka>` | `gapTone`: merah bila gap `GAP_CRITICAL` (20) atau lebih, ambang tidak berubah |
| Core Competencies, tabel persyaratan (VM dan Values) | `gapFill(gap)` | `Terpenuhi <nama>, gap <angka>` | sama |

- Judul kolom tetap `Gap`, dan angka gap di samping batang tetap tampil (`−19`). Kolom tetap diurutkan menurut gap.
- Di atas tabel Training Needs ada satu kalimat: "Batang penuh berarti kompetensi terpenuhi; bagian yang kosong adalah gapnya." Kalimat ini di luar catatan penjelasan, karena catatan itu tertutup di tampilan ringkas (`ui.alur_modul`). Arti batang tidak hanya bergantung pada warna atau bentuk.
- Merah tetap berarti "gap 20 atau lebih" (`gapTone`, dipakai kedua layar menggantikan angka 20 tertulis langsung di Training Needs dan `gapHot` di Core Competencies). Batang merah yang hampir penuh tidak terjadi: gap 20 berarti batang paling panjang 80.
- Aktual sama dengan atau di atas target: API sudah membatasi gap ke 0 (`modules/tna/gaps.js`, `modules/cca/readiness.js`), jadi batang penuh.
- Baris Core Competencies yang belum punya nilai aktual tetap menulis "-" tanpa batang.

Yang tidak diubah, dengan alasan:

- Batang lag per tahap (`TnaTahapPanel.vue`, flag `tna.stage_lag`) mati di profil tahap ukur dan uji ulang, jadi tidak terlihat tester. Diputuskan terpisah bila flag itu dinyalakan.
- Batang kesiapan Core Competencies, Pareto kumulatif dashboard, dan Learning Delivery sudah bermakna "penuh = baik" atau bukan gap.
- Contoh di halaman UI kit (`UiKitView.vue`, hanya build uji) tidak dipakai pengguna.

Tidak ada endpoint, migrasi, atau data yang berubah. Semua nilai sudah dikirim API di baris yang sama.

## Flag

Tidak ada flag baru. Ini pengecualian aturan 3 `CLAUDE.md` yang perlu disetujui Andrian di review PR: perubahan ini membetulkan arti tampilan yang dinilai salah oleh pemilik produk, bukan fitur baru, dan menyembunyikannya di balik flag berarti tester tetap melihat arah yang salah bila flag lupa dinyalakan. [⚠️ BELUM TERVERIFIKASI] persetujuan Andrian atas pengecualian ini.

## Menyimpang dari mockup

Mockup Pak Eji memakai batang gap (TN-9, CC-5). Pemilik mockup sendiri yang meminta arah dibalik di rapat 23 Des, dan formulir Ronde 5 PE-26 A menuliskannya. Komentar `TN-9` dan `CC-5` di kode diperbarui supaya pembaca tidak mengembalikannya ke mockup.

## Test

E2E (Playwright, API mock), ditulis merah dulu. Web belum punya runner unit test, jadi `gapFill` diuji lewat e2e: gap biasa, gap 0, dan target berbeda antarbaris.

- [x] `tna-gap.spec.ts` (ubah test TN-9 baris 276-289): batang `Terpenuhi Analisis insiden` bernilai 81 (gap 19), bukan 100. Angka `−19` tetap tampil, catatan baru tampil.
- [x] `tna-gap.spec.ts` (baru): tiga baris dengan target berbeda: gap 30 (target 100), gap 10 (target 50), gap 0. Nilai batang 70, 90, 100, dan gap 30 merah.
- [x] `core-competencies.spec.ts` (ubah test CC-5 baris 294-302 dan baris 320): `Terpenuhi Arsitektur public cloud` bernilai 83 (gap 17), `Terpenuhi Serah terima rapi` bernilai 80 dan tetap merah (gap 20).

## Daftar perubahan file

- [x] `apps/web/src/ui/format.ts` dan `apps/web/src/ui/index.ts`: `gapFill`, `gapTone`, `GAP_CRITICAL`; `apps/web/src/api/cca.ts` mengekspor ulang `GAP_CRITICAL`.
- [x] `apps/web/src/screens/b5-tna/TnaScreen.vue`: batang, label, catatan, `GAP_CRITICAL`, komentar TN-9.
- [x] `apps/web/src/screens/b10-core-competencies/RequirementsTab.vue`: batang, label, komentar CC-5.
- [x] `apps/web/e2e/tna-gap.spec.ts`, `apps/web/e2e/core-competencies.spec.ts`.

## Dampak ke panduan UAT

Langkah 2-2 (HR) dan 2-5 (atasan): "batang penuh berarti kompetensi terpenuhi; batang pendek berarti gap besar". Dicatat untuk RV-1.25.

## Review egm spek (31 Des)

Satu review ikan mas, empat lensa. Triase:

| No | Temuan | Keputusan |
| --- | --- | --- |
| 1 | Rasio aktual/target membuat panjang batang tidak sejalan dengan angka gap dan urutan saat target berbeda | Perbaiki: batang = 100 − gap pada skala tetap |
| 2 | Gap negatif tidak pernah sampai ke UI | Perbaiki: ditulis sebagai gap 0 |
| 3 | Judul "Pencapaian" bertentangan dengan angka −19 dan urutan gap | Perbaiki: judul tetap "Gap", arti batang di label aksesibel dan catatan |
| 4 | Arti warna merah tidak jelas | Perbaiki: ambang `GAP_CRITICAL` ditulis dan dipakai di TNA |
| 5 | Batang lag per tahap dan UI kit masih arah lama | Tolak untuk PR ini: flag `tna.stage_lag` mati di kedua profil uji, UI kit bukan layar pengguna. Dicatat di atas |
| 6 | Test lama yang akan rusak tidak didaftar | Perbaiki |
| 7 | Unit test `gapFill` | Tolak sebagian: web tidak punya runner unit; kasus tepi dicakup e2e |
| 8 | Nilai null menjadi batang kosong | Perbaiki: `v-if` |
| 9 | Rujukan di luar repo, pembicara, persetujuan pengecualian flag | Perbaiki; persetujuan flag jadi butir checklist PR |

## Review diff (31 Des)

`mattpocock-skills:code-review`, dua sumbu dengan titik tetap `origin/claude/project-thread-e9ajwy`. Triase:

| Sumbu | Temuan | Keputusan |
| --- | --- | --- |
| Standards | Tanpa flag (aturan 3) dan kode bersama `ui/` (aturan 7): perlu Andrian | Diterima: butir checklist PR |
| Standards | Aturan merah terulang di dua layar dan TNA mengimpor konstanta dari `api/cca` | Perbaiki: `gapTone` dan `GAP_CRITICAL` di `ui/format.ts` |
| Standards | Label aksesibel hanya menyebut "Terpenuhi", angkanya bisa disalahpahami | Perbaiki: label ditambah "gap N" |
| Standards | Judul test Core Competencies masih menyebut CC-5 | Perbaiki |
| Standards | Gerbang null di Core Competencies beda dengan TNA | Perbaiki: keduanya memakai `gapFill(...) !== null` |
| Standards | `gapFill` dipanggil dua kali di satu sel karena template tidak membawa penyempitan tipe | Tolak: biaya kecil, tidak ada efek samping |
| Standards | `SynthesisCard.vue` masih menulis 20 langsung | Tunda: di luar diff, tidak menyangkut arah batang |
| Spec | Angka −19 di tabel tidak diuji | Perbaiki: test ditambah |

Tidak ada drift: kode akhir sama dengan spek di atas.
