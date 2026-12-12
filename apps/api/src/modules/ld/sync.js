'use strict';
// B14 + ADR 0005: penerapan event progres EliteMentor (webhook dan sinkron tarik). Webhook dipasang sebagai `handler`
// webhookRouter (tanda tangan HMAC sudah diverifikasi di sana). Webhook tidak lewat requireSubmodule, jadi entitlement
// dan flag dicek di sini. Selalu selesai tanpa melempar untuk event yang tidak bisa dipakai (EliteMentor tidak perlu
// mengulang); galat sungguhan (mis. DB) dilempar agar dijawab 5xx dan diulang.
const { FLAGS } = require('../../core/flags');
const { submoduleActive } = require('../../core/entitlement/guard');
const { normalizeEvent } = require('./domain');

/**
 * Satu event EliteMentor → Learning Delivery (bila ld aktif) dan rencana belajar (bila tna aktif, spek em-api-moodle-lti §5.3).
 * Rencana selalu diterapkan, juga saat LD menjawab duplikat/usang: operasinya monoton, jadi ulangan setelah galat di tengah
 * tetap memajukan rencana. Return { ld?, plan? } atau { ignored }.
 */
function createEmProgress({ stores, flags, entitlements, log = () => {} }) {
  return {
    async apply(tenantId, raw) {
      const { event, error } = normalizeEvent(raw);
      if (error) { log(`[em.progress] event diabaikan: ${error}`); return { ignored: 'invalid', error }; }
      const [ldOpen, tnaOpen] = await Promise.all([
        submoduleActive({ entitlements, flags }, tenantId, 'ld'), submoduleActive({ entitlements, flags }, tenantId, 'tna')]);
      if (!ldOpen && !tnaOpen) return { ignored: 'disabled' };
      const out = {};
      if (ldOpen) out.ld = await stores.ld.applySyncEvent(tenantId, event);
      if (tnaOpen && event.type === 'learning.progress') out.plan = await stores.ld.applyPlanProgress(tenantId, event);
      return out;
    },
  };
}

function createLdSync({ stores, flags, entitlements, log = () => {} }) {
  const progress = createEmProgress({ stores, flags, entitlements, log });
  return async function handle(raw) {
    const { event, error } = normalizeEvent(raw);
    if (error) { log(`[ld.sync] event diabaikan: ${error}`); return { ignored: 'invalid', error }; }
    const tenants = await stores.ld.tenantsByElitementorOrg(event.organizationId);
    if (tenants.length !== 1) return { ignored: tenants.length ? 'tenant_ambiguous' : 'tenant_unknown' };
    const tenantId = tenants[0].id;
    if (!(await flags.isEnabled(tenantId, FLAGS.WEBHOOK_SYNC))) return { ignored: 'disabled' };
    return progress.apply(tenantId, raw);
  };
}

module.exports = { createLdSync, createEmProgress };
