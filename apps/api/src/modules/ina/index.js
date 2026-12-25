'use strict';
// Improvement Needs (INA), paket B9. HR mengelola tindakan perbaikan untuk masalah non-pelatihan (SOP, alat,
// sistem, budaya) dan memeriksa statusnya lewat wawancara singkat AI ke pemilik tindakan.
// Spek: docs/designs/b9-improvement-needs.md. Akses: ./access.js (K1 = PM-6). Aturan murni: ./domain.js.
const express = require('express');
const { ROLES } = require('../../core/rbac');
const { FLAGS, requireFlag } = require('../../core/flags');
const { badRequest, notFound, forbidden, HttpError, logAiFailure } = require('../../core/errors');
const { LEVELS, inaAccess, requireLevel } = require('./access');
const {
  CATEGORIES, STATUSES, canTransition, isOpen, isOverdue, kpis, isDate, isUuid, normId,
  canOwnerTransition, isEvidenceUrl, todayWib, ruleSuggestion, RULE_ACTION, CATEGORY_LABEL,
} = require('./domain');
const { createVerificationAi } = require('./verification-ai');
const { createSuggestionAi } = require('./suggestion-ai');
const { estimateCost } = require('../../ai');
const { isAcceptedConsentVersion } = require('../../core/consent');
const { parseDueDate } = require('../tna/assignment');
const { detectType, safeFilename, newKey } = require('../../integrations/storage');
const { WIB_OFFSET_MS } = require('../interviews/invitation');
const { impactLabel } = require('../interviews/focus-impact');

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const conflict = (code, msg, extra) => Object.assign(new HttpError(409, code, msg), extra ? { details: extra } : {});
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const today = () => new Date().toISOString().slice(0, 10);
const MANAGE = [LEVELS.MANAGE];
// MoM putaran 2 (spek 11.2): wawancara ukur dampak singkat, tenggat bawaan seminggu
// MoM putaran 2 (spek 11.1): berkas bukti = dokumen atau gambar, bukan video
const EVIDENCE_MIMES = Object.freeze(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
const IMPACT_MINUTES = 15;
const IMPACT_DUE_DAYS = 7;
const wibDateAfter = (now, days) => new Date(now.getTime() + WIB_OFFSET_MS + days * 86400_000).toISOString().slice(0, 10);

function text(body, key, label, max, { required = false, min = 1 } = {}) {
  const v = body[key];
  if (v === null || v === undefined || v === '') {
    if (required) throw badRequest(`${label} wajib diisi`);
    return null;
  }
  if (typeof v !== 'string') throw badRequest(`${label} harus berupa teks`);
  const t = v.trim();
  if (!t) { if (required) throw badRequest(`${label} wajib diisi`); return null; }
  if (t.length < min || t.length > max) throw badRequest(`${label} harus ${min}-${max} karakter`);
  return t;
}

module.exports = {
  key: 'ina',
  title: 'Improvement Needs',
  router({ stores, flags, audit, ai, aiConfig = {}, mailer = null, appBaseUrl = '', storage = null, uploads = {} } = {}) {
    const r = express.Router();
    const db = stores.ina;
    const verifier = createVerificationAi(ai);
    const suggester = createSuggestionAi(ai);
    // PK-U5 (keputusan D3): alur persetujuan HR + tindak lanjut pemilik. Spek docs/designs/pk-u5-alur-improvement-needs.md
    const maxBytes = uploads.maxBytes || 25 * 1024 * 1024;
    const workflow = requireFlag(flags, FLAGS.INA_WORKFLOW, 'Alur persetujuan Improvement Needs belum diaktifkan untuk organisasi Anda');
    const workflowOn = (req) => flags.isEnabled(req.tenantId, FLAGS.INA_WORKFLOW);
    const level = async (req, levels) => requireLevel(req, stores, levels, { workflow: await workflowOn(req) });
    const accessOf = async (req) => inaAccess(req, stores, { workflow: await workflowOn(req) });
    const dashboard = requireFlag(flags, FLAGS.INA_DASHBOARD, 'Improvement Needs belum diaktifkan untuk organisasi Anda');
    const aiFlag = requireFlag(flags, FLAGS.INA_AI_VERIFICATION, 'Verifikasi AI belum diaktifkan untuk organisasi Anda');

    r.get('/', (req, res) => res.json({ module: 'ina', title: 'Improvement Needs', tenantId: req.tenantId }));

    // MoM putaran 2: fitur tambahan alur (berkas bukti, wawancara dampak) dibaca sekali per permintaan untuk bentuk jawaban
    r.use(wrap(async (req, res, next) => {
      const [wf, impact, evidence] = await Promise.all([workflowOn(req), flags.isEnabled(req.tenantId, FLAGS.INA_IMPACT_INTERVIEW), flags.isEnabled(req.tenantId, FLAGS.INA_EVIDENCE_FILE)]);
      req.inaFx = { impact: wf && impact, evidenceFile: wf && evidence && Boolean(storage) };
      next();
    }));

    // Untuk menu di web. Sengaja di luar flag ina.dashboard: flag mati dijawab level null, bukan galat.
    r.get('/access/me', wrap(async (req, res) => {
      const [dash, aiOn, wf] = await Promise.all([flags.isEnabled(req.tenantId, FLAGS.INA_DASHBOARD), flags.isEnabled(req.tenantId, FLAGS.INA_AI_VERIFICATION), workflowOn(req)]);
      const lvl = dash ? (await inaAccess(req, stores, { workflow: wf })).level : null;
      const pendingVerifications = dash && aiOn ? await db.countPending(req.tenantId, req.user.id) : 0;
      const data = { level: lvl, pendingVerifications };
      // PK-U5: pengingat in-app untuk pemilik tindakan yang baru disetujui HR
      if (wf) data.assignedActions = dash && lvl ? await db.countAssigned(req.tenantId, req.user.id) : 0;
      // MoM final (action item 4): laporan penyelesaian dari atasan yang belum dibuka HR
      if (wf && dash && lvl === LEVELS.MANAGE) data.completedForHr = await db.countUnseenDone(req.tenantId);
      // MoM putaran 2: layar menampilkan isian berkas bukti hanya bila flag dan penyimpanan server ada
      if (wf) Object.assign(data, { evidenceFile: req.inaFx.evidenceFile, ...(req.inaFx.evidenceFile ? { evidenceMaxBytes: maxBytes } : {}) });
      res.json({ data });
    }));

    // ---------- bentuk jawaban ----------
    /** level read (atasan) tidak menerima rujukan temuan dan status yang dilaporkan pemilik. */
    const fileOf = (a) => (a.evidenceFileKey ? { name: a.evidenceFileName, mime: a.evidenceFileMime, size: a.evidenceFileSize, uploadedAt: a.evidenceFileAt } : null);
    function publicAction(a, level, { detail = false, me = null, fx = {} } = {}) {
      const manage = level === LEVELS.MANAGE;
      const out = {
        id: a.id, title: a.title, category: a.category, subLabel: a.subLabel, ownerUserId: a.ownerUserId, ownerName: a.ownerName,
        ownerJobRoleName: a.ownerJobRoleName, sourceRef: a.sourceRef, dueDate: a.dueDate, status: a.status, overdue: isOverdue(a, today()),
        lastVerification: a.verificationId
          ? { id: a.verificationId, status: a.verificationStatus, endedAt: a.verificationEndedAt, ...(manage ? { reportedStatus: a.verificationReportedStatus } : {}) }
          : null,
        createdAt: a.createdAt, updatedAt: a.updatedAt,
        // PK-U5
        approvalStatus: a.approvalStatus, actionText: a.actionText ?? null, isMine: Boolean(me && a.ownerUserId === me),
        completion: a.status === 'done' && a.completedAt
          ? { note: a.completionNote ?? null, evidenceUrl: a.evidenceUrl ?? null, completedByName: a.completedByName ?? null, completedAt: a.completedAt, ...(fx.evidenceFile && (manage || (me && a.ownerUserId === me)) ? { evidenceFile: fileOf(a) } : {}) }
          : null,
      };
      // berkas yang sudah dilampirkan pemilik (juga sebelum Selesai): hanya HR dan pemiliknya
      if (fx.evidenceFile && (manage || out.isMine)) out.evidenceFile = fileOf(a);
      if (manage) {
        Object.assign(out, {
          suggestion: a.suggestionSource
            ? { category: a.suggestedCategory, subLabel: a.suggestedSubLabel, action: a.suggestedAction, reason: a.suggestionReason, source: a.suggestionSource }
            : null,
          approvedAt: a.approvedAt, notifiedAt: a.notifiedAt, ownerEligible: Boolean(a.ownerEligible),
          // MoM final: laporan penyelesaian sudah dibuka HR (tindakan yang belum Selesai: true, tidak ada laporan)
          completionSeen: a.status !== 'done' || Boolean(a.completionSeenAt),
        });
      }
      if (manage && fx.impact) {
        // MoM putaran 2 (spek 11.2): status dibaca dari sesi dampak, bukan disalin
        Object.assign(out, { impact: a.impactSessionId ? { sessionId: a.impactSessionId, status: a.impactStatus } : null, impactAvailable: Boolean(a.impactAvailable) });
      }
      if (manage) Object.assign(out, { findingId: a.findingId, competencyId: a.competencyId, performanceRecordId: a.performanceRecordId, involvesIndividual: a.involvesIndividual });
      if (detail) out.detail = a.detail;
      return out;
    }
    /** HR: ringkasan tanpa transkrip (PO-6). Pemilik: `turns` ditambahkan oleh rutenya sendiri. */
    const publicVerification = (v) => ({
      id: v.id, actionId: v.actionId, actionTitle: v.actionTitle, actionDueDate: v.actionDueDate, ownerUserId: v.ownerUserId, ownerName: v.ownerName,
      status: v.status, dueDate: v.dueDate, assignedAt: v.assignedAt, startedAt: v.startedAt, endedAt: v.endedAt,
      reportedStatus: v.reportedStatus, summary: v.summary, aiProvider: v.aiProvider,
    });
    /** Pemilik lama (tindakan sudah dialihkan atau ditandai individu) tidak lagi menerima judul tindakan yang sekarang. */
    const ownerView = (v) => {
      const out = publicVerification(v);
      if (v.actionOwnerUserId !== v.ownerUserId || v.actionInvolvesIndividual) out.actionTitle = 'Tindakan perbaikan (sudah dialihkan)';
      return out;
    };
    const aiAction = (v) => ({ title: v.actionTitle, category: v.actionCategory, dueDate: v.actionDueDate });

    // ---------- Tindakan perbaikan ----------
    r.get('/actions', dashboard, wrap(async (req, res) => {
      const access = await level(req, [LEVELS.MANAGE, LEVELS.READ, LEVELS.SUMMARY, LEVELS.OWNER]);
      const approvedOnly = access.level !== LEVELS.MANAGE;
      const { status, category } = req.query;
      if (status && !STATUSES.includes(status)) throw badRequest('status tidak dikenal');
      if (category && !CATEGORIES.includes(category)) throw badRequest('category tidak dikenal');
      const hidden = req.query.hidden === '1';
      if (hidden && access.level !== LEVELS.MANAGE) throw forbidden('ROLE_FORBIDDEN', 'Hanya HR yang bisa melihat tindakan yang menyangkut individu');

      const all = await db.listActions(req.tenantId, { scope: access.scope, hidden, approvedOnly });
      const meta = { level: access.level };
      if (access.level === LEVELS.MANAGE) {
        meta.hiddenIndividual = await db.countHidden(req.tenantId);
        if (await workflowOn(req)) meta.pending = await db.countPendingApproval(req.tenantId);
      }
      // KPI dari himpunan utama yang boleh dilihat pemanggil, sebelum filter query. Tindakan yang menyangkut
      // individu tidak pernah ikut KPI, juga saat HR membuka daftar hidden=1.
      const visible = hidden ? await db.listActions(req.tenantId, { scope: access.scope, hidden: false, approvedOnly }) : all;
      const body = { data: [], kpis: kpis(visible, today()), meta };
      if (access.level !== LEVELS.SUMMARY) {
        const rows = all.filter((a) => (!status || a.status === status) && (!category || a.category === category));
        await audit.readIndividual(req, 'ina.actions', { employeeIds: rows.map((a) => a.ownerUserId), objectType: 'ina_action', objectIds: rows.map((a) => a.id) });
        body.data = rows.map((a) => publicAction(a, access.level, { me: req.user.id, fx: req.inaFx }));
      }
      res.json(body);
    }));

    /** Tindakan yang boleh dilihat pemanggil; selain itu 404 (keberadaannya tidak dibocorkan). */
    async function loadAction(req, levels = [LEVELS.MANAGE, LEVELS.READ, LEVELS.OWNER]) {
      const access = await level(req, levels);
      const a = isUuid(req.params.id) ? await db.getAction(req.tenantId, req.params.id) : null;
      if (!a) throw notFound('Tindakan tidak ditemukan');
      if (access.level !== LEVELS.MANAGE) {
        const visible = !a.involvesIndividual && a.approvalStatus === 'approved' && (access.scope.all || (a.ownerUserId && access.scope.userIds.includes(a.ownerUserId)));
        if (!visible) throw notFound('Tindakan tidak ditemukan');
      }
      return { action: a, access };
    }

    r.get('/actions/:id', dashboard, wrap(async (req, res) => {
      const { action, access } = await loadAction(req);
      await audit.readIndividual(req, 'ina.action', { employeeIds: [action.ownerUserId], objectType: 'ina_action', objectIds: [action.id] });
      res.json({ data: publicAction(action, access.level, { detail: true, me: req.user.id, fx: req.inaFx }) });
    }));

    // Pilihan pemilik untuk formulir HR: akun aktif tenant (nama dan jabatan saja)
    r.get('/owners', dashboard, wrap(async (req, res) => {
      await level(req, MANAGE);
      const rows = await db.ownerOptions(req.tenantId);
      // PK-U5: canOwn (bisa jadi pemilik tindakan yang disetujui) hanya saat alur persetujuan menyala
      const wf = await workflowOn(req);
      res.json({ data: wf ? rows : rows.map(({ canOwn, ...o }) => o) }); // eslint-disable-line no-unused-vars
    }));

    /** Validasi field tindakan yang ada di body; rujukan dicari ulang dalam tenant. */
    async function readFields(req, body, { creating, current = null }) {
      const out = {};
      if (creating || has(body, 'title')) out.title = text(body, 'title', 'Judul tindakan', 255, { required: true, min: 3 });
      if (has(body, 'detail')) out.detail = text(body, 'detail', 'Detail', 4000);
      if (creating || has(body, 'category')) {
        if (!CATEGORIES.includes(body.category)) throw badRequest(`Kategori harus salah satu dari: ${CATEGORIES.join(', ')}`);
        out.category = body.category;
      }
      if (has(body, 'subLabel')) out.subLabel = text(body, 'subLabel', 'Sub-label', 64);
      if (has(body, 'actionText')) out.actionText = text(body, 'actionText', 'Tindakan', 1000, { min: 3 });
      if (has(body, 'sourceRef')) out.sourceRef = text(body, 'sourceRef', 'Asal gap', 255);
      if (has(body, 'dueDate')) {
        if (body.dueDate !== null && !isDate(body.dueDate)) throw badRequest('Tenggat harus berformat YYYY-MM-DD');
        out.dueDate = body.dueDate;
      }
      if (has(body, 'involvesIndividual')) {
        if (typeof body.involvesIndividual !== 'boolean') throw badRequest('involvesIndividual harus true atau false');
        out.involvesIndividual = body.involvesIndividual;
      }
      // rujukan hanya diperiksa bila nilainya berubah: pemilik yang sudah nonaktif tidak mengunci ubahan field lain
      const sameRef = (key, value) => current && value === current[key];
      if (has(body, 'ownerUserId')) {
        const owner = normId(body.ownerUserId);
        if (owner !== null && !sameRef('ownerUserId', owner) && !(isUuid(owner) && (await db.activeUser(req.tenantId, owner)))) {
          throw badRequest('Pemilik tidak ditemukan');
        }
        out.ownerUserId = owner;
      }
      for (const [key, label, lookup] of [['competencyId', 'Kompetensi', db.competencyName], ['performanceRecordId', 'Data kinerja', db.metricName]]) {
        if (!has(body, key)) continue;
        const ref = normId(body[key]);
        if (ref !== null && !sameRef(key, ref) && !(isUuid(ref) && (await lookup(req.tenantId, ref)))) throw badRequest(`${label} tidak ditemukan`);
        out[key] = ref;
      }
      return out;
    }
    const auditAction = (req, verb, a, extra = {}) => audit.record(req, verb, 'ina.action', {
      objectIds: [a.id], ...(a.ownerUserId ? { employeeIds: [a.ownerUserId] } : {}), ...extra,
    });
    // status temuan milik TNA yang diubah dari INA dicatat dengan sumber daya TNA (PK-15), `via` = layar asal
    const auditFinding = async (req, change, employeeId) => {
      if (!change) return;
      await audit.record(req, 'update', 'tna.finding', {
        objectIds: [change.id], status: { from: change.from, to: change.to }, via: 'ina', ...(employeeId ? { employeeIds: [employeeId] } : {}),
      });
    };

    r.post('/actions', dashboard, wrap(async (req, res) => {
      await level(req, MANAGE);
      const body = { ...(req.body || {}) };
      // PK-U5: saat alur persetujuan menyala tindakan manual juga menunggu persetujuan; isian kosong diisi saran aturan
      const wf = await workflowOn(req);
      const sug = wf && typeof body.title === 'string' ? ruleSuggestion(body.title) : null;
      if (sug && body.category === undefined) { body.category = sug.category; if (sug.subLabel && body.subLabel === undefined) body.subLabel = sug.subLabel; }
      // teks tindakan bawaan mengikuti kategori yang dipakai (pilihan HR bila dikirim), bukan kategori tebakan
      if (sug && body.actionText === undefined) body.actionText = RULE_ACTION[body.category] || sug.action;
      const fields = await readFields(req, body, { creating: true });
      if (wf) Object.assign(fields, { approvalStatus: 'pending', suggestion: sug });
      if (fields.subLabel && fields.category !== 'lainnya') throw badRequest('Sub-label hanya untuk kategori lainnya');

      let finding = null;
      if (has(body, 'findingId') && body.findingId !== null) {
        finding = isUuid(body.findingId) ? await db.finding(req.tenantId, body.findingId) : null;
        if (!finding) throw badRequest('Temuan tidak ditemukan');
        // keputusan user 19 Nov: temuan dari wawancara yang persetujuannya ditarik dibekukan
        if (finding.frozen) throw conflict('CONSENT_WITHDRAWN', 'Karyawan menarik persetujuan wawancara ini. Temuan dan rencananya dibekukan.');
        if (finding.category !== 'non_training') throw badRequest('Hanya temuan di luar pelatihan yang bisa dijadikan tindakan perbaikan');
        if (!['approved', 'edited'].includes(finding.reviewStatus)) throw badRequest('Temuan ini belum ditinjau HR');
        // temuan wawancara selalu berasal dari satu karyawan: HR wajib memutuskan apakah tindakannya menyangkut individu
        if (typeof body.involvesIndividual !== 'boolean') throw badRequest('Tentukan involvesIndividual (true/false) untuk tindakan dari temuan');
        const existing = await db.actionIdByFinding(req.tenantId, finding.id);
        if (existing) throw conflict('DUPLICATE', 'Temuan ini sudah punya tindakan perbaikan', { actionId: existing });
        fields.findingId = finding.id;
        if (fields.competencyId === undefined) fields.competencyId = finding.competencyId;
        if (fields.performanceRecordId === undefined) fields.performanceRecordId = finding.performanceRecordId;
      }
      if (!fields.sourceRef) {
        // hanya dari kamus kompetensi; nama metrik kinerja adalah baris milik satu karyawan, jadi tidak dibawa ke kolom
        // yang terlihat atasan (review egm CD-7)
        fields.sourceRef = (fields.competencyId && (await db.competencyName(req.tenantId, fields.competencyId))) || null;
      }
      const created = await db.createAction(req.tenantId, fields, req.user.id);
      if (!created) throw conflict('DUPLICATE', 'Temuan ini sudah punya tindakan perbaikan');
      await auditAction(req, 'create', created, { category: created.category, fromFinding: Boolean(created.findingId) });
      await auditFinding(req, created.effects.finding, finding && finding.userId);
      res.status(201).json({ data: publicAction(created, LEVELS.MANAGE, { detail: true, me: req.user.id, fx: req.inaFx }) });
    }));

    r.patch('/actions/:id', dashboard, wrap(async (req, res) => {
      const { action: current } = await loadAction(req, MANAGE);
      const body = req.body || {};
      if (has(body, 'findingId')) throw badRequest('Temuan asal tidak bisa diganti');
      const patch = await readFields(req, body, { creating: false, current });
      if (has(body, 'status')) {
        if (!STATUSES.includes(body.status)) throw badRequest('status tidak dikenal');
        patch.status = body.status;
      }
      if (!Object.keys(patch).length) throw badRequest('Tidak ada perubahan yang dikirim');
      const changed = Object.keys(patch).filter((k) => patch[k] !== current[k]);
      if (!changed.length) return res.json({ data: publicAction(current, LEVELS.MANAGE, { detail: true, fx: req.inaFx }) });

      // PK-U5: tindakan yang menunggu persetujuan hanya bisa ditolak; yang sudah disetujui wajib punya pemilik dan tenggat
      const wf = await workflowOn(req);
      const reopening = current.status === 'rejected' && patch.status === 'new';
      if (current.approvalStatus === 'pending' && changed.includes('status') && patch.status !== 'rejected' && !reopening) {
        throw conflict('NOT_APPROVED', 'Setujui tindakan ini dulu sebelum mengubah statusnya');
      }
      const ownerChanged = wf && current.approvalStatus === 'approved' && changed.includes('ownerUserId');
      if (wf && current.approvalStatus === 'approved') {
        if (changed.includes('dueDate') && !patch.dueDate) throw badRequest('Tenggat wajib untuk tindakan yang sudah disetujui');
        if (ownerChanged && !(patch.ownerUserId && (await db.eligibleOwner(req.tenantId, patch.ownerUserId)))) {
          throw new HttpError(400, 'OWNER_ROLE', 'Pemilik harus akun berperan Atasan atau HR');
        }
      }
      const next = { ...current, ...patch };
      if (next.subLabel && next.category !== 'lainnya') {
        if (changed.includes('subLabel')) throw badRequest('Sub-label hanya untuk kategori lainnya');
        patch.subLabel = null; // kategori pindah dari "lainnya": sub-label ikut dikosongkan
        changed.push('subLabel');
      }
      if (changed.includes('status') && !canTransition(current.status, patch.status)) {
        throw conflict('INVALID_TRANSITION', `Status tidak bisa berubah dari ${current.status} ke ${patch.status}`);
      }
      // verifikasi terbuka tidak lagi relevan bila pemilik berganti, tindakan ditutup, atau tindakan disembunyikan;
      // status temuan asal ikut berubah. Semuanya dalam satu transaksi bersama perubahan tindakan (review egm IC-1).
      const nextStatus = changed.includes('status') ? patch.status : current.status;
      const nextIndividual = changed.includes('involvesIndividual') ? patch.involvesIndividual : current.involvesIndividual;
      let reason = null;
      if (changed.includes('ownerUserId')) reason = 'owner_changed';
      else if (!isOpen(nextStatus)) reason = 'action_closed';
      else if (nextIndividual) reason = 'involves_individual';
      let findingStatus = null;
      if (current.findingId && changed.includes('status')) {
        if (nextStatus === 'done') findingStatus = 'resolved';
        else if (current.status === 'done') findingStatus = 'planned';
      }
      const saved = await db.updateAction(req.tenantId, current.id, Object.fromEntries(changed.map((k) => [k, patch[k]])), current.status, {
        cancelVerifications: Boolean(reason), finding: findingStatus ? { id: current.findingId, status: findingStatus } : null,
        actorId: req.user.id, resetNotified: ownerChanged,
      });
      if (!saved) throw conflict('INVALID_TRANSITION', 'Status tindakan ini baru saja diubah orang lain. Muat ulang lalu coba lagi.');
      if (saved.effects.removedFileKey) {
        await removeFile(saved.effects.removedFileKey);
        await audit.record(req, 'delete', 'ina.action_evidence', { objectType: 'ina_action', objectIds: [current.id], reason: 'action_changed' });
      }
      const cancelled = saved.effects.cancelled;
      // isi judul/detail tidak ikut ke audit; cukup nama kolom
      const meta = { fields: changed };
      if (changed.includes('status')) meta.status = { from: current.status, to: saved.status };
      if (changed.includes('ownerUserId')) { meta.owner = { from: current.ownerUserId, to: saved.ownerUserId }; meta.employeeIds = [current.ownerUserId, saved.ownerUserId].filter(Boolean); }
      if (cancelled.length) meta.cancelledVerifications = cancelled;
      if (saved.effects.impactReleased) meta.impactReleased = saved.effects.impactReleased;
      await auditAction(req, 'update', saved, meta);
      for (const vid of cancelled) {
        await audit.record(req, 'update', 'ina.verification', {
          objectIds: [vid], actionId: current.id, employeeIds: [current.ownerUserId].filter(Boolean), event: 'cancelled', reason,
        });
      }
      await auditFinding(req, saved.effects.finding);
      let notified;
      if (ownerChanged) {
        notified = await notifyOwner(req, saved);
        await auditAction(req, 'update', saved, { event: 'owner_changed', owner: { from: current.ownerUserId, to: saved.ownerUserId }, notified, employeeIds: [current.ownerUserId, saved.ownerUserId].filter(Boolean) });
      }
      const fresh = cancelled.length || ownerChanged ? await db.getAction(req.tenantId, saved.id) : saved;
      return res.json({ data: publicAction(fresh, LEVELS.MANAGE, { detail: true, me: req.user.id, fx: req.inaFx }), ...(notified === undefined ? {} : { notified }) });
    }));

    // ---------- PK-U5: saran AI, persetujuan HR, notifikasi, tindak lanjut pemilik ----------
    async function recordUsage(req, usage) {
      if (!stores.aiUsage || !Array.isArray(usage)) return;
      for (const u of usage) {
        try {
          await stores.aiUsage.record(req.tenantId, {
            userId: req.user.id, submodule: 'ina', operation: u.operation, provider: u.provider, model: u.model,
            inputTokens: u.inputTokens, outputTokens: u.outputTokens, latencyMs: u.latencyMs, costUsd: estimateCost(u, aiConfig),
          });
        } catch (e) { console.error('Gagal mencatat pemakaian AI saran INA:', e.message); }
      }
    }
    const fmtDate = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    /** Email ke pemilik. Tanpa judul temuan dan teks tindakan (bisa memuat detail operasional). Gagal -> false. */
    // tindakan yang menyangkut individu tidak pernah terlihat pemiliknya; tindakan yang sudah ditutup tidak perlu ditindaklanjuti
    const notifiable = (a) => Boolean(a.ownerUserId) && !a.involvesIndividual && isOpen(a.status) && a.approvalStatus === 'approved';
    async function notifyOwner(req, action) {
      if (!mailer || !notifiable(action)) return false;
      const u = await db.contact(req.tenantId, action.ownerUserId);
      if (!u || !u.email) return false;
      try {
        await mailer.send({
          to: u.email,
          subject: 'Tindakan perbaikan baru untuk Anda',
          text: [
            `Halo ${u.name || ''},`.replace(' ,', ','), '',
            'HR menugaskan satu tindakan perbaikan kepada Anda di ELGOS.',
            `Kategori: ${CATEGORY_LABEL[action.category] || action.category}.`,
            action.dueDate ? `Tenggat: ${fmtDate(action.dueDate)}.` : '', '',
            'Buka Improvement Needs untuk melihat rinciannya, lalu perbarui statusnya: Mulai kerjakan, dan Tandai selesai dengan catatan serta tautan bukti.',
            appBaseUrl ? `${String(appBaseUrl).replace(/\/$/, '')}/ina` : '', '',
            'Pesan ini dikirim oleh tim HR lewat ELGOS.',
          ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n'),
        });
      } catch (e) {
        console.error(`[ina.notify] gagal kirim: ${e.message}`);
        return false;
      }
      await db.markNotified(req.tenantId, action.id);
      return true;
    }

    /**
     * MoM final (action item 4): laporan penyelesaian ke semua HR aktif selain penyelesai. Tanpa judul temuan, teks
     * tindakan, catatan, bukti, dan nama penyelesai (pola email PK-U5). true bila minimal satu terkirim.
     */
    async function notifyHr(req, action) {
      if (!mailer) return false;
      const { recipients, total } = await db.hrRecipients(req.tenantId, { exclude: action.completedBy });
      if (total > recipients.length) console.error(`[ina.notify-hr] ${total} akun HR, hanya ${recipients.length} yang dikirimi`);
      if (!recipients.length) return false;
      const doneOn = new Date(action.completedAt || Date.now()).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });
      const link = appBaseUrl ? `${String(appBaseUrl).replace(/\/$/, '')}/ina?selesai=1` : '';
      const results = await Promise.allSettled(recipients.map((u) => mailer.send({
        to: u.email,
        subject: 'Tindakan perbaikan selesai dilaporkan',
        text: [
          `Halo ${u.name || ''},`.replace(' ,', ','), '',
          'Pemilik tindakan perbaikan melaporkan satu tindakan selesai di ELGOS.',
          `Kategori: ${CATEGORY_LABEL[action.category] || action.category}.`,
          `Tanggal selesai: ${doneOn}.`, '',
          'Buka Improvement Needs untuk melihat catatan penyelesaian dan buktinya.',
          link, '',
          'Pesan ini dikirim otomatis oleh ELGOS.',
        ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n'),
      })));
      for (const x of results) if (x.status === 'rejected') console.error(`[ina.notify-hr] gagal kirim: ${x.reason && x.reason.message}`);
      return results.some((x) => x.status === 'fulfilled');
    }

    // HR membuka ringkasan penyelesaian: laporan ditandai sudah dilihat (pengingat dan chip "Baru selesai" hilang)
    r.post('/actions/:id/completion-seen', dashboard, workflow, wrap(async (req, res) => {
      const { action } = await loadAction(req, MANAGE);
      if (action.status !== 'done') throw conflict('NOT_DONE', 'Tindakan ini belum berstatus Selesai');
      const first = !action.completionSeenAt;
      if (!(await db.markCompletionSeen(req.tenantId, action.id))) throw conflict('NOT_DONE', 'Tindakan ini baru saja dibuka lagi. Muat ulang lalu coba lagi.');
      if (first) await auditAction(req, 'update', action, { event: 'completion_seen' });
      res.json({ data: publicAction(await db.getAction(req.tenantId, action.id), LEVELS.MANAGE, { detail: true, me: req.user.id, fx: req.inaFx }) });
    }));

    // MoM putaran 2 (spek 11.2): wawancara ulang karyawan asal temuan untuk mengukur dampak tindakan yang sudah Selesai.
    // Satu per tindakan dan di luar batas run per gap; boleh diminta lagi hanya bila sesi dampak sebelumnya dibatalkan.
    const impactFlag = requireFlag(flags, FLAGS.INA_IMPACT_INTERVIEW, 'Wawancara ukur dampak belum diaktifkan untuk organisasi Anda');
    r.post('/actions/:id/impact-interview', dashboard, workflow, impactFlag, wrap(async (req, res) => {
      const { action } = await loadAction(req, MANAGE);
      if (action.status !== 'done') throw conflict('NOT_DONE', 'Tindakan ini belum berstatus Selesai');
      if (action.impactSessionId && action.impactStatus !== 'abandoned') throw conflict('IMPACT_EXISTS', 'Wawancara ukur dampak untuk tindakan ini sudah diminta');
      const src = await db.impactSource(req.tenantId, action.id);
      if (!src) throw conflict('NO_INTERVIEW', 'Temuan tindakan ini tidak berasal dari wawancara gap, jadi tidak bisa diwawancarai ulang');
      if (!src.employeeActive) throw conflict('EMPLOYEE_INACTIVE', 'Akun karyawan ini sudah tidak aktif, jadi wawancara tidak bisa ditugaskan');
      const body = req.body || {};
      const now = new Date();
      // Tenggat sama dengan penugasan gap: besok sampai 30 hari (WIB); bawaan 7 hari
      const dueAt = parseDueDate(body.dueDate === undefined || body.dueDate === null ? wibDateAfter(now, IMPACT_DUE_DAYS) : body.dueDate, now);
      const status = await stores.projectsExtra.status(req.tenantId, src.projectId);
      if (status === 'closed') throw conflict('PROJECT_CLOSED', 'Proyek wawancara asal sudah ditutup');
      const result = await stores.interviews.assign(req.tenantId, {
        projectId: src.projectId, assignedBy: req.user.id, now, durationMinutes: IMPACT_MINUTES, ignoreLimit: true,
        dueAt,
        eligible: [{ userId: src.userId, jobRoleId: src.jobRoleId, triggerRecordIds: [] }],
        focus: { kind: src.kind, competencyId: src.competencyId, metricType: src.metricType, metricKey: src.metricKey, period: src.period, label: impactLabel(src.label) },
      });
      const [made] = result.assigned;
      if (!made) {
        // permintaan bersamaan dari HR lain bisa baru saja membuat sesi dampaknya: jawab IMPACT_EXISTS, bukan OPEN_SESSION
        const fresh = await db.getAction(req.tenantId, action.id);
        if (fresh && fresh.impactSessionId && fresh.impactSessionId !== action.impactSessionId) throw conflict('IMPACT_EXISTS', 'Wawancara ukur dampak untuk tindakan ini sudah diminta');
        throw conflict('OPEN_SESSION', 'Karyawan ini masih punya wawancara yang belum selesai di proyek yang sama');
      }
      if (!(await db.setImpact(req.tenantId, action.id, { sessionId: made.sessionId, prev: action.impactSessionId }))) {
        await stores.interviews.cancelAssigned(req.tenantId, made.sessionId);
        throw conflict('IMPACT_EXISTS', 'Tindakan ini baru saja diubah. Muat ulang lalu coba lagi.');
      }
      await audit.record(req, 'create', 'tna.interview_assignment', {
        employeeIds: [src.userId], objectType: 'interview_session', objectIds: [made.sessionId], reason: 'ina_impact', actionId: action.id,
        dueAt: new Date(made.inviteExpiresAt).toISOString(), durationMinutes: IMPACT_MINUTES, replaced: made.replaced ? 1 : 0,
      });
      res.status(201).json({ data: publicAction(await db.getAction(req.tenantId, action.id), LEVELS.MANAGE, { detail: true, me: req.user.id, fx: req.inaFx }) });
    }));

    r.post('/actions/:id/suggestion', dashboard, workflow, wrap(async (req, res) => {
      const { action } = await loadAction(req, MANAGE);
      if (action.approvalStatus !== 'pending') throw conflict('ALREADY_APPROVED', 'Tindakan ini sudah disetujui');
      if (action.status === 'rejected') throw conflict('REJECTED', 'Tindakan ini sudah ditolak. Buka lagi dulu bila ingin meminta saran.');
      const competencyName = action.competencyId ? await db.competencyName(req.tenantId, action.competencyId) : null;
      const { aiError, ...sug } = await suggester.suggest({ title: action.title, competencyName });
      // RV-1.12: saran aturan tetap dipakai, tetapi kegagalan AI meninggalkan satu baris ai_failure
      if (aiError) logAiFailure(console, req, aiError.isAiError ? aiError : { code: 'AI_UNEXPECTED', status: 200, cause: aiError });
      await recordUsage(req, sug.usage);
      // isian yang sudah HR ubah dari saran sebelumnya tidak ditimpa (spek 8, triase code review)
      const overwrite = {
        category: !action.suggestionSource || (action.category === action.suggestedCategory && (action.subLabel ?? null) === (action.suggestedSubLabel ?? null)),
        action: !action.suggestionSource || action.actionText === action.suggestedAction,
      };
      if (!(await db.applySuggestion(req.tenantId, action.id, sug, overwrite))) throw conflict('ALREADY_APPROVED', 'Tindakan ini baru saja disetujui');
      await auditAction(req, 'update', action, { event: 'suggested', source: sug.source });
      res.json({ data: publicAction(await db.getAction(req.tenantId, action.id), LEVELS.MANAGE, { detail: true, me: req.user.id, fx: req.inaFx }) });
    }));

    r.post('/actions/:id/approve', dashboard, workflow, wrap(async (req, res) => {
      const { action } = await loadAction(req, MANAGE);
      if (action.approvalStatus !== 'pending') throw conflict('ALREADY_APPROVED', 'Tindakan ini sudah disetujui');
      if (action.status !== 'new') throw conflict('INVALID_STATE', 'Hanya tindakan berstatus Baru yang bisa disetujui');
      const body = req.body || {};
      if (!CATEGORIES.includes(body.category)) throw badRequest(`Kategori harus salah satu dari: ${CATEGORIES.join(', ')}`);
      const subLabel = body.category === 'lainnya' ? text(body, 'subLabel', 'Sub-label', 64, { required: true }) : null;
      const actionText = text(body, 'actionText', 'Tindakan', 1000, { required: true, min: 3 });
      if (!isDate(body.dueDate)) throw badRequest('Tenggat wajib diisi dengan format YYYY-MM-DD');
      if (body.dueDate < todayWib()) throw badRequest('Tenggat tidak boleh sebelum hari ini');
      const owner = has(body, 'ownerUserId') && body.ownerUserId !== null ? normId(body.ownerUserId) : action.ownerUserId;
      if (!owner) throw new HttpError(400, 'NO_OWNER', 'Pilih pemilik tindakan');
      if (!(isUuid(owner) && (await db.eligibleOwner(req.tenantId, owner)))) throw new HttpError(400, 'OWNER_ROLE', 'Pemilik harus akun berperan Atasan atau HR');
      if (action.findingId) {
        const finding = await db.finding(req.tenantId, action.findingId);
        if (finding && finding.frozen) throw conflict('CONSENT_WITHDRAWN', 'Karyawan menarik persetujuan wawancara ini. Temuan dan rencananya dibekukan.');
      }
      const saved = await db.approveAction(req.tenantId, action.id, { category: body.category, subLabel, actionText, dueDate: body.dueDate, ownerUserId: owner, approvedBy: req.user.id });
      if (!saved) throw conflict('ALREADY_APPROVED', 'Tindakan ini baru saja disetujui atau diubah. Muat ulang lalu coba lagi.');
      const notified = await notifyOwner(req, saved);
      await auditAction(req, 'update', saved, {
        event: 'approved', notified, category: saved.category, fromSuggestion: saved.suggestedCategory === saved.category && saved.suggestedAction === saved.actionText,
      });
      const fresh = await db.getAction(req.tenantId, action.id);
      res.json({ data: publicAction(fresh, LEVELS.MANAGE, { detail: true, me: req.user.id, fx: req.inaFx }), notified });
    }));

    r.post('/actions/:id/notify', dashboard, workflow, wrap(async (req, res) => {
      const { action } = await loadAction(req, MANAGE);
      if (action.approvalStatus !== 'approved') throw conflict('NOT_APPROVED', 'Setujui tindakan ini dulu sebelum mengirim email');
      if (!action.ownerUserId) throw new HttpError(400, 'NO_OWNER', 'Tindakan ini belum punya pemilik');
      if (!notifiable(action)) throw conflict('NOT_NOTIFIABLE', 'Tindakan ini menyangkut individu atau sudah ditutup, jadi tidak dikirim ke pemilik');
      const notified = await notifyOwner(req, action);
      await auditAction(req, 'update', action, { event: 'notified', notified });
      res.json({ data: publicAction(await db.getAction(req.tenantId, action.id), LEVELS.MANAGE, { detail: true, me: req.user.id, fx: req.inaFx }), notified });
    }));

    // ---------- MoM putaran 2 (spek 11.1): berkas bukti penyelesaian ----------
    const evidenceFlag = requireFlag(flags, FLAGS.INA_EVIDENCE_FILE, 'Lampiran berkas bukti belum diaktifkan untuk organisasi Anda');
    const noStorage = () => new HttpError(501, 'STORAGE_NOT_CONFIGURED', 'Penyimpanan berkas belum dikonfigurasi di server ini');
    const tooLarge = () => new HttpError(413, 'FILE_TOO_LARGE', `Berkas melebihi batas ${Math.floor(maxBytes / (1024 * 1024)) || 1} MB`);
    /** Berkas yang dilepas dari tindakan: galat hapus dicatat, tidak menggagalkan perubahan yang sudah tersimpan. */
    async function removeFile(key) {
      if (!key || !storage) return;
      try { await storage.remove(key); } catch (e) { console.error(`[ina.evidence] berkas ${key} gagal dihapus: ${e.message}`); }
    }
    /** Tindakan milik pemanggil yang masih bisa diberi berkas. Semua pemeriksaan tanpa isi berkas, sebelum body dibaca. */
    const beforeUpload = wrap(async (req, _res, next) => {
      const access = await accessOf(req);
      if (!access.level) throw forbidden('ROLE_FORBIDDEN', 'Tindakan perbaikan hanya untuk HR dan atasan');
      const a = isUuid(req.params.id) ? await db.getAction(req.tenantId, req.params.id) : null;
      if (!a || a.ownerUserId !== req.user.id || a.approvalStatus !== 'approved' || a.involvesIndividual) throw notFound('Tindakan tidak ditemukan');
      if (a.status !== 'in_progress') throw conflict('INVALID_STATE', 'Berkas bukti hanya bisa dilampirkan saat tindakan Sedang berjalan');
      if (!storage) throw noStorage();
      if (Number(req.headers['content-length']) > maxBytes) throw tooLarge();
      req.inaAction = a;
      next();
    });
    const readBody = express.raw({ type: () => true, limit: maxBytes });
    const bodyErrors = (err, _req, _res, next) => next(err && err.type === 'entity.too.large' ? tooLarge() : err);

    r.post('/actions/:id/evidence-file', dashboard, workflow, evidenceFlag, beforeUpload, readBody, bodyErrors, wrap(async (req, res) => {
      const a = req.inaAction;
      if (!Buffer.isBuffer(req.body) || !req.body.length) throw badRequest('Kirim isi berkas sebagai body dengan ?filename=nama.pdf');
      const type = detectType(req.body);
      if (!type || !EVIDENCE_MIMES.includes(type.mime)) throw new HttpError(400, 'FILE_TYPE', 'Berkas bukti harus PDF atau gambar (JPEG, PNG, WebP)');
      const key = newKey(req.tenantId);
      await storage.put(key, req.body);
      let saved;
      try {
        saved = await db.setEvidenceFile(req.tenantId, a.id, {
          ownerId: req.user.id, key, name: safeFilename(req.query.filename, `bukti.${type.ext}`), mime: type.mime, size: req.body.length,
        });
      } catch (e) { await removeFile(key); throw e; }
      if (!saved) { await removeFile(key); throw conflict('INVALID_STATE', 'Tindakan ini baru saja diubah. Muat ulang lalu coba lagi.'); }
      await removeFile(saved.oldKey);
      await audit.record(req, 'create', 'ina.action_evidence', { objectType: 'ina_action', objectIds: [a.id], mime: type.mime, sizeBytes: req.body.length, replaced: Boolean(saved.oldKey) });
      res.status(201).json({ data: publicAction(await db.getAction(req.tenantId, a.id), (await accessOf(req)).level, { detail: true, me: req.user.id, fx: req.inaFx }) });
    }));

    // Unduh: HR (manage) atau pemilik tindakan sekarang; selain itu 404 (keberadaan berkas tidak dibocorkan)
    r.get('/actions/:id/evidence-file', dashboard, workflow, evidenceFlag, wrap(async (req, res) => {
      const access = await accessOf(req);
      if (!access.level) throw forbidden('ROLE_FORBIDDEN', 'Tindakan perbaikan hanya untuk HR dan atasan');
      const a = isUuid(req.params.id) ? await db.getAction(req.tenantId, req.params.id) : null;
      const allowed = a && !a.involvesIndividual && (access.level === LEVELS.MANAGE || a.ownerUserId === req.user.id);
      if (!allowed) throw notFound('Berkas tidak ditemukan');
      if (!storage) throw noStorage();
      const buf = a.evidenceFileKey ? await storage.get(a.evidenceFileKey) : null;
      if (!buf) throw notFound('Berkas tidak ditemukan');
      await audit.record(req, 'read', 'ina.action_evidence', { objectType: 'ina_action', objectIds: [a.id], employeeIds: [a.ownerUserId] });
      res.set({
        'Content-Type': a.evidenceFileMime, 'Content-Length': String(buf.length), 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(safeFilename(a.evidenceFileName, 'bukti'))}`,
      });
      res.end(buf);
    }));

    // Pemilik (biasanya atasan langsung) menindaklanjuti tindakan yang ditugaskan kepadanya. Selain pemilik: 404.
    r.post('/actions/:id/owner-status', dashboard, workflow, wrap(async (req, res) => {
      const access = await accessOf(req);
      if (!access.level) throw forbidden('ROLE_FORBIDDEN', 'Tindakan perbaikan hanya untuk HR dan atasan');
      const a = isUuid(req.params.id) ? await db.getAction(req.tenantId, req.params.id) : null;
      if (!a || a.ownerUserId !== req.user.id || a.approvalStatus !== 'approved' || a.involvesIndividual) throw notFound('Tindakan tidak ditemukan');
      const body = req.body || {};
      const to = body.status;
      if (!['in_progress', 'done'].includes(to) || !canOwnerTransition(a.status, to)) {
        throw conflict('INVALID_TRANSITION', `Status tidak bisa berubah dari ${a.status} ke ${to}`);
      }
      let note = null; let evidenceUrl = null;
      if (to === 'done') {
        note = text(body, 'note', 'Catatan penyelesaian', 2000, { required: true, min: 10 });
        evidenceUrl = typeof body.evidenceUrl === 'string' ? body.evidenceUrl.trim() : '';
        if (req.inaFx.evidenceFile) {
          // MoM putaran 2 (spek 11.1): bukti = tautan atau berkas yang sudah diunggah, salah satu wajib
          if (!evidenceUrl && !a.evidenceFileKey) throw badRequest('Lampirkan berkas bukti atau isi tautan bukti');
          if (evidenceUrl && !isEvidenceUrl(evidenceUrl)) throw badRequest('Tautan bukti harus berupa alamat http:// atau https:// tanpa nama pengguna dan sandi');
          evidenceUrl = evidenceUrl || null;
        } else if (!isEvidenceUrl(evidenceUrl)) throw badRequest('Tautan bukti wajib berupa alamat http:// atau https:// tanpa nama pengguna dan sandi');
      }
      const saved = await db.ownerStatus(req.tenantId, a.id, { from: a.status, to, ownerId: req.user.id, note, evidenceUrl });
      if (!saved) throw conflict('INVALID_TRANSITION', 'Tindakan ini baru saja diubah. Muat ulang lalu coba lagi.');
      const cancelled = saved.effects.cancelled;
      // Penyelesaian sudah tersimpan: galat pengiriman laporan tidak boleh menggagalkan jawaban atau audit (spek 1.1)
      const hrNotified = to === 'done'
        ? await notifyHr(req, saved).catch((e) => { console.error('[ina.notify-hr]', e.message); return false; })
        : undefined;
      await auditAction(req, 'update', saved, {
        event: 'owner_status', status: { from: a.status, to }, ...(cancelled.length ? { cancelledVerifications: cancelled } : {}), ...(hrNotified === undefined ? {} : { hrNotified }),
      });
      for (const vid of cancelled) {
        await audit.record(req, 'update', 'ina.verification', { objectIds: [vid], actionId: a.id, employeeIds: [a.ownerUserId], event: 'cancelled', reason: 'action_closed' });
      }
      await auditFinding(req, saved.effects.finding);
      res.json({ data: publicAction(saved, access.level, { detail: true, me: req.user.id, fx: req.inaFx }), ...(hrNotified === undefined ? {} : { hrNotified }) });
    }));

    // ---------- Akses atasan (K1 = PM-6; izin yang sama dengan daftar temuan di luar pelatihan TNA) ----------
    r.get('/access', dashboard, wrap(async (req, res) => {
      await level(req, MANAGE);
      const [grants, supervisors] = await Promise.all([
        stores.tna.nonTrainingGrants(req.tenantId),
        stores.people.list(req.tenantId, { all: true }, { roles: [ROLES.SUPERVISOR] }),
      ]);
      const byId = new Map(grants.map((g) => [g.supervisorId, g]));
      res.json({
        data: supervisors.map((s) => {
          const g = byId.get(s.id);
          return { supervisorId: s.id, name: s.name, email: s.email, granted: Boolean(g), grantedAt: g ? g.grantedAt : null, grantedByName: g ? g.grantedByName : null };
        }),
      });
    }));

    async function loadSupervisor(req) {
      await level(req, MANAGE);
      const person = isUuid(req.params.supervisorId) ? await stores.people.get(req.tenantId, req.params.supervisorId) : null;
      if (!person || person.role !== ROLES.SUPERVISOR) throw notFound('Atasan tidak ditemukan');
      return person;
    }
    r.put('/access/:supervisorId', dashboard, wrap(async (req, res) => {
      const sup = await loadSupervisor(req);
      const changed = await stores.tna.grantNonTraining(req.tenantId, sup.id, req.user.id);
      // satu izin, satu nama sumber daya audit (sama dengan TNA); `via` membedakan layar asalnya
      if (changed) await audit.record(req, 'create', 'tna.non_training_access', { supervisorId: sup.id, employeeIds: [sup.id], via: 'ina' });
      res.json({ data: { supervisorId: sup.id, granted: true, changed } });
    }));
    r.delete('/access/:supervisorId', dashboard, wrap(async (req, res) => {
      const sup = await loadSupervisor(req);
      const changed = await stores.tna.revokeNonTraining(req.tenantId, sup.id, req.user.id);
      if (changed) await audit.record(req, 'delete', 'tna.non_training_access', { supervisorId: sup.id, employeeIds: [sup.id], via: 'ina' });
      res.json({ data: { supervisorId: sup.id, granted: false, changed } });
    }));

    // ---------- Verifikasi AI ----------
    const verif = [dashboard, aiFlag];
    const auditVerification = (req, verb, v, extra = {}) => audit.record(req, verb, 'ina.verification', {
      objectIds: [v.id], actionId: v.actionId, employeeIds: [v.ownerUserId], ...extra,
    });

    r.post('/actions/:id/verifications', ...verif, wrap(async (req, res) => {
      const { action } = await loadAction(req, MANAGE);
      const body = req.body || {};
      if (has(body, 'dueDate') && body.dueDate !== null && !isDate(body.dueDate)) throw badRequest('Tenggat verifikasi harus berformat YYYY-MM-DD');
      if (action.approvalStatus === 'pending') throw conflict('NOT_APPROVED', 'Setujui tindakan ini dulu sebelum diverifikasi');
      if (!action.ownerUserId) throw new HttpError(400, 'NO_OWNER', 'Tindakan ini belum punya pemilik');
      if (action.involvesIndividual) throw conflict('INVALID_STATE', 'Tindakan yang menyangkut individu tidak diverifikasi lewat AI');
      if (!isOpen(action.status)) throw conflict('INVALID_STATE', 'Hanya tindakan berstatus Baru atau Berjalan yang bisa diverifikasi');
      if (!(await db.activeUser(req.tenantId, action.ownerUserId))) throw new HttpError(400, 'NO_OWNER', 'Akun pemilik tindakan sudah tidak aktif');
      const created = await db.createVerification(req.tenantId, { actionId: action.id, ownerUserId: action.ownerUserId, dueDate: body.dueDate || null, assignedBy: req.user.id });
      if (!created) {
        // null: masih ada verifikasi terbuka, atau tindakan baru saja berubah (ditutup, pindah pemilik, ditandai individu)
        const now = await db.getAction(req.tenantId, action.id);
        if (!now || now.ownerUserId !== action.ownerUserId || now.involvesIndividual || !isOpen(now.status)) {
          throw conflict('INVALID_STATE', 'Tindakan ini baru saja diubah. Muat ulang lalu coba lagi.');
        }
        throw conflict('DUPLICATE', 'Tindakan ini masih punya verifikasi yang belum selesai');
      }
      await auditVerification(req, 'create', created);
      res.status(201).json({ data: publicVerification(created) });
    }));

    r.get('/verifications', ...verif, wrap(async (req, res) => {
      await level(req, MANAGE);
      const rows = await db.listVerifications(req.tenantId);
      await audit.readIndividual(req, 'ina.verification_summary', { employeeIds: rows.map((v) => v.ownerUserId), objectType: 'ina_verification', objectIds: rows.map((v) => v.id) });
      res.json({ data: rows.map(publicVerification) });
    }));

    // Pemilik tindakan (peran apa pun) melihat verifikasi yang ditugaskan kepadanya
    r.get('/verifications/mine', ...verif, wrap(async (req, res) => {
      const rows = await db.listVerifications(req.tenantId, { ownerUserId: req.user.id });
      res.json({ data: rows.filter((v) => v.status !== 'cancelled').map(ownerView) });
    }));

    async function loadVerification(req) {
      const v = isUuid(req.params.id) ? await db.getVerification(req.tenantId, req.params.id) : null;
      if (!v) throw notFound('Verifikasi tidak ditemukan');
      return v;
    }
    /** Hanya pemilik; orang lain (termasuk HR) mendapat 404 di rute percakapan. */
    async function loadOwn(req) {
      const v = await loadVerification(req);
      if (v.ownerUserId !== req.user.id) throw notFound('Verifikasi tidak ditemukan');
      return v;
    }

    r.get('/verifications/:id', ...verif, wrap(async (req, res) => {
      const v = await loadVerification(req);
      if (v.ownerUserId === req.user.id) {
        const turns = await db.turns(req.tenantId, v.id);
        await audit.readIndividual(req, 'ina.verification_transcript', { employeeIds: [v.ownerUserId], objectType: 'ina_verification', objectIds: [v.id] });
        return res.json({ data: { ...ownerView(v), turns } });
      }
      if ((await accessOf(req)).level !== LEVELS.MANAGE) throw notFound('Verifikasi tidak ditemukan');
      await audit.readIndividual(req, 'ina.verification_summary', { employeeIds: [v.ownerUserId], objectType: 'ina_verification', objectIds: [v.id] });
      return res.json({ data: publicVerification(v) }); // tanpa turns (PO-6)
    }));

    r.post('/verifications/:id/consent', ...verif, wrap(async (req, res) => {
      const v = await loadOwn(req);
      const consentVersion = text(req.body || {}, 'consentVersion', 'Versi persetujuan', 32, { required: true });
      if (!isAcceptedConsentVersion('ina', consentVersion)) {
        throw new HttpError(400, 'CONSENT_VERSION_INVALID', 'Versi persetujuan tidak berlaku. Muat ulang halaman lalu setujui teks terbaru.');
      }
      const question = await verifier.nextQuestion({ action: aiAction(v), askedCount: 0, turns: [] });
      if (!(await db.moveVerification(req.tenantId, v.id, ['assigned'], 'in_progress', { consentVersion }))) {
        throw conflict('INVALID_STATE', 'Verifikasi ini sudah dimulai atau sudah ditutup');
      }
      await db.addTurn(req.tenantId, v.id, 'ai', question);
      await auditVerification(req, 'update', v, { event: 'consent', consentVersion });
      res.json({ data: { ...publicVerification(await db.getVerification(req.tenantId, v.id)), question, done: false } });
    }));

    /** Tutup percakapan: simpan ringkasan untuk HR. Status tindakan TIDAK diubah; keputusan tetap di HR. */
    async function finalize(req, v, turns) {
      const out = await verifier.summarize({ action: aiAction(v), turns });
      const moved = await db.moveVerification(req.tenantId, v.id, ['in_progress'], 'completed', { summary: out.summary, reportedStatus: out.reportedStatus, aiProvider: out.provider });
      if (!moved) throw conflict('INVALID_STATE', 'Verifikasi ini sudah ditutup');
      await auditVerification(req, 'update', v, { event: 'completed', reportedStatus: out.reportedStatus });
      return db.getVerification(req.tenantId, v.id);
    }

    r.post('/verifications/:id/turns', ...verif, wrap(async (req, res) => {
      const v = await loadOwn(req);
      if (v.status !== 'in_progress') throw conflict('INVALID_STATE', 'Verifikasi ini belum dimulai atau sudah ditutup');
      const answer = text(req.body || {}, 'text', 'Jawaban', 4000, { required: true });
      // status dan batas jawaban diperiksa lagi di dalam transaksi (request bersamaan, tarik diri, batal oleh HR)
      if (!(await db.addTurn(req.tenantId, v.id, 'human', answer, { maxHuman: verifier.maxQuestions }))) {
        throw conflict('INVALID_STATE', 'Verifikasi ini sudah ditutup atau semua pertanyaan sudah dijawab');
      }
      const turns = await db.turns(req.tenantId, v.id);
      const answered = turns.filter((t) => t.speaker === 'human').length;
      const question = await verifier.nextQuestion({ action: aiAction(v), askedCount: answered, turns });
      if (!question) {
        const done = await finalize(req, v, turns); // jawaban terakhir menutup percakapan
        return res.json({ data: { ...publicVerification(done), question: null, done: true } });
      }
      await db.addTurn(req.tenantId, v.id, 'ai', question);
      return res.json({ data: { question, done: false } });
    }));

    // Pemilik boleh mengakhiri lebih awal, asal sudah menjawab minimal satu pertanyaan
    r.post('/verifications/:id/complete', ...verif, wrap(async (req, res) => {
      const v = await loadOwn(req);
      if (v.status !== 'in_progress') throw conflict('INVALID_STATE', 'Verifikasi ini belum dimulai atau sudah ditutup');
      const turns = await db.turns(req.tenantId, v.id);
      if (!turns.some((t) => t.speaker === 'human')) throw conflict('INVALID_STATE', 'Jawab minimal satu pertanyaan sebelum mengakhiri');
      res.json({ data: { ...publicVerification(await finalize(req, v, turns)), question: null, done: true } });
    }));

    // Pemilik menarik diri: percakapan dihapus, HR hanya melihat statusnya
    r.post('/verifications/:id/withdraw', ...verif, wrap(async (req, res) => {
      const v = await loadOwn(req);
      if (!(await db.withdrawVerification(req.tenantId, v.id))) throw conflict('INVALID_STATE', 'Verifikasi ini sudah ditutup');
      await auditVerification(req, 'update', v, { event: 'withdrawn' });
      res.json({ data: publicVerification(await db.getVerification(req.tenantId, v.id)) });
    }));

    r.post('/verifications/:id/cancel', ...verif, wrap(async (req, res) => {
      await level(req, MANAGE);
      const v = await loadVerification(req);
      if (!(await db.moveVerification(req.tenantId, v.id, ['assigned', 'in_progress'], 'cancelled'))) {
        throw conflict('INVALID_STATE', 'Verifikasi ini sudah ditutup');
      }
      await auditVerification(req, 'update', v, { event: 'cancelled' });
      res.json({ data: publicVerification(await db.getVerification(req.tenantId, v.id)) });
    }));

    return r;
  },
};
