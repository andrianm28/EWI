'use strict';
// Wawancara ukur dampak Improvement Needs (spek mom-uat-final 11.2): sesi TNA ulang untuk gap yang sama, ditandai
// akhiran label "(ukur dampak)". Satu sumber untuk penanda itu: INA memberi label, wawancara dan Hasil saya membacanya.
const IMPACT_SUFFIX = ' (ukur dampak)';
const SUFFIX_RE = / \(ukur dampak\)$/;

const isImpactLabel = (label) => typeof label === 'string' && SUFFIX_RE.test(label);
const baseLabel = (label) => String(label || '').replace(SUFFIX_RE, '');
/** Label sesi ukur dampak dari label gap asal (maks. 255 karakter, akhiran tidak berlipat). */
const impactLabel = (label) => `${(baseLabel(label) || 'Gap').slice(0, 255 - IMPACT_SUFFIX.length)}${IMPACT_SUFFIX}`;

module.exports = { IMPACT_SUFFIX, isImpactLabel, baseLabel, impactLabel };
