'use strict';
// Prioritas Training Needs (Pareto) menurut BT-30: besar meleset x jumlah orang x kepentingan kompetensi, lebih tinggi
// untuk kompetensi inti (CCA-B14). Satu-satunya tempat rumusnya: dipakai Training Needs, dashboard, dan Learning
// Intervention. Spek: docs/designs/rv-3-19-prioritas-pelatihan.md bagian 3.
const { DEFAULTS } = require('../../core/settings');
const { evaluate } = require('./performance');

// Jarak yang tidak bisa diukur (tanpa target atau realisasi, target ya/tidak, target 0) = satu level di skala asesmen
// 0-4. [⏳ DITERIMA]
const UNMEASURED_MISS = 0.25;
// Temuan tanpa kompetensi tidak punya kepentingan: nilai tengah skala 1-5, sama dengan bawaan kolomnya di DB
const NEUTRAL_IMPORTANCE = 3;

/**
 * findings: baris temuan training dari stores.tna.listFindings. Satu kebutuhan = satu competencyId (tanpa kompetensi:
 * satu judul). Library mengelompokkan per nama: baris stores.li.listTrainingGaps diberi competencyId = competencyKey.
 * formula: settings.tna.pareto; komponen yang dimatikan bernilai 1 untuk semua temuan.
 * Skor kebutuhan = jumlah bobot semua orang; tiap orang menyumbang bobot temuannya yang terbesar.
 * Return [{ key, label, competencyId, people, avgMiss, score, share, cumulativeShare }] urut skor menurun.
 */
function rankFindings(findings, formula) {
  const { useMiss, useImportance, coreMultiplier } = { ...DEFAULTS.tna.pareto, ...formula };
  const needs = new Map();
  for (const f of findings) {
    const key = f.competencyId || `t:${String(f.title).toLowerCase()}`;
    if (!needs.has(key)) needs.set(key, { key, label: f.competencyName || f.title, competencyId: f.competencyId || null, byPerson: new Map(), misses: [] });
    const need = needs.get(key);
    const miss = f.target == null || f.actual == null ? null : evaluate(f).missRatio;
    if (miss != null) need.misses.push(miss);
    const weight = (useMiss ? miss ?? UNMEASURED_MISS : 1)
      * (useImportance ? f.importance ?? NEUTRAL_IMPORTANCE : 1)
      * (f.competencyKind === 'core' ? coreMultiplier : 1);
    need.byPerson.set(f.userId, Math.max(weight, need.byPerson.get(f.userId) ?? 0));
  }
  const rows = [...needs.values()].map(({ key, label, competencyId, byPerson, misses }) => ({
    key,
    label,
    competencyId,
    people: byPerson.size,
    avgMiss: misses.length ? round(sum(misses) / misses.length) : 0,
    score: round(sum([...byPerson.values()]), 6), // sisa pecahan komputer bukan selisih skor
  })).sort((a, b) => b.score - a.score || b.people - a.people || a.label.localeCompare(b.label, 'id') || a.key.localeCompare(b.key));
  const total = sum(rows.map((r) => r.score));
  let cum = 0;
  return rows.map((r) => {
    cum += r.score;
    // Total 0 = aturan KPI-nya dilonggarkan sampai semua target tertaut tercapai. Kumulatif 1: hanya baris pertama ditandai
    return { ...r, score: round(r.score), share: total ? round(r.score / total) : 0, cumulativeShare: total ? round(cum / total) : 1 };
  });
}

const sum = (values) => values.reduce((a, b) => a + b, 0);
const round = (n, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;

module.exports = { rankFindings };
