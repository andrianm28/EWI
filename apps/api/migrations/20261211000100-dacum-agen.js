'use strict';
// PK-U3 Paket DACUM: catatan biaya agen pengubah DACUM (operasi convert_dacum). Spek docs/designs/pk-u3-paket-dacum.md bagian 6.5.
const S = process.env.DB_SCHEMA || 'ewi';
const OPS = "'next_question','assess_competencies','analyze_tna','assistant_reply','summarize_cca','lim_question','summarize_lim','voice_live'";

module.exports = {
  async up(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      ALTER TABLE ai_usage_logs DROP CONSTRAINT ai_usage_logs_operation_check;
      ALTER TABLE ai_usage_logs ADD CONSTRAINT ai_usage_logs_operation_check CHECK (operation IN (${OPS},'convert_dacum'));
    `);
  },
  async down(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      DELETE FROM ai_usage_logs WHERE operation = 'convert_dacum';
      ALTER TABLE ai_usage_logs DROP CONSTRAINT ai_usage_logs_operation_check;
      ALTER TABLE ai_usage_logs ADD CONSTRAINT ai_usage_logs_operation_check CHECK (operation IN (${OPS}));
    `);
  },
};
