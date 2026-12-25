# Review diff RV-3.17 Koreksi data (25 Des 2026) dan triase

Empat reviewer baru membaca seluruh diff (3 commit, 46 berkas) terhadap `claude/project-thread-e9ajwy`: standar dan spek
(`mattpocock-skills:code-review`), kecocokan kode (`egm-codebase-details`), dan kesiapan (`egm-implementation-readiness`).
Tidak ada temuan berat, jadi tidak ada putaran ulang. Status: ✅ diperbaiki di commit keempat, 📝 spek dikoreksi, ⏳ diterima
dengan alasan. Perbaikan perilaku ditulis dengan test yang merah lebih dulu.

## API

| # | Temuan | Asal | Tindak |
|---|---|---|---|
| 1 | Sel angka Excel yang membawa jam lolos pemeriksaan tanggal, lalu tersimpan sebagai besok di WIB. Alasan penolakan di triase spek ("sel sudah kehilangan jamnya") hanya benar untuk sel tanggal | kode | ✅ dipotong ke tanggalnya (T8) |
| 2 | Id proyek yang bukan UUID di impor kinerja menjawab 500, dan pesannya disalin dari `projects/index.js` | kode, standar | ✅ satu pemeriksaan (`projectProblem`) dipakai rute dan impor (T7) |
| 3 | Nama proyek lebih dari 255 karakter menjawab 500 | kode, kesiapan | ✅ 400 dengan pesan, dan batas yang sama di isiannya (T7, E5) |
| 4 | Membuat proyek tidak tercatat di audit, padahal ringkasan spek menjanjikannya | kode, kesiapan | ✅ (T4) |
| 5 | Peringatan modul yang dilewati tidak menyebut jalan keluarnya; bila kodenya tidak ada di lembar Kamus, itulah satu-satunya pesan | spek, kode | ✅ memakai pesan pensiun (T3, T9) |
| 6 | Batas "hari ini diterima, besok ditolak" belum diuji di endpoint koreksi | spek | ✅ test ditambah (T2), dibuktikan dengan mutasi |
| 7 | `time` di rute koreksi menyalin `when` di `gap.js` | standar | ✅ `when` diekspor |
| 8 | Nama `from` di tabel langkah proyek terbaca sebagai keadaan, padahal syarat | standar | ✅ `allowed` |
| 9 | Aturan 4 CLAUDE.md (`visibleEmployeeScope`) tidak disebut di rute koreksi | standar | ✅ komentar: hanya HR, yang melihat semua karyawan organisasinya |
| 10 | Komentar flag proyek tidak menyebut syarat sebelum menyalakannya | kesiapan | ✅ menunjuk PRJ-3 dan bagian 5 spek |
| 11 | Dua baris di `dna-wawancara.test.js` tidak bisa gagal, karena tidak ada yang disimpan di langkah itu | kesiapan | ✅ dihapus; aturannya dibuktikan T3 |

## Layar

| # | Temuan | Asal | Tindak |
|---|---|---|---|
| 12 | "Tampilkan" untuk karyawan yang sama tidak berbuat apa-apa, jadi hasil yang gagal dimuat tidak bisa dicoba lagi | kode, kesiapan | ✅ memuat ulang |
| 13 | Simpan yang selesai sesudah HR menekan Kembali menutup, atau memberi galat pada, dialog karyawan lain | kode | ✅ dialog lain dibiarkan; galatnya tampil di halaman beserta nama orang dan kompetensinya |
| 14 | Langkah proyek yang berhasil tidak disebut bila daftarnya gagal dimuat ulang | kode | ✅ (E5) |
| 15 | "Belum ada proyek." tampil sebelum daftarnya dimuat | kode | ✅ (E5) |
| 16 | "Sahkan kamus supaya ikut dihitung" tetap tampil sesudah kamus disahkan | kode | ✅ (E4) |
| 17 | Tautan koreksi tidak ada saat belum ada jabatan yang punya kamus | kesiapan | ✅ (E1) |
| 18 | Bila semua proyek ditutup, pilihan Proyek di dialog penugasan kosong tanpa keterangan | kesiapan | ✅ petunjuk di balik flag proyek (E5). Formulir jadwal lama tidak diberi petunjuk: kartu Proyek ada tepat di atasnya |
| 19 | HR tidak tahu jabatan mana yang punya kompetensi pensiun, sedangkan pesan impor tidak menyebut jabatannya | kesiapan | ✅ tanda "Ada yang pensiun" di tombol jabatan, hanya untuk HR (E4) |
| 20 | Test memakai `data-testid`, padahal spek B18 meminta peran dan label | standar | ✅ |
| 21 | Komentar di E1 keliru: akun Admin Organisasi tidak pernah ditawari tampilan HR | standar | ✅ komentar dan flag yang tidak perlu dihapus |
| 22 | `unused` di `ImportFlow.vue` berbeda nama dari `older` di API | standar | ✅ `older` |

## Dokumen

| # | Temuan | Asal | Tindak |
|---|---|---|---|
| 23 | CONTEXT.md masih menulis Paket DACUM "utuh atau tidak sama sekali" | standar | ✅ kecuali bagian milik kompetensi pensiun |
| 24 | Urutan pemeriksaan Paket DACUM: isi sel serta kode dan nama ganda diperiksa sebelum aturan pensiun | spek, kesiapan | 📝 7.3 |
| 25 | Akibat kembali ke aplikasi versi lama belum lengkap | kesiapan | 📝 bagian 10 |
| 26 | Hasil wawancara AI yang terhapus hanya bisa masuk lagi sebagai wawancara manual | kesiapan | 📝 bagian 10 |
| 27 | Arti `older`, label asal di layar DNA lama, cakupan suite `regresi`, dan satu penanganan risiko yang hanya berbunyi "Sama" | spek, kode, kesiapan | 📝 7.2, 7.7, 9, 10 |

## Diterima atau ditolak

| # | Temuan | Asal | Alasan |
|---|---|---|---|
| 28 | "Aktifkan lagi" adalah perilaku baru di balik flag yang sudah ada, bukan flag baru | standar | ⏳ pengganti langsung pengaktifan lewat impor yang dihapus, jadi harus menyala bersamaan. Ada di "Pengecualian flag" PR untuk diputuskan Andrian |
| 29 | Tiga layar punya urutan sibuk, kirim, lalu muat ulang yang mirip | standar | ⏳ urutan tutup dialog, pindah fokus, dan pengumumannya berbeda; satu fungsi bersama butuh tiga pengaturan |
| 30 | `ImportFlow.vue` yang umum memuat kalimat khusus DNA | standar | ⏳ hanya tampil bila API mengirim `older`, dan hanya impor hasil DNA yang mengirimnya |
| 31 | Pemeriksaan tanggal dan UUID disalin lagi | kode | ⏳ repo sudah punya 18 salinan pemeriksaan UUID dan 4 salinan pemeriksaan tanggal; mengambilnya dari modul INA atau TNA menambah ketergantungan yang aneh. Merapikannya pekerjaan tersendiri |

## Sesudah PR dibuka

| # | Temuan | Asal | Tindak |
|---|---|---|---|
| 32 | Baris course berstatus nonaktif ditolak bila menyebut kompetensi pensiun, jadi course-nya tetap aktif. Sebelum paket ini barisnya diterima | uji gabungan (PR #98) | ✅ nama yang pensiun dilewati di baris nonaktif (7.3, T3) |

## Cek drift

Langkah `egm-drift-report` sesudah commit keempat, atas seluruh spek terhadap kode akhir: endpoint, isi permintaan dan
jawaban, pesan, flag, migrasi, layar, berkas, dan test.

### rv-3-17-koreksi-data.md

No drift detected.
