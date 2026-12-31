'use strict';
// RV-1.14: profil flag (spek docs/designs/rv-1-14-profil-flag.md). Satu profil = nilai, alasan, dan pemilik untuk SETIAP
// flag di FLAGS, sehingga nilai flag tiap lingkungan tertulis di repo dan bisa dibandingkan dengan database.
const fs = require('fs');
const path = require('path');
const { FLAGS } = require('./index');
const { submodulesFor } = require('../entitlement');

const DIR = path.join(__dirname, 'profiles');
const PROFILES = Object.freeze(['tahap-ukur', 'uji-ulang']);
const KNOWN = Object.freeze(Object.values(FLAGS));

// Menyala di profil mana pun ditolak (I-01/SPK-5: "Verifikasi AI" bukan AI; LEG-11/P0-2: syarat DPIA suara belum selesai).
const WAJIB_MATI = Object.freeze(['ina.ai_verification', 'voice.realtime']);

// Prasyarat MINIMAL dari komentar FLAGS dan router yang memasang fiturnya (spek bagian 5), bukan daftar lengkap.
const PRASYARAT_KHUSUS = Object.freeze({
  'promotion.recommendation': ['module.dna'], // router /dna/career (modules/dna/index.js)
  'dna.dacum_package': ['dna.development'],
  'dna.interview': ['dna.development'],
  'dna.pareto': ['dna.development'],
  'dna.dacum_agent': ['dna.dacum_package'],
  'tna.review_per_employee': ['tna.review_workspace'],
  'ina.dashboard': ['module.ina'],
  'ina.ai_verification': ['ina.dashboard'],
  'ina.workflow': ['ina.dashboard'],
  'ina.impact_interview': ['ina.workflow'],
  'ina.evidence_file': ['ina.workflow'],
  'cca.interview': ['module.cca'],
  'lim.reinterview': ['module.lim'],
  'em.module_start': ['em.lti'],
  'tna.new_module_options': ['tna.catalog_fallback', 'module.li'],
  'dashboard.people_first': ['dashboard.main'],
  'em.gap_mentor': ['em.module_start'],
});

/** Prasyarat flag: flag dna.* / tna.* butuh modulnya, ditambah daftar khusus. */
function prasyarat(key) {
  const out = [];
  const prefix = key.split('.')[0];
  if (prefix === 'dna' || prefix === 'tna') out.push(`module.${prefix}`);
  return [...out, ...(PRASYARAT_KHUSUS[key] || [])];
}

function readJson(name) {
  return JSON.parse(fs.readFileSync(path.join(DIR, `${name}.json`), 'utf8'));
}

/** Profil siap pakai: profil turunan digabung dengan induknya (flag yang disebut turunan menimpa induk). */
function loadProfile(name) {
  if (!PROFILES.includes(name)) throw new Error(`Profil flag tidak dikenal: ${name}. Pilihan: ${PROFILES.join(', ')}`);
  const raw = readJson(name);
  if (!raw.turunan) return { nama: raw.nama, keterangan: raw.keterangan, flag: { ...raw.flag } };
  const parent = loadProfile(raw.turunan);
  return { nama: raw.nama, turunan: raw.turunan, keterangan: raw.keterangan, flag: { ...parent.flag, ...raw.flag } };
}

/** Daftar galat (kosong = sah) untuk profil yang sudah diturunkan. */
function validateProfile(profile) {
  const errors = [];
  const flag = (profile && profile.flag) || {};
  for (const k of Object.keys(flag)) if (!KNOWN.includes(k)) errors.push(`flag tidak dikenal: ${k}`);
  for (const k of KNOWN) if (!(k in flag)) errors.push(`flag tidak tercantum: ${k}`);
  const on = (k) => Boolean(flag[k] && flag[k].nilai === true);
  for (const [k, v] of Object.entries(flag)) {
    if (!KNOWN.includes(k)) continue;
    if (typeof (v && v.nilai) !== 'boolean') errors.push(`nilai ${k} harus true atau false`);
    if (!String((v && v.alasan) || '').trim()) errors.push(`alasan ${k} kosong`);
    if (!String((v && v.pemilik) || '').trim()) errors.push(`pemilik ${k} kosong`);
    if (!on(k)) continue;
    if (WAJIB_MATI.includes(k)) errors.push(`${k} wajib mati di setiap profil`);
    for (const p of prasyarat(k)) if (!on(p)) errors.push(`${k} butuh ${p} menyala`);
  }
  return errors;
}

/**
 * Bandingkan profil dengan isi database satu tenant.
 * tenantFlags: { key: boolean } dari feature_flags (baris kosong = mati); killSwitches: { key: true } yang aktif;
 * products: produk entitlement aktif tenant.
 */
function compareProfile(profile, { tenantFlags = {}, killSwitches = {}, products = [] } = {}) {
  const rows = [...KNOWN].sort().map((key) => {
    const profil = profile.flag[key].nilai === true;
    const tenant = tenantFlags[key] === true;
    const killSwitch = killSwitches[key] === true;
    const efektif = tenant && !killSwitch;
    return { key, profil, tenant, killSwitch, efektif, sama: efektif === profil };
  });
  const open = submodulesFor(products);
  const tanpaHakAkses = rows
    .filter((r) => r.profil && r.key.startsWith('module.') && !open.includes(r.key.slice('module.'.length)))
    .map((r) => r.key);
  const beda = rows.filter((r) => !r.sama);
  const tidakDikenal = Object.keys(tenantFlags).filter((k) => !KNOWN.includes(k)).sort();
  // Kunci tak dikenal hanya dilaporkan (sisa flag lama); tidak membuat tenant dianggap berbeda dari profil
  return { profil: profile.nama, rows, beda, tidakDikenal, tanpaHakAkses, sesuai: !beda.length && !tanpaHakAkses.length };
}

/**
 * Terapkan profil ke satu tenant dalam satu transaksi (spek bagian 6).
 * db: pg.Client (search_path sudah diset). Hanya flag yang nilai tenantnya (baris kosong = mati) berbeda yang ditulis;
 * kill switch dan entitlement tidak diubah. Mengembalikan { changes: [{ key, dari, ke }], dryRun }.
 */
async function applyProfile(db, { tenantId, profile, dryRun = false, operator = null, via = 'scripts/flag-profile.js' }) {
  const errors = validateProfile(profile);
  if (errors.length) throw new Error(`Profil ${profile.nama} tidak sah: ${errors.join('; ')}`);
  await db.query('BEGIN');
  try {
    // Mengunci baris tenant: dua penerapan profil tidak tumpang tindih. Saklar konsol Admin Platform (setTenantFlag) tidak
    // mengambil kunci ini; penerapan profil dijalankan thread infra di jendela tanpa perubahan konsol (spek bagian 6).
    const t = (await db.query('SELECT id FROM tenants WHERE id = $1 FOR UPDATE', [tenantId])).rows[0];
    if (!t) throw new Error('Tenant tidak ditemukan');
    const current = Object.fromEntries((await db.query('SELECT key, enabled FROM feature_flags WHERE tenant_id = $1', [tenantId]))
      .rows.map((r) => [r.key, r.enabled === true]));
    const changes = [];
    for (const key of [...KNOWN].sort()) {
      const ke = profile.flag[key].nilai === true;
      const dari = current[key] === true;
      if (dari === ke) continue;
      await db.query(
        `INSERT INTO feature_flags (tenant_id, key, enabled, updated_at) VALUES ($1, $2, $3, now())
         ON CONFLICT (tenant_id, key) DO UPDATE SET enabled = EXCLUDED.enabled, updated_by = NULL, updated_at = now()`,
        [tenantId, key, ke]);
      changes.push({ key, dari, ke });
    }
    if (changes.length) {
      // user_id kosong: dijalankan operator lewat skrip, bukan lewat API (sama dengan onboarding tenant)
      await db.query(
        `INSERT INTO audit_logs (tenant_id, user_id, action, resource, meta) VALUES ($1, NULL, 'update', 'tenant.flag_profile', $2::jsonb)`,
        [tenantId, JSON.stringify({ profil: profile.nama, operator, via, changes })]);
    }
    await db.query(dryRun ? 'ROLLBACK' : 'COMMIT');
    return { changes, dryRun };
  } catch (e) {
    await db.query('ROLLBACK').catch(() => {});
    throw e;
  }
}

module.exports = { PROFILES, WAJIB_MATI, loadProfile, validateProfile, compareProfile, applyProfile, prasyarat };
