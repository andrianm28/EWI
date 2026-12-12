'use strict';
// Store sinkron tarik API EliteMentor (spek docs/designs/em-api-moodle-lti.md §5.2). Semua query memfilter tenant_id;
// tenant berasal dari job (daftar tenant terpetakan) atau req.tenantId (Sinkron sekarang), tidak dari input.
const { QueryTypes } = require('sequelize');

const LEASE_MINUTES = 10;

function createEmSyncStores(sequelize) {
  const select = (sql, replacements = {}, transaction) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT, transaction });
  const one = async (sql, replacements, transaction) => (await select(sql, replacements, transaction))[0] || null;
  const write = async (sql, replacements, transaction) => (await sequelize.query(sql, { replacements, transaction }))[0];

  const emSync = {
    /** Organisasi EliteMentor tenant dan jumlah tenant aktif yang memetakannya (lebih dari satu = ambigu). */
    async mapping(tenantId) {
      return one(`SELECT t.elitementor_organization_id AS "organizationId",
                         (SELECT count(*)::int FROM tenants o WHERE o.status = 'active'
                            AND lower(o.elitementor_organization_id) = lower(t.elitementor_organization_id)) AS tenants
                    FROM tenants t WHERE t.id = :tenantId AND t.status = 'active' AND t.elitementor_organization_id IS NOT NULL`, { tenantId });
    },
    async mappedTenants() {
      return (await select(`SELECT id FROM tenants WHERE status = 'active' AND elitementor_organization_id IS NOT NULL ORDER BY created_at`)).map((r) => r.id);
    },
    /** Sewa jalan sinkron (job dan "Sinkron sekarang" tidak tumpang tindih). Return { progressCursor } atau null bila sedang berjalan. */
    async claim(tenantId) {
      await write('INSERT INTO em_sync_state (tenant_id) VALUES (:tenantId) ON CONFLICT (tenant_id) DO NOTHING', { tenantId });
      return one(`UPDATE em_sync_state SET locked_until = now() + make_interval(mins => :mins), updated_at = now()
                   WHERE tenant_id = :tenantId AND (locked_until IS NULL OR locked_until < now())
               RETURNING progress_cursor AS "progressCursor", locked_until::text AS token`, { tenantId, mins: LEASE_MINUTES });
    },
    /** Lepas sewa milik jalan ini saja (token = locked_until saat klaim): sewa jalan lain yang mengambil alih tidak terhapus. */
    async release(tenantId, out, lease = {}) {
      await write(`UPDATE em_sync_state SET locked_until = CASE WHEN locked_until::text = :token THEN NULL ELSE locked_until END,
                          last_summary = CAST(:summary AS jsonb), last_error = :error,
                          catalog_synced_at = CASE WHEN :catalog THEN now() ELSE catalog_synced_at END,
                          progress_synced_at = CASE WHEN :progressOk THEN now() ELSE progress_synced_at END, updated_at = now()
                    WHERE tenant_id = :tenantId`,
      { tenantId, token: lease.token || '', summary: JSON.stringify(out), error: out.errors.length ? out.errors.join('; ').slice(0, 500) : null,
        catalog: Boolean(out.catalog), progressOk: Boolean(out.progressOk) });
    },
    /** Tenant dilewati (organisasi ambigu/bukan UUID): dicatat agar operator melihatnya di em_sync_state.last_error. */
    async noteSkip(tenantId, reason) {
      await write(`INSERT INTO em_sync_state (tenant_id, last_error, updated_at) VALUES (:tenantId, :error, now())
                   ON CONFLICT (tenant_id) DO UPDATE SET last_error = EXCLUDED.last_error, updated_at = now()`,
      { tenantId, error: `dilewati: ${reason}` });
    },
    async saveCursor(tenantId, cursor) {
      await write('UPDATE em_sync_state SET progress_cursor = :cursor, updated_at = now() WHERE tenant_id = :tenantId', { tenantId, cursor });
    },
    /**
     * Course LMS dari EliteMentor → katalog sumber elitementor. Baris baru aktif; baris lama tidak mengubah active (milik HR).
     * Course tersinkron yang hilang dari daftar ditandai lms_missing_since; daftar kosong tidak menandai apa pun.
     */
    async upsertCatalog(tenantId, courses) {
      const refOf = (c) => String(c.ref).slice(0, 128);
      return sequelize.transaction(async (t) => {
        let upserted = 0;
        for (const c of courses) {
          if (!c || c.ref === undefined || c.ref === null || String(c.ref) === '') continue;
          await write(`INSERT INTO lna_catalog_items (tenant_id, source, external_ref, title, url, active, synced_at, lms_missing_since)
                       VALUES (:tenantId, 'elitementor', :ref, :title, :url, true, now(), NULL)
                       ON CONFLICT (tenant_id, source, external_ref) DO UPDATE
                         SET title = EXCLUDED.title, url = COALESCE(EXCLUDED.url, lna_catalog_items.url), synced_at = now(),
                             lms_missing_since = NULL, updated_at = now()`,
          { tenantId, ref: refOf(c), title: String(c.title || c.ref).slice(0, 255), url: c.lmsUrl || null }, t);
          upserted += 1;
        }
        let missing = 0;
        if (upserted) {
          const refs = courses.filter((c) => c && c.ref !== undefined && c.ref !== null && String(c.ref) !== '').map(refOf);
          const rows = await write(`UPDATE lna_catalog_items SET lms_missing_since = now(), updated_at = now()
                                     WHERE tenant_id = :tenantId AND source = 'elitementor' AND synced_at IS NOT NULL
                                       AND lms_missing_since IS NULL AND external_ref NOT IN (:refs) RETURNING id`, { tenantId, refs }, t);
          missing = rows.length;
        }
        return { upserted, missing };
      });
    },
    /** Judul course katalog per ref (sumber elitementor didahulukan, lalu moodle). */
    async catalogTitles(tenantId, refs) {
      if (!refs.length) return new Map();
      const rows = await select(`SELECT DISTINCT ON (external_ref) external_ref AS ref, title FROM lna_catalog_items
                                  WHERE tenant_id = :tenantId AND source IN ('elitementor', 'moodle') AND external_ref IN (:refs)
                                  ORDER BY external_ref, (source = 'elitementor') DESC`, { tenantId, refs });
      return new Map(rows.map((r) => [r.ref, r.title]));
    },
  };
  return { emSync };
}

module.exports = { createEmSyncStores };
