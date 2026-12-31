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

/**
 * Gap % hanya untuk tampilan (status tahap B4 tetap selisih tingkat, Q12/A3): round(100 × max(0, target − skor) / target).
 * Skala 0-4 dengan target 3 hanya memberi 0, 33, 67, atau 100. Tanpa skor: null; target 0: 0.
 */
function gapPercent(score, target) {
  if (score === null || score === undefined) return null;
  if (!target || target <= 0) return 0;
  return Math.round((100 * Math.max(0, target - Number(score))) / target);
}

/**
 * Pareto terpenuhi: daftar tidak kosong dan setiap kompetensinya punya skor terbaru ≥ target.
 * list: [{ competencyId, requiredScore }]; scores: Map competencyId -> skor terbaru.
 */
function paretoMet(list, scores) {
  let metCount = 0; let assessed = 0;
  for (const c of list || []) {
    if (!scores.has(c.competencyId)) continue;
    assessed += 1;
    if (Number(scores.get(c.competencyId)) >= (c.requiredScore ?? 3)) metCount += 1;
  }
  const total = (list || []).length;
  return { met: total > 0 && metCount === total, total, metCount, assessed };
}

module.exports = { MAX_PARETO, ASSIGN_BY, paretoSettings, gapPercent, paretoMet };
