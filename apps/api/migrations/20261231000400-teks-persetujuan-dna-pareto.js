'use strict';
// Teks persetujuan awal untuk wawancara kompetensi Pareto (jenis dna-pareto), dipasang seperti delapan teks awal di
// 20261225010410-consent-text-drafts.js supaya wawancaranya tidak tertutup setelah deploy.
// Spek: docs/designs/pareto-wawancara-kompetensi.md bagian 5 dan docs/designs/rv-1-4-pr2-layar-persetujuan.md bagian 3.6.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const S = process.env.DB_SCHEMA || 'ewi';
const FILE = path.join(__dirname, '20261231000400-teks-persetujuan-dna-pareto', 'dna-pareto-v1.json');
const KIND = 'dna-pareto';

// jq -cjS '{kind, text}' <berkas> | sha256sum. Perbaikan teks dipasang sebagai versi baru, bukan dengan mengubah berkasnya.
const DRAFT_HASH = 'c12d01a737f9bb2ae7cd34bbc4c6514069ba96ad0344fffb83fea36e5c5a90df';

/** Salinan beku dari core/consent-texts/document.js, supaya migrasi ini tidak ikut berubah bersama kode aplikasi. */
function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

module.exports = {
  DRAFT_HASH,
  async up(qi) {
    const document = canonicalJson({ kind: KIND, text: JSON.parse(fs.readFileSync(FILE, 'utf8')).text });
    if (crypto.createHash('sha256').update(document, 'utf8').digest('hex') !== DRAFT_HASH) {
      throw new Error('Isi dna-pareto-v1.json tidak sama dengan yang dirilis. Kembalikan berkasnya; perbaikan teks dipasang sebagai versi baru (docs/ewi/teks-persetujuan.md).');
    }
    await qi.sequelize.query(
      `INSERT INTO "${S}".consent_texts (kind, sequence, document, hash, legal_status) VALUES ($1, 1, $2, $3, 'draft')`, { bind: [KIND, document, DRAFT_HASH] });
  },
  // Versi lain dan persetujuan yang menunjuk versi 1 diperiksa lebih dulu oleh src/db/undo-guard.js
  async down(qi) {
    await qi.sequelize.transaction(async (transaction) => {
      await qi.sequelize.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await qi.sequelize.query(`DELETE FROM "${S}".consent_texts WHERE kind = $1 AND sequence = 1 AND hash = $2`, { bind: [KIND, DRAFT_HASH], transaction });
    });
  },
};
