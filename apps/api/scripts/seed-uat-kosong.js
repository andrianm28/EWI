'use strict';
// Regresi 8 fungsi UAT 11 Des dari DB kosong (docs/designs/uat-11des-temuan.md bagian 3). Meniru kondisi staging sebelum
// UAT: tenant tanpa jabatan, kamus, karyawan, atau data kinerja; hanya akun, entitlement, flag, proyek TNA draf, dan
// tool LTI EliteMentor (simulasi). Semua data lain diimpor lewat layar oleh kasus UAT-xx di tests/regresi.
// Hanya untuk DB sementara: nama DB wajib berakhiran _regresi atau _test, dan NODE_ENV production ditolak.
require('dotenv').config();
const { Client } = require('pg');
const { DEMO_FLAGS } = require('./demo-flags');

const SLUG = 'uat';
// Sama dengan staging 10 Des: 23 dari 24 flag demo menyala, platform.console mati. em.lti menyala di sini agar fungsi 7
// teruji dengan simulator EliteMentor (di staging menunggu URL EliteMentor).
// PK-U3: Paket DACUM (dna.dacum_package) menggantikan impor jenjang + kamus di UAT-1a; agen AI (dna.dacum_agent) tetap
// mati karena regresi memakai AI stub dan jalur form ETA tidak butuh AI.
// MoM UAT final (d): tinjauan HR per karyawan (PK-U6) dan jalan keluar tanpa modul (PK-U1) menyala di uji ulang. Sengaja
// tidak di demo-flags.js: seed-dev berjalan di setiap deploy staging dan akan menyalakannya diam-diam di tenant lain.
const FLAGS = Object.freeze([
  ...DEMO_FLAGS.filter((k) => k !== 'platform.console'), 'em.lti', 'dna.dacum_package', 'tna.review_per_employee', 'tna.catalog_fallback',
  // MoM putaran 2: berkas bukti + wawancara ukur dampak Improvement Needs
  'ina.evidence_file', 'ina.impact_interview',
]);
const AKUN = Object.freeze([
  // [email, nama, peran utama, peran tambahan]
  ['hr@uat.test', 'HR UAT', 'hr_admin', ['tenant_admin']],
  ['atasan@uat.test', 'Atasan UAT', 'supervisor', ['learner']],
  ['k1@uat.test', 'Karyawan Satu', 'learner', []],
  ['k2@uat.test', 'Karyawan Dua', 'learner', []],
]);
const TOOL = Object.freeze({ name: 'EliteMentor (simulasi)', loginUrl: '/em-sim/lti/login', launchUrl: '/em-sim/lti/launch' });

function cekDb(url) {
  const name = String(url || '').split('?')[0].split('/').pop();
  if (!/_(regresi|test)$/.test(name)) throw new Error('seed-uat-kosong hanya untuk DB berakhiran _regresi atau _test');
}

async function seedUatKosong(c, { slug = SLUG, env = process.env } = {}) {
  if (env.NODE_ENV === 'production') throw new Error('seed-uat-kosong dilarang di produksi');
  const { rows: [t] } = await c.query(
    `INSERT INTO tenants (slug, name) VALUES ($1, 'UAT Regresi') ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name RETURNING id`, [slug]);
  const { rows: [{ n }] } = await c.query('SELECT count(*)::int AS n FROM lna_job_roles WHERE tenant_id = $1', [t.id]);
  if (n) throw new Error(`tenant ${slug} sudah berisi data; regresi UAT butuh DB kosong`);
  const ids = {};
  for (const [email, name, role, extra] of AKUN) {
    const { rows: [u] } = await c.query(
      `INSERT INTO users (tenant_id, email, name, role, status) VALUES ($1, $2, $3, $4, 'active')
       ON CONFLICT (tenant_id, email) DO UPDATE SET name = EXCLUDED.name RETURNING id`, [t.id, email, name, role]);
    ids[email] = u.id;
    for (const r of extra) {
      await c.query(`INSERT INTO user_roles (tenant_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT (user_id, role) DO NOTHING`, [t.id, u.id, r]);
    }
  }
  await c.query(`INSERT INTO entitlements (tenant_id, product, source) SELECT $1, 'full_suite', 'seed'
                  WHERE NOT EXISTS (SELECT 1 FROM entitlements WHERE tenant_id = $1 AND product = 'full_suite')`, [t.id]);
  for (const key of FLAGS) {
    await c.query(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES ($1, $2, true)
                   ON CONFLICT (tenant_id, key) DO UPDATE SET enabled = true`, [t.id, key]);
  }
  // Proyek TNA draf "UAT L1", sama dengan staging (atasan menugaskan ke proyek draf)
  await c.query(`INSERT INTO lna_projects (tenant_id, name) SELECT $1, 'UAT L1'
                  WHERE NOT EXISTS (SELECT 1 FROM lna_projects WHERE tenant_id = $1 AND name = 'UAT L1')`, [t.id]);
  // Tool LTI kedua untuk simulator (client_id sendiri; client simulator tenant demo tidak dipakai ulang)
  const clientId = env.EM_SIM_UAT_CLIENT_ID || 'elitementor-sim-uat';
  const deploymentId = env.EM_SIM_UAT_DEPLOYMENT_ID || 'elgos-uat';
  const jwksUrl = env.EM_SIM_JWKS_URL || 'http://em-sim:4300/lti/keys';
  const { rows: [tool] } = await c.query(
    `INSERT INTO lti_tools (tenant_id, name, client_id, deployment_id, login_url, launch_url, redirect_uris, jwks_url, status)
     VALUES ($1, $2, $3, $4, $5, $6::varchar, ARRAY[$6::text], $7, 'active')
     ON CONFLICT (client_id) DO UPDATE SET jwks_url = EXCLUDED.jwks_url, status = 'active', updated_at = now()
     WHERE lti_tools.tenant_id = EXCLUDED.tenant_id
     RETURNING id`, [t.id, TOOL.name, clientId, deploymentId, TOOL.loginUrl, TOOL.launchUrl, jwksUrl]);
  if (!tool) throw new Error('seed-uat-kosong: client_id simulator UAT sudah dipakai tenant lain');
  return { tenantId: t.id, userIds: ids, toolId: tool.id, flags: FLAGS.length };
}

async function main(env = process.env) {
  cekDb(env.DATABASE_URL);
  const schema = env.DB_SCHEMA || 'ewi';
  if (!/^[a-z_][a-z0-9_]*$/.test(schema)) throw new Error('DB_SCHEMA tidak valid');
  const c = new Client({ connectionString: env.DATABASE_URL });
  await c.connect();
  try {
    await c.query(`SET search_path TO "${schema}"`);
    const r = await seedUatKosong(c, { env });
    console.log(`seed-uat-kosong: tenant ${SLUG}, ${Object.keys(r.userIds).length} akun, ${r.flags} flag, tool LTI ${r.toolId}`);
  } finally { await c.end(); }
}

if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });

module.exports = { seedUatKosong, FLAGS, AKUN, cekDb };
