'use strict';
// Sertifikat karyawan dan saran kompetensinya (spek docs/designs/sertifikat-kompetensi.md). Setiap query memfilter tenant_id.
const { QueryTypes } = require('sequelize');

const CERT_COLS = `c.id, c.user_id AS "userId", c.title, c.issuer, to_char(c.passed_at, 'YYYY-MM-DD') AS "passedAt",
  to_char(c.expires_at, 'YYYY-MM-DD') AS "expiresAt", c.source, c.file_name AS "fileName", c.file_mime AS "fileMime",
  c.file_size AS "fileSize", c.suggested_at AS "suggestedAt", c.created_at AS "createdAt", c.updated_at AS "updatedAt"`;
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
  const one = async (sql, replacements, transaction) => (await select(sql, replacements, transaction))[0] || null;
  const run = (sql, replacements, transaction) => sequelize.query(sql, { replacements, transaction });
  const enc = (tenantId, v) => (v == null ? null : cipher.encrypt(tenantId, v));

  /** Sertifikat terkunci (FOR UPDATE) beserta kunci berkasnya; hanya untuk dipakai di dalam store. */
  const lockCert = (tenantId, id, transaction) => one(`SELECT ${CERT_COLS}, c.file_key AS "fileKey" FROM lna_certifications c
    WHERE c.tenant_id = :tenantId AND c.id = :id FOR UPDATE`, { tenantId, id }, transaction);
  /**
   * Saran terkunci. Urutan kunci sama dengan remove/replaceSuggestions (sertifikat dulu, lalu saran) supaya tidak deadlock.
   */
  const lockClaim = async (tenantId, id, transaction) => {
    const ref = await one('SELECT certification_id AS "certId" FROM lna_certification_claims WHERE tenant_id = :tenantId AND id = :id', { tenantId, id }, transaction);
    if (!ref || !(await lockCert(tenantId, ref.certId, transaction))) return null;
    const row = await one(`SELECT ${CLAIM_COLS}, c.title AS "certificationTitle", c.issuer AS "certificationIssuer",
        to_char(c.expires_at, 'YYYY-MM-DD') AS "expiresAt", u.supervisor_id AS "currentSupervisorId", comp.required_score AS "requiredScore"
      ${CLAIM_FROM}
      JOIN lna_certifications c ON c.id = k.certification_id AND c.tenant_id = k.tenant_id
      JOIN users u ON u.id = k.user_id AND u.tenant_id = k.tenant_id
      WHERE k.tenant_id = :tenantId AND k.id = :id FOR UPDATE OF k`, { tenantId, id }, transaction);
    return row ? (await open(tenantId, [row]))[0] : null;
  };

  /**
   * Efek persetujuan (spek 8.3): skor = skor minimal kompetensi, kecuali skor terbaru sudah memenuhi.
   * Urutan "terbaru" sama dengan dna/gap.js (tanggal asesmen, lalu waktu dibuat).
   */
  async function grantAssessment(tenantId, claim, transaction) {
    const required = claim.requiredScore ?? 3;
    const latest = await one(`SELECT score FROM lna_assessments WHERE tenant_id = :tenantId AND user_id = :userId AND competency_id = :competencyId
      ORDER BY COALESCE(assessed_at, created_at) DESC, created_at DESC, id DESC LIMIT 1`, { tenantId, userId: claim.userId, competencyId: claim.competencyId }, transaction);
    if (latest && Number(latest.score) >= required) return null;
    const evidence = await enc(tenantId, `Sertifikat: ${claim.certificationTitle} (${claim.certificationIssuer})`);
    const row = await one(`INSERT INTO lna_assessments (tenant_id, user_id, competency_id, score, confidence, evidence, source, assessed_at)
      VALUES (:tenantId, :userId, :competencyId, :required, 1, :evidence, 'certification', now()) RETURNING id`,
    { tenantId, userId: claim.userId, competencyId: claim.competencyId, required, evidence }, transaction);
    return row.id;
  }
  const dropAssessment = (tenantId, assessmentId, transaction) => (assessmentId
    ? run(`DELETE FROM lna_assessments WHERE tenant_id = :tenantId AND id = :assessmentId AND source = 'certification'`, { tenantId, assessmentId }, transaction)
    : null);
  /**
   * Sesudah skor sertifikat dihapus: saran lain yang masih disetujui untuk kompetensi yang sama (tanpa skor sendiri karena
   * skor sudah terpenuhi saat disetujui) diberi skor, supaya kompetensinya tidak kembali menjadi gap diam-diam.
   */
  async function regrantOthers(tenantId, { userId, competencyId, exceptCertId }, transaction) {
    const other = await one(`SELECT k.id FROM lna_certification_claims k WHERE k.tenant_id = :tenantId AND k.user_id = :userId
      AND k.competency_id = :competencyId AND k.status = 'approved' AND k.certification_id <> :exceptCertId ORDER BY k.updated_at, k.id LIMIT 1`,
    { tenantId, userId, competencyId, exceptCertId }, transaction);
    if (!other) return;
    const claim = await lockClaim(tenantId, other.id, transaction);
    const assessmentId = await grantAssessment(tenantId, claim, transaction);
    if (assessmentId) await run('UPDATE lna_certification_claims SET assessment_id = :assessmentId WHERE tenant_id = :tenantId AND id = :id', { tenantId, id: claim.id, assessmentId }, transaction);
  }

  /** Tulis keputusan + efeknya. next: { patch, status }; claim = keadaan terkunci. */
  async function applyDecision(tenantId, claim, next, { rejectNote } = {}, transaction) {
    let assessmentId = claim.assessmentId;
    if (next.status === 'approved' && claim.status !== 'approved') assessmentId = await grantAssessment(tenantId, claim, transaction);
    const dropped = next.status !== 'approved' && claim.status === 'approved';
    if (next.status !== 'approved' && assessmentId) { await dropAssessment(tenantId, assessmentId, transaction); assessmentId = null; }
    const p = next.patch || {};
    await run(`UPDATE lna_certification_claims SET status = :status,
        supervisor_decision = :supervisorDecision, supervisor_by = :supervisorBy,
        supervisor_at = CASE WHEN :touchSupervisor THEN now() ELSE supervisor_at END,
        hr_decision = :hrDecision, hr_by = :hrBy, hr_at = CASE WHEN :touchHr THEN now() ELSE hr_at END,
        reject_note = :rejectNote, assessment_id = :assessmentId, updated_at = now()
      WHERE tenant_id = :tenantId AND id = :id`, {
      tenantId, id: claim.id, status: next.status,
      supervisorDecision: 'supervisorDecision' in p ? p.supervisorDecision : claim.supervisorDecision,
      supervisorBy: 'supervisorBy' in p ? p.supervisorBy : claim.supervisorBy,
      hrDecision: 'hrDecision' in p ? p.hrDecision : claim.hrDecision,
      hrBy: 'hrBy' in p ? p.hrBy : claim.hrBy,
      touchSupervisor: 'supervisorDecision' in p, touchHr: 'hrDecision' in p,
      rejectNote: next.status === 'rejected' ? await enc(tenantId, rejectNote ?? claim.rejectNote) : null,
      assessmentId: assessmentId || null,
    }, transaction);
    if (dropped) await regrantOthers(tenantId, { userId: claim.userId, competencyId: claim.competencyId, exceptCertId: claim.certificationId }, transaction);
  }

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
    /** Daftar sertifikat beserta saran. userIds null = semua karyawan tenant (HR). */
    async list(tenantId, { userIds = null } = {}) {
      if (Array.isArray(userIds) && !userIds.length) return [];
      const certs = await select(`SELECT ${CERT_COLS}, u.name AS "employeeName" FROM lna_certifications c
        JOIN users u ON u.id = c.user_id AND u.tenant_id = c.tenant_id
        WHERE c.tenant_id = :tenantId ${userIds ? 'AND c.user_id IN (:userIds)' : ''}
        ORDER BY u.name, c.passed_at DESC, c.title`, { tenantId, userIds });
      return withClaims(tenantId, certs);
    },
    async get(tenantId, id) {
      const cert = await one(`SELECT ${CERT_COLS}, c.file_key AS "fileKey" FROM lna_certifications c WHERE c.tenant_id = :tenantId AND c.id = :id`, { tenantId, id });
      return cert ? (await withClaims(tenantId, [cert]))[0] : null;
    },
    /** Unggahan (karyawan atau HR). Karyawan di luar tenant -> null. Duplikat -> galat unik dari Postgres. */
    async create(tenantId, { userId, title, issuer, passedAt, expiresAt = null, createdBy }) {
      const row = await one(`INSERT INTO lna_certifications (tenant_id, user_id, title, issuer, passed_at, expires_at, source, created_by)
        SELECT :tenantId, u.id, :title, :issuer, CAST(:passedAt AS date), CAST(:expiresAt AS date), 'upload', :createdBy
          FROM users u WHERE u.tenant_id = :tenantId AND u.id = :userId RETURNING id`, { tenantId, userId, title, issuer, passedAt, expiresAt, createdBy });
      return row ? certifications.get(tenantId, row.id) : null;
    },
    /** Pasang berkas. Ditolak bila saran sertifikat ini sudah diputus siapa pun. -> { decided } | { oldKey } | null */
    async setFile(tenantId, id, { key, name, mime, size }) {
      return sequelize.transaction(async (transaction) => {
        const cert = await lockCert(tenantId, id, transaction);
        if (!cert) return null;
        const decided = await one(`SELECT 1 AS x FROM lna_certification_claims WHERE tenant_id = :tenantId AND certification_id = :id
          AND (supervisor_decision IS NOT NULL OR hr_decision IS NOT NULL) LIMIT 1`, { tenantId, id }, transaction);
        if (decided) return { decided: true };
        await run(`UPDATE lna_certifications SET file_key = :key, file_name = :name, file_mime = :mime, file_size = :size, updated_at = now()
          WHERE tenant_id = :tenantId AND id = :id`, { tenantId, id, key, name, mime, size }, transaction);
        return { oldKey: cert.fileKey || null };
      });
    },
    /** Hapus sertifikat, sarannya, dan skor dari saran yang disetujui. ownerOnly: tolak bila ada yang disetujui. */
    async remove(tenantId, id, { ownerOnly = false } = {}) {
      return sequelize.transaction(async (transaction) => {
        const cert = await lockCert(tenantId, id, transaction);
        if (!cert) return null;
        const claims = await select(`SELECT status, assessment_id AS "assessmentId", competency_id AS "competencyId",
            supervisor_decision AS "supervisorDecision", hr_decision AS "hrDecision"
          FROM lna_certification_claims WHERE tenant_id = :tenantId AND certification_id = :id FOR UPDATE`, { tenantId, id }, transaction);
        // pemilik tidak bisa menghapus sertifikat yang sarannya sudah diputus (penolakan tidak boleh hilang lewat hapus-unggah ulang)
        if (ownerOnly && claims.some((k) => k.supervisorDecision || k.hrDecision)) return { decided: true };
        for (const k of claims) await dropAssessment(tenantId, k.assessmentId, transaction);
        await run('DELETE FROM lna_certifications WHERE tenant_id = :tenantId AND id = :id', { tenantId, id }, transaction);
        for (const k of claims.filter((x) => x.status === 'approved')) {
          await regrantOthers(tenantId, { userId: cert.userId, competencyId: k.competencyId, exceptCertId: id }, transaction);
        }
        return { fileKey: cert.fileKey || null, userId: cert.userId };
      });
    },
    /**
     * Ganti saran AI: saran yang belum diputus siapa pun dihapus, saran yang sudah diputus dipertahankan.
     * suggestions: [{ competencyId, reason }] (sudah disaring ke kompetensi karyawan).
     */
    async replaceSuggestions(tenantId, id, suggestions) {
      let gone = true;
      await sequelize.transaction(async (transaction) => {
        const cert = await lockCert(tenantId, id, transaction);
        if (!cert) return;
        gone = false;
        await run(`DELETE FROM lna_certification_claims WHERE tenant_id = :tenantId AND certification_id = :id AND status = 'suggested'
          AND supervisor_decision IS NULL AND hr_decision IS NULL`, { tenantId, id }, transaction);
        for (const s of suggestions) {
          await run(`INSERT INTO lna_certification_claims (tenant_id, certification_id, user_id, competency_id, reason)
            VALUES (:tenantId, :id, :userId, :competencyId, :reason) ON CONFLICT (certification_id, competency_id) DO NOTHING`,
          { tenantId, id, userId: cert.userId, competencyId: s.competencyId, reason: await enc(tenantId, s.reason || null) }, transaction);
        }
        await run('UPDATE lna_certifications SET suggested_at = now() WHERE tenant_id = :tenantId AND id = :id', { tenantId, id }, transaction);
      });
      return gone ? null : certifications.get(tenantId, id);
    },
    /** Sertifikat impor yang belum pernah dimintakan saran dan belum kedaluwarsa (paling lama dulu). */
    async pendingImports(tenantId, { limit = 20, today }) {
      const where = `c.tenant_id = :tenantId AND c.source = 'import' AND c.suggested_at IS NULL AND (c.expires_at IS NULL OR c.expires_at >= CAST(:today AS date))`;
      const rows = await select(`SELECT c.id FROM lna_certifications c WHERE ${where} ORDER BY c.created_at, c.id LIMIT :limit`, { tenantId, today, limit });
      const [{ n }] = await select(`SELECT count(*)::int AS n FROM lna_certifications c WHERE ${where}`, { tenantId, today });
      return { ids: rows.map((r) => r.id), total: n };
    },
    /**
     * Antrean keputusan. pending = saran 'suggested' yang slot pemanggil belum diisi; recent = 50 keputusan terakhir.
     * actor.kind 'supervisor' hanya bawahan langsungnya; 'hr' semua kecuali sertifikat miliknya sendiri.
     */
    async queue(tenantId, actor) {
      const sup = actor.kind === 'supervisor';
      const base = `SELECT ${CLAIM_COLS}, c.title AS "certificationTitle", c.issuer AS "certificationIssuer",
          to_char(c.passed_at, 'YYYY-MM-DD') AS "passedAt", to_char(c.expires_at, 'YYYY-MM-DD') AS "expiresAt",
          (c.file_key IS NOT NULL) AS "hasFile", c.file_name AS "fileName", u.name AS "employeeName", u.supervisor_id AS "currentSupervisorId"
        ${CLAIM_FROM}
        JOIN lna_certifications c ON c.id = k.certification_id AND c.tenant_id = k.tenant_id
        JOIN users u ON u.id = k.user_id AND u.tenant_id = k.tenant_id
        WHERE k.tenant_id = :tenantId AND ${sup ? 'u.supervisor_id = :actorId' : 'k.user_id <> :actorId'}`;
      // HR: juga saran yang sudah HR setujui tetapi karyawannya kini tanpa atasan (dinilai ulang saat HR memutus lagi)
      const slot = sup ? '(k.supervisor_decision IS NULL OR k.supervisor_by IS DISTINCT FROM u.supervisor_id)'
        : "(k.hr_decision IS NULL OR (k.hr_decision = 'approve' AND u.supervisor_id IS NULL))";
      const [pending, recent] = await Promise.all([
        select(`${base} AND k.status = 'suggested' AND ${slot} ORDER BY k.created_at, k.id`, { tenantId, actorId: actor.userId }),
        select(`${base} AND (k.status <> 'suggested' OR k.supervisor_decision IS NOT NULL OR k.hr_decision IS NOT NULL)
          ORDER BY k.updated_at DESC, k.id LIMIT 50`, { tenantId, actorId: actor.userId }),
      ]);
      return { pending: await open(tenantId, pending), recent: await open(tenantId, recent) };
    },
    /** Saran tanpa kunci, untuk pemeriksaan akses sebelum keputusan. */
    async getClaim(tenantId, id) {
      const row = await one(`SELECT ${CLAIM_COLS}, u.supervisor_id AS "currentSupervisorId" ${CLAIM_FROM}
        JOIN users u ON u.id = k.user_id AND u.tenant_id = k.tenant_id WHERE k.tenant_id = :tenantId AND k.id = :id`, { tenantId, id });
      return row ? (await open(tenantId, [row]))[0] : null;
    },
    /**
     * Satu keputusan dalam transaksi: decideFn(claimTerkunci) -> { patch, status } (boleh melempar). Skor ditulis/dihapus
     * di transaksi yang sama.
     */
    async decide(tenantId, id, decideFn, { rejectNote } = {}) {
      const done = await sequelize.transaction(async (transaction) => {
        const claim = await lockClaim(tenantId, id, transaction);
        if (!claim) return false;
        await applyDecision(tenantId, claim, decideFn(claim), { rejectNote }, transaction);
        return true;
      });
      return done ? certifications.getClaim(tenantId, id) : null;
    },
    /** HR membuka lagi saran yang ditolak: keputusan dan alasan dikosongkan. */
    async reopen(tenantId, id) {
      const done = await sequelize.transaction(async (transaction) => {
        const claim = await lockClaim(tenantId, id, transaction);
        if (!claim || claim.status !== 'rejected') return claim ? 'state' : null;
        await run(`UPDATE lna_certification_claims SET status = 'suggested', supervisor_decision = NULL, supervisor_by = NULL, supervisor_at = NULL,
            hr_decision = NULL, hr_by = NULL, hr_at = NULL, reject_note = NULL, updated_at = now() WHERE tenant_id = :tenantId AND id = :id`, { tenantId, id }, transaction);
        return 'ok';
      });
      return done === 'ok' ? certifications.getClaim(tenantId, id) : done;
    },
    /**
     * Simpan aturan persetujuan di tenants.settings.dna.certificationApproval (bagian lain tidak tersentuh) dan nilai ulang
     * saran terbuka yang sudah punya persetujuan: evaluateFn(claim) -> status. Return jumlah saran yang berubah status.
     */
    async setApprovalPolicy(tenantId, policy, evaluateFn, { today } = {}) {
      return sequelize.transaction(async (transaction) => {
        await run(`UPDATE tenants SET settings = jsonb_set(
            CASE WHEN jsonb_typeof(COALESCE(settings, '{}'::jsonb) -> 'dna') = 'object' THEN COALESCE(settings, '{}'::jsonb)
                 ELSE jsonb_set(COALESCE(settings, '{}'::jsonb), '{dna}', '{}'::jsonb) END,
            '{dna,certificationApproval}', to_jsonb(CAST(:policy AS text))) WHERE id = :tenantId`, { tenantId, policy }, transaction);
        const open = await select(`SELECT k.id FROM lna_certification_claims k WHERE k.tenant_id = :tenantId AND k.status = 'suggested'
          AND (k.supervisor_decision = 'approve' OR k.hr_decision = 'approve') ORDER BY k.id`, { tenantId }, transaction);
        let changed = 0;
        for (const { id } of open) {
          const claim = await lockClaim(tenantId, id, transaction);
          if (!claim || (today && claim.expiresAt && claim.expiresAt < today)) continue; // K6: kedaluwarsa tidak disetujui
          const status = evaluateFn(claim);
          if (status === claim.status) continue;
          await applyDecision(tenantId, claim, { patch: {}, status }, {}, transaction);
          changed += 1;
        }
        return changed;
      });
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
