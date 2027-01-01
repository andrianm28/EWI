// RV-1.4 PR 3: bila teks yang disetujui karyawan tidak berlaku lagi di server ini, jawabannya tidak dikirim ke AI sebelum ia
// setuju ulang (Postgres). Spek: docs/designs/rv-1-4-pr3-setuju-ulang.md bagian 6.2.
// "Teksnya berganti" di sini berarti wawancara yang sama dibuka di server lain yang lokasi AI-nya berbeda: basis data uji
// dipakai bersama suite lain, jadi tidak ada versi jenis sungguhan yang dipasang.
const crypto = require('crypto');
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { createStubProvider } = require('../../src/ai/stub-provider');
const { AI_ERRORS } = require('../../src/ai/errors');
const { buildRunner } = require('../../scripts/run-analysis');
const { makeConfig, sessionSigner } = require('../helpers');

const run = process.env.DATABASE_URL ? describe : describe.skip;
const BELUM_DIJALANKAN = 'Langkah tadi belum dijalankan, karena persetujuan Anda untuk wawancara ini perlu diperbarui.';
const UNTUK_HR = 'Persetujuan karyawan untuk wawancara ini perlu diperbarui. Minta karyawan membuka wawancaranya dan menyetujui teks yang baru, lalu tutup lagi. Bila teks yang baru belum terbit, hubungi Admin Platform.';
const MENUNGGU_KARYAWAN = 'Hasil wawancara ini menunggu persetujuan karyawannya, karena lokasi AI server sudah berganti. Minta karyawan membuka wawancaranya dan menyetujui teks yang baru. Analisisnya lalu berjalan sendiri.';
const JAWABAN = { text: 'Saya belum pernah belajar membaca log.' };
const BATAS = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
/** n jawaban berturut-turut, sebagai langkah yang dijalankan sebelum langkah yang diuji. */
const jawab = (n) => Array.from({ length: n }, () => ['turns', JAWABAN]);
/** Semua langkah sesudah persetujuan sampai wawancaranya terkirim. */
const SAMPAI_TERKIRIM = {
  tna: [...jawab(1), ['summary'], ['summary/confirm', { accurate: true }]],
  'cca karyawan': [...jawab(4), ['summary'], ['summary/confirm']],
  'dna karyawan': [...jawab(4), ['summary'], ['summary/confirm']],
  'dna pareto': [...jawab(3), ['summary'], ['summary/confirm']],
  lim: jawab(3),
};

run('RV-1.4 setuju ulang (Postgres)', () => {
  const stamp = crypto.randomUUID().slice(0, 8);
  const cfg = (env = {}) => makeConfig({ DATABASE_URL: process.env.DATABASE_URL, DB_SCHEMA: process.env.DB_SCHEMA || 'ewi', ...env });
  /** Server dengan lokasi AI sendiri-sendiri di atas basis data yang sama. */
  const PENGATURAN = {
    singapura: {},
    global: { BEDROCK_MODEL_ID: 'global.anthropic.claude-uji', AI_ALLOW_GLOBAL_PROFILE: 'true' },
    tanpaKalimat: { BEDROCK_REGION: 'eu-west-1' }, // tidak ada teks yang menyebut lokasi ini
  };
  const server = {};
  /** Server dengan pengaturan AI itu yang log auditnya diganti. */
  const denganAudit = (pengaturan, insert) => createApp({ config: cfg(PENGATURAN[pengaturan]), stores: { ...stores, audit: { ...stores.audit, insert } }, ai });
  let ai;
  let db; let stores; let tenantId; let projectId; let hr; let atasan; let jobRoleId; let jobRoleParetoId; let competencyId;
  const tok = {};
  /** Nama tiap panggilan ke AI, dari server mana pun. aiMati: semua panggilan sesudah itu gagal. */
  const panggilanAi = [];
  let aiMati = false;

  const sel = (sql, replacements = {}) => db.query(sql, { replacements: { t: tenantId, ...replacements }, type: 'SELECT' });
  const as = (siapa) => ({ Authorization: `Bearer ${tok[siapa]}` });
  const galat = (res) => [res.status, res.body.error?.code, res.body.error?.message];

  /** Orang baru di organisasi uji. Tiap wawancara memakai karyawannya sendiri, dengan atasan yang sama. */
  async function orang(role = 'learner') {
    const siapa = crypto.randomUUID();
    const email = `${siapa}@rv14c.test`;
    await sel(`INSERT INTO users (id, tenant_id, email, name, role, status, supervisor_id)
      VALUES (:id, :t, :email, :email, :role, 'active', :atasan) RETURNING id`, { id: siapa, email, role, atasan: role === 'learner' ? atasan : null });
    tok[siapa] = await sessionSigner(cfg(), stores.authSessions).sign({ id: siapa, tenantId, role, email });
    return siapa;
  }

  /** Mengubah baris sesi Training Needs langsung, untuk keadaan yang tidak bisa dibuat lewat API. */
  const ubahSesi = (w, isi, nilai = {}) => sel(`UPDATE lna_interview_sessions SET ${isi} WHERE tenant_id = :t AND interviewee_id = :siapa RETURNING id`, { siapa: w.siapa, ...nilai });
  const flag = (key, enabled) => sel(
    `INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, :key, :enabled)
     ON CONFLICT (tenant_id, key) DO UPDATE SET enabled = EXCLUDED.enabled RETURNING key`, { key, enabled });

  const undangTna = async (siapa) => {
    const { id } = await stores.interviews.create(tenantId, { projectId, submodule: 'tna', intervieweeId: siapa, triggerRecordIds: [] });
    return { id, rute: `/api/tna/sessions/${id}`, sesi: '' };
  };
  const undangCca = (tier) => async (siapa) => {
    const { id } = await stores.cca.createAssignment(tenantId, { assigneeId: siapa, assignedBy: hr, tier, dueDate: BATAS, durationMinutes: 10 });
    return { id, rute: `/api/cca/assignments/${id}`, sesi: '/session' };
  };
  const jabatanDna = (tier) => (tier === 'pareto' ? jobRoleParetoId : jobRoleId);
  const undangDna = (tier) => async (siapa) => {
    const { id } = await stores.dnaInterview.createAssignment(tenantId, { jobRoleId: jabatanDna(tier), assigneeId: siapa, assignedBy: hr, tier, dueDate: BATAS, durationMinutes: 10 });
    return { id, rute: `/api/dna/interview/assignments/${id}`, sesi: '/session' };
  };
  /** Rencana pengukuran untuk satu kompetensi, jadi wawancaranya tiga pertanyaan dan jawaban ketiga memberi skor. */
  let rencana;
  async function buatRencana() {
    const [{ id: moduleId }] = await sel(`INSERT INTO li_modules (tenant_id, code, name, level) VALUES (:t, 'ST-1', 'ST-1', 'basic') RETURNING id`);
    await sel('INSERT INTO li_module_competencies (tenant_id, module_id, competency_id) VALUES (:t, :moduleId, :competencyId) RETURNING module_id', { moduleId, competencyId });
    const [{ id: trainingId }] = await sel(`INSERT INTO ld_trainings (tenant_id, title, mode, source, module_id, starts_on, ends_on, status, assessment_mode)
      VALUES (:t, 'Workshop', 'offline', 'manual', :moduleId, '2026-10-01', '2026-10-02', 'done', 'vendor_manual') RETURNING id`, { moduleId });
    const [{ id }] = await sel(`INSERT INTO lim_plans (tenant_id, title, period_from, period_until) VALUES (:t, 'Pilot L1', '2026-09-01', '2026-12-31') RETURNING id`);
    await sel('INSERT INTO lim_plan_modules (tenant_id, plan_id, module_id) VALUES (:t, :id, :moduleId) RETURNING plan_id', { id, moduleId });
    return { id, trainingId };
  }
  const undangLim = async (siapa) => {
    await sel(`INSERT INTO ld_participants (tenant_id, training_id, user_id, status, attendance, score, score_source)
      VALUES (:t, :trainingId, :siapa, 'completed', true, 85, 'vendor_manual') RETURNING id`, { trainingId: rencana.trainingId, siapa });
    await stores.lim.schedule(tenantId, rencana.id, siapa, [competencyId], BATAS, hr);
    return { rute: `/api/lim/me/reinterviews/${rencana.id}`, sesi: '/session' };
  };
  /** Tiap modul: cara membuat undangan wawancara baru, dan persetujuan yang dikirim karyawan di server Singapura. */
  const MODUL = {
    tna: { undang: undangTna, setuju: { consentVersion: 'tna-v1.1' } },
    'tna dengan suara': { undang: undangTna, setuju: { consentVersion: 'tna-v1.1', mode: 'voice', voiceConsentVersion: 'tna-suara-v1.1' } },
    'cca karyawan': { undang: undangCca('employee'), setuju: { consentVersion: 'cca-karyawan-v1.1' } },
    'dna karyawan': { undang: undangDna('employee'), setuju: { consentVersion: 'dna-posisi-v1.1' } },
    'dna pareto': { undang: undangDna('pareto'), setuju: { consentVersion: 'dna-pareto-v1.1' } },
    lim: { undang: undangLim, setuju: { consentVersion: 'lim-v1.1' } },
  };
  const buka = async (app, w, siapa = w.siapa) => (await request(app).get(w.rute + w.sesi).set(as(siapa))).body.data;
  const kirim = (app, w, langkah, body = {}, siapa = w.siapa) => request(app).post(`${w.rute}/${langkah}`).set(as(siapa)).send(body);

  /** Wawancara yang disetujui di server Singapura, sesudah langkah-langkah `sebelumnya` juga dijalankan di sana. */
  async function mulai(modul, sebelumnya = []) {
    const siapa = await orang();
    const w = { siapa, ...(await MODUL[modul].undang(siapa)) };
    for (const [langkah, body] of [['consent', MODUL[modul].setuju], ...sebelumnya]) {
      const res = await kirim(server.singapura, w, langkah, body);
      expect([langkah, res.status < 300 || galat(res)]).toEqual([langkah, true]);
    }
    return w;
  }

  /** Persetujuan karyawan ini di log audit organisasi, dari yang pertama. */
  const jejak = async (w) => (await sel(
    `SELECT resource, meta FROM audit_logs WHERE tenant_id = :t AND user_id = :siapa AND resource LIKE '%interview_consent' ORDER BY id`, { siapa: w.siapa },
  )).map(({ resource, meta }) => ({ resource, consentVersion: meta.consentVersion, textHash: meta.textHash, replaces: meta.replaces }));

  /** Waktu persetujuan yang tersimpan di baris wawancaranya. Jawaban API hanya memuatnya untuk Training Needs dan wawancara ulang. */
  const waktuSetuju = async ({ siapa }) => (await sel(
    `SELECT consent_at FROM lna_interview_sessions WHERE tenant_id = :t AND interviewee_id = :siapa
     UNION ALL SELECT consent_at FROM cca_assignments WHERE tenant_id = :t AND assignee_id = :siapa
     UNION ALL SELECT consent_at FROM dna_assignments WHERE tenant_id = :t AND assignee_id = :siapa
     UNION ALL SELECT consent_at FROM lim_reinterviews WHERE tenant_id = :t AND user_id = :siapa`, { siapa },
  ))[0].consent_at.getTime();

  beforeAll(async () => {
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    stores = createStores(db, { encryption: cfg().encryption });
    [{ id: tenantId }] = await db.query('INSERT INTO tenants (slug, name) VALUES (:s, :s) RETURNING id', { replacements: { s: `rv14c-${stamp}` }, type: 'SELECT' });
    await sel(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite') RETURNING id`);
    for (const key of ['module.tna', 'tna.interview_summary', 'voice.realtime', 'module.cca', 'cca.interview', 'module.dna', 'dna.development', 'dna.interview', 'dna.pareto', 'module.lim', 'lim.reinterview']) await flag(key, true);
    [{ id: projectId }] = await sel(`INSERT INTO lna_projects (tenant_id, name) VALUES (:t, 'RV-1.4') RETURNING id`);
    hr = await orang('hr_admin');
    atasan = await orang('supervisor');
    [{ id: jobRoleId }] = await sel(`INSERT INTO lna_job_roles (tenant_id, name) VALUES (:t, 'Service Desk L1') RETURNING id`);
    [{ id: competencyId }] = await sel(`INSERT INTO lna_competencies (tenant_id, job_role_id, kind, name, program_tier) VALUES (:t, :jobRoleId, 'job', 'Analisis log', 'basic') RETURNING id`, { jobRoleId });
    // wawancara Pareto: satu pertanyaan dan satu skor untuk tiap kompetensi di daftar Pareto jabatannya
    [{ id: jobRoleParetoId }] = await sel(`INSERT INTO lna_job_roles (tenant_id, name) VALUES (:t, 'Network Engineer') RETURNING id`);
    for (const [i, name] of ['Routing', 'Switching', 'Firewall'].entries()) {
      await sel(`INSERT INTO lna_competencies (tenant_id, job_role_id, kind, name, program_tier, pareto_rank) VALUES (:t, :jobRoleParetoId, 'job', :name, 'basic', :rank) RETURNING id`, { jobRoleParetoId, name, rank: i + 1 });
    }
    rencana = await buatRencana();

    const stub = createStubProvider();
    ai = Object.fromEntries(Object.entries(stub).map(([nama, isi]) => (
      [nama, typeof isi !== 'function' ? isi : async (...args) => {
        panggilanAi.push(nama);
        if (aiMati) throw AI_ERRORS.unavailable();
        return isi(...args);
      }])));
    // Suite lain memakai basis data yang sama, jadi penyapu di sini hanya mengurus wawancara organisasi ini
    const { analysis, dnaInterview } = stores;
    const milikSini = (rows) => rows.filter((x) => x.tenantId === tenantId);
    stores = {
      ...stores,
      analysis: { ...analysis, pending: async (opsi) => milikSini(await analysis.pending({ ...opsi, limit: 1000 })) },
      dnaInterview: { ...dnaInterview, scoringBacklog: async () => milikSini(await dnaInterview.scoringBacklog(1000)) },
    };
    for (const [nama, env] of Object.entries(PENGATURAN)) server[nama] = createApp({ config: cfg(env), stores, ai });
  });

  afterAll(async () => {
    for (const { locals } of Object.values(server)) await Promise.all([locals.analysis.drain(), locals.dnaInterview.drain()]);
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id = :tenantId', { replacements: { tenantId }, transaction });
    });
    await db.close();
  });

  describe('membuka wawancara berjalan yang teksnya sudah berganti', () => {
    it.each([
      ['tna', 'tna-v1.4'], ['cca karyawan', 'cca-karyawan-v1.4'], ['dna karyawan', 'dna-posisi-v1.4'], ['dna pareto', 'dna-pareto-v1.4'], ['lim', 'lim-v1.4'],
    ])('%s: karyawan menerima langkah persetujuan dengan teks server itu, dan percakapannya tetap terbaca', async (modul, code) => {
      const w = await mulai(modul, jawab(1));
      const asal = await buka(server.singapura, w);
      expect(asal).toMatchObject({ step: 'chat', answerCount: 1 });
      expect(asal).not.toHaveProperty('reconsent');
      expect(await buka(server.global, w)).toEqual({
        ...asal, step: 'consent', reconsent: true, consentText: expect.objectContaining({ code }), voiceConsentText: modul === 'tna' ? null : undefined,
      });
    });

    it.each(['tna', 'cca karyawan', 'dna karyawan', 'dna pareto', 'lim'])('%s: di server yang tidak punya teks yang berlaku, langkah persetujuannya tertutup', async (modul) => {
      const w = await mulai(modul, jawab(1));
      const asal = await buka(server.singapura, w);
      expect(await buka(server.tanpaKalimat, w)).toEqual({ ...asal, step: 'consent', reconsent: true, consentText: null, voiceConsentText: modul === 'tna' ? null : undefined });
      expect(galat(await kirim(server.tanpaKalimat, w, 'consent', MODUL[modul].setuju))).toEqual([409, 'CONSENT_TEXT_PENDING', 'Teks persetujuan untuk wawancara ini belum terbit']);
      expect(await buka(server.singapura, w)).toEqual(asal);
    });

    it('tna: HR dan atasan tetap melihat langkah yang sebenarnya', async () => {
      const w = await mulai('tna', jawab(1));
      for (const siapa of [hr, atasan]) {
        const sesi = await buka(server.global, w, siapa);
        expect(sesi).toMatchObject({ step: 'chat', transcriptVisible: false });
        expect(Object.keys(sesi).filter((k) => /consentText|reconsent/i.test(k))).toEqual([]);
      }
    });
  });

  describe('setuju ulang', () => {
    it.each([
      ['tna', 'tna.interview_consent', 'tna-v1'],
      ['cca karyawan', 'cca.interview_consent', 'cca-karyawan-v1'],
      ['dna karyawan', 'dna.interview_consent', 'dna-posisi-v1'],
      ['dna pareto', 'dna.interview_consent', 'dna-pareto-v1'],
      ['lim', 'lim.reinterview_consent', 'lim-v1'],
    ])('%s: kode teksnya berganti, percakapannya utuh, dan wawancaranya lanjut di langkah semula', async (modul, resource, versi) => {
      const w = await mulai(modul, jawab(1));
      const { consentAt, consentVersion, ...asal } = await buka(server.singapura, w);
      const { consentText } = await buka(server.global, w);
      const disetujui = await waktuSetuju(w);

      const res = await kirim(server.global, w, 'consent', { consentVersion: `${versi}.4` });
      expect([res.status, res.body.data?.question]).toEqual([200, null]);
      const sesudah = await buka(server.global, w);
      expect(sesudah).toMatchObject(asal);
      expect(sesudah).not.toHaveProperty('reconsent');
      expect(await waktuSetuju(w)).toBeGreaterThan(disetujui);
      if (modul === 'tna') {
        expect(res.body.data).toEqual({ status: 'in_progress', consentVersion: 'tna-v1.4', question: null });
        expect([consentVersion, sesudah.consentVersion]).toEqual(['tna-v1.1', 'tna-v1.4']);
        expect(new Date(sesudah.consentAt).getTime()).toBeGreaterThan(new Date(consentAt).getTime());
      }
      expect(await jejak(w)).toEqual([
        { resource, consentVersion: `${versi}.1`, textHash: expect.any(String), replaces: undefined },
        { resource, consentVersion: `${versi}.4`, textHash: consentText.textHash, replaces: `${versi}.1` },
      ]);
      expect((await kirim(server.global, w, 'turns', JAWABAN)).status).toBe(200);
    });

    it('tna: ringkasan yang sudah dibuat tampil lagi', async () => {
      const w = await mulai('tna', [...jawab(1), ['summary']]);
      const ringkasan = async () => (await request(server.global).get(`${w.rute}/summary`).set(as(w.siapa))).body.data;
      const sebelum = await ringkasan();
      expect(await buka(server.global, w)).toMatchObject({ step: 'consent', reconsent: true, summaryState: 'pending' });
      expect((await kirim(server.global, w, 'consent', { consentVersion: 'tna-v1.4' })).status).toBe(200);
      expect(await buka(server.global, w)).toMatchObject({ step: 'summary', summaryState: 'pending' });
      expect(await ringkasan()).toEqual(sebelum);
    });

    it.each([['cca karyawan', 'cca-karyawan-v1.4'], ['dna karyawan', 'dna-posisi-v1.4'], ['dna pareto', 'dna-pareto-v1.4']])('%s: ringkasan yang sudah dibuat tampil lagi', async (modul, consentVersion) => {
      const w = await mulai(modul, SAMPAI_TERKIRIM[modul].slice(0, -1));
      const asal = await buka(server.singapura, w);
      expect(asal).toMatchObject({ step: 'summary', summary: { themes: expect.any(Array) } });
      expect(await buka(server.global, w)).toMatchObject({ step: 'consent', reconsent: true });
      expect((await kirim(server.global, w, 'consent', { consentVersion })).status).toBe(200);
      expect(await buka(server.global, w)).toEqual(asal);
    });

    it('tna: undangan yang sudah berakhir tidak menghalangi, dan cara menjawabnya tidak ikut dipilih ulang', async () => {
      const w = await mulai('tna', jawab(1));
      await ubahSesi(w, `invite_expires_at = now() - interval '1 day'`);
      const res = await kirim(server.global, w, 'consent', { consentVersion: 'tna-v1.4', mode: 'voice', voiceConsentVersion: 'tna-suara-v1.1' });
      expect(res.status).toBe(200);
      expect(await buka(server.global, w)).toMatchObject({ step: 'chat', mode: 'text', hasVoiceConsent: false, consentVersion: 'tna-v1.4' });
    });

    it('tna: HR bisa menutup wawancaranya setelah karyawannya setuju ulang', async () => {
      const w = await mulai('tna', jawab(1));
      expect(galat(await kirim(server.global, w, 'complete', {}, hr))).toEqual([409, 'CONSENT_VERSION_OUTDATED', UNTUK_HR]);
      expect((await kirim(server.global, w, 'consent', { consentVersion: 'tna-v1.4' })).status).toBe(200);
      expect((await kirim(server.global, w, 'complete', {}, hr)).status).toBe(202);
      expect(await buka(server.global, w, hr)).toMatchObject({ status: 'completed' });
    });

    it('lim: karyawan yang tidak lagi terdaftar di pelatihannya tetap bisa menyelesaikan wawancaranya', async () => {
      const w = await mulai('lim', jawab(2));
      await sel('DELETE FROM ld_participants WHERE tenant_id = :t AND user_id = :siapa RETURNING id', { siapa: w.siapa });
      expect((await kirim(server.global, w, 'consent', { consentVersion: 'lim-v1.4' })).status).toBe(200);
      expect((await kirim(server.global, w, 'turns', JAWABAN)).body.data).toEqual({ question: null, done: true });
    });

    it.each([
      ['tanpa kode', 'global', undefined, [400, 'BAD_REQUEST', 'consentVersion wajib diisi (kode teks yang berlaku: tna-v1.4)']],
      ['kode yang tidak berlaku lagi', 'global', 'tna-v1.1', [409, 'CONSENT_VERSION_OUTDATED', 'Teks persetujuan sudah berubah. Baca dan setujui teks tna-v1.4. Bila teksnya belum berganti, muat ulang halaman.']],
      ['persetujuan yang masih berlaku', 'singapura', 'tna-v1.1', [409, 'INVALID_STATE', 'Sesi sudah dimulai atau selesai']],
    ])('%s ditolak, dan persetujuannya tidak berubah', async (_nama, pengaturan, consentVersion, tolak) => {
      const w = await mulai('tna');
      expect(galat(await kirim(server[pengaturan], w, 'consent', { consentVersion }))).toEqual(tolak);
      expect(await buka(server.singapura, w)).toMatchObject({ step: 'chat', consentVersion: 'tna-v1.1' });
      expect(await jejak(w)).toHaveLength(1);
    });

    it.each(['tna-consent-id-v1.1', null])('kode dari sebelum ada katalog atau sesi tanpa kode (%j) diminta setuju ulang di semua server, lalu bisa diselesaikan', async (kode) => {
      const w = await mulai('tna', jawab(1));
      await ubahSesi(w, 'consent_version = :kode', { kode });
      expect(galat(await kirim(server.singapura, w, 'turns', JAWABAN))).toEqual([409, 'CONSENT_VERSION_OUTDATED', BELUM_DIJALANKAN]);
      expect(await buka(server.singapura, w)).toMatchObject({ step: 'consent', reconsent: true, consentText: { code: 'tna-v1.1' } });
      expect((await kirim(server.singapura, w, 'consent', { consentVersion: 'tna-v1.1' })).status).toBe(200);
      expect((await jejak(w)).at(-1)).toMatchObject({ consentVersion: 'tna-v1.1', replaces: kode });
      for (const [langkah, body, status] of [['turns', JAWABAN, 200], ['summary', {}, 201], ['summary/confirm', { accurate: true }, 202]]) {
        expect([langkah, (await kirim(server.singapura, w, langkah, body)).status]).toEqual([langkah, status]);
      }
    });

    it('dari dua permintaan bersamaan satu yang diterima, dan satu yang tercatat', async () => {
      const w = await mulai('tna');
      // Yang pertama menahan transaksinya sampai yang kedua menunggu baris yang sama
      const lambat = denganAudit('global', async (row, opts = {}) => {
        for (let i = 0; opts.transaction && i < 200; i += 1) {
          const [{ n }] = await sel(`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`);
          if (n > 0) break;
          await new Promise((lanjut) => { setTimeout(lanjut, 10); });
        }
        return stores.audit.insert(row, opts);
      });
      const balasan = await Promise.all([1, 2].map(() => kirim(lambat, w, 'consent', { consentVersion: 'tna-v1.4' }).then((r) => r)));
      const [diterima, ditolak] = balasan.sort((a, b) => a.status - b.status);
      expect(diterima.status).toBe(200);
      expect(galat(ditolak)).toEqual([409, 'INVALID_STATE', 'Wawancara ini berubah di tempat lain. Muat ulang halaman.']);
      expect(await jejak(w)).toHaveLength(2);
    });

    it('log audit yang gagal ditulis: persetujuannya tidak berganti', async () => {
      const w = await mulai('tna');
      const rusak = denganAudit('global', async () => { throw new Error('audit mati'); });
      expect((await kirim(rusak, w, 'consent', { consentVersion: 'tna-v1.4' })).status).toBe(500);
      expect(await buka(server.global, w)).toMatchObject({ step: 'consent', reconsent: true, consentVersion: 'tna-v1.1' });
    });
  });

  describe('teksnya berganti saat wawancara berjalan: tidak ada yang dikirim ke AI atau ke HR', () => {
    /**
     * Langkah itu ditolak server yang lokasi AI-nya lain, dan server yang tidak punya teks yang berlaku, tanpa mengubah apa pun.
     * Server yang lokasinya disetujui menerimanya.
     */
    async function hanyaDiSingapura(w, langkah, body, { siapa = w.siapa, pesan = BELUM_DIJALANKAN } = {}) {
      const sebelum = await buka(server.singapura, w);
      panggilanAi.length = 0;
      for (const lain of [server.global, server.tanpaKalimat]) {
        expect(galat(await kirim(lain, w, langkah, body, siapa))).toEqual([409, 'CONSENT_VERSION_OUTDATED', pesan]);
      }
      expect(panggilanAi).toEqual([]);
      expect(await buka(server.singapura, w)).toEqual(sebelum);
      expect((await kirim(server.singapura, w, langkah, body, siapa)).status).toBeLessThan(300);
    }

    it.each([
      ['tna', 'turns', JAWABAN, []],
      ['tna', 'summary', {}, jawab(1)],
      ['tna', 'summary/confirm', { accurate: true }, [...jawab(1), ['summary']]],
      ['tna dengan suara', 'voice/switch', { to: 'text' }, []],
      ['cca karyawan', 'turns', JAWABAN, []],
      ['cca karyawan', 'summary', {}, jawab(4)],
      ['cca karyawan', 'summary/confirm', {}, [...jawab(4), ['summary']]],
      ['cca karyawan', 'restart', {}, [...jawab(4), ['summary']]],
      ['dna karyawan', 'turns', JAWABAN, []],
      ['dna karyawan', 'summary', {}, jawab(4)],
      ['dna karyawan', 'summary/confirm', {}, [...jawab(4), ['summary']]],
      ['dna karyawan', 'restart', {}, [...jawab(4), ['summary']]],
      ['dna pareto', 'turns', JAWABAN, []],
      ['dna pareto', 'summary', {}, jawab(3)],
      ['dna pareto', 'summary/confirm', {}, [...jawab(3), ['summary']]],
      ['dna pareto', 'restart', {}, [...jawab(3), ['summary']]],
      ['lim', 'turns', JAWABAN, []],
    ])('%s · %s ditolak sebelum karyawannya setuju ulang, dan tidak ada yang terkirim ke AI', async (modul, langkah, body, sebelumnya) => {
      await hanyaDiSingapura(await mulai(modul, sebelumnya), langkah, body);
    });

    // RV-1.29: balasan untuk jawaban pertama tidak sampai, jadi karyawan mengirimnya lagi sesudah teksnya berganti
    it('tna · jawaban yang sudah tersimpan dan dikirim ulang dijawab sebagai kiriman ganda, jadi layar tidak memintanya dikirim lagi', async () => {
      const w = await mulai('tna');
      const [pertanyaan] = (await buka(server.singapura, w)).turns;
      const jawaban = { ...JAWABAN, afterTurnId: String(pertanyaan.id) };
      expect((await kirim(server.singapura, w, 'turns', jawaban)).status).toBe(200);
      const tersimpan = (await buka(server.singapura, w)).turns;
      panggilanAi.length = 0;
      expect(galat(await kirim(server.global, w, 'turns', jawaban)).slice(0, 2)).toEqual([409, 'TURN_DUPLICATE']);
      expect(panggilanAi).toEqual([]);
      expect(await buka(server.global, w)).toMatchObject({ step: 'consent', reconsent: true, turns: tersimpan });
    });

    it('tna · jawaban baru yang menyebut giliran terakhir, seperti dari layar, tetap ditolak sebelum karyawannya setuju ulang', async () => {
      const w = await mulai('tna');
      const { turns } = await buka(server.singapura, w);
      await hanyaDiSingapura(w, 'turns', { ...JAWABAN, afterTurnId: String(turns.at(-1).id) });
    });

    it('lim · turns, jawaban terakhir yang memberi skor', async () => {
      const w = await mulai('lim', jawab(2));
      await hanyaDiSingapura(w, 'turns', JAWABAN);
      expect(await buka(server.singapura, w)).toMatchObject({ step: 'done' });
    });

    it('tna · complete oleh karyawan, di organisasi tanpa langkah ringkasan', async () => {
      const w = await mulai('tna', jawab(1));
      await flag('tna.interview_summary', false);
      try { await hanyaDiSingapura(w, 'complete', {}); } finally { await flag('tna.interview_summary', true); }
    });

    it('tna · complete oleh HR, dengan pesan yang memberi tahu apa yang harus dilakukan', async () => {
      await hanyaDiSingapura(await mulai('tna', jawab(1)), 'complete', {}, { siapa: hr, pesan: UNTUK_HR });
    });

    it('yang tidak mengirim apa pun ke AI atau HR tetap jalan: membaca, membetulkan jawaban, memulai dari awal, dan menarik persetujuan', async () => {
      const w = await mulai('tna', jawab(1));
      const baca = async (rute) => (await request(server.global).get(w.rute + rute).set(as(w.siapa)));
      const [jawabanSaya] = (await baca('/transcript')).body.data.filter((t) => t.speaker === 'human');
      const betul = await request(server.global).patch(`${w.rute}/turns/${jawabanSaya.id}`).set(as(w.siapa)).send({ text: 'Saya belajar sendiri dari dokumentasi.' });
      expect(betul.status).toBe(200);
      expect((await kirim(server.singapura, w, 'summary')).status).toBe(201);
      expect((await baca('/summary')).status).toBe(200);
      expect((await baca('')).body.data.turns.map((t) => t.text)).toContain('Saya belajar sendiri dari dokumentasi.');
      expect((await kirim(server.global, w, 'restart')).status).toBe(200);
      expect((await request(server.global).post('/api/employees/me/data-requests').set(as(w.siapa)).send({ type: 'withdraw_consent' })).status).toBe(201);
    });

    it.each([
      ['tna', 'summary/confirm', 'Sesi belum dimulai atau sudah selesai'],
      ['cca karyawan', 'summary/confirm', 'Ringkasan belum dibuat atau wawancara sudah dikirim'],
      ['dna karyawan', 'summary/confirm', 'Ringkasan belum dibuat atau wawancara sudah dikirim'],
      ['dna pareto', 'summary/confirm', 'Ringkasan belum dibuat atau wawancara sudah dikirim'],
      ['lim', 'turns', 'Wawancara ini tidak sedang berjalan'],
    ])('%s yang sudah terkirim dijawab seperti biasa, tanpa diminta setuju ulang', async (modul, langkah, pesan) => {
      const w = await mulai(modul, SAMPAI_TERKIRIM[modul]);
      expect(galat(await kirim(server.global, w, langkah, JAWABAN))).toEqual([409, 'INVALID_STATE', pesan]);
    });
  });

  describe('hasil yang belum dinilai saat lokasi AI-nya berganti', () => {
    const tunggu = ({ locals }) => Promise.all([locals.analysis.drain(), locals.dnaInterview.drain()]);
    const sapu = async ({ locals }) => { await locals.analysis.sweep(); await locals.dnaInterview.sweep(); };
    /** Developmental Needs: isi yang sama untuk kedua wawancara yang dinilai, dengan satu usulan skor per kompetensi. */
    const hasilDna = (tier, jumlah) => ({
      async lihat(w) {
        const daftar = async (rute) => (await request(server.global).get(`/api/dna/interview/${rute}?jobRoleId=${jabatanDna(tier)}`).set(as(hr))).body.data;
        const belum = (await daftar('assignments/unscored')).find((x) => x.id === w.id);
        return { selesai: !belum, galat: belum?.scoringError ?? null, jumlah: (await daftar('score-proposals')).filter((x) => x.user.id === w.siapa).length };
      },
      ulang: (app, w) => kirim(app, w, 'score', {}, hr),
      mundurkan: (w, lama) => sel('UPDATE dna_assignments SET updated_at = updated_at - CAST(:lama AS interval) WHERE id = :id RETURNING id', { id: w.id, lama }),
      diulangRilisLama: (w) => sel("SELECT id FROM dna_assignments WHERE id = :id AND status = 'completed' AND scored_at IS NULL AND scoring_error IS NULL", { id: w.id }),
      tertahan: { selesai: false, galat: 'CONSENT_LOCATION_CHANGED', jumlah: 0 },
      dinilai: { selesai: true, galat: null, jumlah },
    });
    /**
     * Pekerjaan AI sesudah wawancara tiap modul: yang dilihat HR, cara HR mengulangnya, memundurkan jam terakhirnya, dan
     * syarat pekerjaan yang diulang penyapu di rilis sebelum setuju ulang (4d0a9e07), kapan pun jamnya.
     */
    const HASIL = {
      tna: {
        async lihat(w) {
          const { status, lastError, attempts, result } = (await request(server.global).get(`${w.rute}/analysis`).set(as(hr))).body.data;
          return { selesai: status === 'done', galat: lastError, percobaan: attempts, jumlah: result?.findings ?? 0 };
        },
        ulang: (app, w) => kirim(app, w, 'analysis/retry', {}, hr),
        mundurkan: (w, lama) => sel(`UPDATE lna_analysis_jobs SET locked_until = locked_until - CAST(:lama AS interval),
          finished_at = finished_at - CAST(:lama AS interval) WHERE session_id = :id RETURNING id`, { id: w.id, lama }),
        diulangRilisLama: (w) => sel(`SELECT id FROM lna_analysis_jobs WHERE session_id = :id
          AND (status = 'queued' OR (status IN ('running', 'failed') AND locked_until IS NOT NULL AND attempts < 3))`, { id: w.id }),
        tertahan: { selesai: false, galat: 'CONSENT_LOCATION_CHANGED', percobaan: 0, jumlah: 0 },
        dinilai: { selesai: true, galat: null, percobaan: 1, jumlah: 1 },
      },
      'dna karyawan': hasilDna('employee', 1),
      'dna pareto': hasilDna('pareto', 3),
    };
    const kirimkan = async (modul, w) => expect((await kirim(server.singapura, w, ...SAMPAI_TERKIRIM[modul].at(-1))).status).toBeLessThan(300);

    /** Wawancara yang terkirim di server Singapura, lalu API-nya menyala lagi dengan pengaturan AI lain sebelum sempat menilainya. */
    async function terkirimLaluPindah(modul) {
      const w = await mulai(modul, SAMPAI_TERKIRIM[modul].slice(0, -1));
      panggilanAi.length = 0;
      const pindah = ['analysis', 'dnaInterview'].map((latar) => (
        jest.spyOn(server.singapura.locals[latar], 'kick').mockImplementation((...args) => server.global.locals[latar].kick(...args))));
      try { await kirimkan(modul, w); } finally { pindah.forEach((p) => p.mockRestore()); }
      await tunggu(server.global);
      return w;
    }
    /** Wawancara yang terkirim di server Singapura saat AI-nya terganggu, sampai penyapu berhenti mengulangnya. */
    async function terkirimSaatAiMati(modul) {
      const w = await mulai(modul, SAMPAI_TERKIRIM[modul].slice(0, -1));
      const log = jest.spyOn(console, 'error').mockImplementation(() => {});
      aiMati = true;
      try {
        await kirimkan(modul, w);
        await tunggu(server.singapura);
        for (let i = 0; i < 3; i += 1) { await HASIL[modul].mundurkan(w, '1 hour'); await sapu(server.singapura); }
      } finally { aiMati = false; log.mockRestore(); }
      return w;
    }

    it.each([['tna', 'tna-v1.4'], ['dna karyawan', 'dna-posisi-v1.4'], ['dna pareto', 'dna-pareto-v1.4']])('%s: menunggu persetujuan karyawannya, lalu dinilai sendiri setelah ia setuju', async (modul, code) => {
      const w = await terkirimLaluPindah(modul);
      expect(panggilanAi).toEqual([]);
      expect(await HASIL[modul].lihat(w)).toEqual(HASIL[modul].tertahan);
      expect(galat(await HASIL[modul].ulang(server.global, w))).toEqual([409, 'CONSENT_LOCATION_CHANGED', MENUNGGU_KARYAWAN]);
      const asal = await buka(server.singapura, w);
      expect(asal).toMatchObject({ step: 'done' });
      expect(asal).not.toHaveProperty('reconsent');
      expect(await buka(server.global, w)).toEqual({
        ...asal, reconsent: true, consentText: expect.objectContaining({ code }), voiceConsentText: modul === 'tna' ? null : undefined,
      });

      const res = await kirim(server.global, w, 'consent', { consentVersion: code });
      expect([res.status, res.body.data?.question]).toEqual([200, null]);
      await tunggu(server.global);
      expect(await HASIL[modul].lihat(w)).toEqual(HASIL[modul].dinilai);
      const sesudah = await buka(server.global, w);
      expect(sesudah.step).toBe('done');
      expect(sesudah).not.toHaveProperty('reconsent');
    });

    it.each(['tna', 'dna karyawan', 'dna pareto'])('%s: yang tertahan diperiksa lagi tiap jam tanpa mengurangi jatah percobaannya, dan dinilai sendiri bila lokasinya cocok lagi', async (modul) => {
      const { lihat, mundurkan, tertahan, dinilai } = HASIL[modul];
      const w = await terkirimLaluPindah(modul);
      await mundurkan(w, '1 hour');
      await sapu(server.global);
      expect([panggilanAi, await lihat(w)]).toEqual([[], tertahan]);
      await mundurkan(w, '59 minutes');
      await sapu(server.singapura);
      expect([panggilanAi, await lihat(w)]).toEqual([[], tertahan]);
      await mundurkan(w, '1 minute');
      await sapu(server.singapura);
      expect(await lihat(w)).toEqual(dinilai);
    });

    // Kedua rilis memakai basis data yang sama. Rilis lama tidak memeriksa persetujuan, jadi yang tertahan tidak boleh tampak siap diulang.
    it.each(['tna', 'dna karyawan', 'dna pareto'])('%s: yang tertahan tidak diulang rilis sebelum setuju ulang, bila rilis itu dipasang kembali', async (modul) => {
      const { lihat, tertahan, diulangRilisLama } = HASIL[modul];
      const w = await terkirimLaluPindah(modul);
      expect([await lihat(w), await diulangRilisLama(w)]).toEqual([tertahan, []]);
    });

    it.each([['tna', 'tna-v1.4'], ['dna karyawan', 'dna-posisi-v1.4'], ['dna pareto', 'dna-pareto-v1.4']])('%s: yang gagal karena AI-nya terganggu, lalu lokasinya berganti, juga menunggu persetujuan karyawannya', async (modul, code) => {
      const { lihat, ulang, dinilai } = HASIL[modul];
      const w = await terkirimSaatAiMati(modul);
      expect(await lihat(w)).toMatchObject({ selesai: false, galat: 'AI_UNAVAILABLE' });
      expect(galat(await ulang(server.global, w))).toEqual([409, 'CONSENT_LOCATION_CHANGED', MENUNGGU_KARYAWAN]);
      expect(await buka(server.global, w)).toMatchObject({ step: 'done', reconsent: true, consentText: { code } });
      expect((await kirim(server.global, w, 'consent', { consentVersion: code })).status).toBe(200);
      await tunggu(server.global);
      expect(await lihat(w)).toEqual(dinilai);
    });

    it.each(['tna', 'dna karyawan', 'dna pareto'])('%s: hanya yang tertahan yang diperiksa tiap jam; yang gagal karena AI-nya terganggu menunggu HR mengulangnya', async (modul) => {
      const { lihat, ulang, mundurkan, dinilai } = HASIL[modul];
      const w = await terkirimSaatAiMati(modul);
      panggilanAi.length = 0;
      await mundurkan(w, '1 hour');
      await sapu(server.singapura);
      expect([panggilanAi, await lihat(w)]).toEqual([[], expect.objectContaining({ selesai: false, galat: 'AI_UNAVAILABLE' })]);
      expect((await ulang(server.singapura, w)).status).toBeLessThan(300);
      await tunggu(server.singapura);
      expect(await lihat(w)).toEqual(dinilai);
    });

    it.each([['tna', 'tna-v1.4'], ['dna karyawan', 'dna-posisi-v1.4'], ['dna pareto', 'dna-pareto-v1.4']])('%s: API yang berhenti tepat setelah karyawannya setuju ulang: penyapu yang menilainya', async (modul, code) => {
      const { lihat, dinilai } = HASIL[modul];
      const w = await terkirimSaatAiMati(modul);
      const berhenti = ['analysis', 'dnaInterview'].map((latar) => jest.spyOn(server.global.locals[latar], 'kick').mockImplementation(() => {}));
      try {
        expect((await kirim(server.global, w, 'consent', { consentVersion: code })).status).toBe(200);
      } finally { berhenti.forEach((b) => b.mockRestore()); }
      expect(await lihat(w)).toMatchObject({ selesai: false, galat: null });
      await sapu(server.global);
      expect(await lihat(w)).toEqual(dinilai);
    });

    it('tna: skrip pemulihan manual mengikuti aturan yang sama', async () => {
      const { lihat, mundurkan, tertahan, dinilai } = HASIL.tna;
      const w = await terkirimLaluPindah('tna');
      const jalankan = async (pengaturan) => {
        await mundurkan(w, '1 hour');
        return buildRunner({ config: cfg(PENGATURAN[pengaturan]), stores, ai }).sweep();
      };
      expect([await jalankan('global'), panggilanAi, await lihat(w)]).toEqual([0, [], tertahan]);
      expect([await jalankan('singapura'), await lihat(w)]).toEqual([1, dinilai]);
    });

    it('tna: persetujuan dan antrean analisisnya tersimpan bersama, atau tidak sama sekali', async () => {
      const w = await terkirimLaluPindah('tna');
      const requeue = async () => { throw new Error('antrean mati'); };
      const rusak = createApp({ config: cfg(PENGATURAN.global), stores: { ...stores, analysis: { ...stores.analysis, requeue } }, ai });
      const log = jest.spyOn(console, 'error').mockImplementation(() => {});
      expect((await kirim(rusak, w, 'consent', { consentVersion: 'tna-v1.4' })).status).toBe(500);
      log.mockRestore();
      expect(await jejak(w)).toHaveLength(1);
      expect(await buka(server.global, w)).toMatchObject({ reconsent: true, consentVersion: 'tna-v1.1' });
    });

    it('tna: karyawan yang menarik persetujuannya tidak diminta setuju ulang', async () => {
      const w = await terkirimLaluPindah('tna');
      expect((await request(server.global).post('/api/employees/me/data-requests').set(as(w.siapa)).send({ type: 'withdraw_consent' })).status).toBe(201);
      const sesi = await buka(server.global, w);
      expect(sesi.step).toBe('done');
      expect(sesi).not.toHaveProperty('reconsent');
      expect(galat(await kirim(server.global, w, 'consent', { consentVersion: 'tna-v1.4' }))).toEqual([409, 'INVALID_STATE', 'Sesi sudah dimulai atau selesai']);
      expect(galat(await HASIL.tna.ulang(server.global, w))).toEqual([409, 'INVALID_STATE', 'Hanya analisis yang gagal yang bisa diulang']);
    });
  });
});
