# Tampilan ringkas: menu alur modul, modul terkunci, dan dashboard dari karyawan

Permintaan Pak Eji di cadence 30 Des 2026 (bagian 4) dan butir tindak lanjut 8 dan 9 UAT 23 Des 2026. Keputusan pengguna
31 Des 2026: revamp ikut dipasang untuk uji ulang ketiga; modul terkunci **langsung terbuka setelah upgrade, mengikuti plan
organisasinya**. Base PR: `claude/project-thread-ioghx7` (PR #96), karena profil flag ada di sana.

Istilah: **plan** = kumpulan produk entitlement aktif sebuah organisasi (`entitlements.product`: `full_suite`, `cca`, `dna`,
`tna`, `ina`). **Modul terkunci** = modul yang tampil di menu tetapi tidak bisa dibuka. Arti UAT, HR, DNA, TNA, INA, LIM di
`CONTEXT.md`.

## 1. Tujuan

1. Menu kiri HR dan atasan memperlihatkan alur DNA, TNA, Intervention, Impact Measurement, Promotion dari atas ke bawah.
2. Modul yang mati atau tidak dibeli tetap tampil terkunci, dengan layar yang menjelaskan sebabnya.
3. Isi tengah ringkas: penjelasan statis tidak lagi berdiri di antara judul dan data.
4. Dashboard dan Training Needs dimulai dari karyawan: total, punya gap, di atas target, wawancara ditugaskan dan selesai.

Di luar lingkup: mengatur isi plan (bagian 7), arah batang gap dan tampilan modul Pareto (thread lain), menu karyawan,
Admin Organisasi, dan Admin Platform, `ui.ringkas` (PR #85), serta dashboard lintas jabatan (ide lanjutan UAT 2:00).

## 2. Flag

| Flag | Isi | Profil tahap ukur | Profil uji ulang |
| --- | --- | --- | --- |
| `ui.alur_modul` | bagian 3, 4, 5 | mati | menyala |
| `dashboard.people_first` | bagian 6 | mati | menyala |

Keduanya terpisah supaya salah satu bisa dimatikan sendiri. Mati = tampilan dan respons API sama persis seperti sebelumnya.

## 3. Menu alur modul (`ui.alur_modul`)

Berlaku untuk tampilan `hr` dan `atasan`. Urutan:

1. Butir beranda (Beranda atau Dashboard) seperti sekarang.
2. Bagian berjudul **Alur modul**, daftar berurut (`<ol>`), bernomor menurut butir yang tampil:
   DNA · Developmental Needs (`dna`), TNA · Training Needs (`tna`), Intervention (grup `li`: `req`, `ld`),
   Impact Measurement (`lim`), Promotion (`cp`).
3. Bagian berjudul **Lainnya**: Core Competencies (`cc`), Improvement Needs (`ina`), lalu butir lain yang sekarang terlihat,
   dalam urutan `MENU`.

Improvement Needs dan Core Competencies tidak disebut Pak Eji dalam alur, jadi tidak diberi nomor [ASUMSI, bisa diganti].
Atasan tidak punya layar `req` dan `ld`, jadi grup Intervention tidak tampil untuk atasan dan nomornya menyesuaikan.
Aturan tampil butir yang bisa dibuka tidak berubah (`isVisible`).

## 4. Modul terkunci

### 4.1 Status rute

Inti `gateOf(meta, params, view, session)` di `router/index.ts` mengembalikan satu status dan dipakai penjaga rute dengan
`to.meta` dan `to.params`. `routeGate(name, view, session)` membungkusnya untuk menu. Pemeriksaan berurutan:

| Status | Syarat |
| --- | --- |
| `hidden` | rute tidak terdaftar, bukan untuk tampilan ini, atau peran aktif tidak boleh |
| `plan` | submodul tidak ada di `access.submodules`, atau `meta.entitlement` tidak ada di `access.products`; flag sudah menyala |
| `plan_off` | sama, tetapi flagnya juga masih mati |
| `off` | flag rute atau flag modulnya mati |
| `open` | selain itu |

`routeOpen` = `routeGate(...) === 'open'`, dan penjaga rute memakai fungsi yang sama, jadi aturannya satu sumber.
Butir terkunci hanya untuk kunci `dna`, `tna`, `req`, `ld`, `lim`, `cp`, `cc`, `ina`, dan hanya bila statusnya `plan`,
`plan_off`, atau `off`. Peran yang memang tidak boleh tetap tidak melihat butirnya. Hak data tetap diputuskan API; kunci ini hanya tampilan.

### 4.2 Butir menu dan layar

Butir terkunci adalah tautan biasa ke `/modul/:key` dengan ikon gembok dan teks pembaca layar "terkunci". Tautan, bukan
tombol mati, supaya bisa difokus dan bisa menjelaskan sebabnya. Rute `modul-terkunci`: tampilan `hr` dan `atasan`, flag
`ui.alur_modul`. Layar berisi nama modul, satu kalimat kegunaan, dan sebabnya:

- `plan`: "Belum termasuk plan organisasi Anda. Modul ini langsung terbuka setelah plan di-upgrade."
- `plan_off`: "Belum termasuk plan organisasi Anda."
- `off`: "Belum aktif untuk organisasi Anda." Sengaja tidak menyebut plan: Promotion tidak punya produk sendiri (menumpang
  DNA), dan saklar darurat juga tampil sebagai `off`.

Keduanya diakhiri "Hubungi Admin Platform ELGOS." Tidak ada tombol upgrade karena belum ada alur pembayarannya.

### 4.3 Terbuka setelah upgrade

Layar memuat ulang `/me/access` saat dibuka. Bila gerbangnya sudah `open`, layar langsung mengganti alamat ke modulnya, jadi
pengguna tidak perlu keluar dan masuk lagi. Bila pemuatan gagal, layar tetap menampilkan status terakhir. Kunci yang tidak
dikenal atau berstatus `hidden` dialihkan ke beranda.

Status diturunkan dari plan yang sudah ada di tabel `entitlements`; tidak ada data kunci tersendiri. Modul terbuka bila plan
memuatnya **dan** flag modul menyala (aturan arsitektur 3). Supaya upgrade langsung membuka modul, flag modul yang sudah siap
rilis dinyalakan lebih dulu untuk organisasi itu lewat profil flag (`scripts/flag-profile.js`) atau `PUT /api/admin/flags`;
selama belum masuk plan, ia tetap terkunci. Saklar "Modul organisasi" di konsol Admin Platform tidak cocok untuk ini karena
menyalakan flag dan menambah produk sekaligus. Plan hari ini ditulis Admin Platform ke `entitlements` lewat onboarding atau
operator; layarnya ada di bagian 7.

## 5. Isi tengah ringkas

Komponen `UiTentang` membungkus penjelasan statis. Flag mati: isi tampil seperti sekarang. Flag menyala: isi masuk ke
`<details>` tertutup berjudul "Tentang halaman ini". Yang dibungkus hanya teks tetap tanpa data, status, peringatan, atau
aturan keputusan. Yang dibungkus: paragraf pembuka di Developmental Needs, Training Needs, Improvement Needs, Learning Impact
Measurement, Career & Promotion (bagian cakupan tetap tampil), Core Competencies, Permintaan & pengembangan, dan Learning
Delivery; catatan definisi di dua tab gap (judulnya menyebut isinya); kartu "Dua jebakan" di Learning Impact
Measurement. "Prinsip pelaporan" tetap tampil karena memuat peringatan sebab-akibat. Kartu "Alur dari gap ke solusi" di
Training Needs disembunyikan karena urutannya sudah ada di menu kiri. Kartu "Agen AI" menyisakan judul dan tombol, uraiannya masuk "Cara
kerja". Status ringkas disediakan `AppShell` lewat `provide`, jadi komponen dasar tidak membaca sesi. Di Dashboard, bagian "Status modul" dan
subjudul umum HR disembunyikan karena menu sudah menampilkannya.

## 6. Dimulai dari karyawan (`dashboard.people_first`)

### 6.1 Definisi

Karyawan = orang aktif dalam cakupan dashboard: peran learner, supervisor, role leader, atau SME; atasan melihat bawahan
langsung tanpa dirinya. Tiap karyawan masuk tepat satu status, dihitung dari kompetensi yang sudah disahkan pada jabatan dan
jenjangnya serta skor terbarunya. Pemeriksaan berurutan:

| Status | Syarat | Label |
| --- | --- | --- |
| `gap` | ada kompetensi di bawah skor wajib | Punya gap |
| `incomplete` | tidak punya jabatan, tidak punya kompetensi disahkan, atau ada yang belum dinilai | Belum lengkap dinilai |
| `above` | semua dinilai, tidak ada gap, minimal satu di atas skor wajib | Di atas target |
| `met` | semua dinilai tepat di skor wajib | Sesuai target |

"Overqualified" di UAT = `above` [ASUMSI: definisi ini diajukan ke Pak Eji]. Jumlah keempat status = total karyawan.

Kompetensi inti organisasi yang sudah disahkan ikut dihitung; kompetensi yang belum disahkan tidak.

Wawancara dihitung per **sesi** TNA, bukan per orang. `assigned` = semua sesi yang tidak dibatalkan, termasuk yang undangannya
kedaluwarsa, supaya rasionya jujur. `completed` = berstatus selesai. Penarikan persetujuan
tidak mengubah hitungan: atasan tidak boleh bisa menebaknya dari angka yang turun (UU PDP, `b8-karyawan.md`).

Atasan melihat jumlah wawancara selesai per bawahan. Papan gap sudah menampilkan status sesi per orang ke atasan, dan angka
ini tidak menyebut temuan, jadi batas PM-5 (atasan tidak diberi tahu ada temuan draf) tidak berubah.

Cakupan ini sengaja sama dengan dashboard, bukan dengan tab gap lama (yang menyertakan diri atasan dan peran lain).

### 6.2 API

- `GET /api/dashboard` menambah `workforce` bila flag menyala: `{ total, competency: { gap, above, met, incomplete } | null,
  interviews: { assigned, completed } | null }`. `competency` null bila DNA tertutup, `interviews` null bila TNA tertutup.
- `GET /api/tna/gaps/employees` (HR dan atasan, flag `tna.gap_board` dan `dashboard.people_first`): `{ workforce, rows }`,
  baris `{ id, name, jobRoleName, status, assessed, required, below, above, interviews: { assigned, completed } }`.
  Bila DNA tertutup, `competency`, `status`, `assessed`, `required`, `below`, dan `above` bernilai null. Dicatat dengan
  `audit.readIndividual`.

Kedua endpoint memakai fungsi yang sama (`modules/tna/workforce.js`), jadi angkanya selalu sama.

### 6.3 Layar

- Dashboard: baris KPI pertama = Total karyawan, Punya gap kompetensi, Di atas target, Wawancara selesai ("x dari y").
  Kartu lama "Pegawai dianalisis" hilang; kartu lain pindah ke baris kedua, dan "Gap kompetensi aktif" diberi keterangan
  bahwa ia menghitung kompetensi dari rata-rata skor, bukan orang. Kartu 1 sampai 3 menaut ke tab Karyawan bila papan gap bisa
  dibuka. Angka null tampil sebagai tanda kosong dengan "Modul belum aktif".
- Training Needs: tab pertama **Karyawan** (bawaan) berisi empat kartu yang sama dan tabel per karyawan dengan saringan
  status di alamat (`?tab=karyawan&status=gap`). Tab lain tidak berubah.

## 7. Berikutnya: isi plan yang bisa diatur

Tabel `entitlements` hari ini hanya mengenal `full_suite` dan empat submodul, jadi "DNA saja" sudah bisa, tetapi LI, LD, dan
LIM hanya bisa lewat `full_suite`, dan belum ada daftar plan yang bisa disusun. Itu butuh migrasi dan layar Admin Platform,
jadi dikerjakan di PR terpisah setelah kebutuhan uji ulang ketiga. Isi tiap plan belum diputuskan pemilik produk.

## 8. Uji

- Web e2e: urutan menu HR dan atasan, status `plan`, `off`, `hidden`, layar terkunci, terbuka setelah upgrade tanpa masuk
  ulang, isi ringkas, flag mati = tampilan lama, 390 px tanpa gulir samping.
- API: unit untuk status karyawan dan hitungan wawancara; integrasi untuk cakupan atasan, flag mati, audit, dan angka yang
  sama antara dashboard dan Training Needs.

## 9. Tambahan 31 Des 2026: menu di luar skrip uji ulang

Pemilik memilih "Tampil terkunci" untuk menu di luar skrip UAT ketiga. Kuncinya flag `uji.menu_terkunci`, bukan dengan mematikan
flag modulnya, karena modul itu masih dipakai langkah lain di skrip. Daftar menu dan statusnya (`uji`) ada di
`rv-1-31-menu-terkunci-uji.md`.
