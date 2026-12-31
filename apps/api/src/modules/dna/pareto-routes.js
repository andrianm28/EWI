'use strict';
// Kompetensi Pareto: daftar Pareto per jabatan (spek docs/designs/pareto-wawancara-kompetensi.md §6.1).
// Dipasang di router `dna` setelah developmentRoutes; semua rute butuh dna.development + dna.pareto.
const { requireRole, ROLES } = require('../../core/rbac');
const { FLAGS, requireFlag } = require('../../core/flags');
const { badRequest, notFound } = require('../../core/errors');
const { wrap } = require('../interviews');
const { isUuid, orConflict, b4Flag } = require('./development-routes');
const { MAX_PARETO } = require('./pareto');

const LEADERS = [ROLES.SUPERVISOR, ROLES.PIMPINAN, ROLES.ROLE_LEADER];

const paretoFlag = (flags) => requireFlag(flags, FLAGS.DNA_PARETO, 'Kompetensi Pareto belum diaktifkan untuk organisasi Anda');

function paretoRoutes(r, { stores, audit, flags }) {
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
}

module.exports = { paretoRoutes, paretoFlag, LEADERS };
