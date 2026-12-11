'use strict';
// PK-U3 Paket DACUM (docs/designs/pk-u3-paket-dacum.md bagian 7): unggah satu workbook -> pratinjau -> simpan dalam
// satu transaksi. Dipasang di /api/dna/dacum-package (HR) dan /api/tenant-admin/dacum-package (Admin).
const crypto = require('crypto');
const express = require('express');
const { badRequest, notFound, HttpError } = require('../../core/errors');
const { FLAGS, requireFlag } = require('../../core/flags');
const { readSheets, writeSheets, templatePackage } = require('./workbook');
const { isUuid, orConflict } = require('../dna/development-routes');
const { submoduleActive } = require('../../core/entitlement/guard');
const { readPackage, planPackage, emptySnapshot } = require('./package');
const { applyPlan } = require('./apply');
const { convertDacum } = require('./convert');
const { createJobs } = require('./jobs');
const { estimateCost } = require('../../ai');

// Satu antrean tugas Ubah DACUM per proses API, dipakai bersama jalur HR dan Admin (batas per tenant berlaku lintas jalur).
const sharedJobs = createJobs();

const KIND = 'dna_dacum_package';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const invalid = (errors) => Object.assign(new HttpError(400, 'PACKAGE_INVALID', 'Paket DACUM masih punya galat; perbaiki lalu unggah ulang'), { details: { errors } });
const alreadySaved = () => new HttpError(409, 'INVALID_STATE', 'Paket ini sudah disimpan');

const batchView = (b) => ({
  id: b.id, filename: b.filename, status: b.status, source: (b.options && b.options.source) || 'paket',
  createdAt: b.createdAt, committedAt: b.committedAt, createdByName: b.createdByName || null, result: b.result || null,
});

/**
 * guard: gerbang peran tambahan (HR di /api/dna; Admin Tenant sudah digerbang router induknya).
 * Batch yang belum disimpan hanya terlihat oleh pengunggahnya (pola ownDrafts impor Admin).
 */
function dacumRouter({ stores, audit, flags, entitlements, guard, ai, aiConfig = {}, jobs = sharedJobs }) {
  const r = express.Router();
  if (guard) r.use(guard);
  r.use(requireFlag(flags, FLAGS.DNA_DACUM_PACKAGE, 'Unggah Paket DACUM belum diaktifkan untuk organisasi Anda'));
  r.use(requireFlag(flags, FLAGS.DNA_DEVELOPMENT, 'Unggah Paket DACUM butuh fitur kamus per job function (dna.development)'));

  // Lembar Modul butuh LI aktif (entitlement + flag modul): modul tersimpan harus bisa dipakai layar LI
  const context = async (tenantId) => ({
    stageLag: await flags.isEnabled(tenantId, FLAGS.TNA_STAGE_LAG),
    liEnabled: await submoduleActive({ entitlements, flags }, tenantId, 'li'),
  });

  async function loadBatch(req) {
    const b = isUuid(req.params.id) ? await stores.imports.get(req.tenantId, req.params.id) : null;
    if (!b || b.kind !== KIND || (b.status === 'uploaded' && b.createdBy !== req.user.id)) throw notFound('Paket DACUM tidak ditemukan');
    return b;
  }

  /**
   * Lembar tersimpan -> pratinjau terhadap data terkini. ctx (flag) dibaca sebelum kunci paket: di dalam transaksi
   * hanya kueri lewat koneksi transaksi itu sendiri (review egm: koneksi kedua saat memegang kunci bisa menghabiskan pool).
   */
  async function evaluate(req, sheets, ctx, transaction) {
    const { pkg, errors: readErrors } = readPackage(sheets, { stageLag: ctx.stageLag });
    if (readErrors.length || !pkg.jobRole) {
      return { pkg, plan: null, snap: null, preview: { jobRole: pkg.jobRole && pkg.jobRole.name, isNewJobRole: null, summary: null, errors: readErrors, warnings: [], sample: [], canCommit: false } };
    }
    const snap = { ...emptySnapshot(), ...(await stores.dacum.snapshot(req.tenantId, pkg.jobRole.name, { transaction, lock: Boolean(transaction) })) };
    snap.liEnabled = ctx.liEnabled;
    const { plan, summary, errors, warnings, sample } = planPackage(pkg, snap);
    return {
      pkg, plan, snap,
      preview: { jobRole: snap.jobRole ? snap.jobRole.name : pkg.jobRole.name, isNewJobRole: !snap.jobRole, summary, errors, warnings, sample, canCommit: !errors.length },
    };
  }

  /** Buat batch dari lembar workbook (dipakai unggah langsung dan hasil Ubah DACUM). */
  async function createBatch(req, { filename, sheets, source }) {
    const b = await stores.imports.create(req.tenantId, {
      id: crypto.randomUUID(), submodule: 'dna', kind: KIND, filename, headers: sheets.map((s) => s.name), rows: sheets,
      mapping: {}, rowCount: sheets.reduce((n, s) => n + s.grid.length, 0), createdBy: req.user.id,
    });
    if (source) return stores.imports.update(req.tenantId, b.id, { options: { source } });
    return b;
  }

  r.get('/template.xlsx', wrap(async (_req, res) => {
    res.setHeader('Content-Disposition', 'attachment; filename="template-paket-dacum-elgos.xlsx"');
    res.type(XLSX).send(await templatePackage());
  }));

  r.post('/', express.raw({ type: (req) => !req.is('application/json'), limit: '10mb' }), wrap(async (req, res) => {
    const filename = String(req.query.filename || '').slice(0, 255);
    if (!Buffer.isBuffer(req.body)) throw badRequest('Kirim isi file sebagai body (bukan JSON) dengan ?filename=nama.xlsx');
    if (!/\.xlsx$/i.test(filename)) throw badRequest('Paket DACUM harus berkas .xlsx');
    const sheets = await readSheets(req.body);
    const b = await createBatch(req, { filename, sheets });
    const { preview } = await evaluate(req, sheets, await context(req.tenantId));
    res.status(201).json({ data: { batch: batchView(b), preview } });
  }));

  // Ubah DACUM mentah: berjalan di latar (AI bisa beberapa menit); layar memeriksa status lalu membuka pratinjau batch.
  r.post('/convert', express.raw({ type: (req) => !req.is('application/json'), limit: '10mb' }), wrap(async (req, res) => {
    const jobRole = String(req.query.jobRole || '').trim().replace(/\s+/g, ' ');
    const filename = String(req.query.filename || 'dacum.xlsx').slice(0, 255);
    if (!jobRole) throw badRequest('Pilih atau ketik jabatan tujuan');
    if (jobRole.length > 255) throw badRequest('Nama jabatan maksimal 255 karakter');
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw badRequest('Kirim isi file DACUM sebagai body (bukan JSON)');
    if (!/\.xlsx$/i.test(filename)) throw badRequest('DACUM harus berkas .xlsx');
    const buffer = req.body;
    const owner = { tenantId: req.tenantId, userId: req.user.id };
    const agentOn = await flags.isEnabled(req.tenantId, FLAGS.DNA_DACUM_AGENT);
    const onUsage = async (usage) => {
      for (const u of usage) {
        await stores.aiUsage.record(req.tenantId, { ...u, userId: req.user.id, submodule: 'dna', costUsd: estimateCost(u, aiConfig) });
      }
    };
    const id = jobs.start(owner, async () => {
      const out = await convertDacum({ buffer, jobRole, ai, agentOn, onUsage });
      const b = await createBatch(req, { filename, sheets: out.sheets, source: out.method });
      await audit.record(req, 'create', `import.${KIND}.convert`, { batchId: b.id, filename, method: out.method });
      return { batchId: b.id, method: out.method };
    });
    res.status(202).json({ data: { id } });
  }));

  r.get('/convert/:jobId', wrap(async (req, res) => {
    const job = jobs.get({ tenantId: req.tenantId, userId: req.user.id }, String(req.params.jobId));
    if (!job) throw notFound('Tugas Ubah DACUM tidak ditemukan atau sudah kedaluwarsa');
    res.json({ data: job });
  }));

  r.get('/:id', wrap(async (req, res) => {
    const b = await loadBatch(req);
    if (b.status !== 'uploaded') return res.json({ data: { batch: batchView(b), preview: null } });
    const { preview } = await evaluate(req, b.rows, await context(req.tenantId));
    return res.json({ data: { batch: batchView(b), preview } });
  }));

  r.get('/:id/workbook.xlsx', wrap(async (req, res) => {
    const b = await loadBatch(req);
    if (b.status !== 'uploaded') throw alreadySaved();
    // lembar ditulis apa adanya (termasuk baris bergalat) supaya HR bisa memperbaikinya lalu mengunggah ulang
    res.setHeader('Content-Disposition', 'attachment; filename="paket-dacum.xlsx"');
    res.type(XLSX).send(await writeSheets(b.rows));
  }));

  r.post('/:id/commit', wrap(async (req, res) => {
    const b = await loadBatch(req);
    if (b.status !== 'uploaded') throw alreadySaved();
    const ctx = await context(req.tenantId);
    // pelanggaran unik (mis. kode atau nama job function diubah bersamaan lewat layar DNA) -> 409, bukan 500
    const { saved, summary } = await orConflict(stores.dacum.withPackageLock(req.tenantId, async (transaction) => {
      if ((await stores.dacum.lockBatch(req.tenantId, b.id, transaction)) !== 'uploaded') throw alreadySaved();
      // b.rows tidak pernah berubah selama status uploaded; status dicek ulang di bawah kunci di atas
      const { plan, snap, preview } = await evaluate(req, b.rows, ctx, transaction);
      if (!preview.canCommit) throw invalid(preview.errors);
      const { jobRoleId } = await applyPlan({ stores, tenantId: req.tenantId, plan, snap, transaction, batchId: b.id });
      const result = { imported: preview.summary.competencies.created + preview.summary.competencies.updated + preview.summary.competencies.unchanged, ...preview.summary };
      const row = await stores.imports.update(req.tenantId, b.id, {
        options: { ...(b.options || {}), jobRoleId }, result, status: 'committed', committedAt: new Date(), committedBy: req.user.id, rows: [],
      }, { transaction });
      return { saved: row, summary: preview.summary };
    }), 'Data jabatan berubah saat paket disimpan. Muat ulang pratinjau lalu simpan lagi.');
    await audit.record(req, 'create', `import.${KIND}`, { batchId: b.id, filename: b.filename, jobRoleId: saved.options.jobRoleId, summary });
    res.json({ data: { batch: batchView(saved), summary } });
  }));

  r.createBatch = createBatch;
  return r;
}

module.exports = { dacumRouter, KIND };
