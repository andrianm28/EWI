'use strict';
// Sertifikat karyawan -> pemenuhan kompetensi (spek docs/designs/sertifikat-kompetensi.md bagian 8).
// AI hanya menyarankan kompetensi dari judul + penyelenggara; kompetensi dianggap terpenuhi hanya lewat keputusan
// atasan/HR menurut aturan organisasi (settings dna.certificationApproval). Berkas sertifikat = data pribadi:
// dibaca hanya pemilik, atasan langsungnya, dan HR, tidak pernah dikirim ke AI.
const express = require('express');
const { FLAGS, requireFlag } = require('../../core/flags');
const { scopeFor, inScope } = require('../../core/rbac/scope');
const { HttpError, badRequest, notFound, forbidden, logAiFailure } = require('../../core/errors');
const { ROLES } = require('../../core/rbac');
const { estimateCost } = require('../../ai');
const { detectType, safeFilename, newKey } = require('../../integrations/storage');
const { wrap } = require('../interviews');
const { isUuid, isUniqueViolation } = require('./development-routes');
const { todayWib } = require('../ina/domain');
const { POLICIES, DecisionError, decide, evaluate } = require('./certification-domain');

const FILE_MIMES = Object.freeze(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_TEXT = 200;
const NOTE_MIN = 10;
const NOTE_MAX = 500;
const PENDING_BATCH = 20;
const { CERT_MAX_SUGGESTIONS: MAX_SUGGESTIONS, CERT_MAX_COMPETENCIES: MAX_COMPETENCIES } = require('../../ai/prompts');
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const validDate = (s) => typeof s === 'string' && DATE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`))
  && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const isExpired = (cert, today) => Boolean(cert.expiresAt) && cert.expiresAt < today;

const clash = (code, msg) => new HttpError(409, code, msg);

/** Isian sertifikat dari body. Pesan galat bahasa Indonesia, sama dengan impor 5.4. */
function readCertBody(b, today) {
  const body = b || {};
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const issuer = typeof body.issuer === 'string' ? body.issuer.trim() : '';
  if (!title) throw badRequest('Judul Sertifikasi wajib diisi');
  if (!issuer) throw badRequest('Penyelenggara wajib diisi');
  if (title.length > MAX_TEXT || issuer.length > MAX_TEXT) throw badRequest(`Judul Sertifikasi dan Penyelenggara paling banyak ${MAX_TEXT} karakter`);
  if (!validDate(body.passedAt)) throw badRequest('Tanggal Lulus wajib diisi dengan format 2026-06-01');
  if (body.passedAt > today) throw badRequest('Tanggal Lulus tidak boleh di masa depan');
  const expiresAt = body.expiresAt == null || body.expiresAt === '' ? null : body.expiresAt;
  if (expiresAt && !validDate(expiresAt)) throw badRequest('Tanggal Kedaluwarsa tidak valid');
  if (expiresAt && expiresAt < body.passedAt) throw badRequest('Tanggal Kedaluwarsa tidak boleh sebelum Tanggal Lulus');
  return { title, issuer, passedAt: body.passedAt, expiresAt };
}

/** Bentuk publik: tanpa kunci berkas; saran memuat keputusan dan alasan penolakan (pemilik perlu tahu alasannya). */
const publicCert = (c) => {
  const out = Object.fromEntries(Object.entries(c).filter(([key]) => key !== 'fileKey'));
  return { ...out, hasFile: Boolean(c.fileName), claims: (c.claims || []).map(publicClaim) };
};
const INTERNAL_CLAIM_KEYS = ['currentSupervisorId', 'requiredScore'];
const publicClaim = (k) => Object.fromEntries(Object.entries(k).filter(([key]) => !INTERNAL_CLAIM_KEYS.includes(key)));

function certificationRouter({ stores, flags, audit, ai, aiConfig = {}, settings, storage = null } = {}) {
  const r = express.Router();
  const db = stores.certifications;
  r.use(requireFlag(flags, FLAGS.DNA_CERTIFICATIONS, 'Sertifikat belum diaktifkan untuk organisasi Anda'));

  const isHr = (req) => req.user.role === ROLES.HR_ADMIN;
  const policyOf = async (tenantId) => (await settings.get(tenantId)).dna.certificationApproval;
  const noStorage = () => new HttpError(501, 'STORAGE_NOT_CONFIGURED', 'Penyimpanan berkas belum dikonfigurasi di server ini');
  const tooLarge = () => new HttpError(413, 'FILE_TOO_LARGE', `Berkas melebihi batas ${MAX_FILE_BYTES / (1024 * 1024)} MB`);
  async function removeFile(key) {
    if (!key || !storage) return;
    try { await storage.remove(key); } catch (e) { console.error(`[dna.certification] berkas ${key} gagal dihapus: ${e.message}`); }
  }

  /** Sertifikat dalam cakupan lihat pemanggil (RG-3). Di luar cakupan = 404, keberadaannya tidak dibocorkan. */
  async function visibleCert(req) {
    const cert = isUuid(req.params.id) ? await db.get(req.tenantId, req.params.id) : null;
    if (!cert || !inScope(await scopeFor(req, stores.people), cert.userId)) throw notFound('Sertifikat tidak ditemukan');
    return cert;
  }
  /** Pemilik atau HR boleh mengubah; atasan hanya melihat. */
  async function editableCert(req) {
    const cert = await visibleCert(req);
    if (cert.userId !== req.user.id && !isHr(req)) throw notFound('Sertifikat tidak ditemukan');
    return cert;
  }

  async function recordUsage(req, usage) {
    if (!stores.aiUsage || !Array.isArray(usage)) return;
    for (const u of usage) {
      try {
        await stores.aiUsage.record(req.tenantId, {
          userId: req.user.id, submodule: 'dna', operation: u.operation, provider: u.provider, model: u.model,
          inputTokens: u.inputTokens, outputTokens: u.outputTokens, latencyMs: u.latencyMs, costUsd: estimateCost(u, aiConfig),
        });
      } catch (e) { console.error('Gagal mencatat pemakaian AI saran sertifikat:', e.message); }
    }
  }

  /** Saran AI untuk satu sertifikat (spek 8.2). Hanya judul, penyelenggara, dan kamus kompetensi yang dikirim. */
  async function suggestFor(req, cert) {
    if (isExpired(cert, todayWib())) throw clash('EXPIRED', 'Sertifikat ini sudah kedaluwarsa, jadi tidak bisa dipakai untuk kompetensi');
    if (cert.source === 'upload' && !cert.fileName) throw clash('FILE_REQUIRED', 'Unggah berkas sertifikat dulu sebelum meminta saran');
    const person = await stores.people.get(req.tenantId, cert.userId);
    const competencies = person && person.jobRoleId
      ? (await stores.dna.competenciesForPosition(req.tenantId, person)).filter((c) => c.approvedAt).slice(0, MAX_COMPETENCIES)
      : [];
    if (!competencies.length) throw clash('NO_COMPETENCIES', 'Jabatan karyawan ini belum punya kamus kompetensi yang disahkan');
    if (!ai || typeof ai.suggestCertificationCompetencies !== 'function') throw new HttpError(502, 'AI_FAILED', 'Saran AI belum bisa dibuat. Coba lagi nanti.');
    let out;
    try {
      out = await ai.suggestCertificationCompetencies({
        title: cert.title, issuer: cert.issuer, competencies: competencies.map((c) => ({ id: c.id, name: c.name, definition: c.definition || null })),
      });
    } catch (e) {
      await recordUsage(req, e && e.usage);
      logAiFailure(console, req, e && e.isAiError ? e : { code: 'AI_UNEXPECTED', status: 502, cause: e }); // RV-1.12
      throw new HttpError(502, 'AI_FAILED', 'Saran AI belum bisa dibuat. Coba lagi nanti.');
    }
    await recordUsage(req, out.usage);
    const allowed = new Set(competencies.map((c) => c.id));
    const seen = new Set();
    const suggestions = (out.suggestions || []).filter((s) => s && allowed.has(s.competencyId) && !seen.has(s.competencyId) && seen.add(s.competencyId))
      .slice(0, MAX_SUGGESTIONS).map((s) => ({ competencyId: s.competencyId, reason: typeof s.reason === 'string' ? s.reason.slice(0, MAX_TEXT) : null }));
    const saved = await db.replaceSuggestions(req.tenantId, cert.id, suggestions);
    if (!saved) throw notFound('Sertifikat tidak ditemukan');
    return saved;
  }

  // --- Aturan persetujuan (K1). Diletakkan sebelum rute /:id. ---
  r.get('/settings', wrap(async (req, res) => {
    if (!isHr(req) && req.user.role !== ROLES.SUPERVISOR) throw forbidden('ROLE_FORBIDDEN', 'Aturan persetujuan hanya untuk HR dan atasan');
    res.json({ data: { approval: await policyOf(req.tenantId), options: [...POLICIES] } });
  }));
  r.put('/settings', wrap(async (req, res) => {
    if (!isHr(req)) throw forbidden('ROLE_FORBIDDEN', 'Hanya HR yang bisa mengubah aturan persetujuan');
    const approval = (req.body || {}).approval;
    if (!POLICIES.includes(approval)) throw badRequest(`approval harus salah satu: ${POLICIES.join(', ')}`);
    const reevaluated = await db.setApprovalPolicy(req.tenantId, approval, (claim) => evaluate(claim, approval, claim.currentSupervisorId), { today: todayWib() });
    await audit.record(req, 'update', 'dna.certification_settings', { approval, reevaluated });
    res.json({ data: { approval, options: [...POLICIES], reevaluated } });
  }));

  // --- Antrean keputusan atasan/HR ---
  r.get('/queue', wrap(async (req, res) => {
    const kind = isHr(req) ? 'hr' : req.user.role === ROLES.SUPERVISOR ? 'supervisor' : null;
    if (!kind) throw forbidden('ROLE_FORBIDDEN', 'Persetujuan sertifikat hanya untuk atasan dan HR');
    const q = await db.queue(req.tenantId, { kind, userId: req.user.id });
    const rows = [...q.pending, ...q.recent];
    await audit.readIndividual(req, 'dna.certification_queue', { employeeIds: rows.map((k) => k.userId), objectType: 'certification_claim', objectIds: rows.map((k) => k.id) });
    res.json({ data: { pending: q.pending.map(publicClaim), recent: q.recent.map(publicClaim), approval: await policyOf(req.tenantId) } });
  }));

  r.post('/claims/:id/decision', wrap(async (req, res) => {
    const { decision, note } = req.body || {};
    if (decision !== 'approve' && decision !== 'reject') throw badRequest('decision harus approve atau reject');
    const rejectNote = typeof note === 'string' ? note.trim() : '';
    if (decision === 'reject' && (rejectNote.length < NOTE_MIN || rejectNote.length > NOTE_MAX)) {
      throw badRequest(`Alasan penolakan wajib diisi, ${NOTE_MIN}-${NOTE_MAX} karakter`);
    }
    const claim = isUuid(req.params.id) ? await db.getClaim(req.tenantId, req.params.id) : null;
    if (!claim) throw notFound('Saran tidak ditemukan');
    if (claim.userId === req.user.id) throw forbidden('SELF_DECISION', 'Anda tidak bisa memutus saran untuk sertifikat Anda sendiri');
    let kind = null;
    if (isHr(req)) kind = 'hr';
    else if (req.user.role === ROLES.SUPERVISOR && claim.currentSupervisorId === req.user.id) kind = 'supervisor';
    else if (req.user.role === ROLES.SUPERVISOR) throw notFound('Saran tidak ditemukan');
    if (!kind) throw forbidden('ROLE_FORBIDDEN', 'Persetujuan sertifikat hanya untuk atasan langsung dan HR');
    const policy = await policyOf(req.tenantId);
    const actor = { kind, userId: req.user.id };
    let saved;
    try {
      saved = await db.decide(req.tenantId, claim.id, (locked) => {
        if (kind === 'supervisor' && locked.currentSupervisorId !== req.user.id) throw new DecisionError('NOT_SUPERVISOR', 'Anda bukan lagi atasan langsung karyawan ini');
        // K6: sertifikat kedaluwarsa tidak bisa dipakai untuk kompetensi; menolak tetap boleh
        if (decision === 'approve' && isExpired(locked, todayWib())) throw new DecisionError('EXPIRED', 'Sertifikat ini sudah kedaluwarsa, jadi tidak bisa disetujui');
        return decide({ claim: locked, actor, decision, policy, currentSupervisorId: locked.currentSupervisorId });
      }, { rejectNote: decision === 'reject' ? rejectNote : null });
    } catch (e) {
      if (e instanceof DecisionError) throw clash(e.code, e.message);
      throw e;
    }
    if (!saved) throw notFound('Saran tidak ditemukan');
    // alasan penolakan tidak masuk audit (bisa memuat penilaian tentang karyawan)
    await audit.record(req, 'update', 'dna.certification_claim', {
      employeeIds: [claim.userId], objectType: 'certification_claim', objectIds: [claim.id], decision, actor: kind, status: saved.status,
    });
    res.json({ data: publicClaim(saved) });
  }));

  r.post('/claims/:id/reopen', wrap(async (req, res) => {
    if (!isHr(req)) throw forbidden('ROLE_FORBIDDEN', 'Hanya HR yang bisa membuka lagi saran yang ditolak');
    const claim = isUuid(req.params.id) ? await db.getClaim(req.tenantId, req.params.id) : null;
    if (!claim) throw notFound('Saran tidak ditemukan');
    if (claim.userId === req.user.id) throw forbidden('SELF_DECISION', 'Anda tidak bisa memutus saran untuk sertifikat Anda sendiri');
    const saved = await db.reopen(req.tenantId, claim.id);
    if (saved === 'state') throw clash('NOT_REJECTED', 'Hanya saran yang ditolak yang bisa dibuka lagi');
    await audit.record(req, 'update', 'dna.certification_claim', { employeeIds: [claim.userId], objectType: 'certification_claim', objectIds: [claim.id], decision: 'reopen' });
    res.json({ data: publicClaim(saved) });
  }));

  // --- HR: saran untuk sertifikat hasil impor (per 20) ---
  r.post('/suggest-pending', wrap(async (req, res) => {
    if (!isHr(req)) throw forbidden('ROLE_FORBIDDEN', 'Hanya HR yang bisa meminta saran untuk sertifikat impor');
    const { ids } = await db.pendingImports(req.tenantId, { limit: PENDING_BATCH, today: todayWib() });
    let processed = 0; let failed = 0;
    const done = [];
    try {
      for (const id of ids) {
        const cert = await db.get(req.tenantId, id);
        if (!cert) continue;
        try { await suggestFor(req, cert); processed += 1; } catch (e) {
          if (!(e instanceof HttpError) || e.status >= 500) throw e;
          // jabatan tanpa kamus: tandai sudah dicoba supaya tidak diulang terus; HR bisa meminta ulang per sertifikat
          await db.replaceSuggestions(req.tenantId, id, []); failed += 1;
        }
        done.push(id);
      }
    } finally {
      // juga saat AI gagal di tengah batch: saran yang sudah tersimpan tetap tercatat
      if (done.length) await audit.record(req, 'update', 'dna.certification_suggestions', { processed, skipped: failed, objectType: 'certification', objectIds: done });
    }
    const { total } = await db.pendingImports(req.tenantId, { limit: 0, today: todayWib() });
    res.json({ data: { processed, skipped: failed, remaining: total } });
  }));

  // --- Sertifikat ---
  r.get('/', wrap(async (req, res) => {
    const scope = await scopeFor(req, stores.people);
    const wanted = isUuid(req.query.userId) ? req.query.userId : null;
    if (req.query.userId && !wanted) throw badRequest('userId tidak valid');
    let userIds = scope.all ? null : scope.userIds;
    if (wanted) userIds = inScope(scope, wanted) ? [wanted] : [];
    const rows = await db.list(req.tenantId, { userIds });
    await audit.readIndividual(req, 'dna.certifications', { employeeIds: rows.map((c) => c.userId), objectType: 'certification', objectIds: rows.map((c) => c.id) });
    res.json({ data: rows.map(publicCert) });
  }));

  r.post('/', wrap(async (req, res) => {
    const today = todayWib();
    const fields = readCertBody(req.body, today);
    const target = (req.body || {}).userId;
    let userId = req.user.id;
    if (target && target !== req.user.id) {
      if (!isHr(req)) throw forbidden('ROLE_FORBIDDEN', 'Hanya HR yang bisa menambah sertifikat untuk karyawan lain');
      if (!isUuid(target)) throw notFound('Karyawan tidak ditemukan');
      userId = target;
    }
    let cert;
    try {
      cert = await db.create(req.tenantId, { ...fields, userId, createdBy: req.user.id });
    } catch (e) {
      if (isUniqueViolation(e)) throw clash('DUPLICATE', 'Sertifikat dengan judul dan penyelenggara yang sama sudah ada');
      throw e;
    }
    if (!cert) throw notFound('Karyawan tidak ditemukan');
    await audit.record(req, 'create', 'dna.certification', { employeeIds: [userId], objectType: 'certification', objectIds: [cert.id] });
    res.status(201).json({ data: publicCert(cert) });
  }));

  // Unggah berkas: semua pemeriksaan tanpa isi berkas, sebelum body dibaca (pola bukti INA)
  const beforeUpload = wrap(async (req, _res, next) => {
    req.cert = await editableCert(req);
    if (!storage) throw noStorage();
    if (Number(req.headers['content-length']) > MAX_FILE_BYTES) throw tooLarge();
    next();
  });
  const readBody = express.raw({ type: () => true, limit: MAX_FILE_BYTES });
  const bodyErrors = (err, _req, _res, next) => next(err && err.type === 'entity.too.large' ? tooLarge() : err);

  r.put('/:id/file', beforeUpload, readBody, bodyErrors, wrap(async (req, res) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw badRequest('Kirim isi berkas sebagai body dengan ?filename=nama.pdf');
    const type = detectType(req.body);
    if (!type || !FILE_MIMES.includes(type.mime)) throw new HttpError(400, 'FILE_TYPE', 'Berkas sertifikat harus PDF atau gambar (JPEG, PNG, WebP)');
    const key = newKey(req.tenantId);
    await storage.put(key, req.body);
    let saved;
    try {
      saved = await db.setFile(req.tenantId, req.cert.id, { key, name: safeFilename(req.query.filename, `sertifikat.${type.ext}`), mime: type.mime, size: req.body.length });
    } catch (e) { await removeFile(key); throw e; }
    if (!saved) { await removeFile(key); throw notFound('Sertifikat tidak ditemukan'); }
    if (saved.decided) { await removeFile(key); throw clash('DECIDED', 'Saran sertifikat ini sudah diputus, jadi berkasnya tidak bisa diganti'); }
    await removeFile(saved.oldKey);
    await audit.record(req, 'create', 'dna.certification_file', {
      employeeIds: [req.cert.userId], objectType: 'certification', objectIds: [req.cert.id], mime: type.mime, sizeBytes: req.body.length, replaced: Boolean(saved.oldKey),
    });
    res.json({ data: publicCert(await db.get(req.tenantId, req.cert.id)) });
  }));

  r.get('/:id/file', wrap(async (req, res) => {
    const cert = await visibleCert(req);
    if (!storage) throw noStorage();
    const buf = cert.fileKey ? await storage.get(cert.fileKey) : null;
    if (!buf) throw notFound('Berkas tidak ditemukan');
    await audit.record(req, 'read', 'dna.certification_file', { employeeIds: [cert.userId], objectType: 'certification', objectIds: [cert.id] });
    res.set({
      'Content-Type': cert.fileMime, 'Content-Length': String(buf.length), 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(safeFilename(cert.fileName, 'sertifikat'))}`,
    });
    res.end(buf);
  }));

  r.post('/:id/suggest', wrap(async (req, res) => {
    const cert = await editableCert(req);
    const saved = await suggestFor(req, cert);
    await audit.record(req, 'update', 'dna.certification_suggestions', { employeeIds: [cert.userId], objectType: 'certification', objectIds: [cert.id], count: saved.claims.length });
    res.json({ data: publicCert(saved) });
  }));

  r.delete('/:id', wrap(async (req, res) => {
    const cert = await editableCert(req);
    const out = await db.remove(req.tenantId, cert.id, { ownerOnly: !isHr(req) });
    if (!out) throw notFound('Sertifikat tidak ditemukan');
    if (out.decided) throw clash('DECIDED', 'Sertifikat ini sudah dipakai untuk kompetensi yang disetujui. Minta HR bila perlu dihapus.');
    await removeFile(out.fileKey);
    await audit.record(req, 'delete', 'dna.certification', { employeeIds: [cert.userId], objectType: 'certification', objectIds: [cert.id] });
    res.json({ data: { id: cert.id, deleted: true } });
  }));

  return r;
}

module.exports = { certificationRouter, MAX_FILE_BYTES };
