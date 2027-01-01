// RV-1.14: terapkan dan bandingkan profil flag di Postgres (spek docs/designs/rv-1-14-profil-flag.md bagian 6 dan 9).
// Jalan hanya bila DATABASE_URL di-set.
const { Client } = require('pg');
const { loadProfile } = require('../../src/core/flags/profiles');
const { bandingkan, terapkan } = require('../../scripts/flag-profile');

const run = process.env.DATABASE_URL ? describe : describe.skip;

run('profil flag (Postgres)', () => {
  let db; let pilot; let lain;
  const sfx = Date.now().toString(36);
  const rows = async (sql, p) => (await db.query(sql, p)).rows;
  const flagsOf = async (t) => Object.fromEntries((await rows('SELECT key, enabled FROM feature_flags WHERE tenant_id = $1', [t])).map((r) => [r.key, r.enabled]));
  const audits = (t) => rows(`SELECT meta FROM audit_logs WHERE tenant_id = $1 AND resource = 'tenant.flag_profile' ORDER BY id`, [t]);

  beforeAll(async () => {
    db = new Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    await db.query(`SET search_path TO "${process.env.DB_SCHEMA || 'ewi'}"`);
    [pilot] = await rows(`INSERT INTO tenants (slug, name) VALUES ($1, 'Pilot') RETURNING id, slug`, [`pilot-${sfx}`]);
    [lain] = await rows(`INSERT INTO tenants (slug, name) VALUES ($1, 'Lain') RETURNING id, slug`, [`lain-${sfx}`]);
    // Keadaan pilot seperti staging: banyak flag menyala, termasuk yang wajib mati, ditambah kunci lama
    for (const [t, key] of [[pilot.id, 'voice.realtime'], [pilot.id, 'ina.ai_verification'], [pilot.id, 'module.tna'], [pilot.id, 'assistant'], [pilot.id, 'flag.lama'], [lain.id, 'assistant']]) {
      await db.query('INSERT INTO feature_flags (tenant_id, key, enabled) VALUES ($1, $2, true)', [t, key]);
    }
    await db.query(`INSERT INTO entitlements (tenant_id, product, source) VALUES ($1, 'dna', 'uji'), ($1, 'tna', 'uji')`, [pilot.id]);
  });

  afterAll(async () => {
    await db.query('BEGIN');
    await db.query("SET LOCAL ewi.audit_maintenance = 'on'");
    await db.query('DELETE FROM tenants WHERE id = ANY($1)', [[pilot.id, lain.id]]);
    await db.query('COMMIT');
    await db.end();
  });

  it('bandingkan sebelum diterapkan: beda dilaporkan, kunci lama dicatat', async () => {
    const r = await bandingkan(db, { profil: 'tahap-ukur', slug: pilot.slug });
    expect(r.sesuai).toBe(false);
    expect(r.beda.map((x) => x.key)).toEqual(expect.arrayContaining(['voice.realtime', 'ina.ai_verification', 'assistant', 'dashboard.main']));
    expect(r.tidakDikenal).toEqual(['flag.lama']);
  });

  it('bandingkan: memberi peringatan bila folder unggahan belum diatur, untuk setiap flag yang membutuhkannya', async () => {
    const peringatan = async (profil, env) => (await bandingkan(db, { profil, slug: pilot.slug, env })).peringatan;
    expect(await peringatan('uji-ulang', {})).toEqual([
      'ina.evidence_file menyala di profil tetapi EWI_UPLOAD_DIR kosong di env ini',
      'dna.certifications menyala di profil tetapi EWI_UPLOAD_DIR kosong di env ini',
    ]);
    expect(await peringatan('uji-ulang', { EWI_UPLOAD_DIR: '/data/uploads' })).toEqual([]);
    expect(await peringatan('tahap-ukur', {})).toEqual([]);
  });

  it('--periksa tidak menyimpan apa pun', async () => {
    const before = await flagsOf(pilot.id);
    const r = await terapkan(db, { profil: 'tahap-ukur', slug: pilot.slug, periksa: true });
    expect(r.dryRun).toBe(true);
    expect(r.changes.length).toBeGreaterThan(0);
    expect(await flagsOf(pilot.id)).toEqual(before);
    expect(await audits(pilot.id)).toEqual([]);
  });

  it('terapkan: tenant sama dengan profil, audit sekali, aman diulang, tenant lain tidak tersentuh', async () => {
    const r = await terapkan(db, { profil: 'tahap-ukur', slug: pilot.slug, oleh: 'Operator Uji', konfirmasi: pilot.slug });
    expect(r.changes).toEqual(expect.arrayContaining([
      { key: 'voice.realtime', dari: true, ke: false }, { key: 'dashboard.main', dari: false, ke: true },
    ]));
    const flags = await flagsOf(pilot.id);
    const ukur = loadProfile('tahap-ukur');
    for (const [k, v] of Object.entries(ukur.flag)) expect(flags[k] === true).toBe(v.nilai);
    // baris kosong untuk flag yang mati di profil tidak ditulis
    expect('lang.en' in flags).toBe(false);
    const [a] = await audits(pilot.id);
    expect(a.meta).toMatchObject({ profil: 'tahap-ukur', operator: 'Operator Uji', via: 'scripts/flag-profile.js' });
    expect(a.meta.changes).toHaveLength(r.changes.length);

    const ulang = await terapkan(db, { profil: 'tahap-ukur', slug: pilot.slug, oleh: 'Operator Uji', konfirmasi: pilot.slug });
    expect(ulang.changes).toEqual([]);
    expect(await audits(pilot.id)).toHaveLength(1);
    expect(await flagsOf(lain.id)).toEqual({ assistant: true });
  });

  it('bandingkan sesudah diterapkan: sesuai; kill switch global membuat beda', async () => {
    expect((await bandingkan(db, { profil: 'tahap-ukur', slug: pilot.slug })).sesuai).toBe(true);
    await db.query(`INSERT INTO feature_kill_switches (key, active, reason) VALUES ('tna.interview_summary', true, 'uji rv-1.14')
                    ON CONFLICT (key) DO UPDATE SET active = true`);
    try {
      const r = await bandingkan(db, { profil: 'tahap-ukur', slug: pilot.slug });
      expect(r.beda.map((x) => x.key)).toEqual(['tna.interview_summary']);
    } finally {
      await db.query(`DELETE FROM feature_kill_switches WHERE key = 'tna.interview_summary' AND reason = 'uji rv-1.14'`);
    }
  });

  it('profil uji ulang pada tenant tanpa full_suite: modul li, ld, dan ina tanpa hak akses', async () => {
    await terapkan(db, { profil: 'uji-ulang', slug: pilot.slug, oleh: 'Operator Uji', konfirmasi: pilot.slug });
    const r = await bandingkan(db, { profil: 'uji-ulang', slug: pilot.slug });
    expect(r.beda).toEqual([]);
    expect(r.tanpaHakAkses).toEqual(['module.ina', 'module.ld', 'module.li']);
    expect(r.sesuai).toBe(false);
  });

  it('tenant tidak dikenal ditolak', async () => {
    await expect(bandingkan(db, { profil: 'tahap-ukur', slug: `tidak-ada-${sfx}` })).rejects.toThrow('Tenant tidak-ada');
  });
});
