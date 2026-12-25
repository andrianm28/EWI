'use strict';
// RV-3.17 (spek docs/designs/rv-3-17-koreksi-data.md bagian 7.6): tanda hasil asesmen yang dikoreksi HR dan tanda proyek
// yang diarsipkan. Arsip hanya untuk proyek yang ditutup, jadi semua pemeriksaan status 'closed' berlaku juga untuknya.
const S = process.env.DB_SCHEMA || 'ewi';

module.exports = {
  async up(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      ALTER TABLE lna_assessments ADD COLUMN corrected_at timestamptz;
      ALTER TABLE lna_projects
        ADD COLUMN archived_at timestamptz,
        ADD CONSTRAINT lna_projects_archived_closed CHECK (archived_at IS NULL OR status = 'closed');
    `);
  },
  // Dijaga db/undo-guard.js: turun ditolak selama ada hasil yang dikoreksi atau proyek yang diarsipkan.
  async down(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      ALTER TABLE lna_projects
        DROP CONSTRAINT IF EXISTS lna_projects_archived_closed,
        DROP COLUMN IF EXISTS archived_at;
      ALTER TABLE lna_assessments DROP COLUMN IF EXISTS corrected_at;
    `);
  },
};
