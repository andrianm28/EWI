'use strict';
// PK-U4 (docs/designs/pk-u4-impor-di-admin.md bagian 3.3, U-10): klaim simpan impor. Batch yang sedang disimpan
// diklaim (claimed_by/claimed_at = token pagar) supaya dua klik Simpan atau dua admin tidak menyimpan dua kali.
const S = process.env.DB_SCHEMA || 'ewi';

module.exports = {
  async up(qi) {
    await qi.sequelize.query(`SET search_path TO "${S}";
      ALTER TABLE import_batches
        ADD COLUMN claimed_by uuid REFERENCES users(id) ON DELETE SET NULL,
        ADD COLUMN claimed_at timestamptz;`);
  },
  async down(qi) {
    await qi.sequelize.query(`SET search_path TO "${S}";
      ALTER TABLE import_batches DROP COLUMN IF EXISTS claimed_at, DROP COLUMN IF EXISTS claimed_by;`);
  },
};
