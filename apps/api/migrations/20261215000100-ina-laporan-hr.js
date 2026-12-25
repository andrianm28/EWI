'use strict';
// MoM final UAT 11 Des (action item 4): laporan penyelesaian Improvement Needs ke HR. Atasan yang menandai Selesai
// membuat laporan "belum dilihat" (completion_seen_at NULL); HR yang membuka ringkasan, atau HR yang menandai Selesai
// sendiri, mengisi penanda. Spek: docs/designs/mom-uat-final-15des.md bagian 1.2.
const S = process.env.DB_SCHEMA || 'ewi';

module.exports = {
  async up(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      ALTER TABLE ina_actions ADD COLUMN completion_seen_at timestamptz;
      -- baris Selesai lama dianggap sudah dilihat: tidak membanjiri pengingat HR sesudah deploy
      UPDATE ina_actions SET completion_seen_at = COALESCE(completed_at, now()) WHERE status = 'done';
    `);
  },
  async down(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      ALTER TABLE ina_actions DROP COLUMN IF EXISTS completion_seen_at;
    `);
  },
};
