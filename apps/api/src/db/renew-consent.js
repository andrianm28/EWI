'use strict';
// RV-1.4 PR 3: setuju ulang di tabel sesi wawancara. Spek: docs/designs/rv-1-4-pr3-setuju-ulang.md bagian 3.4.

/**
 * Mengganti kode teks yang disetujui dan waktunya, hanya bila status dan kodenya masih seperti yang dibaca. Return false bila
 * tidak ada baris yang berubah. `beforeCommit(transaction)` berjalan di transaksi yang sama: bila gagal, kodenya tidak berganti.
 * `also` dan `onlyIf`: kolom lain yang ikut diisi, dan syarat tambahan, menurut tabelnya.
 */
function createRenewConsent(sequelize, table, { also = '', onlyIf = '' } = {}) {
  return (tenantId, id, { from, to, status }, { beforeCommit }) => sequelize.transaction(async (transaction) => {
    const [rows] = await sequelize.query(
      `UPDATE ${table} SET consent_version = :to, consent_at = now()${also && `, ${also}`}
        WHERE tenant_id = :tenantId AND id = :id AND status = :status AND consent_version IS NOT DISTINCT FROM :from${onlyIf && ` AND ${onlyIf}`}
        RETURNING id`, { replacements: { tenantId, id, status, from: from ?? null, to }, transaction });
    if (!rows.length) return false;
    await beforeCommit(transaction);
    return true;
  });
}

module.exports = { createRenewConsent };
