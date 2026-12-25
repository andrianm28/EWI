'use strict';
// B9: satu-satunya tempat aturan "siapa melihat apa" di Improvement Needs.
// K1 (= PM-6): HR melihat secara bawaan; atasan langsung hanya bila HR memberinya akses (bisa dicabut, diaudit).
// K-2: pimpinan hanya melihat angka ringkasan, tanpa baris tindakan.
// Keputusan user 23 Nov: hanya HR klien yang mengelola; Admin ETA (Super Admin) membaca seluruh tenant.
const { ROLES } = require('../../core/rbac');
const { scopeFor } = require('../../core/rbac/scope');
const { forbidden } = require('../../core/errors');

// PK-U5: OWNER = atasan tanpa izin K1 saat flag ina.workflow menyala; hanya tindakan yang ditugaskan kepadanya
const LEVELS = Object.freeze({ MANAGE: 'manage', READ: 'read', SUMMARY: 'summary', OWNER: 'owner' });

/**
 * -> { level: 'manage'|'read'|'summary'|null, scope?, reason? }
 * stores: { tna.hasNonTrainingGrant, people.directReportIds }
 */
async function inaAccess(req, stores, { workflow = false } = {}) {
  const { role, id } = req.user;
  if (role === ROLES.HR_ADMIN) return { level: LEVELS.MANAGE, scope: { all: true } };
  if (role === ROLES.ETA_ADMIN) return { level: LEVELS.READ, scope: { all: true } };
  if (role === ROLES.PIMPINAN) return { level: LEVELS.SUMMARY, scope: { all: true } };
  if (role === ROLES.SUPERVISOR) {
    if (!(await stores.tna.hasNonTrainingGrant(req.tenantId, id))) {
      return workflow ? { level: LEVELS.OWNER, scope: { userIds: [id] } } : { level: null, reason: 'NO_INA_ACCESS' };
    }
    // aturan arsitektur 4: dirinya dan bawahan langsung
    return { level: LEVELS.READ, scope: await scopeFor(req, stores.people) };
  }
  return { level: null, reason: 'ROLE_FORBIDDEN' };
}

function denied(access) {
  return access.reason === 'NO_INA_ACCESS'
    ? forbidden('NO_INA_ACCESS', 'HR belum memberi Anda akses ke tindakan perbaikan')
    : forbidden('ROLE_FORBIDDEN', 'Tindakan perbaikan hanya untuk HR dan atasan yang diberi akses');
}

/** Ambil akses dan tolak bila levelnya tidak termasuk `levels`. */
async function requireLevel(req, stores, levels, opts) {
  const access = await inaAccess(req, stores, opts);
  if (!access.level) throw denied(access);
  if (!levels.includes(access.level)) throw forbidden('ROLE_FORBIDDEN', 'Anda tidak punya akses untuk tindakan ini');
  return access;
}

/**
 * RV-1.19: hitungan pengingat Improvement Needs pengguna ini untuk "Perlu tindakan" di dashboard. Syaratnya sama dengan
 * GET /ina/access/me (tests/integration/dashboard.test.js membandingkan keduanya).
 * on = flag yang menyala: { dashboard: ina.dashboard, workflow: ina.workflow, aiVerification: ina.ai_verification }.
 */
async function inaReminders(req, stores, on) {
  const { level } = on.dashboard && on.workflow ? await inaAccess(req, stores, { workflow: true }) : { level: null };
  const [assigned, completed, verifications] = await Promise.all([
    level ? stores.ina.countAssigned(req.tenantId, req.user.id) : 0,
    level === LEVELS.MANAGE ? stores.ina.countUnseenDone(req.tenantId) : 0,
    on.dashboard && on.aiVerification ? stores.ina.countPending(req.tenantId, req.user.id) : 0,
  ]);
  return { assigned, completed, verifications };
}

module.exports = { LEVELS, inaAccess, requireLevel, inaReminders };
