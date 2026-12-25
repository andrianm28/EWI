# Review spek perbaikan-review-25des-pr89 (egm, 25 Des 2026)

Satu putaran, tanpa jeda interaktif. Empat reviewer berkonteks kosong membaca spek versi pertama; reviewer comprehension hanya membaca spek itu.
Reviewer structural dan style tidak dijalankan. Triase ada di spek bagian 10. Ringkasan temuan per reviewer:

## egm-zoom-out: 0 Blocker, 5 Major, 3 Nit
| # | Tingkat | Temuan | Triase |
| --- | --- | --- | --- |
| Z1 | Major | Temuan tanpa kompetensi dan pilihan HR masih menyebarkan satu course ke temuan yang tidak terkait | Diterima (bagian 3, butir 3 dan 4) |
| Z2 | Major | Dua aturan berlawanan untuk course yang belum dilihat HR | Diterima: satu aturan, pengecualian "Satu klik" ditulis |
| Z3 | Major | "Tidak ada state layar yang ditulis" mengunci gap baru | Diterima (bagian 4) |
| Z4 | Major | `impactAvailable` false menyembunyikan status yang sudah ada | Diterima (`ImprovementNeedsView.vue`) |
| Z5 | Major | Tiga perubahan terpisah dalam satu paket | Ditolak: diminta satu PR, commit dipisah |
| Z6 | Nit | Aturan pinjam rekomendasi menutupi syarat di server | Diterima: server selalu memberi rekomendasi untuk rencana tanpa course |
| Z7 | Nit | Syarat "saran berubah" tidak pernah tercapai | Diterima: dihapus |
| Z8 | Nit | Pakai ulang SQL pembatalan penugasan | Diterima |

## egm-comprehension: 1 Blocker, 6 Major, 1 Nit
| # | Tingkat | Temuan | Triase |
| --- | --- | --- | --- |
| C1 | Blocker | Tidak jelas kapan course karyawan lain boleh dipakai | Diterima: invarian ditulis di bagian 3 |
| C2 | Major | Cakupan dan umur pilihan HR tidak didefinisikan | Diterima |
| C3 | Major | Kasus konfirmasi saran bertumpuk | Diterima: tabel di bagian 5 |
| C4 | Major | Pindah karyawan dan muat ulang di tengah proses tidak dibahas | Diterima (bagian 4; pemilih karyawan terkunci selama proses, PK-U6 4.2) |
| C5 | Major | Keadaan tombol tidak lengkap | Diterima (bagian 3) |
| C6 | Major | Dua jalur pencocokan dan pengirim `tier` tidak dijelaskan | Diterima (bagian 2) |
| C7 | Major | Bagian yang berlaku saat flag mati tidak lengkap | Diterima (bagian 7) |
| C8 | Nit | Kode temuan tanpa penjelasan | Diterima sebagian: masalah tiap kode ada di bagian 1 dan judul bagian |

## egm-design: 3 Blocker, 6 Major, 1 Nit
| # | Tingkat | Temuan | Triase |
| --- | --- | --- | --- |
| D1 | Blocker | Satu pilihan HR menyebar ke kompetensi dan orang lain | Diterima: per kompetensi |
| D2 | Blocker | Tebakan untuk temuan tanpa kompetensi mendahului pilihan HR | Diterima: tidak menebak saat HR bisa memilih |
| D3 | Blocker | Course yang ditugaskan bisa berbeda dari yang tampil | Diterima untuk pencocokan ulang saat rencana dibuat; balapan di `assign` dicatat sebagai sisa (bagian 10) |
| D4 | Major | Klik saat gap baru dimuat | Diterima: kartu lama dikosongkan |
| D5 | Major | Kunci tombol dan muat ulang terlambat | Diterima |
| D6 | Major | Temuan yang tidak dilihat HR ikut diproses | Diterima: id temuan dicatat saat klik |
| D7 | Major | Jalur course lama bisa menimpa course orang lain saat flag mati | Dicatat sebagai sisa (bagian 10), perilaku lama |
| D8 | Major | Status pemilih berbeda dari kartu; course Moodle selalu gagal | Status: tidak diubah, alasan di bagian 3. Moodle: sisa (bagian 10), perilaku lama |
| D9 | Major | Status dampak hilang; baca `impact_session_id` sebelum dikosongkan | Diterima |
| D10 | Nit | `requireNotHeld` harus opsional; test cookie palsu | Diterima |

## egm-implementation-readiness: 1 Blocker, 7 Major, 2 Nit
| # | Tingkat | Temuan | Triase |
| --- | --- | --- | --- |
| I1 | Blocker | Kunci tombol di gap baru | Diterima (sama dengan D5) |
| I2 | Major | Course dari `POST plan` tidak dibandingkan | Diterima (sama dengan D3) |
| I3 | Major | Kontrak `coursesFor` dan kunci kompetensi | Diterima |
| I4 | Major | Pilihan HR menyebar | Diterima (sama dengan D1) |
| I5 | Major | Tombol tidak cocok dengan `cardState` | Tidak diubah, alasan di bagian 3 |
| I6 | Major | Status dampak hilang | Diterima |
| I7 | Major | Urutan SQL saat `tier` kosong | Diterima, test di tiga jalur |
| I8 | Major | Test lama yang berubah tidak didaftar | Diterima (bagian 8) |
| I9 | Nit | Tanda tangan fungsi | Diterima |
| I10 | Nit | `reviewCatalog` juga tanpa rujukan gap wajib | Diterima |
