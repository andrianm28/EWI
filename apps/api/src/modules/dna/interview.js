'use strict';
// DN-1 wawancara AI Developmental Needs. Spek: docs/designs/dn1-wawancara-ai-dna.md (§6 endpoint, §8 aturan A1-A10).
// Dua tahap (K2): atasan pemilik jabatan memvalidasi kamus (usulan perubahan, HR memutus per butir, K3), lalu karyawan
// menceritakan posisinya pada modul Basic/Intermediate/Advanced (usulan skor, masuk gap setelah HR setujui, K4).
// Penugasan berjenjang HR -> atasan -> tim (K5). Sesi = penugasan; transkrip hanya untuk peserta (PO-6).
const express = require('express');
const { ROLES } = require('../../core/rbac');
const { FLAGS, requireFlag } = require('../../core/flags');
const { badRequest, notFound, HttpError, logAiFailure } = require('../../core/errors');
const { needsReconsent, sessionConsent, reconsent, resultHeldError, LOCATION_CHANGED } = require('../../core/consent-texts/reconsent');
const { DNA_THEMES, paretoThemes } = require('../../ai/prompts');
const { AiError } = require('../../ai/errors');
const { callAi, callAiOr502 } = require('../interviews/ai-calls');
const { combineAssessments } = require('../interviews/analysis');
const { createBackgroundQueue } = require('../../core/background-queue');
const v = require('../imports/values');
const { SCORING_LEASE_MINUTES } = require('../../db/dna-interview-stores');
const { isUuid } = require('./development-routes');
const { paretoSettings, gapPercent } = require('./pareto');

const LEADER_ROLES = [ROLES.SUPERVISOR, ROLES.PIMPINAN, ROLES.ROLE_LEADER];
const TIERS = ['leader', 'employee', 'pareto'];
const CONSENT_KIND = { leader: 'dna-validasi', employee: 'dna-posisi', pareto: 'dna-pareto' }; // RV-1.4: jenis teks persetujuan
// Kompetensi Pareto: flag per tier. leader/employee = DN-1 (dna.interview); pareto = dna.pareto
const TIER_FLAG = { leader: FLAGS.DNA_INTERVIEW, employee: FLAGS.DNA_INTERVIEW, pareto: FLAGS.DNA_PARETO };
const EMPLOYEE_ROLES = ['learner', 'supervisor', 'role_leader', 'sme']; // sama dengan B4 A13
const SCORED_TIERS = ['employee', 'pareto'];
const PARETO_DURATION = 15;
const MAX_ASSIGNEES = 200;
const MAX_DECISIONS = 200;
const MAX_SNAPSHOT = 60;
const MAX_RESTARTS = 1;
const MAX_ANSWER = 2000;
const MAX_EVIDENCE = 300;
const QUESTION_COUNT = 4;
/** Jumlah pertanyaan: 4 untuk DN-1; wawancara Pareto satu per kompetensi potret. */
const questionCountOf = (a) => (a.tier === 'pareto' ? (a.contextCompetencyIds || []).length : QUESTION_COUNT);
/** Tema giliran ke-n (mulai 0). */
const themeAt = (a, n) => (a.tier === 'pareto' ? `p${n + 1}` : DNA_THEMES[a.tier][n]);
const DEFAULTS = { requiredScore: 3, importance: 3 }; // sama dengan toCompetency di dna/index.js

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const invalidState = (msg) => new HttpError(409, 'INVALID_STATE', msg);
const answerCountOf = (turns) => turns.filter((t) => t.role === 'participant').length;
const plainTurns = (turns) => turns.map(({ role, theme, text }) => ({ role, theme, text }));
const publicTurn = (t) => ({ role: t.role, theme: t.theme, text: t.text, options: t.role === 'ai' ? t.options || [] : null });
const publicAssignment = (a) => (a ? {
  id: a.id, tier: a.tier, jobRoleId: a.jobRoleId, jobRoleName: a.jobRoleName, status: a.status, dueDate: a.dueDate,
  durationMinutes: a.durationMinutes, completedAt: a.completedAt,
} : null);
// Super Admin tidak sampai ke sini: seluruh /api/dna ditolak denyEmployeeContent (app.js), jadi hanya HR tenant
const isHr = (req) => req.user.role === ROLES.HR_ADMIN;
const isLeaderRole = (req) => LEADER_ROLES.includes(req.user.role);

function stepOf(a) {
  if (a.status === 'assigned') return 'consent';
  if (a.status === 'completed') return 'done';
  if (a.status === 'cancelled') return 'cancelled';
  return a.summaryAt ? 'summary' : 'chat';
}

const omitNull = (o) => Object.fromEntries(Object.entries(o).filter(([, x]) => x !== null && x !== undefined));

/** Usulan ringkasan atasan untuk layar peserta: nilai sekarang (dari kamus) -> usulan. */
function proposalView(p, byId) {
  if (p.kind === 'add') {
    return { kind: 'add', competencyName: p.name, current: null, proposed: omitNull({ name: p.name, programTier: p.programTier, requiredScore: p.requiredScore }), reason: p.reason || null };
  }
  const c = byId.get(p.competencyId);
  return {
    kind: p.kind,
    competencyName: c ? c.name : null,
    current: c ? { programTier: c.programTier, requiredScore: c.requiredScore } : null,
    proposed: p.kind === 'retire' ? {} : omitNull({ name: p.name, programTier: p.programTier, requiredScore: p.requiredScore }),
    reason: p.reason || null,
  };
}

/**
 * Penilaian karyawan di latar (A6): klaim bersyarat, dua kali assessCompetencies, usulan skor pending.
 * drain() dipakai test; sweep() dipakai server untuk penugasan yang tertinggal (proses mati di tengah penilaian).
 */
function createDnaScoring({ stores, ai, aiConfig = {}, consentTexts, flags = null, logger = console }) {
  const queue = createBackgroundQueue({ onError: (e, key) => logger.error(`[dna-scoring] ${key} gagal:`, (e && e.message) || String(e)) });

  async function score(tenantId, id, claimed = null) {
    const a = claimed || await stores.dnaInterview.claimScoring(tenantId, id);
    if (!a) return false;
    try {
      const snapshot = await stores.dnaInterview.competenciesByIds(tenantId, a.contextCompetencyIds || []);
      const competencies = snapshot.filter((c) => !c.retiredAt && c.programTier)
        // tanpa requiredScore: target tidak boleh menggiring skor (§5)
        .map((c) => ({ id: c.id, name: c.name, definition: c.definition, indicators: c.indicators }));
      if (!competencies.length) return stores.dnaInterview.saveScores(tenantId, a, []);
      // RV-1.4: AI server ini tidak berada di lokasi yang disetujui karyawan -> tertahan sampai ia setuju ulang
      if (!(await consentTexts.locationAgreed(a.consentVersion))) {
        await stores.dnaInterview.failScoring(tenantId, a.id, LOCATION_CHANGED);
        return false;
      }
      const transcript = (await stores.dnaInterview.listTurns(tenantId, a.id))
        .map((t) => ({ speaker: t.role === 'ai' ? 'ai' : 'human', text: t.text }));
      const env = { stores, aiConfig, tenantId, session: { projectId: null, id: null, intervieweeId: a.assigneeId, submodule: 'dna' } };
      const call = (pass) => callAi(env, () => ai.assessCompetencies({ transcript, competencies, pass }));
      const r1 = await call(1);
      const r2 = await call(2);
      const allowed = new Set(competencies.map((c) => c.id));
      const second = new Map((r2.results || []).map((x) => [x.competencyId, x.score]));
      const { items } = combineAssessments((r1.results || []).filter((x) => allowed.has(x.competencyId)), (r2.results || []).filter((x) => allowed.has(x.competencyId)));
      const rows = items.filter((x) => Number.isInteger(x.score) && x.score >= 0 && x.score <= 4).map((x) => ({
        competencyId: x.competencyId, score: x.score, scoreSecond: Number.isInteger(second.get(x.competencyId)) ? second.get(x.competencyId) : null,
        agreement: x.agreement, confidence: x.confidence, evidence: x.evidence ? String(x.evidence).slice(0, MAX_EVIDENCE) : null,
      }));
      return stores.dnaInterview.saveScores(tenantId, a, rows);
    } catch (e) {
      await stores.dnaInterview.failScoring(tenantId, a.id, e instanceof AiError ? e.code : 'SCORING_FAILED');
      if (!(e instanceof AiError)) throw e;
      return false;
    }
  }

  return {
    kick(tenantId, id) { return queue.run(`${tenantId}:${id}`, () => score(tenantId, id)); },
    /** Klaim sinkron (untuk POST /score: kalah balapan = 409), lalu nilai di latar. */
    async claimAndRun(tenantId, id) {
      const a = await stores.dnaInterview.claimScoring(tenantId, id);
      if (a) queue.run(`${tenantId}:${id}`, () => score(tenantId, id, a));
      return Boolean(a);
    },
    drain: () => queue.drain(),
    async sweep() {
      const on = new Map();
      const enabled = async (tenantId, tier) => {
        if (!flags) return true;
        const key = `${tenantId}:${tier}`;
        if (!on.has(key)) on.set(key, (await flags.isEnabled(tenantId, FLAGS.DNA_DEVELOPMENT)) && (await flags.isEnabled(tenantId, TIER_FLAG[tier] || FLAGS.DNA_INTERVIEW)));
        return on.get(key);
      };
      // tenant yang mematikan flag setelah wawancara selesai: transkripnya tidak dikirim ke AI oleh penyapu
      for (const x of await stores.dnaInterview.scoringBacklog()) if (await enabled(x.tenantId, x.tier)) queue.run(`${x.tenantId}:${x.id}`, () => score(x.tenantId, x.id));
      return queue.drain();
    },
  };
}

function dnaInterviewRouter({ stores, flags, audit, ai, aiConfig = {}, scoring, consentTexts, settings = null }) {
  const r = express.Router();
  const iv = stores.dnaInterview;
  const disabled = () => new HttpError(403, 'FEATURE_DISABLED', 'Wawancara AI Developmental Needs belum diaktifkan untuk organisasi Anda');
  r.use(requireFlag(flags, FLAGS.DNA_DEVELOPMENT, 'Developmental Needs belum diaktifkan untuk organisasi Anda'));
  // Router lolos bila dna.interview ATAU dna.pareto menyala; tiap tier dicek lagi lewat tierOn (spek Pareto §5)
  r.use(wrap(async (req, _res, next) => {
    const [dn1, pareto] = await Promise.all([flags.isEnabled(req.tenantId, FLAGS.DNA_INTERVIEW), flags.isEnabled(req.tenantId, FLAGS.DNA_PARETO)]);
    if (!dn1 && !pareto) throw disabled();
    req.dnaFlags = { dn1, pareto };
    return next();
  }));
  const tierOn = (req, tier) => (tier === 'pareto' ? req.dnaFlags.pareto : req.dnaFlags.dn1);
  const requireTier = (req, tier) => { if (!tierOn(req, tier)) throw disabled(); };
  const dn1Only = (req, _res, next) => (req.dnaFlags.dn1 ? next() : next(disabled()));
  const paretoConf = async (req) => paretoSettings(settings ? (await settings.get(req.tenantId)).dna : null);
  const hrOnly = (req, _res, next) => (isHr(req) ? next() : next(new HttpError(403, 'ROLE_FORBIDDEN', 'Hanya HR yang bisa membuka atau memutus usulan')));

  async function jobRoleOf(req, raw) {
    const id = typeof raw === 'string' ? raw.toLowerCase() : raw;
    const role = isUuid(id) ? await stores.dna.getJobRole(req.tenantId, id) : null;
    if (!role) throw notFound('Jabatan tidak ditemukan');
    return role;
  }
  async function askAi(req, fn) {
    const env = { stores, aiConfig, tenantId: req.tenantId, session: { projectId: null, id: null, intervieweeId: req.user.id, submodule: 'dna' } };
    return callAiOr502(env, fn, 'wawancara DNA');
  }
  /** RV-1.4: usulan skor tertahan: penilaiannya gagal, dan lokasi AI yang disetujui karyawan bukan lokasi AI server ini. */
  const resultHeld = async (a) => SCORED_TIERS.includes(a.tier) && a.status === 'completed' && !a.scoredAt && Boolean(a.scoringError)
    && !(await consentTexts.locationAgreed(a.consentVersion));
  const mustReconsent = (a) => needsReconsent(consentTexts, a, () => resultHeld(a));
  /** Kompetensi Pareto: daftar Pareto jabatan X dan status kamus sah (B4 A7). */
  async function paretoState(req, jobRoleId) {
    const [list, comps] = await Promise.all([stores.dna.paretoList(req.tenantId, jobRoleId), stores.dna.listJobCompetencies(req.tenantId, jobRoleId)]);
    return { list, dictionaryApproved: comps.length > 0 && comps.every((c) => c.approvedAt) };
  }
  /** Alasan penugasan Pareto tertahan untuk jabatan X, atau null. leaderCheck: atasan harus lolos leaderGate (aturan 8 Des). */
  async function paretoBlock(req, jobRoleId, { leaderCheck }) {
    const st = await paretoState(req, jobRoleId);
    if (!st.list.length) return { code: 'PARETO_EMPTY', message: 'Daftar Pareto jabatan ini belum diatur. Atur modul Pareto di tab Kamus kompetensi.' };
    if (!st.dictionaryApproved) return { code: 'DICTIONARY_NOT_APPROVED', message: 'Kamus kompetensi jabatan ini belum disahkan HR.' };
    if (leaderCheck) {
      if (!req.dnaFlags.dn1) return { code: 'LEADER_INTERVIEW_REQUIRED', message: 'Aturan organisasi mewajibkan wawancara validasi kamus atasan, tetapi wawancara itu belum diaktifkan.' };
      const gate = await leaderGate(req, jobRoleId);
      if (gate.blockedBy === 'LEADER_INTERVIEW_REQUIRED') return { code: gate.blockedBy, message: 'Selesaikan wawancara validasi kamus jabatan ini dulu sebelum menugaskan tim' };
      if (gate.blockedBy) return { code: gate.blockedBy, message: 'HR masih meninjau usulan perubahan kamus jabatan ini.' };
    }
    return null;
  }

  /** Status atasan untuk jabatan X: boleh menugaskan tim atau alasan tidak (A2, K6). */
  async function leaderGate(req, jobRoleId) {
    const done = await iv.latestCompletedLeader(req.tenantId, req.user.id, jobRoleId);
    if (!done) return { parent: null, blockedBy: 'LEADER_INTERVIEW_REQUIRED' };
    if ((await iv.pendingDictionaryCount(req.tenantId, jobRoleId)) > 0) return { parent: done, blockedBy: 'DICTIONARY_REVIEW_PENDING' };
    return { parent: done, blockedBy: null };
  }

  /** Tema wawancara Pareto dengan label nama kompetensi potret (layar menulis topik pertanyaan). */
  function paretoThemeLabels(a, snapshot) {
    return paretoThemes((a.contextCompetencyIds || []).length).map((theme, i) => ({ theme, label: snapshot[i] ? snapshot[i].name : null }));
  }
  /** Bagian Pareto GET /assignments untuk HR (spek Pareto §6.2). */
  async function paretoHrView(req, role) {
    const [conf, st, people, rows, pending] = await Promise.all([
      paretoConf(req), paretoState(req, role.id), iv.employeesOfJob(req.tenantId, role.id, EMPLOYEE_ROLES),
      iv.listAssignments(req.tenantId, { jobRoleId: role.id, tier: 'pareto' }), iv.pendingCounts(req.tenantId, role.id),
    ]);
    const byAssignee = new Map(rows.map((a) => [a.assigneeId, a]));
    const employees = people.map((p) => {
      const a = byAssignee.get(p.userId);
      return { userId: p.userId, name: p.name, assignment: a ? { id: a.id, status: a.status, dueDate: a.dueDate } : null };
    });
    return {
      enabled: true, assignBy: conf.assignBy, dictionaryApproved: st.dictionaryApproved,
      list: st.list.map((c) => ({ competencyId: c.competencyId, name: c.name, rank: c.rank })),
      employees,
      kpis: {
        employees: employees.length, assigned: employees.filter((e) => e.assignment).length,
        completed: employees.filter((e) => e.assignment && e.assignment.status === 'completed').length,
        scoreProposalsPending: pending.scoreProposalsPending,
      },
    };
  }

  // --- 6.1 Penugasan ---
  r.get('/assignments', wrap(async (req, res) => {
    const own = await iv.listAssignments(req.tenantId, { assigneeIds: [req.user.id] });
    const mine = own.map(publicAssignment);
    if (isHr(req)) {
      if (!req.query.jobRoleId) throw badRequest('jobRoleId wajib diisi');
      const role = await jobRoleOf(req, req.query.jobRoleId);
      const pareto = req.dnaFlags.pareto ? await paretoHrView(req, role) : undefined;
      if (!req.dnaFlags.dn1) return res.json({ data: { role: 'hr', mine, jobRole: { id: role.id, name: role.name }, pareto } });
      const [leaders, leaderRows, employees, pending] = await Promise.all([
        iv.listLeaders(req.tenantId, role.id, LEADER_ROLES),
        iv.listAssignments(req.tenantId, { jobRoleId: role.id, tier: 'leader' }),
        iv.listAssignments(req.tenantId, { jobRoleId: role.id, tier: 'employee' }),
        iv.pendingCounts(req.tenantId, role.id),
      ]);
      const byAssignee = new Map(leaderRows.map((a) => [a.assigneeId, a]));
      const rows = leaders.map((l) => {
        const a = byAssignee.get(l.userId);
        const team = employees.filter((e) => e.assignedBy === l.userId);
        return {
          userId: l.userId, name: l.name, teamTotal: l.teamTotal,
          assignment: a ? { id: a.id, status: a.status, dueDate: a.dueDate } : null,
          teamAssigned: team.length, teamDone: team.filter((e) => e.status === 'completed').length,
        };
      });
      const assigned = rows.filter((x) => x.assignment);
      return res.json({
        data: {
          role: 'hr', mine, jobRole: { id: role.id, name: role.name }, leaders: rows, pareto,
          kpis: {
            leadersEligible: rows.length, leadersAssigned: assigned.length,
            leadersCompleted: assigned.filter((x) => x.assignment.status === 'completed').length,
            employeesCompleted: employees.filter((e) => e.status === 'completed').length, ...pending,
          },
        },
      });
    }
    if (!isLeaderRole(req)) return res.json({ data: { role: 'employee', mine } });
    const jobs = [];
    for (const job of await iv.leaderJobs(req.tenantId, req.user.id)) {
      const team = await iv.teamFor(req.tenantId, req.user.id, job.jobRoleId);
      const teamIds = team.map((m) => m.userId);
      const row = { jobRoleId: job.jobRoleId, jobRoleName: job.jobRoleName };
      if (req.dnaFlags.dn1) {
        const gate = await leaderGate(req, job.jobRoleId);
        const theirs = await iv.listAssignments(req.tenantId, { jobRoleId: job.jobRoleId, tier: 'employee', assigneeIds: teamIds });
        const byAssignee = new Map(theirs.map((a) => [a.assigneeId, a]));
        const leaderAssignment = own.find((a) => a.tier === 'leader' && a.jobRoleId === job.jobRoleId) || null;
        // atasan hanya melihat status tim; ringkasan dan skor tidak ikut (A7)
        Object.assign(row, {
          leaderAssignment: publicAssignment(leaderAssignment), canAssign: !gate.blockedBy, blockedBy: gate.blockedBy,
          team: team.map((m) => { const a = byAssignee.get(m.userId); return { userId: m.userId, name: m.name, assignment: a ? { id: a.id, status: a.status } : null }; }),
        });
      }
      if (req.dnaFlags.pareto) {
        const conf = await paretoConf(req);
        const block = await paretoBlock(req, job.jobRoleId, { leaderCheck: conf.assignBy === 'leader_after_validation' });
        const theirs = await iv.listAssignments(req.tenantId, { jobRoleId: job.jobRoleId, tier: 'pareto', assigneeIds: teamIds });
        const byAssignee = new Map(theirs.map((a) => [a.assigneeId, a]));
        row.pareto = {
          canAssign: !block, blockedBy: block ? block.code : null,
          team: team.map((m) => { const a = byAssignee.get(m.userId); return { userId: m.userId, name: m.name, assignment: a ? { id: a.id, status: a.status, dueDate: a.dueDate } : null }; }),
        };
      }
      jobs.push(row);
    }
    res.json({ data: { role: 'leader', mine, jobs } });
  }));

  r.post('/assignments', wrap(async (req, res) => {
    const body = req.body || {};
    if (!TIERS.includes(body.tier)) throw badRequest('tier harus leader, employee, atau pareto');
    requireTier(req, body.tier);
    const conf = body.tier === 'pareto' ? await paretoConf(req) : null;
    if (body.tier === 'pareto') {
      const may = isLeaderRole(req) || (isHr(req) && conf.assignBy === 'hr_or_leader');
      if (!may) throw new HttpError(403, 'ROLE_FORBIDDEN', conf.assignBy === 'hr_or_leader' ? 'Wawancara Pareto ditugaskan HR atau atasan' : 'Wawancara Pareto ditugaskan atasan langsung setelah validasi kamus');
    }
    if (body.tier === 'leader' && !isHr(req)) throw new HttpError(403, 'ROLE_FORBIDDEN', 'Wawancara validasi kamus hanya ditugaskan HR');
    if (body.tier === 'employee' && !isLeaderRole(req)) throw new HttpError(403, 'ROLE_FORBIDDEN', 'Wawancara posisi pengembangan ditugaskan atasan langsung');
    const ids = Array.isArray(body.assigneeIds) ? [...new Set(body.assigneeIds.map((x) => String(x).toLowerCase()))] : [];
    if (!ids.length || ids.length > MAX_ASSIGNEES) throw badRequest(`assigneeIds wajib berisi 1-${MAX_ASSIGNEES} orang`);
    const due = v.date(body.dueDate);
    if (!due) throw badRequest('Batas waktu wajib diisi dengan tanggal yang valid');
    if (v.isoDate(due) < v.isoDate(new Date(Date.now() + 7 * 3600 * 1000))) throw badRequest('Batas waktu tidak boleh di masa lalu'); // hari ini dalam WIB
    const dm = body.durationMinutes === undefined || body.durationMinutes === null ? (body.tier === 'pareto' ? PARETO_DURATION : 10) : Number(body.durationMinutes);
    if (!Number.isInteger(dm) || dm < 5 || dm > 60) throw badRequest('Durasi harus bilangan bulat 5-60');
    const role = await jobRoleOf(req, body.jobRoleId);
    const { total } = await iv.snapshotCompetencies(req.tenantId, role.id, 1);
    if (!total) throw new HttpError(409, 'DICTIONARY_EMPTY', 'Kamus kompetensi jabatan ini masih kosong. Impor kamus dulu.');

    let allowed; let parentId = null;
    if (body.tier === 'pareto') {
      const block = await paretoBlock(req, role.id, { leaderCheck: conf.assignBy === 'leader_after_validation' });
      if (block) throw new HttpError(409, block.code, block.message);
      const pool = isHr(req) ? await iv.employeesOfJob(req.tenantId, role.id, EMPLOYEE_ROLES) : await iv.teamFor(req.tenantId, req.user.id, role.id);
      allowed = new Set(pool.map((m) => m.userId).filter((id) => id !== req.user.id));
    } else if (body.tier === 'leader') {
      allowed = new Set((await iv.listLeaders(req.tenantId, role.id, LEADER_ROLES)).map((l) => l.userId));
    } else {
      const gate = await leaderGate(req, role.id);
      if (gate.blockedBy === 'LEADER_INTERVIEW_REQUIRED') throw new HttpError(409, gate.blockedBy, 'Selesaikan wawancara validasi kamus jabatan ini dulu sebelum menugaskan tim');
      if (gate.blockedBy) throw new HttpError(409, gate.blockedBy, 'HR masih meninjau usulan perubahan kamus jabatan ini. Tim bisa ditugaskan setelah semua usulan diputus.');
      parentId = gate.parent.id;
      allowed = new Set((await iv.teamFor(req.tenantId, req.user.id, role.id)).map((m) => m.userId));
    }
    const assigned = []; const skipped = []; const rejected = [];
    for (const id of ids) {
      if (!isUuid(id) || !allowed.has(id)) { rejected.push(id); continue; }
      // satu orang tidak punya dua wawancara berjalan yang usulan skornya saling menggantikan (spek Pareto §6.2)
      if (body.tier === 'pareto' && await iv.hasOpenAssignment(req.tenantId, id, role.id, ['employee'])) {
        skipped.push({ userId: id, reason: 'Masih punya wawancara posisi pengembangan yang belum selesai untuk jabatan ini' });
        continue;
      }
      const row = await iv.createAssignment(req.tenantId, { jobRoleId: role.id, assigneeId: id, assignedBy: req.user.id, tier: body.tier, parentId, dueDate: v.isoDate(due), durationMinutes: dm });
      if (row) assigned.push({ ...row, jobRoleName: role.name });
      else skipped.push({ userId: id, reason: 'Masih punya wawancara yang belum selesai untuk jabatan ini' });
    }
    if (assigned.length) {
      await audit.record(req, 'create', 'dna.assignment', { tier: body.tier, jobRoleId: role.id, assigneeIds: assigned.map((a) => a.assigneeId), dueDate: v.isoDate(due) });
    }
    res.status(201).json({ data: { tier: body.tier, assigned: assigned.map((a) => ({ ...publicAssignment(a), assigneeId: a.assigneeId })), skipped, rejected } });
  }));

  // --- 6.3 Tinjauan HR (didaftarkan sebelum /assignments/:id) ---
  r.get('/assignments/unscored', hrOnly, wrap(async (req, res) => {
    const role = await jobRoleOf(req, req.query.jobRoleId);
    const rows = await iv.unscored(req.tenantId, role.id);
    res.json({ data: rows.map((x) => ({ id: x.id, user: { id: x.userId, name: x.userName }, completedAt: x.completedAt, scoringError: x.scoringError })) });
  }));

  r.patch('/assignments/:id', wrap(async (req, res) => {
    if ((req.body || {}).status !== 'cancelled') throw badRequest('Hanya pembatalan (status: cancelled) yang didukung');
    const a = isUuid(req.params.id) ? await iv.getAssignment(req.tenantId, req.params.id) : null;
    // HR membatalkan tier leader; penugasan tim hanya oleh atasan yang menugaskannya
    const may = a && (a.assignedBy === req.user.id || (isHr(req) && (a.tier === 'leader' || a.tier === 'pareto')));
    if (!may) throw notFound('Penugasan tidak ditemukan');
    requireTier(req, a.tier);
    const row = await iv.cancelAssignment(req.tenantId, a.id);
    if (!row) throw invalidState('Penugasan yang sudah dimulai atau selesai tidak bisa dibatalkan');
    await audit.record(req, 'update', 'dna.assignment', { assignmentId: a.id, assigneeIds: [a.assigneeId], status: 'cancelled' });
    res.json({ data: publicAssignment(row) });
  }));

  r.post('/assignments/:id/score', hrOnly, wrap(async (req, res) => {
    const a = isUuid(req.params.id) ? await iv.getAssignment(req.tenantId, req.params.id) : null;
    if (!a) throw notFound('Penugasan tidak ditemukan');
    const fresh = a.scoringStartedAt && Date.now() - new Date(a.scoringStartedAt).getTime() < SCORING_LEASE_MINUTES * 60 * 1000;
    requireTier(req, a.tier);
    if (!SCORED_TIERS.includes(a.tier) || a.status !== 'completed' || a.scoredAt || fresh) throw invalidState('Penugasan ini tidak bisa dinilai ulang');
    if (await resultHeld(a)) throw resultHeldError();
    if (!(await scoring.claimAndRun(req.tenantId, a.id))) throw invalidState('Penugasan ini sedang dinilai');
    await audit.record(req, 'update', 'dna.assignment', { assignmentId: a.id, assigneeIds: [a.assigneeId], event: 'rescore' });
    res.status(202).json({ data: { queued: true } });
  }));

  // --- 6.2 Sesi peserta ---
  async function ownAssignment(req) {
    const a = isUuid(req.params.id) ? await iv.getAssignment(req.tenantId, req.params.id) : null;
    if (!a || a.assigneeId !== req.user.id) throw notFound('Penugasan tidak ditemukan');
    requireTier(req, a.tier);
    return a;
  }
  /** Wawancaranya sedang berjalan, dan karyawan menyetujui teks yang berlaku sekarang (RV-1.4). */
  const requireActive = async (a) => {
    if (a.status !== 'in_progress') throw invalidState('Wawancara ini tidak sedang berjalan');
    await consentTexts.requireAgreed(a.consentVersion);
  };
  const snapshotOf = (req, a) => iv.competenciesByIds(req.tenantId, a.contextCompetencyIds || []);

  async function askNext(req, a, turns) {
    const answerCount = answerCountOf(turns);
    const theme = themeAt(a, answerCount);
    const [role, snapshot] = await Promise.all([stores.dna.getJobRole(req.tenantId, a.jobRoleId), snapshotOf(req, a)]);
    const jobRole = { name: role ? role.name : null };
    let question;
    if (a.tier === 'pareto') {
      // satu kompetensi per pertanyaan: hanya nama, definisi, indikator; tanpa target skor dan data orang (PM-10)
      const c = snapshot[answerCount] || {};
      ({ question } = await askAi(req, () => ai.dnaQuestion({
        tier: 'pareto', theme, position: answerCount + 1, total: questionCountOf(a), jobRole,
        competency: { name: c.name, definition: c.definition || null, indicators: Array.isArray(c.indicators) ? c.indicators : [] }, turns: plainTurns(turns),
      })));
      question = { text: question.text, options: [] }; // pertanyaan terbuka: pilihan dari model dibuang
    } else {
      // tanpa data orang (PM-10): hanya nama jabatan dan kompetensi potret
      ({ question } = await askAi(req, () => ai.dnaQuestion({
        tier: a.tier, theme, position: answerCount + 1, jobRole,
        competencies: snapshot.map((c) => ({ code: c.code, name: c.name, programTier: c.programTier, requiredScore: c.requiredScore })), turns: plainTurns(turns),
      })));
    }
    const saved = await iv.insertTurn(req.tenantId, a.id, { position: turns.length + 1, role: 'ai', theme, text: question.text, options: question.options, restartCount: a.restartCount });
    if (!saved) throw invalidState('Wawancara berubah di tempat lain. Muat ulang halaman.');
    return { position: answerCount + 1, theme, text: question.text, options: question.options };
  }

  async function summaryView(req, a, summary, createdAt) {
    const out = { themes: summary.themes, createdAt };
    if (a.tier === 'leader') {
      const byId = new Map((await snapshotOf(req, a)).map((c) => [c.id, c]));
      out.proposals = (summary.proposals || []).map((p) => proposalView(p, byId));
    }
    return out;
  }

  r.get('/assignments/:id/session', wrap(async (req, res) => {
    const a = await ownAssignment(req);
    const [turns, summary, snapshot, dict] = await Promise.all([
      iv.listTurns(req.tenantId, a.id), a.summaryAt ? iv.getSummary(req.tenantId, a.id) : null, snapshotOf(req, a),
      iv.snapshotCompetencies(req.tenantId, a.jobRoleId, 0),
    ]);
    const role = await stores.dna.getJobRole(req.tenantId, a.jobRoleId);
    if (turns.length) await audit.readIndividual(req, 'dna.interview_transcript', { employeeIds: [a.assigneeId], objectType: 'dna_assignment', objectIds: [a.id] });
    res.json({
      data: {
        assignment: { ...publicAssignment(a), jobRoleName: role ? role.name : null, restartsLeft: Math.max(0, MAX_RESTARTS - a.restartCount) },
        ...(await sessionConsent(consentTexts, { kind: CONSENT_KIND[a.tier], step: stepOf(a), reconsent: await mustReconsent(a) })),
        turns: turns.map(publicTurn),
        answerCount: answerCountOf(turns),
        questionCount: a.tier === 'pareto' && !a.contextCompetencyIds ? (await stores.dna.paretoList(req.tenantId, a.jobRoleId)).length : questionCountOf(a),
        themes: a.tier === 'pareto' ? paretoThemeLabels(a, snapshot) : undefined,
        // A3: "x dari y modul dibahas"; sebelum persetujuan x = min(y, batas potret)
        competencies: { covered: a.contextCompetencyIds ? snapshot.length : Math.min(dict.total, MAX_SNAPSHOT), total: dict.total },
        summary: summary ? await summaryView(req, a, summary, a.summaryAt) : null,
      },
    });
  }));

  r.post('/assignments/:id/consent', wrap(async (req, res) => {
    const a = await ownAssignment(req);
    if (await mustReconsent(a)) {
      await reconsent(req, {
        consentTexts, audit, store: iv, kind: CONSENT_KIND[a.tier], session: a, sent: (req.body || {}).consentVersion,
        resource: 'dna.interview_consent', meta: { assignmentId: a.id },
      });
      if (a.status === 'completed') scoring.kick(req.tenantId, a.id);
      return res.json({ data: { question: null } });
    }
    if (a.status !== 'assigned') throw invalidState('Persetujuan sudah diberikan atau penugasan tidak aktif');
    const { code: consentVersion, textHash } = await consentTexts.agree(CONSENT_KIND[a.tier], (req.body || {}).consentVersion);
    let rows; let total;
    if (a.tier === 'pareto') {
      // potret = daftar Pareto saat persetujuan, urut peringkat; perubahan daftar sesudahnya tidak mengubah wawancara ini
      const list = (await stores.dna.paretoList(req.tenantId, a.jobRoleId)).filter((c) => c.programTier);
      if (!list.length) throw new HttpError(409, 'PARETO_EMPTY', 'Daftar Pareto jabatan ini belum diatur. Hubungi HR.');
      rows = list.map((c) => ({ id: c.competencyId })); total = list.length;
    } else {
      ({ rows, total } = await iv.snapshotCompetencies(req.tenantId, a.jobRoleId, MAX_SNAPSHOT));
      if (!rows.length) throw new HttpError(409, 'DICTIONARY_EMPTY', 'Kamus kompetensi jabatan ini masih kosong. Hubungi HR.');
    }
    const started = await iv.startInterview(req.tenantId, a.id, { consentVersion, competencyIds: rows.map((c) => c.id) });
    if (!started) throw invalidState('Persetujuan sudah diberikan atau penugasan tidak aktif');
    await audit.record(req, 'create', 'dna.interview_consent', { assignmentId: a.id, consentVersion, textHash });
    let question = null;
    try { question = await askNext(req, started, []); } catch (e) {
      if (e.status !== 502 && e.code !== 'INVALID_STATE') throw e;
      if (e.isAiError) logAiFailure(console, req, e); // RV-1.12: galat AI yang ditelan tetap tercatat
    }
    res.json({ data: { question, competencies: { covered: rows.length, total } } });
  }));

  r.post('/assignments/:id/turns', wrap(async (req, res) => {
    const a = await ownAssignment(req);
    await requireActive(a);
    if (a.summaryAt) throw new HttpError(409, 'SUMMARY_EXISTS', 'Ringkasan sudah dibuat. Periksa ringkasan, atau ulangi wawancara.');
    const body = req.body || {};
    const turns = await iv.listTurns(req.tenantId, a.id);
    const answerCount = answerCountOf(turns);
    const last = turns[turns.length - 1];
    if (body.text === undefined || body.text === null) {
      if (answerCount >= questionCountOf(a) || (last && last.role === 'ai')) throw invalidState('Tidak ada pertanyaan yang perlu diminta');
      return res.json({ data: { question: await askNext(req, a, turns), done: false } });
    }
    if (answerCount >= questionCountOf(a) || !last || last.role !== 'ai') throw invalidState('Tidak ada pertanyaan yang menunggu jawaban');
    const text = String(body.text).trim();
    if (!text || text.length > MAX_ANSWER) throw badRequest(`Jawaban wajib diisi, maksimal ${MAX_ANSWER} karakter`);
    const saved = await iv.insertTurn(req.tenantId, a.id, { position: turns.length + 1, role: 'participant', theme: last.theme, text, options: null, restartCount: a.restartCount });
    if (!saved) throw invalidState('Jawaban untuk pertanyaan ini sudah terkirim');
    if (answerCount + 1 >= questionCountOf(a)) return res.json({ data: { question: null, done: true } });
    res.json({ data: { question: await askNext(req, a, [...turns, { role: 'participant', theme: last.theme, text }]), done: false } });
  }));

  r.post('/assignments/:id/summary', wrap(async (req, res) => {
    const a = await ownAssignment(req);
    await requireActive(a);
    if (a.summaryAt) return res.json({ data: await summaryView(req, a, await iv.getSummary(req.tenantId, a.id), a.summaryAt) });
    const turns = await iv.listTurns(req.tenantId, a.id);
    if (answerCountOf(turns) < questionCountOf(a)) throw invalidState('Jawab semua pertanyaan dulu');
    const snapshot = await snapshotOf(req, a);
    const out = await askAi(req, () => ai.summarizeDna({
      tier: a.tier, turns: plainTurns(turns),
      competencies: snapshot.map((c) => ({ id: c.id, code: c.code, name: c.name, programTier: c.programTier, requiredScore: c.requiredScore })),
      ...(a.tier === 'pareto' ? { themes: paretoThemeLabels(a, snapshot) } : {}),
    }));
    const allowed = new Set(snapshot.map((c) => c.id));
    const summary = { themes: out.themes };
    if (a.tier === 'leader') summary.proposals = (out.proposals || []).filter((p) => p.kind === 'add' || allowed.has(p.competencyId));
    const won = await iv.saveSummary(req.tenantId, a.id, { summary, restartCount: a.restartCount });
    const fresh = await iv.getAssignment(req.tenantId, a.id);
    if (!won) {
      const existing = fresh.summaryAt ? await iv.getSummary(req.tenantId, a.id) : null;
      if (!existing) throw invalidState('Wawancara berubah di tempat lain. Muat ulang halaman.');
      return res.json({ data: await summaryView(req, fresh, existing, fresh.summaryAt) });
    }
    await audit.record(req, 'create', 'dna.interview_summary', { assignmentId: a.id });
    res.status(201).json({ data: await summaryView(req, fresh, summary, fresh.summaryAt) });
  }));

  r.post('/assignments/:id/summary/confirm', wrap(async (req, res) => {
    const a = await ownAssignment(req);
    if (a.status === 'in_progress') await consentTexts.requireAgreed(a.consentVersion); // selain itu ditolak di bawah
    const out = await iv.confirm(req.tenantId, a.id);
    if (!out) throw invalidState('Ringkasan belum dibuat atau wawancara sudah dikirim');
    await audit.record(req, 'update', 'dna.assignment', { assignmentId: a.id, status: 'completed' });
    if (a.tier === 'leader') return res.json({ data: { status: 'completed', proposals: out.proposals } });
    scoring.kick(req.tenantId, a.id); // di latar; respons tidak menunggu (A6)
    res.json({ data: { status: 'completed' } });
  }));

  r.post('/assignments/:id/restart', wrap(async (req, res) => {
    const a = await ownAssignment(req);
    await requireActive(a);
    if (a.restartCount >= MAX_RESTARTS) throw new HttpError(409, 'RESTART_LIMIT', 'Wawancara hanya bisa diulang satu kali');
    const row = await iv.restart(req.tenantId, a.id, { maxRestarts: MAX_RESTARTS });
    if (!row) throw new HttpError(409, 'RESTART_LIMIT', 'Wawancara hanya bisa diulang satu kali');
    await audit.record(req, 'delete', 'dna.interview_transcript', { assignmentId: a.id });
    res.json({ data: { restartsLeft: Math.max(0, MAX_RESTARTS - row.restartCount) } });
  }));

  // --- 6.3 Usulan kamus dan usulan skor (hanya HR) ---
  const statusParam = (raw, allowed) => {
    const s = raw === undefined || raw === '' ? 'pending' : String(raw);
    if (!allowed.includes(s)) throw badRequest(`status harus salah satu: ${allowed.join(', ')}`);
    return s;
  };

  r.get('/dictionary-proposals', dn1Only, hrOnly, wrap(async (req, res) => {
    const role = await jobRoleOf(req, req.query.jobRoleId);
    const rows = await iv.listDictionaryProposals(req.tenantId, role.id, statusParam(req.query.status, ['pending', 'accepted', 'rejected', 'stale']));
    await audit.readIndividual(req, 'dna.dictionary_proposals', { employeeIds: rows.map((x) => x.proposer.userId), objectType: 'dna_dictionary_proposal', objectIds: rows.map((x) => x.id) });
    res.json({ data: rows });
  }));

  r.post('/dictionary-proposals/:id/decision', dn1Only, hrOnly, wrap(async (req, res) => {
    const decision = (req.body || {}).decision;
    if (!['accept', 'reject'].includes(decision)) throw badRequest('decision harus accept atau reject');
    const p = isUuid(req.params.id) ? await iv.getDictionaryProposal(req.tenantId, req.params.id) : null;
    if (!p) throw notFound('Usulan tidak ditemukan');
    const out = await iv.decideDictionaryProposal(req.tenantId, p.id, { decision, userId: req.user.id, defaults: DEFAULTS });
    const stale = () => new HttpError(409, 'PROPOSAL_STALE', 'Usulan ini tidak berlaku lagi: kompetensinya sudah berubah, dipensiunkan, atau namanya sudah ada di kamus.');
    if (!out) {
      // kalah balapan: bila saudaranya yang diterima membuat usulan ini stale, katakan itu
      const now = await iv.getDictionaryProposal(req.tenantId, p.id);
      if (now && now.status === 'stale') throw stale();
      throw invalidState('Usulan ini sudah diputus');
    }
    await audit.record(req, 'update', 'dna.dictionary', { event: 'proposal', proposalId: p.id, kind: p.kind, decision, result: out.status, jobRoleId: p.jobRoleId });
    if (out.status === 'stale') throw stale();
    res.json({ data: out });
  }));

  r.get('/score-proposals', hrOnly, wrap(async (req, res) => {
    const role = await jobRoleOf(req, req.query.jobRoleId);
    const rows = await iv.listScoreProposals(req.tenantId, role.id, statusParam(req.query.status, ['pending', 'approved', 'rejected', 'superseded']));
    await audit.readIndividual(req, 'dna.score_proposals', { employeeIds: rows.map((x) => x.user.id), objectType: 'dna_score_proposal', objectIds: rows.map((x) => x.id) });
    if (!req.dnaFlags.pareto) return res.json({ data: rows });
    // Kompetensi Pareto §6.3: gap % perkiraan dari skor usulan, dan peringkat Pareto (null bila bukan)
    const [list, comps] = await Promise.all([stores.dna.paretoList(req.tenantId, role.id), stores.dna.listJobCompetencies(req.tenantId, role.id)]);
    const rank = new Map(list.map((c) => [c.competencyId, c.rank]));
    const target = new Map(comps.map((c) => [c.id, c.requiredScore]));
    res.json({ data: rows.map((x) => ({ ...x, gapPercent: gapPercent(x.score, target.get(x.competency.id) ?? DEFAULTS.requiredScore), paretoRank: rank.get(x.competency.id) ?? null })) });
  }));

  r.post('/score-proposals/decision', hrOnly, wrap(async (req, res) => {
    const body = req.body || {};
    if (!['approve', 'reject'].includes(body.decision)) throw badRequest('decision harus approve atau reject');
    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map((x) => String(x).toLowerCase()))] : [];
    if (!ids.length || ids.length > MAX_DECISIONS || ids.some((x) => !isUuid(x))) throw badRequest(`ids wajib berisi 1-${MAX_DECISIONS} id usulan`);
    const done = []; const skipped = []; const people = []; const closedPlans = [];
    const me = await stores.people.get(req.tenantId, req.user.id);
    const assessor = `Wawancara AI DNA · disetujui ${(me && me.name) || 'HR'}`.slice(0, 255);
    for (const id of ids) {
      if (body.decision === 'approve') {
        const out = await iv.approveScore(req.tenantId, id, { userId: req.user.id, assessor });
        if (out.ok) {
          done.push(id); people.push(out.userId);
          for (const planId of out.completedPlanIds || []) closedPlans.push({ planId, userId: out.userId });
        } else skipped.push({ id, reason: out.reason });
      } else {
        const row = await iv.rejectScore(req.tenantId, id, { userId: req.user.id });
        if (row) { done.push(id); people.push(row.userId); } else skipped.push({ id, reason: 'Usulan tidak ditemukan atau sudah diputus' });
      }
    }
    if (done.length) {
      await audit.record(req, body.decision === 'approve' ? 'create' : 'update', body.decision === 'approve' ? 'dna.assessment' : 'dna.score_proposal',
        { source: 'ai_interview', via: 'dna_interview', decision: body.decision, count: done.length, employeeIds: [...new Set(people)] });
    }
    // Kompetensi Pareto §6.4.5: rencana Pareto yang selesai karena skor disetujui dicatat
    for (const c of closedPlans) {
      await audit.record(req, 'update', 'tna.plan_item', { employeeIds: [c.userId], objectType: 'tna_plan_item', objectIds: [c.planId], origin: 'pareto', status: 'completed', via: 'dna_score' });
    }
    res.json({ data: { [body.decision === 'approve' ? 'approved' : 'rejected']: done, skipped } });
  }));

  return r;
}

module.exports = { dnaInterviewRouter, createDnaScoring, LEADER_ROLES, MAX_SNAPSHOT, QUESTION_COUNT, TIER_FLAG };
