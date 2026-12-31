'use strict';
// Feature flag per tenant. Default semua MATI; dinyalakan per org saat Go/No-Go.
// Daftar flag berasal dari scope penuh BRD di balik flag (Q1, 4 Nov) dan RG-4.
const FLAGS = Object.freeze({
  MODULE_CCA: 'module.cca',
  MODULE_DNA: 'module.dna',
  MODULE_TNA: 'module.tna',
  MODULE_INA: 'module.ina',
  // Bangun penuh 19 Nov (mockup Pak Eji): modul di luar Learning Needs Analysis
  MODULE_LI: 'module.li', // B13 Learning Intervention
  MODULE_LD: 'module.ld', // B14 Learning Delivery
  MODULE_LIM: 'module.lim', // B15 Learning Impact Measurement
  // Cadence 11 Nov (C2): POC ELGOS memakai hasil wawancara DNA manual; wawancara AI DNA ditahan
  DNA_AI_INTERVIEW: 'dna.ai_interview',
  // G2-A (13 Nov): rekomendasi promosi = modul terpisah, di luar POC DNA+TNA
  PROMOTION_RECOMMENDATION: 'promotion.recommendation',
  // B4 (19 Nov): kamus per job function, kurikulum BIA, tahap & rencana pengembangan. Mati = POC DNA (/m/dna)
  DNA_DEVELOPMENT: 'dna.development',
  // PK-U3 (11 Des, keputusan D1): Paket DACUM satu unggahan + pengenal form DACUM ETA; agen AI pengubah DACUM mentah
  DNA_DACUM_PACKAGE: 'dna.dacum_package',
  DNA_DACUM_AGENT: 'dna.dacum_agent',
  // DN-1 (8 Des): wawancara AI DNA dua tahap (atasan validasi kamus, karyawan posisi BIA), usulan ditinjau HR. Butuh dna.development
  DNA_INTERVIEW: 'dna.interview',
  // Sertifikat (MoM UAT 23 Des + cadence 30 Des): impor 5.4, unggah karyawan, saran AI kompetensi, persetujuan atasan/HR
  // (docs/designs/sertifikat-kompetensi.md)
  DNA_CERTIFICATIONS: 'dna.certifications',
  // Kompetensi Pareto (31 Des, MoM UAT 23 Des + cadence 30 Des): daftar Pareto per jabatan, wawancara tier pareto, penugasan
  // modul Pareto, temuan di luar Pareto, promosi = Pareto terpenuhi. Butuh dna.development (docs/designs/pareto-wawancara-kompetensi.md)
  DNA_PARETO: 'dna.pareto',
  VOICE_REALTIME: 'voice.realtime',
  VOICE_TTS: 'voice.tts',
  LANG_EN: 'lang.en',
  CHANNEL_WHATSAPP: 'channel.whatsapp',
  GAPS_AUTOSEND: 'em.gaps_autosend',
  SSO_ELITEMENTOR: 'em.sso',
  WEBHOOK_SYNC: 'em.webhook_sync',
  COST_PER_SESSION: 'cost.per_session',
  INA_DASHBOARD: 'ina.dashboard', // RG-4: ditahan dari POC Desember
  // B11 (19 Nov): layar Admin Tenant (pengguna & peran, jabatan & kamus, impor & integrasi)
  TENANT_ADMIN: 'admin.tenant',
  // PM-8 B: BT-31 ditunda; permintaan training dari karyawan disembunyikan selama POC
  TNA_TRAINING_REQUEST: 'tna.training_request',
  // PM-6 (17 Nov): daftar ringkas temuan non-training untuk HR; atasan bila diberi akses HR. Mati = disembunyikan
  TNA_NON_TRAINING_HR: 'tna.non_training_hr',
  // B1 (19 Nov): SSO ke IdP perusahaan klien untuk masuk ELGOS (beda dari em.sso = lompat ke EliteMentor)
  AUTH_SSO: 'auth.sso',
  // B2: satu akun memakai beberapa peran dan berpindah tampilan di bilah atas
  AUTH_MULTI_ROLE: 'auth.multi_role',
  // B12 tahap 2: sesi berakhir setelah diam sessionIdleMinutes (konfigurasi platform). Default mati.
  AUTH_SESSION_IDLE: 'auth.session_idle',
  // B12 (19 Nov): konsol Super Admin (tenant, modul tenant, konfigurasi platform); dibaca di tenant tempat Super Admin login
  PLATFORM_CONSOLE: 'platform.console',
  // B7 (19 Nov): tinjauan HR versi mockup Pak Eji: klasifikasi tiga tombol, solusi pelatihan, penugasan, ekspor gap,
  // dan serah temuan ke Improvement Needs
  TNA_REVIEW_WORKSPACE: 'tna.review_workspace',
  // PK-U6 (UAT 11 Des U-17): layar tinjauan HR dipecah per karyawan (pemilih karyawan, solusi per orang). Hanya web;
  // butuh tna.review_workspace (docs/designs/pk-u6-tinjauan-per-karyawan.md)
  TNA_REVIEW_PER_EMPLOYEE: 'tna.review_per_employee',
  // B8 (19 Nov): beranda karyawan (Hasil saya, Rencana belajar)
  LEARNER_HOME: 'learner.home',
  // B17 (19 Nov): Asisten ELGOS, jawaban dari data yang boleh dilihat peran penanya
  ASSISTANT: 'assistant',
  // B9 (19 Nov): verifikasi tindakan perbaikan lewat wawancara singkat AI ke pemiliknya (butuh ina.dashboard)
  INA_AI_VERIFICATION: 'ina.ai_verification',
  // PK-U5 (11 Des, keputusan D3): saran AI + persetujuan HR + tindakan diteruskan ke atasan langsung + penyelesaian
  // oleh pemilik dengan catatan dan tautan bukti (butuh ina.dashboard)
  INA_WORKFLOW: 'ina.workflow',
  // MoM UAT final putaran 2 (15 Des): HR memicu wawancara ulang karyawan asal temuan setelah tindakan Selesai (butuh ina.workflow)
  INA_IMPACT_INTERVIEW: 'ina.impact_interview',
  // MoM UAT final putaran 2 (15 Des): pemilik melampirkan berkas bukti (PDF/gambar) saat Selesai (butuh ina.workflow + EWI_UPLOAD_DIR)
  INA_EVIDENCE_FILE: 'ina.evidence_file',
  // B5 (19 Nov): papan gap Training Needs (gap kompetensi + gap OKR, klasifikasi, detail gap)
  TNA_GAP_BOARD: 'tna.gap_board',
  // B5b (10 Des): Competency Lag per tahap Plan-Evaluate, tahap gap terbesar, Curriculum Mismatch (b5b-gap-per-tahap.md)
  TNA_STAGE_LAG: 'tna.stage_lag',
  // B5: penugasan wawancara akar masalah per gap (tenggat, durasi 15/30 menit) oleh HR atau atasan
  TNA_INTERVIEW_ASSIGNMENT: 'tna.interview_assignment',
  // B6: karyawan memeriksa ringkasan temuan AI (sesuai / ulangi) sebelum dikirim ke HR
  TNA_INTERVIEW_SUMMARY: 'tna.interview_summary',
  // UAT 11 (MoM 23 Des 4.5): analisis AI menulis kesimpulan, rujukan model kompetensi, dan alasan keyakinan; layar tinjauan
  // menandai temuan di bawah batas tna.confidenceMin (docs/designs/uat11-kesimpulan-rujukan-keyakinan.md)
  TNA_FINDING_BASIS: 'tna.finding_basis',
  // B10: wawancara AI berjenjang visi-misi-nilai (pimpinan lalu karyawan); hasil program dan persyaratan tetap bisa dibuka tanpa ini
  CCA_INTERVIEW: 'cca.interview',
  // B15 tahap 3: karyawan menjalankan wawancara ulang AI sendiri; HR membaca skor, benchmark, dan rekomendasi aturan
  LIM_REINTERVIEW: 'lim.reinterview',
  // B3 (19 Nov): dashboard utama HR dan dashboard tim atasan. Mati = pengguna tetap mendarat di Beranda lama
  DASHBOARD_MAIN: 'dashboard.main',
  // EM-LTI (25 Nov, ADR 0003): EliteMentor sebagai Tool LTI 1.3 (peluncuran dari Rencana belajar, penugasan = resource link, nilai lewat AGS)
  ELITEMENTOR_LTI: 'em.lti',
  // PK-U1 (14 Des, UAT 11 Des U-18): course dicocokkan juga lewat modul Library, dan Tinjauan HR menawarkan pilihan bila
  // tidak ada modul (ambil dari katalog course, pesan ke vendor, unduh daftar gap)
  TNA_CATALOG_FALLBACK: 'tna.catalog_fallback',
  // RV-1.19 (rapat 23 Des): "Pesan ke vendor" dan "Buat modul dengan ELGOS" di Tinjauan HR, disembunyikan sampai alurnya siap
  // dipakai. Butuh tna.catalog_fallback dan Learning Intervention
  TNA_NEW_MODULE_OPTIONS: 'tna.new_module_options',
  // 25 Des (em-mulai-modul.md): launch online meminta EliteMentor mendarat di modul berikutnya + mentor membuka pelajaran. Butuh em.lti
  EM_MODULE_START: 'em.module_start',
  // Cadence 30 Des (docs/designs/ui-alur-modul.md): menu alur modul, modul terkunci tetap tampil, isi tengah ringkas. Hanya web
  UI_ALUR_MODUL: 'ui.alur_modul',
  // UAT 23 Des butir 8 dan 9: dashboard dan Training Needs dimulai dari karyawan (total, punya gap, di atas target, wawancara)
  DASHBOARD_PEOPLE_FIRST: 'dashboard.people_first',
  // 31 Des (em-gap-pretest.md, UAT butir 13): mentor menyebut gap kompetensi + pretest, skor sebelum/sesudah. Butuh em.module_start; menunggu DPIA
  EM_GAP_MENTOR: 'em.gap_mentor',
  // RV-1.31 (MoM UAT 23 Des butir 1, pengguna 31 Des): menu di luar skrip uji tampil terkunci walau modulnya menyala. Hanya web
  UJI_MENU_TERKUNCI: 'uji.menu_terkunci',
});

const KNOWN = new Set(Object.values(FLAGS));

/**
 * store: {
 *   getTenantFlags(tenantId) -> Promise<Record<string, boolean>>
 *   getKillSwitches?() -> Promise<Record<string, boolean>>        // R2-1: saklar darurat global
 *   setTenantFlag?(tenantId, key, enabled, userId, { transaction }?) -> Promise<boolean|null>  // nilai sebelumnya
 *   setKillSwitch?(key, active, reason, userId) -> Promise<boolean|null>
 * }
 * Flag efektif = flag tenant menyala DAN kill switch fitur itu tidak aktif.
 */
function createFlagService(store) {
  const kills = async () => (store.getKillSwitches ? (await store.getKillSwitches()) || {} : {});
  const assertKnown = (flag) => { if (!KNOWN.has(flag)) throw new Error(`Flag tidak dikenal: ${flag}`); };
  return {
    known: () => [...KNOWN],
    isKnown: (flag) => KNOWN.has(flag),
    async isEnabled(tenantId, flag) {
      assertKnown(flag);
      const [flags, killed] = await Promise.all([store.getTenantFlags(tenantId), kills()]);
      return (flags || {})[flag] === true && killed[flag] !== true;
    },
    async all(tenantId) {
      const [flags, killed] = await Promise.all([store.getTenantFlags(tenantId), kills()]);
      return Object.fromEntries([...KNOWN].map((f) => [f, (flags || {})[f] === true && killed[f] !== true]));
    },
    /** Rincian untuk panel Admin ETA: nilai tenant, kill switch, dan nilai efektif. */
    async detail(tenantId) {
      const [flags, killed] = await Promise.all([store.getTenantFlags(tenantId), kills()]);
      return [...KNOWN].sort().map((key) => {
        const tenantEnabled = (flags || {})[key] === true;
        const killSwitch = killed[key] === true;
        return { key, tenantEnabled, killSwitch, effective: tenantEnabled && !killSwitch };
      });
    },
    /** opts.transaction: tulis di dalam transaksi pemanggil (B12: saklar modul bersama audit). */
    async setTenantFlag(tenantId, flag, enabled, userId, opts) {
      assertKnown(flag);
      return opts ? store.setTenantFlag(tenantId, flag, enabled, userId, opts) : store.setTenantFlag(tenantId, flag, enabled, userId);
    },
    async setKillSwitch(flag, active, reason, userId) {
      assertKnown(flag);
      return store.setKillSwitch(flag, active, reason, userId);
    },
  };
}

/** Middleware: fitur di dalam submodul yang ditahan di balik flag (default mati). */
function requireFlag(flags, flag, message) {
  const { forbidden } = require('../errors');
  return async (req, _res, next) => {
    try {
      if (!(await flags.isEnabled(req.tenantId, flag))) return next(forbidden('FEATURE_DISABLED', message || 'Fitur ini belum diaktifkan untuk organisasi Anda'));
      return next();
    } catch (e) { return next(e); }
  };
}

module.exports = { FLAGS, createFlagService, requireFlag };
