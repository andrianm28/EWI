'use strict';
// Integrasi 13 Des (review PR #73/#79/#80/#81). Catatan reviewer (CLAUDE.md aturan 7): kode bersama + migrasi.
// Migrasi 1208 (DN-1), 1211 (PK-U3) dan 1212 (PK-U5) masing-masing menulis ulang CHECK operation ai_usage_logs dengan
// daftar dasar + operasinya sendiri, jadi yang terakhir berjalan membuang operasi yang lain: pencatatan biaya
// dna_question/summarize_dna/convert_dacum gagal diam-diam ("Gagal mencatat pemakaian AI"). Migrasi ini menyatukannya.
// Syarat urutan: 1208 harus berjalan bersama atau sebelum 1211/1212 (deploy #73 bersama rantai PK-U), karena 1208 yang
// berjalan belakangan di DB yang sudah berisi baris convert_dacum/suggest_improvement akan gagal saat ADD CONSTRAINT.
const S = process.env.DB_SCHEMA || 'ewi';
const BASE = "'next_question','assess_competencies','analyze_tna','assistant_reply','summarize_cca','lim_question','summarize_lim','voice_live'";
const ALL = `${BASE},'dna_question','summarize_dna','convert_dacum','suggest_improvement'`;

module.exports = {
  async up(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      ALTER TABLE ai_usage_logs DROP CONSTRAINT ai_usage_logs_operation_check;
      ALTER TABLE ai_usage_logs ADD CONSTRAINT ai_usage_logs_operation_check CHECK (operation IN (${ALL}));
    `);
  },
  // Turun: kembali ke CHECK yang ditinggalkan 1212 (dasar + suggest_improvement); baris operasi lain dihapus dulu.
  async down(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      DELETE FROM ai_usage_logs WHERE operation IN ('dna_question','summarize_dna','convert_dacum');
      ALTER TABLE ai_usage_logs DROP CONSTRAINT ai_usage_logs_operation_check;
      ALTER TABLE ai_usage_logs ADD CONSTRAINT ai_usage_logs_operation_check CHECK (operation IN (${BASE},'suggest_improvement'));
    `);
  },
};
