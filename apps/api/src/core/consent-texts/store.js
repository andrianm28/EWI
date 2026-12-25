'use strict';
// RV-1.4: tabel consent_texts. Data platform, satu katalog untuk semua organisasi: kueri di sini tidak memfilter tenant_id (ADR 0006).
const { QueryTypes } = require('sequelize');

const COLUMNS = 'kind, sequence, document, hash, legal_status AS "legalStatus", legal_reference AS "legalReference", published_at AS "publishedAt"';

function createConsentTextStore(db) {
  const rows = (sql, bind = [], transaction = undefined) => db.query(sql, { bind, transaction, type: QueryTypes.SELECT });
  const first = async (...args) => (await rows(...args))[0] || null;
  return {
    /** Semua versi; terbaru lebih dulu di tiap jenis. */
    list: () => rows(`SELECT ${COLUMNS} FROM consent_texts ORDER BY kind, sequence DESC`),
    newest: (kind, { transaction } = {}) => first(`SELECT ${COLUMNS} FROM consent_texts WHERE kind = $1 ORDER BY sequence DESC LIMIT 1`, [kind], transaction),
    find: (kind, sequence, { transaction } = {}) => first(`SELECT ${COLUMNS} FROM consent_texts WHERE kind = $1 AND sequence = $2`, [kind, sequence], transaction),
    lock: (kind, { transaction }) => rows(`SELECT pg_advisory_xact_lock(hashtext('consent_texts:' || $1))`, [kind], transaction),
    transaction: (fn) => db.transaction(fn),
    insert: (row, { transaction } = {}) => first(
      `INSERT INTO consent_texts (kind, sequence, document, hash, legal_status, legal_reference) VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${COLUMNS}`,
      [row.kind, row.sequence, row.document, row.hash, row.legalStatus, row.legalReference], transaction),
  };
}

module.exports = { createConsentTextStore };
