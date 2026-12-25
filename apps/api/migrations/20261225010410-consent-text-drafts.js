'use strict';
// RV-1.4 PR 2: teks persetujuan awal untuk semua jenis wawancara, supaya wawancara tidak tertutup setelah deploy.
// Spek: docs/designs/rv-1-4-pr2-layar-persetujuan.md (3.6 Teks awal lewat migrasi data).
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const S = process.env.DB_SCHEMA || 'ewi';
const FOLDER = path.join(__dirname, '20261225010410-consent-text-drafts');

// jq -cjS '{kind, text}' <berkas> | sha256sum. Perbaikan teks dipasang sebagai versi baru, bukan dengan mengubah berkasnya.
const DRAFT_HASHES = Object.freeze({
  tna: '7634bd0570b81179eebdbcb2c28092c15fc065e169f15028e8588832818efd5c',
  'tna-dampak': 'f33e6c373cf50f23fbf115af87945f65d3f0f8184cd63b1f1cfaead1095e379c',
  'tna-suara': '16fb50ac8269cbf0f23f5ee10d2b741da0feadcb42eeaa870a3261b0cff3b225',
  'cca-pimpinan': '12fd05c47b7da3686fb9555978daf24d26b83df5976dab7ff6441147c7253404',
  'cca-karyawan': '79960d4b6f88c1e5131ac3105ac7802801f9f683ef9bf34152d708c6477776d5',
  'dna-validasi': '6aea74a6d82eb32f1ae401d5364960017bbaf1f737522fddb9fe98c6439ccd74',
  'dna-posisi': 'd718fab926a050cc229a95b904c2dc0c528806bc8260b683c79784f8b3889d63',
  lim: 'aca5636425465f4b482a0673d6ae538b7e3b83577a5927a2c6bcb8fd9a1a354f',
});

/** Salinan beku dari core/consent-texts/document.js, supaya migrasi ini tidak ikut berubah bersama kode aplikasi. */
function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

function readDraft([kind, hash]) {
  const { text } = JSON.parse(fs.readFileSync(path.join(FOLDER, `${kind}-v1.json`), 'utf8'));
  const document = canonicalJson({ kind, text });
  if (crypto.createHash('sha256').update(document, 'utf8').digest('hex') !== hash) {
    throw new Error(`Isi ${kind}-v1.json tidak sama dengan yang dirilis. Kembalikan berkasnya; perbaikan teks dipasang sebagai versi baru (docs/ewi/teks-persetujuan.md).`);
  }
  return [kind, document, hash];
}

module.exports = {
  DRAFT_HASHES,
  async up(qi) {
    const drafts = Object.entries(DRAFT_HASHES).map(readDraft);
    await qi.sequelize.transaction(async (transaction) => {
      for (const bind of drafts) {
        await qi.sequelize.query(
          `INSERT INTO "${S}".consent_texts (kind, sequence, document, hash, legal_status) VALUES ($1, 1, $2, $3, 'draft')`, { bind, transaction });
      }
    });
  },
  // Versi lain dan persetujuan yang menunjuk versi 1 diperiksa lebih dulu oleh src/db/undo-guard.js
  async down(qi) {
    await qi.sequelize.transaction(async (transaction) => {
      await qi.sequelize.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      for (const bind of Object.entries(DRAFT_HASHES)) {
        await qi.sequelize.query(`DELETE FROM "${S}".consent_texts WHERE kind = $1 AND sequence = 1 AND hash = $2`, { bind, transaction });
      }
    });
  },
};
