'use strict';
// Daftarkan EliteMentor sungguhan sebagai tool LTI 1.3 untuk satu tenant (spek docs/designs/em-lti-platform.md, ADR 0003).
// Regresi 8 Des T-03: keputusan user 8 Des, UAT 11 Des dan pilot memakai integrasi EliteMentor. seed-lti-demo hanya
// untuk simulator dan menolak produksi; skrip ini boleh di produksi, idempoten, dan tidak membuat data contoh.
//
// Pakai (di kontainer API etavm2, bukan etavm1):
//   node scripts/register-lti-tool.js --tenant <slug> --client-id <id> --deployment-id <id> \
//     --login-url https://.../lti/login --launch-url https://.../lti/launch --jwks-url https://.../lti/jwks [--nama EliteMentor] [--aktifkan-flag]
// Nilai client-id, deployment-id, dan URL berasal dari pendaftaran platform ELGOS di EliteMentor (tabel lti_platforms).
require('dotenv').config();
const { Client } = require('pg');

const WAJIB = [['clientId', 'client-id'], ['deploymentId', 'deployment-id'], ['loginUrl', 'login-url'], ['launchUrl', 'launch-url'], ['jwksUrl', 'jwks-url']];

function periksa(o, env) {
  for (const [k, flag] of WAJIB) if (!o[k] || !String(o[k]).trim()) throw new Error(`--${flag} wajib diisi`);
  for (const [k, flag] of WAJIB.slice(2)) {
    let u;
    try { u = new URL(o[k]); } catch { throw new Error(`--${flag} bukan URL yang sah`); }
    if (env.NODE_ENV === 'production' && u.protocol !== 'https:') throw new Error(`--${flag} wajib https di produksi`);
  }
}

/** Upsert tool aktif tenant `slug`. Mengembalikan { toolId, flag }. `c` = klien pg dengan search_path schema ELGOS. */
async function registerLtiTool(c, o, { env = process.env } = {}) {
  periksa(o, env);
  const { rows: [t] } = await c.query('SELECT id FROM tenants WHERE slug = $1', [o.slug]);
  if (!t) throw new Error(`tenant ${o.slug} belum ada (jalankan onboard-tenant dulu)`);
  const { rows: [tool] } = await c.query(
    `INSERT INTO lti_tools (tenant_id, name, client_id, deployment_id, login_url, launch_url, redirect_uris, jwks_url, status)
     VALUES ($1, $2, $3, $4, $5, $6::varchar, ARRAY[$6::text], $7, 'active')
     ON CONFLICT (client_id) DO UPDATE SET name = EXCLUDED.name, deployment_id = EXCLUDED.deployment_id, login_url = EXCLUDED.login_url,
       launch_url = EXCLUDED.launch_url, redirect_uris = EXCLUDED.redirect_uris, jwks_url = EXCLUDED.jwks_url, status = 'active', updated_at = now()
     WHERE lti_tools.tenant_id = EXCLUDED.tenant_id
     RETURNING id`,
    [t.id, o.name || 'EliteMentor', o.clientId.trim(), o.deploymentId.trim(), o.loginUrl, o.launchUrl, o.jwksUrl]);
  if (!tool) throw new Error('client_id ini sudah terdaftar untuk tenant lain');
  if (o.enableFlag) {
    await c.query(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES ($1, 'em.lti', true)
                   ON CONFLICT (tenant_id, key) DO UPDATE SET enabled = true`, [t.id]);
  }
  return { toolId: tool.id, flag: !!o.enableFlag };
}

function bacaArgumen(argv) {
  const peta = { '--tenant': 'slug', '--client-id': 'clientId', '--deployment-id': 'deploymentId', '--login-url': 'loginUrl',
    '--launch-url': 'launchUrl', '--jwks-url': 'jwksUrl', '--nama': 'name' };
  const o = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--aktifkan-flag') o.enableFlag = true;
    else if (peta[argv[i]]) { o[peta[argv[i]]] = argv[i + 1]; i += 1; } else throw new Error(`argumen tidak dikenal: ${argv[i]}`);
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
    console.log(`tool EliteMentor terdaftar untuk ${o.slug} (id ${out.toolId}); em.lti ${out.flag ? 'dinyalakan' : 'tidak diubah'}`);
  } finally {
    await c.end();
  }
}

if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });

module.exports = { registerLtiTool, bacaArgumen };
