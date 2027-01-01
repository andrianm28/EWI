'use strict';
// PK-U5 (keputusan D3): saran kategori dan tindakan untuk tindakan perbaikan yang menunggu persetujuan HR.
// Bila penyedia AI punya `suggestImprovement`, itu yang dipakai; bila tidak ada, gagal, atau jawabannya tidak sah,
// dipakai saran aturan (ruleSuggestion). Spek: docs/designs/pk-u5-alur-improvement-needs.md bagian 9.
//
// Kontrak penyedia: suggestImprovement({ title, competencyName }) -> { category, subLabel, action, reason, usage }
const { CATEGORIES, ruleSuggestion } = require('./domain');
const { SUGGEST_MAX_ACTION } = require('../../ai/prompts');

const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

function createSuggestionAi(ai) {
  const hasProvider = Boolean(ai && typeof ai.suggestImprovement === 'function');
  return {
    /** -> { category, subLabel, action, reason, source: 'ai'|'aturan', usage?, aiError? } (aiError: untuk dicatat pemanggil, RV-1.12) */
    async suggest({ title, competencyName = null }) {
      let usage; let aiError;
      if (hasProvider) {
        try {
          const out = await ai.suggestImprovement({ title, competencyName });
          usage = out && out.usage;
          const category = out && out.category;
          const subLabel = category === 'lainnya' ? clip(out.subLabel, 64) : '';
          const action = clip(out && out.action, SUGGEST_MAX_ACTION);
          const reason = clip(out && out.reason, 200);
          if (CATEGORIES.includes(category) && action && reason && (category !== 'lainnya' || subLabel)) {
            return { category, subLabel: subLabel || null, action, reason, source: 'ai', usage };
          }
        } catch (e) { usage = e && e.usage; aiError = e; }
      }
      return { ...ruleSuggestion(title), ...(usage ? { usage } : {}), ...(aiError ? { aiError } : {}) };
    },
  };
}

module.exports = { createSuggestionAi };
