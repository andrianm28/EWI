'use strict';
// P-C CP-4/CP-9 (docs/designs/poc30-pc.md 6.4): departemen melekat pada karyawan (divisi tetap dari jabatan).
// Diisi lewat impor Karyawan (kolom opsional "Departemen"); seed demo diisi saat integrasi (sesi induk).
const S = process.env.DB_SCHEMA || 'ewi';

module.exports = {
  async up(qi) {
    await qi.sequelize.query(`SET search_path TO "${S}"; ALTER TABLE users ADD COLUMN department varchar(255);`);
  },
  async down(qi) {
    await qi.sequelize.query(`SET search_path TO "${S}"; ALTER TABLE users DROP COLUMN IF EXISTS department;`);
  },
};
