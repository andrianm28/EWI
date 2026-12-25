'use strict';
// FR-PRJ: proyek analisis, dasar semua submodul. Tidak butuh entitlement submodul.
// RV-3.17: tutup, buka lagi, dan arsip (docs/designs/rv-3-17-koreksi-data.md bagian 7.5).
const express = require('express');
const { requireRole, ROLES } = require('../../core/rbac');
const { FLAGS, requireFlag } = require('../../core/flags');
const { badRequest, notFound, HttpError } = require('../../core/errors');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const stateOf = (p) => ({ status: p.status, archived: Boolean(p.archivedAt) });
/** Empat langkah daur hidup: isi permintaan, syarat keadaan sekarang, dan keadaan sesudahnya. draft dan active sama-sama terbuka. */
const STEPS = [
  { field: 'status', value: 'closed', allowed: (s) => s.status !== 'closed', to: { status: 'closed', archived: false } },
  { field: 'status', value: 'active', allowed: (s) => s.status === 'closed' && !s.archived, to: { status: 'active', archived: false } },
  { field: 'archived', value: true, allowed: (s) => s.status === 'closed' && !s.archived, to: { status: 'closed', archived: true } },
  { field: 'archived', value: false, allowed: (s) => s.archived, to: { status: 'closed', archived: false } },
];

/** Alasan proyek ini tidak menerima pekerjaan baru (HttpError), atau null. Yang diarsipkan selalu berstatus closed. */
async function projectProblem(projectsExtra, tenantId, id) {
  const status = UUID_RE.test(id) ? await projectsExtra.status(tenantId, id) : null;
  if (!status) return notFound('Proyek tidak ditemukan');
  return status === 'closed' ? new HttpError(409, 'PROJECT_CLOSED', 'Proyek sudah ditutup, pilih proyek lain') : null;
}
async function assertProjectOpen(projectsExtra, tenantId, id) {
  const problem = await projectProblem(projectsExtra, tenantId, id);
  if (problem) throw problem;
}

module.exports = {
  key: 'projects',
  assertProjectOpen,
  projectProblem,
  router({ projects, audit, flags }) {
    const r = express.Router();
    const lifecycle = [requireFlag(flags, FLAGS.PROJECTS_LIFECYCLE, 'Penutupan proyek belum diaktifkan untuk organisasi Anda'), requireRole(ROLES.HR_ADMIN)];

    const onlyArchived = (req, _res, next) => next(req.query.archived === 'true' ? undefined : 'route');
    r.get('/', onlyArchived, ...lifecycle, wrap(async (req, res) => res.json({ data: await projects.list(req.tenantId, { archived: true }) })));
    r.get('/', wrap(async (req, res) => res.json({ data: await projects.list(req.tenantId) })));

    r.post('/', requireRole(ROLES.HR_ADMIN), async (req, res, next) => {
      try {
        const { name, periodStart, periodEnd, division } = req.body || {};
        if (!name) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'name wajib diisi' } });
        if (String(name).length > 255) throw badRequest('Nama proyek maksimal 255 karakter');
        const row = await projects.create(req.tenantId, { name, periodStart, periodEnd, division, createdBy: req.user.id });
        await audit.record(req, 'create', 'project', { projectId: row.id });
        res.status(201).json({ data: row });
      } catch (e) { next(e); }
    });

    r.patch('/:id', ...lifecycle, wrap(async (req, res) => {
      const body = req.body || {};
      const step = Object.keys(body).length === 1 && STEPS.find((s) => body[s.field] === s.value);
      if (!step) throw badRequest('Isi status (active atau closed) atau archived (true atau false)');
      if (!UUID_RE.test(req.params.id)) throw notFound('Proyek tidak ditemukan');
      const data = await projects.withProject(req.tenantId, req.params.id, async (project, tx) => {
        if (!project) throw notFound('Proyek tidak ditemukan');
        const from = stateOf(project);
        if (!step.allowed(from)) throw new HttpError(409, 'INVALID_STATE', 'Status proyek sudah berubah. Muat ulang lalu coba lagi.');
        const after = await tx.setState(step.to);
        await audit.record(req, 'update', 'project', { projectId: project.id, from, to: step.to }, { transaction: tx.transaction });
        return after;
      });
      res.json({ data });
    }));
    return r;
  },
};
