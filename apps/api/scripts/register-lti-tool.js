'use strict';
// Daftarkan EliteMentor sungguhan sebagai tool LTI 1.3 untuk satu tenant (spek docs/designs/em-lti-platform.md, ADR 0003).
// Regresi 8 Des T-03: keputusan user 8 Des, UAT 11 Des dan pilot memakai integrasi EliteMentor. seed-lti-demo hanya
// untuk simulator dan menolak produksi; skrip ini boleh di produksi, idempoten, dan tidak membuat data contoh.
//
// Pakai di etavm2 (bukan etavm1); entrypoint merakit DATABASE_URL dan pindah ke apps/api:
//   docker compose -p <elgos-staging|elgos-prod> exec api docker-entrypoint.sh node scripts/register-lti-tool.js --tenant <slug> --client-id <id> --deployment-id <id> \
//     --login-url https://.../lti/login --launch-url https://.../lti/launch --jwks-url https://.../lti/jwks [--nama EliteMentor] [--aktifkan-flag]
// Nilai client-id, deployment-id, dan URL berasal dari pendaftaran platform ELGOS di EliteMentor (tabel lti_platforms).
// ADR 0005 (course Moodle): tambah --target moodle --nama Moodle, URL dari tab "Tool details" Moodle ("Publish as LTI tool"),
// dan --resource <ref course>=<UUID resource> berulang (Custom properties id=... tiap course di "Published as LTI tools").
// Runbook: docs/runbook-em-api-moodle.md.
require('dotenv').config();
const { Client } = require('pg');

const { FLAGS } = require('../src/core/flags');

const WAJIB = [['clientId', 'client-id'], ['deploymentId', 'deployment-id'], ['loginUrl', 'login-url'], ['launchUrl', 'launch-url'], ['jwksUrl', 'jwks-url']];
const VIA = 'scripts/register-lti-tool.js';
// review egm 8 Des: https wajib di semua lingkungan kecuali development/test (staging etavm2 tidak selalu NODE_ENV=production)
const BOLEH_HTTP = new Set(['development', 'test']);
const TARGETS = { elitementor: { name: 'EliteMentor', flag: FLAGS.ELITEMENTOR_LTI }, moodle: { name: 'Moodle', flag: FLAGS.LMS_LTI } };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function rapikan(o) {
  const r = { ...o };
  for (const k of ['slug', 'name', ...WAJIB.map(([key]) => key)]) if (typeof r[k] === 'string') r[k] = r[k].trim();
  return r;
}

function periksa(o, env) {
  if (!TARGETS[o.target || 'elitementor']) throw new Error('--target harus elitementor atau moodle');
  for (const [ref, id] of o.resources || []) if (!UUID_RE.test(String(id))) throw new Error(`--resource ${ref}: UUID resource Moodle tidak sah`);
  for (const [k, flag] of WAJIB) if (!o[k]) throw new Error(`--${flag} wajib diisi`);
  for (const [k, flag] of WAJIB.slice(2)) {
    let u;
    try { u = new URL(o[k]); } catch { throw new Error(`--${flag} bukan URL yang sah`); }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error(`--${flag} wajib berupa URL http(s)`);
    if (u.protocol !== 'https:' && !BOLEH_HTTP.has(env.NODE_ENV)) throw new Error(`--${flag} wajib https di luar development/test`);
  }
}

/**
 * Daftarkan EliteMentor sebagai satu-satunya tool aktif tenant `slug`, dalam satu transaksi.
 * - Baris yang sama dicari lewat client_id, lalu lewat (tenant, nama): rotasi client_id memperbarui tool itu.
 * - Tool aktif lain di tenant (mis. "EliteMentor (simulasi)" dari seed-lti-demo) dinonaktifkan, karena peluncuran
 *   memakai tool aktif tertua (lti-stores activeToolForTenant).
 * - Flag em.lti (opsional) dan jejak audit ditulis di transaksi yang sama.
 * Mengembalikan { toolId, flag, disabled, reactivated }. `c` = klien pg dengan search_path schema ELGOS.
 */
async function registerLtiTool(c, input, { env = process.env } = {}) {
  const o = rapikan(input);
  periksa(o, env);
  const target = o.target || 'elitementor';
  const { flag } = TARGETS[target];
  const name = o.name || TARGETS[target].name;
  await c.query('BEGIN');
  try {
    const { rows: [t] } = await c.query('SELECT id FROM tenants WHERE slug = $1', [o.slug]);
    if (!t) throw new Error(`tenant ${o.slug} belum ada (jalankan onboard-tenant dulu)`);
    const { rows: [byClient] } = await c.query('SELECT id, tenant_id, status, target FROM lti_tools WHERE client_id = $1 FOR UPDATE', [o.clientId]);
    if (byClient && byClient.tenant_id !== t.id) throw new Error('client_id ini sudah terdaftar untuk tenant lain');
    if (byClient && byClient.target !== target) throw new Error(`client_id ini sudah terdaftar untuk target ${byClient.target}`);
    const { rows: [byName] } = byClient ? { rows: [] }
      : await c.query('SELECT id, status FROM lti_tools WHERE tenant_id = $1 AND name = $2 AND target = $3 FOR UPDATE', [t.id, name, target]);
    const lama = byClient || byName;
    const nilai = [name, o.clientId, o.deploymentId, o.loginUrl, o.launchUrl, o.jwksUrl];
    let toolId;
    try {
      if (lama) {
        await c.query(`UPDATE lti_tools SET name = $2, client_id = $3, deployment_id = $4, login_url = $5, launch_url = $6::varchar,
                         redirect_uris = ARRAY[$6::text], jwks_url = $7, status = 'active', updated_at = now() WHERE id = $1`, [lama.id, ...nilai]);
        toolId = lama.id;
      } else {
        ({ rows: [{ id: toolId }] } = await c.query(
          `INSERT INTO lti_tools (tenant_id, name, client_id, deployment_id, login_url, launch_url, redirect_uris, jwks_url, status, target)
           VALUES ($1, $2, $3, $4, $5, $6::varchar, ARRAY[$6::text], $7, 'active', $8) RETURNING id`, [t.id, ...nilai, target]));
      }
    } catch (e) {
      if (e.code === '23505') throw new Error(`tenant ${o.slug} sudah punya tool bernama "${name}" dengan client_id lain; pakai --nama lain atau client_id yang sama`);
      throw e;
    }
    const { rowCount: disabled } = await c.query(
      `UPDATE lti_tools SET status = 'disabled', updated_at = now() WHERE tenant_id = $1 AND id <> $2 AND status = 'active' AND target = $3`, [t.id, toolId, target]);
    // ADR 0005: UUID resource Moodle per course katalog (sumber elitementor dan moodle dengan ref sama)
    let resources = 0;
    for (const [ref, id] of o.resources || []) {
      const r = await c.query(`UPDATE lna_catalog_items SET lti_resource_id = $3, updated_at = now()
                                WHERE tenant_id = $1 AND source IN ('elitementor', 'moodle') AND external_ref = $2`, [t.id, ref, id.toLowerCase()]);
      if (!r.rowCount) throw new Error(`--resource ${ref}: course tidak ada di katalog tenant (sinkron katalog atau impor dulu)`);
      resources += r.rowCount;
    }
    if (o.enableFlag) {
      const { rows: [prev] } = await c.query('SELECT enabled FROM feature_flags WHERE tenant_id = $1 AND key = $2', [t.id, flag]);
      await c.query(`INSERT INTO audit_logs (tenant_id, action, resource, meta) VALUES ($1, 'update', 'feature_flag', $2::jsonb)`,
        [t.id, JSON.stringify({ via: VIA, key: flag, from: prev ? prev.enabled : null, to: true })]);
      await c.query(`INSERT INTO feature_flags (tenant_id, key, enabled, updated_by, updated_at) VALUES ($1, $2, true, NULL, now())
                     ON CONFLICT (tenant_id, key) DO UPDATE SET enabled = true, updated_by = NULL, updated_at = now()`, [t.id, flag]);
    }
    await c.query(`INSERT INTO audit_logs (tenant_id, action, resource, meta) VALUES ($1, $2, 'lti_tool', $3::jsonb)`,
      [t.id, lama ? 'update' : 'create', JSON.stringify({ via: VIA, toolId, target, clientId: o.clientId, disabledOthers: disabled, resources,
        ...(o.enableFlag ? { flag: flag } : {}) })]);
    await c.query('COMMIT');
    return { toolId, target, flag: !!o.enableFlag, disabled, resources, reactivated: !!lama && lama.status !== 'active' };
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  }
}

function bacaArgumen(argv) {
  const peta = { '--tenant': 'slug', '--client-id': 'clientId', '--deployment-id': 'deploymentId', '--login-url': 'loginUrl',
    '--launch-url': 'launchUrl', '--jwks-url': 'jwksUrl', '--nama': 'name', '--target': 'target' };
  const o = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--aktifkan-flag') o.enableFlag = true;
    else if (argv[i] === '--resource') {
      const v = argv[i + 1] || '';
      const eq = v.indexOf('=');
      if (eq < 1 || eq === v.length - 1) throw new Error('--resource butuh nilai ref=uuid');
      (o.resources = o.resources || []).push([v.slice(0, eq).trim(), v.slice(eq + 1).trim()]); i += 1;
    }
    else if (peta[argv[i]]) {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Error(`${argv[i]} butuh nilai`);
      o[peta[argv[i]]] = v; i += 1;
    } else throw new Error(`argumen tidak dikenal: ${argv[i]}`);
  }
  if (!o.slug) throw new Error('--tenant wajib diisi');
  return o;
}

async function main() {
  const env = process.env;
  const o = bacaArgumen(process.argv.slice(2));
  const schema = env.DB_SCHEMA || 'ewi';
  if (!/^[a-z_][a-z0-9_]*$/.test(schema)) throw new Error('DB_SCHEMA tidak sah');
  const c = new Client({ connectionString: env.DATABASE_URL });
  await c.connect();
  try {
    await c.query(`SET search_path TO "${schema}"`);
    const out = await registerLtiTool(c, o, { env });
    console.log(`tool ${out.target} terdaftar untuk ${o.slug} (id ${out.toolId}); flag ${out.flag ? 'dinyalakan' : 'tidak diubah'}; ${out.resources} item katalog diberi resource Moodle`
      + `${out.disabled ? `; ${out.disabled} tool lain dinonaktifkan` : ''}${out.reactivated ? '; PERHATIAN: tool ini sebelumnya nonaktif dan kini aktif lagi' : ''}`);
  } finally {
    await c.end();
  }
}

if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });

module.exports = { registerLtiTool, bacaArgumen };
