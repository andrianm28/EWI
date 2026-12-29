// RV-1.12 Galat AI ramah dan tercatat (docs/designs/rv-1-12-galat-ai.md).
// Bukti: galat penyedia AI yang dipaksa menghasilkan pesan ramah untuk karyawan dan tepat satu baris log
// terstruktur dengan request-id, tanpa isi jawaban, nama model, atau pesan galat SDK.
const express = require('express');
const request = require('supertest');
const { createErrorHandler, requestId } = require('../../src/core/errors');
const { AiError, AI_ERRORS } = require('../../src/ai/errors');
const { callAiOr502 } = require('../../src/modules/interviews/ai-calls');
const { createAnalysisRunner } = require('../../src/modules/interviews/analysis');
const { makeApp } = require('../helpers');

const JAWABAN = 'Saya belum paham SLA di kontrak klien PT Contoh';
const MODEL = 'global.anthropic.claude-uji';

function appThrowing(makeErr) {
  const lines = [];
  const logger = { error: (...a) => lines.push(a.join(' ')) };
  const app = express();
  app.use(requestId({ trustIncoming: true }));
  app.use(express.json());
  const tna = express.Router();
  tna.post('/sessions/:id/turns', (req, _res, next) => next(makeErr(req)));
  app.use('/api/tna', tna);
  app.use(createErrorHandler({ logger }));
  return { app, lines };
}

const SID = '0b5c1f8e-2f0a-4b8e-9d55-1a2b3c4d5e6f';
const technical = [
  ['kredensial hilang', () => AI_ERRORS.credentials(), 'AI_CREDENTIALS_MISSING'],
  ['akses model ditolak', () => AI_ERRORS.accessDenied(MODEL, 'ap-southeast-1'), 'AI_ACCESS_DENIED'],
  ['model tidak dikenal', () => AI_ERRORS.modelInvalid(MODEL), 'AI_MODEL_INVALID'],
  ['penyedia tidak terhubung', () => Object.assign(AI_ERRORS.unavailable(), { cause: Object.assign(new Error(`echo: ${JAWABAN}`), { name: 'ValidationException' }) }), 'AI_UNAVAILABLE'],
  ['format jawaban salah', () => AI_ERRORS.badOutput('pertanyaan wawancara'), 'AI_BAD_OUTPUT'],
];

describe('RV-1.12 galat AI di rute', () => {
  it.each(technical)('%s: pesan ramah tanpa nama model atau variabel, kode tetap', async (_n, make, code) => {
    const { app } = appThrowing(() => make());
    const res = await request(app).post(`/api/tna/sessions/${SID}/turns`).send({ text: JAWABAN });
    expect(res.body.error.code).toBe(code);
    const msg = res.body.error.message;
    expect(msg).not.toMatch(/AWS_|BEDROCK|IAM|bedrock:|region|anthropic|claude|Periksa|format/i);
    expect(msg).not.toContain(MODEL);
    expect(msg).toMatch(/Coba lagi/);
  });

  it('satu baris log JSON dengan request-id yang sama dengan header respons, tanpa isi jawaban', async () => {
    const { app, lines } = appThrowing(() => technical[3][1]());
    const res = await request(app).post(`/api/tna/sessions/${SID}/turns?email=ani@contoh.id`).send({ text: JAWABAN });
    const rid = res.headers['x-request-id'];
    expect(rid).toMatch(/^[0-9a-f-]{36}$/);
    expect(lines).toHaveLength(1);
    const line = JSON.parse(lines[0]);
    expect(line).toMatchObject({
      event: 'ai_failure', requestId: rid, code: 'AI_UNAVAILABLE', status: 503, method: 'POST',
      route: '/api/tna/sessions/:id/turns', cause: 'ValidationException',
    });
    expect(lines[0]).not.toContain(JAWABAN);
    expect(lines[0]).not.toContain('ani@contoh.id');
    expect(lines[0]).not.toContain(SID);
  });

  it('request-id dari proxy dipakai bila formatnya aman, selain itu diganti', async () => {
    const { app, lines } = appThrowing(() => AI_ERRORS.timeout());
    const ok = await request(app).post(`/api/tna/sessions/${SID}/turns`).set('X-Request-Id', 'nginx-abc123def').send({});
    expect(ok.headers['x-request-id']).toBe('nginx-abc123def');
    expect(JSON.parse(lines[0]).requestId).toBe('nginx-abc123def');
    const bad = await request(app).post(`/api/tna/sessions/${SID}/turns`).set('X-Request-Id', '{"palsu":1} spasi').send({});
    expect(bad.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('galat yang bukan AI tidak menulis baris ai_failure', async () => {
    const { app, lines } = appThrowing(() => Object.assign(new Error('x'), { status: 404 }));
    await request(app).post(`/api/tna/sessions/${SID}/turns`).send({});
    expect(lines.filter((l) => l.includes('ai_failure'))).toHaveLength(0);
  });

  it('callAiOr502 (CCA, LIM, DNA): kode AI_UNAVAILABLE 502, kode asal dan rincian operator tercatat di log', async () => {
    const r = express.Router();
    r.post('/x', async (_req, _res, next) => {
      try { await callAiOr502({}, async () => { throw AI_ERRORS.accessDenied(MODEL, 'ap-southeast-1'); }, 'pertanyaan CCA'); } catch (e) { next(e); }
    });
    const lines2 = [];
    const app2 = express();
    app2.use(requestId());
    app2.use('/api/cca', r);
    app2.use(createErrorHandler({ logger: { error: (l) => lines2.push(l) } }));
    const res = await request(app2).post('/api/cca/x');
    expect([res.status, res.body.error.code]).toEqual([502, 'AI_UNAVAILABLE']);
    expect(res.body.error.message).not.toContain(MODEL);
    expect(lines2).toHaveLength(1);
    expect(JSON.parse(lines2[0])).toMatchObject({ code: 'AI_UNAVAILABLE', sourceCode: 'AI_ACCESS_DENIED', hint: expect.stringContaining(MODEL) });
  });

  it('AiError lama tetap bisa dibuat dengan (code, message) dan rinciannya ada di hint', () => {
    const e = new AiError('AI_UNAVAILABLE', 'uji');
    expect([e.status, e.message, e.isAiError]).toEqual([503, 'uji', true]);
    expect(AI_ERRORS.credentials().hint).toMatch(/AWS_ACCESS_KEY_ID/);
  });

  it('tanpa proxy tepercaya, X-Request-Id dari klien diabaikan', async () => {
    const app = express();
    app.use(requestId());
    app.get('/x', (req, res) => res.json({ id: req.id }));
    const res = await request(app).get('/x').set('X-Request-Id', 'pilihan-klien-123');
    expect(res.headers['x-request-id']).not.toBe('pilihan-klien-123');
    expect(res.body.id).toBe(res.headers['x-request-id']);
  });
});

describe('RV-1.12 pemasangan di createApp', () => {
  it('setiap respons membawa X-Request-Id dan web lintas origin boleh membacanya', async () => {
    const app = makeApp({}, { CORS_ORIGIN: 'https://web.contoh' });
    const res = await request(app).get('/api/tidak-ada').set('Origin', 'https://web.contoh');
    expect(res.status).toBe(401); // galat sebelum rute pun membawa id
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.headers['access-control-expose-headers']).toMatch(/X-Request-Id/i);
  });

  it('tanpa TRUST_PROXY, createApp tidak memakai X-Request-Id dari klien', async () => {
    const res = await request(makeApp({})).get('/api/tidak-ada').set('X-Request-Id', 'pilihan-klien-123');
    expect(res.headers['x-request-id']).not.toBe('pilihan-klien-123');
  });
});

describe('RV-1.12 job analisis', () => {
  it('galat AI di job menulis satu baris ai_failure dengan jobId, tanpa transkrip', async () => {
    const TRANSKRIP = 'Saya kesulitan memahami SLA klien';
    const job = { id: 'job-1', tenantId: 't-1', sessionId: 's-1', attempts: 1 };
    const fail = jest.fn();
    const stores = {
      analysis: { claim: async () => job, fail },
      interviews: {
        get: async () => ({ id: 's-1', submodule: 'tna', intervieweeId: 'u-1', triggerRecordIds: [] }),
        turns: async () => [{ speaker: 'human', text: TRANSKRIP }],
        summaryForAnalysis: async () => null,
      },
      people: { get: async () => null },
      tna: { performanceByIds: async () => [] },
    };
    const ai = { async analyzeTna() { throw Object.assign(AI_ERRORS.unavailable(), { cause: Object.assign(new Error(TRANSKRIP), { name: 'ValidationException' }) }); } };
    const lines = [];
    const runner = createAnalysisRunner({ stores, ai, consentTexts: { locationAgreed: async () => true }, logger: { error: (l) => lines.push(l) } });
    await expect(runner.processJob('t-1', 'job-1')).resolves.toMatchObject({ failed: true, code: 'AI_UNAVAILABLE' });
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0])).toMatchObject({ event: 'ai_failure', jobId: 'job-1', attempt: 1, code: 'AI_UNAVAILABLE', cause: 'ValidationException' });
    expect(lines[0]).not.toContain(TRANSKRIP);
    expect(fail).toHaveBeenCalled();
  });
});
