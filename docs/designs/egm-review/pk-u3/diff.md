# PK-U3 · Triase review egm atas diff (11 Des 2026)

Reviewer goldfish: `egm-codebase-details` (C) dan `egm-implementation-readiness` (R), membaca diff penuh + spek + kode.
Hasil: 0 blocker. Status: ✅ diperbaiki di commit ini, 📝 spek dikoreksi, ⏳ diterima dengan alasan.

| # | Temuan | Asal | Tindak |
|---|---|---|---|
| 1 | Baca flag/entitlement lewat koneksi lain saat memegang kunci paket → pool habis | C1 Major | ✅ flag dibaca sebelum `withPackageLock` (`context`) |
| 2 | Pelanggaran unik saat simpan → 500, spek 409 | C2 Major, R m1 | ✅ `orConflict` dari development-routes |
| 3 | `b.rows` dibaca di luar transaksi | C3 | ✅ komentar invarian (rows tak berubah selama `uploaded`, status dicek di bawah kunci) |
| 4 | `updateCompetency` menaikkan versi untuk semua pemanggil | C4, R m6 | ⏳ diminta spek 6.3 (A7); `version` belum dibaca layar mana pun; dicatat di PR untuk Andrian |
| 5 | `errorHandler` kini mengirim `details` HttpError lain (ina `actionId`) | C5 | ⏳ tenant sama, peran HR; dicatat di PR |
| 7 | `addLevels` menyalin INSERT `appendLevels`; `renameJobFunction` mirip `updateJobFunction` | C7 | ✅ `addLevels` memakai `appendLevels`; ⏳ rename tetap terpisah (update lama tidak berparameter transaksi dan memakai COALESCE nomor) |
| 8 | Jabatan berjenjang L1/L2 + paket Junior/Senior/Lead diam-diam jadi 5 jenjang | C8 Major | ✅ galat "tidak cocok dengan jenjang jabatan" + test unit |
| 9 | Unduh workbook membuang baris bergalat | C9, R M1 Major | ✅ `writeSheets(b.rows)` apa adanya |
| 10 | `liEnabled` vs pengecualian B11 | C10 | ⏳ disengaja: modul tersimpan harus bisa dipakai layar LI; memakai `submoduleActive` |
| 11 | Galat tugas membocorkan pesan internal, tidak dicatat | C11 Major | ✅ HttpError < 500 apa adanya, lainnya pesan umum + `console.error` + test |
| 12 | Gagal mencatat biaya mengubah hasil AI jadi AI_BAD_OUTPUT | C12 Major, R m3 | ✅ pencatatan best-effort di luar try + test |
| 13 | Sweep membuang tugas yang masih berjalan | C13 | ✅ hanya tugas selesai yang dibuang |
| 14 | Polling web jalan terus setelah unmount | C14 | ✅ penanda `gone` |
| 15 | Semua lembar disimpan; lembar tak relevan bisa memicu batas ukuran | C15 | ⏳ batas sama dengan impor lama; lembar disimpan agar pratinjau bisa dihitung ulang |
| 18 | Validasi kamus/modul disalin, bukan dibagi | C18, R M3 Major | 📝 spek dikoreksi: yang dibagi = pilihan nilai (`CHOICES`) + pesan sama; ekstraksi validator bersama jadi tindak lanjut |
| 19 | Loop coba ulang Bedrock disalin | C19 | ⏳ `convertDacum` butuh berhenti pada `max_tokens`; diseragamkan nanti |
| 20 | Regex UUID ad hoc | C20 | ✅ `isUuid` |
| R M2 | Paket sama dua kali: modul selalu "Diubah" + peringatan modul bersama palsu | R Major | ✅ banding isi modul (nama, level, rumpun, tujuan, butir) + test unit/integrasi |
| R M4 | Seed hanya menyalakan `dna.dacum_package` | R Major | 📝 spek 9 dikoreksi (agen butuh Bedrock; regresi pakai stub) |
| R m2 | Deskripsi berbeda tanpa peringatan | R | ✅ peringatan + test |
| R | Test flag `dna.development` mati | R | ✅ test integrasi |
| R | Karyawan berjenjang Lead diimpor setelah jenjang ditambah | R Major | ⏳ jalur impor karyawan tidak berubah; regresi UAT-1c mengimpor karyawan ke jenjang dari paket |
| R | E2E Ubah DACUM dengan keyboard, unduh workbook, tugas gagal | R | ✅ e2e diperluas |
| R | Input berkas tidak dikosongkan setelah galat; wilayah status muncul bersama teksnya | R | ✅ input dikosongkan tiap pilih; `role=status` selalu ada |
| R | Catatan AI di panel selalu menyebut Bedrock | R | ✅ teks: hanya bila ETA mengaktifkan pengubah AI |
| R | Kontrak `convertDacum` belum di komentar `ai/index.js` | R m5 | ✅ |
| R | Urutan deploy: migrasi sebelum `dna.dacum_agent`; `down` menghapus baris biaya `convert_dacum` | R | 📝 dicatat di PR |
| R | Tugas di memori: satu proses API saja | R | ⏳ ADR 0005 (etavm2 satu instance) |
