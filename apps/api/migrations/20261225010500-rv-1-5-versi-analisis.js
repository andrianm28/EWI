'use strict';
// RV-1.5 (C-13): catatan model, versi prompt, dan temperatur per analisis TNA (spek docs/designs/rv-1-5-topik-versi-analisis.md).
// - lna_interview_sessions.summary_ai_meta: catatan penilaian pertama saat ringkasan dibuat.
// - lna_analysis_jobs.ai_meta: { pass1, pass2 }. Temuan menunjuk job lewat analysis_job_id.
// Hanya menambah kolom yang boleh kosong. Catatan tidak memuat data karyawan.
const S = process.env.DB_SCHEMA || 'ewi';

module.exports = {
  async up(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      ALTER TABLE lna_interview_sessions ADD COLUMN summary_ai_meta jsonb;
      ALTER TABLE lna_analysis_jobs ADD COLUMN ai_meta jsonb;
    `);
  },
  async down(qi) {
    // Pengaman (aturan 9): jejak analisis tidak dihapus diam-diam. Kosongkan kolomnya secara sadar sebelum mundur.
    const [[row]] = await qi.sequelize.query(`
      SELECT (SELECT count(*) FROM "${S}".lna_interview_sessions WHERE summary_ai_meta IS NOT NULL)
           + (SELECT count(*) FROM "${S}".lna_analysis_jobs WHERE ai_meta IS NOT NULL) AS n`);
    if (Number(row.n) > 0) {
      throw new Error(`RV-1.5: ${row.n} baris masih memuat catatan versi analisis. Kosongkan summary_ai_meta dan ai_meta dulu bila memang ingin mundur.`);
    }
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      ALTER TABLE lna_analysis_jobs DROP COLUMN IF EXISTS ai_meta;
      ALTER TABLE lna_interview_sessions DROP COLUMN IF EXISTS summary_ai_meta;
    `);
  },
};
