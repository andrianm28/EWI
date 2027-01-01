'use strict';
// RV-1.4: katalog teks persetujuan. Tiap versi disimpan sekali beserta hash isinya dan tidak bisa diubah lagi.
// Spek: docs/designs/rv-1-4-persetujuan.md (3.5 Data dan migrasi).
const { QueryTypes } = require('sequelize');
const { applyAppRole, appRoleFromEnv } = require('../src/db/app-role');

const S = process.env.DB_SCHEMA || 'ewi';
const grants = (qi) => applyAppRole({
  query: (sql) => qi.sequelize.query(sql, { type: sql.trim().startsWith('SELECT') ? QueryTypes.SELECT : QueryTypes.RAW }),
  schema: S, role: appRoleFromEnv(), mode: 'grant', log: (m) => console.log(m),
});

module.exports = {
  async up(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";

      -- document = JSON kanonik { kind, text }; hash = SHA-256 byte UTF-8-nya, dijaga basis data
      CREATE TABLE consent_texts (
        kind varchar(32) NOT NULL,
        sequence integer NOT NULL CHECK (sequence > 0),
        document text NOT NULL,
        hash char(64) NOT NULL,
        legal_status varchar(8) NOT NULL,
        legal_reference varchar(200) NULL,
        published_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (kind, sequence),
        CONSTRAINT consent_texts_hash_check CHECK (hash = encode(sha256(convert_to(document, 'UTF8')), 'hex')),
        CONSTRAINT consent_texts_kind_check CHECK ((document::jsonb ->> 'kind' = kind) IS TRUE),
        CONSTRAINT consent_texts_legal_check CHECK (
          (legal_status = 'draft' AND legal_reference IS NULL) OR (legal_status = 'final' AND legal_reference IS NOT NULL))
      );

      -- Append-only. Mode pemeliharaan hanya berlaku untuk pemilik tabel (role migrasi) dan anggotanya.
      CREATE FUNCTION consent_texts_immutable() RETURNS trigger AS $$
      BEGIN
        IF coalesce(current_setting('ewi.audit_maintenance', true), '') = 'on'
           AND pg_has_role(current_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN
          RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
        END IF;
        RAISE EXCEPTION 'consent_texts bersifat append-only (%)', TG_OP USING ERRCODE = 'insufficient_privilege';
      END;
      $$ LANGUAGE plpgsql;
      CREATE TRIGGER consent_texts_append_only BEFORE UPDATE OR DELETE ON consent_texts
        FOR EACH ROW EXECUTE FUNCTION consent_texts_immutable();
      CREATE TRIGGER consent_texts_no_truncate BEFORE TRUNCATE ON consent_texts
        FOR EACH STATEMENT EXECUTE FUNCTION consent_texts_immutable();

      ALTER TABLE platform_audit_logs DROP CONSTRAINT IF EXISTS platform_audit_logs_resource_check;
      ALTER TABLE platform_audit_logs ADD CONSTRAINT platform_audit_logs_resource_check
        CHECK (resource IN ('tenant', 'tenant.invitation', 'tenant.module', 'platform.setting', 'consent.text'));
    `);
    await grants(qi);
  },
  async down(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      DROP TABLE IF EXISTS consent_texts;
      DROP FUNCTION IF EXISTS consent_texts_immutable();
      -- Daftar lama dipasang kembali hanya bila tidak ada riwayat pemasangan teks. Bila ada, daftar yang lebih
      -- longgar dibiarkan supaya baris itu tidak menggagalkan pengosongan pelaku saat akun dihapus.
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM platform_audit_logs WHERE resource = 'consent.text') THEN
          ALTER TABLE platform_audit_logs DROP CONSTRAINT IF EXISTS platform_audit_logs_resource_check;
          ALTER TABLE platform_audit_logs ADD CONSTRAINT platform_audit_logs_resource_check
            CHECK (resource IN ('tenant', 'tenant.invitation', 'tenant.module', 'platform.setting'));
        END IF;
      END $$;
    `);
  },
};
