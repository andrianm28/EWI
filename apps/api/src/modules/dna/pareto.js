'use strict';
// Kompetensi Pareto: aturan murni (spek docs/designs/pareto-wawancara-kompetensi.md §3, §5).

/** Daftar Pareto paling banyak sepuluh kompetensi (PE-14: sepuluh modul). Sama dengan CHECK pareto_rank 1-10. */
const MAX_PARETO = 10;

const ASSIGN_BY = Object.freeze(['hr_or_leader', 'leader_after_validation']);

/** Setelan Pareto tenant dari settings.dna; nilai tidak dikenal jatuh ke bawaan 'hr_or_leader'. */
function paretoSettings(dna) {
  const raw = (dna && dna.pareto) || {};
  return { assignBy: ASSIGN_BY.includes(raw.assignBy) ? raw.assignBy : 'hr_or_leader' };
}

module.exports = { MAX_PARETO, ASSIGN_BY, paretoSettings };
