// Master UAT ELGOS: satu kasus per use case di mockup final Pak Eji (aksi-mockup-per-layar.txt).
// Tiap kasus: id, peran, akun, modul, layar (id layar mockup), judul, prasyarat, langkah (teks untuk penguji manusia),
// harapan, dan jalan(U) = langkah otomatis yang sama (Playwright). Urutan penting: kasus yang mengubah tampilan
// (pengalih "Karyawan (saya)") merotasi token, jadi selalu terakhir untuk akunnya.
//
// API U (lihat uat-penuh.mjs):
//   U.ke(path)            buka rute
//   U.tab(label)          klik tab
//   U.ada(label|re, ket?) cek elemen terlihat (tombol/tautan/tab/isian/teks); gagal dicatat, tidak berhenti
//   U.klik(label|re|loc)  klik elemen (gagal bila tidak ada)
//   U.isi(label, teks)    isi kolom berlabel
//   U.harap(cond, pesan)  cek bebas
//   U.page, U.S           akses Playwright langsung

import { KASUS_TNA } from './kasus-tna.mjs'
import { KASUS_UAT } from './kasus-uat-11des.mjs'

const HR = 'HR / L&D', AT = 'Atasan', KY = 'Karyawan', AD = 'Admin Organisasi', SA = 'Admin Platform', PM = 'Pimpinan'

const KASUS_LAYAR = [
  // ------------------------------------------------------------------ Login
  { id: 'LG-01', peran: 'Semua', akun: null, modul: 'Login', layar: 'login--cred',
    judul: 'Halaman Masuk: minta link login lewat email',
    prasyarat: 'Belum login', langkah: ['Buka /login', 'Isi email hr@demo.test', 'Lihat tombol kirim link'],
    harapan: 'Isian email dan tombol kirim link tampil. Kata sandi dan OTP 6 digit di mockup diganti link email (keputusan PD-10 B, 19 Nov).',
    async jalan(U) {
      await U.ke('/login')
      await U.ada(/email/i, 'isian email')
      await U.ada(/Kirim|Masuk/i, 'tombol kirim link')
      await U.ada(/SSO/i, 'badge SSO perusahaan (mockup)', { lunak: true })
    } },

  // ------------------------------------------------------------------ HR
  { id: 'HR-01', peran: HR, akun: 'hr', modul: 'Dashboard', layar: 'hr--dash', judul: 'Dashboard utama: ringkasan, Pareto, Perlu tindakan',
    prasyarat: 'Login hr@', langkah: ['Buka Dashboard', 'Gulir ke Status modul dan Pareto', 'Klik "Tinjau" di Perlu tindakan'],
    harapan: 'KPI, Pareto 20/80 dan Perlu tindakan tampil; "Tinjau" membuka antrean Review hasil AI.',
    async jalan(U) {
      await U.ke('/dashboard')
      await U.ada(/Pareto/i, 'Pareto 20/80'); await U.ada('Buka'); await U.ada('Tinjau')
      await U.klikPindah('Tinjau', 'Tinjau membuka antrean review')
    } },
  { id: 'HR-02', peran: HR, akun: 'hr', modul: 'Developmental Needs', layar: 'hr--dna--dash', judul: 'DNA ringkasan + pilih jabatan + tautan pintas',
    prasyarat: 'Login hr@', langkah: ['Menu Developmental Needs', 'Lihat kartu jabatan (Engineer Service Delivery, Solution Architect, Project Manager)', 'Klik "Lihat kebutuhan per pegawai" dan "Buka kamus kompetensi"'],
    harapan: 'Empat tab, tiga jabatan dengan status kamus, dua tautan pintas jalan.',
    async jalan(U) {
      await U.ke('/dna')
      for (const t of ['Ringkasan', 'Kamus kompetensi', /^Kurikulum/, 'Kebutuhan pengembangan pegawai']) await U.ada(t, 'tab')
      await U.ada(/Engineer Service Delivery|Service Delivery/, 'jabatan ESD'); await U.ada(/Solution Architect/, 'jabatan SA', { lunak: true }); await U.ada(/Project Manager/, 'jabatan PM', { lunak: true })
      await U.harap(!(await U.page.getByText('Buka wawancara AI', { exact: true }).count()), 'tidak ada "Buka wawancara AI" di DNA (DN-1: tidak lagi ke wawancara CCA; wawancara DNA di balik flag dna.interview, mati)'); await U.ada('Lihat kebutuhan per pegawai'); await U.ada('Buka kamus kompetensi')
      await U.klik('Lihat kebutuhan per pegawai'); await U.jeda(); await U.ke('/dna'); await U.klik('Buka kamus kompetensi')
    } },
  { id: 'HR-03', peran: HR, akun: 'hr', modul: 'Developmental Needs', layar: 'hr--dna--kamus', judul: 'Kamus kompetensi + filter level',
    prasyarat: 'Login hr@', langkah: ['Tab Kamus kompetensi', 'Filter Basic, Intermediate, Advanced, Semua'], harapan: 'Daftar kompetensi tersaring per level.',
    async jalan(U) {
      await U.ke('/dna'); await U.tab('Kamus kompetensi')
      for (const f of ['Basic', 'Intermediate', 'Advanced', 'Semua']) await U.klik(U.page.getByRole('tabpanel').getByRole('button', { name: f, exact: true }))
    } },
  { id: 'HR-04', peran: HR, akun: 'hr', modul: 'Developmental Needs', layar: 'hr--dna--kur', judul: 'Kurikulum Basic · Intermediate · Advanced',
    prasyarat: 'Login hr@', langkah: ['Tab Kurikulum'], harapan: 'Kurikulum BIA tampil dengan modul per level.',
    async jalan(U) { await U.ke('/dna'); await U.tab(/^Kurikulum/); await U.ada(/Basic/); await U.ada(/Intermediate/); await U.ada(/Advanced/) } },
  { id: 'HR-05', peran: HR, akun: 'hr', modul: 'Developmental Needs', layar: 'hr--dna--peg', judul: 'Kebutuhan pengembangan per pegawai',
    prasyarat: 'Login hr@', langkah: ['Tab Kebutuhan pengembangan pegawai', 'Klik Dimas'], harapan: 'Rencana pengembangan Dimas terbuka.',
    async jalan(U) { await U.ke('/dna'); await U.tab('Kebutuhan pengembangan pegawai'); await U.klik(U.page.getByRole('tabpanel').getByRole('button', { name: /Dimas/ })) } },
  { id: 'HR-06', peran: HR, akun: 'hr', modul: 'Developmental Needs', layar: 'hr--dna--dash', judul: 'DNA tidak membuka wawancara Core Competencies (bug 8 Des, DN-1)',
    prasyarat: 'Login hr@; flag dna.interview mati (bawaan)', langkah: ['Buka Developmental Needs', 'Pastikan tidak ada tombol "Buka wawancara AI" yang membawa ke Core Competencies'],
    harapan: 'Tanpa tombol selama dna.interview mati; bila flag menyala tombol membuka /dna/wawancara (dicakup e2e DN-1).',
    async jalan(U) { await U.ke('/dna'); await U.ada('Buka kamus kompetensi', 'layar DNA termuat'); await U.harap(!(await U.page.getByText('Buka wawancara AI', { exact: true }).count()), 'tidak ada "Buka wawancara AI" di DNA (DN-1: tidak lagi ke wawancara CCA; wawancara DNA di balik flag dna.interview, mati)') } },
  { id: 'HR-07', peran: HR, akun: 'hr', modul: 'Training Needs', layar: 'hr--tna--dash', judul: 'TNA ringkasan + contoh wawancara',
    prasyarat: 'Login hr@', langkah: ['Menu Training Needs', 'Lihat tab Ringkasan', 'Klik "Contoh wawancara"'], harapan: 'Tab Ringkasan/Gap kompetensi/Gap OKR; contoh wawancara fiktif terbuka (regresi 8 Des T-04).',
    async jalan(U) {
      await U.ke('/tna'); for (const t of ['Ringkasan', 'Gap kompetensi', 'Gap OKR']) await U.ada(t, 'tab')
      await U.ada('Lihat gap kompetensi'); await U.klikPindah('Contoh wawancara', 'contoh wawancara terbuka')
      await U.ada(U.page.getByRole('heading', { level: 1, name: 'Contoh wawancara akar masalah' }), 'judul contoh wawancara')
      await U.harap(!(await U.page.getByText(/Belum ada wawancara/).filter({ visible: true }).count()), 'contoh wawancara berisi percakapan (bukan halaman kosong)')
    } },
  { id: 'HR-08', peran: HR, akun: 'hr', modul: 'Training Needs', layar: 'hr--tna--komp / hr--tna--okr', judul: 'Gap kompetensi dan Gap OKR',
    prasyarat: 'Login hr@', langkah: ['Tab Gap kompetensi', 'Tab Gap OKR'], harapan: 'Tabel gap tampil di kedua tab.',
    async jalan(U) { await U.ke('/tna'); await U.tab('Gap kompetensi'); await U.ada(U.page.getByRole('table').first(), 'tabel gap kompetensi'); await U.tab('Gap OKR'); await U.ada(U.page.getByRole('table').first(), 'tabel gap OKR') } },
  { id: 'HR-09', peran: HR, akun: 'hr', modul: 'Training Needs', layar: 'hr--gap', judul: 'Detail gap: tugaskan wawancara akar masalah',
    prasyarat: 'Login hr@', langkah: ['Dashboard → Pareto baris teratas', 'Klik "Mulai wawancara akar masalah"', 'Pilih Pilot L1, centang karyawan, isi tenggat → Tugaskan (atau Batal bila tak ada kandidat)'],
    harapan: 'Dialog penugasan tampil; "Langsung ke tinjauan HR" tersedia.',
    async jalan(U) {
      await U.ke('/tna'); await U.tab('Gap kompetensi')
      await U.klik(U.page.getByRole('tabpanel').getByRole('link').first())
      await U.ada('Langsung ke tinjauan HR'); await U.klik('Mulai wawancara akar masalah')
      await U.ada(U.page.getByRole('dialog'), 'dialog penugasan')
      const batal = U.page.getByRole('dialog').getByRole('button', { name: /Batal/ }); if (await batal.count()) await U.klik(batal)
    } },
  { id: 'HR-10', peran: HR, akun: 'hr', modul: 'Training Needs', layar: 'hr--review', judul: 'Tinjauan HR: klasifikasi + Tugaskan di EliteMentor + tindakan INA',
    prasyarat: 'Login hr@; ada temuan "Perlu ditinjau HR"', langkah: ['Detail gap → "Langsung ke tinjauan HR"', 'Pada temuan pelatihan klik Training Needs, pada temuan SOP klik Improvement Needs', 'Klik "Tugaskan di EliteMentor"', 'Klik "Buat tindakan di Improvement Needs"'],
    harapan: 'Klasifikasi tersimpan; penugasan EliteMentor terkirim; tindakan baru dibuat.',
    async jalan(U) {
      await U.ke('/tna'); await U.tab('Gap kompetensi'); await U.klik(U.page.getByRole('tabpanel').getByRole('link').first())
      await U.klik('Langsung ke tinjauan HR')
      await U.ada('Perlu ditinjau HR'); await U.ada(U.page.getByRole('button', { name: 'Training Needs' }).first(), 'tombol Training Needs')
      await U.ada(U.page.getByRole('button', { name: 'Improvement Needs' }).first(), 'tombol Improvement Needs')
      const tg = U.page.getByRole('button', { name: 'Tugaskan di EliteMentor' })
      if (await tg.isEnabled().catch(() => false)) { await U.klik(tg); await U.jeda(2500) } else U.catat('Tugaskan di EliteMentor nonaktif: penugasan sudah terkirim sebelumnya')
      await U.ada(/Penugasan terkirim ke EliteMentor/, 'penugasan EliteMentor terkirim')
      const masalah = U.page.getByText('Ada masalah').filter({ visible: true })
      await U.harap(!(await masalah.count()), 'Tugaskan di EliteMentor tanpa pesan "Ada masalah"' + ((await masalah.count()) ? ': ' + (await U.page.locator('[role=alert], .el-error-summary').first().innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200) : ''))
      const bt = U.page.getByRole('button', { name: 'Buat tindakan di Improvement Needs' })
      if (await bt.count()) { await U.klik(bt); await U.jeda(2000) } else await U.ada(/tindakan perbaikan dibuat/, 'tindakan perbaikan sudah dibuat sebelumnya')
    } },
  { id: 'HR-11', peran: HR, akun: 'hr', modul: 'Improvement Needs', layar: 'hr--ina', judul: 'Improvement Needs: daftar tindakan + verifikasi AI',
    prasyarat: 'Login hr@; HR-10 sudah jalan', langkah: ['Menu Improvement Needs', 'Buka satu tindakan, ubah status', 'Klik "Buka wawancara AI"'],
    harapan: 'Tindakan dari HR-10 muncul (G1); status "Berjalan" bisa dipilih; verifikasi AI terbuka.',
    async jalan(U) {
      await U.ke('/ina'); await U.harap((await U.page.locator('option', { hasText: 'Berjalan' }).count()) + (await U.page.getByText('Berjalan').count()) > 0, 'status Berjalan tersedia')
      await U.ada(U.page.getByRole('table', { name: 'Tindakan perbaikan' }), 'tabel tindakan')
      await U.klik(U.page.getByRole('table', { name: 'Tindakan perbaikan' }).getByRole('link').first()); await U.jeda()
      await U.ke('/ina'); await U.klik('Buka wawancara AI')
    } },
  { id: 'HR-12', peran: HR, akun: 'hr', modul: 'Core Competencies', layar: 'hr--cc--vm / hr--cc--val', judul: 'Core Competencies: Visi & Misi, Nilai',
    prasyarat: 'Login hr@', langkah: ['Menu Core Competencies', 'Tab Corporate Vision & Mission', 'Tab Corporate Values, klik "Wawancarai karyawan yang belum selesai"'],
    harapan: 'Kedua tab berisi data; tombol wawancarai membuka tab Wawancara AI.',
    async jalan(U) {
      await U.ke('/cc'); for (const t of ['Corporate Vision & Mission', 'Corporate Values', 'Wawancara AI']) await U.ada(t, 'tab')
      await U.ada('Buka wawancara AI'); await U.tab('Corporate Values'); await U.klik('Wawancarai karyawan yang belum selesai')
    } },
  { id: 'HR-13', peran: HR, akun: 'hr', modul: 'Core Competencies', layar: 'hr--cc--aiv-list', judul: 'Wawancara AI pimpinan & karyawan: hasil, pratinjau, tugaskan',
    prasyarat: 'Login hr@', langkah: ['Tab Wawancara AI', 'Klik "Lihat hasil" pimpinan', '"Pratinjau sesi pimpinan"', '"Tugaskan" satu pimpinan', 'Tunjuk "Tugaskan semua"'],
    harapan: 'Ringkasan hasil dan pratinjau tampil; penugasan tersimpan.',
    async jalan(U) {
      await U.ke('/cc'); await U.tab('Wawancara AI')
      await U.ada('Tugaskan semua'); await U.ada('Lihat Vision & Mission'); await U.ada('Lihat Corporate Values'); await U.ada(/Menunggu atasan/, 'status Menunggu atasan', { lunak: true })
      await U.klik('Lihat hasil'); await U.jeda(); await U.page.keyboard.press('Escape')
      await U.klik('Pratinjau sesi pimpinan'); await U.jeda()
      const t = U.page.getByRole('button', { name: /^Tugaskan$/ }); if (await t.count()) { await U.klik(t); await U.jeda(); const d = U.page.getByRole('dialog'); if (await d.count()) { const ok = d.getByRole('button', { name: /Tugaskan/ }); if (await ok.count()) await U.klik(ok.last()) } } else U.catat('tidak ada pimpinan yang belum ditugaskan')
    } },
  { id: 'HR-14', peran: HR, akun: 'hr', modul: 'Learning Intervention', layar: 'hr--lib', judul: 'Library: filter, detail modul, minta ke Mahaka, kembangkan',
    prasyarat: 'Login hr@', langkah: ['Menu Library', 'Filter jabatan, Prioritas Pareto saja, K/S/A, level, kategori', 'Klik modul → panel detail', '"Minta ke Mahaka Institute" / "Kembangkan dengan ELGOS"', '"Minta modul prioritas yang generik"'],
    harapan: 'Filter menyaring; panel detail menampilkan dua jalur; permintaan tercatat.',
    async jalan(U) {
      await U.ke('/lib')
      for (const f of ['Semua jabatan', 'Prioritas Pareto saja', 'Knowledge', 'Skill', 'Attitude', 'Basic', 'Intermediate', 'Advanced', 'Technical']) await U.ada(f, 'filter ' + f, { lunak: f === 'Semua jabatan' })
      await U.klik('Prioritas Pareto saja'); await U.klik('Knowledge'); await U.klik('Semua modul').catch(() => {})
      await U.klik('Semua modul'); await U.klik(U.page.getByRole('button', { name: /^Semua$/ }).first())
      const belum = U.page.getByRole('button', { name: /Belum tersedia/ }).first()
      await U.klik((await belum.count()) ? belum : U.page.getByRole('button', { name: /Manajemen problem/ }))
      await U.ada('Minta ke Mahaka Institute'); await U.ada('Kembangkan dengan ELGOS')
      await U.klik('Minta ke Mahaka Institute'); await U.jeda(1500); await U.ada(/sudah dicatat|Diminta/, 'permintaan tercatat')
      await U.ada(/Minta modul prioritas yang generik/, 'minta modul prioritas')
    } },
  { id: 'HR-15', peran: HR, akun: 'hr', modul: 'Learning Intervention', layar: 'hr--prog', judul: 'Program & Course: tab level, detail, kembangkan, minta',
    prasyarat: 'Login hr@', langkah: ['Menu Program & Course', 'Tab Basic, Intermediate, Advanced', 'Klik "Detail", lalu "Kembangkan" / "Minta ke Mahaka"', '"Minta semua modul generik di program ini"'],
    harapan: 'Tiga tab berisi course; aksi tersedia.',
    async jalan(U) {
      await U.ke('/prog')
      await U.ada(/Basic ·/, 'tab Basic'); await U.ada(/Intermediate ·/, 'tab Intermediate'); await U.ada(/Advanced ·/, 'tab Advanced')
      await U.ada(/Engineer Service Delivery|Service Delivery/, 'jabatan')
      await U.ada('Minta semua modul generik di program ini'); await U.ada('Kembangkan'); await U.ada('Minta ke Mahaka')
      await U.klik(/^Advanced ·/); await U.jeda(800)
      await U.harap((await U.page.getByRole('link', { name: 'Detail' }).filter({ visible: true }).count()) > 0, 'tab Advanced berisi course')
      await U.klikPindah('Detail', 'Detail membuka modul di Library')
      if (false) await U.harap(!(await U.page.getByText(/Belum ada|kosong/i).filter({ visible: true }).count()), 'tab Advanced berisi course')
    } },
  { id: 'HR-16', peran: HR, akun: 'hr', modul: 'Learning Intervention', layar: 'hr--req / hr--lidev--1..4', judul: 'Pengembangan modul 4 langkah + kirim ke SME',
    prasyarat: 'Login hr@', langkah: ['Menu Permintaan & pengembangan', '"Buka" draf SD-B1', 'Ketik di isian tujuan', 'Lanjut: rancang materi → asesmen → tinjau dan ajukan', '"Kirim ke SME untuk tinjauan"', '"Ke daftar permintaan"'],
    harapan: 'Mengetik tidak memicu galat (G7); draf terkirim ke SME.',
    async jalan(U) {
      await U.ke('/req'); await U.ada('Kembangkan', 'tombol Kembangkan', { lunak: true })
      // draf SD-B1 bisa sudah dikirim ke SME oleh putaran sebelumnya; pakai jalur Kembangkan (SD-A1) bila begitu
      if (await U.page.getByText('Menunggu tinjauan SME').filter({ visible: true }).count()) await U.klikPindah('Kembangkan', 'Kembangkan membuka draf baru')
      else await U.klikPindah(/^Buka$/, 'Buka membuka draf')
      await U.jeda(1200)
      // #70 LI-29: langkah 1 berupa tabel baca + "Ubah" per baris; buka isian dulu supaya regresi G7 (galat saat mengetik) tetap diuji
      const ubah = U.page.getByRole('button', { name: /^Ubah/ }).filter({ visible: true })
      if (await ubah.count()) { await U.S.klik(ubah.first()); await U.jeda(600) }
      const isi = U.page.locator('textarea, input[type=text]').filter({ visible: true }).first()
      if (await isi.count()) { await U.S.klik(isi); await isi.pressSequentially(' (uji UAT)', { delay: 30 }) } else U.gagal('tidak ada isian di langkah 1')
      // isian ada di dialog "Ubah tujuan terukur"; terapkan supaya dialog tertutup sebelum Lanjut
      const terapkan = U.page.getByRole('button', { name: 'Terapkan', exact: true }).filter({ visible: true })
      if (await terapkan.count()) { await U.S.klik(terapkan); await U.jeda(600) }
      for (const l of [/Lanjut: rancang materi/, /Lanjut: asesmen/, /Lanjut: tinjau/]) await U.klik(l)
      await U.klik('Kirim ke SME untuk tinjauan'); await U.jeda(1500); await U.klik('Ke daftar permintaan')
    } },
  { id: 'HR-17', peran: HR, akun: 'hr', modul: 'Learning Delivery', layar: 'hr--ld--dash', judul: 'LD ringkasan: pengingat, ajakan, konfirmasi, buka pelatihan',
    prasyarat: 'Login hr@', langkah: ['Menu Learning Delivery', 'Klik "Kirim pengingat", "Kirim ajakan", "Minta konfirmasi"', 'Klik "Buka pelatihan"'],
    harapan: 'Tiap aksi berubah jadi status terkirim; Buka pelatihan membuka detail.',
    async jalan(U) {
      await U.ke('/ld')
      for (const a of ['Kirim pengingat', 'Kirim ajakan', 'Minta konfirmasi']) { await U.klik(a); await U.jeda(1200) }
      await U.ada(/terkirim/i, 'status terkirim')
      await U.klik('Buka pelatihan')
    } },
  { id: 'HR-18', peran: HR, akun: 'hr', modul: 'Learning Delivery', layar: 'hr--ld--run / hr--ld--soon', judul: 'Sedang berjalan (filter) dan Akan datang (kelola, saran, program)',
    prasyarat: 'Login hr@', langkah: ['Tab Sedang berjalan, filter Semua/Online/Offline', 'Tab Akan datang: "Kelola", "Lihat saran", "Lihat program"'],
    harapan: 'Filter menyaring; tiap aksi membuka tujuan.',
    async jalan(U) {
      await U.ke('/ld'); await U.tab('Sedang berjalan'); for (const f of ['Online', 'Offline', 'Semua']) await U.klik(U.page.getByRole('radio', { name: f }).or(U.page.getByRole('button', { name: f, exact: true })))
      await U.tab('Akan datang'); await U.ada('Kelola'); await U.ada(/Lihat saran/, 'Lihat saran (bergantung data)', { lunak: true }); await U.ada('Lihat program')
      await U.klik('Lihat program'); await U.jeda(); await U.ke('/ld'); await U.tab('Akan datang'); await U.klik('Kelola')
    } },
  { id: 'HR-19', peran: HR, akun: 'hr', modul: 'Learning Delivery', layar: 'hr--ld--off', judul: 'Pelatihan offline: tambah, kehadiran, skor vendor, unggah dokumentasi',
    prasyarat: 'Login hr@', langkah: ['Tab Pelatihan offline', 'Isi Judul/Vendor/Tanggal/Tempat → Tambahkan', 'Tambah peserta', 'Tandai semua hadir', 'Input skor dari vendor', 'Unggah foto atau video', 'Lihat "Jalankan lewat EliteMentor"'],
    harapan: 'Pelatihan baru tersimpan; kehadiran, skor, dan unggahan tercatat.',
    async jalan(U) {
      await U.ke('/ld'); await U.tab('Pelatihan offline')
      await U.isi('Judul pelatihan', 'UAT Komunikasi insiden'); await U.isi('Vendor atau penyedia', 'Mahaka Institute')
      await U.isi('Tanggal', '2026-12-03'); await U.isi('Tempat', 'Ruang Rapat 2'); await U.klik('Tambahkan'); await U.jeda(1500)
      await U.klik(U.page.getByRole('button', { name: /UAT Komunikasi insiden/ }).or(U.page.getByText('UAT Komunikasi insiden')).first())
      await U.ada(U.page.getByTestId('detail-pelatihan').getByText('UAT Komunikasi insiden'), 'detail pelatihan baru terpilih')
      await U.klik('Ubah daftar peserta'); await U.jeda(600)
      const tk = U.page.getByLabel('Tambah karyawan'); if (await tk.count()) { await tk.selectOption({ index: 1 }).catch(() => {}); await U.klik(U.page.locator('details').filter({ has: tk }).getByRole('button', { name: 'Tambah', exact: true })); await U.jeda(1500); await U.harap(!(await U.page.getByText('Belum ada peserta.').filter({ visible: true }).count()), 'peserta bertambah') } else U.gagal('pilihan Tambah karyawan tidak ada')
      await U.klik('Tandai semua hadir'); await U.jeda()
      await U.ada('Jalankan lewat EliteMentor'); await U.klik('Input skor dari vendor'); await U.jeda()
      const up = U.page.locator('input[type=file]'); if (await up.count()) { await up.first().setInputFiles(U.berkasContoh); await U.jeda(2500); await U.ada(/terunggah/i, 'status terunggah') } else U.gagal('input berkas tidak ada')
    } },
  { id: 'HR-20', peran: HR, akun: 'hr', modul: 'Learning Impact Measurement', layar: 'hr--lim--dash/comp/biz', judul: 'LIM: ringkasan, per kompetensi, dampak bisnis',
    prasyarat: 'Login hr@', langkah: ['Menu Learning Impact Measurement', 'Tab Ringkasan, Per kompetensi, Dampak bisnis'], harapan: 'Rantai dampak, skor pre/post, indikator bisnis tampil.',
    async jalan(U) { await U.ke('/lim'); for (const t of ['Per kompetensi', 'Dampak bisnis']) { await U.tab(t); await U.ada(U.page.getByRole('table').first(), 'tabel ' + t) } } },
  { id: 'HR-21', peran: HR, akun: 'hr', modul: 'Learning Impact Measurement', layar: 'hr--lim--ai / -bench / -biz / -sum', judul: 'Pengukuran AI: lihat hasil 3 langkah + simpan hasil',
    prasyarat: 'Login hr@; Dimas selesai', langkah: ['Tab Pengukuran AI', 'Dimas → "Lihat hasil"', '"Lanjut ke hasil bisnis" → "Lihat ringkasan"', '"Simpan hasil" → "Kembali ke antrian"'],
    harapan: 'Tiga langkah tampil; tinjauan hasil tersimpan.',
    async jalan(U) {
      await U.ke('/lim'); await U.tab('Pengukuran AI'); await U.klik(/Lihat hasil/)
      await U.klik('Lihat benchmark kinerja'); await U.klik('Lanjut ke hasil bisnis'); await U.klik('Lihat ringkasan'); await U.klik('Simpan hasil'); await U.jeda(1500); await U.ada(/disimpan/, 'hasil disimpan dan kembali ke antrean')
    } },
  { id: 'HR-22', peran: HR, akun: 'hr', modul: 'Learning Impact Measurement', layar: 'hr--lim--ai', judul: 'Pengukuran AI: Mulai sekarang dan Jadwalkan',
    prasyarat: 'Login hr@; Rina dijadwalkan (seed PR #55)', langkah: ['Tab Pengukuran AI', 'Rina → "Mulai sekarang"', 'Pilih tanggal → "Jadwalkan"'],
    harapan: 'Wawancara ulang Rina dibuka hari ini dan email terkirim; penjadwalan tersimpan.',
    async jalan(U) {
      await U.ke('/lim'); await U.tab('Pengukuran AI')
      await U.ada('Mulai sekarang'); await U.ada(/Jadwalkan/)
      await U.klik('Mulai sekarang'); await U.jeda(1500)
      const j = U.page.getByRole('button', { name: /^Jadwalkan/ }).filter({ visible: true }); if (await j.count() && await j.first().isEnabled()) { await U.klik(j.first()); await U.jeda() } else U.catat('tidak ada baris yang bisa dijadwalkan')
    } },
  { id: 'HR-23', peran: HR, akun: 'hr', modul: 'Career & Promotion', layar: 'hr--cp--map/path', judul: 'Karyawan per divisi (filter) dan Jalur jenjang',
    prasyarat: 'Login hr@', langkah: ['Menu Career & Promotion', 'Filter divisi: Semua dan divisi dari data tenant (mockup: IT Service Delivery, Sales, R&D, Finance sebagai contoh)', 'Tab Jalur jenjang'],
    harapan: 'Filter divisi bekerja dengan divisi tenant; syarat jenjang tampil.',
    async jalan(U) {
      await U.ke('/cp'); await U.ada(/Service Delivery/, 'filter divisi dari data tenant (mockup memakai divisi contoh)')
      await U.ada('Tanpa divisi', 'karyawan tanpa divisi (data seed)', { lunak: true })
      await U.klik(U.page.getByRole('button', { name: /Service Delivery/ }).first()); await U.klik(U.page.getByRole('radio', { name: 'Semua' }).or(U.page.getByRole('button', { name: 'Semua', exact: true })))
      await U.tab('Jalur jenjang')
    } },
  { id: 'HR-24', peran: HR, akun: 'hr', modul: 'Career & Promotion', layar: 'hr--cp--dec', judul: 'Keputusan promosi: HR Setujui / Tunda',
    prasyarat: 'Login hr@; Learner Demo direkomendasikan atasan', langkah: ['Tab Keputusan promosi', 'Lihat status Menunggu atasan dan Belum memenuhi syarat', 'Learner Demo → "Setujui"'],
    harapan: 'Keputusan HR tersimpan dengan jejak audit.',
    async jalan(U) {
      await U.ke('/cp'); await U.tab('Keputusan promosi')
      await U.ada(/Menunggu atasan/); await U.ada(/Belum memenuhi syarat/); await U.ada('Tunda')
      await U.klik('Setujui'); await U.jeda(1500); const d = U.page.getByRole('dialog'); if (await d.count()) await U.klik(d.getByRole('button', { name: /Setujui|Simpan|Ya/ }).last())
    } },
  { id: 'HR-25', peran: HR, akun: 'hr', modul: 'Privasi', layar: '(di luar mockup)', judul: 'Permintaan data karyawan',
    prasyarat: 'Login hr@', langkah: ['Menu Permintaan data karyawan'], harapan: 'Antrean hak subjek data terbuka tanpa galat.',
    async jalan(U) { await U.ke('/permintaan-data'); await U.ada(/Permintaan data/) } },
  { id: 'HR-26', peran: HR, akun: 'hr', modul: 'Asisten', layar: '(di luar mockup)', judul: 'Asisten ELGOS menjawab dari data tenant',
    prasyarat: 'Login hr@', langkah: ['Tombol Asisten ELGOS', 'Saran "Apa yang perlu saya lakukan hari ini?"'], harapan: 'Jawaban tampil tanpa galat.',
    async jalan(U) {
      await U.ke('/dashboard'); await U.klik(U.page.getByRole('button', { name: 'Buka Asisten ELGOS' }))
      const p = U.page.getByRole('dialog', { name: 'Asisten ELGOS' }); await U.klik(p.getByRole('button', { name: /hari ini/ })); await U.jeda(6000)
      await U.harap((await p.innerText()).length > 200, 'asisten menjawab')
    } },
  { id: 'HR-27', peran: HR, akun: 'hr', modul: 'Peran ganda', layar: 'hr-as-karyawan--my', judul: 'HR sebagai karyawan: Tampilan "Karyawan (saya)"',
    prasyarat: 'Login hr@ (kasus terakhir untuk akun ini: token dirotasi)', langkah: ['Pengalih Tampilan → "Karyawan (saya)"', 'Lihat Hasil saya ("Mulai wawancara", "Lihat contoh rekomendasi")', 'Kembali ke HR'],
    harapan: 'Pindah tampilan tanpa login ulang; Hasil saya milik HR tampil.',
    async jalan(U) {
      await U.ke('/dashboard'); await U.klik(U.page.getByRole('group', { name: 'Tampilan' }).getByRole('button', { name: 'Karyawan (saya)' })); await U.jeda(2000)
      await U.harap(/\/my/.test(U.page.url()), 'mendarat di Hasil saya'); await U.ada('Lihat contoh rekomendasi', 'contoh rekomendasi', { lunak: true })
      await U.klik(U.page.getByRole('group', { name: 'Tampilan' }).getByRole('button', { name: /HR/ }))
    } },

  // ------------------------------------------------------------------ Atasan
  { id: 'AT-01', peran: AT, akun: 'spv', modul: 'Dashboard', layar: 'atasan--dash', judul: 'Dashboard tim atasan + pengalih tampilan',
    prasyarat: 'Login spv@', langkah: ['Beranda Atasan', 'Lihat pengalih "Atasan | Karyawan (saya)"', 'Klik "Tinjau"/"Buka"'], harapan: 'Hanya bawahan langsung; pengalih tampil.',
    async jalan(U) { await U.ke('/dashboard'); await U.ada(U.page.getByRole('group', { name: 'Tampilan' }), 'pengalih Tampilan'); await U.ada('Buka'); await U.ada('Tinjau', 'Tinjau', { lunak: true }) } },
  { id: 'AT-02', peran: AT, akun: 'spv', modul: 'Developmental Needs', layar: 'atasan--dna--*', judul: 'DNA atasan: 4 tab',
    prasyarat: 'Login spv@', langkah: ['Menu Developmental Needs', 'Tab Ringkasan, Kamus (filter), Kurikulum, Kebutuhan pegawai'], harapan: 'Data tim atasan.',
    async jalan(U) {
      await U.ke('/dna'); await U.ada(/^Kurikulum/, 'layar DNA termuat'); await U.harap(!(await U.page.getByText('Buka wawancara AI', { exact: true }).count()), 'tidak ada "Buka wawancara AI" di DNA (DN-1: tidak lagi ke wawancara CCA; wawancara DNA di balik flag dna.interview, mati)')
      await U.tab('Kamus kompetensi'); await U.klik(U.page.getByRole('tabpanel').getByRole('button', { name: 'Basic', exact: true }))
      await U.tab(/^Kurikulum/); await U.tab('Kebutuhan pengembangan pegawai')
    } },
  { id: 'AT-03', peran: AT, akun: 'spv', modul: 'Training Needs', layar: 'atasan--tna--*', judul: 'TNA atasan: ringkasan, gap kompetensi, gap OKR, contoh wawancara',
    prasyarat: 'Login spv@', langkah: ['Menu Training Needs', 'Tiga tab', '"Contoh wawancara"'], harapan: 'Gap tim tampil.',
    async jalan(U) { await U.ke('/tna'); await U.tab('Gap kompetensi'); await U.tab('Gap OKR'); await U.tab('Ringkasan'); await U.ada('Contoh wawancara') } },
  { id: 'AT-04', peran: AT, akun: 'spv', modul: 'Training Needs', layar: 'atasan--gap', judul: 'Detail gap versi atasan: tugaskan wawancara / ke tinjauan',
    prasyarat: 'Login spv@', langkah: ['Gap kompetensi → baris pertama', 'Lihat "Mulai wawancara akar masalah" dan "Langsung ke tinjauan HR"'], harapan: 'Mockup: kedua tombol ada untuk atasan.',
    async jalan(U) {
      await U.ke('/tna'); await U.tab('Gap kompetensi'); await U.klik(U.page.getByRole('tabpanel').getByRole('link').first())
      await U.ada('Mulai wawancara akar masalah')
      // spesifikasi B7: tinjauan HR hanya untuk HR (mockup berbeda, E-08)
      await U.harap(!(await U.page.getByText('Langsung ke tinjauan HR').filter({ visible: true }).count()), 'Langsung ke tinjauan HR tidak tampil untuk Atasan (B7)')
    } },
  { id: 'AT-05', peran: AT, akun: 'spv', modul: 'Training Needs', layar: 'atasan--review', judul: 'Tinjauan versi atasan',
    prasyarat: 'Login spv@', langkah: ['Buka /tna/tinjauan langsung sebagai Atasan'], harapan: 'Spesifikasi B7: tinjauan HR hanya untuk HR, atasan tidak bisa membukanya (mockup berbeda, E-08).',
    async jalan(U) {
      await U.ke('/tna'); await U.tab('Gap kompetensi'); await U.klik(U.page.getByRole('tabpanel').getByRole('link').first())
      await U.ke('/tna/tinjauan'); await U.jeda(1200)
      await U.harap(!(await U.page.getByRole('button', { name: 'Tugaskan di EliteMentor' }).filter({ visible: true }).count()), 'Atasan tidak melihat aksi tinjauan HR (B7)')
    } },
  { id: 'AT-06', peran: AT, akun: 'spv', modul: 'Improvement Needs', layar: 'atasan--ina', judul: 'Improvement Needs atasan + verifikasi AI',
    prasyarat: 'Login spv@', langkah: ['Menu Improvement Needs', '"Buka wawancara AI"'], harapan: 'Tindakan milik tim; verifikasi terbuka.',
    async jalan(U) { await U.ke('/ina'); await U.ada(/Berjalan/, 'status Berjalan', { lunak: true }); await U.klik('Buka wawancara AI') } },
  { id: 'AT-07', peran: AT, akun: 'spv', modul: 'Learning Impact Measurement', layar: 'atasan--lim--*', judul: 'LIM atasan: 4 tab, lihat hasil, mulai sekarang, jadwalkan',
    prasyarat: 'Login spv@', langkah: ['Menu Learning Impact Measurement', 'Empat tab', 'Pengukuran AI: "Lihat hasil", "Mulai sekarang", "Jadwalkan"'], harapan: 'Keputusan LIM-9: antrean dikelola HR; atasan melihat catatan antrean (mockup berbeda, E-09).',
    async jalan(U) {
      await U.ke('/lim'); for (const t of ['Per kompetensi', 'Dampak bisnis', 'Pengukuran AI']) await U.tab(t)
      await U.ada(/Antrean wawancara ulang dikelola HR/, 'catatan antrean dikelola HR (LIM-9)')
    } },
  { id: 'AT-08', peran: AT, akun: 'spv', modul: 'Career & Promotion', layar: 'atasan--cp--*', judul: 'Career & Promotion atasan: Rekomendasikan Budi',
    prasyarat: 'Login spv@; Budi memenuhi syarat', langkah: ['Menu Career & Promotion', 'Filter Semua / IT Service Delivery', 'Tab Jalur jenjang', 'Tab Keputusan promosi → Budi "Rekomendasikan"'],
    harapan: 'Rekomendasi atasan tersimpan dan menunggu HR.',
    async jalan(U) {
      await U.ke('/cp'); await U.ada(/Service Delivery/, 'filter divisi'); await U.tab('Jalur jenjang'); await U.tab('Keputusan promosi')
      await U.ada('Tunda'); await U.ada(/Belum memenuhi syarat/)
      // baris Budi: tombol karyawan lain bisa nonaktif karena keputusannya sudah tercatat (RV-1.19)
      await U.klik(U.page.getByRole('row').filter({ hasText: 'Budi' }).getByRole('button', { name: /Rekomendasikan/ })); await U.jeda(1500); const d = U.page.getByRole('dialog'); if (await d.count()) await U.klik(d.getByRole('button', { name: /Rekomendasikan|Simpan|Ya/ }).last())
    } },
  { id: 'AT-09', peran: AT, akun: 'spv', modul: 'Core Competencies', layar: 'atasan--aiv--list', judul: 'Wawancara AI atasan: hasil sendiri, tugaskan tim',
    prasyarat: 'Login spv@', langkah: ['Menu Wawancara AI', 'Lihat status Selesai / Menunggu karyawan', '"Lihat ringkasan"', '"Tugaskan" anggota tim'],
    harapan: 'Status per anggota; penugasan tersimpan.',
    async jalan(U) {
      await U.ke('/aiv'); await U.ada(/Selesai/); await U.ada(/Menunggu karyawan/, 'status Menunggu karyawan', { lunak: true })
      const r = U.page.getByRole('button', { name: 'Lihat ringkasan' }); if (await r.count()) { await U.klik(r); await U.jeda(); await U.page.keyboard.press('Escape') }
      const t = U.page.getByRole('button', { name: /^Tugaskan( semua)?$/ }).filter({ visible: true }); if (await t.count() && await t.first().isEnabled()) { await U.klik(t.first()); const d = U.page.getByRole('dialog'); if (await d.count()) await U.klik(d.getByRole('button', { name: /Tugaskan/ }).last()) } else U.catat('semua anggota sudah ditugaskan')
    } },
  { id: 'AT-10', peran: AT, akun: 'spv', modul: 'Peran ganda', layar: 'atasan (Karyawan (saya))', judul: 'Atasan sebagai karyawan',
    prasyarat: 'Login spv@ (terakhir untuk akun ini)', langkah: ['Pengalih → "Karyawan (saya)"', 'Hasil saya', 'Kembali ke Atasan'], harapan: 'Pindah tampilan tanpa login ulang.',
    async jalan(U) {
      await U.ke('/dashboard'); await U.klik(U.page.getByRole('group', { name: 'Tampilan' }).getByRole('button', { name: 'Karyawan (saya)' })); await U.jeda(2000)
      await U.harap(/\/my/.test(U.page.url()), 'mendarat di Hasil saya')
      await U.klik(U.page.getByRole('group', { name: 'Tampilan' }).getByRole('button', { name: /Atasan/ }))
    } },

  // ------------------------------------------------------------------ Karyawan
  { id: 'KY-01', peran: KY, akun: 'learner', modul: 'Hasil saya', layar: 'karyawan--my', judul: 'Hasil saya: skor, undangan, rencana belajar',
    prasyarat: 'Login learner@', langkah: ['Beranda Hasil saya', 'Periksa kotak undangan dan rencana belajar', 'Pastikan "Lihat contoh rekomendasi" tidak tampil (keputusan R16)'],
    harapan: 'Skor vs target dan undangan wawancara tampil. Tombol "Lihat contoh rekomendasi" disembunyikan sampai halaman contoh tersedia (R16, docs/designs/paritas-mockup/p8-keputusan-r1-r22.md).',
    async jalan(U) {
      await U.ke('/my'); await U.ada(/Undangan wawancara/i, 'kotak undangan', { lunak: true })
      const n = await U.page.getByRole('button', { name: 'Lihat contoh rekomendasi' }).count() + await U.page.getByRole('link', { name: 'Lihat contoh rekomendasi' }).count()
      U.catat(n === 0 ? 'R16: "Lihat contoh rekomendasi" tersembunyi sesuai keputusan' : 'R16 dilanggar: tombol contoh tampil')
      if (n !== 0) await U.ada('__R16_tombol_contoh_harus_tersembunyi__')
    } },
  { id: 'KY-02', peran: KY, akun: 'learner', modul: 'Training Needs', layar: 'karyawan--iv--consent', judul: 'Wawancara akar masalah: persetujuan dan riwayat',
    prasyarat: 'Login learner@ (undangan dipakai di video cerita)', langkah: ['Menu Wawancara akar masalah', 'Buka sesi', 'Bila undangan baru: centang persetujuan → Lanjut ke wawancara'],
    harapan: 'Daftar/riwayat wawancara tampil; layar persetujuan memuat centang dan "Lanjut ke wawancara".',
    async jalan(U) {
      await U.ke('/iv'); const l = U.page.getByRole('link').filter({ hasText: /Mulai|Lanjut|Lihat|Analisis/ })
      if (await l.count()) { await U.klik(l.first()); const c = U.page.getByTestId('consent-check'); if (await c.count()) { await U.ada('Lanjut ke wawancara') } } else U.catat('riwayat kosong')
    } },
  { id: 'KY-03', peran: KY, akun: 'learner', modul: 'Core Competencies', layar: 'karyawan--aiv--list', judul: 'Wawancara visi & nilai',
    prasyarat: 'Login learner@', langkah: ['Menu Wawancara visi & nilai', '"Mulai wawancara"', 'Jawab satu pertanyaan'], harapan: 'Sesi wawancara nilai terbuka dan AI menjawab.',
    async jalan(U) {
      await U.ke('/aiv'); await U.klik(/^(Mulai|Lanjutkan) wawancara$/); await U.jeda(2500)
      const c = U.page.getByRole('checkbox').filter({ visible: true }); if (await c.count()) { await U.klik(c.first()); const lj = U.page.getByRole('button', { name: /Lanjut|Mulai/ }); if (await lj.count()) await U.klik(lj.first()) }
      for (let i = 0; i < 2; i++) {
        const kotak = U.page.getByPlaceholder(/ketik jawaban/i).filter({ visible: true })
        const chip = U.page.locator('main button').filter({ hasText: /^(Berarti|Saya|Artinya)/ }).filter({ visible: true })
        if (await kotak.count() && await kotak.first().isEnabled()) { await kotak.first().fill(i ? 'Contohnya saat insiden P2 minggu lalu saya langsung memberi kabar ke pelanggan setiap 30 menit.' : 'Bagi saya visi itu berarti layanan cloud kita harus andal, jadi saya mengutamakan respons cepat dan laporan insiden yang jujur.'); await U.klik('Kirim') }
        else if (await chip.count()) await U.klik(chip.first())
        else { U.gagal('pilihan jawaban atau kotak jawaban tidak muncul'); break }
        await U.jeda(7000)
        const err = U.page.getByText(/Terjadi kesalahan|Ada masalah/).filter({ visible: true })
        if (await err.count()) { U.gagal(`galat setelah jawaban ke-${i + 1}: ` + (await err.first().innerText()).slice(0, 120)); break } else U.harap(true, `AI menanggapi jawaban ke-${i + 1}`)
      }
    } },
  { id: 'KY-04', peran: KY, akun: 'learner', modul: 'Rencana belajar', layar: 'karyawan--li', judul: 'Rencana belajar: tombol EliteMentor',
    prasyarat: 'Login learner@', langkah: ['Menu Rencana belajar'], harapan: '"Belajar dengan EliteMentor" dan "Ujian di EliteMentor" tampil.',
    async jalan(U) { await U.ke('/li'); await U.ada('Belajar dengan EliteMentor'); await U.ada('Ujian di EliteMentor') } },
  { id: 'KY-05', peran: KY, akun: 'learner', modul: 'EliteMentor (LTI)', layar: 'karyawan--em--ST-B4-learn', judul: 'Belajar di EliteMentor: video, bacaan, tanya jawab',
    prasyarat: 'Login learner@', langkah: ['"Belajar dengan EliteMentor"', '"Putar video interaktif", "Buka bahan bacaan"', '"Lanjut ke tanya jawab" sampai hasil', '"Kembali ke ELGOS"'],
    harapan: 'Simulasi LTI terbuka di tab baru (Rencana belajar tetap di tab asal); progres kembali ke ELGOS.',
    async jalan(asal) {
      await asal.ke('/li'); const U = await asal.klikTabBaru('Belajar dengan EliteMentor'); if (!U) return
      await U.jeda(2500)
      await U.ada('Putar video interaktif'); await U.ada('Buka bahan bacaan')
      for (let i = 0; i < 4; i++) { const b = U.page.getByRole('button', { name: /Lanjut|Kirim jawaban|Selesai/ }).filter({ visible: true }); if (!(await b.count())) break; await U.klik(b.first()); await U.jeda(1200) }
      await U.klik(/Kembali ke ELGOS/)
    } },
  { id: 'KY-06', peran: KY, akun: 'learner', modul: 'EliteMentor (LTI)', layar: 'karyawan--em--ST-A2-checkin', judul: 'Ujian offline: check-in kode sesi',
    prasyarat: 'Login learner@', langkah: ['"Ujian di EliteMentor"', 'Isi kode sesi (atau "Isi otomatis")', '"Check-in dan mulai ujian"'], harapan: 'Check-in diterima dan ujian dimulai.',
    async jalan(asal) {
      await asal.ke('/li'); const U = await asal.klikTabBaru('Ujian di EliteMentor'); if (!U) return
      await U.jeda(2500)
      await U.ada(/Kode sesi/); await U.ada('Isi otomatis', 'tombol Isi otomatis (mockup)', { lunak: true })
      const kode = ((await U.page.locator('#kode-bantu').innerText().catch(() => '')).match(/kode sesi ([A-Z0-9-]+)/i) || [])[1] || 'IAC-1512'
      await U.isi(/Kode sesi/, kode); await U.klik('Check-in dan mulai ujian'); await U.jeda(2000); await U.ada(/Check-in berhasil/, 'check-in berhasil')
    } },
  { id: 'KY-07', peran: KY, akun: 'learner', modul: 'Learning Impact Measurement', layar: '(wawancara ulang)', judul: 'Wawancara ulang karyawan',
    prasyarat: 'Login learner@', langkah: ['Menu Wawancara ulang', '"Mulai" → persetujuan → jawab 3 pertanyaan'], harapan: 'Wawancara ulang selesai; skor masuk LIM.',
    async jalan(U) {
      await U.ke('/wawancara-ulang'); const m = U.page.getByTestId('wu-rencana').getByRole('button', { name: 'Mulai' })
      if (!(await m.count())) { U.catat('tidak ada wawancara ulang terbuka (sudah dikerjakan di video 08)'); return }
      await U.klik(m); await U.klik(U.page.getByLabel(/setuju mengikuti wawancara ulang/)); await U.klik('Mulai wawancara')
      for (let n = 0; n < 3; n++) { const g = U.page.getByRole('group', { name: 'Pilihan jawaban' }).getByRole('button'); if (!(await g.count())) break; await U.klik(g.first()); await U.jeda(1000) }
    } },
  { id: 'KY-08', peran: KY, akun: 'learner', modul: 'Privasi', layar: '(data saya)', judul: 'Data saya: unduh, tarik persetujuan, hapus',
    prasyarat: 'Login learner@', langkah: ['Hasil saya → gulir ke Data saya'], harapan: 'Tiga aksi hak subjek data tersedia.',
    async jalan(U) { await U.ke('/my'); await U.page.mouse.wheel(0, 2500); await U.jeda(); await U.ada(/Unduh data saya/); await U.ada(/Tarik persetujuan/, 'tarik persetujuan (bila ada wawancara)', { lunak: true }); await U.ada(/permintaan hapus|Batalkan/i, 'minta hapus data') } },

  // ------------------------------------------------------------------ Admin Tenant
  { id: 'AD-01', peran: AD, akun: 'admin', modul: 'Pengguna & peran', layar: 'admin--users', judul: 'Undang pengguna baru',
    prasyarat: 'Login admin@', langkah: ['Pengguna & peran → "Undang pengguna"', 'Isi email uat.karyawan@demo.test, peran Karyawan → kirim'], harapan: 'Pengguna baru muncul di daftar dengan status undangan.',
    async jalan(U) {
      await U.ke('/admin/pengguna'); await U.klik('Undang pengguna')
      await U.isi(/Email/i, 'uat.karyawan@demo.test'); const nm = U.page.getByLabel(/Nama/i); if (await nm.count()) await nm.first().fill('UAT Karyawan')
      await U.klik(U.page.getByRole('button', { name: 'Kirim undangan', exact: true })); await U.jeda(1500)
      await U.ada(/uat\.karyawan@demo\.test/, 'pengguna baru di daftar')
    } },
  { id: 'AD-02', peran: AD, akun: 'admin', modul: 'Jabatan & kamus', layar: 'admin--jobs', judul: 'Jabatan & kamus kompetensi',
    prasyarat: 'Login admin@', langkah: ['Menu Jabatan & kamus kompetensi', '"Lihat kamus"'], harapan: 'Kamus per jabatan tampil.',
    async jalan(U) { await U.ke('/admin/jabatan'); await U.klik('Lihat kamus') } },
  { id: 'AD-03', peran: AD, akun: 'admin', modul: 'Impor & integrasi', layar: 'admin--cfg', judul: 'Impor data & integrasi',
    prasyarat: 'Login admin@', langkah: ['Menu Impor data & integrasi'], harapan: 'DACUM, KPI/OKR, integrasi EliteMentor/LMS tampil.',
    async jalan(U) { await U.ke('/admin/impor'); await U.ada(/DACUM/); await U.ada(/OKR|KPI/); await U.ada(/EliteMentor|LMS/) } },
  { id: 'AD-04', peran: AD, akun: 'admin', modul: 'Peran ganda', layar: 'admin--jobs (pengalih)', judul: 'Admin Organisasi juga HR dan Karyawan',
    prasyarat: 'Login admin@ (terakhir untuk akun ini)', langkah: ['Pengalih: "HR / L&D", lalu "Karyawan (saya)"', 'Lihat tombol Keluar'], harapan: 'Tiga tampilan; tombol Keluar tersedia.',
    async jalan(U) {
      await U.ke('/admin/pengguna'); const g = () => U.page.getByRole('group', { name: 'Tampilan' })
      await U.ada(/Keluar/)
      await U.klik(g().getByRole('button', { name: /HR/ })); await U.jeda(1800); await U.ada(/HR \/ L&D · admin@/, 'pindah ke tampilan HR')
      await U.klik(g().getByRole('button', { name: 'Karyawan (saya)' })); await U.jeda(1800); await U.ada(/Karyawan · admin@/, 'pindah ke tampilan Karyawan')
      await U.klik(g().getByRole('button', { name: 'Admin Organisasi', exact: true })); await U.jeda(1800); await U.ada(/Admin Organisasi · admin@/, 'kembali ke tampilan Admin Organisasi')
    } },

  // ------------------------------------------------------------------ Super Admin
  { id: 'SA-01', peran: SA, akun: 'eta', modul: 'Organisasi', layar: 'super--tenants', judul: 'Modul per organisasi',
    prasyarat: 'Login eta@', langkah: ['Organisasi → "Modul" pada Demo Organisasi', 'Lihat 8 modul'], harapan: 'Delapan modul dengan sakelar per organisasi.',
    async jalan(U) {
      await U.ke('/tenants'); await U.klik('Modul')
      for (const m of ['Core Competencies', 'Developmental Needs', 'Training Needs', 'Improvement Needs', 'Learning Intervention', 'Learning Delivery', 'Learning Impact Measurement', 'Career & Promotion']) await U.ada(m, 'modul ' + m)
    } },
  { id: 'SA-02', peran: SA, akun: 'eta', modul: 'Organisasi', layar: 'super--tenants', judul: 'Buat organisasi baru',
    prasyarat: 'Login eta@', langkah: ['"Buat organisasi baru"', 'Nama PT UAT Sejahtera, email admin@uat-sejahtera.test → "Buat organisasi"'], harapan: 'Organisasi baru masuk daftar; undangan admin terkirim.',
    async jalan(U) {
      await U.ke('/tenants'); await U.klik('Buat organisasi baru')
      await U.isi('Nama perusahaan', 'PT UAT Sejahtera'); await U.isi('Email Admin Organisasi', 'admin@uat-sejahtera.test')
      await U.klik('Periksa'); await U.jeda(1200); await U.ada(/Slug tersedia/, 'slug tersedia'); await U.klik(U.page.getByRole('button', { name: 'Buat organisasi', exact: true })); await U.jeda(2000)
      await U.ada(/PT UAT Sejahtera/, 'organisasi baru di daftar')
    } },
  { id: 'SA-03', peran: SA, akun: 'eta', modul: 'Platform', layar: '(konfigurasi platform)', judul: 'Konfigurasi platform',
    prasyarat: 'Login eta@', langkah: ['Menu Konfigurasi platform'], harapan: 'Isolasi data, model AI, kebijakan privasi tampil.',
    async jalan(U) { await U.ke('/platform'); await U.ada(/model|AI/i); await U.ada(/persetujuan|privasi/i) } },

  // ------------------------------------------------------------------ Pimpinan & Dimas (token menunggu batas login)
  { id: 'PM-01', peran: PM, akun: 'pimpinan', modul: 'Dashboard', layar: '(peran atasan)', judul: 'Pimpinan: dashboard, INA, wawancara AI',
    prasyarat: 'Login pimpinan@', langkah: ['Beranda', 'Improvement Needs', 'Wawancara AI'], harapan: 'Semua menu terbuka tanpa 403.',
    async jalan(U) { await U.ke('/dashboard'); await U.ke('/ina'); await U.ada(/Improvement Needs/); await U.ke('/aiv'); await U.ke('/cp') } },
  { id: 'KY-09', peran: KY, akun: 'dimas', modul: 'Learning Impact Measurement', layar: '(karyawan selesai)', judul: 'Karyawan dengan hasil lengkap (Dimas)',
    prasyarat: 'Login dimas@', langkah: ['Hasil saya', 'Rencana belajar', 'Wawancara ulang (riwayat)'], harapan: 'Skor dan riwayat lengkap tampil.',
    async jalan(U) { await U.ke('/my'); await U.ke('/li'); await U.ke('/wawancara-ulang') } },
]

// ------------------------------------------------------------------ L0 Smoke: tiap menu tiap peran terbuka
const MENU = {
  hr: [['/dashboard', 'Dashboard utama'], ['/cc', 'Core Competencies'], ['/dna', 'Developmental Needs'], ['/tna', 'Training Needs'], ['/ina', 'Improvement Needs'], ['/lib', 'Library'], ['/prog', 'Program & Course'], ['/req', 'Permintaan & pengembangan'], ['/ld', 'Learning Delivery'], ['/lim', 'Learning Impact Measurement'], ['/cp', 'Career & Promotion'], ['/permintaan-data', 'Permintaan data karyawan'], ['/m/tna/review', 'Review hasil AI']],
  spv: [['/dashboard', 'Dashboard tim'], ['/aiv', 'Wawancara AI'], ['/dna', 'Developmental Needs'], ['/tna', 'Training Needs'], ['/ina', 'Improvement Needs'], ['/lim', 'Learning Impact Measurement'], ['/cp', 'Career & Promotion'], ['/wawancara-ulang', 'Wawancara ulang']],
  learner: [['/my', 'Hasil saya'], ['/iv', 'Wawancara akar masalah'], ['/aiv', 'Wawancara visi & nilai'], ['/li', 'Rencana belajar'], ['/wawancara-ulang', 'Wawancara ulang']],
  admin: [['/admin/pengguna', 'Pengguna & peran'], ['/admin/jabatan', 'Jabatan & kamus kompetensi'], ['/admin/impor', 'Impor data & integrasi']],
  eta: [['/tenants', 'Organisasi'], ['/platform', 'Konfigurasi platform']],
  pimpinan: [['/dashboard', 'Dashboard tim'], ['/ina', 'Improvement Needs'], ['/cp', 'Career & Promotion']],
}
const PERAN_AKUN = { hr: HR, spv: AT, learner: KY, admin: AD, eta: SA, pimpinan: PM }
const KODE = { hr: 'HR', spv: 'AT', learner: 'KY', admin: 'AD', eta: 'SA', pimpinan: 'PM' }
const SMOKE = Object.entries(MENU).flatMap(([akun, menu]) => menu.map(([rute, nama], i) => ({
  id: `SMK-${KODE[akun]}-${String(i + 1).padStart(2, '0')}`, lapis: 'L0 Smoke', prioritas: 'P1', peran: PERAN_AKUN[akun], akun, modul: 'Smoke', layar: rute,
  judul: `${nama} terbuka untuk ${PERAN_AKUN[akun]}`, prasyarat: `Login ${akun}@demo.test`, langkah: [`Buka ${rute}`],
  harapan: 'Halaman termuat dengan judul, tanpa dialihkan ke Masuk, tanpa 401/403/5xx dan tanpa galat JavaScript.',
  async jalan(U) { await U.ke(rute); await U.ada(U.page.locator('main h1, h1').first(), 'judul halaman'); await U.harap(!(await U.page.getByText(/Halaman tidak ditemukan|tidak punya akses/i).filter({ visible: true }).count()), 'bukan halaman 404/akses ditolak') },
})))

// ------------------------------------------------------------------ L1 Keamanan, isolasi, privasi (lewat API di dalam browser, log tampil di video)
// Regresi 8 Des T-06: ID sesi diambil runner saat jalan ({SESI} = sesi wawancara TNA selesai milik dimas@), bukan ID database demo
const SESI_SPV = '{SESI}'
const API = [
  ['SEC-01', null, 'Tanpa token: API menolak', 'GET', '/api/me/access', [401], 'FR-SEC-01'],
  ['SEC-02', 'learner', 'Token diubah (tanda tangan salah) ditolak', 'GET', '/api/me/access', [401], 'FR-SEC-01', { rusak: true }],
  ['SEC-03', 'learner', 'Karyawan tidak bisa membaca dashboard HR', 'GET', '/api/dashboard', [403], 'FR-DSH-01'],
  ['SEC-04', 'learner', 'Karyawan tidak bisa membaca gap TNA tim', 'GET', '/api/tna/gaps/summary', [403], 'FR-TNA-09'],
  ['SEC-05', 'learner', 'Karyawan tidak bisa membaca daftar karyawan', 'GET', '/api/employees/data-requests', [403], 'FR-SEC-02'],
  ['SEC-06', 'learner', 'Karyawan tidak bisa membuka konsol Admin Organisasi', 'GET', '/api/tenant-admin/users', [403], 'FR-ROL-01'],
  ['SEC-07', 'learner', 'Karyawan tidak bisa membuka konsol Admin Platform', 'GET', '/api/platform/tenants', [403], 'FR-ROL-02'],
  ['SEC-08', 'hr', 'HR tidak bisa membuka konsol Admin Platform', 'GET', '/api/platform/tenants', [403], 'FR-ROL-02'],
  ['SEC-09', 'admin', 'Admin Organisasi tidak bisa membuka konsol Admin Platform', 'GET', '/api/platform/tenants', [403], 'FR-ROL-02'],
  ['SEC-10', 'hr', 'HR tidak bisa membaca transkrip mentah wawancara karyawan', 'GET', `/api/tna/sessions/${SESI_SPV}/transcript`, [403], 'FR-PRV-01'],
  ['SEC-11', 'eta', 'Admin Platform tidak bisa membaca transkrip mentah', 'GET', `/api/tna/sessions/${SESI_SPV}/transcript`, [403], 'FR-PRV-01'],
  ['SEC-12', 'learner', 'Karyawan lain tidak bisa membuka sesi wawancara orang lain', 'GET', `/api/tna/sessions/${SESI_SPV}`, [403, 404], 'FR-PRV-01'],
  ['SEC-13', 'eta', 'Tenant yang tidak ada: 404, bukan data tenant lain', 'GET', '/api/platform/tenants/00000000-0000-4000-8000-000000000000/modules', [404], 'FR-TEN-01'],
  ['SEC-14', 'learner', 'Karyawan tidak bisa memakai Asisten dengan tampilan HR', 'POST', '/api/assistant/ask', [403], 'FR-AST-01', { body: { question: 'Siapa karyawan dengan gap terbesar?', view: 'hr' } }],
  ['SEC-15', 'hr', 'HR tidak bisa membuat tenant', 'POST', '/api/platform/tenants?dryRun=1', [403], 'FR-ROL-02', { body: { name: 'PT Nakal', adminEmail: 'x@nakal.test' } }],
  ['VAL-01', 'hr', 'Pelatihan offline tanpa judul ditolak', 'POST', '/api/ld/trainings', [400, 422], 'FR-LD-01', { body: { title: '', mode: 'offline' } }],
  ['VAL-02', 'admin', 'Undang pengguna dengan email tidak valid ditolak', 'POST', '/api/tenant-admin/users', [400, 422], 'FR-ROL-01', { body: { email: 'bukan-email', role: 'learner' } }],
  ['VAL-03', 'eta', 'Tenant tanpa nama ditolak (uji kering)', 'POST', '/api/platform/tenants?dryRun=1', [400, 422], 'FR-TEN-01', { body: { name: '   ', adminEmail: 'a@b.test' } }],
  ['PRV-01', 'learner', 'Karyawan bisa membaca hasilnya sendiri', 'GET', '/api/my/results', [200], 'FR-PRV-01'],
  ['PRV-02', 'learner', 'Karyawan melihat permintaan datanya sendiri', 'GET', '/api/employees/me/data-requests', [200], 'FR-PRV-01'],
  ['SEC-16', 'spv', 'Atasan hanya melihat bawahan langsung (tidak ada karyawan di luar tim)', 'GET', '/api/tna/gaps/summary', [200], 'FR-INA-04', { cek: 'tim' }],
].map(([id, akun, judul, m, p, ok, fr, o = {}]) => ({
  id, lapis: 'L1 Regression', prioritas: 'P1', jenis: 'Negatif', peran: akun ? PERAN_AKUN[akun] : 'Tanpa login', akun, modul: id.startsWith('VAL') ? 'Validasi input' : id.startsWith('PRV') ? 'Privasi (UU PDP)' : 'Keamanan dan isolasi', layar: '(API)', fr,
  judul, prasyarat: akun ? `Token ${akun}@demo.test` : 'Tanpa sesi', langkah: [`${m} ${p}${o.body ? ' dengan isi ' + JSON.stringify(o.body) : ''}`], harapan: `Status ${ok.join(' atau ')}`,
  async jalan(U) { await U.ke(akun ? ({ admin: '/admin/pengguna', eta: '/tenants' }[akun] || '/dashboard') : '/login'); await U.api(m, p, { ok, body: o.body, rusak: o.rusak, tanpaToken: !akun }) },
}))

const PUTAR = ['HR-27', 'AT-10', 'AD-04'] // memutar token: selalu paling akhir
export const KASUS = [...SMOKE, ...KASUS_LAYAR.filter((x) => !PUTAR.includes(x.id)), ...KASUS_TNA, ...KASUS_UAT, ...API, ...KASUS_LAYAR.filter((x) => PUTAR.includes(x.id))]
