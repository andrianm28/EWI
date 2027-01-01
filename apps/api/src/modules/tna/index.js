'use strict';
// Training Needs Analysis (TNA). RG-2: dipicu target OKR/KPI/SLA yang tidak tercapai; hasil training-related
// menjadi training plan. RG-3: learner dirinya, atasan timnya, HR semua. RG-4: temuan non-training (INA)
// tetap direkam tetapi tidak ditampilkan selama flag INA mati.
// Cadence 11 Nov: TNA bisa berjalan tanpa DACUM/DNA (C4). Cakupan wawancara per kebutuhan perusahaan:
// hanya target merah (default, C3) atau semua karyawan di job role tertentu.
// PK-23 (PM-8 ★ B+C+D+E, PM-6 dijawab 17 Nov): status rencana K-3, permintaan training ditunda di balik flag
// (BT-31), daftar ringkas non-training untuk HR dan atasan yang diberi akses HR, di balik flag. Undangan 7 hari + pengingat: modules/interviews.
// Terbuka: BT-30 (rumus Pareto), BT-31 (alur request training), K-1 (LMS).
// PK-18/PK-20 (17 Nov): katalog course statis (Moodle) + aturan toleransi KPI (PM-1 ★ B).
const crypto = require('crypto');
const express = require('express');
const { requireRole, ROLES } = require('../../core/rbac');
const { scopeFor, inScope } = require('../../core/rbac/scope');
const { INTERVIEW_SCOPES, allowedSources } = require('../../core/settings');
const { FLAGS, requireFlag } = require('../../core/flags');
const { withBasis } = require('./finding-basis');
const { reinterviewRouter, withReinterview } = require('./reinterview');
const { badRequest, notFound, forbidden, HttpError } = require('../../core/errors');
const { interviewRouter, wrap } = require('../interviews');
const { inviteExpiry } = require('../interviews/invitation');
const { metricKey, METRIC_TYPES } = require('./performance');
const { selectInterviewees } = require('./targeting');
const { rankFindings } = require('./pareto');
const { importRouter } = require('../imports');
const { getKind } = require('../imports/kinds');
const { validateRows, commitRows } = require('../imports/engine');
const { PLAN_STATUSES, PLAN_STATUS_LABEL, initialStatus, canTransition } = require('./plan-status');
const {
  reviewWorkspaceRouter, toReviewItem, gapItem, basisOptions, hasGapFilter, gapFilterOf, projectIdOf, assertNotWithdrawn, frozenError,
} = require('./review-workspace');
const { gapRouter } = require('./gap-routes');
const { createOutsidePareto, outsideParetoError } = require('./outside-pareto');

const REVIEW_DECISIONS = { approve: 'approved', edit: 'edited', reject: 'rejected' };
const { REVIEWED } = require('./review-status');
const { isUuid } = require('./assignment');
const CATEGORIES = ['training', 'non_training'];

module.exports = {
  key: 'tna',
  title: 'Training Needs Analysis',
  router({ stores, ai, aiConfig, settings, catalog, flags, entitlements, audit, analysis, assignments, ltiAssignments, voice, consentTexts } = {}) {
    const r = express.Router();
    const hr = requireRole(ROLES.HR_ADMIN);

    // PM-6: temuan non-training hanya untuk HR/Super Admin di daftar umum. Atasan melihatnya hanya lewat
    // /findings/non-training dengan izin HR; karyawan tidak melihatnya (audit 23 Nov).
    async function visibleCategories(tenantId, role) {
      if (![ROLES.HR_ADMIN, ROLES.ETA_ADMIN].includes(role)) return ['training'];
      const ina = (await flags.isEnabled(tenantId, FLAGS.MODULE_INA)) && (await flags.isEnabled(tenantId, FLAGS.INA_DASHBOARD));
      return ina ? ['training', 'non_training'] : ['training'];
    }

    r.get('/', (req, res) => res.json({ module: 'tna', title: 'Training Needs Analysis', tenantId: req.tenantId, role: req.user.role }));

    // --- Data kinerja (unggah file, mis. ekspor HappyFive; web mengubah CSV jadi rows) ---
    r.post('/performance/import', hr, wrap(async (req, res) => {
      const { rows, period, projectId } = req.body || {};
      if (!Array.isArray(rows) || !rows.length || rows.length > 5000) throw badRequest('rows wajib berisi 1-5000 baris');
      if (!period) throw badRequest('period wajib diisi (mis. 2026-Q4)');
      if (projectId && !(await stores.projectsExtra.exists(req.tenantId, projectId))) throw notFound('Proyek tidak ditemukan');
      const kind = getKind('tna_performance');
      const ctx = { stores, tenantId: req.tenantId, options: { period, projectId } };
      const { accepted, rejected } = await validateRows(kind, rows, ctx);
      const batchId = crypto.randomUUID();
      const summary = await commitRows(kind, accepted, { ...ctx, batchId, user: req.user });
      res.status(201).json({ data: { batchId, imported: accepted.length, red: summary.red || 0, rejected: rejected.map(({ index, reason }) => ({ index, reason })) } });
    }));

    // R3-3: impor file XLSX/CSV dengan pemetaan kolom (karyawan, kinerja KPI/OKR/SLA)
    r.use('/imports', importRouter({ submodule: 'tna', stores, audit }));

    // Job role untuk pilihan cakupan wawancara; tersedia tanpa modul DNA (TNA bisa dijual sendiri, C4)
    r.get('/job-roles', hr, wrap(async (req, res) => {
      const [rows, conf] = await Promise.all([stores.dna.listJobRoles(req.tenantId), settings.get(req.tenantId)]);
      res.json({
        data: rows.map((jr) => ({ id: jr.id, name: jr.name, division: jr.division ?? null })),
        defaults: { scope: conf.tna.interviewScope, jobRoleId: conf.tna.interviewJobRoleId },
      });
    }));

    // --- PM-1 opsi B (★): aturan arah + toleransi per KPI. Mengubah aturan menghitung ulang status lama (C-8) ---
    r.get('/kpi-rules', hr, wrap(async (req, res) => {
      res.json({ data: await stores.tna.listKpiRules(req.tenantId) });
    }));

    r.put('/kpi-rules', hr, wrap(async (req, res) => {
      const { metricType, name, direction = 'higher', tolerance = 0 } = req.body || {};
      if (!METRIC_TYPES.includes(metricType)) throw badRequest(`metricType harus ${METRIC_TYPES.join(', ')}`);
      if (!metricKey(name)) throw badRequest('name (nama metrik) wajib diisi');
      if (!['higher', 'lower'].includes(direction)) throw badRequest('direction harus higher atau lower');
      const tol = Number(tolerance);
      if (!Number.isFinite(tol) || tol < 0) throw badRequest('tolerance harus angka 0 atau lebih');
      const before = (await stores.tna.listKpiRules(req.tenantId)).find((x) => x.metricType === metricType && x.metricKey === metricKey(name)) || null;
      const [rule] = await stores.tna.upsertKpiRules(req.tenantId, [{ metricType, metricKey: metricKey(name), name: String(name).trim(), direction, tolerance: tol }], req.user.id);
      const recomputed = await stores.tna.recomputePerformance(req.tenantId, [rule]);
      await audit.record(req, 'update', 'tna.kpi_rule', {
        ruleId: rule.id, metricType, name: rule.name,
        before: before ? { direction: before.direction, tolerance: before.tolerance } : null, after: { direction, tolerance: tol }, recomputed,
      });
      res.json({ data: { rule, recomputed } });
    }));

    // --- PK-18: katalog course statis (hasil impor) untuk HR ---
    r.get('/catalog', hr, wrap(async (req, res) => {
      res.json({ data: await stores.catalog.listItems(req.tenantId) });
    }));

    r.get('/performance', wrap(async (req, res) => {
      const scope = await scopeFor(req, stores.people);
      const rows = await stores.tna.listPerformance(req.tenantId, scope, { period: req.query.period, projectId: req.query.projectId });
      // PK-15: baca data kinerja individu dicatat (R2-2)
      await audit.readIndividual(req, 'tna.performance', { employeeIds: rows.map((p) => p.userId), objectType: 'performance_record', objectIds: rows.map((p) => p.id) });
      res.json({ data: rows });
    }));

    // --- Jadwalkan wawancara TNA untuk tim. Scope dari body, lalu settings tenant (default red_only) ---
    r.post('/projects/:projectId/interviews', hr, wrap(async (req, res) => {
      const { projectId } = req.params;
      // R-1 (keputusan user 23 Nov 2026): saat penugasan dari gap menyala, undangan massal ini dipensiunkan supaya
      // hanya ada satu jalur pembuat sesi TNA (POST /tna/assignments, spek B5 R10)
      if (await flags.isEnabled(req.tenantId, FLAGS.TNA_INTERVIEW_ASSIGNMENT)) {
        throw new HttpError(409, 'LEGACY_FLOW_RETIRED', 'Undangan massal sudah diganti penugasan dari gap. Tugaskan wawancara lewat halaman Training Needs.');
      }
      if (!(await stores.projectsExtra.exists(req.tenantId, projectId))) throw notFound('Proyek tidak ditemukan');
      const conf = await settings.get(req.tenantId);
      const scope = (req.body || {}).scope || conf.tna.interviewScope;
      if (!scope) {
        throw new HttpError(400, 'DECISION_PENDING', `Pilih siapa yang diwawancarai: ${INTERVIEW_SCOPES.join(' atau ')}`);
      }
      if (!INTERVIEW_SCOPES.includes(scope)) throw badRequest(`scope harus ${INTERVIEW_SCOPES.join(' atau ')}`);
      const body = req.body || {};
      const { period } = body;
      // jobRoleId dari body; bila scope diambil dari konfigurasi klien, job role default-nya ikut dipakai
      const jobRoleId = body.jobRoleId || (!body.scope && scope === 'all_members' ? conf.tna.interviewJobRoleId : null) || undefined;
      // Klarifikasi user 12 Nov: cakupan mengikuti kebutuhan perusahaan, yaitu hanya target merah atau semua
      // karyawan di role tertentu. 'all_members' wajib menyebut job role agar tidak mewawancarai seluruh organisasi.
      if (scope === 'all_members' && !jobRoleId) throw badRequest('Pilih job role untuk mewawancarai semua karyawannya');
      if (jobRoleId && !(await stores.dna.listJobRoles(req.tenantId)).some((jr) => jr.id === jobRoleId)) throw notFound('Job role tidak ditemukan');
      const members = await stores.people.list(req.tenantId, { all: true }, { roles: ['learner'], jobRoleId });
      const records = await stores.tna.listPerformance(req.tenantId, { all: true }, { period, projectId, userIds: members.map((m) => m.id) });
      const picks = selectInterviewees({ members, records, scope });
      const open = await stores.interviews.openFor(req.tenantId, { projectId, submodule: 'tna' });
      // B8: karyawan yang menarik persetujuan tidak diundang ulang oleh undangan massal, kecuali HR memintanya
      const withdrawn = body.includeWithdrawn === true ? new Set() : await stores.interviews.withdrawnFor(req.tenantId, { projectId, submodule: 'tna' });
      const created = []; let skippedWithdrawn = 0;
      for (const p of picks) {
        if (open.has(p.userId)) continue;
        if (withdrawn.has(p.userId)) { skippedWithdrawn += 1; continue; }
        const m = members.find((x) => x.id === p.userId);
        created.push({ ...(await stores.interviews.create(req.tenantId, { projectId, submodule: 'tna', intervieweeId: p.userId, jobRoleId: m.jobRoleId, triggerRecordIds: p.triggerRecordIds, inviteExpiresAt: inviteExpiry() })), focus: p.focus });
      }
      res.status(201).json({ data: { scope, scheduled: created.length, skipped: picks.length - created.length, skippedWithdrawn, sessions: created } });
    }));

    // B5: papan gap dan penugasan wawancara akar masalah (flag tna.gap_board, tna.interview_assignment)
    r.use(gapRouter({ stores, flags, entitlements, audit }));

    r.use('/sessions', interviewRouter({ submodule: 'tna', stores, ai, aiConfig, audit, analysis, flags, voice, consentTexts }));

    // --- Review hasil AI oleh HR (PK-14: PD-14 ★A, PM-3 ★A, PM-5 ★A) ---
    // Temuan dari analisis AI berstatus draf. Draf tidak terlihat atasan dan karyawan, dan tidak dihitung di
    // Pareto, dashboard, rencana, atau ekspor sampai HR menyetujui, mengubah, atau menolaknya.
    // Tidak di balik flag: ini pengaman wajib, bukan fitur opsional.
    r.get('/review', hr, wrap(async (req, res) => {
      const status = req.query.status || 'draft';
      const statuses = status === 'all' ? ['draft', ...Object.values(REVIEW_DECISIONS)] : status === 'reviewed' ? Object.values(REVIEW_DECISIONS) : [status];
      if (!statuses.every((x) => ['draft', ...Object.values(REVIEW_DECISIONS)].includes(x))) throw badRequest('status harus draft, approved, edited, rejected, reviewed, atau all');
      const projectId = projectIdOf(req);
      // Paritas B7 web: tinjauan per gap. Data dan counts dari temuan gap itu saja (aturan R6 papan gap).
      // Audit PR 39 butir 39-2 (aturan CLAUDE.md 3): filter gap bagian dari fitur tinjauan baru, jadi di balik flag
      // tna.review_workspace. Flag mati + parameter gap -> 403 FEATURE_DISABLED, sama dengan requireFlag di rute B7
      // lain; antrean tanpa filter tetap jalan (pengaman wajib PK-14, tidak di balik flag).
      if (hasGapFilter(req) && !(await flags.isEnabled(req.tenantId, FLAGS.TNA_REVIEW_WORKSPACE))) {
        throw forbidden('FEATURE_DISABLED', 'Tinjauan HR versi baru belum diaktifkan untuk organisasi Anda');
      }
      const gap = await gapFilterOf(req, stores);
      if (gap) return reviewForGap(req, res, gap, statuses, projectId);
      const [rows, counts, conf] = await Promise.all([
        stores.tna.reviewQueue(req.tenantId, { projectId, statuses }),
        stores.tna.reviewCounts(req.tenantId, { projectId }),
        settings.get(req.tenantId),
      ]);
      // B7 (PM-3 A): target tinjauan dalam hari kerja. held/overdue dihitung dari seluruh draf dalam cakupan
      // proyek yang sama, bukan hanya baris yang difilter status.
      const targetDays = conf.tna.reviewTargetDays;
      const now = new Date();
      const basis = await basisOptions(flags, req.tenantId, conf);
      const data = rows.map((f) => toReviewItem(f, targetDays, now));
      const drafts = statuses.includes('draft')
        ? data.filter((f) => f.reviewStatus === 'draft')
        : (await stores.tna.reviewQueue(req.tenantId, { projectId, statuses: ['draft'] })).map((f) => toReviewItem(f, targetDays, now));
      await audit.readIndividual(req, 'tna.review_queue', { employeeIds: rows.map((f) => f.userId), objectType: 'tna_finding', objectIds: rows.map((f) => f.id) });
      res.json({
        data: await withReinterview(stores, req.tenantId, data.map((f) => withBasis(f, basis))),
        counts: { ...counts, held: drafts.filter((f) => f.held).length, overdue: drafts.filter((f) => f.overdue).length },
        targetDays,
      });
    }));

    async function reviewForGap(req, res, gap, statuses, projectId) {
      const [all, conf] = await Promise.all([
        stores.tna.reviewQueue(req.tenantId, { projectId, statuses: ['draft', ...Object.values(REVIEW_DECISIONS)], gap: gap.query }),
        settings.get(req.tenantId),
      ]);
      const now = new Date();
      // Agregat yang sama dengan reviewCounts: temuan dari sesi yang persetujuannya ditarik tidak dihitung
      const inGap = gap.keep(all).filter((f) => !f.consentWithdrawnAt).map((f) => toReviewItem(f, conf.tna.reviewTargetDays, now));
      const basis = await basisOptions(flags, req.tenantId, conf);
      const data = await withReinterview(stores, req.tenantId, inGap.filter((f) => statuses.includes(f.reviewStatus)).map((f) => gapItem(f, basis)));
      const counts = Object.fromEntries(['draft', ...Object.values(REVIEW_DECISIONS)].map((st) => [st, inGap.filter((f) => f.reviewStatus === st).length]));
      const drafts = inGap.filter((f) => f.reviewStatus === 'draft');
      await audit.readIndividual(req, 'tna.review_queue', { employeeIds: data.map((f) => f.userId), objectType: 'tna_finding', objectIds: data.map((f) => f.id) });
      res.json({
        data,
        counts: { ...counts, held: drafts.filter((f) => f.held).length, overdue: drafts.filter((f) => f.overdue).length },
        targetDays: conf.tna.reviewTargetDays,
        gap: { key: gap.key, label: gap.label },
      });
    }

    r.post('/findings/:id/review', hr, wrap(async (req, res) => {
      const { decision, title, detail, category, note } = req.body || {};
      const status = REVIEW_DECISIONS[decision];
      if (!status) throw badRequest('decision harus approve, edit, atau reject');
      const clean = (v, max) => (v == null ? undefined : String(v).trim().slice(0, max));
      const patch = { title: clean(title, 255), detail: clean(detail, 4000), note: clean(note, 2000) };
      if (decision === 'edit') {
        if (category != null && !CATEGORIES.includes(category)) throw badRequest(`category harus ${CATEGORIES.join(' atau ')}`);
        if (!patch.title && patch.detail === undefined && !category) throw badRequest('Isi judul, rincian, atau kategori yang diubah');
        if (title != null && !patch.title) throw badRequest('Judul tidak boleh kosong');
      }
      if (decision === 'reject' && !patch.note) throw badRequest('Tulis alasan penolakan di note');
      const current = await stores.tna.getReviewItem(req.tenantId, req.params.id);
      if (!current) throw notFound('Temuan tidak ditemukan');
      if (current.reviewStatus !== 'draft') throw new HttpError(409, 'ALREADY_REVIEWED', 'Temuan ini sudah direview');
      assertNotWithdrawn(current);
      const out = await stores.tna.reviewFinding(req.tenantId, current.id, {
        decision: status, title: patch.title, detail: patch.detail, category: decision === 'edit' ? category : undefined, note: patch.note, reviewerId: req.user.id,
      });
      if (!out) throw new HttpError(409, 'ALREADY_REVIEWED', 'Temuan ini sudah direview');
      await audit.record(req, 'update', 'tna.finding_review', {
        employeeIds: [current.userId], objectType: 'tna_finding', objectIds: [current.id], decision: status, confidence: current.confidence,
      });
      const conf = await settings.get(req.tenantId);
      res.json({ data: withBasis(toReviewItem(out, conf.tna.reviewTargetDays), await basisOptions(flags, req.tenantId, conf)) });
    }));

    // B7: klasifikasi tiga tombol, solusi, penugasan, ekspor gap, serah ke Improvement Needs (flag tna.review_workspace)
    // UAT 11: wawancara ulang untuk temuan di bawah batas keyakinan (flag tna.finding_basis)
    r.use(reinterviewRouter({ stores, settings, flags, audit, wrap }));
    r.use(reviewWorkspaceRouter({ stores, settings, catalog, flags, entitlements, audit, assignments, ltiAssignments, wrap }));

    // PM-6 (jawaban user 17 Nov): temuan "bukan masalah pelatihan" tampil untuk HR secara bawaan, ringkas,
    // tanpa rencana aksi. Atasan langsung melihat temuan timnya hanya bila HR memberinya akses (bisa dicabut,
    // diaudit). Karyawan tidak melihatnya. Seluruhnya di balik flag tna.non_training_hr.
    const nonTrainingFlag = requireFlag(flags, FLAGS.TNA_NON_TRAINING_HR, 'Daftar temuan di luar pelatihan belum diaktifkan untuk organisasi Anda');
    r.get('/findings/non-training', nonTrainingFlag, wrap(async (req, res) => {
      const { role } = req.user;
      let userIds;
      if (role === ROLES.SUPERVISOR) {
        if (!(await stores.tna.hasNonTrainingGrant(req.tenantId, req.user.id))) {
          throw forbidden('NO_NON_TRAINING_ACCESS', 'HR belum memberi Anda akses ke temuan di luar pelatihan');
        }
        userIds = await stores.people.directReportIds(req.tenantId, req.user.id); // tim saja, bukan dirinya
      } else if (![ROLES.HR_ADMIN, ROLES.ETA_ADMIN].includes(role)) {
        throw forbidden('ROLE_FORBIDDEN', 'Temuan di luar pelatihan hanya untuk HR dan atasan yang diberi akses');
      }
      const rows = await stores.tna.listNonTrainingSummary(req.tenantId, { projectId: req.query.projectId, userIds, excludeFrozen: true });
      await audit.readIndividual(req, 'tna.findings_non_training', { employeeIds: rows.map((f) => f.userId), objectType: 'tna_finding', objectIds: rows.map((f) => f.id) });
      res.json({ data: rows });
    }));

    // Atasan memeriksa apakah dirinya punya akses (untuk menampilkan bagian di web)
    r.get('/non-training-access/me', nonTrainingFlag, wrap(async (req, res) => {
      const granted = [ROLES.HR_ADMIN, ROLES.ETA_ADMIN].includes(req.user.role)
        || (req.user.role === ROLES.SUPERVISOR && (await stores.tna.hasNonTrainingGrant(req.tenantId, req.user.id)));
      res.json({ data: { granted } });
    }));

    // HR mengelola izin atasan
    r.get('/non-training-access', hr, nonTrainingFlag, wrap(async (req, res) => {
      const [grants, supervisors] = await Promise.all([
        stores.tna.nonTrainingGrants(req.tenantId),
        stores.people.list(req.tenantId, { all: true }, { roles: [ROLES.SUPERVISOR] }),
      ]);
      res.json({ data: grants, supervisors: supervisors.map((s) => ({ id: s.id, name: s.name, email: s.email })) });
    }));

    async function loadSupervisor(req) {
      // Spek B9 §15 (keputusan user 23 Nov): izin ini juga membuka Improvement Needs,
      // dan hanya HR klien yang mengelolanya; Admin ETA tidak.
      if (req.user.role !== ROLES.HR_ADMIN) throw forbidden('ROLE_FORBIDDEN', 'Hanya HR klien yang mengatur akses atasan');
      const person = await stores.people.get(req.tenantId, req.params.supervisorId);
      if (!person || person.role !== ROLES.SUPERVISOR) throw notFound('Atasan tidak ditemukan');
      return person;
    }

    r.put('/non-training-access/:supervisorId', hr, nonTrainingFlag, wrap(async (req, res) => {
      const sup = await loadSupervisor(req);
      const created = await stores.tna.grantNonTraining(req.tenantId, sup.id, req.user.id);
      if (created) await audit.record(req, 'create', 'tna.non_training_access', { supervisorId: sup.id, employeeIds: [sup.id] });
      res.json({ data: { supervisorId: sup.id, granted: true, changed: created } });
    }));

    r.delete('/non-training-access/:supervisorId', hr, nonTrainingFlag, wrap(async (req, res) => {
      const sup = await loadSupervisor(req);
      const revoked = await stores.tna.revokeNonTraining(req.tenantId, sup.id, req.user.id);
      if (revoked) await audit.record(req, 'delete', 'tna.non_training_access', { supervisorId: sup.id, employeeIds: [sup.id] });
      res.json({ data: { supervisorId: sup.id, granted: false, changed: revoked } });
    }));

    // --- Temuan & Pareto ---
    r.get('/findings', wrap(async (req, res) => {
      const scope = await scopeFor(req, stores.people);
      const rows = await stores.tna.listFindings(req.tenantId, scope, { projectId: req.query.projectId, categories: await visibleCategories(req.tenantId, req.user.role) });
      await audit.readIndividual(req, 'tna.findings', { employeeIds: rows.map((f) => f.userId), objectType: 'tna_finding', objectIds: rows.map((f) => f.id) });
      res.json({ data: rows });
    }));

    r.get('/pareto', wrap(async (req, res) => {
      if (req.user.role === ROLES.LEARNER) throw forbidden('ROLE_FORBIDDEN', 'Prioritas tim hanya untuk HR dan atasan');
      const scope = await scopeFor(req, stores.people);
      const conf = await settings.get(req.tenantId);
      const findings = await stores.tna.listFindings(req.tenantId, scope, { projectId: req.query.projectId, categories: ['training'], excludeFrozen: true });
      const rows = rankFindings(findings, conf.tna.pareto);
      res.json({ data: rows, formula: conf.tna.pareto });
    }));

    // --- Training plan ---
    // RV-1.14 bagian 14: membuat dan membaca rencana ikut flag module.li (flag saja). PATCH tetap terbuka.
    const planFlag = requireFlag(flags, FLAGS.MODULE_LI, 'Rencana belajar belum diaktifkan untuk organisasi Anda');
    const outsidePareto = createOutsidePareto({ stores, flags });
    r.post('/findings/:id/plan', hr, planFlag, wrap(async (req, res) => {
      const f = await stores.tna.getFinding(req.tenantId, req.params.id);
      if (!f || f.category !== 'training') throw notFound('Temuan training tidak ditemukan');
      if (!REVIEWED.includes(f.reviewStatus)) throw new HttpError(409, 'REVIEW_PENDING', 'Setujui temuan ini di antrean review sebelum membuat training plan');
      if (await outsidePareto.isOutside(req.tenantId, f)) throw outsideParetoError(); // Kompetensi Pareto §6.5
      const conf = await settings.get(req.tenantId);
      const competency = f.competencyId ? await stores.dna.getCompetency(req.tenantId, f.competencyId) : null;
      // PK-U1: flag menyala -> course juga dicari lewat modul Library (sumber yang bisa ditugaskan saja)
      const moduleSources = (await flags.isEnabled(req.tenantId, FLAGS.TNA_CATALOG_FALLBACK)) ? allowedSources(conf) : [];
      const hit = await catalog.match({ tenantId: req.tenantId, targets: conf.lms.targets, competency, tier: req.body?.programTier, moduleSources });
      // B7: temuan dikunci dan diperiksa ulang saat rencana disimpan (klasifikasi bisa berubah sejak dibaca di atas)
      const item = await stores.tna.planFromFinding(req.tenantId, f.id, {
        userId: f.userId, origin: 'hr', status: initialStatus('hr'),
        programTier: req.body?.programTier || null, catalogSource: hit?.source, catalogItemRef: hit?.ref, catalogItemTitle: hit?.title,
        note: req.body?.note || null,
      });
      if (!item) {
        // planFromFinding juga menolak temuan beku (keputusan user 19 Nov); bedakan alasannya untuk pesan
        assertNotWithdrawn(await stores.tna.getReviewItem(req.tenantId, f.id));
        throw new HttpError(409, 'ALREADY_ACTIONED', 'Klasifikasi temuan ini baru saja berubah. Muat ulang lalu coba lagi.');
      }
      // PK-15: perubahan temuan dan rencana dicatat
      await audit.record(req, 'create', 'tna.plan_item', { employeeIds: [f.userId], objectType: 'tna_plan_item', objectIds: [item.id], findingId: f.id, status: item.status });
      await audit.record(req, 'update', 'tna.finding', { employeeIds: [f.userId], objectType: 'tna_finding', objectIds: [f.id], from: f.status, to: 'planned' });
      res.status(201).json({ data: { ...item, catalogItemUrl: hit?.url || null } });
    }));

    // Request training oleh learner (RG-2). PM-8 B: BT-31 ditunda, jadi endpoint di balik flag (default mati)
    // dan tombolnya disembunyikan di web. Bila dinyalakan, HR dan atasan memproses lewat PATCH.
    r.post('/training-requests', requireFlag(flags, FLAGS.TNA_TRAINING_REQUEST, 'Permintaan training belum dibuka selama POC'), planFlag, wrap(async (req, res) => {
      const { findingId, note } = req.body || {};
      if (!findingId && !note) throw badRequest('findingId atau note wajib diisi');
      if (findingId) {
        const f = await stores.tna.getFinding(req.tenantId, findingId);
        if (!f || f.userId !== req.user.id || !REVIEWED.includes(f.reviewStatus)) throw notFound('Temuan tidak ditemukan');
        assertNotWithdrawn(await stores.tna.getReviewItem(req.tenantId, f.id));
      }
      const item = await stores.tna.insertPlanItem(req.tenantId, {
        findingId: findingId || null, userId: req.user.id, origin: 'learner_request', status: initialStatus('learner_request'), note: note || null, requestedBy: req.user.id,
      });
      await audit.record(req, 'create', 'tna.plan_item', { employeeIds: [req.user.id], objectType: 'tna_plan_item', objectIds: [item.id], findingId: findingId || null, origin: 'learner_request' });
      res.status(201).json({ data: item });
    }));

    r.get('/plan-items', planFlag, wrap(async (req, res) => {
      const scope = await scopeFor(req, stores.people);
      const rows = await stores.tna.listPlanItems(req.tenantId, scope);
      await audit.readIndividual(req, 'tna.plan_items', { employeeIds: rows.map((p) => p.userId), objectType: 'tna_plan_item', objectIds: rows.map((p) => p.id) });
      res.json({ data: rows, statusLabels: PLAN_STATUS_LABEL });
    }));

    // K-3: hanya perpindahan status yang sah (Diminta -> Baru -> Berjalan -> Selesai; Ditolak sebelum selesai)
    r.patch('/plan-items/:id', requireRole(ROLES.HR_ADMIN, ROLES.SUPERVISOR), wrap(async (req, res) => {
      const item = await stores.tna.getPlanItem(req.tenantId, req.params.id);
      const scope = await scopeFor(req, stores.people);
      if (!item || !inScope(scope, item.userId)) throw notFound('Item training plan tidak ditemukan');
      const { status, catalogItemRef, catalogItemTitle, catalogSource, catalogItemId } = req.body || {};
      if (status && !PLAN_STATUSES.includes(status)) throw badRequest(`status harus salah satu: ${PLAN_STATUSES.join(', ')}`);
      if (await stores.tna.isPlanFrozen(req.tenantId, item.id)) throw frozenError();
      // Kompetensi Pareto §6.5: course tidak dipasang ke rencana dari temuan di luar Pareto; status tetap boleh diubah
      if ([catalogItemId, catalogItemRef, catalogItemTitle, catalogSource].some((v) => v !== undefined)) await outsidePareto.assertFinding(req.tenantId, item.findingId);
      if (catalogItemId !== undefined) return setCourseFromCatalog(req, res, item, { status, catalogItemRef, catalogItemTitle, catalogSource, catalogItemId });
      if (status && status !== item.status && !canTransition(item.status, status)) {
        throw new HttpError(409, 'INVALID_TRANSITION', `Status "${PLAN_STATUS_LABEL[item.status]}" tidak bisa diubah menjadi "${PLAN_STATUS_LABEL[status]}"`);
      }
      const saved = await stores.tna.updatePlanItem(req.tenantId, item.id, { status, catalogItemRef, catalogItemTitle, catalogSource });
      // B7: course rencana yang sedang atau sudah ditugaskan ke EliteMentor tidak boleh diganti
      if (!saved) throw new HttpError(409, 'ALREADY_ASSIGNED', 'Rencana ini sudah ditugaskan, course-nya tidak bisa diganti');
      const changed = Object.fromEntries(Object.entries({ status, catalogItemRef, catalogItemTitle, catalogSource }).filter(([, v]) => v !== undefined));
      await audit.record(req, 'update', 'tna.plan_item', { employeeIds: [item.userId], objectType: 'tna_plan_item', objectIds: [item.id], from: { status: item.status }, changed });
      res.json({ data: saved });
    }));

    /**
     * PK-U1 (flag tna.catalog_fallback): pasang course pilihan HR dari katalog. Sumber, kode, dan judul diambil dari
     * katalog tenant (aktif, sumber yang bisa ditugaskan), dan hanya ditulis bila rencana belum punya course dan belum
     * ditugaskan (pilihan HR tidak menimpa course yang diisi orang lain atau impor katalog sementara itu).
     */
    async function setCourseFromCatalog(req, res, item, body) {
      if (!(await flags.isEnabled(req.tenantId, FLAGS.TNA_CATALOG_FALLBACK))) throw forbidden('FEATURE_DISABLED', 'Pilihan katalog belum diaktifkan untuk organisasi Anda');
      if (['status', 'catalogItemRef', 'catalogItemTitle', 'catalogSource'].some((k) => body[k] !== undefined)) {
        throw badRequest('catalogItemId tidak boleh digabung dengan isian lain');
      }
      if (!isUuid(body.catalogItemId)) throw badRequest('catalogItemId tidak valid');
      const conf = await settings.get(req.tenantId);
      const course = await stores.catalog.getActiveItem(req.tenantId, body.catalogItemId, allowedSources(conf));
      if (!course) throw new HttpError(400, 'COURSE_NOT_FOUND', 'Course tidak ditemukan di katalog');
      const saved = await stores.tna.setPlanCourseIfEmpty(req.tenantId, item.id, course);
      if (!saved) throw new HttpError(409, 'COURSE_ALREADY_SET', 'Rencana ini sudah punya course. Muat ulang untuk melihatnya.');
      await audit.record(req, 'update', 'tna.plan_item', {
        employeeIds: [item.userId], objectType: 'tna_plan_item', objectIds: [item.id], from: { status: item.status },
        changed: { catalogItemId: course.id, catalogSource: course.source, catalogItemRef: course.ref },
      });
      return res.json({ data: saved });
    }

    // Ringkasan dashboard sesuai peran
    r.get('/dashboard', wrap(async (req, res) => {
      const scope = await scopeFor(req, stores.people);
      const [sessions, findings, plan, perf] = await Promise.all([
        stores.interviews.list(req.tenantId, 'tna', scope, { projectId: req.query.projectId }),
        stores.tna.listFindings(req.tenantId, scope, { projectId: req.query.projectId, categories: ['training'], excludeFrozen: true }),
        stores.tna.listPlanItems(req.tenantId, scope, { excludeFrozen: true }),
        stores.tna.listPerformance(req.tenantId, scope, { projectId: req.query.projectId }),
      ]);
      // HR melihat jumlah temuan yang menunggu review; peran lain tidak tahu ada draf (PM-5 ★A)
      const isHr = [ROLES.HR_ADMIN, ROLES.ETA_ADMIN].includes(req.user.role);
      const reviewPending = isHr ? (await stores.tna.reviewCounts(req.tenantId, { projectId: req.query.projectId })).draft : undefined;
      const count = (arr, key) => arr.reduce((acc, x) => ({ ...acc, [x[key]]: (acc[x[key]] || 0) + 1 }), {});
      res.json({
        data: {
          role: req.user.role,
          people: scope.all ? null : scope.userIds.length,
          redTargets: perf.filter((p) => p.isMet === false).length,
          sessions: count(sessions, 'status'),
          trainingFindings: findings.length,
          planItems: count(plan, 'status'),
          ...(isHr ? { reviewPending } : {}),
        },
      });
    }));

    return r;
  },
};
