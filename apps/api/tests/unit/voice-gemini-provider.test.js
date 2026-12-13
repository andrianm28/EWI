'use strict';
// B19 bagian 4.3: adapter Gemini Live di Vertex AI. Bentuk pesan mengikuti docs/research/gemini-live-vertex.md.
const { EventEmitter } = require('events');
const { createGeminiVertexProvider, liveUrl } = require('../../src/voice/gemini-vertex-provider');

class FakeWs extends EventEmitter {
  constructor(url, opts) { super(); this.url = url; this.opts = opts; this.sent = []; FakeWs.last = this; FakeWs.all.push(this); this.readyState = 0; this.terminated = false; }
  send(data) { this.sent.push(JSON.parse(data)); }
  close(code) { this.readyState = 3; this.emit('close', code || 1000, Buffer.from('')); }
  terminate() { this.terminated = true; this.readyState = 3; }
  open() { this.readyState = 1; this.emit('open'); }
  server(msg, binary = true) { this.emit('message', binary ? Buffer.from(JSON.stringify(msg)) : JSON.stringify(msg), binary); }
}
FakeWs.all = [];
beforeEach(() => { FakeWs.all = []; });
const config = { model: 'gemini-3.8-live', locations: ['asia-southeast1'], attemptTimeoutMs: 4000, project: 'elgos-dev', silenceMs: 1200, voiceName: '' };
const tokenSource = { getToken: async () => 'ya29.T' };
const provider = (over = {}) => createGeminiVertexProvider({ config: { ...config, ...over }, tokenSource, WebSocket: FakeWs });

async function open(opts = {}) {
  const s = await provider().openSession({ systemInstruction: 'Instruksi', tools: [{ name: 'akhiri_wawancara', description: 'x', parameters: { type: 'object', properties: {} } }], ...opts });
  return { s, ws: FakeWs.last };
}

test('URL WebSocket per lokasi, termasuk global', () => {
  expect(liveUrl('asia-southeast1')).toBe('wss://asia-southeast1-aiplatform.googleapis.com/ws/google.cloud.aiplatform.v1.LlmBidiService/BidiGenerateContent');
  expect(liveUrl('global')).toBe('wss://aiplatform.googleapis.com/ws/google.cloud.aiplatform.v1.LlmBidiService/BidiGenerateContent');
});

test('membuka sambungan dengan Bearer token lalu mengirim setup lengkap', async () => {
  const { ws } = await open();
  expect(ws.opts.headers.Authorization).toBe('Bearer ya29.T');
  ws.open();
  expect(ws.sent[0]).toEqual({
    setup: {
      model: 'projects/elgos-dev/locations/asia-southeast1/publishers/google/models/gemini-3.8-live',
      generationConfig: { responseModalities: ['AUDIO'], speechConfig: { languageCode: 'id-ID' } },
      systemInstruction: { parts: [{ text: 'Instruksi' }] },
      tools: [{ functionDeclarations: [{ name: 'akhiri_wawancara', description: 'x', parameters: { type: 'object', properties: {} } }] }],
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: 1200 } },
      sessionResumption: {},
      contextWindowCompression: { slidingWindow: {} },
    },
  });
});

test('sambung ulang membawa handle session resumption', async () => {
  const { ws } = await open({ resumptionHandle: 'H1' });
  ws.open();
  expect(ws.sent[0].setup.sessionResumption).toEqual({ handle: 'H1' });
});

test('pesan klien: audio 16 kHz, akhir audio, teks pemicu, jawaban alat', async () => {
  const { s, ws } = await open();
  ws.open();
  ws.server({ setupComplete: {} });
  s.sendAudio('AAAA');
  s.endAudio();
  s.sendText('Mulai wawancara.');
  s.sendToolResponse([{ id: 'c1', name: 'akhiri_wawancara', response: { ok: true } }]);
  expect(ws.sent.slice(1)).toEqual([
    { realtimeInput: { audio: { data: 'AAAA', mimeType: 'audio/pcm;rate=16000' } } },
    { realtimeInput: { audioStreamEnd: true } },
    { clientContent: { turns: [{ role: 'user', parts: [{ text: 'Mulai wawancara.' }] }], turnComplete: true } },
    { toolResponse: { functionResponses: [{ id: 'c1', name: 'akhiri_wawancara', response: { ok: true } }] } },
  ]);
});

test('pesan server diterjemahkan menjadi event', async () => {
  const { s, ws } = await open();
  const got = [];
  for (const ev of ['ready', 'audio', 'inputText', 'outputText', 'interrupted', 'turnComplete', 'toolCall', 'resumption', 'goAway', 'usage', 'close']) {
    s.on(ev, (p) => got.push([ev, p]));
  }
  ws.open();
  ws.server({ setupComplete: {} });
  ws.server({ serverContent: { inputTranscription: { text: 'Target saya' } } }, false);
  ws.server({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'QUJD' } }] }, outputTranscription: { text: 'Baik,' } } });
  ws.server({ serverContent: { interrupted: true } });
  ws.server({ serverContent: { turnComplete: true } });
  ws.server({ toolCall: { functionCalls: [{ id: 'c1', name: 'akhiri_wawancara', args: {} }] } });
  ws.server({ sessionResumptionUpdate: { newHandle: 'H2', resumable: true } });
  ws.server({ sessionResumptionUpdate: { resumable: false } });
  ws.server({ goAway: { timeLeft: '10s' } });
  // smoke etavm2 25 Nov: usageMetadata per giliran; token berpikir (thoughts) ditagih sebagai keluaran
  // Rincian modalitas (AUDIO/TEXT) dipakai untuk harga per modalitas (Live API: audio jauh lebih mahal dari teks)
  ws.server({ usageMetadata: {
    promptTokenCount: 120, candidatesTokenCount: 80, thoughtsTokenCount: 20, totalTokenCount: 220,
    promptTokensDetails: [{ modality: 'TEXT', tokenCount: 20 }, { modality: 'AUDIO', tokenCount: 100 }],
    candidatesTokensDetails: [{ modality: 'AUDIO', tokenCount: 70 }, { modality: 'TEXT', tokenCount: 10 }],
  } });
  ws.close(1000);
  expect(got).toEqual([
    ['ready', { location: 'asia-southeast1' }],
    ['inputText', { text: 'Target saya' }],
    ['audio', { data: 'QUJD' }],
    ['outputText', { text: 'Baik,' }],
    ['interrupted', undefined],
    ['turnComplete', undefined],
    ['toolCall', { calls: [{ id: 'c1', name: 'akhiri_wawancara', args: {} }] }],
    ['resumption', { handle: 'H2', location: 'asia-southeast1' }],
    ['goAway', { timeLeft: '10s' }],
    ['usage', { inputTokens: 120, outputTokens: 100, totalTokens: 220, inputAudioTokens: 100, outputAudioTokens: 70 }],
    ['close', { code: 1000, reason: '' }],
  ]);
});

test('pesan sebelum setupComplete diantrekan dan baru dikirim setelah siap, tidak hilang (B19b)', async () => {
  const { s, ws } = await open();
  s.sendAudio('B1');
  ws.open();
  s.sendText('awal');
  expect(ws.sent.map((m) => Object.keys(m)[0])).toEqual(['setup']);
  ws.server({ setupComplete: {} });
  expect(ws.sent.map((m) => Object.keys(m)[0])).toEqual(['setup', 'realtimeInput', 'clientContent']);
});

test('pesan rusak dari server menjadi event error, bukan crash', async () => {
  const { s, ws } = await open();
  const errs = [];
  s.on('error', (e) => errs.push(e.code));
  ws.open();
  ws.emit('message', Buffer.from('{bukan json'), true);
  expect(errs).toEqual(['VOICE_PROTOCOL']);
});

test('upgrade ditolak 401/403/404/429 menjadi VOICE_UPSTREAM_REJECTED (tidak dicoba ulang); 5xx tetap VOICE_UPSTREAM', async () => {
  const errs = [];
  const { s, ws } = await open();
  s.on('error', (e) => errs.push(e));
  let destroyed = 0;
  ws.emit('unexpected-response', { destroy: () => { destroyed += 1; } }, { statusCode: 403 });
  const b = await open();
  b.s.on('error', (e) => errs.push(e));
  b.ws.emit('unexpected-response', { destroy: () => { destroyed += 1; } }, { statusCode: 503 });
  expect(errs.map((e) => [e.code, e.status])).toEqual([['VOICE_UPSTREAM_REJECTED', 403], ['VOICE_UPSTREAM', 503]]);
  expect(destroyed).toBe(2);
});

test('usageMetadata tanpa rincian modalitas: token audio tidak diketahui (null), bukan 0', async () => {
  const got = [];
  const { s, ws } = await open();
  s.on('usage', (u) => got.push(u));
  ws.open();
  ws.server({ usageMetadata: { promptTokenCount: 5, responseTokenCount: 3, responseTokensDetails: [{ modality: 'AUDIO', tokenCount: 3 }] } });
  ws.server({ usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 3 } });
  expect(got.map((u) => [u.inputAudioTokens, u.outputAudioTokens])).toEqual([[null, 3], [null, null]]);
});

describe('B19b: lokasi cadangan sebelum sambungan siap', () => {
  const two = { locations: ['asia-south1', 'us-central1'] };
  const flush = () => new Promise((r) => setImmediate(r));
  async function openTwo(opts = {}, over = two) {
    const s = await provider(over).openSession({ systemInstruction: 'Instruksi', ...opts });
    const evs = [];
    for (const ev of ['attempt', 'ready', 'error', 'close']) s.on(ev, (p) => evs.push([ev, p]));
    return { s, evs };
  }
  const modelOf = (ws) => ws.sent[0].setup.model;

  test('lokasi pertama siap: tidak ada percobaan kedua; attempt dan ready membawa lokasi', async () => {
    const { evs } = await openTwo();
    const [a] = FakeWs.all;
    expect(a.url).toBe(liveUrl('asia-south1'));
    a.open(); a.server({ setupComplete: {} });
    await flush();
    expect(FakeWs.all).toHaveLength(1);
    expect(evs).toEqual([['attempt', { location: 'asia-south1' }], ['ready', { location: 'asia-south1' }]]);
  });

  test.each([
    ['ditutup sebelum siap (1008 model not found)', (ws) => { ws.open(); ws.emit('close', 1008, Buffer.from('model was not found')); }],
    ['upgrade 404', (ws) => ws.emit('unexpected-response', { destroy() {} }, { statusCode: 404 })],
    ['upgrade 429', (ws) => ws.emit('unexpected-response', { destroy() {} }, { statusCode: 429 })],
    ['upgrade 503', (ws) => ws.emit('unexpected-response', { destroy() {} }, { statusCode: 503 })],
    ['galat jaringan', (ws) => ws.emit('error', new Error('ECONNRESET'))],
  ])('%s: pindah ke us-central1 tanpa meneruskan event percobaan gagal', async (_n, fail) => {
    const { s, evs } = await openTwo();
    s.sendAudio('Q1');
    const [a] = FakeWs.all;
    fail(a);
    await flush();
    expect(a.terminated).toBe(true);
    expect(a.listenerCount('message')).toBe(0);
    const b = FakeWs.all[1];
    expect(b.url).toBe(liveUrl('us-central1'));
    b.open();
    expect(modelOf(b)).toBe('projects/elgos-dev/locations/us-central1/publishers/google/models/gemini-3.8-live');
    b.server({ setupComplete: {} });
    expect(b.sent.map((m) => Object.keys(m)[0])).toEqual(['setup', 'realtimeInput']);
    expect(evs.filter(([e]) => e === 'error' || e === 'close')).toEqual([]);
    expect(evs.filter(([e]) => e === 'ready')).toEqual([['ready', { location: 'us-central1' }]]);
  });

  test.each([[401], [403]])('upgrade %i (token/IAM, sama di semua lokasi): tidak pindah, langsung VOICE_UPSTREAM_REJECTED', async (status) => {
    const { evs } = await openTwo();
    FakeWs.all[0].emit('unexpected-response', { destroy() {} }, { statusCode: status });
    await flush();
    expect(FakeWs.all).toHaveLength(1);
    expect(evs.filter(([e]) => e === 'error').map(([, p]) => [p.code, p.status])).toEqual([['VOICE_UPSTREAM_REJECTED', status]]);
  });

  test('tidak siap dalam batas percobaan: soket lama di-terminate lalu pindah; percobaan terakhir tanpa batas sendiri', async () => {
    jest.useFakeTimers();
    try {
      await openTwo();
      const [a] = FakeWs.all;
      a.open();
      jest.advanceTimersByTime(3999);
      expect(FakeWs.all).toHaveLength(1);
      jest.advanceTimersByTime(1);
      await Promise.resolve(); await Promise.resolve();
      expect(a.terminated).toBe(true);
      expect(FakeWs.all).toHaveLength(2);
      jest.advanceTimersByTime(60000);
      expect(FakeWs.all[1].terminated).toBe(false);
    } finally { jest.useRealTimers(); }
  });

  test('semua lokasi gagal: hanya event percobaan terakhir yang diteruskan, kode akhir mengikuti B19 6.4', async () => {
    const { evs } = await openTwo();
    FakeWs.all[0].emit('unexpected-response', { destroy() {} }, { statusCode: 404 });
    await flush();
    FakeWs.all[1].emit('unexpected-response', { destroy() {} }, { statusCode: 404 });
    await flush();
    expect(evs.filter(([e]) => e !== 'attempt').map(([e, p]) => [e, p.code])).toEqual([['error', 'VOICE_UPSTREAM_REJECTED']]);
    expect(evs.filter(([e]) => e === 'attempt')).toEqual([]); // tidak ada soket yang terbuka, jadi tidak ada data terkirim
  });

  test('attempt hanya dipancarkan saat setup terkirim (soket terbuka), untuk jejak lokasi yang menerima data', async () => {
    const { evs } = await openTwo();
    FakeWs.all[0].emit('unexpected-response', { destroy() {} }, { statusCode: 404 });
    await flush();
    FakeWs.all[1].open();
    expect(evs).toEqual([['attempt', { location: 'us-central1' }]]);
  });

  test('galat setelah siap tidak pindah lokasi; diteruskan ke gateway', async () => {
    const { evs } = await openTwo();
    const [a] = FakeWs.all;
    a.open(); a.server({ setupComplete: {} });
    a.close(1011);
    await flush();
    expect(FakeWs.all).toHaveLength(1);
    expect(evs.at(-1)).toEqual(['close', { code: 1011, reason: '' }]);
  });

  test('sambung ulang dengan handle + lokasi: hanya lokasi penerbit handle, tanpa cadangan', async () => {
    const { evs } = await openTwo({ resumptionHandle: 'H9', location: 'us-central1' });
    const [a] = FakeWs.all;
    expect(a.url).toBe(liveUrl('us-central1'));
    a.open();
    expect(a.sent[0].setup.sessionResumption).toEqual({ handle: 'H9' });
    a.emit('close', 1008, Buffer.from('invalid handle'));
    await flush();
    expect(FakeWs.all).toHaveLength(1);
    expect(evs.at(-1)).toEqual(['close', { code: 1008, reason: 'invalid handle' }]);
  });

  test('close() dari gateway saat percobaan berjalan menghentikan percobaan berikutnya', async () => {
    const { s } = await openTwo();
    s.close();
    FakeWs.all[0].emit('unexpected-response', { destroy() {} }, { statusCode: 404 });
    await flush();
    expect(FakeWs.all).toHaveLength(1);
  });

  test('locations penyedia = daftar terkonfigurasi', () => {
    expect(provider(two).locations).toEqual(['asia-south1', 'us-central1']);
  });

  test('upgrade 400 (permintaan salah, sama di semua lokasi): tidak pindah; hanya 404/429/5xx yang pindah', async () => {
    const { evs } = await openTwo();
    FakeWs.all[0].emit('unexpected-response', { destroy() {} }, { statusCode: 400 });
    await flush();
    expect(FakeWs.all).toHaveLength(1);
    expect(evs.filter(([e]) => e === 'error').map(([, p]) => p.code)).toEqual(['VOICE_UPSTREAM']);
  });

  test('401/403 di lokasi pertama: timer percobaan dibatalkan dan soket dihentikan, tidak pernah pindah walau gateway belum menutup', async () => {
    jest.useFakeTimers();
    try {
      await openTwo();
      FakeWs.all[0].emit('unexpected-response', { destroy() {} }, { statusCode: 403 });
      jest.advanceTimersByTime(60000);
      expect(FakeWs.all).toHaveLength(1);
      expect(FakeWs.all[0].terminated).toBe(true);
    } finally { jest.useRealTimers(); }
  });

  test('handle tanpa lokasi: hanya lokasi pertama, tidak pernah daftar penuh', async () => {
    await openTwo({ resumptionHandle: 'H0' });
    FakeWs.all[0].emit('unexpected-response', { destroy() {} }, { statusCode: 404 });
    await flush();
    expect(FakeWs.all.map((w) => w.url)).toEqual([liveUrl('asia-south1')]);
  });

  test('close() sebelum siap: soket dihentikan tanpa event galat atau tutup susulan', async () => {
    const { s, evs } = await openTwo();
    s.close();
    FakeWs.all[0].emit('error', new Error('WebSocket was closed before the connection was established'));
    FakeWs.all[0].emit('close', 1006, Buffer.from(''));
    await flush();
    expect(FakeWs.all[0].terminated).toBe(true);
    expect(evs).toEqual([]);
  });
});
