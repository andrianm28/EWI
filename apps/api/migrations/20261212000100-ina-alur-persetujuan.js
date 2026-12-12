'use strict';
// PK-U5 (11 Des, keputusan D3): saran AI, persetujuan HR, notifikasi pemilik, dan penyelesaian oleh pemilik.
// Baris lama bernilai approval_status = 'approved' (perilaku B9). Teks bebas dienkripsi per tenant (R2-3).
// Spek: docs/designs/pk-u5-alur-improvement-needs.md bagian 7.
const S = process.env.DB_SCHEMA || 'ewi';
// Catatan reviewer (CLAUDE.md aturan 7): migrasi ini juga melebarkan CHECK operation ai_usage_logs (kode bersama)
// dengan 'suggest_improvement' (saran AI tindakan perbaikan).
// Integrasi 13 Des: daftar OPS kumulatif menurut urutan migrasi (DN-1 1208 -> PK-U3 1211 -> PK-U5 1212), supaya CHECK
// migrasi terakhir tidak membuang operasi yang ditambahkan migrasi sebelumnya.
const OPS = "'next_question','assess_competencies','analyze_tna','assistant_reply','summarize_cca','lim_question','summarize_lim','voice_live','dna_question','summarize_dna','convert_dacum'";

module.exports = {
  async up(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      ALTER TABLE ina_actions
        ADD COLUMN approval_status varchar(16) NOT NULL DEFAULT 'approved' CHECK (approval_status IN ('pending','approved')),
        ADD COLUMN suggested_category varchar(16) CHECK (suggested_category IS NULL OR suggested_category IN ('sop','alat','sistem','budaya','lainnya')),
        ADD COLUMN suggested_sub_label varchar(64),
        ADD COLUMN suggested_action text,
        ADD COLUMN suggestion_reason text,
        ADD COLUMN suggestion_source varchar(16) CHECK (suggestion_source IS NULL OR suggestion_source IN ('ai','aturan')),
        ADD COLUMN action_text text,
        ADD COLUMN approved_by uuid REFERENCES users(id) ON DELETE SET NULL,
        ADD COLUMN approved_at timestamptz,
        ADD COLUMN notified_at timestamptz,
        ADD COLUMN completion_note text,
        ADD COLUMN evidence_url text,
        ADD COLUMN completed_by uuid REFERENCES users(id) ON DELETE SET NULL;
      CREATE INDEX ina_actions_owner_open_idx ON ina_actions (tenant_id, owner_user_id)
        WHERE approval_status = 'approved' AND status IN ('new','in_progress');
      ALTER TABLE ai_usage_logs DROP CONSTRAINT ai_usage_logs_operation_check;
      ALTER TABLE ai_usage_logs ADD CONSTRAINT ai_usage_logs_operation_check CHECK (operation IN (${OPS},'suggest_improvement'));
    `);
  },
  async down(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      DELETE FROM ai_usage_logs WHERE operation = 'suggest_improvement';
      ALTER TABLE ai_usage_logs DROP CONSTRAINT ai_usage_logs_operation_check;
      ALTER TABLE ai_usage_logs ADD CONSTRAINT ai_usage_logs_operation_check CHECK (operation IN (${OPS}));
      DROP INDEX IF EXISTS ina_actions_owner_open_idx;
      -- tanpa kolom approval_status, tindakan yang belum disetujui HR akan terlihat atasan (aturan baca B9).
      -- Sembunyikan dulu sebagai "menyangkut individu" supaya hanya HR yang melihatnya setelah rollback.
      UPDATE ina_actions SET involves_individual = true WHERE approval_status = 'pending';
      ALTER TABLE ina_actions
        DROP COLUMN IF EXISTS completed_by, DROP COLUMN IF EXISTS evidence_url, DROP COLUMN IF EXISTS completion_note,
        DROP COLUMN IF EXISTS notified_at, DROP COLUMN IF EXISTS approved_at, DROP COLUMN IF EXISTS approved_by,
        DROP COLUMN IF EXISTS action_text, DROP COLUMN IF EXISTS suggestion_source, DROP COLUMN IF EXISTS suggestion_reason,
        DROP COLUMN IF EXISTS suggested_action, DROP COLUMN IF EXISTS suggested_sub_label, DROP COLUMN IF EXISTS suggested_category,
        DROP COLUMN IF EXISTS approval_status;
    `);
  },
};
