'use strict';
// B5b (docs/designs/b5b-gap-per-tahap.md bagian 3): tahap alur kerja Plan-Evaluate (POIME) per kompetensi kamus, untuk
// Competency Lag per tahap dan tahap gap terbesar (BRD TNA). Nullable: kompetensi tanpa tahap tetap di papan gap biasa.
const S = process.env.DB_SCHEMA || 'ewi';

module.exports = {
  async up(qi) {
    await qi.sequelize.query(`SET search_path TO "${S}";
      ALTER TABLE lna_competencies ADD COLUMN stage varchar(16)
        CHECK (stage IN ('plan','organize','implement','monitor','evaluate'));`);
  },
  async down(qi) {
    await qi.sequelize.query(`SET search_path TO "${S}"; ALTER TABLE lna_competencies DROP COLUMN IF EXISTS stage;`);
  },
};
