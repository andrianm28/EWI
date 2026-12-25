'use strict';
// B11: layar Admin Tenant (mockup Pak Eji: Pengguna & peran, Jabatan & kamus kompetensi, Impor data & integrasi).
// Spek: docs/designs/b11-admin-tenant.md. Seluruh rute di balik flag admin.tenant dan requireTenantAdmin.
// Tidak mengubah flag/entitlement (hanya Admin ETA, R2-1) dan tidak pernah memberi peran eta_admin.
const express = require('express');
const { FLAGS, requireFlag } = require('../../core/flags');
const { ROLES } = require('../../core/rbac/roles');
const { denyEmployeeContent } = require('../../core/rbac');
const { badRequest, forbidden, notFound, HttpError } = require('../../core/errors');
const { RATE, sendPendingInvites } = require('../../core/auth/email-link');
const { importRouter, configKind } = require('../imports');
const { requireSubmodule, submoduleActive, submoduleOpenForAdmin } = require('../../core/entitlement/guard');
const { getKind } = require('../imports/kinds');
const { IMPORT_STEPS, IMPORT_AREAS, PACKAGE_KIND, PACKAGE_STEPS } = require('./import-steps');
const { dacumRouter } = require('../dacum/routes');
const { isUniqueViolation } = require('../../db/tenant-admin-stores');
const { requireTenantAdmin, assignableRoles, roleLabel } = require('./access');

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TIERS = ['basic', 'intermediate', 'advanced'];
const USER_STATUSES = ['invited', 'active', 'disabled'];
const isUuid = (v) => typeof v === 'string' && UUID_RE.test(v);
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const conflict = (code, message) => new HttpError(409, code, message);
// "Belum pernah masuk": akun diundang, atau akun hasil impor (langsung active) yang belum pernah login.
const pendingLogin = (u) => u.status !== 'disabled' && !u.lastLoginAt;
const publicUser = (u) => ({ ...u, roleLabel: roleLabel(u.role), pendingLogin: pendingLogin(u) });
const duplicateUser = () => conflict('DUPLICATE', 'Email atau ID karyawan sudah dipakai akun lain di organisasi ini');

/** Teks opsional: undefined = tidak dikirim, null/'' = dikosongkan. Melempar 400 bila terlalu panjang. */
function optionalText(body, key, label, max) {
  if (!has(body, key)) return undefined;
  const raw = body[key];
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string' && typeof raw !== 'number') throw badRequest(`${label} harus berupa teks`);
  const s = String(raw).trim();
  if (s.length > max) throw badRequest(`${label} maksimal ${max} karakter`);
  return s || null;
}

/** Id opsional yang merujuk baris lain: undefined = tidak dikirim, null = dikosongkan. */
function optionalId(body, key, label) {
  if (!has(body, key)) return undefined;
  if (body[key] === null || body[key] === '') return null;
  if (!isUuid(body[key])) throw badRequest(`${label} tidak dikenal`);
  return body[key].toLowerCase();
}

function checkRole(role, actor) {
  if (role === ROLES.ETA_ADMIN) throw forbidden('ROLE_FORBIDDEN', 'Peran Admin Platform tidak bisa diberikan dari layar Admin Organisasi');
  if (actor && actor.role === ROLES.ETA_ADMIN && role !== ROLES.TENANT_ADMIN) {
    throw forbidden('ROLE_FORBIDDEN', 'Admin Platform hanya bisa memberi peran Admin Organisasi. Peran lain diberikan oleh Admin Organisasi.');
  }
  const allowed = assignableRoles(actor);
  if (!allowed.includes(role)) throw badRequest(`Peran harus salah satu dari: ${allowed.join(', ')}`);
}

const RECOVERY_ONLY = 'Organisasi ini sudah punya Admin Organisasi aktif. Admin Platform hanya memberi peran Admin Organisasi untuk memulihkan organisasi tanpa pengelola; peran lain diberikan Admin Organisasi tersebut.';

/** R8-1: Super Admin memberi tenant_admin hanya bila tenant belum punya Admin Tenant aktif (keputusan user, kartu 24 Nov malam). */
async function assertRecoveryGrant(req, role, db) {
  if (req.user.role !== ROLES.ETA_ADMIN || role !== ROLES.TENANT_ADMIN) return;
  if (await db.hasActiveTenantAdmin(req.tenantId)) throw conflict('TENANT_HAS_ADMIN', RECOVERY_ONLY);
}

module.exports = {
  key: 'tenant-admin',
  title: 'Admin Organisasi',
  router({ stores, flags, audit, settings, entitlements, links, elitementor = {}, lti, ai, aiConfig }) {
    const r = express.Router();
    const db = stores.tenantAdmin;
    r.use(requireFlag(flags, FLAGS.TENANT_ADMIN, 'Layar Admin belum diaktifkan untuk perusahaan Anda'));
    const adminOnly = requireTenantAdmin(db);
    r.use(adminOnly);

    /** Jabatan + jenjang + atasan dari body, semuanya dicari ulang di tenant ini. `current` = akun yang diubah (PATCH). */
    async function resolvePosition(req, body, current) {
      const out = {};
      const jobRoleId = optionalId(body, 'jobRoleId', 'Jabatan');
      const careerLevelId = optionalId(body, 'careerLevelId', 'Jenjang');
      const supervisorId = optionalId(body, 'supervisorId', 'Atasan');
      if (jobRoleId !== undefined) {
        if (jobRoleId && !(await db.getJobRole(req.tenantId, jobRoleId))) throw badRequest('Jabatan tidak ditemukan');
        out.jobRoleId = jobRoleId;
        // jabatan berganti: jenjang lama tidak berlaku lagi
        if (current && jobRoleId !== current.jobRoleId && careerLevelId === undefined) out.careerLevelId = null;
      }
      if (careerLevelId !== undefined) {
        const roleId = out.jobRoleId !== undefined ? out.jobRoleId : (current ? current.jobRoleId : null);
        if (careerLevelId) {
          if (!roleId) throw badRequest('Jenjang butuh Jabatan');
          const levels = await stores.dna.listLevels(req.tenantId, roleId);
          if (!levels.some((l) => l.id === careerLevelId)) throw badRequest('Jenjang bukan bagian dari jabatan ini');
        }
        out.careerLevelId = careerLevelId;
      }
      if (supervisorId !== undefined) {
        if (supervisorId) {
          if (current && supervisorId === current.id) throw badRequest('Atasan tidak boleh dirinya sendiri');
          const sup = await db.getUser(req.tenantId, supervisorId);
          if (!sup) throw badRequest('Atasan tidak ditemukan');
          if (current && sup.supervisorId === current.id) throw badRequest('Dua akun tidak boleh saling menjadi atasan');
        }
        out.supervisorId = supervisorId;
      }
      return out;
    }

    async function loadUser(req) {
      const user = isUuid(req.params.id) ? await db.getUser(req.tenantId, req.params.id) : null;
      if (!user) throw notFound('Pengguna tidak ditemukan');
      return user;
    }

    /** Kirim undangan (link 7 hari). Return false bila email gagal terkirim; akun tetap ada dan bisa dikirim ulang. */
    async function sendInvite(req, user) {
      const tenant = await db.tenantInfo(req.tenantId);
      try {
        await links.issue({ id: user.id, tenantId: req.tenantId, email: user.email, name: user.name }, 'invite', { createdBy: req.user.id, tenantName: tenant && tenant.name });
      } catch (e) {
        console.error('[tenant-admin] undangan gagal dikirim:', e.message);
        return false;
      }
      await audit.record(req, 'create', 'tenant_admin.invitation', { employeeIds: [user.id] });
      return true;
    }

    // ---------- Pengguna & peran ----------
    r.get('/roles', (req, res) => res.json({ data: assignableRoles(req.user).map((key) => ({ key, label: roleLabel(key) })) }));

    r.get('/users', wrap(async (req, res) => {
      const status = req.query.status ? String(req.query.status) : null;
      if (status && !USER_STATUSES.includes(status)) throw badRequest('status harus invited, active, atau disabled');
      const q = req.query.q ? String(req.query.q).trim().slice(0, 100) : null;
      const [rows, total] = await Promise.all([db.listUsers(req.tenantId, { q, status }), db.countUsers(req.tenantId)]);
      // Chip "SSO aktif" = SSO perusahaan (flag auth.sso, paket B1), bukan SSO ke EliteMentor. Belum ada -> false.
      const sso = flags.isKnown('auth.sso') ? await flags.isEnabled(req.tenantId, 'auth.sso') : false;
      res.json({ data: rows.map(publicUser), meta: { total, sso } });
    }));

    r.post('/users', wrap(async (req, res) => {
      const body = req.body || {};
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      if (!EMAIL_RE.test(email) || email.length > 320) throw badRequest('Email wajib diisi dengan format yang benar');
      const name = optionalText(body, 'name', 'Nama', 255);
      if (!name) throw badRequest('Nama wajib diisi');
      checkRole(body.role, req.user);
      await assertRecoveryGrant(req, body.role, db);
      const employeeId = optionalText(body, 'employeeId', 'ID karyawan', 64);
      const position = await resolvePosition(req, body, null);
      const user = await db.createUser(req.tenantId, { email, name, role: body.role, employeeId, ...position });
      if (!user) throw duplicateUser();
      await audit.record(req, 'create', 'tenant_admin.user', { employeeIds: [user.id], assignedRole: user.role });
      const invited = await sendInvite(req, user);
      res.status(201).json({
        data: publicUser(user), invited,
        ...(invited ? {} : { message: 'Akun dibuat, tetapi email undangan gagal dikirim. Gunakan "Kirim ulang undangan".' }),
      });
    }));

    r.patch('/users/:id', wrap(async (req, res) => {
      const current = await loadUser(req);
      if (current.role === ROLES.ETA_ADMIN) throw forbidden('ROLE_FORBIDDEN', 'Akun Admin Platform tidak bisa diubah dari layar Admin Organisasi');
      const body = req.body || {};
      const patch = {};
      if (has(body, 'name')) {
        patch.name = optionalText(body, 'name', 'Nama', 255);
        if (!patch.name) throw badRequest('Nama tidak boleh kosong');
      }
      if (has(body, 'role')) {
        // peran yang sama dengan sekarang bukan pemberian peran (layar B11 selalu mengirim peran saat mengedit)
        if (body.role !== current.role) { checkRole(body.role, req.user); await assertRecoveryGrant(req, body.role, db); }
        patch.role = body.role;
      }
      if (has(body, 'employeeId')) patch.employeeId = optionalText(body, 'employeeId', 'ID karyawan', 64);
      if (has(body, 'status')) {
        if (!['active', 'disabled'].includes(body.status)) throw badRequest('status harus active atau disabled');
        if (body.status === 'active' && current.status === 'invited') throw badRequest('Akun yang belum menerima undangan menjadi aktif lewat link undangan');
        // akun yang dinonaktifkan sebelum pernah masuk kembali ke "diundang", agar undangan bisa dikirim ulang
        patch.status = body.status === 'active' && current.status === 'disabled' && !current.lastLoginAt ? 'invited' : body.status;
      }
      Object.assign(patch, await resolvePosition(req, body, current));
      if (!Object.keys(patch).length) throw badRequest('Tidak ada perubahan yang dikirim');

      const changes = {};
      for (const [k, to] of Object.entries(patch)) if (current[k] !== to) changes[k] = { from: current[k], to };
      if (current.id === req.user.id && (changes.role || changes.status)) {
        throw conflict('SELF_CHANGE', 'Anda tidak bisa mengubah peran atau status akun Anda sendiri');
      }
      if (!Object.keys(changes).length) return res.json({ data: publicUser(current) });
      const saved = await db.updateUser(req.tenantId, current.id, Object.fromEntries(Object.entries(changes).map(([k, c]) => [k, c.to])));
      if (!saved) throw duplicateUser();
      await audit.record(req, 'update', 'tenant_admin.user', { employeeIds: [current.id], changes });
      // izin temuan di luar pelatihan hanya berarti untuk atasan; peran berganti → izin dicabut dan tidak kembali sendiri (CD-8)
      if (changes.role && current.role === ROLES.SUPERVISOR && await stores.tna.revokeNonTraining(req.tenantId, current.id, req.user.id)) {
        await audit.record(req, 'delete', 'tna.non_training_access', { supervisorId: current.id, employeeIds: [current.id], via: 'tenant-admin', reason: 'role_changed' });
      }
      return res.json({ data: publicUser(saved) });
    }));

    r.post('/users/:id/invite', wrap(async (req, res) => {
      const user = await loadUser(req);
      if (user.role === ROLES.ETA_ADMIN) throw forbidden('ROLE_FORBIDDEN', 'Akun Admin Platform tidak dikelola dari layar Admin Organisasi');
      if (!pendingLogin(user)) throw conflict('INVALID_STATE', 'Undangan hanya bisa dikirim ulang ke akun yang belum pernah masuk');
      if ((await links.recentCount({ id: user.id, tenantId: req.tenantId })) >= RATE.max) {
        throw new HttpError(429, 'RATE_LIMITED', 'Undangan untuk akun ini baru saja dikirim. Coba lagi 15 menit lagi.');
      }
      if (!(await sendInvite(req, user))) throw new HttpError(502, 'MAIL_FAILED', 'Email undangan gagal dikirim. Coba lagi.');
      res.status(201).json({ data: { sent: true } });
    }));

    // ---------- Jabatan & kamus kompetensi ----------
    async function loadJobRole(req) {
      const role = isUuid(req.params.id) ? await db.getJobRole(req.tenantId, req.params.id) : null;
      if (!role) throw notFound('Jabatan tidak ditemukan');
      return role;
    }
    const batchInfo = (b) => (b ? {
      batchId: b.id, filename: b.filename, source: (b.options && b.options.source) || null,
      uploadedAt: b.createdAt, uploadedByName: b.createdByName || null, imported: (b.result && b.result.imported) ?? null,
    } : null);
    const duplicateJobRole = () => conflict('DUPLICATE', 'Jabatan dengan nama ini sudah ada');

    async function jobRoleRows(tenantId) {
      const [stats, withLevels, batches] = await Promise.all([
        db.jobRoleStats(tenantId), stores.dna.listJobRoles(tenantId), stores.imports.listCommitted(tenantId, ['dna_competencies', PACKAGE_KIND]),
      ]);
      return stats.map((s) => ({
        ...s,
        levels: (withLevels.find((x) => x.id === s.id) || { levels: [] }).levels,
        dictionary: s.competencyCount > 0 ? 'tersedia' : 'belum_tersedia',
        lastImport: batchInfo(batches.find((b) => b.options && b.options.jobRoleId === s.id)),
      }));
    }

    r.get('/job-roles', wrap(async (req, res) => {
      const rows = await jobRoleRows(req.tenantId);
      res.json({ data: rows.map((x) => ({ ...x, lastImport: x.lastImport && { filename: x.lastImport.filename, at: x.lastImport.uploadedAt } })) });
    }));

    r.post('/job-roles', wrap(async (req, res) => {
      const body = req.body || {};
      const name = optionalText(body, 'name', 'Nama jabatan', 255);
      if (!name) throw badRequest('Nama jabatan wajib diisi');
      const division = optionalText(body, 'division', 'Divisi', 255);
      const description = optionalText(body, 'description', 'Deskripsi', 2000);
      const levels = body.levels === undefined ? [] : body.levels;
      if (!Array.isArray(levels) || levels.length > 20 || levels.some((l) => !l || typeof l.name !== 'string' || !l.name.trim() || l.name.length > 64 || (l.programTier && !TIERS.includes(l.programTier)))) {
        throw badRequest('levels berisi { name, programTier? basic|intermediate|advanced }, urut dari jenjang terendah, maksimal 20');
      }
      if (await db.jobRoleNameTaken(req.tenantId, name)) throw duplicateJobRole();
      let created;
      try {
        created = await stores.dna.createJobRole(req.tenantId, { name, division, description, levels: levels.map((l) => ({ name: l.name.trim(), programTier: l.programTier || null })) });
      } catch (e) { if (isUniqueViolation(e)) throw duplicateJobRole(); throw e; }
      await audit.record(req, 'create', 'tenant_admin.job_role', { objectIds: [created.id], name });
      res.status(201).json({ data: created });
    }));

    r.patch('/job-roles/:id', wrap(async (req, res) => {
      const current = await loadJobRole(req);
      const body = req.body || {};
      const patch = {};
      if (has(body, 'name')) {
        patch.name = optionalText(body, 'name', 'Nama jabatan', 255);
        if (!patch.name) throw badRequest('Nama jabatan tidak boleh kosong');
      }
      if (has(body, 'division')) patch.division = optionalText(body, 'division', 'Divisi', 255);
      if (has(body, 'description')) patch.description = optionalText(body, 'description', 'Deskripsi', 2000);
      const changed = Object.keys(patch).filter((k) => patch[k] !== current[k]);
      if (!Object.keys(patch).length) throw badRequest('Tidak ada perubahan yang dikirim');
      if (!changed.length) return res.json({ data: current });
      if (changed.includes('name') && (await db.jobRoleNameTaken(req.tenantId, patch.name, current.id))) throw duplicateJobRole();
      const saved = await db.updateJobRole(req.tenantId, current.id, Object.fromEntries(changed.map((k) => [k, patch[k]])));
      if (!saved) throw duplicateJobRole();
      await audit.record(req, 'update', 'tenant_admin.job_role', { objectIds: [current.id], fields: changed });
      return res.json({ data: saved });
    }));

    r.get('/job-roles/:id/competencies', wrap(async (req, res) => {
      const role = await loadJobRole(req);
      res.json({ data: await stores.dna.listCompetencies(req.tenantId, { jobRoleId: role.id }) });
    }));

    // ---------- Impor data & integrasi ----------
    r.get('/imports/summary', wrap(async (req, res) => {
      const [roles, periods, perfBatches, tenant, conf, sso, webhookSync, ltiTool] = await Promise.all([
        jobRoleRows(req.tenantId), db.performanceByPeriod(req.tenantId), stores.imports.listCommitted(req.tenantId, ['tna_performance']),
        db.tenantInfo(req.tenantId), settings.get(req.tenantId),
        flags.isEnabled(req.tenantId, FLAGS.SSO_ELITEMENTOR), flags.isEnabled(req.tenantId, FLAGS.WEBHOOK_SYNC),
        lti ? lti.available(req.tenantId) : null,
      ]);
      // PK-U3: panel Paket DACUM hanya tampil bila rutenya terbuka (flag paket + kamus per job function)
      const dacumPackage = (await flags.isEnabled(req.tenantId, FLAGS.DNA_DACUM_PACKAGE)) && (await flags.isEnabled(req.tenantId, FLAGS.DNA_DEVELOPMENT));
      const organizationMapped = Boolean(tenant && tenant.organizationMapped);
      // hanya boolean: URL, client id, secret, dan id organisasi tidak pernah dikirim ke klien
      const serverConfigured = Boolean(elitementor.baseUrl && elitementor.tokenUrl && elitementor.clientId && elitementor.clientSecret);
      // RV-1.19: tersambung lewat API (server + organisasi dipetakan) atau lewat tool LTI yang aktif; salah satu cukup
      const apiReady = serverConfigured && organizationMapped;
      res.json({
        data: {
          dacumPackage,
          competencyModel: roles.map((x) => ({
            jobRoleId: x.id, jobRoleName: x.name, competencyCount: x.competencyCount,
            status: x.competencyCount > 0 ? 'terimpor' : 'belum', lastImport: x.lastImport,
          })),
          performance: periods.map(({ batchId, ...p }) => {
            // berkas terakhir yang mengisi periode ini, lewat import_batch_id di data kinerja
            const info = batchInfo(perfBatches.find((b) => b.id === batchId));
            if (info) delete info.imported;
            return { ...p, lastImport: info };
          }),
          integrations: {
            elitementor: {
              status: apiReady || ltiTool ? 'terkonfigurasi' : 'belum_dikonfigurasi', organizationMapped, lti: Boolean(ltiTool),
              sso: sso && apiReady,
              // rute webhook hanya terpasang bila server punya rahasianya; ld/sync.js mencocokkan event lewat id organisasi dan
              // mengabaikannya bila Learning Delivery tertutup
              webhookSync: webhookSync && organizationMapped && Boolean(elitementor.webhookSecret)
                && (await submoduleActive({ entitlements, flags }, req.tenantId, 'ld')),
            },
            lms: { targets: conf.lms.targets, gapExport: true },
          },
          steps: await importSteps(req),
        },
      });
    }));

    /**
     * PK-U4 bagian 3.1: langkah impor berurutan untuk layar Admin. Langkah tampil bila salah satu areanya terbuka
     * (entitlement + saklar darurat, sama dengan gerbang rute) dan flag jenisnya menyala. Super Admin hanya melihat
     * langkah konfigurasi (fail closed, sama dengan importRouter configOnlyFor).
     */
    async function importSteps(req) {
      const open = {};
      for (const sm of IMPORT_AREAS) open[sm] = await submoduleOpenForAdmin({ entitlements, flags }, req.tenantId, sm);
      const configOnly = req.user.role === ROLES.ETA_ADMIN;
      const [batches, ready] = await Promise.all([
        stores.imports.listCommitted(req.tenantId, [...IMPORT_STEPS.map((x) => x.key), PACKAGE_KIND]),
        db.prerequisiteData(req.tenantId),
      ]);
      const steps = [];
      for (const step of IMPORT_STEPS) {
        const kind = getKind(step.key);
        if (!kind || (configOnly && !configKind(step.key))) continue;
        if (kind.flag && !(await flags.isEnabled(req.tenantId, kind.flag))) continue;
        const area = step.areas.find((sm) => open[sm] && kind.submodules.includes(sm));
        if (!area) continue;
        const last = batches.find((b) => b.kind === step.key || (b.kind === PACKAGE_KIND && PACKAGE_STEPS.has(step.key)));
        const info = batchInfo(last);
        if (info) delete info.source;
        // RV-1.19: hanya langkah prasyarat yang membawa dataReady, supaya layar bisa memperingatkan urutan yang terlewat
        steps.push({ no: step.no, key: step.key, area, label: kind.label, description: kind.description, lastImport: info, ...(step.key in ready ? { dataReady: ready[step.key] } : {}) });
      }
      return steps;
    }

    // PK-U4: pilihan untuk isian impor (proyek kinerja, program CCA, rencana LIM). Nama dan id saja; bagian yang
    // submodulnya tidak terbuka dikirim kosong.
    r.get('/imports/choices', wrap(async (req, res) => {
      const isOpen = (sm) => submoduleOpenForAdmin({ entitlements, flags }, req.tenantId, sm);
      const [projects, programs, plans] = await Promise.all([
        (await isOpen('tna')) && stores.projects ? stores.projects.list(req.tenantId) : [],
        (await isOpen('cca')) && stores.cca ? stores.cca.listPrograms(req.tenantId) : [],
        (await isOpen('lim')) && stores.lim ? stores.lim.listPlans(req.tenantId) : [],
      ]);
      res.json({
        data: {
          projects: projects.filter((x) => x.status !== 'closed').map((x) => ({ id: x.id, name: x.name })),
          programs: programs.map((x) => ({ key: x.key, name: x.name })),
          plans: plans.map((x) => ({ id: x.id, name: x.title })),
        },
      });
    }));

    // PK-U4: undangan masuk massal (pindah dari panel impor HR). Data karyawan: Super Admin ditolak.
    r.post('/invitations/pending', denyEmployeeContent, wrap(async (req, res) => {
      res.status(201).json({ data: await sendPendingInvites(req, { users: stores.users, links, audit }, { via: 'tenant-admin' }) });
    }));

    // Alur impor yang sama dengan /api/<submodul>/imports, dengan gerbang Admin Tenant. PK-U4 (D4): SEMUA jenis impor
    // submodul terbuka di sini. Yang disyaratkan entitlement submodul dan saklar darurat global, bukan flag modul tenant
    // (requireSubmodule tenantFlag:false; diperluas ke li/cca/lim, perlu persetujuan Andrian, spek PK-U4 3.2).
    // Gerbang Admin Tenant sudah dipasang untuk seluruh router ini (r.use di atas), jadi tidak diulang di importRouter.
    // Data karyawan: Super Admin hanya boleh jenis configData (fail closed per jenis, importRouter configOnlyFor).
    const passThrough = (_req, _res, next) => next();
    // PK-U3: Paket DACUM = model kompetensi (konfigurasi), gerbang sama dengan impor dna
    r.use('/dacum-package', requireSubmodule('dna', { entitlements, flags }, { tenantFlag: false }), dacumRouter({ stores, audit, flags, entitlements, ai, aiConfig }));
    for (const sm of IMPORT_AREAS) {
      r.use(`/imports/${sm}`, requireSubmodule(sm, { entitlements, flags }, { tenantFlag: false }), importRouter({ submodule: sm, stores, audit, flags, guard: passThrough, ownDrafts: true, configOnlyFor: [ROLES.ETA_ADMIN] }));
    }

    return r;
  },
};
