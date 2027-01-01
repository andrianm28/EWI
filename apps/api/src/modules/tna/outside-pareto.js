'use strict';
// Kompetensi Pareto §6.5 (MoM UAT 23 Des action item 3): temuan training yang kompetensinya kosong atau bukan kompetensi
// Pareto jabatan karyawan disimpan sebagai masukan tanpa modul. Hanya berlaku bila flag dna.pareto menyala.
const { FLAGS } = require('../../core/flags');
const { HttpError } = require('../../core/errors');

const outsideParetoError = () => new HttpError(409, 'OUTSIDE_PARETO', 'Temuan ini di luar daftar Pareto dan disimpan tanpa modul.');

function createOutsidePareto({ stores, flags }) {
  const on = (tenantId) => flags.isEnabled(tenantId, FLAGS.DNA_PARETO);
  /** true bila temuan (userId, competencyId) di luar Pareto. Flag mati atau jabatan tanpa daftar Pareto: false. */
  async function isOutside(tenantId, { userId, competencyId }) {
    if (!(await on(tenantId))) return false;
    // jabatan tanpa daftar Pareto (belum diatur HR): aturan lama, temuan tidak diblokir
    if (!userId || !(await stores.dna.hasParetoListFor(tenantId, userId))) return false;
    if (!competencyId) return true;
    return !(await stores.dna.isParetoCompetencyFor(tenantId, userId, competencyId));
  }
  /** Tolak 409 OUTSIDE_PARETO bila temuan findingId di luar Pareto. Rencana tanpa temuan (mis. rencana Pareto) lolos. */
  async function assertFinding(tenantId, findingId) {
    if (!findingId || !(await on(tenantId))) return;
    const f = await stores.tna.getFinding(tenantId, findingId);
    if (f && await isOutside(tenantId, f)) throw outsideParetoError();
  }
  /** Map findingId -> boolean untuk daftar temuan; null bila flag mati. */
  async function markAll(tenantId, findings) {
    if (!(await on(tenantId))) return null;
    const out = new Map();
    for (const f of findings) out.set(f.findingId || f.id, await isOutside(tenantId, f));
    return out;
  }
  return { isOutside, assertFinding, markAll, enabled: on };
}

module.exports = { createOutsidePareto, outsideParetoError };
