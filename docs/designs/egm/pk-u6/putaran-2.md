# PK-U6 review egm putaran 2 (persona langsung)

## Tahap 8 · egm-zoom-out
Verdict: lulus dengan perubahan. 0 🔴, 4 🟡, 4 🟢.
- 🟡1 Flag di `scripts/demo-flags.js` menyala tiap deploy staging (seed-dev langkah 6) dan seed-uat-kosong, bertentangan dengan §9 "keputusan user"; preseden b5b tidak memasukkan flag baru ke seed.
- 🟡2 §4.6 mengklaim jalur massal tetap ada "dengan flag mati" padahal flag per tenant; kutipan transkrip 2954 dipotong.
- 🟡3 Status per karyawan menduplikasi logika kartu (`pendingTraining`/`allSent`/`allPlanned`/`pendingHandoff`); usul satu `scope()` dipakai bersama.
- 🟡4 Ukur 120 karyawan opsional, padahal itu alasan paket; jadikan syarat.
- 🟢5 Catatan proses tahap 5 (synthesizer tanpa subagent) harus jujur. 🟢6 §4.2 setingkat kode. 🟢7 kunci + salinan redundan. 🟢8 "Tinjau" pakai `routeOpen`.

## Ulangan tahap 7 · egm-design
Verdict: belum siap. 1 🔴, 7 🟡, 7 🟢.
- 🔴B1 Kotak modul per orang mematahkan fallback E-02: temuan Gap OKR tanpa kompetensi tidak dapat rekomendasi → `NEEDS_MODULE`.
- 🟡M1 `aria-disabled` pada select native tidak mencegah ganti. M2 fokus hilang setelah solusi (sekali per orang). M3 biaya muat ulang ~n². M4 rencana yang tidak bisa ditugaskan membuat orang macet. M5 kasus `userId` tak dikenal/hilang/gap berubah. M6 salinan aksi harus mencakup saran AI, perbaikan, modul. M7 nama kembar.
- 🟢N1 gerbang `routeOpen`; N2 sesi terbaru saja; N3 "Selesai" saat INA mati/ekspor LMS; N4 vitest tidak ada; N5 status setelah solusi tidak diumumkan; N6 0 karyawan + userId; N7 privasi UUID di URL HR wajar.

Triase: `docs/designs/pk-u6-tinjauan-per-karyawan.md` bagian 10.
