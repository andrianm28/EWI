// UJI-TNA-02..04: angka papan gap Training Needs terhadap matriks DACUM acuan, lewat jalur HR yang sama dengan
// produksi: impor kamus DACUM (CSV) -> sahkan -> impor hasil DNA (CSV) -> impor kinerja -> baca papan gap.
// Nilai harapan dihitung tangan (docs/designs/uji-tna-brd.md bagian 3). Jalan hanya bila DATABASE_URL di-set.
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { makeConfig, sessionSigner } = require('../helpers');
const {
  JOB_ROLE, PERIOD, PERIOD_LAMA, KOMPETENSI, KARYAWAN, ASESMEN, KINERJA, KINERJA_LAMA, HARAPAN,
} = require('../fixtures/tna-acuan/acuan-v1');

const run = process.env.DATABASE_URL ? describe : describe.skip;

run('UJI-TNA Gap Engine vs DACUM acuan (Postgres, jalur impor HR)', () => {
  let db; let app; let tokens;
  const T = {}; const tok = {}; const uid = {}; const compId = {};
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });
  const get = (path, who) => request(app).get(path).set(as(who));
  const upload = (who, sm, kind, lines) => request(app)
    .post(`/api/${sm}/imports/${kind}?filename=${encodeURIComponent(`${kind}.csv`)}`)
    .set(as(who)).set('Content-Type', 'application/octet-stream').send(Buffer.from(`${lines.join('\n')}\n`));
  async function importCsv(who, sm, kind, lines, options = {}) {
    const up = await upload(who, sm, kind, lines);
    expect(up.status).toBe(201);
    const done = await request(app).post(`/api/${sm}/imports/batches/${up.body.data.id}/commit`).set(as(who)).send({ options });
    expect(done.status).toBe(200);
    expect(done.body.data.result.rejectedCount || 0).toBe(0);
    return done.body.data.result;
  }

  async function makeTenant(key, { stage = true } = {}) {
    const [[tenant]] = await db.query('INSERT INTO tenants (slug, name) VALUES (:slug, :name) RETURNING id',
      { replacements: { slug: `acuan-${key}-${Date.now()}`, name: `TNA acuan ${key}` } });
    await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')`, { replacements: { t: tenant.id } });
    await db.query(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, 'module.dna', true), (:t, 'module.tna', true),
      (:t, 'dna.development', true), (:t, 'tna.gap_board', true), (:t, 'tna.stage_lag', :stage)`, { replacements: { t: tenant.id, stage } });
    const [[jr]] = await db.query('INSERT INTO lna_job_roles (tenant_id, name) VALUES (:t, :name) RETURNING id', { replacements: { t: tenant.id, name: JOB_ROLE } });
    return { id: tenant.id, jobRoleId: jr.id, key, stage };
  }
  async function addUser(t, key, role, { sup = null, jobRoleId = null } = {}) {
    const email = `${key.toLowerCase()}@acuan-${t.key}.test`;
    const [[row]] = await db.query(
      `INSERT INTO users (tenant_id, email, name, employee_id, role, status, supervisor_id, job_role_id)
       VALUES (:t, :email, :name, :emp, :role, 'active', :sup, :jobRoleId) RETURNING id`,
      { replacements: { t: t.id, email, name: key, emp: key, role, sup, jobRoleId } },
    );
    uid[`${t.key}:${key}`] = row.id;
    tok[`${t.key}:${key}`] = await tokens.sign({ id: row.id, tenantId: t.id, role, email });
    return row.id;
  }

  /** Muat data acuan ke satu tenant lewat impor HR. skorOverride memberi skor lain untuk semua asesmen (tenant pembanding). */
  async function loadAcuan(t, { skorOverride = null } = {}) {
    const hr = `${t.key}:HR`;
    await addUser(t, 'HR', 'hr_admin');
    const spvA = await addUser(t, 'SPV-A', 'supervisor');
    const spvB = await addUser(t, 'SPV-B', 'supervisor');
    for (const k of KARYAWAN) await addUser(t, k.id, 'learner', { sup: k.atasan === 'SPV-A' ? spvA : spvB, jobRoleId: t.jobRoleId });

    // 1. Kamus DACUM, judul kolom = template impor ELGOS
    const kamus = await importCsv(hr, 'dna', 'dna_competencies', [
      'Job Role,Jenis,Kompetensi,Skor Minimal,Kepentingan,Sumber,Kode,Tahap',
      ...KOMPETENSI.map((k) => `${JOB_ROLE},jabatan,${k.nama},${k.skorMinimal},${k.kepentingan},dacum,${k.kode},${k.tahap}`),
    ]);
    expect(kamus.competencies).toBe(KOMPETENSI.length);
    const rows = await db.query('SELECT id, code, source, stage, approved_at AS "approvedAt" FROM lna_competencies WHERE tenant_id = :t',
      { replacements: { t: t.id }, type: 'SELECT' });
    expect(rows.every((r) => r.source === 'dacum' && r.approvedAt === null)).toBe(true);
    const tahap = Object.fromEntries(KOMPETENSI.map((k) => [k.kode, k.tahap.toLowerCase()]));
    // flag tna.stage_lag mati (tenant pembanding): kolom Tahap diabaikan seperti kolom yang tidak dikenal
    expect(rows.every((r) => r.stage === (t.stage ? tahap[r.code] : null))).toBe(true);
    for (const r of rows) compId[`${t.key}:${r.code}`] = r.id;

    // 2. HR mengesahkan kamus, kecuali kompetensi draf
    for (const k of KOMPETENSI.filter((x) => x.disahkan)) {
      expect((await request(app).post(`/api/dna/competencies/${compId[`${t.key}:${k.kode}`]}/approve`).set(as(hr)).send({})).status).toBe(200);
    }

    // 3. Hasil DNA (asesmen) per karyawan, dengan tanggal wawancara
    const nama = Object.fromEntries(KOMPETENSI.map((k) => [k.kode, k.nama]));
    const dna = await importCsv(hr, 'dna', 'dna_results', [
      'ID Karyawan,Kompetensi,Skor,Tanggal Wawancara',
      ...ASESMEN.map(([emp, kode, skor, tgl]) => `${emp},${nama[kode]},${skorOverride ?? skor},${tgl}`),
    ]);
    expect(dna.assessments).toBe(ASESMEN.length);

    // 3b. Katalog: materi hanya untuk kompetensi HARAPAN.katalogKode (Curriculum Mismatch)
    await importCsv(hr, 'tna', 'catalog_courses', [
      'Kode Course,Judul Course,Kompetensi',
      ...HARAPAN.katalogKode.map((kode, i) => `ACU-${i + 1},Materi ${kode},${nama[kode]}`),
    ]);

    // 4. Kinerja periode lama lalu periode acuan (papan memakai periode terbaru)
    const perf = (list, period) => request(app).post('/api/tna/performance/import').set(as(hr)).send({
      period,
      rows: list.map(([employeeId, metricType, name, valueType, target, actual, direction, unit]) => ({ employeeId, metricType, name, valueType, target, actual, direction, unit })),
    });
    for (const [list, period] of [[KINERJA_LAMA, PERIOD_LAMA], [KINERJA, PERIOD]]) {
      const res = await perf(list, period);
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ imported: list.length, rejected: [] });
    }
  }

  beforeAll(async () => {
    const config = makeConfig();
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    const stores = createStores(db);
    app = createApp({ config, stores });
    tokens = sessionSigner(config, stores.authSessions);
    T.a = await makeTenant('a');
    T.b = await makeTenant('b', { stage: false }); // tenant pembanding: kode dan nama sama, semua skor 0, flag tahap mati
    await loadAcuan(T.a);
    await loadAcuan(T.b, { skorOverride: 0 });
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id IN (:ids)', { replacements: { ids: [T.a.id, T.b.id] }, transaction });
    });
    await db.close();
  });

  const compRow = (r) => ({
    code: r.code, target: r.target, actual: r.actual, gap: r.gap, targetPct: r.targetPct, actualPct: r.actualPct, gapPct: r.gapPct,
    assessed: r.assessed, peopleWithGap: r.peopleWithGap, peopleTotal: r.peopleTotal, cumulativeShare: r.cumulativeShare,
  });
  const spvRow = ({ targetPct: _targetPct, ...rest }) => rest;
  const okrRow = (r) => ({ name: r.name, target: r.target, actual: r.actual, diff: r.diff, peopleMissed: r.peopleMissed, peopleTotal: r.peopleTotal });

  it('UJI-TNA-02 HR: gap kompetensi = tabel 3.3 (kamus DACUM terimpor, kompetensi draf tidak jadi target)', async () => {
    const res = await get('/api/tna/gaps/competencies', 'a:HR');
    expect(res.status).toBe(200);
    expect(res.body.data.rows.map(compRow)).toEqual(HARAPAN.hrKompetensi);
    expect(res.body.data.unapprovedCompetencies).toBe(HARAPAN.unapprovedCompetencies);
    expect(res.body.data.rows.map((r) => r.classification)).toEqual(['pending', 'pending', 'pending', 'pending', 'ok']);
  });

  it('UJI-TNA-03 atasan SPV-A (AT-03): gap kompetensi = tabel 3.4, tanpa data tim SPV-B', async () => {
    const res = await get('/api/tna/gaps/competencies', 'a:SPV-A');
    expect(res.status).toBe(200);
    expect(res.body.data.rows.map(compRow).map(spvRow)).toEqual(HARAPAN.spvAKompetensi);
  });

  it('UJI-TNA-03 atasan SPV-A: detail gap ST-B1 hanya berisi 4 anggota timnya dengan skor individu yang benar', async () => {
    const res = await get(`/api/tna/gaps/detail?kind=competency&competencyId=${compId['a:ST-B1']}`, 'a:SPV-A');
    expect(res.status).toBe(200);
    expect(res.body.data.employees.map((e) => [e.name, e.value, e.gap]).sort()).toEqual([
      ['L1-01', 1, 2], ['L1-02', 1, 2], ['L1-03', 2, 1], ['L1-04', 1, 2],
    ]);
    expect(res.body.data.evidence[0]).toBe('4 dari 4 karyawan yang dinilai berada di bawah target.');
  });

  it('UJI-TNA-03 atasan SPV-A: gap OKR = tabel 3.5 baris SPV-A', async () => {
    const res = await get('/api/tna/gaps/okr', 'a:SPV-A');
    expect(res.status).toBe(200);
    expect(res.body.data.rows.map(okrRow)).toEqual(HARAPAN.spvAOkr);
  });

  it('UJI-TNA-04 HR: gap OKR = tabel 3.5 (periode terbaru, metrik yang tercapai semua tidak tampil, realisasi = target dihitung tercapai)', async () => {
    const res = await get('/api/tna/gaps/okr', 'a:HR');
    expect(res.status).toBe(200);
    expect(res.body.data.period).toBe(PERIOD);
    expect(res.body.data.periods).toEqual([PERIOD, PERIOD_LAMA]);
    expect(res.body.data.rows.map(okrRow)).toEqual(HARAPAN.hrOkr);
  });

  it('UJI-TNA-04 HR: kartu Ringkasan = ringkasan 3.3', async () => {
    const res = await get('/api/tna/gaps/summary', 'a:HR');
    expect(res.status).toBe(200);
    expect(res.body.data.kpis).toEqual(HARAPAN.hrRingkasan);
    expect(res.body.data.unapprovedCompetencies).toBe(HARAPAN.unapprovedCompetencies);
  });

  it('UJI-TNA-04 multi-tenant: tenant pembanding dengan kode sama (semua skor 0) tidak memengaruhi angka tenant A', async () => {
    const b = (await get('/api/tna/gaps/competencies', 'b:HR')).body.data.rows;
    expect(b.find((r) => r.code === 'ST-B1')).toMatchObject({ actual: 0, gap: 3, peopleWithGap: 5 });
    expect((await get(`/api/tna/gaps/detail?kind=competency&competencyId=${compId['b:ST-B1']}`, 'a:HR')).status).toBe(404);
  });
  // --- B5b (docs/designs/b5b-gap-per-tahap.md) ---
  const lower = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.toLowerCase(), typeof v === 'string' ? v.toLowerCase() : v]));

  it('B5b flag tna.stage_lag mati: kedua endpoint 403 FEATURE_DISABLED', async () => {
    for (const path of ['/api/tna/gaps/stages', '/api/tna/gaps/curriculum-mismatch']) {
      const res = await get(path, 'b:HR');
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FEATURE_DISABLED');
    }
  });

  it('UJI-TNA-05 HR: Competency Lag per tahap = HARAPAN.lagPerTahapHr, tahap gap terbesar = Evaluate', async () => {
    const res = await get('/api/tna/gaps/stages', 'a:HR');
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(Object.fromEntries(d.stages.map((x) => [x.stage, x.lag]))).toEqual(lower(HARAPAN.lagPerTahapHr));
    expect(d.stages.map((x) => x.label)).toEqual(['Plan', 'Organize', 'Implement', 'Monitor', 'Evaluate']);
    expect(d.largestStage).toBe('evaluate');
    expect(d.untaggedCompetencies).toBe(0);
    // Kamus bertahap dihitung tanpa syarat pengesahan: 5 disahkan + ST-X9 draf (Plan)
    expect(d.taggedCompetencies).toBe(KOMPETENSI.filter((k) => k.tahap).length);
  });

  it('UJI-TNA-05b HR: tahap gap terbesar per karyawan = HARAPAN.tahapGapTerbesarPerLearner, pembacaan dicatat audit', async () => {
    const d = (await get('/api/tna/gaps/stages', 'a:HR')).body.data;
    const map = Object.fromEntries(d.learners.map((l) => [l.name, l.largestStage]));
    expect(map).toEqual(Object.fromEntries(Object.entries({ ...HARAPAN.tahapGapTerbesarPerLearner, 'L1-06': null }).map(([k, v]) => [k, v && v.toLowerCase()])));
    const audits = await db.query(`SELECT action FROM audit_logs WHERE tenant_id = :t AND resource = 'tna.stage_lag'`, { replacements: { t: T.a.id }, type: 'SELECT' });
    expect(audits.length).toBeGreaterThan(0);
  });

  it('UJI-TNA-05 atasan SPV-A: hanya timnya (4 orang), tahap terbesar tim = Evaluate', async () => {
    const d = (await get('/api/tna/gaps/stages', 'a:SPV-A')).body.data;
    expect(d.learners.map((l) => l.name).sort()).toEqual(['L1-01', 'L1-02', 'L1-03', 'L1-04']);
    expect(Object.fromEntries(d.stages.map((x) => [x.stage, x.lag]))).toEqual({ plan: 0, organize: 0, implement: 1, monitor: 0, evaluate: 1.75 });
    expect(d.largestStage).toBe('evaluate');
  });

  it('UJI-TNA-06 HR: Curriculum Mismatch = gap tanpa materi katalog (HARAPAN.curriculumMismatch)', async () => {
    const res = await get('/api/tna/gaps/curriculum-mismatch', 'a:HR');
    expect(res.status).toBe(200);
    expect(res.body.data.rows.map((r) => r.code)).toEqual(HARAPAN.curriculumMismatch);
    expect(res.body.data.rows[0]).toMatchObject({ name: 'Analisis akar masalah (5 Whys)', stage: 'evaluate', gap: 1.6, gapPct: 40, peopleWithGap: 5 });
    expect(res.body.data.total).toBe(2);
  });

  it('B5b karyawan (learner) ditolak', async () => {
    for (const path of ['/api/tna/gaps/stages', '/api/tna/gaps/curriculum-mismatch']) expect((await get(path, 'a:L1-01')).status).toBe(403);
  });
});
