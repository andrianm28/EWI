'use strict';
// UAT 11 (MoM 23 Des 4.5): dasar temuan AI (spek docs/designs/uat11-kesimpulan-rujukan-keyakinan.md).
// - conclusion, confidence_reason: teks terenkripsi aplikasi (disusun dari jawaban karyawan).
// - source_refs: salinan kamus kompetensi saat analisis [{ competencyId, name, indicator }], bukan data pribadi.
// Hanya menambah kolom yang boleh kosong.
const S = process.env.DB_SCHEMA || 'ewi';

module.exports = {
  async up(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      ALTER TABLE lna_findings ADD COLUMN conclusion text, ADD COLUMN confidence_reason text, ADD COLUMN source_refs jsonb;
    `);
  },
  async down(qi) {
    // Pengaman (aturan 9): dasar temuan tidak dihapus diam-diam. Kosongkan kolomnya secara sadar sebelum mundur.
    const [[row]] = await qi.sequelize.query(`
      SELECT count(*) AS n FROM "${S}".lna_findings
       WHERE conclusion IS NOT NULL OR confidence_reason IS NOT NULL OR source_refs IS NOT NULL`);
    if (Number(row.n) > 0) {
      throw new Error(`UAT 11: ${row.n} temuan masih memuat dasar temuan. Kosongkan conclusion, confidence_reason, dan source_refs dulu bila memang ingin mundur.`);
    }
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      ALTER TABLE lna_findings DROP COLUMN IF EXISTS source_refs, DROP COLUMN IF EXISTS confidence_reason, DROP COLUMN IF EXISTS conclusion;
    `);
  },
};
