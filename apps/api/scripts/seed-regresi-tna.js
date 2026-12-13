'use strict';
// Data acuan TNA (UJI-TNA-09) untuk suite regresi gerbang: tenant terpisah "acuan" berisi matriks DACUM kecil, skor
// learner, dan kinerja dari apps/api/tests/fixtures/tna-acuan/acuan-v1.js, dimuat lewat jenis impor yang sama dengan HR
// (kamus DACUM, hasil DNA, kinerja). Tenant terpisah supaya angka papan gap bisa dicocokkan persis dengan nilai harapan
// hitung tangan (docs/designs/uji-tna-brd.md bagian 3) tanpa tercampur data demo.
//
// Dipanggil tests/regresi/jalankan.sh setelah seed:dev. Hanya stack regresi/dev: menolak NODE_ENV=production.
// Akun: hr@acuan.test, spv-a@acuan.test, spv-b@acuan.test, l1-01..06@acuan.test (masuk lewat link email).
require('dotenv').config();
const { Client } = require('pg');
const { DEMO_FLAGS } = require('./demo-flags');
const { getKind } = require('../src/modules/imports/kinds');
const { validateRows, commitRows } = require('../src/modules/imports/engine');
const {
  JOB_ROLE, PERIOD, PERIOD_LAMA, KOMPETENSI, KARYAWAN, ASESMEN, KINERJA, KINERJA_LAMA, HARAPAN,
} = require('../tests/fixtures/tna-acuan/acuan-v1');

const SLUG = 'acuan';

/** Nama DB wajib berakhiran _regresi atau _test (stack regresi dan jest). */
function assertDbSementara(url) {
  let name = '';
  try { name = decodeURIComponent(new URL(url).pathname.replace(/^\//, '')); } catch { name = ''; }
  if (!/_(regresi|test)$/.test(name)) throw new Error('seed-regresi-tna hanya untuk DB berakhiran _regresi atau _test');
}
const email = (key) => `${key.toLowerCase()}@${SLUG}.test`;

async function importRows({ stores, tenantId, user }, kindKey, rows, options = {}) {
  const kind = getKind(kindKey);
  const ctx = { stores, tenantId, options };
  const { accepted, rejected } = await validateRows(kind, rows, ctx);
  if (rejected.length) throw new Error(`impor ${kindKey} menolak ${rejected.length} baris: ${rejected.map((r) => r.reason).join('; ')}`);
  return commitRows(kind, accepted, { ...ctx, batchId: null, user });
}

/**
 * Isi tenant acuan lewat klien pg `c` (search_path sudah di schema ELGOS). Aman diulang: tenant lama dihapus dulu.
 * Tidak atomik (impor memakai koneksi store sendiri); bila gagal di tengah, jalankan ulang.
 */
async function seedRegresiTna(c, { stores, env = process.env } = {}) {
  if (env.NODE_ENV === 'production') throw new Error('seed-regresi-tna dilarang di produksi');
  // Staging berjalan dengan NODE_ENV=development, jadi NODE_ENV saja tidak cukup: seed ini menghapus tenant "acuan" dan
  // mematikan sementara trigger audit, maka hanya boleh di DB sementara (sama dengan pengaman jalankan.sh / QA malam).
  assertDbSementara(env.DATABASE_URL);
  await c.query('BEGIN');
  await c.query("SET LOCAL ewi.audit_maintenance = 'on'");
  await c.query('DELETE FROM tenants WHERE slug = $1', [SLUG]);
  await c.query('COMMIT');
  const { rows: [t] } = await c.query(`INSERT INTO tenants (slug, name) VALUES ($1, 'Acuan TNA (regresi)') RETURNING id`, [SLUG]);
  await c.query(`INSERT INTO entitlements (tenant_id, product, source) VALUES ($1, 'full_suite', 'seed')`, [t.id]);
  // B5b: gap per tahap belum ada di DEMO_FLAGS (bawaan mati); tenant acuan menyalakannya agar kasus TNA-05/06 teruji.
  for (const key of new Set([...DEMO_FLAGS, 'tna.stage_lag'])) await c.query('INSERT INTO feature_flags (tenant_id, key, enabled) VALUES ($1, $2, true)', [t.id, key]);
  const { rows: [jr] } = await c.query('INSERT INTO lna_job_roles (tenant_id, name) VALUES ($1, $2) RETURNING id', [t.id, JOB_ROLE]);

  const addUser = async (key, name, role, { sup = null, jobRoleId = null } = {}) => (await c.query(
    `INSERT INTO users (tenant_id, email, name, employee_id, role, status, supervisor_id, job_role_id)
     VALUES ($1, $2, $3, $4, $5, 'active', $6, $7) RETURNING id`, [t.id, email(key), name, key, role, sup, jobRoleId])).rows[0].id;
  const hrId = await addUser('HR', 'HR Acuan', 'hr_admin');
  const spv = { 'SPV-A': await addUser('SPV-A', 'Atasan A', 'supervisor'), 'SPV-B': await addUser('SPV-B', 'Atasan B', 'supervisor') };
  for (const k of KARYAWAN) await addUser(k.id, k.id, 'learner', { sup: spv[k.atasan], jobRoleId: jr.id });

  const ctx = { stores, tenantId: t.id, user: { id: hrId, role: 'hr_admin' } };
  await importRows(ctx, 'dna_competencies', KOMPETENSI.map((k) => ({
    jobRole: JOB_ROLE, kind: 'jabatan', name: k.nama, requiredScore: k.skorMinimal, importance: k.kepentingan, source: 'dacum', code: k.kode, stage: k.tahap,
  })));
  const comps = await stores.dna.listCompetencies(t.id);
  for (const k of KOMPETENSI.filter((x) => x.disahkan)) {
    await stores.dna.approveCompetency(t.id, comps.find((x) => x.code === k.kode).id, hrId);
  }
  const nama = Object.fromEntries(KOMPETENSI.map((k) => [k.kode, k.nama]));
  await importRows(ctx, 'dna_results', ASESMEN.map(([employeeId, kode, score, assessedAt]) => ({ employeeId, competency: nama[kode], score, assessedAt })));
  // Katalog hanya untuk HARAPAN.katalogKode: sisa kompetensi bergap = Curriculum Mismatch (B5b S4)
  await importRows(ctx, 'catalog_courses', HARAPAN.katalogKode.map((kode, i) => ({ courseRef: `ACU-${i + 1}`, title: `Materi ${kode}`, competencies: nama[kode] })));
  const perf = (list) => list.map(([employeeId, metricType, name, valueType, target, actual, direction, unit]) => ({ employeeId, metricType, name, valueType, target, actual, direction, unit }));
  await importRows(ctx, 'tna_performance', perf(KINERJA_LAMA), { period: PERIOD_LAMA });
  await importRows(ctx, 'tna_performance', perf(KINERJA), { period: PERIOD });
  return { tenantId: t.id };
}

async function main(env = process.env) {
  if (env.NODE_ENV === 'production') throw new Error('seed-regresi-tna dilarang di produksi');
  const { loadConfig } = require('../src/config/env');
  const { createDb } = require('../src/db');
  const { createStores } = require('../src/db/stores');
  const config = loadConfig(env);
  const db = createDb(config);
  const stores = createStores(db, { encryption: config.encryption });
  const c = new Client({ connectionString: env.DATABASE_URL });
  await c.connect();
  try {
    await c.query(`SET search_path TO "${config.dbSchema}"`);
    await seedRegresiTna(c, { stores, env });
    console.log(`seed acuan TNA selesai: tenant ${SLUG}, ${email('HR')}, ${email('SPV-A')}, ${email('SPV-B')}, ${KARYAWAN.length} learner`);
  } finally {
    await c.end();
    await db.close();
  }
}

if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });

module.exports = { seedRegresiTna, assertDbSementara, SLUG };
