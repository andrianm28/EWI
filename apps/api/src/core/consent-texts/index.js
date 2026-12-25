'use strict';
// RV-1.4: katalog teks persetujuan. Versi hanya bisa ditambah; yang berlaku adalah versi terbaru jenisnya, dengan kalimat
// lokasi AI yang cocok dengan pengaturan server ini. Spek: docs/designs/rv-1-4-persetujuan.md (3.3 Aturan bisnis, 3.6 Modul).
const { KINDS, prepare, textsOf, versionOf, parseCode } = require('./document');

/** Di mana tiap saluran memproses AI di server ini; null = salurannya mati. Bentuknya sama dengan `scopes` di dokumen. */
const serverScopesOf = ({ ai, voice }) => ({ text: ai.processing, voice: voice.provider === 'none' ? null : voice.locations.join(',') });

function createConsentTextCatalog({ store, serverScopes, server }) {
  const scopeFor = (kind) => serverScopes[KINDS[kind].channel];
  /** Teks satu versi yang cocok dengan server ini, atau null. */
  const matching = (row) => (row && textsOf(row).find((t) => t.scopes.includes(scopeFor(row.kind)))) || null;
  const describe = ({ kind, sequence, legalStatus, legalReference, hash, publishedAt = null, ...row }) => ({
    version: versionOf({ kind, sequence }), kind, sequence, legalStatus, legalReference, hash, publishedAt,
    texts: textsOf({ kind, sequence, ...row }).map(({ code, scopes, textHash }) => ({ code, scopes, textHash })),
  });

  return {
    async publish(_actor, input, { dryRun = false } = {}) {
      const doc = prepare(input);
      const row = dryRun ? doc : await store.insert(doc);
      return { ...describe(row), created: !dryRun, currentCode: matching(doc)?.code ?? null, ...(dryRun && { dryRun }) };
    },

    /** Teks yang dibaca karyawan, lewat kodenya; null bila kodenya tidak dikenal. */
    async get(code) {
      const parsed = parseCode(code);
      const row = parsed && await store.find(parsed.kind, parsed.sequence);
      const found = row && textsOf(row)[parsed.n - 1];
      if (!found) return null;
      const { kind, blocks, statement, textHash } = found;
      return { code, kind, blocks, statement, textHash };
    },

    /** Isi katalog dan apa yang berlaku di server ini. */
    async overview() {
      const rows = await store.list();
      const kinds = Object.entries(KINDS).map(([kind, { channel }]) => {
        const newest = rows.find((r) => r.kind === kind);
        const currentCode = matching(newest)?.code ?? null;
        const status = !scopeFor(kind) ? 'channel_off' : !newest ? 'no_version' : currentCode ? 'active' : 'no_matching_location';
        return { kind, channel, status, currentCode };
      });
      return { server, serverScopes, kinds, versions: rows.map(describe) };
    },
  };
}

module.exports = { createConsentTextCatalog, serverScopesOf };
