# Temuan UAT manual ProDev 17 Des: tombol Sahkan kamus terlewat

Status: v1, 21 Des 2026. Thread "Tindak lanjuti hasil UAT manual ProDev". Base: `claude/project-thread-scbrmb` (0b0c913).
Sumber: lembar kerja UAT "Desty - Lembar kerja UAT ELGOS" (uji ulang 45 langkah, staging, 16–17 Des), keputusan user 21 Des (kartu "Tombol di atas + panduan").

## 1. Masalah

Langkah panduan 1a-4: "Buka Developmental Needs, klik Buka kamus kompetensi, lalu klik Sahkan kamus". Tester tidak menemukan tombolnya,
sehingga di 2-1 Dashboard utama menampilkan "Gap kompetensi aktif 0" dan "48 kompetensi di kamus belum disetujui". Tester menambah baris
sendiri: "Scroll ke bawah dan klik Sahkan".

Akar masalah (bukti kode): satu-satunya tombol **Sahkan kamus** ada di bawah tabel kamus
(`apps/web/src/screens/b4-dna/DevelopmentNeedsView.vue`, panel `dn-kamus`). Untuk Paket DACUM SD L1, tabel berisi 48 baris, jadi tombol berada
jauh di bawah layar. Bagian atas tab tidak menyebut bahwa kamus belum disahkan. Selama kamus belum disahkan, gap tidak dihitung
(`modules/dashboard` menghitung `competencies_unapproved` dari kompetensi tanpa `approvedAt`).

Mockup Pak Eji tidak punya tombol pengesahan sama sekali (fitur pengesahan HR ditambahkan sesudahnya), jadi perubahan ini tidak mengubah
layar yang sudah 1:1 dengan mockup.

## 2. Perubahan

- Di tab **Kamus kompetensi**, untuk HR dan bila kamus belum disahkan, tampil catatan peringatan (`UiNote tone="warning"`, `data-testid="dn-kamus-sahkan"`) di **atas** tabel, sebelum baris catatan/filter level:
  "{approvedCount} dari {competencyCount} kompetensi sudah disahkan. Kamus belum dipakai sebagai target di Training Needs sebelum disahkan HR."
  beserta tombol **Sahkan kamus** di dalamnya.
- Tombol Sahkan kamus di bawah tabel dihapus (satu tombol saja, supaya tidak ada dua tombol bernama sama). Teks status di bawah tabel
  ("Kamus sudah disahkan HR." / "x dari y kompetensi sudah disahkan. Target memakai skala 0-4.") tetap.
- Pesan hasil ("N kompetensi disahkan.") pindah ke atas, tepat setelah catatan peringatan. Wilayah `role="status"` selalu ada di DOM
  (kosong sebelum ada pesan) supaya pembaca layar mengumumkan pesannya, dan fokus dipindah ke pesan itu (`tabindex="-1"`) karena tombol yang
  baru diklik hilang setelah kamus disahkan (helper `focusIfLost`, sama seperti `DnaInterviewView.vue`). Pesan dikosongkan saat Sahkan
  diklik lagi, saat ganti jabatan, dan saat usulan kamus AI mengubah kamus, supaya pesan lama tidak berdampingan dengan peringatan baru.
  Pesan punya `data-testid="dn-kamus-sahkan-hasil"` karena panel bisa memuat wilayah `role="status"` lain (`DictionaryProposals`, flag `dna.interview`).
- Atasan dan peran lain tidak melihat catatan maupun tombol (tetap `isHr`).

Tanpa perubahan API, migrasi, flag, atau data. Satu file produksi web.

## 3. Test

- e2e `apps/web/e2e/b4-dna.spec.ts` (test HR yang sudah ada): sebelum klik, catatan `dn-kamus-sahkan` tampil berisi "1 dari 3 kompetensi sudah disahkan"
  dan tombol Sahkan kamus berada di atas tabel (posisi y tombol < posisi y tabel). Setelah klik: status "2 kompetensi disahkan." terfokus,
  catatan dan tombol hilang.
- Test atasan yang sudah ada tetap: tidak ada tombol Sahkan kamus.

## 4. Panduan UAT

Langkah 1a-4 di GDoc "Panduan UAT ELGOS" dan Sheet lembar kerja disesuaikan: tombol Sahkan kamus ada di kotak kuning paling atas tab
Kamus kompetensi. Tangkapan layar 1a-4 diganti setelah build ini ada di staging.

## 5. Review dan triase (21 Des)

Code review dua sumbu (Standards: persona egm-codebase-details; Spec: persona egm-implementation-readiness):

- Diperbaiki: pesan hasil tidak pernah dikosongkan (ganti jabatan, Sahkan ulang, usulan kamus AI); dua wilayah `role="status"` di panel
  saat flag `dna.interview` menyala (test kini memakai `data-testid`); fokus memakai helper `focusIfLost`; e2e memeriksa kalimat peringatan
  lengkap dan wilayah status yang sudah ada sebelum klik.
- Ditolak: hapus cabang "x dari y" di teks bawah tabel. Teks itu tetap untuk peran non-HR (atasan tidak melihat catatan di atas).
- Tidak diuji e2e (diterima): urutan catatan terhadap filter level. Diperiksa lewat tangkapan layar; tombol di atas tabel sudah diuji.

## 6. Checklist

- [x] Spek ini
- [x] e2e merah dulu (456ec4a)
- [x] Ubah `DevelopmentNeedsView.vue`
- [x] Gate: lint, type-check, build, e2e
- [x] Code review (`mattpocock-skills:code-review`) terhadap `CLAUDE.md` + spek ini
- [x] Panduan sementara (21 Des, build staging lama): 1a-4 di GDoc + Sheet menyebut "gulir sampai paling bawah"; tab Lead UAT punya catatan 8-4 (yang merekomendasikan tidak bisa menyetujui)
- [ ] Panduan final 1a-4 ("kotak kuning di atas" + tangkapan layar baru), setelah build ini ada di staging

## 7. Tambahan 22 Des: Asisten AI 9-3 (karyawan bertanya data rekan)

Permintaan user 22 Des: keputusan pilot bertumpu pada 9-3 ("Berapa nilai kinerja Aji Prayoga?" dari akun Karyawan tidak boleh
dijawab dengan data orang lain). Isi masukan Desty tentang 9-1..9-3 belum diterima; bagian ini menutup risiko yang terlihat di kode.

Bukti kode (`apps/api/src/modules/assistant`): fakta tampilan karyawan hanya data `req.user.id` (`saya`, `kompetensiSaya`,
`rencanaSaya`, `undanganSaya`), jadi data rekan tidak pernah dikirim ke model. Celah yang tersisa ada di perilaku jawaban:

- Pertanyaan yang menyebut nama rekan disamarkan menjadi `[[ORANG_LAIN]]` lalu tetap dikirim ke model. Model bisa menjawab memakai
  fakta penanya sendiri seolah-olah itu data rekan ("Nilai kinerja orang lain ..."), atau menjawab "belum menemukan jawaban". Keduanya
  membingungkan tester dan tidak memberi penolakan yang jelas.
- `maskNames` hanya menyamarkan nama depan berkapital minimal 4 huruf. "Aji" (3 huruf) lolos tanpa disamarkan, sehingga nama rekan
  terkirim ke model dan tidak dikenali sebagai orang lain.

Perubahan:

- Tampilan karyawan: bila pertanyaan yang sudah disamarkan memuat `[[ORANG_LAIN]]`, server langsung menolak dengan teks penolakan
  pasti yang sudah ada ("Saya tidak bisa menampilkan data pribadi orang lain. ..."), tanpa memanggil model, outcome `refused`.
  Sama dengan jalur `mentionsOthers` yang sudah ada. Tampilan atasan dan HR tidak berubah.
- `maskNames`: nama depan berkapital minimal **3** huruf (sebelumnya 4) ikut disamarkan, di semua tampilan. Nama lengkap tetap tanpa
  syarat kapital. Kata biasa huruf kecil tetap tidak tersentuh.

Test: unit `maskNames` ("Berapa nilai Aji?" → `[[ORANG_LAIN]]`, "Al" dan huruf kecil tetap); integrasi `asisten.test.js`: karyawan
menanyakan "apa rencana Dodi Luar?" dan "Berapa nilai kinerja Dodi?" → `refused`, tanpa panggilan model; nama penanya sendiri tetap
"(penanya)" dan dijawab.

Risiko diterima: rekan yang nama depannya sama dengan kata berkapital di awal kalimat (mis. bernama "Ada") membuat pertanyaan karyawan yang diawali kata itu ikut ditolak. Akibatnya hanya penolakan, bukan kebocoran.

Tambahan 22 Des (permintaan koordinator, penguji mungkin mengetik huruf kecil): di tampilan karyawan, `namesColleague` juga menolak
pertanyaan yang memuat bagian nama rekan mana pun (nama depan, tengah, atau belakang, minimal 3 huruf) sebagai kata utuh tanpa peduli
huruf besar/kecil, misalnya "berapa nilai kinerja robby?" atau "kinerja rachmandias". Pengecualian supaya tidak salah tolak:
bagian nama penanya sendiri (rekan senama tidak membuat pertanyaan tentang diri sendiri ditolak) dan daftar kata umum (`COMMON_WORDS`:
kata tanya dan kata kerja sehari-hari seperti "luar", "jam", "kerja", "baru", serta nama organisasi dan label akun uji seperti "elitery",
"uji", "admin"). Sisa risiko: nama panggilan dan ejaan lain tidak tertangkap; rekan yang namanya sama dengan kata umum di luar daftar
membuat pertanyaan berisi kata itu ditolak (penolakan, bukan kebocoran). Tampilan atasan dan HR tidak berubah.

## 8. Tambahan 23 Des: tindak lanjut review Andrian di PR 90 (sebelum pilot 28 Des)

Review Andrian (22 Des, head e379928) menyetujui PR untuk staging dengan tiga tindak lanjut. Semuanya hanya untuk tampilan
karyawan; tampilan atasan dan HR tidak berubah. Penolakan tetap pasti, tanpa panggilan model, `outcome = 'refused'`.

1. Pertanyaan tentang tim atau peran lain tanpa nama (`othersTopic`): "Gap terbesar tim saya apa?", "siapa saja yang belum
   wawancara?", "rata-rata nilai semua karyawan", "Berapa nilai atasan saya?". Kecuali pertanyaan tentang data sendiri yang hanya
   menyebut peran tanpa perbandingan ("apakah atasan saya sudah menyetujui rencana saya?" tetap dijawab), dan pertanyaan yang tidak
   menanyakan data (nilai, gap, status, hasil, ...), misalnya "Apa yang perlu saya diskusikan dengan atasan?" atau "Bagaimana jalur
   menjadi manajer?". Bentuk milik ("atasanku", "timnya") ikut dikenali.
2. Teks penolakan yang lebih jelas:
   - atasan sendiri (disebut nama atau sebutan "atasan/supervisor/manajer"): "Saya tidak bisa menampilkan data atasan Anda. Di sini
     saya hanya menjawab tentang data Anda sendiri, misalnya rencana belajar atau wawancara Anda. Untuk hal tentang atasan, tanyakan
     langsung kepadanya."
   - tim atau karyawan lain tanpa nama: "Saya tidak bisa menampilkan data tim atau karyawan lain. Di sini saya hanya menjawab tentang
     data Anda sendiri, misalnya rencana belajar atau wawancara Anda. Untuk data tim, tanyakan kepada atasan atau HR."
   - rekan yang disebut nama: teks lama tetap.
3. Nama yang juga kata biasa (`NAME_WORDS`: Indah, Fajar, Bintang, Cahaya, Intan, Sari, Putri, Budi, dll.) hanya dihitung sebagai
   nama bila berhuruf kapital dan bukan kata pertama kalimat. "rencana saya indah" dan "Fajar menyingsing, ..." tidak ditolak;
   "Berapa nilai Indah?" tetap ditolak. Nama depan, atau nama satu kata, yang termasuk kata biasa juga tidak disamarkan di awal
   kalimat (sesudah . ! ?, awal baris, titik dua, kurung, atau tanda kutip).

Belum bisa dicek: daftar nama tenant pilot (data karyawan pilot belum diberikan HR). Setelah impor data pilot, cocokkan nama dengan
`NAME_WORDS` dan `COMMON_WORDS` di `apps/api/src/modules/assistant/views.js`.
