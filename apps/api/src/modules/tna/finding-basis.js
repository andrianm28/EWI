'use strict';
// UAT 11 (MoM 23 Des 4.5): dasar temuan AI untuk layar tinjauan. Kesimpulan konkret, rujukan ke model kompetensi,
// alasan keyakinan, dan tanda di bawah batas keyakinan tenant (tna.confidenceMin).
// Spek: docs/designs/uat11-kesimpulan-rujukan-keyakinan.md

const RAW_FIELDS = ['conclusion', 'confidenceReason', 'references'];
// PK-14: keyakinan dibagi dua bila dua penilaian AI berbeda; kalimat ini menjelaskan angka yang tampak rendah
const COMBINED_NOTE = 'Dua penilaian AI berbeda, jadi keyakinan dibagi dua.';

const omitRaw = (item) => Object.fromEntries(Object.entries(item).filter(([k]) => !RAW_FIELDS.includes(k)));

/** Keyakinan di bawah batas tenant; keyakinan kosong dihitung di bawah. Batas 0 = tanpa tanda. */
const isBelowConfidenceMin = (item, confidenceMin) => confidenceMin > 0 && (item.confidence == null || item.confidence < confidenceMin);

/** Dasar satu temuan (antrean HR, tinjauan, dan ringkasan karyawan). */
function basisOf(item, { withReason = true } = {}) {
  const references = Array.isArray(item.references) ? item.references : [];
  return {
    conclusion: item.conclusion || null,
    references,
    noModelBasis: item.category === 'training' && references.length === 0,
    confidenceReason: withReason ? item.confidenceReason || null : null,
    combinedNote: item.scoringAgreement === false ? COMBINED_NOTE : null,
  };
}

/**
 * Bentuk dasar temuan satu butir tinjauan.
 * - enabled: flag tna.finding_basis. Mati = isian dasar dibuang (tampilan lama).
 * - confidenceMin: setting tenant 0..1; 0 = tanpa tanda. Keyakinan kosong dihitung di bawah batas.
 * - withReason: false untuk layar per gap/per karyawan (alasan keyakinan bisa mengutip jawaban karyawan, PO-6 A).
 */
function withBasis(item, { enabled, confidenceMin, withReason = true }) {
  const out = omitRaw(item);
  if (!enabled) return out;
  out.basis = basisOf(item, { withReason });
  out.confidenceMin = confidenceMin;
  out.belowConfidenceMin = isBelowConfidenceMin(item, confidenceMin);
  return out;
}

module.exports = { withBasis, basisOf, isBelowConfidenceMin, COMBINED_NOTE };
