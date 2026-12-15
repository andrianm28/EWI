'use strict';
// MoM final putaran 2 (spek docs/designs/mom-uat-final-15des.md bagian 11): berkas bukti penyelesaian tindakan
// perbaikan (flag ina.evidence_file) dan wawancara ulang dampak (flag ina.impact_interview).
const S = process.env.DB_SCHEMA || 'ewi';

module.exports = {
  async up(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      ALTER TABLE ina_actions
        ADD COLUMN evidence_file_key varchar(80),
        ADD COLUMN evidence_file_name varchar(200),
        ADD COLUMN evidence_file_mime varchar(64),
        ADD COLUMN evidence_file_size integer,
        ADD COLUMN evidence_file_at timestamptz,
        ADD COLUMN impact_session_id uuid REFERENCES lna_interview_sessions(id) ON DELETE SET NULL,
        ADD COLUMN impact_requested_at timestamptz;
    `);
  },
  async down(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      ALTER TABLE ina_actions
        DROP COLUMN IF EXISTS impact_requested_at,
        DROP COLUMN IF EXISTS impact_session_id,
        DROP COLUMN IF EXISTS evidence_file_at,
        DROP COLUMN IF EXISTS evidence_file_size,
        DROP COLUMN IF EXISTS evidence_file_mime,
        DROP COLUMN IF EXISTS evidence_file_name,
        DROP COLUMN IF EXISTS evidence_file_key;
    `);
  },
};
