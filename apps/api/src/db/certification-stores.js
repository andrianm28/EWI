'use strict';
// Sertifikat karyawan dan saran kompetensinya (spek docs/designs/sertifikat-kompetensi.md). Setiap query memfilter tenant_id.
const { QueryTypes } = require('sequelize');

const CERT_COLS = `c.id, c.user_id AS "userId", c.title, c.issuer, to_char(c.passed_at, 'YYYY-MM-DD') AS "passedAt",
  to_char(c.expires_at, 'YYYY-MM-DD') AS "expiresAt", c.source, c.file_name AS "fileName", c.file_mime AS "fileMime",
  c.file_size AS "fileSize", c.created_at AS "createdAt", c.updated_at AS "updatedAt"`;
const CLAIM_COLS = `k.id, k.certification_id AS "certificationId", k.user_id AS "userId", k.competency_id AS "competencyId",
  comp.name AS "competencyName", k.reason, k.status, k.supervisor_decision AS "supervisorDecision", k.supervisor_by AS "supervisorBy",
  k.supervisor_at AS "supervisorAt", k.hr_decision AS "hrDecision", k.hr_by AS "hrBy", k.hr_at AS "hrAt", k.reject_note AS "rejectNote",
  k.assessment_id AS "assessmentId", k.created_at AS "createdAt", k.updated_at AS "updatedAt"`;
const CLAIM_FROM = `FROM lna_certification_claims k
  JOIN lna_competencies comp ON comp.id = k.competency_id AND comp.tenant_id = k.tenant_id`;
const CLAIM_ENC = ['reason', 'rejectNote'];

function createCertificationStores(sequelize, { cipher } = {}) {
  if (!cipher) throw new Error('createCertificationStores butuh cipher (R2-3)');
  const select = (sql, replacements = {}, transaction) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT, transaction });
  const open = (tenantId, rows) => cipher.open(tenantId, rows, CLAIM_ENC);

  async function claimsOf(tenantId, certIds, transaction) {
    if (!certIds.length) return [];
    return open(tenantId, await select(`SELECT ${CLAIM_COLS} ${CLAIM_FROM}
      WHERE k.tenant_id = :tenantId AND k.certification_id IN (:certIds) ORDER BY comp.name, k.created_at`, { tenantId, certIds }, transaction));
  }
  const withClaims = async (tenantId, certs, transaction) => {
    const claims = await claimsOf(tenantId, certs.map((c) => c.id), transaction);
    return certs.map((c) => ({ ...c, claims: claims.filter((k) => k.certificationId === c.id) }));
  };

  const certifications = {
    /** Impor 5.4: sertifikat yang sudah ada (untuk menolak baris yang menimpa unggahan karyawan). */
    async importContext(tenantId) {
      return select(`SELECT user_id AS "userId", title, issuer, source FROM lna_certifications WHERE tenant_id = :tenantId`, { tenantId });
    },
    /** Impor 5.4: upsert per (karyawan, judul, penyelenggara) tanpa beda huruf besar/kecil. Unggahan karyawan tidak disentuh. */
    async upsertImported(tenantId, values, { createdBy = null, importBatchId = null } = {}) {
      let created = 0; let updated = 0;
      await sequelize.transaction(async (transaction) => {
        for (const c of values) {
          const [[row]] = await sequelize.query(
            `INSERT INTO lna_certifications (tenant_id, user_id, title, issuer, passed_at, expires_at, source, created_by, import_batch_id)
             SELECT :tenantId, u.id, :title, :issuer, CAST(:passedAt AS date), CAST(:expiresAt AS date), 'import', :createdBy, :importBatchId
               FROM users u WHERE u.tenant_id = :tenantId AND u.id = :userId
             ON CONFLICT (tenant_id, user_id, lower(title), lower(issuer)) DO UPDATE
               SET passed_at = EXCLUDED.passed_at, expires_at = EXCLUDED.expires_at, import_batch_id = EXCLUDED.import_batch_id, updated_at = now()
               WHERE lna_certifications.source = 'import'
             RETURNING (xmax = 0) AS inserted`,
            { replacements: { tenantId, ...c, expiresAt: c.expiresAt || null, createdBy, importBatchId }, transaction });
          if (!row) continue;
          if (row.inserted) created += 1; else updated += 1;
        }
      });
      return { created, updated };
    },
    /** Ekspor data karyawan: metadata, saran, dan keputusan; tanpa kunci atau isi berkas. */
    async exportFor(tenantId, userId) {
      const certs = await select(`SELECT ${CERT_COLS} FROM lna_certifications c WHERE c.tenant_id = :tenantId AND c.user_id = :userId
                                   ORDER BY c.passed_at DESC, c.title`, { tenantId, userId });
      return withClaims(tenantId, certs);
    },
  };

  return { certifications };
}

module.exports = { createCertificationStores };
