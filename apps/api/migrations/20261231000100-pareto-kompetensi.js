'use strict';
// Kompetensi Pareto (permintaan Pak Eji, MoM UAT 23 Des dan cadence 30 Des): daftar Pareto per jabatan, wawancara tier
// `pareto`, rencana Pareto (penugasan modul per kompetensi). Spek: docs/designs/pareto-wawancara-kompetensi.md bagian 4.
const S = process.env.DB_SCHEMA || 'ewi';

module.exports = {
  async up(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      ALTER TABLE lna_competencies
        ADD COLUMN pareto_rank smallint,
        ADD CONSTRAINT lna_competencies_pareto_rank_check CHECK (pareto_rank BETWEEN 1 AND 10);
      CREATE UNIQUE INDEX lna_competencies_pareto_rank_uq ON lna_competencies (tenant_id, job_role_id, pareto_rank)
        WHERE pareto_rank IS NOT NULL;

      ALTER TABLE dna_assignments DROP CONSTRAINT dna_assignments_tier_check;
      ALTER TABLE dna_assignments ADD CONSTRAINT dna_assignments_tier_check CHECK (tier IN ('leader','employee','pareto'));
      ALTER TABLE dna_interview_turns DROP CONSTRAINT dna_interview_turns_position_check;
      ALTER TABLE dna_interview_turns ADD CONSTRAINT dna_interview_turns_position_check CHECK (position BETWEEN 1 AND 20);

      ALTER TABLE lna_training_plan_items
        ADD COLUMN competency_id uuid REFERENCES lna_competencies(id) ON DELETE SET NULL,
        ADD COLUMN li_module_id uuid REFERENCES li_modules(id) ON DELETE SET NULL;
      ALTER TABLE lna_training_plan_items DROP CONSTRAINT lna_training_plan_items_origin_check;
      ALTER TABLE lna_training_plan_items ADD CONSTRAINT lna_training_plan_items_origin_check
        CHECK (origin IN ('ai','learner_request','hr','pareto'));
      CREATE UNIQUE INDEX lna_tpi_pareto_open_uq ON lna_training_plan_items (tenant_id, user_id, competency_id)
        WHERE origin = 'pareto' AND status IN ('requested','new','in_progress');
    `);
  },

  // Hanya untuk rollback darurat sebelum pilot: rencana Pareto (dan resource link LTI-nya, CASCADE) serta wawancara tier
  // pareto dihapus; penugasan yang sudah terkirim ke EliteMentor tidak ditarik. Asesmen yang disetujui HR tetap.
  async down(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      DELETE FROM lna_training_plan_items WHERE origin = 'pareto';
      DROP INDEX IF EXISTS lna_tpi_pareto_open_uq;
      ALTER TABLE lna_training_plan_items DROP CONSTRAINT IF EXISTS lna_training_plan_items_origin_check;
      ALTER TABLE lna_training_plan_items ADD CONSTRAINT lna_training_plan_items_origin_check
        CHECK (origin IN ('ai','learner_request','hr'));
      ALTER TABLE lna_training_plan_items DROP COLUMN IF EXISTS li_module_id, DROP COLUMN IF EXISTS competency_id;

      DELETE FROM dna_interview_turns WHERE position > 8;
      ALTER TABLE dna_interview_turns DROP CONSTRAINT IF EXISTS dna_interview_turns_position_check;
      ALTER TABLE dna_interview_turns ADD CONSTRAINT dna_interview_turns_position_check CHECK (position BETWEEN 1 AND 8);
      DELETE FROM dna_assignments WHERE tier = 'pareto';
      ALTER TABLE dna_assignments DROP CONSTRAINT IF EXISTS dna_assignments_tier_check;
      ALTER TABLE dna_assignments ADD CONSTRAINT dna_assignments_tier_check CHECK (tier IN ('leader','employee'));

      DROP INDEX IF EXISTS lna_competencies_pareto_rank_uq;
      ALTER TABLE lna_competencies DROP CONSTRAINT IF EXISTS lna_competencies_pareto_rank_check, DROP COLUMN IF EXISTS pareto_rank;
    `);
  },
};
