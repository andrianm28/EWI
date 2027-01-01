# UAT 11: kesimpulan konkret, rujukan sumber, dan batas keyakinan di hasil wawancara

Action item 11 MoM uji ulang UAT 23 Des 2026 (Google Doc `1LmbqXECraSCRfwT2JyN_siMJdDJj2IjAJYIPYgn5CHg`, bagian 4.5,
7, dan 8): "Terapkan batas keyakinan 80%, rujukan sumber, dan kesimpulan konkret di hasil wawancara" (rekaman 2:25 sampai 2:31).
Ditindaklanjuti atas permintaan pengguna 31 Des 2026. Dibangun di atas RV-1.5 (PR #92), karena memakai prompt analisis yang sama.

## Masalah (dari rekaman)

1. **Tidak ada kesimpulan.** Temuan training Aji menyebut kesulitan RCA, tetapi tidak menyebut pelatihan apa yang
   dibutuhkan ("Aji butuh training Five Whys"). Temuan non-training tidak menyebut apa yang harus dibuat ("kesimpulannya
   harus bikin apa"). HR bingung harus berbuat apa (2:30).
2. **Tidak ada rujukan.** Pak Eji ingin tahu dasar AI menyebut Five Whys: "kompetensi model mana", "SOP", "best practice
   Elite" (2:27). Aji merasa dipaksa memakai Five Whys yang tidak wajib (2:26), jadi rujukan juga melindungi karyawan dari
   klaim AI yang tidak berdasar.
3. **Keyakinan tanpa alasan dan tanpa pagar.** Training 60%, non-training 18%, "18% itu dari mana" (2:31). Pak Eji:
   "keyakinan 80% baru bisa ditindaklanjuti, kalau belum, interview ulang" (2:26).

## Yang dibangun (flag baru `tna.finding_basis`, bawaan mati)

Bila flag menyala untuk tenant:

1. **Prompt analisis** (`analyzeTnaPrompt`, opsi `basis: true`) meminta tiga isian tambahan per temuan:
   - `kesimpulan` (paling banyak 200 karakter): satu kalimat tindakan. Training: pelatihan atau keterampilan yang dibutuhkan. Non-training: apa yang
     perlu dibuat atau diubah (SOP, alat, akses, ketentuan kerja).
   - `rujukan` (paling banyak 3 kode): daftar kode dari kamus kompetensi jabatan yang dikirim di prompt, yaitu `K2` (kompetensi) atau `K2.1`
     (indikator ke-1 kompetensi K2). Kosong bila tidak ada dasar di kamus. Model dilarang menyebut SOP atau praktik terbaik
     yang tidak ada di kamus.
   - `alasan_keyakinan` (paling banyak 160 karakter): satu kalimat mengapa keyakinannya setinggi itu (mis. "karyawan menyebutnya sekali, tanpa contoh").
   Indikator kompetensi diberi nomor di prompt (`K2.1 ...`) hanya saat opsi ini aktif. Prompt dengan opsi ini punya
   versi sendiri (`ANALYZE_TNA_BASIS_PROMPT_VERSION`), dan catatan per analisis (RV-1.5) memilih versi sesuai opsi.
   Batas keluaran `analyze_tna` naik dari 3000 ke 4500 token supaya 20 temuan dengan isian tambahan tidak terpotong.
2. **Rujukan dipetakan oleh server, bukan ditulis model.** Pengurai hanya menerima kode yang ada di prompt. Kode dipetakan
   ke salinan teks kamus saat analisis: `{ competencyId, name, indicator | null }`. Kode DACUM tidak ikut (kode K tidak
   boleh tertimpa, dan `aiContext` tidak mengirim kode DACUM). Kode yang dikarang model dibuang. Jadi rujukan selalu
   menunjuk isi kamus yang sungguh ada dan tidak memuat isi transkrip. Server hanya menjamin rujukannya ada, bukan
   bahwa rujukannya relevan; relevansi dinilai HR dan diuji dengan model sungguhan (RV-1.2): untuk transkrip seperti
   Aji dengan kamus tanpa Five Whys, rujukan harus kosong.
3. **Penyimpanan.** `lna_findings`: `conclusion` (terenkripsi, karena disusun dari jawaban karyawan), `confidence_reason`
   (terenkripsi), `source_refs jsonb` (salinan kamus, bukan data pribadi). Ringkasan di sesi (`summary_findings`, sudah
   terenkripsi utuh) ikut memuat ketiganya, jadi temuan HR tetap sama dengan yang dikonfirmasi karyawan (B6 A8).
   Migrasi `20261231000900-uat11-dasar-temuan.js`, hanya menambah kolom boleh kosong, terdaftar di `GUARDS`.
4. **Tampilan** (komponen baru `DasarTemuan.vue`, dipakai di tiga layar):
   - Karyawan, ringkasan wawancara (`IvSessionView`): kesimpulan, rujukan, dan alasan keyakinan. Karyawan yang tidak
     setuju memakai "Kirim dengan catatan" yang sudah ada (seluruh ringkasan); penolakan per temuan tidak dibangun.
   - HR, antrean review (`AntreanView`): kesimpulan, rujukan, dan alasan keyakinan.
   - HR, tinjauan per gap dan per karyawan (`TinjauanView`, data lewat `withoutDetail`, PO-6): kesimpulan dan rujukan
     tampil; alasan keyakinan disembunyikan seperti rincian, karena menggambarkan isi transkrip. [⚠️ BELUM
     TERVERIFIKASI] kesimpulan dianggap keluaran tindakan, bukan isi transkrip, jadi boleh tampil di layar per gap;
     Andrian diminta menyetujui di review PR.
   - Alasan keyakinan dari model menjelaskan penilaian pertama. Bila dua penilaian tidak sepakat, server menambahkan
     kalimat "Dua penilaian AI berbeda, jadi keyakinan dibagi dua" (dari `scoringAgreement`), karena angka yang dilihat
     HR adalah hasil gabungan (PK-14), bukan angka model.
   - Tanpa rujukan pada temuan training: tertulis "Tidak ada dasar di model kompetensi", sinyal untuk HR. Temuan
     non-training tanpa rujukan tidak diberi tulisan itu, karena penyebabnya (SOP, alat, akses) memang biasanya tidak
     ada di kamus kompetensi.
   - Tampilan tambahan berupa daftar `<dl>` di bawah rincian, memakai gaya yang sudah ada. Tata letak yang sudah sama
     dengan mockup tidak berubah.
5. **Batas keyakinan yang bisa diatur** (setting tenant): `tna.confidenceMin`, angka 0 sampai 1, bawaan 0.8 sesuai
   permintaan Pak Eji; 0 mematikan tanda. Nilai di luar 0 sampai 1 jatuh ke bawaan. Diubah di `tenants.settings`
   (belum ada layar pengaturan tenant). Hanya berlaku saat flag menyala. Temuan dengan keyakinan di bawah batas
   (atau tanpa angka keyakinan) mendapat `belowConfidenceMin: true` di antrean HR dan tinjauan, dan layar menampilkan
   "Belum cukup yakin: keyakinan AI di bawah batas {batas}%...", dengan angka dari setting. HR tetap bisa menyetujui, mengubah, atau menolak. Pilihan HR di bawah batas (wawancara ulang atau terima) mengikuti keputusan pengguna 31 Des, lihat bagian berikut.
   rencana.** Pilihan B (wawancara diulang otomatis) belum dibangun; lihat "Keputusan terbuka".

## Keputusan pengguna 31 Des 2026 (KP-10 (c)): HR memilih ulang atau terima

Pilihan di kartu keputusan: "Hasil ditandai belum cukup yakin. HR meminta wawancara ulang atau menerimanya setelah
diperiksa." Yang dibangun (masih di balik flag `tna.finding_basis`):

- Tanda di bawah batas menjadi "Belum cukup yakin: keyakinan AI di bawah batas {batas}%. Minta wawancara ulang, atau
  terima setelah diperiksa."
- Butir draf di bawah batas yang belum ditahan dan berasal dari wawancara satu gap membawa `reinterview: { runsLeft, limit }`
  di antrean HR dan tinjauan per gap. Tombol "Minta wawancara ulang (sisa n)".
- `POST /tna/findings/:id/reinterview` (HR, flag): menugaskan wawancara baru untuk karyawan dan gap yang sama
  (undangan 7 hari, durasi sesi asal), lalu menahan temuan dengan catatan "Wawancara ulang diminta". Temuan tetap draf,
  jadi HR masih bisa menerimanya. Galat 409: `ABOVE_CONFIDENCE_MIN`, `NO_GAP_FOCUS`, `OPEN_SESSION`, `INTERVIEW_LIMIT`,
  `PROJECT_CLOSED`, `ALREADY_REVIEWED`. Penugasan dicatat di audit (`tna.interview_assignment`, alasan `below_confidence_min`).
- **Batas tiga wawancara habis:** tombol hilang, layar menulis "Batas 3 wawancara untuk gap ini sudah habis. Periksa
  temuan ini lalu setujui, ubah, atau tolak." HR memutuskan sendiri; tidak ada wawancara keempat.
- "Terima setelah diperiksa" memakai tombol yang sudah ada (Setujui/Ubah, atau klasifikasi tiga tombol). Tidak ada
  langkah konfirmasi tambahan.

Tabel pilihan di bawah dipertahankan sebagai catatan; pilihan C (gabungan) yang diambil.

## Pilihan yang ditimbang (KP-10 (c))

| Pilihan | Apa yang terjadi di bawah batas | Akibat |
| --- | --- | --- |
| A. Tanda "periksa lebih teliti" (dibangun di sini) | HR melihat tanda dan memutuskan sendiri | Tidak ada wawancara tambahan. Angka keyakinan model belum pernah dibandingkan dengan penilai manusia, jadi tanda lebih aman dari pagar |
| B. Pagar: wawancara diulang | Temuan tidak bisa disetujui. HR menugaskan wawancara ulang dari papan gap | Karyawan bisa diwawancarai berkali-kali, padahal ada batas tiga wawancara per karyawan per gap (`MAX_INTERVIEW_RUNS_PER_GAP = 3` dari PR #89, dihitung per run termasuk "Ulangi wawancara"). Pada wawancara ketiga yang masih di bawah batas, perlu aturan: HR memutuskan manual. Butuh kode tambahan (blokir persetujuan + pesan + aturan wawancara ketiga) |
| C. Gabungan | Di bawah batas: tanda, dan tombol "Tugaskan wawancara ulang" muncul di temuan. Wawancara ketiga: HR memutuskan | Paling dekat dengan permintaan Pak Eji tanpa memaksa ulang. Butuh kode tambahan kecil |

Data uji 23 Des: temuan training 60% dan non-training 18%. Dengan batas 80%, keduanya di bawah batas. Dengan pilihan B,
keduanya harus diwawancara ulang. Angka keyakinan saat ini berasal dari kesepakatan dua kali penilaian model (PK-14),
bukan dari ukuran mutu yang sudah dikalibrasi.

## Di luar cakupan

- Kutipan transkrip sebagai bukti (KP-10 (d), PO-6): tidak dibuat. Rujukan hanya menunjuk kamus.
- SOP sebagai rujukan: ELGOS belum menyimpan dokumen SOP, jadi rujukan hanya ke model kompetensi (DACUM). Rujukan SOP
  butuh pustaka SOP lebih dulu.
- Wawancara diarahkan ke kompetensi Pareto: thread "Arahkan wawancara ke kompetensi Pareto".
- Mengubah kesimpulan saat HR mengedit temuan: formulir "Ubah" tetap judul, rincian, kategori. Bila HR mengubah
  kategori (Ubah atau klasifikasi ulang), kesimpulan dikosongkan karena tidak lagi cocok; rujukan tetap.
- Hubungan dengan rencana: ini mengerjakan sebagian RV-3.24 (kesimpulan dan rujukan, tanpa kutipan transkrip), jadi
  tidak tertahan KP-10 (d). Teks "Hipotesis awal" di papan gap dan saran tindakan Improvement Needs (PK-U5) belum
  memakai kesimpulan ini; itu tetap di RV-3.24. Dibangun di atas PR #92 yang belum digabung.

## Test

- Unit penyusun prompt: opsi `basis` menomori indikator dan meminta tiga isian; tanpa opsi, prompt sama persis dengan
  sebelumnya (versi prompt RV-1.5 tidak berubah untuk tenant yang flagnya mati).
- Unit pengurai: kode rujukan sah dipetakan ke salinan kamus; kode karangan dibuang; isian terlalu panjang dipotong.
- Unit setting: `confidenceMin` di luar 0 sampai 1 atau bukan angka jatuh ke bawaan 0.8.
- Integrasi Postgres: flag menyala, ringkasan dan temuan HR membawa kesimpulan, rujukan, alasan; kolom terenkripsi;
  flag mati, tidak ada isian baru; `belowConfidenceMin` sesuai batas; dua penilaian tidak sepakat menambah kalimat
  gabungan; ringkasan dibuat saat flag mati lalu job saat flag menyala (isian ikut penilaian pertama, jadi kosong);
  tinjauan per gap tanpa alasan keyakinan; ubah kategori mengosongkan kesimpulan.
- Web: test komponen `DasarTemuan` dan e2e antrean HR dengan API tiruan.

## Daftar perubahan

- [x] `apps/api/src/core/flags/index.js`: flag `tna.finding_basis`.
- [x] `apps/api/src/core/settings/index.js`: `tna.confidenceMin`.
- [x] `apps/api/src/ai/prompts.js`, `bedrock-provider.js`, `stub-provider.js`, `index.js`: opsi `basis`.
- [x] `apps/api/src/modules/interviews/analysis.js`, `index.js`, `summary.js`: teruskan opsi, tampilkan isian ke karyawan.
- [x] `apps/api/src/db/lna-stores.js`: simpan dan baca kolom baru.
- [x] `apps/api/src/modules/tna/review-workspace.js`, `index.js`: `belowConfidenceMin`, sembunyikan di tinjauan per gap.
- [x] Migrasi + `GUARDS`.
- [x] Web: `DasarTemuan.vue`, tipe API, tiga layar.

## Triase review spek (egm, satu ronde)

Semua 12 temuan diterima dan diterapkan di atas: tampilan per gap dan per karyawan, alasan vs angka gabungan, kode DACUM
tidak dikirim, versi prompt terpisah, batas token dan panjang isian, tulisan "tanpa dasar" hanya untuk training,
kesimpulan dikosongkan saat kategori berubah, posisi terhadap RV-3.24, batas bawaan 0.8, penolakan per temuan tidak
dibangun, jaminan rujukan diperjelas, dan test tambahan.

## Triase code review (mattpocock-skills:code-review, dua sumbu)

Standar (CLAUDE.md): tidak ada pelanggaran keras. Diperbaiki: komentar dok `withBasis` salah tempat. Tidak diubah:
tiga titik baca flag (`interviews/index.js`, `analysis.js`, `review-workspace.js`) karena konteksnya berbeda (rute
karyawan, job latar, rute HR); nama `basis` untuk opsi prompt dan isian respons dibiarkan, sudah dibedakan oleh tipe.
Andrian wajib me-review (migrasi dan kode bersama, CLAUDE.md aturan 7).

Spek: diperbaiki: kalimat non-training di prompt sekarang meminta apa yang dibuat atau diubah (SOP, alat, akses,
ketentuan kerja); layar per gap tidak lagi memberi label "Alasan keyakinan" pada kalimat gabungan (label "Catatan
keyakinan"). Diterima apa adanya: test komponen web digantikan e2e (repo belum punya runner test komponen);
karyawan ikut melihat "Tidak ada dasar di model kompetensi" (sinyal yang sama dengan HR, bukan data orang lain);
temuan lama dengan `scoringAgreement` kosong tidak diberi kalimat gabungan.
