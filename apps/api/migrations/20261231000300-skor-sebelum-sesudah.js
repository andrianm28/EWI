'use strict';
// em-gap-pretest.md E7: skor pretest/posttest EliteMentor dalam persen 0-100 di baris rencana belajar.
// Kolom ini belum pernah dipakai (numeric(4,2) tidak muat 100).
const S = process.env.DB_SCHEMA || 'ewi';

module.exports = {
  async up(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      ALTER TABLE lna_training_plan_items
        ALTER COLUMN score_before TYPE numeric(5,2),
        ALTER COLUMN score_after TYPE numeric(5,2),
        ADD CONSTRAINT lna_tpi_score_before_pct CHECK (score_before BETWEEN 0 AND 100),
        ADD CONSTRAINT lna_tpi_score_after_pct CHECK (score_after BETWEEN 0 AND 100);
    `);
  },
  async down(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      ALTER TABLE lna_training_plan_items
        DROP CONSTRAINT IF EXISTS lna_tpi_score_after_pct,
        DROP CONSTRAINT IF EXISTS lna_tpi_score_before_pct;
      UPDATE lna_training_plan_items SET score_before = NULL WHERE score_before > 99.99;
      UPDATE lna_training_plan_items SET score_after = NULL WHERE score_after > 99.99;
      ALTER TABLE lna_training_plan_items
        ALTER COLUMN score_before TYPE numeric(4,2),
        ALTER COLUMN score_after TYPE numeric(4,2);
    `);
  },
};
