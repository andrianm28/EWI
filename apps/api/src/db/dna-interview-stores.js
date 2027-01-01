'use strict';
// DN-1 wawancara AI Developmental Needs (spek docs/designs/dn1-wawancara-ai-dna.md §4, §8). Setiap query memfilter
// tenant_id. Giliran, ringkasan, alasan usulan, dan bukti skor dienkripsi per tenant (R2-3).
const { QueryTypes } = require('sequelize');
const { LOCATION_CHANGED, RECHECK_SECONDS } = require('../core/consent-texts/reconsent');
const { createRenewConsent } = require('./renew-consent');

const ASSIGNMENT_COLS = `a.id, a.job_role_id AS "jobRoleId", a.assignee_id AS "assigneeId", a.assigned_by AS "assignedBy", a.tier,
  a.parent_id AS "parentId", to_char(a.due_date, 'YYYY-MM-DD') AS "dueDate", a.duration_minutes AS "durationMinutes", a.status,
  a.consent_version AS "consentVersion", a.started_at AS "startedAt", a.summary_at AS "summaryAt", a.restart_count AS "restartCount",
  a.context_competency_ids AS "contextCompetencyIds", a.scoring_started_at AS "scoringStartedAt", a.scored_at AS "scoredAt",
  a.scoring_error AS "scoringError", a.completed_at AS "completedAt", a.created_at AS "createdAt"`;
const COMP_COLS = `c.id, c.code, c.name, c.definition, c.indicators, c.program_tier AS "programTier", c.required_score AS "requiredScore",
  c.retired_at AS "retiredAt"`;
const TIER_ORDER = `CASE c.program_tier WHEN 'basic' THEN 0 WHEN 'intermediate' THEN 1 WHEN 'advanced' THEN 2 ELSE 3 END`;
const NIL = '00000000-0000-0000-0000-000000000000';
const STALE = 'stale';
/** A6: klaim penilaian kedaluwarsa setelah ini (proses mati di tengah penilaian). Dipakai juga modul dna/interview. */
const SCORING_LEASE_MINUTES = 10;

const parseJson = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };

function createDnaInterviewStores(sequelize, { cipher } = {}) {
  if (!cipher) throw new Error('createDnaInterviewStores butuh cipher (R2-3)');
  const select = (sql, replacements = {}, transaction) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT, transaction });
  const one = async (sql, replacements, transaction) => (await select(sql, replacements, transaction))[0] || null;
  const returning = async (sql, replacements, transaction) => {
    const [rows] = await sequelize.query(sql, { replacements, transaction });
    return rows[0] || null;
  };
  const enc = async (tenantId, v) => (v === null || v === undefined || v === '' ? null : cipher.encrypt(tenantId, v));
  /** Jalankan fn dalam transaksi; fn mengembalikan nilai, atau melempar untuk rollback. */
  const tx = async (fn) => {
    const t = await sequelize.transaction();
    try { const out = await fn(t); await t.commit(); return out; } catch (e) { await t.rollback(); throw e; }
  };

  const store = {
    // --- Atasan pemilik dan tim (A1) ---
    /** Atasan (peran roles) dengan minimal satu bawahan langsung aktif berjabatan X, beserta ukuran tim jabatan X. */
    async listLeaders(tenantId, jobRoleId, roles) {
      return select(
        `SELECT u.id AS "userId", u.name, count(m.id)::int AS "teamTotal"
           FROM users u JOIN users m ON m.tenant_id = u.tenant_id AND m.supervisor_id = u.id AND m.status <> 'disabled' AND m.job_role_id = :jobRoleId
          WHERE u.tenant_id = :tenantId AND u.role IN (:roles) AND u.status <> 'disabled'
          GROUP BY u.id, u.name ORDER BY u.name NULLS LAST, u.id`, { tenantId, jobRoleId, roles });
    },
    /** Jabatan tempat userId menjadi atasan pemilik. */
    async leaderJobs(tenantId, userId) {
      return select(
        `SELECT DISTINCT jr.id AS "jobRoleId", jr.name AS "jobRoleName"
           FROM users m JOIN lna_job_roles jr ON jr.id = m.job_role_id AND jr.tenant_id = m.tenant_id
          WHERE m.tenant_id = :tenantId AND m.supervisor_id = :userId AND m.status <> 'disabled'
          ORDER BY jr.name`, { tenantId, userId });
    },
    /** Bawahan langsung aktif berjabatan X. */
    async teamFor(tenantId, leaderId, jobRoleId) {
      return select(
        `SELECT m.id AS "userId", m.name FROM users m
          WHERE m.tenant_id = :tenantId AND m.supervisor_id = :leaderId AND m.job_role_id = :jobRoleId AND m.status <> 'disabled'
          ORDER BY m.name NULLS LAST, m.id`, { tenantId, leaderId, jobRoleId });
    },

    /** Kompetensi Pareto: karyawan aktif berperan roles dengan jabatan X (HR menugaskan wawancara Pareto). */
    async employeesOfJob(tenantId, jobRoleId, roles) {
      return select(
        `SELECT u.id AS "userId", u.name FROM users u
          WHERE u.tenant_id = :tenantId AND u.job_role_id = :jobRoleId AND u.role IN (:roles) AND u.status <> 'disabled'
          ORDER BY u.name NULLS LAST, u.id`, { tenantId, jobRoleId, roles });
    },
    /** true bila userId masih punya penugasan berjalan (assigned/in_progress) di salah satu tier untuk jabatan X. */
    async hasOpenAssignment(tenantId, userId, jobRoleId, tiers) {
      return Boolean(await one(
        `SELECT 1 AS x FROM dna_assignments WHERE tenant_id = :tenantId AND assignee_id = :userId AND job_role_id = :jobRoleId
            AND tier IN (:tiers) AND status IN ('assigned','in_progress') LIMIT 1`, { tenantId, userId, jobRoleId, tiers }));
    },

    // --- Penugasan ---
    /** Penugasan terbaru (selain batal) per orang × tier × jabatan. Filter: jobRoleId, tier, assigneeIds, assignedBy. */
    async listAssignments(tenantId, { jobRoleId, tier, assigneeIds, assignedBy } = {}) {
      const rep = { tenantId };
      let sql = `SELECT DISTINCT ON (a.assignee_id, a.tier, a.job_role_id) ${ASSIGNMENT_COLS}, jr.name AS "jobRoleName", u.name AS "assigneeName"
                   FROM dna_assignments a JOIN lna_job_roles jr ON jr.id = a.job_role_id AND jr.tenant_id = a.tenant_id
                   JOIN users u ON u.id = a.assignee_id AND u.tenant_id = a.tenant_id
                  WHERE a.tenant_id = :tenantId AND a.status <> 'cancelled'`;
      if (jobRoleId) { sql += ' AND a.job_role_id = :jobRoleId'; rep.jobRoleId = jobRoleId; }
      if (tier) { sql += ' AND a.tier = :tier'; rep.tier = tier; }
      if (assigneeIds) { sql += ' AND a.assignee_id IN (:assigneeIds)'; rep.assigneeIds = assigneeIds.length ? assigneeIds : [NIL]; }
      if (assignedBy) { sql += ' AND a.assigned_by = :assignedBy'; rep.assignedBy = assignedBy; }
      return select(`${sql} ORDER BY a.assignee_id, a.tier, a.job_role_id, a.created_at DESC`, rep);
    },
    async getAssignment(tenantId, id) {
      return one(`SELECT ${ASSIGNMENT_COLS} FROM dna_assignments a WHERE a.tenant_id = :tenantId AND a.id = :id`, { tenantId, id });
    },
    /** Penugasan leader completed terbaru milik userId untuk jabatan X (parent penugasan tim). */
    async latestCompletedLeader(tenantId, userId, jobRoleId) {
      return one(`SELECT ${ASSIGNMENT_COLS} FROM dna_assignments a
                   WHERE a.tenant_id = :tenantId AND a.assignee_id = :userId AND a.job_role_id = :jobRoleId AND a.tier = 'leader' AND a.status = 'completed'
                   ORDER BY a.completed_at DESC LIMIT 1`, { tenantId, userId, jobRoleId });
    },
    /** Baris baru, atau null bila orang itu masih punya penugasan berjalan di tier + jabatan yang sama. */
    async createAssignment(tenantId, a) {
      return returning(
        `INSERT INTO dna_assignments AS a (tenant_id, job_role_id, assignee_id, assigned_by, tier, parent_id, due_date, duration_minutes)
         SELECT :tenantId, :jobRoleId, u.id, :assignedBy, :tier, :parentId, :dueDate, :durationMinutes
           FROM users u WHERE u.tenant_id = :tenantId AND u.id = :assigneeId AND u.status <> 'disabled'
         ON CONFLICT (tenant_id, assignee_id, tier, job_role_id) WHERE status IN ('assigned','in_progress') DO NOTHING
         RETURNING ${ASSIGNMENT_COLS}`,
        { tenantId, jobRoleId: a.jobRoleId, assigneeId: a.assigneeId, assignedBy: a.assignedBy, tier: a.tier, parentId: a.parentId ?? null, dueDate: a.dueDate, durationMinutes: a.durationMinutes });
    },
    async cancelAssignment(tenantId, id) {
      return returning(
        `UPDATE dna_assignments AS a SET status = 'cancelled', updated_at = now()
          WHERE a.tenant_id = :tenantId AND a.id = :id AND a.status = 'assigned' RETURNING ${ASSIGNMENT_COLS}`, { tenantId, id });
    },

    // --- Kamus dan potret (A3) ---
    /** Kompetensi jabatan aktif X untuk potret: urut tingkat, kode, nama. total = jumlah sebelum dibatasi. */
    async snapshotCompetencies(tenantId, jobRoleId, limit) {
      const rows = await select(
        `SELECT ${COMP_COLS} FROM lna_competencies c
          WHERE c.tenant_id = :tenantId AND c.job_role_id = :jobRoleId AND c.kind = 'job' AND c.retired_at IS NULL
          ORDER BY ${TIER_ORDER}, c.code NULLS LAST, c.name, c.id`, { tenantId, jobRoleId });
      return { rows: rows.slice(0, limit), total: rows.length };
    },
    /** Kompetensi menurut daftar id, urutan dipertahankan, termasuk yang pensiun (retiredAt terisi). */
    async competenciesByIds(tenantId, ids) {
      if (!ids || !ids.length) return [];
      const rows = await select(`SELECT ${COMP_COLS} FROM lna_competencies c WHERE c.tenant_id = :tenantId AND c.id IN (:ids)`, { tenantId, ids });
      const byId = new Map(rows.map((r) => [r.id, r]));
      return ids.map((id) => byId.get(id)).filter(Boolean);
    },

    // --- Sesi peserta ---
    async startInterview(tenantId, id, { consentVersion, competencyIds }) {
      return returning(
        `UPDATE dna_assignments AS a SET status = 'in_progress', consent_version = :consentVersion, consent_at = now(), started_at = now(),
                context_competency_ids = CAST(:ids AS uuid[]), updated_at = now()
          WHERE a.tenant_id = :tenantId AND a.id = :id AND a.status = 'assigned' RETURNING ${ASSIGNMENT_COLS}`,
        { tenantId, id, consentVersion, ids: `{${competencyIds.join(',')}}` });
    },
    /** RV-1.4: setuju ulang. Usulan skor yang tertahan kembali ke antrean di UPDATE yang sama. */
    renewConsent: createRenewConsent(sequelize, 'dna_assignments', { also: 'updated_at = now(), scoring_error = NULL' }),
    async listTurns(tenantId, assignmentId) {
      const rows = await select(`SELECT t.position, t.role, t.theme, t.text, t.options FROM dna_interview_turns t
                                  WHERE t.tenant_id = :tenantId AND t.assignment_id = :assignmentId ORDER BY t.position`, { tenantId, assignmentId });
      await cipher.open(tenantId, rows, ['text', 'options']);
      return rows.map((r) => ({ ...r, options: r.options ? JSON.parse(r.options) : null }));
    },
    /** Sisip giliran di bawah kunci baris (pola B10 insertTurn). Keadaan berubah atau kalah balapan -> null. */
    async insertTurn(tenantId, assignmentId, { position, role, theme, text, options, restartCount }) {
      return tx(async (t) => {
        const locked = await one(
          `SELECT a.id FROM dna_assignments a
            WHERE a.tenant_id = :tenantId AND a.id = :assignmentId AND a.status = 'in_progress' AND a.summary_at IS NULL AND a.restart_count = :restartCount
            FOR UPDATE`, { tenantId, assignmentId, restartCount }, t);
        if (!locked) return null;
        const { n } = await one('SELECT count(*)::int AS n FROM dna_interview_turns WHERE tenant_id = :tenantId AND assignment_id = :assignmentId', { tenantId, assignmentId }, t);
        if (n !== position - 1) return null;
        await sequelize.query(
          `INSERT INTO dna_interview_turns (tenant_id, assignment_id, position, role, theme, text, options)
           VALUES (:tenantId, :assignmentId, :position, :role, :theme, :text, :options)`,
          { replacements: {
            tenantId, assignmentId, position, role, theme,
            text: await cipher.encrypt(tenantId, text), options: options ? await cipher.encrypt(tenantId, JSON.stringify(options)) : null,
          }, transaction: t });
        return { position };
      });
    },
    async saveSummary(tenantId, id, { summary, restartCount }) {
      const row = await returning(
        `UPDATE dna_assignments AS a SET summary = :summary, summary_at = now(), updated_at = now()
          WHERE a.tenant_id = :tenantId AND a.id = :id AND a.status = 'in_progress' AND a.summary_at IS NULL AND a.restart_count = :restartCount
          RETURNING a.id`, { tenantId, id, restartCount, summary: await cipher.encrypt(tenantId, JSON.stringify(summary)) });
      return !!row;
    },
    /** Ringkasan terdekripsi { themes, proposals? } atau null. */
    async getSummary(tenantId, id) {
      const row = await one('SELECT a.summary FROM dna_assignments a WHERE a.tenant_id = :tenantId AND a.id = :id', { tenantId, id });
      if (!row || !row.summary) return null;
      const [opened] = await cipher.open(tenantId, [row], ['summary']);
      return parseJson(opened.summary);
    },
    /**
     * Konfirmasi: completed. Untuk leader, usulan dari ringkasan disalin ke dna_dictionary_proposals setelah membuang
     * yang kompetensinya sudah tidak ada atau pensiun di kamus X. Return { row, proposals } atau null bila keadaan berubah.
     */
    async confirm(tenantId, id) {
      return tx(async (t) => {
        const row = await returning(
          `UPDATE dna_assignments AS a SET status = 'completed', completed_at = now(), updated_at = now()
            WHERE a.tenant_id = :tenantId AND a.id = :id AND a.status = 'in_progress' AND a.summary_at IS NOT NULL
            RETURNING ${ASSIGNMENT_COLS}, a.summary`, { tenantId, id }, t);
        if (!row) return null;
        const [opened] = await cipher.open(tenantId, [row], ['summary']);
        const { summary, ...assignment } = opened;
        let proposals = 0;
        if (assignment.tier === 'leader') {
          const list = (parseJson(summary) || {}).proposals || [];
          proposals = await store.insertDictionaryProposals(tenantId, assignment.id, assignment.jobRoleId, list, { transaction: t });
        }
        return { row: assignment, proposals };
      });
    },
    async restart(tenantId, id, { maxRestarts }) {
      return tx(async (t) => {
        const row = await returning(
          `UPDATE dna_assignments AS a SET restart_count = a.restart_count + 1, summary = NULL, summary_at = NULL, updated_at = now()
            WHERE a.tenant_id = :tenantId AND a.id = :id AND a.status = 'in_progress' AND a.restart_count < :maxRestarts
            RETURNING ${ASSIGNMENT_COLS}`, { tenantId, id, maxRestarts }, t);
        if (!row) return null;
        await sequelize.query('DELETE FROM dna_interview_turns WHERE tenant_id = :tenantId AND assignment_id = :id', { replacements: { tenantId, id }, transaction: t });
        return row;
      });
    },

    // --- Usulan kamus (A5) ---
    /**
     * Sisip usulan. list: [{ kind, competencyId, name?, competencyName?, programTier, requiredScore, reason }].
     * change/retire yang kompetensinya tidak ada, bukan kamus X, atau pensiun dibuang. Return jumlah tersimpan.
     */
    async insertDictionaryProposals(tenantId, assignmentId, jobRoleId, list, { transaction } = {}) {
      const ids = [...new Set(list.filter((p) => p.kind !== 'add').map((p) => p.competencyId).filter(Boolean))];
      const live = new Map((ids.length ? await select(
        `SELECT c.id, c.name FROM lna_competencies c
          WHERE c.tenant_id = :tenantId AND c.id IN (:ids) AND c.job_role_id = :jobRoleId AND c.kind = 'job' AND c.retired_at IS NULL`,
        { tenantId, ids, jobRoleId }, transaction) : []).map((c) => [c.id, c.name]));
      let n = 0;
      for (const p of list) {
        const isAdd = p.kind === 'add';
        if (!isAdd && !live.has(p.competencyId)) continue;
        const competencyName = isAdd ? p.name : live.get(p.competencyId);
        if (!competencyName) continue;
        await sequelize.query(
          `INSERT INTO dna_dictionary_proposals (tenant_id, assignment_id, job_role_id, kind, competency_id, competency_name, name, program_tier, required_score, reason)
           VALUES (:tenantId, :assignmentId, :jobRoleId, :kind, :competencyId, :competencyName, :name, :programTier, :requiredScore, :reason)`,
          { replacements: {
            tenantId, assignmentId, jobRoleId, kind: p.kind, competencyId: isAdd ? null : p.competencyId, competencyName,
            name: p.kind === 'retire' ? null : (p.name ?? null), programTier: p.kind === 'retire' ? null : (p.programTier ?? null),
            requiredScore: p.kind === 'retire' ? null : (p.requiredScore ?? null), reason: await enc(tenantId, p.reason),
          }, transaction });
        n += 1;
      }
      return n;
    },
    async pendingDictionaryCount(tenantId, jobRoleId) {
      const { n } = await one(`SELECT count(*)::int AS n FROM dna_dictionary_proposals
                                WHERE tenant_id = :tenantId AND job_role_id = :jobRoleId AND status = 'pending'`, { tenantId, jobRoleId });
      return n;
    },
    async listDictionaryProposals(tenantId, jobRoleId, status) {
      const rows = await select(
        `SELECT p.id, p.kind, p.status, p.competency_id AS "competencyId", p.competency_name AS "competencyName", p.name,
                p.program_tier AS "programTier", p.required_score AS "requiredScore", p.reason, p.created_at AS "createdAt",
                a.assignee_id AS "proposerId", u.name AS "proposerName",
                c.name AS "curName", c.program_tier AS "curTier", c.required_score AS "curScore"
           FROM dna_dictionary_proposals p JOIN dna_assignments a ON a.id = p.assignment_id AND a.tenant_id = p.tenant_id
           JOIN users u ON u.id = a.assignee_id AND u.tenant_id = a.tenant_id
           LEFT JOIN lna_competencies c ON c.id = p.competency_id AND c.tenant_id = p.tenant_id
          WHERE p.tenant_id = :tenantId AND p.job_role_id = :jobRoleId AND p.status = :status
          ORDER BY lower(p.competency_name), p.created_at, p.id`, { tenantId, jobRoleId, status });
      await cipher.open(tenantId, rows, ['reason']);
      return rows.map((r) => ({
        id: r.id, kind: r.kind, status: r.status, competencyId: r.competencyId, competencyName: r.competencyName,
        current: r.kind === 'add' || !r.curName ? null : { name: r.curName, programTier: r.curTier, requiredScore: r.curScore },
        proposed: { name: r.name, programTier: r.programTier, requiredScore: r.requiredScore },
        reason: r.reason || null, proposer: { userId: r.proposerId, name: r.proposerName }, createdAt: r.createdAt,
      }));
    },
    async getDictionaryProposal(tenantId, id) {
      return one(`SELECT p.id, p.job_role_id AS "jobRoleId", p.kind, p.status FROM dna_dictionary_proposals p
                   WHERE p.tenant_id = :tenantId AND p.id = :id`, { tenantId, id });
    },
    /**
     * A5 dalam satu transaksi. Return { status, competencyId } atau null bila usulan bukan pending (kalah balapan).
     * defaults: nilai bawaan kompetensi baru { requiredScore, importance }.
     */
    async decideDictionaryProposal(tenantId, id, { decision, userId, defaults }) {
      return tx(async (t) => {
        const target = decision === 'accept' ? 'accepted' : 'rejected';
        // kunci kamus DULU, baru kunci baris usulan: urutan yang sama di semua transaksi mencegah deadlock (40P01)
        // saat dua usulan untuk kompetensi yang sama diterima bersamaan
        const head = await one('SELECT job_role_id AS "jobRoleId" FROM dna_dictionary_proposals WHERE tenant_id = :tenantId AND id = :id', { tenantId, id }, t);
        if (!head) return null;
        await sequelize.query(`SELECT pg_advisory_xact_lock(hashtext('dna-dictionary:' || :tenantId || ':' || :jobRoleId))`,
          { replacements: { tenantId, jobRoleId: head.jobRoleId }, transaction: t });
        const p = await returning(
          `UPDATE dna_dictionary_proposals SET status = :target, decided_by = :userId, decided_at = now()
            WHERE tenant_id = :tenantId AND id = :id AND status = 'pending'
            RETURNING id, job_role_id AS "jobRoleId", kind, competency_id AS "competencyId", name, program_tier AS "programTier", required_score AS "requiredScore"`,
          { tenantId, id, target, userId }, t);
        if (!p) return null;
        if (decision !== 'accept') return { status: 'rejected', competencyId: p.competencyId };
        const markStale = async () => {
          await sequelize.query(`UPDATE dna_dictionary_proposals SET status = '${STALE}' WHERE tenant_id = :tenantId AND id = :id`, { replacements: { tenantId, id }, transaction: t });
          return { status: STALE, competencyId: p.competencyId };
        };
        let competencyId = p.competencyId;
        if (p.kind === 'add') {
          const dup = await one(
            `SELECT c.id FROM lna_competencies c WHERE c.tenant_id = :tenantId AND c.job_role_id = :jobRoleId AND c.kind = 'job'
                AND lower(trim(c.name)) = lower(trim(:name)) FOR UPDATE`, { tenantId, jobRoleId: p.jobRoleId, name: p.name }, t);
          if (dup) return markStale();
          const created = await returning(
            `INSERT INTO lna_competencies (tenant_id, job_role_id, kind, name, indicators, source, required_score, importance, program_tier)
             VALUES (:tenantId, :jobRoleId, 'job', :name, '[]'::jsonb, 'hr_rule', :requiredScore, :importance, :programTier) RETURNING id`,
            { tenantId, jobRoleId: p.jobRoleId, name: p.name, requiredScore: p.requiredScore ?? defaults.requiredScore, importance: defaults.importance, programTier: p.programTier }, t);
          competencyId = created.id;
          await sequelize.query('UPDATE dna_dictionary_proposals SET created_competency_id = :cid WHERE tenant_id = :tenantId AND id = :id',
            { replacements: { tenantId, id, cid: competencyId }, transaction: t });
        } else {
          const c = p.competencyId ? await one(
            `SELECT c.id FROM lna_competencies c WHERE c.tenant_id = :tenantId AND c.id = :cid AND c.retired_at IS NULL FOR UPDATE`,
            { tenantId, cid: p.competencyId }, t) : null;
          if (!c) return markStale();
          if (p.kind === 'retire') {
            // Kompetensi Pareto: kompetensi pensiun keluar dari daftar Pareto (aktif lagi tidak mengembalikan peringkat)
            await sequelize.query('UPDATE lna_competencies SET retired_at = now(), retired_by = :userId, pareto_rank = NULL WHERE tenant_id = :tenantId AND id = :cid',
              { replacements: { tenantId, cid: c.id, userId }, transaction: t });
          } else {
            if (p.name) {
              const clash = await one(
                `SELECT c.id FROM lna_competencies c WHERE c.tenant_id = :tenantId AND c.job_role_id = :jobRoleId AND c.kind = 'job'
                    AND c.id <> :cid AND lower(trim(c.name)) = lower(trim(:name))`, { tenantId, jobRoleId: p.jobRoleId, cid: c.id, name: p.name }, t);
              if (clash) return markStale();
            }
            const sets = []; const rep = { tenantId, cid: c.id };
            if (p.name) { sets.push('name = :name'); rep.name = p.name; }
            if (p.programTier) { sets.push('program_tier = :programTier'); rep.programTier = p.programTier; }
            if (p.requiredScore !== null && p.requiredScore !== undefined) { sets.push('required_score = :requiredScore'); rep.requiredScore = p.requiredScore; }
            if (sets.length) await sequelize.query(`UPDATE lna_competencies SET ${sets.join(', ')} WHERE tenant_id = :tenantId AND id = :cid`, { replacements: rep, transaction: t });
          }
          // usulan pending lain untuk kompetensi yang sama tidak lagi berlaku
          await sequelize.query(
            `UPDATE dna_dictionary_proposals SET status = '${STALE}' WHERE tenant_id = :tenantId AND competency_id = :cid AND status = 'pending' AND id <> :id`,
            { replacements: { tenantId, cid: c.id, id }, transaction: t });
        }
        // accept apa pun mereset pengesahan seluruh kamus X
        await sequelize.query(
          `UPDATE lna_competencies SET approved_at = NULL, approved_by = NULL
            WHERE tenant_id = :tenantId AND job_role_id = :jobRoleId AND kind = 'job' AND retired_at IS NULL`,
          { replacements: { tenantId, jobRoleId: p.jobRoleId }, transaction: t });
        return { status: 'accepted', competencyId };
      });
    },

    // --- Penilaian dan usulan skor (A6) ---
    /** Klaim penilaian; return penugasan atau null bila tidak memenuhi syarat atau sedang dinilai. */
    async claimScoring(tenantId, id, leaseMinutes = SCORING_LEASE_MINUTES) {
      return returning(
        `UPDATE dna_assignments AS a SET scoring_started_at = now(), scoring_error = NULL, updated_at = now()
          WHERE a.tenant_id = :tenantId AND a.id = :id AND a.tier IN ('employee','pareto') AND a.status = 'completed' AND a.scored_at IS NULL
            AND (a.scoring_started_at IS NULL OR a.scoring_started_at < now() - make_interval(mins => :lease))
          RETURNING ${ASSIGNMENT_COLS}`, { tenantId, id, lease: leaseMinutes });
    },
    async failScoring(tenantId, id, code) {
      await sequelize.query(
        `UPDATE dna_assignments SET scoring_started_at = NULL, scoring_error = :code, updated_at = now()
          WHERE tenant_id = :tenantId AND id = :id AND scored_at IS NULL`, { replacements: { tenantId, id, code: String(code).slice(0, 64) } });
    },
    /** Sisip usulan dan isi scored_at dalam satu transaksi bersyarat. items: [{ competencyId, score, scoreSecond, agreement, confidence, evidence }]. */
    async saveScores(tenantId, assignment, items) {
      return tx(async (t) => {
        const row = await returning(
          `UPDATE dna_assignments SET scored_at = now(), scoring_error = NULL, updated_at = now()
            WHERE tenant_id = :tenantId AND id = :id AND scored_at IS NULL RETURNING id`, { tenantId, id: assignment.id }, t);
        if (!row) return false;
        if (items.length) {
          await sequelize.query(
            `UPDATE dna_score_proposals SET status = 'superseded'
              WHERE tenant_id = :tenantId AND user_id = :userId AND competency_id IN (:ids) AND status = 'pending'`,
            { replacements: { tenantId, userId: assignment.assigneeId, ids: items.map((x) => x.competencyId) }, transaction: t });
        }
        for (const x of items) {
          await sequelize.query(
            `INSERT INTO dna_score_proposals (tenant_id, assignment_id, job_role_id, user_id, competency_id, score, score_second, agreement, confidence, evidence)
             VALUES (:tenantId, :assignmentId, :jobRoleId, :userId, :competencyId, :score, :scoreSecond, :agreement, :confidence, :evidence)
             ON CONFLICT (assignment_id, competency_id) DO NOTHING`,
            { replacements: {
              tenantId, assignmentId: assignment.id, jobRoleId: assignment.jobRoleId, userId: assignment.assigneeId, competencyId: x.competencyId,
              score: x.score, scoreSecond: x.scoreSecond ?? null, agreement: x.agreement, confidence: x.confidence ?? null, evidence: await enc(tenantId, x.evidence),
            }, transaction: t });
        }
        return true;
      });
    },
    async listScoreProposals(tenantId, jobRoleId, status) {
      const rows = await select(
        `SELECT p.id, p.user_id AS "userId", u.name AS "userName", c.id AS "competencyId", c.code, c.name AS "competencyName", c.program_tier AS "programTier",
                p.score, p.score_second AS "scoreSecond", p.agreement, p.confidence::float8 AS confidence, p.evidence, a.completed_at AS "completedAt",
                cur.score AS "curScore", cur.source AS "curSource", cur.assessed_at AS "curAssessedAt"
           FROM dna_score_proposals p JOIN users u ON u.id = p.user_id AND u.tenant_id = p.tenant_id
           JOIN lna_competencies c ON c.id = p.competency_id AND c.tenant_id = p.tenant_id
           JOIN dna_assignments a ON a.id = p.assignment_id AND a.tenant_id = p.tenant_id
           LEFT JOIN LATERAL (SELECT x.score, x.source, COALESCE(x.assessed_at, x.created_at) AS assessed_at FROM lna_assessments x
                               WHERE x.tenant_id = p.tenant_id AND x.user_id = p.user_id AND x.competency_id = p.competency_id
                               ORDER BY COALESCE(x.assessed_at, x.created_at) DESC, x.created_at DESC LIMIT 1) cur ON true
          WHERE p.tenant_id = :tenantId AND p.job_role_id = :jobRoleId AND p.status = :status
          ORDER BY u.name NULLS LAST, p.user_id, ${TIER_ORDER}, c.code NULLS LAST, c.name`, { tenantId, jobRoleId, status });
      await cipher.open(tenantId, rows, ['evidence']);
      return rows.map((r) => ({
        id: r.id, user: { id: r.userId, name: r.userName },
        competency: { id: r.competencyId, code: r.code, name: r.competencyName, programTier: r.programTier },
        score: r.score, scoreSecond: r.scoreSecond, agreement: r.agreement, confidence: r.confidence, evidence: r.evidence || null,
        current: r.curScore === null || r.curScore === undefined ? null : { score: Number(r.curScore), source: r.curSource, assessedAt: r.curAssessedAt },
        completedAt: r.completedAt,
      }));
    },
    /**
     * Setujui satu usulan skor. Return { ok: true, assessmentId, userId } | { ok: false, reason } (usulan tetap/sudah
     * diputus). Kompetensi pensiun atau karyawan pindah jabatan -> ditolak tanpa mengubah status.
     */
    async approveScore(tenantId, id, { userId, assessor }) {
      return tx(async (t) => {
        const p = await one(
          `SELECT p.id, p.user_id AS "userId", p.competency_id AS "competencyId", p.job_role_id AS "jobRoleId", p.score, p.confidence, p.evidence,
                  a.completed_at AS "completedAt", c.retired_at AS "retiredAt", u.job_role_id AS "userJobRoleId"
             FROM dna_score_proposals p JOIN dna_assignments a ON a.id = p.assignment_id AND a.tenant_id = p.tenant_id
             JOIN lna_competencies c ON c.id = p.competency_id AND c.tenant_id = p.tenant_id
             JOIN users u ON u.id = p.user_id AND u.tenant_id = p.tenant_id
            WHERE p.tenant_id = :tenantId AND p.id = :id AND p.status = 'pending' FOR UPDATE OF p`, { tenantId, id }, t);
        if (!p) return { ok: false, reason: 'Usulan tidak ditemukan atau sudah diputus' };
        if (p.retiredAt) return { ok: false, reason: 'Kompetensi sudah dipensiunkan' };
        if (p.userJobRoleId !== p.jobRoleId) return { ok: false, reason: 'Karyawan sudah tidak memegang jabatan ini' };
        // bukti sudah terenkripsi: disalin apa adanya (kunci tenant yang sama)
        const a = await returning(
          `INSERT INTO lna_assessments (tenant_id, user_id, competency_id, session_id, score, confidence, evidence, source, assessor, assessed_at)
           VALUES (:tenantId, :userId, :competencyId, NULL, :score, :confidence, :evidence, 'ai_interview', :assessor, :assessedAt) RETURNING id`,
          { tenantId, userId: p.userId, competencyId: p.competencyId, score: p.score, confidence: p.confidence, evidence: p.evidence, assessor, assessedAt: p.completedAt }, t);
        // Kompetensi Pareto §6.4.5: skor yang mencapai target menyelesaikan rencana Pareto terbuka kompetensi itu
        const [closed] = await sequelize.query(
          `UPDATE lna_training_plan_items p SET status = 'completed', updated_at = now()
             FROM lna_competencies c
            WHERE p.tenant_id = :tenantId AND p.user_id = :userId AND p.competency_id = :competencyId AND p.origin = 'pareto'
              AND p.status IN ('requested','new','in_progress') AND c.id = p.competency_id AND c.tenant_id = p.tenant_id
              AND :score >= COALESCE(c.required_score, 3) RETURNING p.id`,
          { replacements: { tenantId, userId: p.userId, competencyId: p.competencyId, score: p.score }, transaction: t });
        await sequelize.query(
          `UPDATE dna_score_proposals SET status = 'approved', assessment_id = :aid, decided_by = :userId, decided_at = now()
            WHERE tenant_id = :tenantId AND id = :id`, { replacements: { tenantId, id, aid: a.id, userId }, transaction: t });
        return { ok: true, assessmentId: a.id, userId: p.userId, completedPlanIds: closed.map((r) => r.id) };
      });
    },
    async rejectScore(tenantId, id, { userId }) {
      return returning(
        `UPDATE dna_score_proposals SET status = 'rejected', decided_by = :userId, decided_at = now()
          WHERE tenant_id = :tenantId AND id = :id AND status = 'pending' RETURNING id, user_id AS "userId"`, { tenantId, id, userId });
    },
    async unscored(tenantId, jobRoleId) {
      return select(
        `SELECT a.id, a.assignee_id AS "userId", u.name AS "userName", a.completed_at AS "completedAt", a.scoring_error AS "scoringError"
           FROM dna_assignments a JOIN users u ON u.id = a.assignee_id AND u.tenant_id = a.tenant_id
          WHERE a.tenant_id = :tenantId AND a.job_role_id = :jobRoleId AND a.tier IN ('employee','pareto') AND a.status = 'completed' AND a.scored_at IS NULL
            -- yang sedang dinilai (klaim masih segar) belum "gagal"
            AND (a.scoring_error IS NOT NULL OR a.scoring_started_at IS NULL OR a.scoring_started_at < now() - make_interval(mins => :lease))
          ORDER BY a.completed_at, a.id`, { tenantId, jobRoleId, lease: SCORING_LEASE_MINUTES });
    },
    /** Penugasan employee selesai yang belum dinilai dan tidak sedang diklaim (penyapu). Yang tertahan (RV-1.4) diperiksa lagi tiap jam. */
    async scoringBacklog(limit = 50) {
      return select(
        `SELECT a.tenant_id AS "tenantId", a.id, a.tier FROM dna_assignments a
          WHERE a.tier IN ('employee','pareto') AND a.status = 'completed' AND a.scored_at IS NULL
            AND (a.scoring_error IS NULL OR (a.scoring_error = :held AND a.updated_at < now() - make_interval(secs => :recheck)))
            AND (a.scoring_started_at IS NULL OR a.scoring_started_at < now() - make_interval(mins => :lease))
          ORDER BY a.completed_at LIMIT :limit`, { limit, lease: SCORING_LEASE_MINUTES, held: LOCATION_CHANGED, recheck: RECHECK_SECONDS });
    },
    async pendingCounts(tenantId, jobRoleId) {
      return one(
        `SELECT (SELECT count(*)::int FROM dna_dictionary_proposals WHERE tenant_id = :tenantId AND job_role_id = :jobRoleId AND status = 'pending') AS "dictionaryProposalsPending",
                (SELECT count(*)::int FROM dna_score_proposals WHERE tenant_id = :tenantId AND job_role_id = :jobRoleId AND status = 'pending') AS "scoreProposalsPending",
                (SELECT count(*)::int FROM dna_assignments WHERE tenant_id = :tenantId AND job_role_id = :jobRoleId AND tier IN ('employee','pareto')
                    AND status = 'completed' AND scored_at IS NULL) AS unscored`, { tenantId, jobRoleId });
    },

    // --- PK-15: ekspor ---
    async exportFor(tenantId, userId, { withSummary = false } = {}) {
      const rows = await select(
        `SELECT ${ASSIGNMENT_COLS}, jr.name AS "jobRoleName", a.summary FROM dna_assignments a
           JOIN lna_job_roles jr ON jr.id = a.job_role_id AND jr.tenant_id = a.tenant_id
          WHERE a.tenant_id = :tenantId AND a.assignee_id = :userId ORDER BY a.created_at`, { tenantId, userId });
      if (withSummary) await cipher.open(tenantId, rows, ['summary']);
      return rows.map((a) => ({
        id: a.id, tier: a.tier, jobRoleId: a.jobRoleId, jobRoleName: a.jobRoleName, status: a.status, dueDate: a.dueDate,
        createdAt: a.createdAt, completedAt: a.completedAt,
        ...(withSummary ? { summary: (() => { const s = parseJson(a.summary); return s ? { themes: s.themes || [] } : null; })() } : {}),
      }));
    },
  };
  return { dnaInterview: store };
}

module.exports = { createDnaInterviewStores, SCORING_LEASE_MINUTES };
