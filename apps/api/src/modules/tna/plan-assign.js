'use strict';
// Penugasan satu rencana belajar ke EliteMentor (B7, EM-LTI). Dipindah apa adanya dari POST /tna/plan-items/:id/assign
// (review-workspace.js) supaya rencana Pareto DNA (spek docs/designs/pareto-wawancara-kompetensi.md §6.4.4) memakai
// urutan cek, klaim, LTI atau REST, dan audit yang sama. Galat dilempar sebagai HttpError yang sama dengan rute lama.
const { FLAGS } = require('../../core/flags');
const { notFound, HttpError } = require('../../core/errors');
const { PLAN_STATUS_LABEL } = require('./plan-status');

const ACTIVE_PLAN = ['new', 'in_progress'];
const frozenError = () => new HttpError(409, 'CONSENT_WITHDRAWN', 'Karyawan menarik persetujuan wawancara ini. Temuan dan rencananya dibekukan.');

function createPlanAssigner({ stores, settings, flags, audit, assignments, ltiAssignments }) {
  const conflict = (code, message) => new HttpError(409, code, message);

  /**
   * Bisakah tenant ini menugaskan langsung ke EliteMentor? Baris 5 dan 6 tabel keputusan di spek B7.
   * EM-LTI (spek em-lti-platform §3.4): ekspor LMS tetap dicek dulu; lalu mode LTI (flag em.lti + tool aktif) didahulukan,
   * kalau tidak jalur REST lama. Return { mode: 'lti', tool } | { mode: 'rest' } | { blocked }.
   */
  async function assignGate(tenantId, conf) {
    if (conf.lms.delivery === 'lms_export') return { blocked: conflict('ASSIGN_VIA_EXPORT', `Organisasi Anda belajar di ${conf.lms.lmsName}. Ekspor daftar gap untuk diunggah ke sana.`) };
    const tool = ltiAssignments ? await ltiAssignments.available(tenantId) : null;
    if (tool) return { mode: 'lti', tool };
    if (!assignments || !conf.lms.elitementorOrganizationId || !(await flags.isEnabled(tenantId, FLAGS.GAPS_AUTOSEND))) {
      return { blocked: conflict('ASSIGN_UNAVAILABLE', 'Penugasan langsung ke EliteMentor belum tersedia untuk organisasi Anda') };
    }
    return { mode: 'rest' };
  }

  /** Kirim rencana planId ke EliteMentor. Return rencana tersimpan; melempar HttpError (404/409/502). */
  async function assign(req, planId) {
    const plan = await stores.tna.getPlanForAssignment(req.tenantId, planId);
    if (!plan) throw notFound('Item training plan tidak ditemukan');
    if (plan.frozen) throw frozenError();
    if (!ACTIVE_PLAN.includes(plan.status)) throw conflict('INVALID_STATE', `Rencana berstatus "${PLAN_STATUS_LABEL[plan.status]}" tidak bisa ditugaskan`);
    if (!plan.catalogItemRef) throw conflict('NEEDS_MODULE', 'Rencana ini belum punya course. Pilih atau buat modulnya dulu.');
    if (plan.assignmentStatus === 'sent') return stores.tna.getPlanItem(req.tenantId, plan.id);
    const conf = await settings.get(req.tenantId);
    const gate = await assignGate(req.tenantId, conf);
    if (gate.blocked) throw gate.blocked;
    if (plan.catalogSource !== 'elitementor') throw conflict('COURSE_NOT_IN_TARGET', 'Course rencana ini bukan course EliteMentor. Ekspor daftar gap untuk LMS perusahaan.');
    const claimedAt = await stores.tna.claimPlanAssignment(req.tenantId, plan.id);
    if (!claimedAt) throw conflict('ASSIGN_IN_PROGRESS', 'Penugasan rencana ini sedang dikirim. Coba lagi sebentar.');

    const meta = { employeeIds: [plan.userId], objectType: 'tna_plan_item', objectIds: [plan.id], target: 'elitementor', mode: gate.mode };
    let ref;
    try {
      // EM-LTI: mode LTI tidak memanggil jaringan; penugasan = resource link yang bisa diluncurkan karyawan
      ({ ref } = gate.mode === 'lti'
        ? await ltiAssignments.assign({ tenantId: req.tenantId, tool: gate.tool, plan, actorId: req.user.id })
        : await assignments.assign({
          organizationId: conf.lms.elitementorOrganizationId,
          employee: { employeeId: plan.employeeId, email: plan.email },
          course: { ref: plan.catalogItemRef, title: plan.catalogItemTitle },
          planItemId: plan.id,
        }));
    } catch (e) {
      // hanya nama galat yang dicatat; pesan bisa memuat data
      console.error(`Penugasan EliteMentor gagal (rencana ${plan.id}): ${e.name || 'Error'}`);
      const closed = await stores.tna.finishPlanAssignment(req.tenantId, plan.id, { status: 'failed', ref: null, userId: req.user.id, claimedAt });
      await audit.record(req, 'update', 'tna.plan_assignment', { ...meta, result: closed ? 'failed' : 'superseded' });
      if (!closed) throw conflict('ASSIGN_IN_PROGRESS', 'Penugasan rencana ini sudah diproses permintaan lain. Muat ulang untuk melihat hasilnya.');
      throw new HttpError(502, 'EM_ASSIGN_FAILED', 'EliteMentor tidak menerima penugasan. Coba lagi.');
    }
    const saved = await stores.tna.finishPlanAssignment(req.tenantId, plan.id, { status: 'sent', ref, userId: req.user.id, claimedAt });
    // Klaim sudah diambil alih permintaan lain (macet > 5 menit): hasil ini tidak disimpan, jadi jangan laporkan terkirim
    await audit.record(req, 'update', 'tna.plan_assignment', { ...meta, result: saved ? 'sent' : 'superseded', ref: saved ? undefined : ref });
    if (!saved) throw conflict('ASSIGN_IN_PROGRESS', 'Penugasan rencana ini sudah diproses permintaan lain. Muat ulang untuk melihat hasilnya.');
    return saved;
  }

  return { assignGate, assign };
}

module.exports = { createPlanAssigner, frozenError, ACTIVE_PLAN };
