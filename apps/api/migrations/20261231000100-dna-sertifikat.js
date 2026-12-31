'use strict';
// Sertifikat dan pemenuhan kompetensi (spek docs/designs/sertifikat-kompetensi.md bagian 6). Catatan reviewer
// (CLAUDE.md aturan 7): migrasi + CHECK bersama lna_assessments.source dan ai_usage_logs.operation.
// Turun dijaga db/undo-guard.js selama ada baris sertifikat (bukti karyawan hilang tanpa jejak).
const S = process.env.DB_SCHEMA || 'ewi';
const OPS = "'next_question','assess_competencies','analyze_tna','assistant_reply','summarize_cca','lim_question','summarize_lim','voice_live','dna_question','summarize_dna','convert_dacum','suggest_improvement'";

module.exports = {
  async up(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      CREATE TABLE lna_certifications (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title varchar(200) NOT NULL,
        issuer varchar(200) NOT NULL,
        passed_at date NOT NULL,
        expires_at date,
        source varchar(8) NOT NULL CHECK (source IN ('import','upload')),
        file_key varchar(80),
        file_name varchar(200),
        file_mime varchar(40),
        file_size integer,
        created_by uuid REFERENCES users(id) ON DELETE SET NULL,
        import_batch_id uuid,
        suggested_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT lna_certifications_dates CHECK (expires_at IS NULL OR expires_at >= passed_at)
      );
      CREATE UNIQUE INDEX lna_certifications_uniq ON lna_certifications (tenant_id, user_id, lower(title), lower(issuer));

      CREATE TABLE lna_certification_claims (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        certification_id uuid NOT NULL REFERENCES lna_certifications(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        competency_id uuid NOT NULL REFERENCES lna_competencies(id) ON DELETE CASCADE,
        reason text,
        status varchar(10) NOT NULL DEFAULT 'suggested' CHECK (status IN ('suggested','approved','rejected')),
        supervisor_decision varchar(8) CHECK (supervisor_decision IN ('approve','reject')),
        supervisor_by uuid REFERENCES users(id) ON DELETE SET NULL,
        supervisor_at timestamptz,
        hr_decision varchar(8) CHECK (hr_decision IN ('approve','reject')),
        hr_by uuid REFERENCES users(id) ON DELETE SET NULL,
        hr_at timestamptz,
        reject_note text,
        assessment_id uuid REFERENCES lna_assessments(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (certification_id, competency_id)
      );
      CREATE INDEX lna_certification_claims_open_idx ON lna_certification_claims (tenant_id, status, user_id);

      ALTER TABLE lna_assessments DROP CONSTRAINT lna_assessments_source_check;
      ALTER TABLE lna_assessments ADD CONSTRAINT lna_assessments_source_check
        CHECK (source IN ('ai_interview','manual_interview','eta_review','certification'));
      ALTER TABLE ai_usage_logs DROP CONSTRAINT ai_usage_logs_operation_check;
      ALTER TABLE ai_usage_logs ADD CONSTRAINT ai_usage_logs_operation_check CHECK (operation IN (${OPS},'suggest_certification'));
    `);
  },
  async down(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      DELETE FROM ai_usage_logs WHERE operation = 'suggest_certification';
      ALTER TABLE ai_usage_logs DROP CONSTRAINT ai_usage_logs_operation_check;
      ALTER TABLE ai_usage_logs ADD CONSTRAINT ai_usage_logs_operation_check CHECK (operation IN (${OPS}));
      DROP TABLE IF EXISTS lna_certification_claims;
      DROP TABLE IF EXISTS lna_certifications;
      DELETE FROM lna_assessments WHERE source = 'certification';
      ALTER TABLE lna_assessments DROP CONSTRAINT lna_assessments_source_check;
      ALTER TABLE lna_assessments ADD CONSTRAINT lna_assessments_source_check
        CHECK (source IN ('ai_interview','manual_interview','eta_review'));
    `);
  },
};
