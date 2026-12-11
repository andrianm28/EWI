# Review egm spek PK-U3 Paket DACUM (11 Des 2026) dan triase

Ikan mas: 4 subagent baru tanpa riwayat percakapan (`egm-zoom-out`, `egm-comprehension`, `egm-design`,
`egm-implementation-readiness`), masing-masing hanya menerima path spek v1 dan berkas kode/dokumen sumber. Triase
mengikuti `egm-resolve`: perbaiki, tolak dengan alasan, atau tunda. Hasilnya spek v2 (`../../pk-u3-paket-dacum.md`).

## Temuan berat (Blocker) dan keputusannya

| # | Temuan (lensa) | Keputusan |
|---|---|---|
| 1 | 409 "data berubah sejak pratinjau" tidak punya pembanding karena pratinjau tanpa status server (semua lensa) | **Perbaiki**: pakai pola batch impor yang ada (unggah → batch → pratinjau by id → simpan by id); hapus `fileHash` dan aturan 409 itu; simpan menghitung ulang rencana di bawah kunci, galat → 400 |
| 2 | Alih dari Ubah DACUM ke simpan tidak terdefinisi (pemahaman, siap implementasi) | **Perbaiki**: tugas konversi selesai = batch paket dibuat dari workbook hasil; layar membuka `GET /:id`; `GET /:id/workbook.xlsx` untuk unduh |
| 3 | `convert_dacum` melanggar CHECK `ai_usage_logs.operation`, jadi "tidak ada migrasi" salah (desain, siap implementasi) | **Perbaiki**: migrasi CHECK dengan `down`, review Andrian (aturan 7) |
| 4 | Kode modul unik per tenant, kode kompetensi unik per jabatan; jabatan kedua dengan ST-B1 akan ditolak (desain) | **Perbaiki**: modul bersama diizinkan; tautan jabatan/kompetensi lain dipertahankan (`linkJobRoleId`), peringatan "butir ikut berubah untuk jabatan X" |
| 5 | Tipe Package/Snapshot/Plan dan pemetaan form ETA tidak didefinisikan (siap implementasi, pemahaman) | **Perbaiki**: bagian 6.1 dan 6.2 |
| 6 | Cakupan terlalu besar untuk 2 hari; tunda agen (zoom out) | **Tolak sebagian**: agen adalah keputusan user D1, tidak dibuang. Urutan bangun: paket + ETA dulu (cadangan rencana Senin), agen sesudahnya. Lembar course ditunda (lihat 9) |

## Temuan sedang (Major)

| # | Temuan | Keputusan |
|---|---|---|
| 7 | SQL tulis disalin di store baru → dua sumber kebenaran (zoom out, desain) | **Perbaiki**: store lama diberi opsi `{ transaction }`; tidak ada SQL tulis yang disalin |
| 8 | Aturan validasi diduplikasi dari jenis impor lama (zoom out) | **Perbaiki**: `fields` + `suggestMapping` untuk judul kolom, `checkGroup` Library modul diekspor, validasi nilai kamus dibagi pakai |
| 9 | Lembar Program/course: kosong = semua tier mengubah arti kolom; mengganti pemetaan course jabatan lain (zoom out, desain) | **Tunda**: lembar course di luar cakupan; impor Katalog course tetap (lulus UAT 1b) |
| 10 | Riwayat impor dan ringkasan Admin tidak akan menampilkan batch paket (zoom out, desain, siap implementasi) | **Perbaiki**: ringkasan Admin membaca `dna_dacum_package` + `options.jobRoleId`; Riwayat impor `/m/dna` tidak (ditulis di spek) |
| 11 | Ketergantungan flag `dna.development` dan entitlement LI tidak tertulis (zoom out, siap implementasi) | **Perbaiki**: rute mensyaratkan `dna.dacum_package` + `dna.development`; lembar Modul tanpa submodul `li` = galat |
| 12 | Sahkan otomatis melemahkan A8 dan peran aktif Admin bukan HR; cakupan approve lebih luas dari pratinjau (desain, siap implementasi, zoom out) | **Perbaiki**: paket tidak mengesahkan; Sahkan tetap di layar kamus |
| 13 | Jenjang baru di tengah menghasilkan tangga salah; urutan 0/1-based tidak jelas (semua lensa) | **Perbaiki**: hanya tambah di atas jenjang tertinggi; sisip di tengah atau urutan lama berbeda = galat |
| 14 | Tukar nama JF / kode dipakai kompetensi lain → pelanggaran unik di tengah transaksi (desain, siap implementasi) | **Perbaiki**: dideteksi `planPackage` sebagai galat; unik yang lolos → 409 |
| 15 | Kunci advisory per jabatan terlalu sempit (modul per tenant) (desain) | **Perbaiki**: satu kunci per tenant + `FOR UPDATE` baris jabatan |
| 16 | Perubahan kompetensi yang sudah dinilai; jenjang berbeda diam-diam diabaikan; indikator tak bisa diubah store lama (desain, siap implementasi) | **Perbaiki**: peringatan jumlah berasesmen; jenjang/jenis berbeda = galat; `updateCompetency` kini mengubah indikator dan menaikkan versi |
| 17 | Timeout/coba ulang AI tidak sesuai provider; biaya tak terbatas (desain) | **Perbaiki**: timeout per operasi, tanpa coba ulang saat `max_tokens`, batas tugas global 2. Kuota harian per tenant **tunda** (pemakaian setahun sekali; biaya tercatat di `ai_usage_logs`) |
| 18 | Jabatan dari AI bisa salah; nama narasumber ke Bedrock (desain) | **Perbaiki**: jabatan ditimpa pilihan pengguna; pemberitahuan pengiriman ke AI di layar |
| 19 | Flag mati di test 404 padahal kode 403 (siap implementasi) | **Perbaiki**: 403 `FEATURE_DISABLED` |
| 20 | Istilah Program/Level Program/tier, DACUM, KSA, ETA tidak didefinisikan; referensi D1/D4/PK (pemahaman) | **Perbaiki**: bagian 0 Konteks dan 3 Istilah |
| 21 | Regresi UAT-1a memuat 2 kompetensi inti berjabatan (siap implementasi) | **Perbaiki**: kolom Jenis di lembar Kamus (`inti` = terikat jabatan) |

## Nit

Diperbaiki: path test `apps/api/tests/...`, satu nama API pembaca lembar, format kunci advisory, isi audit, API tugas,
`cellValue` memakai hasil rumus tersimpan (bukan "rumus diabaikan"), sel gabungan diisi untuk pengenal ETA, string
workbook tidak pernah jadi rumus. Ditolak: nama branch `feat/ewi-ELITMEN-xxx` (sesi cloud wajib branch
`claude/project-thread-*`, sama dengan PR paket lain); undo paket (tunda; paket tidak menghapus dan setiap batch tercatat).
