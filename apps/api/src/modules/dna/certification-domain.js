'use strict';
// Aturan persetujuan saran kompetensi sertifikat (spek docs/designs/sertifikat-kompetensi.md bagian 8.3). Fungsi murni.
// AI hanya menyarankan; saran menjadi "approved" hanya lewat keputusan manusia menurut aturan organisasi.

/** supervisor_and_hr = komentar Pak Eji di MoM UAT 23 Des, bawaan (diputuskan pengguna 31 Des); supervisor_or_hr = rapat cadence 30 Des, pilihan HR (K1). */
const { CERTIFICATION_APPROVALS, DEFAULTS } = require('../../core/settings');

// Satu sumber daftar aturan: core/settings (setting organisasi dna.certificationApproval)
const POLICIES = CERTIFICATION_APPROVALS;
const DEFAULT_POLICY = DEFAULTS.dna.certificationApproval;
const DECISIONS = Object.freeze(['approve', 'reject']);

class DecisionError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/**
 * Status saran dari keputusan yang tercatat. Persetujuan atasan hanya sah bila diberikan atasan langsung saat ini.
 * claim: { supervisorDecision, supervisorBy, hrDecision }
 */
function evaluate(claim, policy, currentSupervisorId) {
  if (claim.supervisorDecision === 'reject' || claim.hrDecision === 'reject') return 'rejected';
  const supervisorOk = Boolean(currentSupervisorId) && claim.supervisorDecision === 'approve' && claim.supervisorBy === currentSupervisorId;
  const hrOk = claim.hrDecision === 'approve';
  if (policy === 'supervisor_or_hr') return supervisorOk || hrOk ? 'approved' : 'suggested';
  return hrOk && (supervisorOk || !currentSupervisorId) ? 'approved' : 'suggested';
}

/**
 * Satu keputusan. actor: { kind: 'supervisor'|'hr', userId }. Return { patch, status }; galat -> DecisionError.
 * Saran yang sudah disetujui hanya bisa ditolak (K4); yang ditolak menunggu HR membukanya lagi.
 */
function decide({ claim, actor, decision, policy, currentSupervisorId }) {
  if (!DECISIONS.includes(decision)) throw new DecisionError('BAD_DECISION', 'Keputusan harus approve atau reject');
  if (!POLICIES.includes(policy)) throw new DecisionError('BAD_POLICY', 'Aturan persetujuan tidak dikenal');
  if (claim.status === 'rejected') throw new DecisionError('ALREADY_REJECTED', 'Saran ini sudah ditolak. HR bisa membukanya lagi bila perlu.');
  if (claim.status === 'approved' && decision === 'approve') throw new DecisionError('ALREADY_APPROVED', 'Saran ini sudah disetujui');
  const slot = actor.kind === 'hr' ? 'hr' : 'supervisor';
  const otherBy = slot === 'hr' ? claim.supervisorBy : claim.hrBy;
  const otherDecision = slot === 'hr' ? claim.supervisorDecision : claim.hrDecision;
  if (otherDecision && otherBy === actor.userId && claim.status === 'suggested') {
    throw new DecisionError('SAME_PERSON', 'Keputusan atasan dan HR harus dari dua orang yang berbeda');
  }
  const patch = slot === 'hr' ? { hrDecision: decision, hrBy: actor.userId } : { supervisorDecision: decision, supervisorBy: actor.userId };
  const next = { ...claim, ...patch };
  const status = decision === 'reject' ? 'rejected' : evaluate(next, policy, currentSupervisorId);
  return { patch, status };
}

module.exports = { POLICIES, DEFAULT_POLICY, DECISIONS, DecisionError, decide, evaluate };
