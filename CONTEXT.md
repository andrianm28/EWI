# ELGOS

ELGOS (Elite Learning & Growth Operating System) membantu HR menemukan kebutuhan belajar karyawan dari gap kompetensi dan target kerja, lalu memisahkannya dari masalah yang bukan soal pelatihan.

## Language

### Modul dan plan

**Plan**:
Kumpulan produk yang dilanggan satu organisasi dan menentukan modul mana yang boleh dibuka.
_Avoid_: paket (Paket DACUM adalah hal lain), lisensi

**Modul terkunci**:
Modul yang tampil di menu tetapi tidak bisa dibuka, karena di luar **Plan**, belum aktif untuk organisasi itu, atau ditutup selama uji.
_Avoid_: modul mati, modul tersembunyi

### Training Needs (TNA)

**Status karyawan**:
Tepat satu dari punya gap, di atas target, sesuai target, atau belum lengkap dinilai, menurut kompetensi jabatan yang sudah disahkan.
_Avoid_: overqualified (istilah lisan untuk "di atas target")

**Gap**:
Selisih antara yang diharapkan dan yang tercapai pada satu kompetensi jabatan (skor asesmen di bawah target Job Competency Model) atau pada satu target kerja OKR/KPI/SLA dalam satu periode.
_Avoid_: masalah, kekurangan, isu

**Gap kompetensi**:
Gap terhadap satu kompetensi jabatan yang sudah disahkan HR; hanya dihitung untuk karyawan yang posisinya memakai kompetensi itu.
_Avoid_: gap skill

**Gap OKR**:
Gap terhadap satu target kerja (OKR, KPI, atau SLA) pada satu periode, di luar toleransi target itu.
_Avoid_: gap kinerja, target merah

**Penugasan wawancara**:
Permintaan HR atau atasan agar karyawan yang terdampak satu gap menjalani wawancara akar masalah sebelum tenggat tertentu.
_Avoid_: undangan, jadwal TNA

**Wawancara akar masalah**:
Wawancara AI dengan satu karyawan untuk mencari penyebab sebuah gap dan membedakan penyebab yang bisa diatasi pelatihan dari yang tidak.
_Avoid_: interview TNA, asesmen

**Wawancara ukur dampak**:
Wawancara akar masalah yang diulang dengan karyawan asal temuan setelah tindakan perbaikannya selesai, untuk melihat apakah gapnya sudah berkurang.
_Avoid_: wawancara dampak, wawancara ulang (di teks bebas boleh; sebagai nama, itu wawancara setelah pelatihan)

**Ringkasan temuan**:
Daftar temuan wawancara yang diperiksa karyawan sendiri sebelum dikirim ke HR; yang dikirim menjadi bahan tinjauan HR.
_Avoid_: hasil analisis, laporan wawancara

**Training Needs**:
Temuan yang penyebabnya pengetahuan atau keterampilan, sehingga bisa diatasi dengan pelatihan.
_Avoid_: kebutuhan training (di teks bebas boleh), TNA (TNA adalah submodulnya)

**Improvement Needs**:
Temuan yang penyebabnya di luar pelatihan, misalnya SOP, tools, sistem, akses, beban kerja, atau koordinasi.
_Avoid_: non-training needs, temuan non-pelatihan (istilah teknis lama)

**Saran AI**:
Kategori dan teks tindakan perbaikan yang ELGOS usulkan untuk satu Improvement Needs, dari AI atau, bila AI tidak tersedia, dari kata kunci judul (saran aturan). HR boleh mengubahnya sebelum **Persetujuan tindakan**.
_Avoid_: rekomendasi AI, kategori otomatis

**Persetujuan tindakan**:
Keputusan HR yang menetapkan kategori, tindakan, pemilik, dan tenggat sebuah tindakan perbaikan. Sebelum disetujui, tindakan hanya terlihat HR; sesudahnya tindakan dikirim ke pemilik lewat email dan pengingat di aplikasi.
_Avoid_: approval, validasi, Beri akses (itu izin melihat tindakan tim)

**Tindak lanjut pemilik**:
Pemilik tindakan (bawaan: atasan langsung karyawan asal temuan) memulai lalu menandai tindakan selesai dengan catatan dan tautan bukti.
_Avoid_: solve, closing

**Laporan penyelesaian**:
Kabar ke HR setelah pemilik menandai tindakan perbaikan selesai: pengingat di aplikasi dan email tanpa isi temuan. HR membukanya sebagai ringkasan baca-saja (catatan, penyelesai, tanggal, tautan bukti); membuka ringkasan menandai laporan sudah dilihat untuk semua HR.
_Avoid_: notifikasi selesai, closing report

**Perlu ditinjau HR**:
Keadaan gap yang sudah diwawancarai tetapi temuannya belum disetujui HR atau berisi Training Needs dan Improvement Needs sekaligus.
_Avoid_: pending review

**Ditahan**:
Keadaan satu temuan yang HR tandai "Perlu ditinjau HR" di layar tinjauan: temuan tetap belum disetujui dan belum terlihat di luar antrean. Berbeda dari keadaan gap **Perlu ditinjau HR**.
_Avoid_: pending, hold (di teks bebas)

**Tinjauan per karyawan**:
Layar tinjauan satu gap yang dipecah per karyawan: HR memilih satu orang, memutus temuannya, lalu menjalankan solusi hanya untuk orang itu. Status orang: belum ditinjau (ada draf, termasuk yang ditahan), solusi belum jalan, atau selesai. Pilihan "Semua karyawan" adalah tinjauan gabungan lama.
_Avoid_: review per user, tinjauan individu

**Batas wawancara per gap**:
Paling banyak 3 run wawancara AI untuk satu karyawan pada satu gap di satu proyek. Satu run = satu kali sesi dimulai atau satu kali "Ulangi wawancara". Pengaman biaya token, bukan pengaturan tenant.
_Avoid_: kuota wawancara, batas ulang (itu batas 2 kali ulang dalam satu sesi)

**Belum diwawancarai**:
Keadaan gap yang belum punya wawancara selesai maupun temuan apa pun.
_Avoid_: pending, belum dianalisis

**Mode jawaban**:
Cara karyawan menjawab wawancara akar masalah: **Ketik** (bawaan) atau **Suara**. Satu sesi bisa berpindah mode kapan saja; transkripnya tetap satu.
_Avoid_: voice mode, mode bicara

**Persetujuan suara**:
Persetujuan tambahan berversi (terpisah dari persetujuan wawancara) bahwa suara karyawan diproses penyedia suara di luar ELGOS. ELGOS tidak menyimpan rekaman suara, hanya transkripnya.
_Avoid_: izin mikrofon (itu izin browser, bukan persetujuan)

**Sesi suara**:
Satu sambungan suara browser ke gateway ELGOS selama wawancara; bisa memakai beberapa sambungan ke penyedia suara berturut-turut. Satu sesi wawancara punya paling banyak satu sesi suara aktif.
_Avoid_: call, panggilan

**Koreksi jawaban**:
Teks pengganti yang karyawan tulis untuk jawaban terakhirnya (salah dengar atau salah ketik). Ringkasan dan analisis memakai koreksi; teks asli tetap tersimpan.
_Avoid_: edit transkrip

### Core Competencies (CCA)

**Persyaratan kompetensi inti**:
Satu kemampuan yang diturunkan dari visi, misi, atau nilai korporasi tenant, dengan target dan nilai aktual tingkat perusahaan (bukan per karyawan). Selisihnya disebut gap persyaratan, berbeda dari **Gap kompetensi** jabatan.
_Avoid_: kompetensi CC, gap CC per karyawan

**Indikator perilaku**:
Persyaratan kompetensi inti yang diturunkan dari satu nilai korporasi.
_Avoid_: perilaku nilai, value item

### Organisasi karyawan

**Divisi**:
Unit organisasi besar tempat sebuah jabatan berada; mengikuti jabatan karyawan.
_Avoid_: departemen (itu unit di bawahnya), bagian

**Departemen**:
Unit kerja karyawan di bawah divisi; melekat pada karyawan, sehingga dua karyawan berjabatan sama bisa berbeda departemen.
_Avoid_: tim, bagian, divisi

### Hasil saya

**Contoh rekomendasi**:
Rencana belajar ilustratif yang sama untuk semua karyawan, ditampilkan agar karyawan tahu bentuk rekomendasi sebelum rencananya sendiri disetujui HR. Bukan data karyawan mana pun.
_Avoid_: rencana contoh karyawan lain, preview rencana

### Platform

**Tenant**:
Satu perusahaan klien beserta seluruh datanya di ELGOS; data satu tenant tidak pernah terlihat oleh tenant lain.
_Avoid_: klien, org. Di teks layar tenant ditulis **organisasi** (keputusan user 13 Des 2026); di kode, rute, flag, dan DB tetap `tenant`.
Jangan tertukar dengan **Organisasi** di bagian Divisi/Departemen (struktur organisasi di dalam satu tenant).

**Profil flag**:
Daftar tertulis nilai setiap flag fitur (menyala atau mati) untuk satu keperluan, lengkap dengan alasan dan pemilik tiap nilai. Tenant dinilai sesuai profil bila setiap fitur benar-benar menyala atau mati seperti profil itu (saklar darurat ikut dihitung) dan hak akses komersialnya membuka setiap modul yang menyala di profil.
_Avoid_: preset, konfigurasi flag, daftar flag demo

**Profil tahap ukur**:
Profil flag untuk tahap ukur pilot: hanya fungsi 1 sampai 5 skrip UAT (impor, dashboard dan papan gap, penugasan, wawancara teks, tinjauan HR lewat antrean) yang menyala, tanpa keputusan tentang orang.
_Avoid_: profil pilot, profil produksi

**Profil uji ulang**:
Profil tahap ukur ditambah flag yang dibutuhkan langkah fungsi 6 sampai 9 skrip UAT (Improvement Needs, belajar di EliteMentor, promosi, Asisten) dan flag perbaikan yang diuji di UAT ketiga. Dipakai di stack uji, bukan di organisasi pilot.
_Avoid_: profil UAT, profil lengkap

**Admin Platform** (label layar sejak 13 Des 2026; dulu **Super Admin**, kode `eta_admin`):
Orang tim ETA yang mengelola semua tenant dari konsol platform: membuat tenant, menyalakan modul, dan mengatur konfigurasi platform. Tidak melihat isi jawaban wawancara karyawan.
_Avoid_: Super Admin (label lama, disangka admin tertinggi di sisi klien), Admin ETA, superuser

**Admin Organisasi** (label layar sejak 13 Des 2026; dulu **Admin Tenant**, kode `tenant_admin`):
Orang di perusahaan klien yang menyiapkan tenantnya sendiri: pengguna dan peran, jabatan, dan impor data.
Sejak PK-U4 (keputusan D4, UAT 11 Des) semua **Impor data** hanya ada di layar Admin Organisasi › Impor data & integrasi, berurutan
langkah 1.1–6.2 dengan prasyarat. Admin Organisasi mengimpor data karyawan dan hasil penilaian untuk seluruh tenant: ini
pengecualian RG-3 yang disengaja (data masuk, bukan dilihat). Halaman HR hanya dashboard dan aksi.
_Avoid_: Admin Tenant (label lama), admin HR, admin klien

**Impor data**:
Satu langkah unggah berkas (xlsx/csv) → petakan kolom → periksa → simpan untuk satu jenis data, di layar Admin.
Satu jenis hanya disimpan satu proses sekaligus per tenant (klaim berpagar).
_Avoid_: upload, panel impor HR

**Modul tenant**:
Satu dari delapan modul ELGOS (misalnya Training Needs) yang dinyalakan atau dimatikan Admin Platform untuk satu tenant.
_Avoid_: fitur, submodul (submodul adalah istilah lama untuk CCA/DNA/TNA/INA)

**Akses awal**:
Label pada modul tenant yang masih dalam tahap akses awal. Hanya label: tidak memberi atau menahan akses, dan tidak menggantikan langganan.
_Avoid_: beta, pratinjau

**Konfigurasi platform**:
Kebijakan yang berlaku untuk semua tenant, misalnya batas waktu sesi dan target kesepakatan AI–HR.
_Avoid_: pengaturan tenant (itu milik satu tenant)

**Kesepakatan AI–HR**:
Persentase temuan AI yang disetujui HR tanpa diubah saat tinjauan; dipantau harian sebagai angka pendamping, bukan angka akurasi resmi (PM-2). Di Dashboard utama kartunya bernama "Temuan AI disetujui HR".
_Avoid_: akurasi AI

**Log audit platform**:
Catatan tindakan Admin Platform yang tidak milik satu tenant atau menyentuh tenant lain, misalnya membuat tenant, menyalakan modul tenant, dan mengubah konfigurasi platform.
_Avoid_: log platform, audit tenant (itu catatan per tenant)

**Hitungan percobaan**:
Jumlah percobaan masuk per jam ke tenant atau akun yang tidak dikenal, tanpa identitas siapa pun.
_Avoid_: log percobaan, log login

### Privasi karyawan

**Teks persetujuan**:
Keterangan yang dibaca dan disetujui karyawan sebelum wawancara AI.
_Avoid_: consent, form persetujuan

**Jenis persetujuan**:
Wawancara atau cara menjawab yang dimintai persetujuan sendiri, misalnya wawancara Training Needs atau menjawab dengan suara.
_Avoid_: tipe consent, modul

**Versi teks persetujuan**:
Satu teks persetujuan bernomor urut untuk satu jenis, yang sudah terbit dan tidak bisa diubah lagi. Ditulis `uji-v2`.
_Avoid_: revisi, edisi

**Kalimat lokasi AI**:
Bagian teks persetujuan yang menyebut di mana jawaban karyawan diproses AI. Satu versi bisa memuat beberapa, dan tiap kalimat berlaku untuk satu atau beberapa pengaturan AI.
_Avoid_: klausul region, disclaimer

**Kode teks persetujuan**:
Penanda tepat satu teks yang dibaca karyawan: versi ditambah nomor kalimat lokasi AI-nya. Ditulis `uji-v2.1`.
_Avoid_: ID consent

**Katalog teks persetujuan**:
Kumpulan semua versi teks persetujuan yang pernah terbit, sama untuk semua tenant. Hanya bisa ditambah.
_Avoid_: tabel consent, CMS

**Setuju ulang**:
Karyawan menyetujui teks persetujuan yang berlaku sekarang untuk wawancara yang sudah ia mulai dengan teks sebelumnya. Jawabannya tetap ada, dan wawancara atau analisisnya dilanjutkan. Di kode: `reconsent`.
_Avoid_: re-consent, ulangi persetujuan, perbarui persetujuan (di kalimat kepada karyawan dan HR boleh: "persetujuan Anda perlu diperbarui"; sebagai nama tindakannya tidak)

**Analisis tertahan**:
Analisis atau usulan skor AI dari wawancara yang sudah selesai, yang tidak bisa dijalankan karena lokasi AI server bukan lokasi yang disetujui karyawannya. Berjalan lagi setelah karyawannya setuju ulang, atau setelah lokasinya cocok kembali.
_Avoid_: analisis gagal (itu galat AI), analisis diblokir

**Tabel janji**:
Daftar semua kalimat di teks persetujuan beserta yang menjaganya tetap benar: test otomatis, prosedur janji, atau keterangan bahwa kalimat itu bukan janji.
_Avoid_: tabel klaim ("klaim" dipakai untuk penguncian pekerjaan, lihat **Impor data**), matriks klaim

**Prosedur janji**:
Langkah yang dikerjakan orang, bukan aplikasi, supaya sebuah kalimat di teks persetujuan tetap benar. Ditandatangani pemiliknya.
_Avoid_: SOP consent

**Tarik persetujuan**:
Permintaan karyawan untuk menghentikan wawancara akar masalah yang sudah atau akan ia setujui; datanya tetap tersimpan sampai HR menghapusnya.
_Avoid_: cabut consent, hapus wawancara

**Permintaan data**:
Permintaan karyawan atas datanya sendiri yang harus ditindaklanjuti HR: tarik persetujuan atau hapus data.
_Avoid_: tiket privasi, request DSR

**Katalog course**:
Course tenant yang diimpor HR lewat "Katalog course" (kolom LMS) atau masuk lewat sinkron EliteMentor. Di Tinjauan HR, tombol "Ambil dari katalog course" memilih dari daftar ini bila tidak ada course yang cocok otomatis.
_Avoid_: modul Pareto (itu kompetensi pilihan HR, lihat Kompetensi Pareto), prioritas Pareto

### Kompetensi Pareto

**Kompetensi Pareto**:
Kompetensi kamus jabatan yang dipilih HR sebagai modul utama jabatan itu, dengan peringkat. Di layar disebut modul Pareto, karena satu kompetensi DACUM adalah satu modul.
_Avoid_: prioritas Pareto (urutan 80% gap terbesar di TNA), Katalog course

**Daftar Pareto**:
Semua Kompetensi Pareto satu jabatan, urut peringkat, paling banyak sepuluh. Kosong berarti belum diatur.
_Avoid_: kamus Pareto, top 10

**Wawancara Pareto**:
Wawancara AI yang menanyakan cara karyawan menjalankan setiap kompetensi di Daftar Pareto jabatannya; skornya menjadi usulan yang diputus HR.
_Avoid_: wawancara DNA karyawan (empat tema tetap), wawancara CCA

**Rencana Pareto**:
Satu modul EliteMentor yang ditugaskan atasan atau HR untuk menutup gap satu Kompetensi Pareto; hanya bila modulnya sudah tersedia.
_Avoid_: rencana dari temuan, pesan modul

**Di luar Pareto**:
Temuan training yang kompetensinya tidak ada di Daftar Pareto jabatan karyawan; disimpan sebagai masukan tanpa modul.
_Avoid_: temuan ditolak, non-training

**Pareto terpenuhi**:
Setiap Kompetensi Pareto jabatan karyawan punya asesmen terbaru yang mencapai target; menggantikan "lulus program" sebagai syarat rekomendasi promosi.
_Avoid_: lulus Pareto, lulus program

### Sertifikat

**Sertifikat**:
Bukti kelulusan karyawan dari program atau ujian di luar ELGOS (misalnya AWS Cloud Practitioner atau PMP), dengan judul, penyelenggara, tanggal lulus, dan tanggal kedaluwarsa (kosong = tidak kedaluwarsa). Masuk lewat impor HR atau unggahan karyawan beserta berkasnya.
_Avoid_: status lulus program (itu Learning Program basic/intermediate/advanced), sertifikasi internal

**Saran kompetensi sertifikat**:
Satu kompetensi jabatan yang menurut AI kemungkinan dipenuhi oleh satu sertifikat, dengan alasannya. Hanya saran; tidak mengubah skor apa pun.
_Avoid_: kompetensi otomatis, pemetaan sertifikat

**Persetujuan sertifikat**:
Keputusan atasan langsung dan/atau HR atas satu saran kompetensi sertifikat, menurut **Aturan persetujuan sertifikat** organisasi (atasan dan HR sebagai bawaan, atau atasan atau HR). Satu penolakan cukup untuk menolak.
_Avoid_: approval sertifikat, validasi sertifikat

**Terpenuhi lewat sertifikat**:
Keadaan kompetensi yang skornya berasal dari saran kompetensi sertifikat yang disetujui, sehingga karyawan tidak perlu diwawancarai atau belajar lagi untuk kompetensi itu. Hilang bila atasan atau HR menolaknya kemudian.
_Avoid_: lulus kompetensi, kompetensi tercentang

### Integrasi EliteMentor (LTI)

**Tool LTI**:
Aplikasi belajar yang diluncurkan dari ELGOS lewat LTI 1.3, saat ini EliteMentor; terdaftar per tenant dengan client_id dan deployment_id.
_Avoid_: plugin, app eksternal

**Resource link**:
Satu modul EliteMentor yang ditugaskan ke karyawan (dari rencana belajar) atau ke peserta pelatihan offline; dibuat saat HR menekan "Tugaskan di EliteMentor".
_Avoid_: enrollment, penugasan REST

**Tiket peluncuran**:
Bukti sekali pakai berumur 5 menit yang mengikat karyawan, resource link, dan tool selama perpindahan browser ke EliteMentor.
_Avoid_: token login, SSO

**AGS**:
Layanan nilai LTI (Assignment and Grade Services) tempat tool mengirim progres dan skor kembali ke ELGOS.
_Avoid_: webhook nilai, sync back

### Learning Intervention dan Learning Delivery

**Tujuan terukur**:
Tujuan pembelajaran pada draf modul yang memuat kata kerja operasional, kondisi, dan kriteria ukur berupa angka; draf hanya bisa diajukan ke SME bila semua tujuannya terukur.
_Avoid_: objective, sasaran

**Saran tindakan**:
Tindakan yang ELGOS sarankan ke HR di Learning Delivery, dihitung dari aturan atas data pelatihan (bukan AI): kirim pengingat, kirim ajakan, minta konfirmasi, atau buka pelatihan.
_Avoid_: rekomendasi AI, insight (insight adalah temuan, saran tindakan adalah langkahnya)

**Pesan HR**:
Email HR ke peserta satu pelatihan: **pengingat** (belum selesai), **ajakan** (peserta online yang hampir selesai), atau **konfirmasi kehadiran** (peserta offline yang akan datang). Paling banyak satu pesan HR per pelatihan per 24 jam, apa pun jenisnya.
_Avoid_: notifikasi, reminder (di teks UI)

**Kamus tersedia**:
Keadaan jabatan yang sudah punya minimal satu kompetensi di kamus kompetensinya.
_Avoid_: jabatan aktif, kamus terimpor

### Model kompetensi (DACUM)

**Paket DACUM**:
Satu workbook yang memuat seluruh model kompetensi satu jabatan: jabatan, jenjang, job function, kamus kompetensi, dan library modul K/S/A. Disimpan utuh atau tidak sama sekali, tidak pernah menghapus data, dan tidak mengesahkan kamus.
_Avoid_: berkas impor kamus, template DACUM

**DACUM mentah**:
Berkas hasil lokakarya DACUM sebelum diubah ke Paket DACUM (misalnya form Tool 1 sampai 3 buatan ETA).
_Avoid_: DACUM asli, file DACUM

**Ubah DACUM**:
Langkah mengubah DACUM mentah menjadi Paket DACUM untuk jabatan yang dipilih pengguna, lalu menampilkan pratinjaunya sebelum disimpan. Form DACUM ETA dikenali tanpa AI; format lain memakai agen AI bila diaktifkan.
_Avoid_: konversi, splitter, agen DACUM (agen hanya salah satu jalannya)

**Form DACUM ETA**:
DACUM mentah berlayout ETA v2.x: job function bernomor di Tool 1 dan satu baris per butir K/S/A per kode kursus di Tool 2 (LC KSA Consolidation).
_Avoid_: format Elitery, DACUM v2.1 (itu satu berkas, bukan formatnya)

