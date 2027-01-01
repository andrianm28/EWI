// RV-1.29 (G1-4): jawaban yang dikirim dua kali tidak boleh tersimpan sebagai jawaban pertanyaan berikutnya.
// Spek docs/designs/rv-1-29-jawaban-ganda.md. Jalan hanya bila DATABASE_URL di-set dan migrasi sudah dijalankan.
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { createStubProvider } = require('../../src/ai/stub-provider');
const { makeConfig, sessionSigner } = require('../helpers');

const run = process.env.DATABASE_URL ? describe : describe.skip;
const deferred = () => { let release; const promise = new Promise((r) => { release = r; }); return { promise, release }; };

/** AI tiruan yang menghitung panggilan pertanyaan; `gate` ditunggu sebelum menjawab (untuk kiriman bersamaan). */
function countingAi() {
  const base = createStubProvider();
  return {
    ...base,
    questions: 0,
    gate: null,
    async nextQuestion(args) {
      this.questions += 1;
      if (this.gate) await this.gate;
      return base.nextQuestion(args);
    },
  };
}

run('RV-1.29 jawaban ganda di wawancara TNA (Postgres)', () => {
  let db; let stores; let tokens; let config; let tenant; let projectId;
  const u = {}; const tok = {};
  const q = (sql, replacements = {}) => db.query(sql, { replacements, type: 'SELECT' });
  const answer = (app, who, sid, body) => request(app).post(`/api/tna/sessions/${sid}/turns`).set({ Authorization: `Bearer ${tok[who]}` }).send(body);
  const speakers = async (sid) => (await q('SELECT speaker FROM lna_interview_turns WHERE session_id = :sid ORDER BY id', { sid })).map((r) => r.speaker);

  async function addUser(key, role) {
    const [[row]] = await db.query(
      `INSERT INTO users (tenant_id, email, name, employee_id, role, status) VALUES (:t, :email, :name, :emp, :role, 'active') RETURNING id`,
      { replacements: { t: tenant.id, email: `${key}@rv129.test`, name: key, emp: `RV129-${key}`, role } },
    );
    u[key] = row.id;
    tok[key] = await tokens.sign({ id: row.id, tenantId: tenant.id, role, email: `${key}@rv129.test` });
  }
  /** Sesi TNA berjalan dengan satu pertanyaan AI. Mengembalikan id sesi dan id pertanyaan itu. */
  async function openSession(who) {
    const [[rec]] = await db.query(
      `INSERT INTO lna_performance_records (tenant_id, project_id, user_id, metric_type, name, target, actual, is_met, period, direction)
       VALUES (:t, :p, :u, 'sla', 'Respons tiket', 85, 70, false, '2026-11', 'higher') RETURNING id`,
      { replacements: { t: tenant.id, p: projectId, u: u[who] } },
    );
    const s = await stores.interviews.create(tenant.id, { projectId, submodule: 'tna', intervieweeId: u[who], triggerRecordIds: [rec.id] });
    await stores.interviews.update(tenant.id, s.id, { status: 'in_progress', consentAt: new Date(), consentVersion: 'tna-v1.1', startedAt: new Date() });
    const question = await stores.interviews.addTurn(tenant.id, s.id, 'ai', 'Apa penyebab target belum tercapai?');
    return { sid: s.id, questionId: question.id };
  }

  beforeAll(async () => {
    config = makeConfig();
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    stores = createStores(db);
    tokens = sessionSigner(config, stores.authSessions);
    [[tenant]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'RV-1.29 uji') RETURNING id`, { replacements: { slug: `rv129-${Date.now()}` } });
    await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')`, { replacements: { t: tenant.id } });
    await db.query(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, 'module.tna', true)`, { replacements: { t: tenant.id } });
    for (const k of ['ani', 'beni', 'cici', 'dedi', 'eka', 'fani']) await addUser(k, 'learner');
    const [[p]] = await db.query(`INSERT INTO lna_projects (tenant_id, name) VALUES (:t, 'RV-1.29') RETURNING id`, { replacements: { t: tenant.id } });
    projectId = p.id;
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id = :id', { replacements: { id: tenant.id }, transaction });
    });
    await db.close();
  });

  it('T1 kiriman ulang berurutan untuk pertanyaan yang sama ditolak tanpa memanggil AI', async () => {
    const ai = countingAi();
    const app = createApp({ config, stores, ai });
    const { sid, questionId } = await openSession('ani');

    const first = await answer(app, 'ani', sid, { text: 'Tools tiket lambat.', afterTurnId: questionId });
    expect(first.status).toBe(200);
    const again = await answer(app, 'ani', sid, { text: 'Tools tiket lambat.', afterTurnId: questionId });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('TURN_DUPLICATE');
    expect(await speakers(sid)).toEqual(['ai', 'human', 'ai']);
    expect(ai.questions).toBe(1);

    // Jawaban untuk pertanyaan berikutnya tetap diterima
    const next = await answer(app, 'ani', sid, { text: 'Belum ada pelatihan SLA.', afterTurnId: first.body.data.question.id });
    expect(next.status).toBe(200);
    expect((await speakers(sid)).slice(0, 4)).toEqual(['ai', 'human', 'ai', 'human']);
  });

  it('T2 dua kiriman bersamaan untuk pertanyaan yang sama: satu tersimpan, satu 409', async () => {
    const ai = countingAi();
    const gate = deferred();
    ai.gate = gate.promise;
    const app = createApp({ config, stores, ai });
    const { sid, questionId } = await openSession('beni');

    const both = [
      answer(app, 'beni', sid, { text: 'Jawaban A', afterTurnId: questionId }),
      answer(app, 'beni', sid, { text: 'Jawaban A', afterTurnId: questionId }),
    ].map((p) => p.then((r) => r));
    // Tunggu sampai kedua permintaan sudah lolos pemeriksaan awal dan menunggu AI
    for (let i = 0; i < 200 && ai.questions < 2; i += 1) await new Promise((r) => setTimeout(r, 10));
    expect(ai.questions).toBe(2);
    gate.release();
    const res = await Promise.all(both);
    expect(res.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(res.find((r) => r.status === 409).body.error.code).toBe('TURN_DUPLICATE');
    expect(await speakers(sid)).toEqual(['ai', 'human', 'ai']);
  });

  it('T3 afterTurnId null pada sesi yang sudah punya giliran ditolak', async () => {
    const app = createApp({ config, stores, ai: countingAi() });
    const { sid } = await openSession('cici');
    const res = await answer(app, 'cici', sid, { text: 'Jawaban', afterTurnId: null });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('TURN_STALE');
    expect(await speakers(sid)).toEqual(['ai']);
  });

  it('T4 afterTurnId yang bukan bilangan bulat positif ditolak 400', async () => {
    const app = createApp({ config, stores, ai: countingAi() });
    const { sid } = await openSession('dedi');
    for (const bad of ['abc', -1, 1.5, '0', '007', '99999999999999999999', true, {}]) {
      const res = await answer(app, 'dedi', sid, { text: 'Jawaban', afterTurnId: bad });
      expect(res.status).toBe(400);
    }
    expect(await speakers(sid)).toEqual(['ai']);
  });

  it('T6 jawaban lain untuk pertanyaan yang sudah berganti: TURN_STALE, bukan duplikat', async () => {
    const app = createApp({ config, stores, ai: countingAi() });
    const { sid, questionId } = await openSession('fani');
    expect((await answer(app, 'fani', sid, { text: 'Jawaban pertama', afterTurnId: Number(questionId) })).status).toBe(200);
    const res = await answer(app, 'fani', sid, { text: 'Jawaban yang berbeda', afterTurnId: String(questionId) });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('TURN_STALE');
    expect(await speakers(sid)).toEqual(['ai', 'human', 'ai']);
  });

  it('T5 tanpa afterTurnId perilaku lama tetap berlaku', async () => {
    const app = createApp({ config, stores, ai: countingAi() });
    const { sid } = await openSession('eka');
    expect((await answer(app, 'eka', sid, { text: 'Jawaban' })).status).toBe(200);
    expect(await speakers(sid)).toEqual(['ai', 'human', 'ai']);
  });
});
