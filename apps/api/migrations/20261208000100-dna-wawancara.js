'use strict';
// DN-1 wawancara AI Developmental Needs: penugasan berjenjang (atasan validasi kamus, karyawan posisi BIA), giliran
// terenkripsi, usulan kamus dan usulan skor yang ditinjau HR, serta pensiun kompetensi (riwayat tetap).
// Spek: docs/designs/dn1-wawancara-ai-dna.md bagian 4. Catatan reviewer: CHECK operation ai_usage_logs dan kolom
// lna_competencies adalah kode bersama (aturan 7).
const S = process.env.DB_SCHEMA || 'ewi';
const OPS = "'next_question','assess_competencies','analyze_tna','assistant_reply','summarize_cca','lim_question','summarize_lim','voice_live'";

module.exports = {
  async up(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      ALTER TABLE lna_competencies
        ADD COLUMN retired_at timestamptz,
        ADD COLUMN retired_by uuid REFERENCES users(id) ON DELETE SET NULL;

      CREATE TABLE dna_assignments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        job_role_id uuid NOT NULL REFERENCES lna_job_roles(id) ON DELETE CASCADE,
        assignee_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        assigned_by uuid REFERENCES users(id) ON DELETE SET NULL,
        tier varchar(8) NOT NULL CHECK (tier IN ('leader','employee')),
        parent_id uuid REFERENCES dna_assignments(id) ON DELETE SET NULL,
        due_date date NOT NULL,
        duration_minutes smallint NOT NULL DEFAULT 10 CHECK (duration_minutes BETWEEN 5 AND 60),
        status varchar(16) NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned','in_progress','completed','cancelled')),
        consent_version varchar(64),
        consent_at timestamptz,
        started_at timestamptz,
        summary text,
        summary_at timestamptz,
        restart_count smallint NOT NULL DEFAULT 0,
        context_competency_ids uuid[],
        scoring_started_at timestamptz,
        scored_at timestamptz,
        scoring_error varchar(64),
        completed_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX dna_assignments_open_idx ON dna_assignments (tenant_id, assignee_id, tier, job_role_id) WHERE status IN ('assigned','in_progress');
      CREATE INDEX dna_assignments_assignee_idx ON dna_assignments (tenant_id, assignee_id, tier, job_role_id, created_at DESC);
      CREATE INDEX dna_assignments_job_idx ON dna_assignments (tenant_id, job_role_id, tier);
      CREATE INDEX dna_assignments_parent_idx ON dna_assignments (tenant_id, parent_id);

      CREATE TABLE dna_interview_turns (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        assignment_id uuid NOT NULL REFERENCES dna_assignments(id) ON DELETE CASCADE,
        position smallint NOT NULL CHECK (position BETWEEN 1 AND 8),
        role varchar(12) NOT NULL CHECK (role IN ('ai','participant')),
        theme varchar(16) NOT NULL,
        text text NOT NULL,
        options text,
        created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (assignment_id, position)
      );

      CREATE TABLE dna_dictionary_proposals (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        assignment_id uuid NOT NULL REFERENCES dna_assignments(id) ON DELETE CASCADE,
        job_role_id uuid NOT NULL REFERENCES lna_job_roles(id) ON DELETE CASCADE,
        kind varchar(8) NOT NULL CHECK (kind IN ('add','change','retire')),
        competency_id uuid REFERENCES lna_competencies(id) ON DELETE SET NULL,
        competency_name varchar(255) NOT NULL,
        name varchar(255),
        program_tier varchar(16) CHECK (program_tier IN ('basic','intermediate','advanced')),
        required_score smallint CHECK (required_score BETWEEN 0 AND 4),
        reason text,
        status varchar(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected','stale')),
        decided_by uuid REFERENCES users(id) ON DELETE SET NULL,
        decided_at timestamptz,
        created_competency_id uuid REFERENCES lna_competencies(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX dna_dictionary_proposals_job_idx ON dna_dictionary_proposals (tenant_id, job_role_id, status);

      CREATE TABLE dna_score_proposals (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        assignment_id uuid NOT NULL REFERENCES dna_assignments(id) ON DELETE CASCADE,
        job_role_id uuid NOT NULL REFERENCES lna_job_roles(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        competency_id uuid NOT NULL REFERENCES lna_competencies(id) ON DELETE CASCADE,
        score smallint NOT NULL CHECK (score BETWEEN 0 AND 4),
        score_second smallint CHECK (score_second BETWEEN 0 AND 4),
        agreement boolean NOT NULL,
        confidence numeric(4,3),
        evidence text,
        status varchar(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','superseded')),
        assessment_id uuid REFERENCES lna_assessments(id) ON DELETE SET NULL,
        decided_by uuid REFERENCES users(id) ON DELETE SET NULL,
        decided_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (assignment_id, competency_id)
      );
      CREATE INDEX dna_score_proposals_job_idx ON dna_score_proposals (tenant_id, job_role_id, status);
      CREATE INDEX dna_score_proposals_user_idx ON dna_score_proposals (tenant_id, user_id, competency_id);

      ALTER TABLE ai_usage_logs DROP CONSTRAINT ai_usage_logs_operation_check;
      ALTER TABLE ai_usage_logs ADD CONSTRAINT ai_usage_logs_operation_check CHECK (operation IN (${OPS},'dna_question','summarize_dna'));
    `);
  },
  async down(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      DELETE FROM ai_usage_logs WHERE operation IN ('dna_question','summarize_dna');
      ALTER TABLE ai_usage_logs DROP CONSTRAINT ai_usage_logs_operation_check;
      ALTER TABLE ai_usage_logs ADD CONSTRAINT ai_usage_logs_operation_check CHECK (operation IN (${OPS}));
      DROP TABLE IF EXISTS dna_score_proposals, dna_dictionary_proposals, dna_interview_turns, dna_assignments;
      ALTER TABLE lna_competencies DROP COLUMN IF EXISTS retired_by, DROP COLUMN IF EXISTS retired_at;
    `);
  },
};
