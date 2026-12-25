'use strict';
const { isFrozen } = require('./frozen-sql');
const { CANCEL_ASSIGNED_SQL } = require('./lna-stores');
// B9 Improvement Needs: tindakan perbaikan dan verifikasi AI. Setiap query memfilter tenant_id; id dari klien
// selalu dicari ulang dalam tenant. Teks bebas dienkripsi per tenant (R2-3).
const { QueryTypes } = require('sequelize');

const NO_ID = '00000000-0000-0000-0000-000000000000';
const isUnique = (e) => e && (e.name === 'SequelizeUniqueConstraintError' || (e.original && e.original.code === '23505'));

// PK-U5: pemilik yang bisa menindaklanjuti di /ina = akun berperan Atasan atau HR di tenant yang sama
const OWNER_ROLES = Object.freeze(['supervisor', 'hr_admin']);
const OWNER_ROLE_LIST = OWNER_ROLES.map((r) => `'${r}'`).join(', ');
const OWNER_ROLE_SQL = (u) => `EXISTS (SELECT 1 FROM user_roles ur WHERE ur.tenant_id = ${u}.tenant_id AND ur.user_id = ${u}.id
  AND ur.role IN (${OWNER_ROLE_LIST}))`;
const ACTION_COLS = `a.id, a.title, a.detail, a.category, a.sub_label AS "subLabel", a.owner_user_id AS "ownerUserId",
  o.name AS "ownerName", jr.name AS "ownerJobRoleName", a.finding_id AS "findingId", a.source_ref AS "sourceRef",
  a.competency_id AS "competencyId", a.performance_record_id AS "performanceRecordId",
  to_char(a.due_date, 'YYYY-MM-DD') AS "dueDate", a.status, a.involves_individual AS "involvesIndividual",
  a.created_at AS "createdAt", a.updated_at AS "updatedAt", a.completed_at AS "completedAt",
  v.id AS "verificationId", v.status AS "verificationStatus", v.reported_status AS "verificationReportedStatus",
  v.ended_at AS "verificationEndedAt",
  a.approval_status AS "approvalStatus", a.action_text AS "actionText", a.suggested_category AS "suggestedCategory",
  a.suggested_sub_label AS "suggestedSubLabel", a.suggested_action AS "suggestedAction", a.suggestion_reason AS "suggestionReason",
  a.suggestion_source AS "suggestionSource", a.approved_at AS "approvedAt", a.notified_at AS "notifiedAt",
  a.completion_note AS "completionNote", a.evidence_url AS "evidenceUrl", cb.name AS "completedByName",
  a.completed_by AS "completedBy", a.completion_seen_at AS "completionSeenAt",
  a.evidence_file_key AS "evidenceFileKey", a.evidence_file_name AS "evidenceFileName", a.evidence_file_mime AS "evidenceFileMime",
  a.evidence_file_size AS "evidenceFileSize", a.evidence_file_at AS "evidenceFileAt",
  a.impact_session_id AS "impactSessionId", imp.status AS "impactStatus", a.impact_requested_at AS "impactRequestedAt",
  EXISTS (SELECT 1 FROM lna_findings f JOIN lna_interview_sessions fs ON fs.id = f.session_id AND fs.tenant_id = f.tenant_id
                   JOIN users fu ON fu.id = f.user_id AND fu.tenant_id = f.tenant_id
           WHERE f.tenant_id = a.tenant_id AND f.id = a.finding_id AND fs.submodule = 'tna' AND fs.focus_kind IS NOT NULL AND fu.status <> 'disabled') AS "impactAvailable",
  (o.id IS NOT NULL AND o.status <> 'disabled' AND ${OWNER_ROLE_SQL('o')}) AS "ownerEligible"`;
// verifikasi terakhir yang masih bermakna (yang dibatalkan atau ditarik tidak ditampilkan)
const ACTION_FROM = `FROM ina_actions a
  LEFT JOIN users o ON o.id = a.owner_user_id AND o.tenant_id = a.tenant_id
  LEFT JOIN lna_job_roles jr ON jr.id = o.job_role_id AND jr.tenant_id = a.tenant_id
  LEFT JOIN users cb ON cb.id = a.completed_by AND cb.tenant_id = a.tenant_id
  LEFT JOIN lna_interview_sessions imp ON imp.id = a.impact_session_id AND imp.tenant_id = a.tenant_id
  LEFT JOIN LATERAL (SELECT x.id, x.status, x.reported_status, x.ended_at FROM ina_verifications x
                      WHERE x.action_id = a.id AND x.tenant_id = a.tenant_id AND x.status NOT IN ('cancelled','withdrawn')
                      ORDER BY x.created_at DESC LIMIT 1) v ON true`;
const EVIDENCE_FILE_CLEAR = ['evidence_file_key = NULL', 'evidence_file_name = NULL', 'evidence_file_mime = NULL', 'evidence_file_size = NULL', 'evidence_file_at = NULL'];
const ACTION_ENC = ['title', 'detail', 'actionText', 'suggestedAction', 'suggestionReason', 'completionNote', 'evidenceUrl'];
// field API -> kolom
const ACTION_FIELDS = Object.freeze({
  title: 'title', detail: 'detail', category: 'category', subLabel: 'sub_label', ownerUserId: 'owner_user_id',
  sourceRef: 'source_ref', competencyId: 'competency_id', performanceRecordId: 'performance_record_id',
  dueDate: 'due_date', status: 'status', involvesIndividual: 'involves_individual', actionText: 'action_text',
});

const VERIF_COLS = `v.id, v.action_id AS "actionId", a.title AS "actionTitle", to_char(a.due_date, 'YYYY-MM-DD') AS "actionDueDate",
  a.status AS "actionStatus", a.category AS "actionCategory", v.owner_user_id AS "ownerUserId", o.name AS "ownerName", v.status,
  to_char(v.due_date, 'YYYY-MM-DD') AS "dueDate", v.consent_at AS "consentAt", v.consent_version AS "consentVersion",
  v.started_at AS "startedAt", v.ended_at AS "endedAt", v.reported_status AS "reportedStatus", v.summary,
  v.ai_provider AS "aiProvider", v.created_at AS "assignedAt",
  a.owner_user_id AS "actionOwnerUserId", a.involves_individual AS "actionInvolvesIndividual"`;
const VERIF_FROM = `FROM ina_verifications v
  JOIN ina_actions a ON a.id = v.action_id AND a.tenant_id = v.tenant_id
  LEFT JOIN users o ON o.id = v.owner_user_id AND o.tenant_id = v.tenant_id`;
const VERIF_ENC = ['actionTitle', 'summary'];

function createInaStores(sequelize, { cipher } = {}) {
  if (!cipher) throw new Error('createInaStores butuh cipher (R2-3)');
  const enc = (tenantId, v) => (v === null || v === undefined ? null : cipher.encrypt(tenantId, v));
  const open = (tenantId, rows, fields) => cipher.open(tenantId, rows, fields);
  const select = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
  const one = async (sql, replacements) => (await select(sql, replacements))[0] || null;
  const write = async (sql, replacements) => (await sequelize.query(sql, { replacements }))[0];

  /** Batalkan verifikasi terbuka satu tindakan; return id yang dibatalkan. */
  async function cancelOpen(tenantId, actionId, transaction) {
    const [rows] = await sequelize.query(`UPDATE ina_verifications SET status = 'cancelled', ended_at = now()
                               WHERE tenant_id = :tenantId AND action_id = :actionId AND status IN ('assigned','in_progress') RETURNING id`,
    { replacements: { tenantId, actionId }, transaction });
    return rows.map((r) => r.id);
  }
  /** Ubah status temuan asal (milik TNA); return { id, from, to } atau null bila tidak berubah. */
  async function moveFinding(tenantId, findingId, status, transaction) {
    const [rows] = await sequelize.query(`UPDATE lna_findings f SET status = :status FROM lna_findings old
                               WHERE f.id = old.id AND f.tenant_id = :tenantId AND f.id = :findingId AND old.status <> :status
                               RETURNING f.id, old.status AS "from", f.status AS "to"`,
    { replacements: { tenantId, findingId, status }, transaction });
    return rows[0] || null;
  }

  const ina = {
    /**
     * scope: { all: true } | { userIds } terhadap pemilik tindakan. hidden: false = hanya yang bukan temuan
     * individu (bawaan); true = hanya yang bertanda individu (khusus HR).
     */
    async listActions(tenantId, { scope, hidden = false, approvedOnly = false } = {}) {
      const rep = { tenantId, hidden };
      let sql = `SELECT ${ACTION_COLS} ${ACTION_FROM} WHERE a.tenant_id = :tenantId AND a.involves_individual = :hidden`;
      // PK-U5: tindakan yang menunggu persetujuan HR hanya untuk HR (berdasarkan kolom, bukan flag)
      if (approvedOnly) sql += " AND a.approval_status = 'approved'";
      if (scope && !scope.all) {
        rep.scopeIds = scope.userIds && scope.userIds.length ? scope.userIds : [NO_ID];
        sql += ' AND a.owner_user_id IN (:scopeIds)';
      }
      return open(tenantId, await select(`${sql} ORDER BY a.due_date NULLS LAST, a.created_at DESC LIMIT 2000`, rep), ACTION_ENC);
    },
    async countHidden(tenantId) {
      return (await one('SELECT count(*)::int AS n FROM ina_actions WHERE tenant_id = :tenantId AND involves_individual', { tenantId })).n;
    },
    async getAction(tenantId, id) {
      return open(tenantId, await one(`SELECT ${ACTION_COLS} ${ACTION_FROM} WHERE a.tenant_id = :tenantId AND a.id = :id`, { tenantId, id }), ACTION_ENC);
    },
    async actionIdByFinding(tenantId, findingId) {
      const row = await one('SELECT id FROM ina_actions WHERE tenant_id = :tenantId AND finding_id = :findingId', { tenantId, findingId });
      return row ? row.id : null;
    },
    /**
     * Return tindakan baru, atau null bila temuan itu sudah punya tindakan (balapan dua request). Bila tindakan berasal
     * dari temuan, status temuan menjadi `planned` dalam transaksi yang sama (`action.effects.finding`).
     */
    async createAction(tenantId, a, createdBy) {
      const title = await enc(tenantId, a.title); const detail = await enc(tenantId, a.detail);
      const sug = a.suggestion || null;
      const actionText = await enc(tenantId, a.actionText); const sAction = await enc(tenantId, sug && sug.action); const sReason = await enc(tenantId, sug && sug.reason);
      try {
        const done = await sequelize.transaction(async (transaction) => {
          const [rows] = await sequelize.query(
          `INSERT INTO ina_actions (tenant_id, finding_id, title, detail, category, sub_label, owner_user_id, source_ref, competency_id,
                                    performance_record_id, due_date, involves_individual, created_by, approval_status, action_text,
                                    suggested_category, suggested_sub_label, suggested_action, suggestion_reason, suggestion_source)
           VALUES (:tenantId, :findingId, :title, :detail, :category, :subLabel, :ownerUserId, :sourceRef, :competencyId,
                   :performanceRecordId, :dueDate, :involvesIndividual, :createdBy, :approvalStatus, :actionText,
                   :sCategory, :sSubLabel, :sAction, :sReason, :sSource) RETURNING id`,
          {
            replacements: {
              tenantId, createdBy, findingId: a.findingId ?? null, title, detail,
              category: a.category, subLabel: a.subLabel ?? null, ownerUserId: a.ownerUserId ?? null, sourceRef: a.sourceRef ?? null,
              competencyId: a.competencyId ?? null, performanceRecordId: a.performanceRecordId ?? null, dueDate: a.dueDate ?? null,
              involvesIndividual: a.involvesIndividual === true, approvalStatus: a.approvalStatus || 'approved', actionText,
              sCategory: sug ? sug.category : null, sSubLabel: sug ? sug.subLabel : null, sAction, sReason, sSource: sug ? sug.source : null,
            },
            transaction,
          },
          );
          const finding = a.findingId ? await moveFinding(tenantId, a.findingId, 'planned', transaction) : null;
          return { id: rows[0].id, finding };
        });
        const action = await ina.getAction(tenantId, done.id);
        return Object.assign(action, { effects: { cancelled: [], finding: done.finding } });
      } catch (e) { if (isUnique(e)) return null; throw e; }
    },
    /**
     * fromStatus: status yang dibaca pemanggil; bila sudah berubah (request lain), tidak ada yang disimpan dan return null.
     * effects (opsional) dijalankan dalam transaksi yang sama, jadi tindakan dan efek sampingnya tersimpan bersama atau
     * tidak sama sekali: `cancelVerifications` membatalkan verifikasi terbuka, `finding: { id, status }` mengubah status
     * temuan asal. Hasil efek ada di `action.effects` ({ cancelled: [id], finding: { id, from, to } | null }).
     * Tindakan yang meninggalkan Selesai melepas wawancara ukur dampaknya (yang belum dimulai dibatalkan), supaya dampak
     * bisa diukur lagi setelah Selesai berikutnya: `effects.impactReleased` = { sessionId, cancelled } | null.
     */
    async updateAction(tenantId, id, patch, fromStatus, effects = {}) {
      const sets = []; const rep = { tenantId, id, fromStatus };
      for (const [k, col] of Object.entries(ACTION_FIELDS)) {
        if (patch[k] === undefined) continue;
        sets.push(`${col} = :${k}`);
        rep[k] = ACTION_ENC.includes(k) ? await enc(tenantId, patch[k]) : patch[k];
      }
      if (patch.status !== undefined) {
        sets.push(`completed_at = ${patch.status === 'done' ? 'now()' : 'NULL'}`);
        // PK-U5: HR yang menandai Selesai tercatat sebagai penyelesai tanpa catatan; membuka ulang mengosongkan penyelesaian
        sets.push('completion_note = NULL', 'evidence_url = NULL', `completed_by = ${patch.status === 'done' ? ':actorId' : 'NULL'}`);
        // MoM final: HR yang menandai Selesai sendiri tidak membuat laporan untuk HR; membuka ulang mengosongkan penanda
        sets.push(`completion_seen_at = ${patch.status === 'done' ? 'now()' : 'NULL'}`);
        rep.actorId = effects.actorId || null;
      }
      if (effects.resetNotified) sets.push('notified_at = NULL');
      // MoM putaran 2: berkas bukti milik penyelesaian pemilik. Dibuka ulang (status selain Selesai), pemilik berganti, atau
      // ditandai menyangkut individu -> berkas dilepas (dihapus pemanggil setelah commit). HR menandai Selesai: berkas tetap.
      const dropFile = (patch.status !== undefined && patch.status !== 'done') || patch.ownerUserId !== undefined || patch.involvesIndividual === true;
      if (dropFile) sets.push(...EVIDENCE_FILE_CLEAR);
      const reopened = fromStatus === 'done' && patch.status !== undefined && patch.status !== 'done';
      if (reopened) sets.push('impact_session_id = NULL', 'impact_requested_at = NULL');
      const done = await sequelize.transaction(async (transaction) => {
        let removedFileKey = null; let impactSessionId = null;
        if (dropFile) {
          const [[row]] = await sequelize.query(`SELECT evidence_file_key AS key, impact_session_id AS "impactSessionId" FROM ina_actions
                                                  WHERE tenant_id = :tenantId AND id = :id FOR UPDATE`,
          { replacements: rep, transaction });
          removedFileKey = row ? row.key : null;
          impactSessionId = (reopened && row && row.impactSessionId) || null;
        }
        if (sets.length) {
          const [rows] = await sequelize.query(`UPDATE ina_actions SET ${sets.join(', ')}, updated_at = now()
                                   WHERE tenant_id = :tenantId AND id = :id AND status = :fromStatus RETURNING id`, { replacements: rep, transaction });
          if (!rows.length) return null;
        }
        const out = { cancelled: [], finding: null, removedFileKey, impactReleased: null };
        if (impactSessionId) {
          const [stopped] = await sequelize.query(CANCEL_ASSIGNED_SQL, { replacements: { tenantId, id: impactSessionId }, transaction });
          out.impactReleased = { sessionId: impactSessionId, cancelled: stopped.length > 0 };
        }
        if (effects.cancelVerifications) out.cancelled = await cancelOpen(tenantId, id, transaction);
        if (effects.finding) out.finding = await moveFinding(tenantId, effects.finding.id, effects.finding.status, transaction);
        return out;
      });
      if (!done) return null;
      const action = await ina.getAction(tenantId, id);
      return Object.assign(action, { effects: done });
    },

    // ----- PK-U5: saran, persetujuan, notifikasi, tindak lanjut pemilik -----
    /**
     * Simpan saran (AI/aturan) selama tindakan masih menunggu persetujuan dan belum ditolak. Kategori dan teks tindakan
     * hanya ditimpa bila `overwrite` mengizinkan (isian masih sama dengan saran sebelumnya: HR belum mengubahnya).
     * Return true bila tersimpan.
     */
    async applySuggestion(tenantId, id, sug, overwrite = { category: true, action: true }) {
      const sets = ['suggested_category = :category', 'suggested_sub_label = :subLabel', 'suggested_action = :action',
        'suggestion_reason = :reason', 'suggestion_source = :source', 'updated_at = now()'];
      if (overwrite.category) sets.push('category = :category', 'sub_label = :subLabel');
      if (overwrite.action) sets.push('action_text = :action');
      const rows = await write(`UPDATE ina_actions SET ${sets.join(', ')}
                                 WHERE tenant_id = :tenantId AND id = :id AND approval_status = 'pending' AND status <> 'rejected' RETURNING id`, {
        tenantId, id, category: sug.category, subLabel: sug.subLabel ?? null, source: sug.source,
        action: await enc(tenantId, sug.action), reason: await enc(tenantId, sug.reason),
      });
      return rows.length > 0;
    },
    /** Persetujuan HR. Hanya satu pemenang (approval_status = 'pending' AND status = 'new'); selain itu null. */
    async approveAction(tenantId, id, { category, subLabel, actionText, dueDate, ownerUserId, approvedBy }) {
      const rows = await write(`UPDATE ina_actions SET approval_status = 'approved', category = :category, sub_label = :subLabel,
                                       action_text = :actionText, due_date = :dueDate, owner_user_id = :ownerUserId,
                                       approved_by = :approvedBy, approved_at = now(), notified_at = NULL, updated_at = now()
                                 WHERE tenant_id = :tenantId AND id = :id AND approval_status = 'pending' AND status = 'new' RETURNING id`, {
        tenantId, id, category, subLabel: subLabel ?? null, actionText: await enc(tenantId, actionText), dueDate, ownerUserId, approvedBy,
      });
      return rows.length ? ina.getAction(tenantId, id) : null;
    },
    async markNotified(tenantId, id) {
      await write('UPDATE ina_actions SET notified_at = now() WHERE tenant_id = :tenantId AND id = :id RETURNING id', { tenantId, id });
    },
    /**
     * Tindak lanjut pemilik dalam satu transaksi: UPDATE bersyarat (masih milik pemanggil, disetujui, bukan individu, status
     * belum berubah), batal verifikasi terbuka bila Selesai, temuan asal -> resolved. Return tindakan + effects, atau null.
     */
    async ownerStatus(tenantId, id, { from, to, ownerId, note, evidenceUrl }) {
      const done = to === 'done';
      const rep = { tenantId, id, from, to, ownerId, note: done ? await enc(tenantId, note) : null, url: done ? await enc(tenantId, evidenceUrl) : null };
      const out = await sequelize.transaction(async (transaction) => {
        const [rows] = await sequelize.query(`UPDATE ina_actions SET status = :to, updated_at = now()
                                   ${done ? ', completed_at = now(), completion_note = :note, evidence_url = :url, completed_by = :ownerId, completion_seen_at = NULL' : ''}
                                 WHERE tenant_id = :tenantId AND id = :id AND status = :from AND approval_status = 'approved'
                                   AND owner_user_id = :ownerId AND NOT involves_individual RETURNING finding_id AS "findingId"`, { replacements: rep, transaction });
        if (!rows.length) return null;
        const effects = { cancelled: [], finding: null };
        if (done) {
          effects.cancelled = await cancelOpen(tenantId, id, transaction);
          if (rows[0].findingId) effects.finding = await moveFinding(tenantId, rows[0].findingId, 'resolved', transaction);
        }
        return effects;
      });
      if (!out) return null;
      return Object.assign(await ina.getAction(tenantId, id), { effects: out });
    },
    /**
     * MoM putaran 2 (spek 11.1): pasang berkas bukti pada tindakan Sedang berjalan milik `ownerId`. Baris dikunci supaya
     * kunci lama yang dikembalikan pasti yang digantikan; pemanggil menghapus berkas lama setelah commit.
     * null = tindakan tidak lagi memenuhi syarat (berkas baru tidak dipakai).
     */
    async setEvidenceFile(tenantId, id, { ownerId, key, name, mime, size }) {
      return sequelize.transaction(async (transaction) => {
        const q = (sql, replacements) => sequelize.query(sql, { replacements, transaction });
        const [[row]] = await q(`SELECT evidence_file_key AS key FROM ina_actions
                                  WHERE tenant_id = :tenantId AND id = :id AND owner_user_id = :ownerId AND status = 'in_progress'
                                    AND approval_status = 'approved' AND NOT involves_individual FOR UPDATE`, { tenantId, id, ownerId });
        if (!row) return null;
        await q(`UPDATE ina_actions SET evidence_file_key = :key, evidence_file_name = :name, evidence_file_mime = :mime,
                        evidence_file_size = :size, evidence_file_at = now(), updated_at = now()
                  WHERE tenant_id = :tenantId AND id = :id`, { tenantId, id, key, name, mime, size });
        return { oldKey: row.key };
      });
    },
    /**
     * MoM putaran 2 (spek 11.2): sesi TNA bergap asal temuan tindakan ini, untuk wawancara ulang ukur dampak.
     * null bila tindakan tanpa temuan atau temuannya bukan dari wawancara bergap.
     */
    async impactSource(tenantId, actionId) {
      return one(`SELECT s.id AS "sessionId", s.project_id AS "projectId", f.user_id AS "userId", s.job_role_id AS "jobRoleId",
                         s.focus_kind AS kind, s.focus_competency_id AS "competencyId", s.focus_metric_type AS "metricType",
                         s.focus_metric_key AS "metricKey", s.focus_period AS period, s.focus_label AS label,
                         u.status <> 'disabled' AS "employeeActive"
                    FROM ina_actions a
                    JOIN lna_findings f ON f.id = a.finding_id AND f.tenant_id = a.tenant_id
                    JOIN users u ON u.id = f.user_id AND u.tenant_id = f.tenant_id
                    JOIN lna_interview_sessions s ON s.id = f.session_id AND s.tenant_id = f.tenant_id
                   WHERE a.tenant_id = :tenantId AND a.id = :actionId AND s.submodule = 'tna' AND s.focus_kind IS NOT NULL`, { tenantId, actionId });
    },
    /**
     * Catat sesi dampak. Hanya bila tindakan masih Selesai dan dampak sebelumnya masih `prev` (permintaan bersamaan:
     * yang kalah mendapat false dan membatalkan sesinya sendiri).
     */
    async setImpact(tenantId, actionId, { sessionId, prev }) {
      const [rows] = await sequelize.query(`UPDATE ina_actions SET impact_session_id = :sessionId, impact_requested_at = now()
                                             WHERE tenant_id = :tenantId AND id = :actionId AND status = 'done'
                                               AND impact_session_id IS NOT DISTINCT FROM CAST(:prev AS uuid) RETURNING id`,
      { replacements: { tenantId, actionId, sessionId, prev: prev ?? null } });
      return rows.length > 0;
    },
    async countPendingApproval(tenantId) {
      return (await one(`SELECT count(*)::int AS n FROM ina_actions WHERE tenant_id = :tenantId AND approval_status = 'pending'
                           AND status NOT IN ('rejected')`, { tenantId })).n;
    },
    /** Pengingat in-app: tindakan disetujui, berstatus Baru, milik pemanggil, bukan individu (sama dengan daftar pemilik). */
    async countAssigned(tenantId, ownerId) {
      return (await one(`SELECT count(*)::int AS n FROM ina_actions WHERE tenant_id = :tenantId AND owner_user_id = :ownerId
                           AND approval_status = 'approved' AND status = 'new' AND NOT involves_individual`, { tenantId, ownerId })).n;
    },
    /** MoM final: laporan penyelesaian oleh pemilik yang belum dibuka HR (sama dengan daftar utama HR: bukan individu). */
    async countUnseenDone(tenantId) {
      return (await one(`SELECT count(*)::int AS n FROM ina_actions WHERE tenant_id = :tenantId AND status = 'done'
                           AND completion_seen_at IS NULL AND approval_status = 'approved' AND NOT involves_individual`, { tenantId })).n;
    },
    /** Tandai laporan sudah dilihat HR. Idempoten; false bila tindakan tidak ada atau tidak berstatus Selesai. */
    async markCompletionSeen(tenantId, id) {
      const rows = await write(`UPDATE ina_actions SET completion_seen_at = COALESCE(completion_seen_at, now())
                                 WHERE tenant_id = :tenantId AND id = :id AND status = 'done' RETURNING id`, { tenantId, id });
      return rows.length > 0;
    },
    /**
     * Penerima laporan penyelesaian: akun aktif berperan HR (user_roles) yang punya email, selain `exclude` (penyelesai).
     * Paling banyak `limit` (urut nama); `total` untuk mencatat pemotongan.
     */
    async hrRecipients(tenantId, { exclude = null, limit = 10 } = {}) {
      const rows = await select(`SELECT u.id, u.name, u.email FROM users u
                                  WHERE u.tenant_id = :tenantId AND u.status <> 'disabled' AND u.email IS NOT NULL AND u.email <> ''
                                    AND u.id <> :exclude
                                    AND EXISTS (SELECT 1 FROM user_roles ur WHERE ur.tenant_id = u.tenant_id AND ur.user_id = u.id AND ur.role = 'hr_admin')
                                  ORDER BY u.name, u.id`, { tenantId, exclude: exclude || NO_ID });
      return { recipients: rows.slice(0, limit), total: rows.length };
    },
    /** Akun aktif di tenant dengan peran Atasan atau HR (bisa membuka /ina untuk menindaklanjuti). */
    async eligibleOwner(tenantId, id) {
      return one(`SELECT u.id, u.name, u.email FROM users u WHERE u.tenant_id = :tenantId AND u.id = :id AND u.status <> 'disabled'
                    AND ${OWNER_ROLE_SQL('u')}`, { tenantId, id });
    },
    async contact(tenantId, id) {
      return one(`SELECT id, name, email FROM users WHERE tenant_id = :tenantId AND id = :id AND status <> 'disabled'`, { tenantId, id });
    },

    // ----- rujukan dalam tenant -----
    /** Temuan untuk dijadikan tindakan: harus milik tenant ini. */
    async finding(tenantId, id) {
      return one(`SELECT f.id, f.category, f.user_id AS "userId", f.competency_id AS "competencyId",
                         f.performance_record_id AS "performanceRecordId", f.review_status AS "reviewStatus", f.status,
                         ${isFrozen('f')} AS frozen
                    FROM lna_findings f WHERE f.tenant_id = :tenantId AND f.id = :id`, { tenantId, id });
    },
    async competencyName(tenantId, id) {
      const row = await one('SELECT name FROM lna_competencies WHERE tenant_id = :tenantId AND id = :id', { tenantId, id });
      return row ? row.name : null;
    },
    async metricName(tenantId, id) {
      const row = await one('SELECT name FROM lna_performance_records WHERE tenant_id = :tenantId AND id = :id', { tenantId, id });
      return row ? row.name : null;
    },
    async activeUser(tenantId, id) {
      return one(`SELECT id, name, role FROM users WHERE tenant_id = :tenantId AND id = :id AND status <> 'disabled'`, { tenantId, id });
    },

    async ownerOptions(tenantId) {
      return select(`SELECT u.id, u.name, jr.name AS "jobRoleName", ${OWNER_ROLE_SQL('u')} AS "canOwn" FROM users u
                       LEFT JOIN lna_job_roles jr ON jr.id = u.job_role_id AND jr.tenant_id = u.tenant_id
                      WHERE u.tenant_id = :tenantId AND u.status <> 'disabled' ORDER BY u.name NULLS LAST LIMIT 2000`, { tenantId });
    },

    // ----- verifikasi AI -----
    /** Return verifikasi baru, atau null bila tindakan itu masih punya verifikasi terbuka atau sudah berubah (tutup, pindah pemilik, individu). */
    async createVerification(tenantId, { actionId, ownerUserId, dueDate, assignedBy }) {
      try {
        const rows = await write(
          `INSERT INTO ina_verifications (tenant_id, action_id, owner_user_id, due_date, assigned_by)
           SELECT a.tenant_id, a.id, a.owner_user_id, :dueDate, :assignedBy FROM ina_actions a
            WHERE a.tenant_id = :tenantId AND a.id = :actionId AND a.owner_user_id = :ownerUserId
              AND a.status IN ('new','in_progress') AND NOT a.involves_individual AND a.approval_status = 'approved'
           RETURNING id`,
          { tenantId, actionId, ownerUserId, dueDate: dueDate ?? null, assignedBy });
        // tindakan berubah di antara baca dan simpan (pemilik, status, atau individu): tidak ada yang dibuat
        if (!rows.length) return null;
        return ina.getVerification(tenantId, rows[0].id);
      } catch (e) { if (isUnique(e)) return null; throw e; }
    },
    async getVerification(tenantId, id) {
      return open(tenantId, await one(`SELECT ${VERIF_COLS} ${VERIF_FROM} WHERE v.tenant_id = :tenantId AND v.id = :id`, { tenantId, id }), VERIF_ENC);
    },
    async listVerifications(tenantId, { ownerUserId } = {}) {
      const rep = { tenantId };
      let sql = `SELECT ${VERIF_COLS} ${VERIF_FROM} WHERE v.tenant_id = :tenantId`;
      if (ownerUserId) { sql += ' AND v.owner_user_id = :ownerUserId'; rep.ownerUserId = ownerUserId; }
      return open(tenantId, await select(`${sql} ORDER BY v.created_at DESC LIMIT 500`, rep), VERIF_ENC);
    },
    async countPending(tenantId, ownerUserId) {
      return (await one(`SELECT count(*)::int AS n FROM ina_verifications
                          WHERE tenant_id = :tenantId AND owner_user_id = :ownerUserId AND status IN ('assigned','in_progress')`, { tenantId, ownerUserId })).n;
    },
    /** Pindah status hanya dari salah satu status `from`. Return true bila ada baris yang berubah. */
    async moveVerification(tenantId, id, from, to, extra = {}) {
      const sets = ['status = :to']; const rep = { tenantId, id, from, to };
      if (extra.consentVersion !== undefined) { sets.push('consent_at = now()', 'consent_version = :consentVersion', 'started_at = now()'); rep.consentVersion = extra.consentVersion; }
      if (extra.summary !== undefined) { sets.push('summary = :summary', 'reported_status = :reportedStatus', 'ai_provider = :aiProvider'); rep.summary = await enc(tenantId, extra.summary); rep.reportedStatus = extra.reportedStatus; rep.aiProvider = extra.aiProvider; }
      if (['completed', 'cancelled', 'withdrawn'].includes(to)) sets.push('ended_at = now()');
      const rows = await write(`UPDATE ina_verifications SET ${sets.join(', ')} WHERE tenant_id = :tenantId AND id = :id AND status IN (:from) RETURNING id`, rep);
      return rows.length > 0;
    },
    /**
     * Tambah giliran hanya selama verifikasi masih `in_progress` dan jawaban pemilik belum mencapai `maxHuman`.
     * Baris verifikasi dikunci, jadi giliran tidak bisa menyusul setelah ditarik/dibatalkan dan batas pertanyaan
     * tidak bisa dilewati oleh request bersamaan. Return true bila tersimpan.
     */
    async addTurn(tenantId, verificationId, speaker, text, { maxHuman } = {}) {
      const cipherText = await enc(tenantId, text);
      return sequelize.transaction(async (transaction) => {
        const [v] = await sequelize.query(
          `SELECT status FROM ina_verifications WHERE tenant_id = :tenantId AND id = :verificationId FOR UPDATE`,
          { replacements: { tenantId, verificationId }, type: QueryTypes.SELECT, transaction });
        if (!v || v.status !== 'in_progress') return false;
        if (speaker === 'human' && maxHuman) {
          const [c] = await sequelize.query(
            `SELECT count(*)::int AS n FROM ina_verification_turns WHERE verification_id = :verificationId AND speaker = 'human'`,
            { replacements: { verificationId }, type: QueryTypes.SELECT, transaction });
          if (c.n >= maxHuman) return false;
        }
        await sequelize.query('INSERT INTO ina_verification_turns (verification_id, speaker, text) VALUES (:verificationId, :speaker, :text)',
          { replacements: { verificationId, speaker, text: cipherText }, transaction });
        return true;
      });
    },
    /** Pemilik menarik diri: status dan penghapusan percakapan dalam satu transaksi. Return true bila berhasil. */
    async withdrawVerification(tenantId, verificationId) {
      return sequelize.transaction(async (transaction) => {
        const [rows] = await sequelize.query(
          `UPDATE ina_verifications SET status = 'withdrawn', ended_at = now()
            WHERE tenant_id = :tenantId AND id = :verificationId AND status IN ('assigned','in_progress') RETURNING id`,
          { replacements: { tenantId, verificationId }, transaction });
        if (!rows.length) return false;
        await sequelize.query('DELETE FROM ina_verification_turns WHERE verification_id = :verificationId', { replacements: { verificationId }, transaction });
        return true;
      });
    },
    async turns(tenantId, verificationId) {
      return open(tenantId, await select(
        `SELECT t.speaker, t.text, t.at FROM ina_verification_turns t
           JOIN ina_verifications v ON v.id = t.verification_id AND v.tenant_id = :tenantId
          WHERE t.verification_id = :verificationId ORDER BY t.id`, { tenantId, verificationId }), ['text']);
    },
  };

  return { ina };
}

module.exports = { createInaStores };
