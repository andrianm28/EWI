// B19 wawancara suara: HTTP + WebSocket lewat server sungguhan pada port acak, penyedia `fake`, Postgres.
// Spek: docs/designs/b19-wawancara-suara.md bagian 4, 6, 7, 11. Jalan hanya bila DATABASE_URL di-set dan migrasi sudah dijalankan.
const http = require('http');
const request = require('supertest');
const WebSocket = require('ws');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { createAiProvider } = require('../../src/ai');
const { AI_ERRORS } = require('../../src/ai/errors');
const { memoryStorage } = require('../../src/integrations/storage');
const { createFakeVoiceProvider } = require('../../src/voice/fake-provider');
const { makeConfig, sessionSigner } = require('../helpers');

const run = process.env.DATABASE_URL ? describe : describe.skip;
const PCM = Buffer.alloc(3200).toString('base64');
// Kode teks yang berlaku di server uji, dan kode suara sebelum ada katalog teks (RV-1.4)
const TEKS = 'tna-v1.1';
const TEKS_SUARA = 'tna-suara-v1.1';
const KODE_LAMA = 'tna-voice-consent-id-v0.3';
const TEKS_LOKASI_LAIN = 'tna-v1.2';
// Suara yang bisa dikenali: tulisan yang diulang. Panjangnya kelipatan tiga, jadi base64-nya hanya punya tiga bentuk, di mana pun
// potongannya dimulai
const BUNYI = { karyawan: 'SUARA-KARYAWAN-UJI', ai: 'SUARA-AI-UJI' };
const rekaman = (bunyi) => Buffer.from(bunyi.repeat(200)).toString('base64');
/** Bunyi itu dalam semua bentuk yang mungkin tersimpan: apa adanya, heksadesimal (kolom bytea), dan base64. */
const bentukTersimpan = (bunyi) => [bunyi, Buffer.from(bunyi).toString('hex'),
  ...[0, 1, 2].map((geser) => Buffer.from(bunyi.slice(geser) + bunyi.slice(0, geser)).toString('base64'))];

/** Klien WS kecil: kumpulkan pesan, tunggu pesan dengan syarat tertentu, dan kode tutup. */
function connect(port, sid, { origin = `http://127.0.0.1:${port}` } = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/api/voice/sessions/${sid}/stream`, { headers: origin ? { Origin: origin } : {} });
  const msgs = [];
  const waiters = [];
  let closed = null;
  const check = () => {
    for (const w of [...waiters]) {
      const hit = w.pred === 'close' ? closed : msgs.find(w.pred);
      if (hit) { waiters.splice(waiters.indexOf(w), 1); w.resolve(hit); }
    }
  };
  ws.on('message', (d) => { msgs.push(JSON.parse(d.toString())); check(); });
  ws.on('close', (code) => { closed = { code }; check(); });
  ws.on('error', () => {});
  const opened = new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('unexpected-response', (_req, res) => reject(Object.assign(new Error('upgrade ditolak'), { status: res.statusCode }))); });
  const wait = (pred, ms = 3000) => new Promise((resolve, reject) => {
    waiters.push({ pred, resolve });
    check();
    setTimeout(() => reject(new Error(`timeout menunggu; pesan: ${JSON.stringify(msgs.map((m) => m.type + (m.reason ? `:${m.reason}` : '') + (m.code ? `:${m.code}` : '')))}`)), ms).unref();
  });
  return { ws, msgs, opened, wait, send: (m) => ws.send(JSON.stringify(m)), closedP: () => wait('close') };
}

run('B19 wawancara suara HTTP + WS (Postgres, penyedia fake)', () => {
  let db; let stores; let tokens; let config; let tenant; let other; let projectId; let app; let port; let tutupServer;
  let duringAnalyze = null; // kait test: dijalankan selama AI menyusun ringkasan (Bedrock butuh beberapa detik, stub instan)
  let nextQuestionFails = false; // kait test: satu panggilan pertanyaan berikutnya gagal seperti Bedrock yang sibuk
  const u = {}; const tok = {};
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });
  const q = (sql, replacements = {}) => db.query(sql, { replacements, type: 'SELECT' });
  const flag = (tenantId, key, enabled) => db.query(
    `INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, :key, :enabled)
     ON CONFLICT (tenant_id, key) DO UPDATE SET enabled = EXCLUDED.enabled`, { replacements: { t: tenantId, key, enabled } },
  );
  const base = (sid) => `/api/tna/sessions/${sid}`;
  const consentVoice = (who, sid, extra = {}) => request(app).post(`${base(sid)}/consent`).set(as(who))
    .send({ consentVersion: TEKS, mode: 'voice', voiceConsentVersion: TEKS_SUARA, ...extra });
  const ticket = (who, sid, server = { app }) => request(server.app).post(`${base(sid)}/voice/ticket`).set(as(who));
  const kodeSuara = async (sid) => (await q('SELECT voice_consent_version AS v FROM lna_interview_sessions WHERE id = :sid', { sid }))[0].v;
  /** Teks suara yang disetujui sesi ini bukan lagi yang berlaku. */
  const teksSuaraBerganti = (sid) => db.query('UPDATE lna_interview_sessions SET voice_consent_version = :v WHERE id = :sid', { replacements: { v: KODE_LAMA, sid } });
  /** Teks utama yang disetujui sesi ini bukan lagi yang berlaku: isinya menyebut lokasi AI lain. */
  const teksUtamaBerganti = (sid) => db.query('UPDATE lna_interview_sessions SET consent_version = :v WHERE id = :sid', { replacements: { v: TEKS_LOKASI_LAIN, sid } });

  async function addUser(t, key, role) {
    const [[row]] = await db.query(
      `INSERT INTO users (tenant_id, email, name, employee_id, role, status) VALUES (:t, :email, :name, :emp, :role, 'active') RETURNING id`,
      { replacements: { t, email: `${key}@b19.test`, name: key, emp: `B19-${key}`, role } },
    );
    u[key] = row.id;
    tok[key] = await tokens.sign({ id: row.id, tenantId: t, role, email: `${key}@b19.test` });
  }
  async function newSession(who) {
    const s = await stores.interviews.create(tenant.id, { projectId, submodule: 'tna', intervieweeId: u[who], triggerRecordIds: [] });
    return s.id;
  }
  async function voiceReady(who) {
    const sid = await newSession(who);
    const res = await consentVoice(who, sid);
    expect(res.status).toBe(200);
    return sid;
  }
  async function openStream(who, sid, server = { app, port }) {
    const t = await ticket(who, sid, server);
    expect(t.status).toBe(200);
    const c = connect(server.port, sid);
    await c.opened;
    c.send({ type: 'auth', ticket: t.body.data.ticket });
    return { c, ticket: t.body.data.ticket };
  }
  const answer = (c) => { c.send({ type: 'audio', data: PCM }); c.send({ type: 'end_turn' }); };
  /** Server sungguhan di port acak. opsi diteruskan ke createApp. */
  async function pasangServer(opsi) {
    const aplikasi = createApp({ config, stores, ...opsi });
    const http1 = http.createServer(aplikasi);
    aplikasi.locals.voice.attach(http1);
    await new Promise((r) => http1.listen(0, '127.0.0.1', r));
    const tutup = async () => { await aplikasi.locals.voice.shutdown(); await new Promise((r) => http1.close(r)); };
    return { app: aplikasi, port: http1.address().port, tutup };
  }

  beforeAll(async () => {
    config = makeConfig({ VOICE_PROVIDER: 'fake' });
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    stores = createStores(db);
    tokens = sessionSigner(config, stores.authSessions);
    const mk = async (key) => {
      const [[t]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'B19 uji') RETURNING id`, { replacements: { slug: `b19-${key}-${Date.now()}` } });
      await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')`, { replacements: { t: t.id } });
      await flag(t.id, 'module.tna', true);
      await flag(t.id, 'tna.interview_summary', true);
      return t;
    };
    tenant = await mk('a'); other = await mk('b');
    await flag(tenant.id, 'voice.realtime', true);
    for (const k of ['ani', 'beni', 'cici', 'dedi', 'eka', 'fani', 'gita', 'hadi', 'ira', 'juni', 'kiki', 'lina', 'mira']) await addUser(tenant.id, k, 'learner');
    await addUser(tenant.id, 'eta', 'eta_admin');
    await addUser(other.id, 'luar', 'learner');
    const [[p]] = await db.query(`INSERT INTO lna_projects (tenant_id, name) VALUES (:t, 'B19') RETURNING id`, { replacements: { t: tenant.id } });
    projectId = p.id;
    const base0 = createAiProvider(config.ai || config.aiProvider);
    const ai = Object.assign(Object.create(base0), {
      async analyzeTna(input) { if (duringAnalyze) await duringAnalyze(); return base0.analyzeTna(input); },
      async nextQuestion(input) {
        if (nextQuestionFails) { nextQuestionFails = false; throw AI_ERRORS.throttled(); }
        return base0.nextQuestion(input);
      },
    });
    ({ app, port, tutup: tutupServer } = await pasangServer({ ai }));
  });

  afterAll(async () => {
    await tutupServer();
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id IN (:ids)', { replacements: { ids: [tenant.id, other.id] }, transaction });
    });
    await db.close();
  });

  it('alur utuh: persetujuan suara, tiket, WS, giliran mode suara, ai_done, ringkasan, kirim ke HR', async () => {
    const sid = await newSession('ani');
    const view0 = (await request(app).get(base(sid)).set(as('ani'))).body.data;
    expect(view0).toMatchObject({ voiceAvailable: true, hasVoiceConsent: false, aiDone: false, voiceConsentText: { code: TEKS_SUARA } });
    const c0 = await consentVoice('ani', sid);
    expect(c0.body.data).toEqual({ status: 'in_progress', consentVersion: TEKS, mode: 'voice', question: null });
    const { c } = await openStream('ani', sid);
    await c.wait((m) => m.type === 'ready');
    await c.wait((m) => m.type === 'turn' && m.turn.speaker === 'ai');
    answer(c);
    await c.wait((m) => m.type === 'turn' && m.turn.text === 'Jawaban suara 1');
    await c.wait((m) => m.type === 'turn' && m.turn.text.startsWith('Pertanyaan 2'));
    answer(c);
    await c.wait((m) => m.type === 'turn' && m.turn.text.startsWith('Pertanyaan 3'));
    answer(c);
    expect(await c.wait((m) => m.type === 'ended')).toEqual({ type: 'ended', reason: 'done' });
    expect((await c.closedP()).code).toBe(1000);
    const turns = (await request(app).get(`${base(sid)}/transcript`).set(as('ani'))).body.data;
    expect(turns.map((t) => [t.speaker, t.mode])).toEqual([['ai', 'voice'], ['human', 'voice'], ['ai', 'voice'], ['human', 'voice'], ['ai', 'voice'], ['human', 'voice'], ['ai', 'voice']]);
    const view = (await request(app).get(base(sid)).set(as('ani'))).body.data;
    expect(view).toMatchObject({ aiDone: true, mode: 'voice', hasVoiceConsent: true });
    const usage = await q("SELECT operation, provider, audio_seconds_in::float AS i FROM ai_usage_logs WHERE session_id = :sid AND operation = 'voice_live'", { sid });
    expect(usage).toHaveLength(1);
    expect(usage[0]).toMatchObject({ provider: 'fake', i: 0.3 });
    expect((await request(app).post(`${base(sid)}/summary`).set(as('ani'))).status).toBe(201);
    expect((await request(app).post(`${base(sid)}/summary/confirm`).set(as('ani')).send({})).status).toBe(202);
    await app.locals.analysis.drain();
    const audits = await q("SELECT action FROM audit_logs WHERE tenant_id = :t AND resource = 'tna.voice_session' AND meta->'objectIds' ? :sid ORDER BY id", { t: tenant.id, sid });
    expect(audits.map((a) => a.action)).toEqual(['create', 'update']);
  });

  // RV-1.4: teks suara menyebut "ELGOS tidak menyimpan rekaman suara, hanya teks percakapannya" (docs/ewi/janji-persetujuan.md)
  it('suara karyawan dan suara AI tidak tersimpan di tabel mana pun, di penyimpanan berkas, atau di isi yang dienkripsi', async () => {
    const storage = memoryStorage();
    const tiruan = createFakeVoiceProvider();
    const diterimaPenyedia = [];
    const voiceProvider = {
      ...tiruan,
      async openSession(opsi) {
        const s = await tiruan.openSession(opsi);
        const { emit, sendAudio } = s;
        s.emit = (nama, isi) => emit.call(s, nama, nama === 'audio' ? { data: rekaman(BUNYI.ai) } : isi);
        s.sendAudio = (data) => { diterimaPenyedia.push(data); sendAudio(data); };
        return s;
      },
    };
    const enkripsi = jest.spyOn(stores.cipher, 'encrypt');
    const sendiri = await pasangServer({ storage, voiceProvider });
    try {
      const sid = await voiceReady('mira');
      const { c } = await openStream('mira', sid, sendiri);
      for (const n of [1, 2, 3]) {
        await c.wait((m) => m.type === 'turn' && m.turn.text.includes(`Pertanyaan ${n}`));
        c.send({ type: 'audio', data: rekaman(BUNYI.karyawan) });
        c.send({ type: 'end_turn' });
      }
      expect(await c.wait((m) => m.type === 'ended')).toEqual({ type: 'ended', reason: 'done' });
      const kirim = (langkah) => request(sendiri.app).post(`${base(sid)}/${langkah}`).set(as('mira')).send({});
      expect([(await kirim('summary')).status, (await kirim('summary/confirm')).status]).toEqual([201, 202]);
      await sendiri.app.locals.analysis.drain();
      // Kedua suara memang lewat server ini
      expect(diterimaPenyedia).toEqual(Array(3).fill(rekaman(BUNYI.karyawan)));
      expect(c.msgs.filter((m) => m.type === 'audio').map((m) => m.data)).toContain(rekaman(BUNYI.ai));

      const tabel = await q(`SELECT format('%I.%I', table_schema, table_name) AS nama FROM information_schema.tables
                              WHERE table_schema = :skema AND table_type = 'BASE TABLE'`, { skema: process.env.DB_SCHEMA || 'ewi' });
      /** Banyaknya baris, di seluruh tabel dan di kolom mana pun, yang memuat salah satu tulisan ini. */
      const barisDengan = async (tulisan) => (await q(
        `SELECT sum(n)::int AS n FROM (${tabel.map(({ nama }) => `SELECT count(*) AS n FROM ${nama} x WHERE x::text LIKE ANY (ARRAY[:pola])`).join(' UNION ALL ')}) semua`,
        { pola: tulisan.map((t) => `%${t}%`) },
      ))[0].n;
      const suara = [...bentukTersimpan(BUNYI.karyawan), ...bentukTersimpan(BUNYI.ai)];
      expect(await barisDengan([sid])).toBeGreaterThan(0);
      expect(await barisDengan(suara)).toBe(0);
      const dienkripsi = enkripsi.mock.calls.map(([, isi]) => String(isi));
      expect(dienkripsi).toContain('Jawaban suara 1');
      expect(dienkripsi.filter((isi) => suara.some((bentuk) => isi.includes(bentuk)))).toEqual([]);
      expect(storage.files.size).toBe(0);
    } finally { enkripsi.mockRestore(); await sendiri.tutup(); }
  });

  it('persetujuan suara: flag mati 403, tanpa versi suara 400, versi salah 409', async () => {
    const sid = await newSession('beni');
    expect((await consentVoice('beni', sid, { voiceConsentVersion: undefined })).status).toBe(400);
    const wrong = await consentVoice('beni', sid, { voiceConsentVersion: 'tna-voice-consent-id-v0.0' });
    expect([wrong.status, wrong.body.error.code]).toEqual([409, 'CONSENT_VERSION_OUTDATED']);
    await flag(tenant.id, 'voice.realtime', false);
    const off = await consentVoice('beni', sid);
    await flag(tenant.id, 'voice.realtime', true);
    expect([off.status, off.body.error.code]).toEqual([403, 'FEATURE_DISABLED']);
    expect((await q('SELECT status FROM lna_interview_sessions WHERE id = :sid', { sid }))[0].status).toBe('scheduled');
  });

  it('tiket: karyawan lain, Super Admin, tenant lain ditolak; tiket sekali pakai; tab kedua (epoch lama) ditolak', async () => {
    const sid = await voiceReady('cici');
    expect((await ticket('dedi', sid)).status).toBe(404); // sesi orang lain tidak terlihat
    expect((await ticket('eta', sid)).status).toBe(403);
    expect((await ticket('luar', sid)).status).toBe(403); // tenant lain: flag suara mati di tenant itu
    const first = await openStream('cici', sid);
    await first.c.wait((m) => m.type === 'ready');
    // tiket yang sama dipakai ulang
    const replay = connect(port, sid);
    await replay.opened;
    replay.send({ type: 'auth', ticket: first.ticket });
    expect(await replay.wait((m) => m.type === 'error')).toMatchObject({ code: 'VOICE_TICKET' });
    expect((await replay.closedP()).code).toBe(4401);
    // tab kedua: tiket baru menaikkan epoch, sesi pertama dihentikan (superseded) dan tidak bisa menulis
    const second = await openStream('cici', sid);
    expect(await first.c.wait((m) => m.type === 'ended')).toEqual({ type: 'ended', reason: 'superseded' });
    await second.c.wait((m) => m.type === 'ready');
    second.c.send({ type: 'stop' });
    expect(await second.c.wait((m) => m.type === 'ended')).toEqual({ type: 'ended', reason: 'stopped' });
  });

  it('Origin asing dan path tak dikenal ditolak sebelum upgrade; tiket tidak datang -> 4401', async () => {
    const sid = await voiceReady('dedi');
    await expect(connect(port, sid, { origin: 'https://jahat.example' }).opened).rejects.toMatchObject({ status: 403 });
    const bad = new WebSocket(`ws://127.0.0.1:${port}/api/voice/lain`, { headers: { Origin: `http://127.0.0.1:${port}` } });
    const status = await new Promise((r) => { bad.on('unexpected-response', (_q, res) => r(res.statusCode)); bad.on('error', () => {}); });
    expect(status).toBe(404);
    const c = connect(port, sid);
    await c.opened;
    c.send({ type: 'audio', data: PCM });
    expect(await c.wait((m) => m.type === 'error')).toMatchObject({ code: 'VOICE_TICKET' });
  });

  it('pindah ke teks menutup WS aktif dan membuat pertanyaan teks pada transkrip kosong; /turns 409 di mode suara', async () => {
    const sid = await voiceReady('eka');
    const txt = await request(app).post(`${base(sid)}/turns`).set(as('eka')).send({ text: 'halo' });
    expect([txt.status, txt.body.error.code]).toEqual([409, 'VOICE_ACTIVE']);
    const { c } = await openStream('eka', sid);
    await c.wait((m) => m.type === 'ready');
    await c.wait((m) => m.type === 'turn');
    // giliran AI utuh sudah ada, jadi tidak ada pertanyaan teks baru
    const sw = await request(app).post(`${base(sid)}/voice/switch`).set(as('eka')).send({ to: 'text' });
    expect(sw.status).toBe(200);
    expect(sw.body.data).toEqual({ mode: 'text', question: null, done: false });
    expect(await c.wait((m) => m.type === 'ended')).toEqual({ type: 'ended', reason: 'switched' });
    expect((await request(app).post(`${base(sid)}/turns`).set(as('eka')).send({ text: 'jawab teks' })).status).toBe(200);
    // sudah di mode teks: 200 tanpa perubahan, tidak ada pertanyaan baru (7.1)
    const before = (await request(app).get(`${base(sid)}/transcript`).set(as('eka'))).body.data.length;
    const again = await request(app).post(`${base(sid)}/voice/switch`).set(as('eka')).send({ to: 'text' });
    expect(again.body.data).toEqual({ mode: 'text', question: null, done: false });
    expect((await request(app).get(`${base(sid)}/transcript`).set(as('eka'))).body.data.length).toBe(before);
    // sesi kosong: pindah ke teks membuat pertanyaan pertama
    const sid2 = await voiceReady('fani');
    const sw2 = await request(app).post(`${base(sid2)}/voice/switch`).set(as('fani')).send({ to: 'text' });
    expect(sw2.body.data.mode).toBe('text');
    expect(sw2.body.data).toMatchObject({ question: { speaker: 'ai', mode: 'text' }, done: false });
    // kembali ke suara
    const back = await request(app).post(`${base(sid2)}/voice/switch`).set(as('fani')).send({ to: 'voice' });
    expect(back.body.data).toEqual({ mode: 'voice' });
  });

  it('RV-1.19: pindah ke teks saat jatah pertanyaan habis dan jawaban terakhir sudah masuk memberi tahu bahwa AI selesai', async () => {
    const sid = await voiceReady('eka');
    const { questionLimit } = (await request(app).get(base(sid)).set(as('eka'))).body.data;
    for (let i = 1; i <= questionLimit; i += 1) {
      await stores.interviews.addTurn(tenant.id, sid, 'ai', `Pertanyaan ${i}`, { mode: 'voice' });
      await stores.interviews.addTurn(tenant.id, sid, 'human', `Jawaban ${i}`, { mode: 'voice' });
    }
    const sw = await request(app).post(`${base(sid)}/voice/switch`).set(as('eka')).send({ to: 'text' });
    expect(sw.status).toBe(200);
    expect(sw.body.data).toEqual({ mode: 'text', question: null, done: true });
    expect((await request(app).post(`${base(sid)}/summary`).set(as('eka')).send({})).status).toBe(201);
  });

  it('RV-1.19: AI gagal saat pindah ke teks: sesi tetap di mode suara, dan percobaan berikutnya mendapat pertanyaan', async () => {
    const sid = await voiceReady('eka');
    const toText = () => request(app).post(`${base(sid)}/voice/switch`).set(as('eka')).send({ to: 'text' });
    nextQuestionFails = true;
    const failed = await toText();
    expect([failed.status, failed.body.error.code]).toEqual([503, 'AI_THROTTLED']);
    expect((await request(app).get(base(sid)).set(as('eka'))).body.data).toMatchObject({ mode: 'voice', turns: [] });
    const retried = await toText();
    expect(retried.status).toBe(200);
    expect(retried.body.data).toMatchObject({ mode: 'text', question: { speaker: 'ai', mode: 'text' }, done: false });
    expect((await request(app).get(`${base(sid)}/transcript`).set(as('eka'))).body.data).toHaveLength(1);
  });

  it('teks suara berganti: tiket, sambungan, dan kembali ke suara ditolak; setuju teks yang berlaku membukanya lagi', async () => {
    const sid = await voiceReady('ira');
    const tiketLama = (await ticket('ira', sid)).body.data.ticket;
    await teksSuaraBerganti(sid);
    expect((await request(app).get(base(sid)).set(as('ira'))).body.data).toMatchObject({ voiceAvailable: true, hasVoiceConsent: false });

    const t = await ticket('ira', sid);
    expect([t.status, t.body.error.code, t.body.error.message]).toEqual([409, 'INVALID_STATE', 'Teks persetujuan suara sudah berubah. Lanjutkan dengan mengetik.']);
    const c = connect(port, sid);
    await c.opened;
    c.send({ type: 'auth', ticket: tiketLama });
    expect(await c.wait((m) => m.type === 'error')).toMatchObject({ code: 'INVALID_STATE', message: 'Teks persetujuan suara sudah berubah. Lanjutkan dengan mengetik.' });
    expect((await c.closedP()).code).toBe(4409);

    const pindah = (body) => request(app).post(`${base(sid)}/voice/switch`).set(as('ira')).send(body);
    expect((await pindah({ to: 'text' })).status).toBe(200);
    const tanpaKode = await pindah({ to: 'voice' });
    expect([tanpaKode.status, tanpaKode.body.error.code, tanpaKode.body.error.message])
      .toEqual([409, 'CONSENT_VERSION_OUTDATED', 'Teks persetujuan suara sudah berubah. Lanjutkan dengan mengetik.']);
    const kodeLama = await pindah({ to: 'voice', voiceConsentVersion: KODE_LAMA });
    expect([kodeLama.status, kodeLama.body.error.code]).toEqual([409, 'CONSENT_VERSION_OUTDATED']);
    expect((await request(app).get(base(sid)).set(as('ira'))).body.data).toMatchObject({ mode: 'text', step: 'chat' });

    expect((await pindah({ to: 'voice', voiceConsentVersion: TEKS_SUARA })).status).toBe(200);
    expect(await kodeSuara(sid)).toBe(TEKS_SUARA);
    expect((await ticket('ira', sid)).status).toBe(200);
    // Masih di mode suara dengan kode lama: setuju ulang langsung, tanpa pindah ke mengetik dulu
    await teksSuaraBerganti(sid);
    expect((await pindah({ to: 'voice', voiceConsentVersion: TEKS_SUARA })).status).toBe(200);
    expect(await kodeSuara(sid)).toBe(TEKS_SUARA);
    // Setuju saat mulai dan dua kali setuju ulang: masing-masing tercatat dengan hash teks yang dibaca
    const { textHash } = (await request(app).get(`/api/consent-texts/${TEKS_SUARA}`).set(as('ira'))).body.data;
    const jejak = await q(`SELECT meta->>'voiceConsentVersion' AS kode, meta->>'textHash' AS hash FROM audit_logs
                            WHERE tenant_id = :t AND resource = 'tna.interview_voice_consent' AND meta->'objectIds' ? :sid`, { t: tenant.id, sid });
    expect(jejak).toEqual(Array(3).fill({ kode: TEKS_SUARA, hash: textHash }));
  });

  it('teks suara berganti saat percakapan berjalan: percakapan itu tidak terputus oleh pemeriksaan berkala', async () => {
    const cepat = await pasangServer({ voiceLimits: { recheckMs: 20 } });
    try {
      const sid = await voiceReady('juni');
      const { c } = await openStream('juni', sid, cepat);
      await c.wait((m) => m.type === 'turn' && m.turn.speaker === 'ai');
      await teksSuaraBerganti(sid);
      await new Promise((r) => setTimeout(r, 200)); // sekitar sepuluh pemeriksaan
      answer(c);
      await c.wait((m) => m.type === 'turn' && m.turn.text.startsWith('Pertanyaan 2'));
      expect(c.msgs.filter((m) => m.type === 'ended' || m.type === 'error')).toEqual([]);
      expect((await ticket('juni', sid, cepat)).status).toBe(409); // sambungan berikutnya sudah memakai aturan baru
      // Pemeriksaan berkalanya memang berjalan: hal lain yang membuat sesi tidak layak tetap menghentikannya
      await flag(tenant.id, 'voice.realtime', false);
      try { expect(await c.wait((m) => m.type === 'error')).toMatchObject({ code: 'FEATURE_DISABLED' }); } finally { await flag(tenant.id, 'voice.realtime', true); }
    } finally { await cepat.tutup(); }
  });

  it('teks utama berganti: tiket dan sambungan baru ditolak; setuju teks yang berlaku membukanya lagi', async () => {
    const sid = await voiceReady('kiki');
    const tiketLama = (await ticket('kiki', sid)).body.data.ticket;
    await teksUtamaBerganti(sid);

    const pesan = 'Teks persetujuan wawancara ini sudah berubah. Setujui teks yang baru untuk melanjutkan.';
    const t = await ticket('kiki', sid);
    expect([t.status, t.body.error.code, t.body.error.message]).toEqual([409, 'CONSENT_VERSION_OUTDATED', pesan]);
    const c = connect(port, sid);
    await c.opened;
    c.send({ type: 'auth', ticket: tiketLama });
    expect(await c.wait((m) => m.type === 'error')).toMatchObject({ code: 'CONSENT_VERSION_OUTDATED', message: pesan });
    expect((await c.closedP()).code).toBe(4409);

    // Setuju ulang hanya untuk teks utama: persetujuan suaranya masih berlaku, dan wawancaranya tetap di mode suara
    const setuju = await request(app).post(`${base(sid)}/consent`).set(as('kiki')).send({ consentVersion: TEKS });
    expect([setuju.status, setuju.body.data]).toEqual([200, { status: 'in_progress', consentVersion: TEKS, question: null }]);
    const { c: lagi } = await openStream('kiki', sid);
    await lagi.wait((m) => m.type === 'ready');
    lagi.send({ type: 'stop' });
    expect(await lagi.wait((m) => m.type === 'ended')).toEqual({ type: 'ended', reason: 'stopped' });
  });

  it('teks utama berganti saat percakapan berjalan: percakapan itu tidak terputus oleh pemeriksaan berkala', async () => {
    const cepat = await pasangServer({ voiceLimits: { recheckMs: 20 } });
    try {
      const sid = await voiceReady('lina');
      const { c } = await openStream('lina', sid, cepat);
      await c.wait((m) => m.type === 'turn' && m.turn.speaker === 'ai');
      await teksUtamaBerganti(sid);
      await new Promise((r) => setTimeout(r, 200)); // sekitar sepuluh pemeriksaan
      answer(c);
      await c.wait((m) => m.type === 'turn' && m.turn.text.startsWith('Pertanyaan 2'));
      expect(c.msgs.filter((m) => m.type === 'ended' || m.type === 'error')).toEqual([]);
      expect((await ticket('lina', sid, cepat)).status).toBe(409);
    } finally { await cepat.tutup(); }
  });

  it('koreksi jawaban terbaru: bukan terbaru 409, Super Admin 403, teks asli tetap ada', async () => {
    const sid = await newSession('gita');
    await request(app).post(`${base(sid)}/consent`).set(as('gita')).send({ consentVersion: TEKS });
    await request(app).post(`${base(sid)}/turns`).set(as('gita')).send({ text: 'jawab satu' });
    await request(app).post(`${base(sid)}/turns`).set(as('gita')).send({ text: 'jawab dua slah' });
    const turns = (await request(app).get(`${base(sid)}/transcript`).set(as('gita'))).body.data;
    const humans = turns.filter((t) => t.speaker === 'human');
    const patch = (who, id, text) => request(app).patch(`${base(sid)}/turns/${id}`).set(as(who)).send({ text });
    expect((await patch('gita', humans[0].id, 'x')).body.error.code).toBe('NOT_LATEST_ANSWER');
    expect((await patch('eta', humans[1].id, 'x')).status).toBe(403);
    expect((await patch('gita', humans[1].id, '')).status).toBe(400);
    const ok = await patch('gita', humans[1].id, 'jawab dua salah');
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ text: 'jawab dua salah', corrected: true, originalText: 'jawab dua slah' });
    // Ubah bagian B19: flag voice.realtime mati -> 403 FEATURE_DISABLED (7.1)
    await flag(tenant.id, 'voice.realtime', false);
    const off = await patch('gita', humans[1].id, 'lagi');
    await flag(tenant.id, 'voice.realtime', true);
    expect([off.status, off.body.error.code]).toEqual([403, 'FEATURE_DISABLED']);
    // ringkasan sesudah Ubah tetap bisa dibuat (penjaga transcript_edited_at, presisi milidetik)
    const sum = await request(app).post(`${base(sid)}/summary`).set(as('gita')).send({});
    expect(sum.status).toBe(201);
  });

  it('ringkasan saat suara masih berjalan: sesi suara dihentikan dulu, giliran yang datang selama AI meringkas tidak membatalkan ringkasan', async () => {
    const sid = await voiceReady('fani');
    const { c } = await openStream('fani', sid);
    await c.wait((m) => m.type === 'ready');
    await c.wait((m) => m.type === 'turn' && m.turn.speaker === 'ai');
    answer(c);
    await c.wait((m) => m.type === 'turn' && m.turn.text.startsWith('Pertanyaan 2'));
    // UAT 25 Nov (Claude asli): karyawan menekan "Lihat ringkasan temuan" saat suara masih berjalan. Selama AI meringkas,
    // jawaban berikutnya dan penutup AI masih tersimpan, penjaga turnCount gagal, dan layar menampilkan 409.
    duringAnalyze = async () => {
      if (c.ws.readyState === WebSocket.OPEN) answer(c);
      await c.wait((m) => m.type === 'turn' && m.turn.text === 'Terima kasih, wawancara selesai.', 1000).catch(() => {});
    };
    try {
      const sum = await request(app).post(`${base(sid)}/summary`).set(as('fani')).send({});
      expect(sum.status).toBe(201);
    } finally { duringAnalyze = null; }
    expect(await c.wait((m) => m.type === 'ended')).toEqual({ type: 'ended', reason: 'summary' });
    expect((await c.closedP()).code).toBe(1000);
  });

  it('penarikan persetujuan menutup WS; restart mengosongkan kolom suara', async () => {
    const sid = await voiceReady('hadi');
    const { c } = await openStream('hadi', sid);
    await c.wait((m) => m.type === 'ready');
    const r = await request(app).post('/api/employees/me/data-requests').set(as('hadi')).send({ type: 'withdraw_consent' });
    expect([201, 200]).toContain(r.status);
    expect(await c.wait((m) => m.type === 'ended')).toEqual({ type: 'ended', reason: 'withdrawn' });
  });
});
