'use strict';
// Sinkron tarik API EliteMentor (spek docs/designs/em-api-moodle-lti.md §5.2–5.3, ADR 0005): katalog course Moodle
// organisasi EliteMentor tenant, lalu progres kuis yang berubah. Jaring pengaman webhook; flag em.api_sync.
const crypto = require('crypto');
const { FLAGS } = require('../../core/flags');
const { submoduleActive } = require('../../core/entitlement/guard');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE_SIZE = 200;
const MAX_PAGES = 20;

/**
 * Satu item GET /progress/changes → event learning.progress (bentuk webhook EliteMentor) atau { skip }.
 * Id deterministik (hash, tanpa email terbuka): item yang sama dibaca ulang = duplikat di ld_sync_events.
 */
function pullItemToEvent(it, { organizationId, title = '' }) {
  if (!it || it.status === 'not_started') return { skip: 'not_started' };
  if (!it.lastActivityAt) return { skip: 'no_activity' };
  const email = it.email ? String(it.email).trim().toLowerCase() : '';
  if (!email) return { skip: 'no_email' };
  let status = 'in_progress';
  if (it.status === 'completed') status = it.passed ? 'completed' : 'failed';
  const key = [it.courseRef, email, it.lastActivityAt, status, it.progressPct ?? '', it.score ?? ''].join('|');
  return {
    event: {
      id: `em-pull:${crypto.createHash('sha256').update(key).digest('hex')}`,
      type: 'learning.progress',
      organizationId,
      course: { ref: String(it.courseRef), title: title || '' },
      user: { email, elitementorUserId: null },
      progressPct: it.progressPct ?? null,
      status,
      score: it.score ?? null,
      occurredAt: it.lastActivityAt,
    },
  };
}

/**
 * deps: stores.emSync, flags, entitlements, api (createExtApi), progress ({ apply(tenantId, rawEvent) }), audit?, log?
 * syncTenant(tenantId) → ringkasan atau { skipped }.
 */
function createEmSync({ stores, flags, entitlements, api, progress, audit, log = () => {}, maxPages = MAX_PAGES, pageSize = PAGE_SIZE }) {
  const db = stores.emSync;

  async function syncCatalog(tenantId, org) {
    const courses = await api.listCourses(org);
    return db.upsertCatalog(tenantId, courses);
  }

  async function syncProgress(tenantId, org, startCursor, out) {
    let cursor = startCursor || null;
    for (let i = 0; i < maxPages; i += 1) {
      let page;
      try {
        page = await api.progressChanges(org, { since: cursor || undefined, limit: pageSize });
      } catch (e) {
        if (e.status === 429) { out.rateLimited = true; return; }
        throw e;
      }
      const titles = await db.catalogTitles(tenantId, [...new Set(page.items.map((x) => String(x.courseRef)))]);
      for (const it of page.items) {
        const { event, skip } = pullItemToEvent(it, { organizationId: org, title: titles.get(String(it.courseRef)) });
        if (skip) { out.skipped += 1; continue; }
        let r;
        // satu item rusak tidak boleh menahan kursor selamanya: dihitung gagal, item lain jalan terus
        try { r = await progress.apply(tenantId, event); } catch (e) {
          out.failed += 1;
          if (out.itemErrors.length < 3) out.itemErrors.push(e.message);
          continue;
        }
        if (r.ignored) { out.skipped += 1; continue; }
        if ((r.ld && r.ld.duplicate)) out.duplicate += 1; else out.applied += 1;
        if ((r.plan && r.plan.userFound === false) || (r.ld && r.ld.reason === 'user_not_found')) out.userNotFound += 1;
      }
      // null tidak pernah ditulis: halaman ekor dibaca ulang dan dibuang sebagai duplikat (spek §5.2)
      cursor = page.nextCursor || cursor;
      if (cursor) await db.saveCursor(tenantId, cursor);
      if (!page.nextCursor) return;
    }
  }

  async function syncTenant(tenantId) {
    if (!(await flags.isEnabled(tenantId, FLAGS.EM_API_SYNC))) return { skipped: 'disabled' };
    const m = await db.mapping(tenantId);
    if (!m || !m.organizationId) return { skipped: 'not_mapped' };
    const skip = async (reason) => { await db.noteSkip(tenantId, reason); log(`[em-sync] ${tenantId}: dilewati ${reason}`); return { skipped: reason }; };
    if (!UUID_RE.test(m.organizationId)) return skip('org_not_uuid');
    if (m.tenants !== 1) return skip('tenant_ambiguous');
    const lease = await db.claim(tenantId);
    if (!lease) return { skipped: 'running' };
    const org = m.organizationId.toLowerCase();
    const out = { catalog: null, progress: { applied: 0, duplicate: 0, skipped: 0, userNotFound: 0, failed: 0, rateLimited: false }, errors: [] };
    const itemErrors = [];
    try {
      if (await submoduleActive({ entitlements, flags }, tenantId, 'tna')) {
        try { out.catalog = await syncCatalog(tenantId, org); } catch (e) { out.errors.push(`katalog: ${e.message}`); }
      }
      try {
        out.progressOk = false;
        await syncProgress(tenantId, org, lease.progressCursor, Object.assign(out.progress, { itemErrors }));
        // 429 atau item gagal = belum tuntas: waktu sinkron tidak diperbarui (spek §5.2)
        out.progressOk = !out.progress.rateLimited && out.progress.failed === 0;
      } catch (e) { out.errors.push(`progres: ${e.message}`); }
      delete out.progress.itemErrors;
      if (itemErrors.length) out.errors.push(`item progres: ${itemErrors.join(' | ')}`);
    } finally {
      await db.release(tenantId, out, lease);
      delete out.progressOk;
    }
    if (audit) await audit.record({ tenantId, user: null }, 'update', 'em.sync', { catalog: out.catalog, progress: out.progress, errors: out.errors.length });
    if (out.errors.length) log(`[em-sync] ${tenantId}: ${out.errors.join('; ')}`);
    return out;
  }

  async function syncAll() {
    const tenants = await db.mappedTenants();
    const results = {};
    for (const id of tenants) {
      // satu tenant gagal (DB/audit) tidak menghentikan tenant lain
      try { results[id] = await syncTenant(id); } catch (e) { results[id] = { errors: [e.message] }; log(`[em-sync] ${id}: ${e.message}`); }
    }
    return results;
  }

  return { syncTenant, syncAll };
}

module.exports = { pullItemToEvent, createEmSync, PAGE_SIZE, MAX_PAGES };
