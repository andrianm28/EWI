#!/usr/bin/env node
'use strict';
// PK-14: jalankan sekali semua job analisis wawancara yang antre, tertinggal, atau gagal dan masih boleh diulang.
// Server API sudah menyapu tiap menit; skrip ini untuk pemulihan manual atau dipanggil timer bila diperlukan.
//   node apps/api/scripts/run-analysis.js [--limit 50]
require('dotenv').config();
const { loadConfig } = require('../src/config/env');
const { createDb } = require('../src/db');
const { createStores } = require('../src/db/stores');
const { createAiProvider } = require('../src/ai');
const { createConsentTextCatalog, serverScopesOf } = require('../src/core/consent-texts');
const { createAnalysisRunner } = require('../src/modules/interviews/analysis');
const { createFlagService } = require('../src/core/flags');

/** Aturannya sama dengan di server API. Katalognya hanya dibaca: lokasi AI yang disetujui karyawan diperiksa sebelum AI dipanggil. */
const buildRunner = ({ config, stores, ai }) => createAnalysisRunner({
  stores, ai, aiConfig: config.ai, flags: createFlagService(stores.flags),
  consentTexts: createConsentTextCatalog({ store: stores.consentTexts, serverScopes: serverScopesOf(config) }),
});

async function main() {
  const args = process.argv.slice(2);
  const limit = args.includes('--limit') ? Number(args[args.indexOf('--limit') + 1]) : 50;
  const config = loadConfig();
  const db = createDb(config);
  try {
    const ai = createAiProvider(config.ai);
    await ai.verify();
    const runner = buildRunner({ config, stores: createStores(db, { encryption: config.encryption }), ai });
    const ran = await runner.sweep({ limit });
    console.log(`Job analisis dijalankan: ${ran}`);
  } finally {
    await db.close();
  }
}

// RV-1.12: galat AI membawa rincian operator di hint (pesan untuk pengguna sengaja umum)
if (require.main === module) main().catch((e) => { console.error(e.hint ? `${e.code}: ${e.hint}` : e.message); process.exit(1); });

module.exports = { buildRunner };
