'use strict';
// Integrasi 13 Des (review PR #73/#79/#80/#81): CHECK operation ai_usage_logs = gabungan semua operasi. Migrasi DN-1
// (20261208) bisa berjalan SETELAH 1211/1212 di DB yang sudah memakai rantai PK-U; tanpa migrasi ini CHECK-nya menyempit
// dan pencatatan biaya convert_dacum / suggest_improvement gagal diam-diam ("Gagal mencatat pemakaian AI").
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
  // Turun: tetap gabungan (migrasi 1208/1211/1212 masing-masing membuang operasinya sendiri saat turun).
  async down() {},
};
