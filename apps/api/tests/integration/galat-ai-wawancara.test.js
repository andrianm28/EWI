// RV-1.12 Galat AI ramah dan tercatat, diuji di Postgres (docs/designs/rv-1-12-galat-ai.md).
// Bukti: AI gagal di tengah wawancara TNA -> pesan ramah + satu baris log tanpa data pribadi;
// job analisis yang macet `running` pada percobaan terakhir dipulihkan penyapu lalu bisa dianalisis ulang.
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { createStubProvider } = require('../../src/ai/stub-provider');
const { AI_ERRORS } = require('../../src/ai/errors');
const { makeConfig, sessionSigner } = require('../helpers');

const run = process.env.DATABASE_URL ? describe : describe.skip;
const JAWABAN = 'Saya belum paham SLA di kontrak, dan tools tiket lambat.';

run('RV-1.12 galat AI di wawancara (Postgres)', () => {
  let db; let stores; let config; let tenant; let projectId; const u = {}; const tok = {};
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });

  beforeAll(async () => {
    config = makeConfig();
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    stores = createStores(db);
    const tokens = sessionSigner(config, stores.authSessions);
    [[tenant]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'RV-1.12 uji') RETURNING id`, { replacements: { slug: `rv112-${Date.now()}` } });
    for (const [key, role] of [['hr', 'hr_admin'], ['ani', 'learner']]) {
      const [[row]] = await db.query(
        `INSERT INTO users (tenant_id, email, name, employee_id, role, status) VALUES (:t, :email, :name, :emp, :role, 'active') RETURNING id`,
        { replacements: { t: tenant.id, email: `${key}@rv112.test`, name: key, emp: `RV-${key}`, role } },
      );
      u[key] = row.id;
      tok[key] = await tokens.sign({ id: row.id, tenantId: tenant.id, role, email: `${key}@rv112.test` });
    }
    await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')`, { replacements: { t: tenant.id } });
    await db.query(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, 'module.tna', true)`, { replacements: { t: tenant.id } });
    const [[p]] = await db.query(`INSERT INTO lna_projects (tenant_id, name) VALUES (:t, 'RV-1.12') RETURNING id`, { replacements: { t: tenant.id } });
    projectId = p.id;
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id = :id', { replacements: { id: tenant.id }, transaction });
    });
    await db.close();
  });

  async function openSession() {
    const [[rec]] = await db.query(
      `INSERT INTO lna_performance_records (tenant_id, project_id, user_id, metric_type, name, target, actual, is_met, period, direction)
       VALUES (:t, :p, :u, 'sla', 'Respons tiket', 85, 70, false, '2026-11', 'higher') RETURNING id`,
      { replacements: { t: tenant.id, p: projectId, u: u.ani } },
    );
    const s = await stores.interviews.create(tenant.id, { projectId, submodule: 'tna', intervieweeId: u.ani, triggerRecordIds: [rec.id] });
    await stores.interviews.update(tenant.id, s.id, { status: 'in_progress', consentAt: new Date(), consentVersion: 'tna-v1.1', startedAt: new Date() });
    await stores.interviews.addTurn(tenant.id, s.id, 'ai', 'Apa penyebab target belum tercapai?');
    return s.id;
  }

  it('AI gagal saat karyawan menjawab: pesan ramah, satu baris log dengan request-id, tanpa jawaban', async () => {
    const MODEL = 'global.anthropic.claude-uji';
    const ai = { ...createStubProvider(), async nextQuestion() { throw AI_ERRORS.accessDenied(MODEL, 'ap-southeast-1'); } };
    const app = createApp({ config, stores, ai });
    const sid = await openSession();
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const res = await request(app).post(`/api/tna/sessions/${sid}/turns`).set(as('ani')).send({ text: JAWABAN });
      expect([res.status, res.body.error.code]).toEqual([503, 'AI_ACCESS_DENIED']);
      expect(res.body.error.message).not.toMatch(/IAM|BEDROCK|bedrock|anthropic|region/i);
      const lines = spy.mock.calls.map((c) => c.join(' ')).filter((l) => l.includes('ai_failure'));
      expect(lines).toHaveLength(1);
      expect(JSON.parse(lines[0])).toMatchObject({ requestId: res.headers['x-request-id'], code: 'AI_ACCESS_DENIED', route: '/api/tna/sessions/:id/turns' });
      expect(lines[0]).not.toContain(JAWABAN);
      expect(lines[0]).not.toContain(sid);
    } finally {
      spy.mockRestore();
    }
  });

  it('job analisis macet running pada percobaan terakhir: penyapu menandainya gagal, HR bisa analisis ulang', async () => {
    const logger = { error: jest.fn() };
    const app = createApp({ config, stores, ai: createStubProvider() });
    const sid = await openSession();
    await stores.interviews.addTurn(tenant.id, sid, 'human', JAWABAN);
    await stores.interviews.update(tenant.id, sid, { status: 'completed', completedAt: new Date() });
    // Proses mati di percobaan ketiga: status tertinggal running, lease sudah habis. Dibuat langsung `running`
    // supaya penyapu dari berkas test lain tidak sempat mengklaimnya sebagai job antre.
    const staged = async (sessionId, attempts, lease) => (await db.query(
      `INSERT INTO lna_analysis_jobs (tenant_id, session_id, submodule, status, attempts, locked_until)
       VALUES (:t, :s, 'tna', 'running', :attempts, now() + CAST(:lease AS interval)) RETURNING id`,
      { replacements: { t: tenant.id, s: sessionId, attempts, lease }, type: 'SELECT' }))[0];
    await staged(sid, 3, '-1 minute');
    // Pembanding yang tidak boleh disentuh: masih punya sisa percobaan, atau percobaan terakhir yang masih berjalan.
    const sisa = await openSession();
    const jalan = await openSession();
    await staged(sisa, 1, '-1 minute');
    await staged(jalan, 3, '10 minutes');
    const { createAnalysisRunner } = require('../../src/modules/interviews/analysis');
    const runner = createAnalysisRunner({ stores, ai: createStubProvider(), consentTexts: app.locals.consentTexts, logger });
    await runner.sweep();
    const after = await stores.analysis.forSession(tenant.id, sid);
    expect([after.status, after.lastError]).toEqual(['failed', 'INTERRUPTED']);
    // Penyapu dari berkas test lain bisa lebih dulu memulihkan job di atas, jadi catatannya diperiksa dengan job tiruan
    const analisisTiruan = { ...stores.analysis, recoverInterrupted: async () => [{ id: 'job-uji', tenantId: tenant.id }], pending: async () => [] };
    await createAnalysisRunner({ stores: { ...stores, analysis: analisisTiruan }, ai: createStubProvider(), consentTexts: app.locals.consentTexts, logger }).sweep();
    expect(JSON.parse(logger.error.mock.calls.at(-1)[0])).toMatchObject({ event: 'analysis_interrupted', jobId: 'job-uji', code: 'INTERRUPTED' });
    expect((await stores.analysis.forSession(tenant.id, jalan)).status).toBe('running');
    expect((await stores.analysis.forSession(tenant.id, sisa)).lastError).not.toBe('INTERRUPTED');

    const retry = await request(app).post(`/api/tna/sessions/${sid}/analysis/retry`).set(as('hr'));
    expect(retry.status).toBeLessThan(300);
    await app.locals.analysis.drain();
    expect((await stores.analysis.forSession(tenant.id, sid)).status).toBe('done');
  });
});
