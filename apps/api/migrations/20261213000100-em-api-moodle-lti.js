'use strict';
// Spek docs/designs/em-api-moodle-lti.md §4 (ADR 0005): API EliteMentor (organisasi UUID, sinkron tarik) dan
// peluncuran course Moodle lewat LTI 1.3 ("Publish as LTI tool").
const S = process.env.DB_SCHEMA || 'ewi';

module.exports = {
  async up(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      -- organisasi EliteMentor kini UUID; id angka lama tetap sebagai teks
      ALTER TABLE tenants ALTER COLUMN elitementor_organization_id TYPE varchar(64) USING elitementor_organization_id::text;

      ALTER TABLE lna_catalog_items
        ADD COLUMN lti_resource_id varchar(64),
        ADD COLUMN synced_at timestamptz,
        ADD COLUMN lms_missing_since timestamptz;

      ALTER TABLE lti_tools
        ADD COLUMN target varchar(16) NOT NULL DEFAULT 'elitementor' CHECK (target IN ('elitementor', 'moodle'));

      ALTER TABLE lti_resource_links ADD COLUMN resource_id varchar(64);
      DROP INDEX IF EXISTS lti_links_plan_idx;
      CREATE UNIQUE INDEX lti_links_plan_tool_idx ON lti_resource_links (tenant_id, plan_item_id, tool_id) WHERE plan_item_id IS NOT NULL;

      CREATE TABLE em_sync_state (
        tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
        progress_cursor text,
        progress_synced_at timestamptz,
        catalog_synced_at timestamptz,
        last_summary jsonb,
        last_error varchar(500),
        locked_until timestamptz,
        updated_at timestamptz NOT NULL DEFAULT now()
      );
    `);
  },

  async down(qi) {
    await qi.sequelize.query(`
      SET search_path TO "${S}";
      DROP TABLE IF EXISTS em_sync_state;

      DELETE FROM lti_resource_links l USING lti_tools t WHERE t.id = l.tool_id AND t.target = 'moodle';
      DROP INDEX IF EXISTS lti_links_plan_tool_idx;
      -- rotasi tool EliteMentor bisa meninggalkan beberapa link per rencana: sisakan yang terbaru sebelum indeks unik lama dibuat ulang
      DELETE FROM lti_resource_links l USING lti_resource_links n
       WHERE l.plan_item_id IS NOT NULL AND n.tenant_id = l.tenant_id AND n.plan_item_id = l.plan_item_id
         AND (n.created_at, n.id) > (l.created_at, l.id);
      CREATE UNIQUE INDEX lti_links_plan_idx ON lti_resource_links (tenant_id, plan_item_id) WHERE plan_item_id IS NOT NULL;
      ALTER TABLE lti_resource_links DROP COLUMN IF EXISTS resource_id;
      DELETE FROM lti_tools WHERE target = 'moodle';
      ALTER TABLE lti_tools DROP COLUMN IF EXISTS target;

      ALTER TABLE lna_catalog_items
        DROP COLUMN IF EXISTS lms_missing_since,
        DROP COLUMN IF EXISTS synced_at,
        DROP COLUMN IF EXISTS lti_resource_id;

      ALTER TABLE tenants ALTER COLUMN elitementor_organization_id TYPE integer
        USING CASE WHEN elitementor_organization_id ~ '^[0-9]{1,10}$' AND elitementor_organization_id::bigint <= 2147483647
                   THEN elitementor_organization_id::integer END;
    `);
  },
};
