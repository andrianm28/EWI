'use strict';
// Kompetensi Pareto: daftar Pareto per jabatan (spek docs/designs/pareto-wawancara-kompetensi.md §6.1).
// Dipasang di router `dna` setelah developmentRoutes; semua rute butuh dna.development + dna.pareto.
const { requireRole, ROLES } = require('../../core/rbac');
const { scopeFor, inScope } = require('../../core/rbac/scope');
const { allowedSources } = require('../../core/settings');
const { HttpError } = require('../../core/errors');
const { moduleStatus } = require('../li/domain');
const { activePlanItem } = require('../tna/plan-order');
const { createPlanAssigner } = require('../tna/plan-assign');
const { FLAGS, requireFlag } = require('../../core/flags');
const { badRequest, notFound } = require('../../core/errors');
const { wrap } = require('../interviews');
const { isUuid, orConflict, b4Flag } = require('./development-routes');
const { MAX_PARETO, gapPercent } = require('./pareto');

const LEADERS = [ROLES.SUPERVISOR, ROLES.PIMPINAN, ROLES.ROLE_LEADER];

const paretoFlag = (flags) => requireFlag(flags, FLAGS.DNA_PARETO, 'Kompetensi Pareto belum diaktifkan untuk organisasi Anda');

function paretoRoutes(r, { stores, audit, flags, settings, catalog, assignments, ltiAssignments }) {
  const on = [b4Flag(flags), paretoFlag(flags)];
  const hr = requireRole(ROLES.HR_ADMIN);
  const reader = requireRole(ROLES.HR_ADMIN, ...LEADERS);

  async function roleFromPath(req) {
    const role = isUuid(req.params.id) ? await stores.dna.getJobRole(req.tenantId, req.params.id) : null;
    if (!role) throw notFound('Jabatan tidak ditemukan');
    return role;
  }

  /** Id kompetensi untuk daftar Pareto: kompetensi aktif jabatan ini yang punya Level Program, tanpa duplikat, maks 10. */
  async function checkParetoIds(tenantId, jobRoleId, ids) {
    if (!Array.isArray(ids) || ids.some((id) => !isUuid(id))) throw badRequest('competencyIds harus daftar id kompetensi');
    if (ids.length > MAX_PARETO) throw badRequest(`Daftar Pareto paling banyak ${MAX_PARETO} kompetensi`);
    const lower = ids.map((id) => id.toLowerCase());
    if (new Set(lower).size !== lower.length) throw badRequest('competencyIds tidak boleh berisi kompetensi yang sama dua kali');
    const valid = new Map((await stores.dna.listJobCompetencies(tenantId, jobRoleId)).map((c) => [c.id, c]));
    if (lower.some((id) => !valid.has(id))) throw badRequest('competencyIds harus kompetensi aktif dari jabatan yang sama');
    if (lower.some((id) => !valid.get(id).programTier)) {
      throw badRequest('Kompetensi Pareto harus punya Level Program, karena wawancara hanya menilai kompetensi berlevel');
    }
    return lower;
  }

  r.get('/job-roles/:id/pareto', ...on, reader, wrap(async (req, res) => {
    const role = await roleFromPath(req);
    res.json({ data: await stores.dna.paretoList(req.tenantId, role.id) });
  }));

  r.put('/job-roles/:id/pareto', ...on, hr, wrap(async (req, res) => {
    const role = await roleFromPath(req);
    const ids = await checkParetoIds(req.tenantId, role.id, (req.body || {}).competencyIds);
    const list = await orConflict(stores.dna.setParetoList(req.tenantId, role.id, ids), 'Daftar Pareto sedang diubah di tempat lain; muat ulang lalu coba lagi');
    await audit.record(req, 'update', 'dna.pareto', { jobRoleId: role.id, competencyIds: ids });
    res.json({ data: list });
  }));

  // --- §6.4 Penugasan modul Pareto ---
  const planOn = requireFlag(flags, FLAGS.MODULE_LI, 'Learning Intervention belum diaktifkan untuk organisasi Anda');
  const assigner = settings ? createPlanAssigner({ stores, settings, flags, audit, assignments, ltiAssignments }) : null;
  const conflict = (code, message, details) => Object.assign(new HttpError(409, code, message), details ? { details } : {});
  const NOT_SENT = ['ASSIGN_VIA_EXPORT', 'ASSIGN_UNAVAILABLE', 'COURSE_NOT_IN_TARGET', 'ASSIGN_IN_PROGRESS', 'EM_ASSIGN_FAILED', 'CONSENT_WITHDRAWN'];

  /** Karyawan di path: dalam scope pemanggil, bukan dirinya sendiri, punya jabatan. Selain itu 404. */
  async function personFromPath(req) {
    const userId = String(req.params.userId).toLowerCase();
    if (!isUuid(userId) || userId === req.user.id) throw notFound('Karyawan tidak ditemukan');
    // §3: atasan (supervisor, pimpinan, role_leader) hanya untuk bawahan langsungnya; HR lewat scope tenant
    const visible = LEADERS.includes(req.user.role)
      ? (await stores.people.directReportIds(req.tenantId, req.user.id)).includes(userId)
      : inScope(await scopeFor(req, stores.people), userId);
    if (!visible) throw notFound('Karyawan tidak ditemukan');
    const person = await stores.people.get(req.tenantId, userId);
    if (!person || !person.jobRoleId) throw notFound('Karyawan tidak ditemukan');
    return person;
  }
  /** Course siap (§3): course EliteMentor aktif yang cocok dengan kompetensi. */
  async function readyCourse(req, conf, competency) {
    const fallbackOn = await flags.isEnabled(req.tenantId, FLAGS.TNA_CATALOG_FALLBACK);
    const full = await stores.dna.getCompetency(req.tenantId, competency.competencyId);
    return catalog ? catalog.match({ tenantId: req.tenantId, targets: ['elitementor'], competency: full, tier: competency.programTier, moduleSources: fallbackOn ? allowedSources(conf) : [] }) : null;
  }
  async function moduleOf(req, competencyId) {
    const m = await stores.dna.liModuleForCompetency(req.tenantId, competencyId);
    return m ? { id: m.id, code: m.code, status: moduleStatus({ request: m.request, draft: m.draft, catalogItemId: m.catalogItemId }) } : null;
  }
  const latestScores = (assessments) => {
    const out = new Map();
    for (const a of [...assessments].sort((x, y) => new Date(y.assessedAt || y.createdAt) - new Date(x.assessedAt || x.createdAt))) {
      if (!out.has(a.competencyId)) out.set(a.competencyId, Number(a.score));
    }
    return out;
  };
  const planView = (p, active) => (p ? { id: p.id, status: p.status, assignmentStatus: p.assignmentStatus, active: Boolean(active && active.id === p.id) } : null);

  r.get('/employees/:userId/pareto-plan', ...on, reader, wrap(async (req, res) => {
    const person = await personFromPath(req);
    const conf = await settings.get(req.tenantId);
    const [list, assessments, plans] = await Promise.all([
      stores.dna.paretoList(req.tenantId, person.jobRoleId), stores.dna.assessmentsFor(req.tenantId, [person.id]), stores.dna.planItemsForUser(req.tenantId, person.id),
    ]);
    const scores = latestScores(assessments);
    const active = activePlanItem(plans);
    const competencies = [];
    for (const c of list) {
      const score = scores.has(c.competencyId) ? scores.get(c.competencyId) : null;
      const target = c.requiredScore ?? 3;
      const hit = await readyCourse(req, conf, c);
      const plan = plans.find((p) => p.origin === 'pareto' && p.competencyId === c.competencyId);
      competencies.push({
        competencyId: c.competencyId, code: c.code, name: c.name, rank: c.rank, score, target, gapPercent: gapPercent(score, target),
        status: score === null ? 'not_assessed' : score >= target ? 'met' : 'gap',
        course: hit ? { source: hit.source, ref: hit.ref, title: hit.title } : null,
        module: (await flags.isEnabled(req.tenantId, FLAGS.MODULE_LI)) ? await moduleOf(req, c.competencyId) : null,
        plan: planView(plan, active),
      });
    }
    await audit.readIndividual(req, 'dna.pareto_plan', { employeeIds: [person.id], objectType: 'dna_development' });
    res.json({ data: { person: { id: person.id, name: person.name, jobRoleId: person.jobRoleId }, competencies } });
  }));

  /** Kirim rencana ke EliteMentor; penolakan gerbang = rencana tetap, status not_sent. */
  async function send(req, plan) {
    try {
      const saved = await assigner.assign(req, plan.id);
      return { plan: { ...plan, ...saved }, assignment: { status: saved.assignmentStatus === 'sent' ? 'sent' : 'not_sent' } };
    } catch (e) {
      if (!(e instanceof HttpError) || !NOT_SENT.includes(e.code)) throw e;
      return { plan, assignment: { status: 'not_sent', code: e.code, message: e.message } };
    }
  }

  r.post('/employees/:userId/pareto-plan', ...on, planOn, reader, wrap(async (req, res) => {
    const person = await personFromPath(req);
    const competencyId = String((req.body || {}).competencyId || '').toLowerCase();
    if (!isUuid(competencyId)) throw badRequest('competencyId wajib diisi');
    const c = (await stores.dna.paretoList(req.tenantId, person.jobRoleId)).find((x) => x.competencyId === competencyId);
    if (!c) throw conflict('NOT_PARETO', 'Kompetensi ini di luar daftar Pareto. Gap-nya tetap tersimpan, tetapi belum ada modul untuk ditugaskan.');
    const score = latestScores(await stores.dna.assessmentsFor(req.tenantId, [person.id])).get(competencyId);
    if (score === undefined) throw conflict('NOT_ASSESSED', 'Kompetensi ini belum dinilai. Tugaskan wawancara Pareto dulu.');
    if (score >= (c.requiredScore ?? 3)) throw conflict('NO_GAP', 'Kompetensi ini sudah mencapai target.');
    const conf = await settings.get(req.tenantId);
    const hit = await readyCourse(req, conf, c);
    const mod = await moduleOf(req, competencyId);
    if (!hit) throw conflict('MODULE_NOT_READY', 'Modul ini belum tersedia di EliteMentor. Pesan atau kembangkan dulu di Learning Intervention.', { module: mod });
    const plan = await stores.dna.insertParetoPlan(req.tenantId, {
      userId: person.id, programTier: c.programTier, catalogSource: hit.source, catalogItemRef: hit.ref, catalogItemTitle: hit.title,
      requestedBy: req.user.id, competencyId, liModuleId: mod ? mod.id : null,
    });
    if (!plan) throw conflict('ALREADY_PLANNED', 'Modul untuk kompetensi ini sudah ditugaskan dan belum selesai.');
    await audit.record(req, 'create', 'tna.plan_item', { employeeIds: [person.id], objectType: 'tna_plan_item', objectIds: [plan.id], origin: 'pareto', competencyId });
    res.status(201).json({ data: await send(req, plan) });
  }));

  r.post('/employees/:userId/pareto-plan/:planId/send', ...on, planOn, reader, wrap(async (req, res) => {
    const person = await personFromPath(req);
    const planId = String(req.params.planId).toLowerCase();
    const plan = (await stores.dna.planItemsForUser(req.tenantId, person.id)).find((p) => p.id === planId && p.origin === 'pareto');
    if (!plan) throw notFound('Rencana tidak ditemukan');
    res.json({ data: await send(req, plan) });
  }));
}

module.exports = { paretoRoutes, paretoFlag, LEADERS };
