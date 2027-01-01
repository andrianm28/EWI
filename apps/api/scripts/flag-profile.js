'use strict';
// RV-1.14: terapkan profil flag ke satu tenant, atau bandingkan isi database dengan profil. Spek:
// docs/designs/rv-1-14-profil-flag.md bagian 6. Profil ada di src/core/flags/profiles/.
//
//   node scripts/flag-profile.js bandingkan <profil> <slug-tenant> [--json]   # keluar 0 sesuai, 1 berbeda, 2 galat
//   node scripts/flag-profile.js terapkan <profil> <slug-tenant> --periksa    # uji tanpa menyimpan
//   node scripts/flag-profile.js terapkan <profil> <slug-tenant> --oleh "<nama operator>" --konfirmasi <slug-tenant>
//
// Kode keluar: 0 berhasil/sesuai, 1 bandingkan menemukan beda atau modul tanpa hak akses, 2 galat (argumen, koneksi, tenant).
// terapkan hanya mengubah flag; entitlement dan kill switch tidak diubah, jadi sesudahnya laporan hak akses dicetak.
//
// Memakai DATABASE_URL dan DB_SCHEMA yang sama dengan API. Di server hanya dijalankan thread infra (aturan 23).
require('dotenv').config();
const { PROFILES, loadProfile, compareProfile, applyProfile } = require('../src/core/flags/profiles');

const USAGE = `Pakai: node scripts/flag-profile.js bandingkan <profil> <slug-tenant> [--json]
       node scripts/flag-profile.js terapkan <profil> <slug-tenant> --periksa
       node scripts/flag-profile.js terapkan <profil> <slug-tenant> --oleh "<nama>" --konfirmasi <slug-tenant>
Profil: ${PROFILES.join(', ')}`;
const VALUE_OPTS = ['--oleh', '--konfirmasi'];
const BOOL_OPTS = ['--json', '--periksa'];

function parseArgs(argv) {
  const pos = []; const opt = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (VALUE_OPTS.includes(a)) {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} butuh nilai`);
      opt[a.slice(2)] = v; i += 1;
    } else if (BOOL_OPTS.includes(a)) opt[a.slice(2)] = true;
    else if (a.startsWith('--')) throw new Error(`Opsi tidak dikenal: ${a}\n${USAGE}`);
    else pos.push(a);
  }
  const [cmd, profil, slug] = pos;
  if (!['bandingkan', 'terapkan'].includes(cmd) || !profil || !slug || pos.length > 3) throw new Error(USAGE);
  loadProfile(profil); // profil tidak dikenal ditolak di sini, sebelum koneksi database
  const out = { cmd, profil, slug, json: Boolean(opt.json), periksa: Boolean(opt.periksa), oleh: opt.oleh || null, konfirmasi: opt.konfirmasi || null };
  if (cmd === 'terapkan' && !out.periksa) {
    if (!String(out.oleh || '').trim()) throw new Error('terapkan butuh --oleh "<nama operator>" (dicatat di audit), atau --periksa untuk uji');
    if (out.konfirmasi !== slug) throw new Error(`terapkan butuh --konfirmasi ${slug} supaya profil tidak salah diterapkan ke tenant lain`);
  }
  return out;
}

async function tenantBySlug(db, slug) {
  const t = (await db.query('SELECT id, slug, name FROM tenants WHERE slug = $1', [slug])).rows[0];
  if (!t) throw new Error(`Tenant ${slug} tidak ditemukan`);
  return t;
}

/** Flag yang menyimpan berkas unggahan: bukti tindakan perbaikan dan sertifikat karyawan. */
const BUTUH_FOLDER_UNGGAHAN = ['ina.evidence_file', 'dna.certifications'];

/** Laporan perbandingan profil vs database satu tenant (lihat compareProfile), ditambah slug dan peringatan env. */
async function bandingkan(db, { profil, slug, env = process.env }) {
  const profile = loadProfile(profil);
  const t = await tenantBySlug(db, slug);
  const tenantFlags = Object.fromEntries((await db.query('SELECT key, enabled FROM feature_flags WHERE tenant_id = $1', [t.id])).rows.map((r) => [r.key, r.enabled]));
  const killSwitches = Object.fromEntries((await db.query('SELECT key FROM feature_kill_switches WHERE active')).rows.map((r) => [r.key, true]));
  const products = (await db.query(
    'SELECT DISTINCT product FROM entitlements WHERE tenant_id = $1 AND starts_at <= now() AND (ends_at IS NULL OR ends_at > now())', [t.id],
  )).rows.map((r) => r.product);
  const report = compareProfile(profile, { tenantFlags, killSwitches, products });
  const peringatan = env.EWI_UPLOAD_DIR ? [] : BUTUH_FOLDER_UNGGAHAN.filter((k) => profile.flag[k].nilai)
    .map((k) => `${k} menyala di profil tetapi EWI_UPLOAD_DIR kosong di env ini`);
  return { slug: t.slug, ...report, peringatan };
}

async function terapkan(db, { profil, slug, periksa = false, oleh = null }) {
  const profile = loadProfile(profil);
  const t = await tenantBySlug(db, slug);
  return applyProfile(db, { tenantId: t.id, profile, dryRun: periksa, operator: oleh, via: 'scripts/flag-profile.js' });
}

const onOff = (v) => (v ? 'menyala' : 'mati');

function formatReport(r) {
  const lines = [`Profil ${r.profil} vs tenant ${r.slug}: ${r.sesuai ? 'SESUAI' : 'BERBEDA'}`];
  lines.push(`  ${r.rows.length} flag dibandingkan, ${r.beda.length} berbeda`);
  for (const x of r.beda) {
    lines.push(`  BEDA       ${x.key.padEnd(26)} profil ${onOff(x.profil)}, tenant ${onOff(x.tenant)}${x.killSwitch ? ', kill switch aktif' : ''}`);
  }
  for (const k of r.tanpaHakAkses) lines.push(`  HAK AKSES  ${k.padEnd(26)} menyala di profil, tetapi entitlement tenant tidak membuka modulnya`);
  for (const k of r.tidakDikenal) lines.push(`  LAMA       ${k.padEnd(26)} ada di database, tidak dikenal kode (hanya dilaporkan)`);
  for (const p of r.peringatan || []) lines.push(`  PERINGATAN ${p}`);
  return lines.join('\n');
}

async function main(argv = process.argv.slice(2), env = process.env) {
  const args = parseArgs(argv);
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL wajib di-set');
  const dbSchema = env.DB_SCHEMA || 'ewi';
  if (!/^[a-z_][a-z0-9_]*$/.test(dbSchema)) throw new Error('DB_SCHEMA tidak valid');
  const { withOnboardingClient } = require('../src/core/tenant/client');
  return withOnboardingClient({ databaseUrl: env.DATABASE_URL, dbSchema }, async (db) => {
    if (args.cmd === 'bandingkan') {
      const r = await bandingkan(db, { ...args, env });
      console.log(args.json ? JSON.stringify(r, null, 2) : formatReport(r));
      return r.sesuai ? 0 : 1;
    }
    const r = await terapkan(db, args);
    console.log(`${r.dryRun ? '[PERIKSA, tidak disimpan] ' : ''}Profil ${args.profil} ke tenant ${args.slug}: ${r.changes.length} flag diubah`);
    for (const c of r.changes) console.log(`  ${c.key.padEnd(26)} ${onOff(c.dari)} -> ${onOff(c.ke)}`);
    // Review diff: flag modul bisa menyala tanpa entitlement; beri tahu operator di sini, bukan hanya di bandingkan
    const cek = await bandingkan(db, { ...args, env });
    for (const k of cek.tanpaHakAkses) console.log(`  HAK AKSES  ${k} menyala, tetapi entitlement tenant tidak membuka modulnya`);
    for (const p of cek.peringatan) console.log(`  PERINGATAN ${p}`);
    return 0;
  });
}

if (require.main === module) {
  main().then((code) => { process.exitCode = code; }).catch((e) => { console.error(e.message); process.exitCode = 2; });
}

module.exports = { parseArgs, bandingkan, terapkan, formatReport, main };
