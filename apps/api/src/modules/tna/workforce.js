'use strict';
// UAT 23 Des butir 8 dan 9: angka yang dimulai dari karyawan (total, punya gap, di atas target, wawancara).
// Dipakai dashboard dan tab Karyawan di Training Needs supaya angkanya selalu sama. Spek: docs/designs/ui-alur-modul.md bagian 6.
const { ROLES } = require('../../core/rbac');
const { scopeFor } = require('../../core/rbac/scope');
const { latestScores } = require('./gaps');

const EMPLOYEE_ROLES = Object.freeze([ROLES.LEARNER, ROLES.SUPERVISOR, ROLES.ROLE_LEADER, ROLES.SME]);

/** Cakupan "karyawan": HR semua; atasan bawahan langsung saja (dirinya dikeluarkan supaya "tim" berarti bawahan). */
async function employeeScope(req, people) {
  const visible = await scopeFor(req, people);
  return visible.all ? visible : { userIds: visible.userIds.filter((id) => id !== req.user.id) };
}

/** Lengkapi orang dengan kompetensi yang berlaku untuk jabatan dan jenjangnya. */
async function withCompetencies(stores, tenantId, people) {
  const cache = new Map();
  const out = [];
  for (const p of people) {
    const key = `${p.jobRoleId || ''}|${p.careerLevelId || ''}`;
    if (!cache.has(key)) cache.set(key, await stores.dna.competenciesForPosition(tenantId, { jobRoleId: p.jobRoleId, careerLevelId: p.careerLevelId }));
    out.push({ ...p, competencies: cache.get(key) });
  }
  return out;
}

/** Tepat satu status per orang, dari kompetensi yang sudah disahkan. latest: hasil latestScores. */
function competencyStatus(member, latest) {
  const required = (member.competencies || []).filter((c) => c.approvedAt);
  const scored = required.map((c) => [latest.get(`${member.id}|${c.id}`), Number(c.requiredScore)]).filter(([s]) => s !== undefined);
  const below = scored.filter(([s, target]) => s < target).length;
  const above = scored.filter(([s, target]) => s > target).length;
  let status = above ? 'above' : 'met';
  if (below) status = 'gap';
  else if (!member.jobRoleId || !required.length || scored.length < required.length) status = 'incomplete';
  return { status, assessed: scored.length, required: required.length, below, above };
}

const NO_COMPETENCY = Object.freeze({ status: null, assessed: null, required: null, below: null, above: null });

/**
 * members: orang dalam cakupan, dengan `competencies`. assessments null = modul DNA tertutup, sessions null = TNA tertutup;
 * bagian itu bernilai null, bukan nol. Wawancara dihitung per sesi menurut status saja. Penarikan persetujuan sengaja tidak
 * memengaruhi hitungan: atasan tidak boleh bisa menebaknya dari angka yang turun (UU PDP, b8-karyawan.md).
 */
function workforceOf({ members, assessments, sessions }) {
  const latest = assessments && latestScores(assessments);
  const counts = new Map(members.map((m) => [m.id, { assigned: 0, completed: 0 }]));
  for (const s of sessions || []) {
    const c = counts.get(s.intervieweeId);
    if (!c || s.status === 'abandoned') continue;
    c.assigned += 1;
    if (s.status === 'completed') c.completed += 1;
  }
  const rows = members.map((m) => ({
    id: m.id, name: m.name ?? null, jobRoleName: m.jobRoleName ?? null,
    ...(latest ? competencyStatus(m, latest) : NO_COMPETENCY),
    interviews: sessions ? counts.get(m.id) : null,
  }));
  const countOf = (status) => rows.filter((r) => r.status === status).length;
  const sum = (key) => rows.reduce((n, r) => n + r.interviews[key], 0);
  return {
    rows,
    workforce: {
      total: rows.length,
      competency: latest ? { gap: countOf('gap'), above: countOf('above'), met: countOf('met'), incomplete: countOf('incomplete') } : null,
      interviews: sessions ? { assigned: sum('assigned'), completed: sum('completed') } : null,
    },
  };
}

module.exports = { EMPLOYEE_ROLES, employeeScope, withCompetencies, competencyStatus, workforceOf };
