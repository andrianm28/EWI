'use strict';
// RV-3.17 (docs/designs/rv-3-17-koreksi-data.md bagian 7.1): koreksi dan hapus satu hasil asesmen. Pembaca hasil asesmen
// lain tetap di lna-stores.js; baris diubah di tempat, jadi mereka langsung melihat nilai yang benar.
const { QueryTypes } = require('sequelize');

/** Hari asesmen di WIB. Tanpa tanggal asesmen, hasil dihitung dari waktu dibuat (aturan yang sama dengan modules/dna/gap.js). */
const DAY = "(COALESCE(a.assessed_at, a.created_at) AT TIME ZONE 'Asia/Jakarta')::date";

function createAssessmentCorrectionStores(sequelize) {
  const select = (sql, replacements, transaction) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT, transaction });

  const assessmentCorrection = {
    /**
     * Semua orang yang punya hasil asesmen, juga akun nonaktif dan peran apa pun: impor menerima siapa saja di organisasi,
     * jadi hasil yang salah orang bisa ada di mana saja. futureCount = hasil bertanggal lewat dari hari ini di WIB.
     */
    async people(tenantId) {
      return select(`SELECT u.id, u.name, u.employee_id AS "employeeId", jr.name AS "jobRoleName", u.status = 'disabled' AS disabled,
                            count(*)::int AS count, count(*) FILTER (WHERE ${DAY} > (now() AT TIME ZONE 'Asia/Jakarta')::date)::int AS "futureCount"
                       FROM lna_assessments a
                       JOIN users u ON u.id = a.user_id AND u.tenant_id = a.tenant_id
                       LEFT JOIN lna_job_roles jr ON jr.id = u.job_role_id AND jr.tenant_id = u.tenant_id
                      WHERE a.tenant_id = :tenantId GROUP BY u.id, jr.name ORDER BY u.name NULLS LAST, u.email`, { tenantId });
    },
    /** Semua hasil asesmen satu orang beserta kompetensinya (juga yang pensiun), urut dibuat. Teks bukti tidak dibaca. */
    async list(tenantId, userId) {
      return select(`SELECT a.id, a.competency_id AS "competencyId", a.score, a.source, a.assessor, to_char(${DAY}, 'YYYY-MM-DD') AS "assessedOn",
                            a.assessed_at AS "assessedAt", a.created_at AS "createdAt", a.corrected_at AS "correctedAt",
                            c.code, c.name, c.retired_at IS NOT NULL AS retired, jr.name AS "jobRoleName", cl.name AS "careerLevelName"
                       FROM lna_assessments a
                       JOIN lna_competencies c ON c.id = a.competency_id AND c.tenant_id = a.tenant_id
                       LEFT JOIN lna_job_roles jr ON jr.id = c.job_role_id AND jr.tenant_id = c.tenant_id
                       LEFT JOIN lna_career_levels cl ON cl.id = c.career_level_id AND cl.tenant_id = c.tenant_id
                      WHERE a.tenant_id = :tenantId AND a.user_id = :userId ORDER BY a.created_at, a.id`, { tenantId, userId });
    },
    /**
     * Kunci satu hasil asesmen, lalu jalankan fn(row, { update, remove, transaction }) di transaksi yang sama. row null
     * bila tidak ada di organisasi ini. Galat dari fn, termasuk audit yang gagal, membatalkan semuanya.
     */
    async withAssessment(tenantId, id, fn) {
      return sequelize.transaction(async (transaction) => {
        const [row] = await select(`SELECT a.id, a.user_id AS "userId", a.competency_id AS "competencyId", a.score, a.source,
                                           a.import_batch_id AS "importBatchId", to_char(${DAY}, 'YYYY-MM-DD') AS "assessedOn"
                                      FROM lna_assessments a WHERE a.tenant_id = :tenantId AND a.id = :id FOR UPDATE`, { tenantId, id }, transaction);
        const write = (sql, replacements = {}) => sequelize.query(`${sql} WHERE tenant_id = :tenantId AND id = :id`, { replacements: { tenantId, id, ...replacements }, transaction });
        return fn(row || null, {
          transaction,
          /** assessedAt null = waktu asesmen tidak disentuh (jam selesai wawancara AI tetap). */
          update: ({ score, assessedAt }) => write(
            'UPDATE lna_assessments SET score = :score, assessed_at = COALESCE(CAST(:assessedAt AS timestamptz), assessed_at), corrected_at = now()', { score, assessedAt }),
          remove: () => write('DELETE FROM lna_assessments'),
        });
      });
    },
  };
  return { assessmentCorrection };
}

module.exports = { createAssessmentCorrectionStores };
