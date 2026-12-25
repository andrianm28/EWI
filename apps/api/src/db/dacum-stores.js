'use strict';
// PK-U3 Paket DACUM (docs/designs/pk-u3-paket-dacum.md bagian 6.3): keadaan jabatan untuk planPackage dan kunci
// simpan paket. Tulisan tetap lewat store DNA/LI (opsi transaction), tidak ada SQL tulis yang disalin di sini.
const { QueryTypes } = require('sequelize');

function createDacumStores(sequelize) {
  const select = (sql, replacements, transaction) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT, transaction });

  const dacum = {
    /**
     * Keadaan jabatan bernama `name` (tanpa huruf besar/kecil) dan modul LI tenant.
     * Return { jobRole | null, jobFunctions, competencies (juga yang pensiun; dengan jobFunctionIds, assessed, retired), modules: Map(kode -> { id, jobRoles }) }.
     */
    async snapshot(tenantId, name, { transaction, lock = false } = {}) {
      const [role] = await select(`SELECT id, name, division, description FROM lna_job_roles
                                    WHERE tenant_id = :tenantId AND lower(btrim(name)) = lower(btrim(:name))
                                    ORDER BY created_at LIMIT 1${lock ? ' FOR UPDATE' : ''}`, { tenantId, name: name || '' }, transaction);
      const modules = new Map();
      const mods = await select(`SELECT m.id, upper(m.code) AS code, m.name, m.level, m.stream, m.objective,
                                        COALESCE((SELECT json_agg(json_build_object('kind', i.kind, 'text', i.text) ORDER BY i.position, i.id)
                                                    FROM li_module_items i WHERE i.module_id = m.id AND i.tenant_id = m.tenant_id), '[]'::json) AS items,
                                        COALESCE((SELECT json_agg(json_build_object('id', jr.id, 'name', jr.name) ORDER BY jr.name)
                                                    FROM li_module_job_roles mj JOIN lna_job_roles jr ON jr.id = mj.job_role_id AND jr.tenant_id = mj.tenant_id
                                                   WHERE mj.module_id = m.id AND mj.tenant_id = m.tenant_id), '[]'::json) AS "jobRoles"
                                   FROM li_modules m WHERE m.tenant_id = :tenantId`, { tenantId }, transaction);
      for (const m of mods) modules.set(m.code, { id: m.id, name: m.name, level: m.level, stream: m.stream, objective: m.objective, items: m.items, jobRoles: m.jobRoles });
      if (!role) return { jobRole: null, jobFunctions: [], competencies: [], modules };
      const rep = { tenantId, roleId: role.id };
      const [levels, jobFunctions, competencies] = await Promise.all([
        select(`SELECT id, name, level_order AS "levelOrder", required_program_tier AS "requiredProgramTier"
                  FROM lna_career_levels WHERE tenant_id = :tenantId AND job_role_id = :roleId ORDER BY level_order`, rep, transaction),
        select(`SELECT id, fn_order AS "order", name FROM lna_job_functions
                 WHERE tenant_id = :tenantId AND job_role_id = :roleId ORDER BY fn_order`, rep, transaction),
        select(`SELECT c.id, c.code, c.name, c.kind, c.career_level_id AS "careerLevelId", c.definition, c.indicators,
                       c.required_score AS "requiredScore", c.importance, c.stream, c.program_tier AS "programTier", c.stage,
                       c.retired_at IS NOT NULL AS retired,
                       COALESCE((SELECT array_agg(m.job_function_id) FROM lna_job_function_competencies m
                                  WHERE m.competency_id = c.id AND m.tenant_id = c.tenant_id), '{}') AS "jobFunctionIds",
                       EXISTS (SELECT 1 FROM lna_assessments a WHERE a.competency_id = c.id AND a.tenant_id = c.tenant_id) AS assessed
                  FROM lna_competencies c WHERE c.tenant_id = :tenantId AND c.job_role_id = :roleId`, rep, transaction),
      ]);
      return { jobRole: { ...role, levels }, jobFunctions, competencies, modules };
    },

    /**
     * fn(transaction) di satu transaksi terkelola dengan kunci paket per tenant (modul unik per tenant, jadi dua paket
     * untuk jabatan berbeda pun tidak boleh berjalan bersamaan). Galat apa pun -> rollback seluruh paket.
     */
    async withPackageLock(tenantId, fn) {
      return sequelize.transaction(async (transaction) => {
        await sequelize.query("SELECT pg_advisory_xact_lock(hashtextextended('dacum:' || :tenantId, 0))", { replacements: { tenantId }, transaction });
        return fn(transaction);
      });
    },

    /** Status batch dibaca ulang dengan kunci baris (dua klik Simpan bersamaan -> yang kedua melihat 'committed'). */
    async lockBatch(tenantId, id, transaction) {
      const [row] = await select('SELECT status FROM import_batches WHERE tenant_id = :tenantId AND id = :id FOR UPDATE', { tenantId, id }, transaction);
      return row ? row.status : null;
    },
  };
  return { dacum };
}

module.exports = { createDacumStores };
