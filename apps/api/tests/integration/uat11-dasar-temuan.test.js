// UAT 11 (MoM 23 Des): kesimpulan, rujukan model kompetensi, alasan keyakinan, dan batas keyakinan di hasil wawancara,
// diuji di Postgres. Spek: docs/designs/uat11-kesimpulan-rujukan-keyakinan.md
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { createStubProvider } = require('../../src/ai/stub-provider');
const { makeConfig, sessionSigner } = require('../helpers');

const run = process.env.DATABASE_URL ? describe : describe.skip;
const USAGE = [{ operation: 'analyze_tna', provider: 'stub', model: 'stub', inputTokens: 0, outputTokens: 0, latencyMs: 0 }];

run('UAT 11 dasar temuan AI (Postgres)', () => {
  let db; let stores; let tokens; let config; let tenant; let projectId; let compId;
  const u = {}; const tok = {};
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });
  const q = (sql, replacements = {}) => db.query(sql, { replacements, type: 'SELECT' });
  const flag = (key, enabled) => db.query(
    `INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, :key, :enabled)
     ON CONFLICT (tenant_id, key) DO UPDATE SET enabled = EXCLUDED.enabled`, { replacements: { t: tenant.id, key, enabled } },
  );
  const setting = (tna) => db.query('UPDATE tenants SET settings = CAST(:s AS jsonb) WHERE id = :t',
    { replacements: { t: tenant.id, s: JSON.stringify({ tna }) } });
  const seenBasis = [];
  /** Stub yang mencatat opsi basis; `disagree` = penilaian kedua kosong (keyakinan dibagi dua). */
  function ai({ disagree = false } = {}) {
    const base = createStubProvider();
    return {
      ...base,
      async analyzeTna(args) {
        seenBasis.push(Boolean(args.basis));
        if (disagree && args.pass === 2) return { findings: [], usage: USAGE };
        return base.analyzeTna(args);
      },
    };
  }

  async function addUser(key, role) {
    const [[row]] = await db.query(
      `INSERT INTO users (tenant_id, email, name, employee_id, role, status) VALUES (:t, :email, :name, :emp, :role, 'active') RETURNING id`,
      { replacements: { t: tenant.id, email: `${key}@uat11.test`, name: key, emp: `U11-${key}`, role } },
    );
    u[key] = row.id;
    tok[key] = await tokens.sign({ id: row.id, tenantId: tenant.id, role, email: `${key}@uat11.test` });
  }
  /** Sesi gap kompetensi "Root Cause Analysis" yang sudah dijawab (stub: satu temuan training + satu non-training). */
  async function openSession(who) {
    const s = await stores.interviews.create(tenant.id, { projectId, submodule: 'tna', intervieweeId: u[who], triggerRecordIds: [] });
    await db.query(`UPDATE lna_interview_sessions SET focus_kind = 'competency', focus_label = 'Root Cause Analysis', focus_competency_id = :c,
                           status = 'in_progress', consent_at = now(), consent_version = 'tna-v1.1', started_at = now() WHERE id = :id`, { replacements: { id: s.id, c: compId } });
    await stores.interviews.addTurn(tenant.id, s.id, 'ai', 'Bagaimana Anda menganalisis insiden?');
    await stores.interviews.addTurn(tenant.id, s.id, 'human', 'Saya belum paham root cause analysis, dan tools tiket lambat.');
    return s.id;
  }
  const summary = (app, sid, who) => request(app).post(`/api/tna/sessions/${sid}/summary`).set(as(who));
  const confirm = (app, sid, who) => request(app).post(`/api/tna/sessions/${sid}/summary/confirm`).set(as(who)).send({});
  const queue = async (app, sid) => (await request(app).get('/api/tna/review').set(as('hr'))).body.data.filter((f) => f.sessionId === sid);
  async function analysed(app, who) {
    const sid = await openSession(who);
    await summary(app, sid, who).expect(201);
    await confirm(app, sid, who).expect(202);
    await app.locals.analysis.drain();
    return sid;
  }

  beforeAll(async () => {
    config = makeConfig();
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    stores = createStores(db, { encryption: config.encryption });
    tokens = sessionSigner(config, stores.authSessions);
    const [[t]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'UAT11 uji') RETURNING id`, { replacements: { slug: `uat11-${Date.now()}` } });
    tenant = t;
    await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')`, { replacements: { t: t.id } });
    for (const k of ['module.tna', 'tna.interview_summary', 'tna.review_workspace']) await flag(k, true);
    await addUser('hr', 'hr_admin');
    for (const k of ['ani', 'beni', 'cici', 'dedi', 'eka', 'fani', 'gita', 'hadi']) await addUser(k, 'learner');
    const [[p]] = await db.query(`INSERT INTO lna_projects (tenant_id, name) VALUES (:t, 'UAT11') RETURNING id`, { replacements: { t: t.id } });
    projectId = p.id;
    const [[c]] = await db.query(`INSERT INTO lna_competencies (tenant_id, kind, name, indicators) VALUES (:t, 'core', 'Root Cause Analysis', CAST(:ind AS jsonb)) RETURNING id`,
      { replacements: { t: t.id, ind: JSON.stringify(['Memakai metode Five Whys']) } });
    compId = c.id;
    // Kompetensi inti tanpa jabatan ikut konteks wawancara karyawan yang punya jabatan
    const [[jr]] = await db.query(`INSERT INTO lna_job_roles (tenant_id, name) VALUES (:t, 'SD L1') RETURNING id`, { replacements: { t: t.id } });
    await db.query('UPDATE users SET job_role_id = :jr WHERE tenant_id = :t', { replacements: { t: t.id, jr: jr.id } });
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id = :id', { replacements: { id: tenant.id }, transaction });
    });
    await db.close();
  });

  it('flag mati: model tidak diminta dasar temuan, respons tanpa isian baru', async () => {
    seenBasis.length = 0;
    const app = createApp({ config, stores, ai: ai() });
    const sid = await openSession('ani');
    const made = await summary(app, sid, 'ani').expect(201);
    expect(made.body.data.findings.every((f) => !('basis' in f))).toBe(true);
    await confirm(app, sid, 'ani').expect(202);
    await app.locals.analysis.drain();
    expect(seenBasis).toEqual([false, false]);
    const items = await queue(app, sid);
    expect(items.length).toBeGreaterThan(0);
    for (const f of items) for (const k of ['basis', 'belowConfidenceMin', 'conclusion', 'references', 'confidenceReason']) expect(f).not.toHaveProperty(k);
  });

  it('flag menyala: karyawan dan HR melihat kesimpulan, rujukan, alasan; kolom teks terenkripsi', async () => {
    await flag('tna.finding_basis', true);
    seenBasis.length = 0;
    const app = createApp({ config, stores, ai: ai() });
    const sid = await openSession('beni');
    const made = await summary(app, sid, 'beni').expect(201);
    const training = made.body.data.findings.find((f) => f.category === 'training');
    expect(training.basis).toEqual({
      conclusion: 'Perlu pelatihan Root Cause Analysis',
      references: [{ competencyId: compId, name: 'Root Cause Analysis', indicator: null }],
      noModelBasis: false,
      confidenceReason: expect.any(String),
      combinedNote: null,
    });
    await confirm(app, sid, 'beni').expect(202);
    await app.locals.analysis.drain();
    expect(seenBasis).toEqual([true, true]);

    const items = await queue(app, sid);
    const hrTraining = items.find((f) => f.category === 'training');
    expect(hrTraining.basis).toMatchObject({ conclusion: 'Perlu pelatihan Root Cause Analysis', references: training.basis.references, combinedNote: null });
    expect(hrTraining.basis.confidenceReason).toEqual(expect.any(String));
    expect(hrTraining).toMatchObject({ confidenceMin: 0.8, belowConfidenceMin: true });
    const nonTraining = items.find((f) => f.category === 'non_training');
    expect(nonTraining.basis).toMatchObject({ references: [], noModelBasis: false });

    const [row] = await q(`SELECT conclusion, confidence_reason AS reason, source_refs AS refs FROM lna_findings WHERE id = :id`, { id: hrTraining.id });
    expect(row.conclusion).not.toContain('Root Cause');
    expect(row.reason).not.toBe(hrTraining.basis.confidenceReason);
    expect(row.refs).toEqual(training.basis.references);
  });

  it('batas keyakinan dari setting tenant; 0 mematikan tanda', async () => {
    const app = createApp({ config, stores, ai: ai() });
    const sid = await analysed(app, 'cici');
    await setting({ confidenceMin: 0.1 });
    expect((await queue(app, sid)).every((f) => f.belowConfidenceMin === false && f.confidenceMin === 0.1)).toBe(true);
    await setting({ confidenceMin: 0 });
    expect((await queue(app, sid)).every((f) => f.belowConfidenceMin === false)).toBe(true);
    await setting({ confidenceMin: 'salah' });
    expect((await queue(app, sid)).every((f) => f.belowConfidenceMin === true && f.confidenceMin === 0.8)).toBe(true);
    await setting({});
  });

  it('dua penilaian tidak sepakat menambah kalimat gabungan', async () => {
    const app = createApp({ config, stores, ai: ai({ disagree: true }) });
    const sid = await analysed(app, 'dedi');
    const items = await queue(app, sid);
    expect(items.every((f) => f.basis.combinedNote === 'Dua penilaian AI berbeda, jadi keyakinan dibagi dua.')).toBe(true);
    // "Ubah" tanpa mengganti kategori mempertahankan kesimpulan; mengganti kategori mengosongkannya
    const [t, n] = ['training', 'non_training'].map((c) => items.find((f) => f.category === c));
    const kept = await request(app).post(`/api/tna/findings/${t.id}/review`).set(as('hr')).send({ decision: 'edit', title: 'Judul baru' }).expect(200);
    expect(kept.body.data.basis.conclusion).toBe(t.basis.conclusion);
    const moved = await request(app).post(`/api/tna/findings/${n.id}/review`).set(as('hr')).send({ decision: 'edit', category: 'training' }).expect(200);
    expect(moved.body.data.basis.conclusion).toBeNull();
  });

  it('ringkasan dibuat saat flag mati, job saat flag menyala: isian ikut penilaian pertama (kosong)', async () => {
    await flag('tna.finding_basis', false);
    const app = createApp({ config, stores, ai: ai() });
    const sid = await openSession('eka');
    await summary(app, sid, 'eka').expect(201);
    await flag('tna.finding_basis', true);
    await confirm(app, sid, 'eka').expect(202);
    await app.locals.analysis.drain();
    const training = (await queue(app, sid)).find((f) => f.category === 'training');
    expect(training.basis).toMatchObject({ conclusion: null, references: [], noModelBasis: true, confidenceReason: null });
  });

  it('di bawah batas: HR meminta wawancara ulang untuk gap yang sama; temuan ditahan; batas tiga wawancara berlaku', async () => {
    const app = createApp({ config, stores, ai: ai() });
    const sid = await analysed(app, 'gita');
    const [f] = await queue(app, sid);
    expect(f.reinterview).toEqual({ runsLeft: 2, limit: 3 });
    const res = await request(app).post(`/api/tna/findings/${f.id}/reinterview`).set(as('hr')).expect(201);
    expect(res.body.data.finding).toMatchObject({ id: f.id, held: true, reviewStatus: 'draft', holdNote: 'Wawancara ulang diminta' });
    const [s2] = await q(`SELECT interviewee_id AS who, status, focus_kind AS kind, focus_competency_id AS comp, assigned_by AS by
                            FROM lna_interview_sessions WHERE id = :id`, { id: res.body.data.sessionId });
    expect(s2).toEqual({ who: u.gita, status: 'scheduled', kind: 'competency', comp: compId, by: u.hr });
    // sesi terbuka: permintaan kedua ditolak, tidak membuat sesi ganda
    const again = await request(app).post(`/api/tna/findings/${f.id}/reinterview`).set(as('hr')).expect(409);
    expect(again.body.error.code).toBe('OPEN_SESSION');

    // batas habis: tidak bisa diulang lagi, HR memutuskan sendiri
    await db.query('UPDATE lna_interview_sessions SET restart_count = 2 WHERE id = :id', { replacements: { id: sid } });
    await db.query("UPDATE lna_interview_sessions SET status = 'abandoned' WHERE id = :id", { replacements: { id: res.body.data.sessionId } });
    // temuan yang ditahan tidak menawarkan wawancara ulang lagi; dilepas di sini untuk memeriksa sisa batas
    expect((await queue(app, sid)).find((x) => x.id === f.id)).not.toHaveProperty('reinterview');
    await db.query('UPDATE lna_findings SET review_hold_at = NULL WHERE id = :id', { replacements: { id: f.id } });
    expect((await queue(app, sid)).find((x) => x.id === f.id).reinterview).toEqual({ runsLeft: 0, limit: 3 });
    const full = await request(app).post(`/api/tna/findings/${f.id}/reinterview`).set(as('hr')).expect(409);
    expect(full.body.error.code).toBe('INTERVIEW_LIMIT');
    expect(full.body.error.message).toMatch(/setujui, ubah, atau tolak/);
    // tetap bisa diterima setelah diperiksa
    await request(app).post(`/api/tna/findings/${f.id}/review`).set(as('hr')).send({ decision: 'approve' }).expect(200);
  });

  it('wawancara ulang hanya untuk temuan draf di bawah batas, dengan flag menyala', async () => {
    const app = createApp({ config, stores, ai: ai() });
    const sid = await analysed(app, 'hadi');
    const [f] = await queue(app, sid);
    await setting({ confidenceMin: 0.1 });
    expect((await queue(app, sid))[0]).not.toHaveProperty('reinterview');
    expect((await request(app).post(`/api/tna/findings/${f.id}/reinterview`).set(as('hr')).expect(409)).body.error.code).toBe('ABOVE_CONFIDENCE_MIN');
    await setting({});
    await flag('tna.finding_basis', false);
    expect((await request(app).post(`/api/tna/findings/${f.id}/reinterview`).set(as('hr')).expect(403)).body.error.code).toBe('FEATURE_DISABLED');
    await flag('tna.finding_basis', true);
    expect((await request(app).post(`/api/tna/findings/${f.id}/reinterview`).set(as('hadi')).expect(403)).status).toBe(403);
  });

  it('tinjauan per gap tanpa alasan keyakinan; ubah kategori mengosongkan kesimpulan', async () => {
    const app = createApp({ config, stores, ai: ai() });
    const sid = await analysed(app, 'fani');
    const gap = await request(app).get(`/api/tna/review?kind=competency&competencyId=${compId}&status=all`).set(as('hr')).expect(200);
    const mine = gap.body.data.filter((f) => f.sessionId === sid);
    expect(mine.length).toBeGreaterThan(0);
    for (const f of mine) {
      expect(f.basis.confidenceReason).toBeNull();
      expect(f.basis.conclusion).toEqual(expect.any(String));
    }
    const training = (await queue(app, sid)).find((f) => f.category === 'training');
    const classified = await request(app).post(`/api/tna/findings/${training.id}/classify`).set(as('hr')).send({ classification: 'improvement' }).expect(200);
    expect(classified.body.data.basis).toMatchObject({ conclusion: null, confidenceReason: null, references: training.basis.references });
    const [row] = await q('SELECT conclusion FROM lna_findings WHERE id = :id', { id: training.id });
    expect(row.conclusion).toBeNull();
  });
});
