'use strict';
// UAT 11 (keputusan pengguna 31 Des 2026, KP-10 c): temuan di bawah batas keyakinan ditandai "belum cukup yakin", lalu
// HR memilih meminta wawancara ulang untuk gap yang sama, atau menerimanya setelah diperiksa (Setujui/Ubah/Tolak yang
// sudah ada). Batas tiga wawancara per karyawan per gap (MoM UAT final) tetap berlaku; setelah habis HR memutuskan sendiri.
// Spek: docs/designs/uat11-kesimpulan-rujukan-keyakinan.md
const express = require('express');
const { requireRole, ROLES } = require('../../core/rbac');
const { FLAGS, requireFlag } = require('../../core/flags');
const { notFound, HttpError } = require('../../core/errors');
const { inviteExpiry } = require('../interviews/invitation');
const { MAX_INTERVIEW_RUNS_PER_GAP } = require('./assignment');
const { toReviewItem, basisOptions, gapItem, assertNotWithdrawn } = require('./review-workspace');
const { isBelowConfidenceMin } = require('./finding-basis');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HELD_NOTE = 'Wawancara ulang diminta';
const LIMIT_MESSAGE = `Batas ${MAX_INTERVIEW_RUNS_PER_GAP} wawancara untuk gap ini sudah habis. Periksa temuan ini lalu setujui, ubah, atau tolak.`;

const runsLeftOf = (used) => (used === null ? null : Math.max(0, MAX_INTERVIEW_RUNS_PER_GAP - used));

/**
 * Tambahkan `reinterview: { runsLeft, limit }` ke butir draf yang di bawah batas, belum ditahan, dan berasal dari
 * wawancara satu gap. Butir lain tidak berubah. items sudah melewati withBasis.
 */
async function withReinterview(stores, tenantId, items) {
  return Promise.all(items.map(async (f) => {
    if (!f.belowConfidenceMin || f.reviewStatus !== 'draft' || f.held || !f.sessionId) return f;
    const left = runsLeftOf(await stores.interviews.runsUsed(tenantId, f.sessionId));
    return left === null ? f : { ...f, reinterview: { runsLeft: left, limit: MAX_INTERVIEW_RUNS_PER_GAP } };
  }));
}

/** Fokus gap sesi asal, dalam bentuk yang dipakai stores.interviews.assign. */
function focusOf(session) {
  return session.focusKind === 'competency'
    ? { kind: 'competency', competencyId: session.focusCompetencyId, label: session.focusLabel }
    : { kind: 'okr', metricType: session.focusMetricType, metricKey: session.focusMetricKey, period: session.focusPeriod, label: session.focusLabel };
}

function reinterviewRouter({ stores, settings, flags, audit, wrap }) {
  const r = express.Router();
  const hr = requireRole(ROLES.HR_ADMIN);
  const flag = requireFlag(flags, FLAGS.TNA_FINDING_BASIS, 'Dasar temuan AI belum diaktifkan untuk organisasi Anda');
  const conflict = (code, message) => new HttpError(409, code, message);

  r.post('/findings/:id/reinterview', hr, flag, wrap(async (req, res) => {
    const { tenantId } = req;
    const current = UUID.test(req.params.id) ? await stores.tna.getReviewItem(tenantId, req.params.id) : null;
    if (!current) throw notFound('Temuan tidak ditemukan');
    assertNotWithdrawn(current);
    if (current.reviewStatus !== 'draft') throw conflict('ALREADY_REVIEWED', 'Temuan ini sudah direview');
    const conf = await settings.get(tenantId);
    if (!isBelowConfidenceMin(current, conf.tna.confidenceMin)) {
      throw conflict('ABOVE_CONFIDENCE_MIN', 'Keyakinan AI temuan ini sudah memenuhi batas. Setujui, ubah, atau tolak seperti biasa.');
    }
    const session = current.sessionId ? await stores.interviews.get(tenantId, current.sessionId) : null;
    const used = session ? await stores.interviews.runsUsed(tenantId, session.id) : null;
    if (used === null) throw conflict('NO_GAP_FOCUS', 'Temuan ini bukan dari wawancara satu gap, jadi wawancara ulang tidak bisa diminta dari sini.');
    if (used >= MAX_INTERVIEW_RUNS_PER_GAP) throw conflict('INTERVIEW_LIMIT', LIMIT_MESSAGE);
    if ((await stores.projectsExtra.status(tenantId, session.projectId)) === 'closed') {
      throw conflict('PROJECT_CLOSED', 'Proyek sudah ditutup, jadi wawancara ulang tidak bisa diminta.');
    }

    const result = await stores.interviews.assign(tenantId, {
      projectId: session.projectId, assignedBy: req.user.id, dueAt: inviteExpiry(), durationMinutes: session.durationMinutes || 15,
      eligible: [{ userId: session.intervieweeId, jobRoleId: session.jobRoleId ?? null, triggerRecordIds: session.triggerRecordIds || [] }],
      focus: focusOf(session),
    });
    const [made] = result.assigned;
    if (!made) {
      const [skip] = result.skipped;
      if (skip && skip.reason === 'limit') throw conflict('INTERVIEW_LIMIT', LIMIT_MESSAGE);
      throw conflict('OPEN_SESSION', 'Karyawan ini masih punya wawancara terbuka di proyek ini. Tunggu sampai selesai atau batalkan dulu.');
    }
    const held = await stores.tna.holdFinding(tenantId, current.id, { note: HELD_NOTE, reviewerId: req.user.id });
    await audit.record(req, 'create', 'tna.interview_assignment', {
      employeeIds: [session.intervieweeId], objectType: 'interview_session', objectIds: [made.sessionId], reason: 'below_confidence_min', findingId: current.id,
    });
    // Bentuk per gap (tanpa rincian dan alasan keyakinan): rute ini juga dipanggil dari layar tinjauan per gap (PO-6 A)
    const item = gapItem(toReviewItem(held || current, conf.tna.reviewTargetDays), await basisOptions(flags, tenantId, conf));
    res.status(201).json({ data: { finding: item, sessionId: made.sessionId, inviteExpiresAt: made.inviteExpiresAt } });
  }));
  return r;
}

module.exports = { reinterviewRouter, withReinterview, LIMIT_MESSAGE };
