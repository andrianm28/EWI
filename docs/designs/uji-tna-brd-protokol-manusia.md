# Protokol uji manusia TNA (paket UJI-TNA)

Pelengkap `docs/designs/uji-tna-brd.md` bagian 5. Empat uji ini tidak bisa diotomasi karena butuh suara manusia,
EliteMentor sungguhan, atau penilaian manusia atas keluaran AI. Isi lembar di tiap bagian, lalu kirim hasilnya ke thread
"Tutup gap uji TNA terhadap BRD" supaya status kasus diperbarui di Master Test Suite.

Aturan umum:
- Jangan menyalin data karyawan sungguhan ke lembar ini. Cukup inisial dan nomor sampel.
- Penguji tidak boleh menilai sesinya sendiri.
- Server: hanya lingkungan yang dipakai UAT (staging di etavm2). Protokol ini tidak mengubah konfigurasi server.

## 5.1 Wawancara suara dengan suara manusia (AC Voice, E-12)

**Mengapa:** semua uji suara sejauh ini memakai mikrofon palsu (berkas WAV berulang), sehingga giliran AI sering
tercatat "(disela)" dan penghitung pertanyaan tidak bisa dinilai (E-12).

**Prasyarat**
- Flag `voice.realtime` menyala di tenant uji; persetujuan suara v0.2 aktif.
- Laptop dengan Chrome terbaru dan **headset berkabel atau Bluetooth** (speaker laptop membuat AI terpotong oleh gemanya sendiri).
- Ruangan tenang. Tiga penguji berbeda (variasi logat dan kecepatan bicara).
- Catat versi build di footer/aplikasi. Perbaikan E-12 ada di PR #72; build tanpa PR #72 diperkirakan gagal di langkah 6.

**Langkah per penguji**
1. Masuk sebagai karyawan yang punya undangan wawancara akar masalah.
2. Buka sesi, pilih **Bicara**, setujui persetujuan suara, izinkan mikrofon.
3. Ukur dengan stopwatch: waktu dari klik mulai sampai suara AI pertama terdengar.
4. Jawab pertanyaan pertama dengan kalimat acuan A: "Biasanya saya cek dulu di dasbor pemantauan, tapi aksesnya terbatas, jadi saya minta rekan shift lain melihat log servernya."
5. Bandingkan teks transkrip di layar dengan kalimat yang diucapkan. Hitung kata yang salah.
6. Perhatikan chip "Pertanyaan n dari m": harus naik setiap AI mengajukan pertanyaan baru.
7. Sela AI sekali di tengah kalimat (mulai bicara saat AI masih bicara). AI harus berhenti dan mendengarkan.
8. Jawab dua pertanyaan berikutnya dengan bebas, lalu tunggu AI menutup wawancara. AI tidak boleh menutup sebelum minimal 3 jawaban.
9. Buka ringkasan, periksa ringkasan terbentuk dan bisa dikirim.

**Lembar isian**

| Penguji | Build | Waktu suara pertama (detik) | Kata salah / total kalimat A | Penghitung naik tiap pertanyaan (Y/T) | Barge-in berhenti (Y/T) | Ditutup setelah ≥3 jawaban (Y/T) | Ringkasan terbentuk (Y/T) | Catatan |
|---|---|---|---|---|---|---|---|---|
| 1 | | | /19 | | | | | |
| 2 | | | /19 | | | | | |
| 3 | | | /19 | | | | | |

**Lulus bila:** semua penguji: suara pertama ≤ 3 detik, kata salah ≤ 2 dari 19 (≈ WER ≤ 10%), dan semua kolom Y/T = Y.
Bila penghitung tidak naik pada build tanpa PR #72, catat sebagai E-12 masih terbuka di build itu, bukan temuan baru.

## 5.2 Wawancara menggali tiap tahap Plan–Evaluate (BRD TNA, Learner Assessment Interview)

**Mengapa:** BRD meminta wawancara menilai pemahaman dan eksekusi per tahap alur kerja (Plan, Organize, Implement,
Monitor, Evaluate). Kode sekarang mewawancarai per gap/target (wawancara akar masalah), tanpa daftar tahap. Uji ini
mendokumentasikan perilaku nyata. **Hasil yang diperkirakan: GAGAL**, dan itu menjadi bukti gap kode (UJI-TNA-07).

**Langkah:** ambil 3 sesi wawancara akar masalah yang selesai (teks atau suara). Penilai membaca riwayat percakapan
bersama karyawan pemilik sesi (HR tidak melihat transkrip, PO-6).

| Sesi | Plan ditanya (Y/T) | Organize | Implement | Monitor | Evaluate | Ada pertanyaan "bagaimana Anda melakukannya" (eksekusi) | Ada pertanyaan "mengapa/apa artinya" (pemahaman) |
|---|---|---|---|---|---|---|---|
| 1 | | | | | | | |
| 2 | | | | | | | |
| 3 | | | | | | | |

**Lulus bila:** kelima tahap ditanya di ketiga sesi, dan tiap sesi punya bukti pemahaman dan eksekusi.

## 5.3 CTA dan handoff ke EliteMentor sungguhan (Persona 17)

**Mengapa:** KY-05/KY-06 dan HR-10 lulus terhadap simulator `em-sim`, bukan EliteMentor asli.

**Prasyarat (belum terpenuhi per 10 Des; lihat `docs/designs/em-lti-platform.md` §13)**
- ELGOS ter-deploy dengan PR #72 (rute LTI Platform, JWKS `/api/lti/jwks`), kunci `ELGOS_LTI_PRIVATE_KEY` dan `LTI_ISSUER` terpasang.
- EliteMentor ter-deploy dengan PR #3 backend + vue (dev-2.3.1), platform ELGOS terdaftar (`register-elgos-platform.js`), tool EliteMentor terdaftar di ELGOS (`register-lti-tool.js`), flag `em.lti` menyala.
- Katalog tenant uji berisi modul EliteMentor yang cocok dengan kompetensi gap.

**Langkah**
1. HR: Training Needs › detail gap › Tinjauan HR › klasifikasi temuan sebagai Training Needs › **Tugaskan di EliteMentor**. Harus muncul "Penugasan terkirim ke EliteMentor".
2. Karyawan: Hasil saya / Rencana belajar. Kartu modul EliteMentor muncul dengan tombol buka.
3. Klik tombol. Browser berpindah ke EliteMentor **asli** (domain EliteMentor, bukan `em-sim`) tanpa login ulang, langsung di modul yang benar.
4. Selesaikan atau kerjakan sebagian modul, lalu kembali ke ELGOS. Progres/skor tercatat (AGS) di Rencana belajar dan di Learning Delivery HR.
5. Periksa kotak masuk karyawan: apakah ada email yang memuat tautan ke modul EliteMentor.

| Langkah | Hasil (Y/T) | URL tujuan / bukti tangkapan layar | Catatan |
|---|---|---|---|
| 1 | | | |
| 2 | | | |
| 3 | | | |
| 4 | | | |
| 5 | | | |

**Lulus bila:** langkah 1–4 = Y di EliteMentor asli. Langkah 5 diperkirakan **T**: belum ada notifikasi dengan CTA
EliteMentor (email pengingat L&D hanya menautkan ke ELGOS). Ini gap kode, begitu pula handoff otomatis tanpa klik HR.

## 5.4 AIE-02 kualitas ringkasan AI, dan rescoring ETA (AC TNA)

**AIE-02.** Pakai rubrik dan lembar di `elgos-eksekusi/demo-25nov/uat/aie-02-rubrik.md` (R1–R4, 5 sampel; lulus bila R1 = Ya
5/5 dan R2–R4 = Ya ≥ 4/5). Sampel: 5 sesi wawancara akar masalah yang diselesaikan **penguji UAT 11 Des** di staging
(bukan akun demo), dipilih acak sesudah UAT. Penilai: Ahmad Gilang atau HR pilot, bukan karyawan yang diwawancarai.
Karyawan pemilik sesi membuka riwayatnya bersama penilai.

**Rescoring ETA (AC TNA, BT-4).** BRD meminta tahap gap terbesar hasil Gap Engine sama dengan rescoring ETA pada ≥ 85%
sampel (minimal 20 transkrip per Job Role). Karena engine belum punya keluaran tahap, rescoring **belum bisa** dijalankan
untuk tahap. Sementara, ETA dapat menilai ulang **kompetensi gap terbesar per karyawan** (kolom Gap tertinggi di detail
karyawan) pada sampel yang sama, sebagai pembanding awal:

| Sampel | Karyawan (inisial) | Kompetensi gap terbesar menurut ELGOS | Menurut penilai ETA | Cocok (Y/T) |
|---|---|---|---|---|
| 1 | | | | |
| … | | | | |

Kecocokan ≥ 85% di tingkat kompetensi **tidak** menutup AC TNA; itu hanya menunjukkan skor dasar layak dipakai.
AC TNA baru bisa ditutup setelah Competency Lag per tahap dibangun (UJI-TNA-05/05b).
