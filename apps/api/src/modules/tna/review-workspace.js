'use strict';
// B7 Tinjauan HR versi mockup Pak Eji: klasifikasi tiga tombol, solusi pelatihan, penugasan ke EliteMentor,
// ekspor gap ke LMS klien, dan serah temuan ke Improvement Needs. Spek: docs/designs/b7-tinjauan-hr.md
// Seluruh rute di balik flag tna.review_workspace (default mati) dan hanya untuk HR. Tidak ada rute yang
// memuat giliran percakapan (PO-6 A).
const express = require('express');
const { requireRole, ROLES } = require('../../core/rbac');
const { FLAGS, requireFlag } = require('../../core/flags');
const { deliveryFor, allowedSources } = require('../../core/settings');
const { badRequest, notFound, HttpError } = require('../../core/errors');
const { reviewDue, suggestedClassification, CLASSIFICATIONS, categoryFor } = require('./review-sla');
const { PLAN_STATUS_LABEL } = require('./plan-status');
const { toCsv } = require('./csv');
const { gapKeyOf, findingsInGap, GAP_MATCH_COLUMNS } = require('./gaps');
const { metricKey } = require('./performance');
const { parseGapQuery } = require('./assignment');
const { inferCategory, ruleSuggestion } = require('../ina/domain');
const { submoduleActive } = require('../../core/entitlement/guard');
const { createPlanAssigner, frozenError } = require('./plan-assign');
const { withBasis } = require('./finding-basis');
const { createOutsidePareto } = require('./outside-pareto');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_HANDOFF = 200;
// BOM supaya Excel membaca UTF-8
const BOM = String.fromCharCode(0xfeff);
const EXPORT_HEADER = ['ID Karyawan', 'Nama', 'Email', 'Kompetensi', 'Kode Course', 'Judul Course', 'Program', 'Status Rencana'];

/** Salinan baris tanpa field tertentu. */
const omit = (fields) => (row) => Object.fromEntries(Object.entries(row).filter(([k]) => !fields.includes(k)));
// Kolom internal pencocokan gap (gaps.js GAP_MATCH_COLUMNS, dipilih lna-stores); tidak dikirim ke klien
const withoutGapFields = omit(Object.keys(GAP_MATCH_COLUMNS));
// Layar tinjauan per gap tanpa rincian temuan maupun catatan ringkasan karyawan (PO-6 A); rincian di antrean lama
// UAT 11: alasan keyakinan AI menggambarkan isi jawaban karyawan, jadi ikut disembunyikan
const GAP_HIDDEN_FIELDS = ['detail', 'originalDetail', 'summaryNote', 'confidenceReason'];
const withoutDetail = omit(GAP_HIDDEN_FIELDS);

/** Permintaan membawa filter gap (`kind` terisi). Dipakai juga gerbang flag GET /review di index.js. */
const hasGapFilter = (req) => req.query.kind !== undefined && req.query.kind !== '';

/**
 * Paritas B7 web: filter gap opsional dari query (parameter sama dengan `/tna/gaps/detail`). Tanpa `kind` -> null
 * (perilaku lama). Kompetensi harus milik tenant ini (404). Return { key, label, keep(rows), query } dengan `query`
 * predikat gap untuk store reviewQueue, listReviewedForSolutions, dan listPlanExport (audit PR 39 butir 39-3).
 */
async function gapFilterOf(req, stores) {
  if (!hasGapFilter(req)) return null;
  const gap = parseGapQuery(req.query);
  let label = gap.name;
  if (gap.kind === 'competency') {
    const competency = await stores.dna.getCompetency(req.tenantId, gap.competencyId);
    if (!competency) throw notFound('Gap tidak ditemukan');
    label = competency.name;
  }
  const key = gapKeyOf(gap);
  const query = gap.kind === 'competency'
    ? { kind: 'competency', competencyId: gap.competencyId }
    : { kind: 'okr', metricType: gap.metricType, metricKey: metricKey(gap.name), period: gap.period };
  return { key, label, keep: (rows) => findingsInGap(rows, key), query };
}

/** projectId opsional di query: harus satu UUID, selain itu 400 (bukan galat cast di database). */
function projectIdOf(req) {
  const v = req.query.projectId;
  if (v === undefined || v === '') return undefined;
  if (typeof v !== 'string' || !UUID.test(v)) throw badRequest('projectId tidak valid');
  return v;
}

/** UAT 11: opsi dasar temuan untuk tenant ini (flag tna.finding_basis + setting tna.confidenceMin). */
async function basisOptions(flags, tenantId, conf) {
  return { enabled: await flags.isEnabled(tenantId, FLAGS.TNA_FINDING_BASIS), confidenceMin: conf.tna.confidenceMin };
}

/** Butir layar tinjauan per gap/per karyawan: tanpa rincian, catatan ringkasan, dan alasan keyakinan (PO-6 A). */
const gapItem = (item, basis) => withBasis(withoutDetail(item), { ...basis, withReason: false });

/** Bentuk satu butir antrean tinjauan: field tahan, saran klasifikasi, dan batas tinjauan. */
function toReviewItem(row, targetDays, now = new Date()) {
  const { sessionEndedAt, ...item } = withoutGapFields(row);
  return {
    ...item,
    held: Boolean(item.heldAt) && item.reviewStatus === 'draft',
    suggestedClassification: suggestedClassification(item),
    ...reviewDue({ sessionEndedAt, createdAt: item.createdAt, reviewStatus: item.reviewStatus }, targetDays, now),
  };
}

function reviewWorkspaceRouter({ stores, settings, catalog, flags, entitlements, audit, assignments, ltiAssignments, wrap }) {
  const r = express.Router();
  const hr = requireRole(ROLES.HR_ADMIN);
  const flag = requireFlag(flags, FLAGS.TNA_REVIEW_WORKSPACE, 'Tinjauan HR versi baru belum diaktifkan untuk organisasi Anda');
  const conflict = (code, message) => new HttpError(409, code, message);

  // Penugasan ke EliteMentor (gerbang + kirim) dipindah apa adanya ke plan-assign.js, dipakai juga rencana Pareto DNA
  const assigner = createPlanAssigner({ stores, settings, flags, audit, assignments, ltiAssignments });
  const { assignGate } = assigner;

  // --- Klasifikasi tiga tombol ---
  // Hanya dipakai layar tinjauan per gap, jadi respons tanpa rincian dan catatan ringkasan (PO-6 A, P9 CD-3)
  const classifiedItem = async (row, conf, tenantId) => gapItem(toReviewItem(row, conf.tna.reviewTargetDays), await basisOptions(flags, tenantId, conf));
  r.post('/findings/:id/classify', hr, flag, wrap(async (req, res) => {
    const { classification, note, confirmSuggestion } = req.body || {};
    if (!CLASSIFICATIONS.includes(classification)) throw badRequest(`classification harus ${CLASSIFICATIONS.join(', ')}`);
    // tombol solusi menyimpan saran AI yang tampil, bukan keputusan baru: keputusan atau tahanan HR lain tidak ditimpa
    if (confirmSuggestion !== undefined && typeof confirmSuggestion !== 'boolean') throw badRequest('confirmSuggestion harus true atau false');
    if (confirmSuggestion && classification === 'needs_review') throw badRequest('confirmSuggestion hanya untuk training atau improvement');
    const cleanNote = note == null ? undefined : String(note).trim();
    if (cleanNote && cleanNote.length > 2000) throw badRequest('note maksimal 2000 karakter');
    const current = UUID.test(req.params.id) ? await stores.tna.getReviewItem(req.tenantId, req.params.id) : null;
    if (!current) throw notFound('Temuan tidak ditemukan');
    const reviewed = conflict('ALREADY_REVIEWED', 'Temuan ini sudah direview');
    const conf = await settings.get(req.tenantId);
    const base = { tenantId: req.tenantId, id: current.id, reviewerId: req.user.id };
    let out; let decision;

    // B8 + keputusan user 19 Nov: temuan dari wawancara yang persetujuannya ditarik dibekukan (draf maupun sudah diputus)
    assertNotWithdrawn(current);
    if (current.reviewStatus === 'draft') {
      if (classification === 'needs_review') {
        out = await stores.tna.holdFinding(req.tenantId, current.id, { note: cleanNote, reviewerId: base.reviewerId });
        decision = 'hold';
      } else {
        const category = categoryFor(classification);
        decision = category === current.category ? 'approved' : 'edited';
        out = await stores.tna.reviewFinding(req.tenantId, current.id, {
          decision, category: decision === 'edited' ? category : undefined, note: cleanNote, reviewerId: base.reviewerId, requireNotHeld: confirmSuggestion === true,
        });
      }
      if (!out) throw reviewed;
    } else if (current.reviewStatus === 'rejected' || classification === 'needs_review') {
      throw reviewed;
    } else {
      const category = categoryFor(classification);
      if (category === current.category) return res.json({ data: await classifiedItem(current, conf, req.tenantId) });
      if (confirmSuggestion) throw reviewed;
      out = await stores.tna.reclassifyFinding(req.tenantId, current.id, { category, reviewerId: base.reviewerId });
      if (!out) throw conflict('ALREADY_ACTIONED', 'Temuan ini sudah ditindaklanjuti, klasifikasinya tidak bisa diubah lagi');
      decision = 'reclassified';
    }
    await audit.record(req, 'update', 'tna.finding_review', {
      employeeIds: [current.userId], objectType: 'tna_finding', objectIds: [current.id], decision, classification, from: current.category, confidence: current.confidence,
    });
    return res.json({ data: await classifiedItem(out, conf, req.tenantId) });
  }));

  /**
   * PK-U1: bahan pilihan "tidak ada modul". catalogCount = course yang bisa dipilih di dialog; vendor = modul Library
   * terkait kompetensi temuan pelatihan gap ini (untuk "Pesan ke vendor" dan "Buat modul dengan ELGOS"), hanya bila flag
   * tna.new_module_options menyala (RV-1.19) dan Learning Intervention aktif.
   */
  async function fallbackFor(tenantId, conf, rows) {
    const competencyIds = [...new Set(rows.filter((f) => f.category === 'training' && f.competencyId).map((f) => f.competencyId))];
    const [catalogCount, newModules, liActive] = await Promise.all([
      stores.catalog.countForReview(tenantId, allowedSources(conf)),
      flags.isEnabled(tenantId, FLAGS.TNA_NEW_MODULE_OPTIONS),
      submoduleActive({ entitlements, flags }, tenantId, 'li'),
    ]);
    const enabled = newModules && liActive;
    const modules = enabled ? await stores.catalog.modulesForCompetencies(tenantId, competencyIds) : [];
    return { catalogCount, vendor: { enabled, modules } };
  }

  // --- Solusi: rekomendasi course untuk temuan pelatihan, daftar temuan perbaikan ---
  r.get('/review/solutions', hr, flag, wrap(async (req, res) => {
    const gap = await gapFilterOf(req, stores);
    const [all, conf, inaEnabled] = await Promise.all([
      // predikat gap di SQL (sama dengan reviewQueue), keanggotaan pasti tetap lewat gap.keep (aturan R6)
      stores.tna.listReviewedForSolutions(req.tenantId, { projectId: projectIdOf(req), gap: gap ? gap.query : undefined }),
      settings.get(req.tenantId),
      flags.isEnabled(req.tenantId, FLAGS.MODULE_INA),
    ]);
    const rows = gap ? gap.keep(all) : all;
    const fallbackOn = await flags.isEnabled(req.tenantId, FLAGS.TNA_CATALOG_FALLBACK);
    const moduleSources = fallbackOn ? allowedSources(conf) : [];
    // PK-U1: satu gap biasanya satu kompetensi; cocokkan sekali per kompetensi dalam permintaan ini
    const matched = new Map();
    const matchFor = (competencyId) => {
      if (!matched.has(competencyId)) {
        matched.set(competencyId, stores.dna.getCompetency(req.tenantId, competencyId)
          .then((competency) => catalog.match({ tenantId: req.tenantId, targets: conf.lms.targets, competency, moduleSources })));
      }
      return matched.get(competencyId);
    };
    const training = [];
    for (const f of rows.filter((x) => x.category === 'training')) {
      let recommendation = null;
      // rencana yang belum punya course juga diberi rekomendasinya sendiri, supaya layar tidak meminjam course temuan lain
      const needsCourse = !f.planItem || !f.planItem.catalogItemRef;
      if (needsCourse && f.competencyId) {
        const hit = await matchFor(f.competencyId);
        if (hit) {
          recommendation = { source: hit.source, ref: hit.ref, title: hit.title, url: hit.url || null, programTier: hit.programTier || null };
          // hanya course yang bisa dipasang lewat pilihan katalog (PATCH catalogItemId memeriksa allowedSources yang sama)
          if (fallbackOn && hit.catalogItemId && moduleSources.includes(hit.source)) recommendation.catalogItemId = hit.catalogItemId;
        }
      }
      training.push({ findingId: f.findingId, userId: f.userId, userName: f.userName, title: f.title, competencyName: f.competencyName, recommendation, planItem: f.planItem });
    }
    // Kompetensi Pareto §6.5: tanda temuan di luar Pareto (hanya bila dna.pareto menyala)
    const outside = await createOutsidePareto({ stores, flags }).markAll(req.tenantId, rows.filter((x) => x.category === 'training'));
    if (outside) for (const t of training) t.outsidePareto = outside.get(t.findingId);
    const improvement = rows.filter((x) => x.category === 'non_training')
      .map((f) => ({ findingId: f.findingId, userId: f.userId, userName: f.userName, title: f.title, handedOffAt: f.handedOffAt }));
    const delivery = { ...deliveryFor(conf, null), assignAvailable: !(await assignGate(req.tenantId, conf)).blocked };
    const fallback = fallbackOn ? await fallbackFor(req.tenantId, conf, rows) : undefined;
    await audit.readIndividual(req, 'tna.review_solutions', { employeeIds: rows.map((f) => f.userId), objectType: 'tna_finding', objectIds: rows.map((f) => f.findingId) });
    res.json({ data: { training, improvement, delivery, inaEnabled, ...(fallback ? { fallback } : {}) } });
  }));

  // --- PK-U1: katalog modul Pareto untuk dialog "Ambil dari katalog course" (tanpa data individu) ---
  const fallbackFlag = requireFlag(flags, FLAGS.TNA_CATALOG_FALLBACK, 'Pilihan katalog belum diaktifkan untuk organisasi Anda');
  r.get('/review/catalog', hr, flag, fallbackFlag, wrap(async (req, res) => {
    const gap = await gapFilterOf(req, stores);
    const conf = await settings.get(req.tenantId);
    // kompetensi gap: gap kompetensi = kompetensinya; gap OKR = kompetensi temuan pelatihannya (sama dengan fallbackFor)
    let competencyIds = [];
    if (gap && gap.query.kind === 'competency') competencyIds = [gap.query.competencyId];
    else if (gap) {
      const rows = gap.keep(await stores.tna.listReviewedForSolutions(req.tenantId, { projectId: projectIdOf(req), gap: gap.query }));
      competencyIds = [...new Set(rows.filter((f) => f.category === 'training' && f.competencyId).map((f) => f.competencyId))];
    }
    const items = await stores.catalog.listForReview(req.tenantId, { sources: allowedSources(conf), competencyIds });
    res.json({ data: items });
  }));

  // --- Penugasan satu rencana ke EliteMentor. Urutan cek mengikuti tabel keputusan di spek ---
  const outsidePareto = createOutsidePareto({ stores, flags });
  r.post('/plan-items/:id/assign', hr, flag, wrap(async (req, res) => {
    if (!UUID.test(req.params.id)) throw notFound('Item training plan tidak ditemukan');
    // Kompetensi Pareto §6.5: rencana dari temuan di luar Pareto tidak ditugaskan
    const item = await stores.tna.getPlanItem(req.tenantId, req.params.id);
    if (item) await outsidePareto.assertFinding(req.tenantId, item.findingId);
    res.json({ data: await assigner.assign(req, req.params.id) });
  }));

  // --- Ekspor gap untuk LMS klien (K4). Hanya membaca. Filter gap opsional (layar per gap, P9 IR-5) ---
  r.get('/plan-items/export.csv', hr, flag, wrap(async (req, res) => {
    const gap = await gapFilterOf(req, stores);
    const all = await stores.tna.listPlanExport(req.tenantId, { projectId: projectIdOf(req), gap: gap ? gap.query : undefined });
    const rows = gap ? gap.keep(all) : all;
    const csv = toCsv(EXPORT_HEADER, rows.map((p) => [
      p.employeeId, p.userName, p.email, p.competencyName, p.catalogItemRef, p.catalogItemTitle, p.programTier, PLAN_STATUS_LABEL[p.status] || p.status,
    ]));
    // audit lebih dulu: ekspor tanpa jejak tidak dikirim
    await audit.record(req, 'export', 'tna.plan_items', {
      employeeIds: [...new Set(rows.map((p) => p.userId))], objectType: 'tna_plan_item', count: rows.length,
    });
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="gap-pelatihan-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(`${BOM}${csv}`);
  }));

  // --- Serah temuan Improvement Needs ke modul Improvement Needs (dibaca modul INA, B9) ---
  r.post('/review/improvement-handoff', hr, flag, wrap(async (req, res) => {
    const raw = (req.body || {}).findingIds;
    if (!Array.isArray(raw) || !raw.length || raw.length > MAX_HANDOFF) throw badRequest(`findingIds wajib berisi 1-${MAX_HANDOFF} id`);
    if (!raw.every((id) => typeof id === 'string' && UUID.test(id))) throw badRequest('findingIds harus berisi id temuan yang valid');
    if (!(await flags.isEnabled(req.tenantId, FLAGS.MODULE_INA))) throw conflict('INA_DISABLED', 'Modul Improvement Needs belum aktif untuk organisasi Anda');
    const ids = [...new Set(raw.map((id) => id.toLowerCase()))];
    // PK-U5: alur persetujuan menyala -> tindakan menunggu persetujuan HR dengan saran aturan; saran AI diminta saat HR membuka barisnya
    const workflow = await flags.isEnabled(req.tenantId, FLAGS.INA_WORKFLOW);
    const out = await stores.tna.handoffImprovement(req.tenantId, ids, req.user.id, { categorize: inferCategory, suggest: workflow ? ruleSuggestion : null });
    if (out.handedOff.length) {
      await audit.record(req, 'update', 'tna.improvement_handoff', { employeeIds: out.employeeIds, objectType: 'tna_finding', objectIds: out.handedOff, count: out.handedOff.length });
    }
    // C1: tindakan INA yang lahir dari serah dicatat seperti POST /ina/actions (sumber daya ina.action) plus status temuan
    for (const act of out.actions) {
      await audit.record(req, 'create', 'ina.action', { objectIds: [act.id], category: act.category, fromFinding: true, findingId: act.findingId, via: 'tna.handoff', ...(act.ownerUserId ? { employeeIds: [act.ownerUserId] } : {}) });
      if (act.finding) {
        await audit.record(req, 'update', 'tna.finding', {
          objectIds: [act.finding.id], status: { from: act.finding.from, to: act.finding.to }, via: 'tna.handoff', ...(act.userId ? { employeeIds: [act.userId] } : {}),
        });
      }
    }
    res.json({ data: { handedOff: out.handedOff, already: out.already, skipped: out.skipped, actionsCreated: out.actions.length } });
  }));

  return r;
}

/** Keputusan user 19 Nov: temuan dan rencana dari wawancara yang persetujuannya ditarik dibekukan, data tetap disimpan. */
/** B8: temuan (draf maupun sudah diputus) dari wawancara yang persetujuannya ditarik tidak diproses lagi. */
function assertNotWithdrawn(item) {
  if (item && item.consentWithdrawnAt) throw frozenError();
}

module.exports = { reviewWorkspaceRouter, toReviewItem, withoutDetail, gapItem, basisOptions, hasGapFilter, gapFilterOf, projectIdOf, assertNotWithdrawn, frozenError };
