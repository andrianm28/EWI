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
  tna: 'ca1a3abeb935a4c1605ce83d0779c1b0b28866660334865956973db1dbd8727c',
  'tna-dampak': '3a90a330ac2f73b9752787d3cfd3d570caed6edad386f40081fd6c2181053dac',
  'tna-suara': '9a15a3163ede50268209b136c9a54a712546c2dcf9bdee6f6ad0586a9c81bb49',
  'cca-pimpinan': '8b86b8bd1a824becb1c521dd2c68df293163e67c139c366a8860f2eb568aa131',
  'cca-karyawan': '79960d4b6f88c1e5131ac3105ac7802801f9f683ef9bf34152d708c6477776d5',
  'dna-validasi': '59d6415f59793ba7aeda45e6ed14fc17420020b23262743225d582b02beed158',
  'dna-posisi': '752a319317764bbbbfa9db0537a75d07c6cf424ec62156cd2d261b2808bf8af1',
  lim: '2a391e8c41dbafe81c40a534157616be440126cb53d3fb622214e143f8a7b62b',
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
