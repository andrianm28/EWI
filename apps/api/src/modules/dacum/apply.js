'use strict';
// PK-U3 Paket DACUM (docs/designs/pk-u3-paket-dacum.md bagian 5 dan 6.3): jalankan rencana planPackage lewat store
// DNA/LI di dalam satu transaksi pemanggil. Tidak pernah menghapus data.

const lower = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * plan + snap dari planPackage/snapshot yang dihitung di transaksi yang sama.
 * Return { jobRoleId, competencyIds: Map(kode huruf kecil -> id) }.
 */
async function applyPlan({ stores, tenantId, plan, snap, transaction, batchId }) {
  const tx = { transaction };
  const { dna, li } = stores;

  // Jabatan dan jenjang (jenjang baru selalu di atas jenjang tertinggi; urutan sudah dihitung planPackage)
  const jobRoleId = plan.jobRole.id || (await dna.createJobRole(tenantId, { ...plan.jobRole.create, levels: [] }, tx)).id;
  const levelIds = new Map(((snap.jobRole && snap.jobRole.levels) || []).map((l) => [lower(l.name), l.id]));
  if (plan.levels.add.length) {
    for (const l of await dna.appendLevels(tenantId, jobRoleId, plan.levels.add, tx)) levelIds.set(lower(l.name), l.id);
  }
  for (const t of plan.levels.tier) await dna.setLevelTier(tenantId, t.id, t.programTier, tx);

  // Job function
  const fnIds = new Map(snap.jobFunctions.map((f) => [f.order, f.id]));
  for (const f of plan.jobFunctions.rename) await dna.renameJobFunction(tenantId, f.id, f.name, tx);
  for (const f of plan.jobFunctions.create) {
    fnIds.set(f.order, (await dna.createJobFunction(tenantId, { jobRoleId, name: f.name, order: f.order }, tx)).id);
  }
  const fnIdsOf = (orders) => orders.map((n) => fnIds.get(n));

  // Kompetensi: sumber 'dacum' untuk yang baru; yang berubah direset pengesahannya oleh updateCompetency (A7)
  const competencyIds = new Map(snap.competencies.filter((c) => c.code).map((c) => [lower(c.code), c.id]));
  for (const c of plan.competencies.create) {
    const row = await dna.createCompetency(tenantId, {
      jobRoleId, careerLevelId: c.careerLevelRef ? levelIds.get(c.careerLevelRef) : null, kind: c.kind, name: c.name,
      definition: c.definition, indicators: c.indicators, source: 'dacum', requiredScore: c.requiredScore, importance: c.importance,
      code: c.code, stream: c.stream, programTier: c.programTier, stage: c.stage,
    }, tx);
    competencyIds.set(lower(c.code), row.id);
    if (c.jobFunctions) await dna.setCompetencyJobFunctions(tenantId, row.id, fnIdsOf(c.jobFunctions), tx);
  }
  for (const u of plan.competencies.update) {
    if (Object.keys(u.patch).length) {
      const row = await dna.updateCompetency(tenantId, u.id, u.patch, tx);
      if (row && row.code) competencyIds.set(lower(row.code), row.id);
    }
    if (u.jobFunctions) await dna.setCompetencyJobFunctions(tenantId, u.id, fnIdsOf(u.jobFunctions), tx);
  }

  // Modul LI: tautan ke jabatan ini dan kompetensinya ditambah; tautan ke jabatan lain dipertahankan
  if (plan.modules.length) {
    await li.upsertModules(tenantId, plan.modules.map((m) => {
      const competencyId = m.competencyCode ? competencyIds.get(lower(m.competencyCode)) : null;
      return { ...m, jobRoleIds: [jobRoleId], competencyIds: competencyId ? [competencyId] : [] };
    }), { batchId, transaction, additiveLinks: true });
  }
  return { jobRoleId, competencyIds };
}

module.exports = { applyPlan };
