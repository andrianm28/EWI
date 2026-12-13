// R3-3: impor file XLSX/CSV dengan pemetaan kolom, pratinjau, dan simpan (Postgres).
const request = require('supertest');
const ExcelJS = require('exceljs');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { makeConfig, sessionSigner } = require('../helpers');

const run = process.env.DATABASE_URL ? describe : describe.skip;

run('Impor file R3-3 (Postgres)', () => {
  let db; let app; let stores; let tenant; let other; const tok = {};
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });

  /** Unggah file -> batch (dengan saran pemetaan). */
  const upload = (sm, kind, filename, body, who = 'hr') => request(app)
    .post(`/api/${sm}/imports/${kind}?filename=${encodeURIComponent(filename)}`)
    .set(as(who)).set('Content-Type', 'application/octet-stream').send(body);
  const csv = (lines) => Buffer.from(`${lines.join('\n')}\n`);
  async function xlsx(rows) {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Data');
    rows.forEach((r) => ws.addRow(r));
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  beforeAll(async () => {
    const config = makeConfig();
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    stores = createStores(db);
    app = createApp({ config, stores });
    const tokens = sessionSigner(config, stores.authSessions);
    const slug = `imp-${Date.now()}`;
    [[tenant]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Impor uji') RETURNING id`, { replacements: { slug } });
    [[other]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Lain') RETURNING id`, { replacements: { slug: `${slug}-x` } });
    for (const [key, role, t] of [['hr', 'hr_admin', tenant.id], ['spv0', 'learner', tenant.id], ['luar', 'hr_admin', other.id]]) {
      const [[row]] = await db.query(
        `INSERT INTO users (tenant_id, email, name, employee_id, role, status) VALUES (:t, :email, :key, :emp, :role, 'active') RETURNING id`,
        { replacements: { t, email: `${key}@imp.test`, key, emp: key === 'spv0' ? 'E-0900' : `X-${key}`, role } },
      );
      tok[key] = await tokens.sign({ id: row.id, tenantId: t, role, email: `${key}@imp.test` });
    }
    for (const t of [tenant.id, other.id]) {
      await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')`, { replacements: { t } });
      await db.query(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, 'module.dna', true), (:t, 'module.tna', true), (:t, 'dna.development', true)`, { replacements: { t } });
    }
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id IN (:ids)', { replacements: { ids: [tenant.id, other.id] }, transaction });
    });
    await db.close();
  });

  it('template bisa diunduh (XLSX + CSV) dan hanya untuk HR', async () => {
    const list = await request(app).get('/api/dna/imports/templates').set(as('hr'));
    expect(list.body.data.map((k) => k.key)).toEqual(['dna_job_levels', 'employees', 'dna_competencies', 'dna_completions', 'dna_results', 'catalog_courses', 'catalog_completions', 'dna_job_functions']);
    const tnaList = await request(app).get('/api/tna/imports/templates').set(as('hr'));
    expect(tnaList.body.data.map((k) => k.key)).toEqual(['employees', 'tna_performance', 'catalog_courses', 'catalog_completions']);
    const file = await request(app).get('/api/tna/imports/templates/tna_performance.xlsx').set(as('hr')).buffer(true)
      .parse((res, cb) => { const chunks = []; res.on('data', (c) => chunks.push(c)); res.on('end', () => cb(null, Buffer.concat(chunks))); });
    expect(file.status).toBe(200);
    expect(file.headers['content-disposition']).toMatch(/template-elgos-tna_performance\.xlsx/);
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(file.body);
    expect(wb.worksheets[0].getRow(1).values).toContain('Tipe Nilai');
    expect((await request(app).get('/api/dna/imports/templates/employees.csv').set(as('hr'))).text).toMatch(/^\uFEFFID Karyawan,Nama,Email/);
    expect((await request(app).get('/api/dna/imports/templates').set(as('spv0'))).status).toBe(403);
    expect((await request(app).get('/api/dna/imports/templates/tna_performance.csv').set(as('hr'))).status).toBe(404);
  });

  it('alur penuh POC: jenjang -> karyawan -> kamus -> status lulus -> hasil DNA -> kinerja', async () => {
    // 1. Jenjang & program (XLSX, judul kolom sesuai template)
    let up = await upload('dna', 'dna_job_levels', 'jenjang.xlsx', await xlsx([
      ['Job Role', 'Divisi', 'Jenjang', 'Urutan', 'Program Wajib'],
      ['Service Desk', 'SD', 'Senior', 2, 'menengah'],
      ['Service Desk', 'SD', 'Junior', 1, 'dasar'],
      ['Service Desk', 'SD', 'Junior', 3, ''],
    ]));
    expect(up.status).toBe(201);
    expect(up.body.data).toMatchObject({ status: 'uploaded', rowCount: 3, mapping: { jobRole: 'Job Role', programTier: 'Program Wajib' } });
    let id = up.body.data.id;
    let prev = await request(app).post(`/api/dna/imports/batches/${id}/preview`).set(as('hr')).send({});
    expect(prev.body.data).toMatchObject({ valid: 2, rejectedCount: 1, rejected: [{ row: 4, reason: expect.stringMatching(/lebih dari sekali/) }] });
    let done = await request(app).post(`/api/dna/imports/batches/${id}/commit`).set(as('hr')).send({});
    expect(done.status).toBe(200);
    expect(done.body.data).toMatchObject({ status: 'committed', result: { imported: 2, jobRoles: 1 } });
    const roles = (await request(app).get('/api/dna/job-roles').set(as('hr'))).body.data;
    expect(roles.find((r) => r.name === 'Service Desk').levels.map((l) => [l.name, l.requiredProgramTier])).toEqual([['Junior', 'basic'], ['Senior', 'intermediate']]);
    expect((await request(app).post(`/api/dna/imports/batches/${id}/commit`).set(as('hr')).send({})).status).toBe(409);

    // 2. Karyawan (CSV titik koma, judul kolom HR sendiri -> dipetakan manual)
    up = await upload('dna', 'employees', 'karyawan.csv', csv([
      'NIK;Nama Lengkap;Surel;Jabatan;Grade;Atasan',
      'E-1001;Dimas;dimas@imp.test;Service Desk;Junior;E-1000',
      'E-1000;Sinta;sinta@imp.test;Service Desk;Senior;',
      'E-1002;Rina;rina@imp.test;Service Desk;Lead;E-1000',
      'X-hr;HR Baru;hr@imp.test;;;',
    ]));
    id = up.body.data.id;
    expect(up.body.data.mapping).toMatchObject({ employeeId: 'NIK', name: 'Nama Lengkap', email: 'Surel', jobRole: 'Jabatan', careerLevel: 'Grade' });
    expect((await request(app).post(`/api/dna/imports/batches/${id}/preview`).set(as('hr')).send({ mapping: { employeeId: 'NIK' } })).body.error.message).toMatch(/Nama, Email/);
    const mapping = { ...up.body.data.mapping, supervisorEmployeeId: 'Atasan', role: null };
    prev = await request(app).post(`/api/dna/imports/batches/${id}/preview`).set(as('hr')).send({ mapping });
    expect(prev.body.data.valid).toBe(2);
    expect(prev.body.data.rejected.map((r) => r.row)).toEqual([4, 5]);
    expect(prev.body.data.rejected[1].reason).toMatch(/HR\/Admin/);
    expect(prev.body.data.sample[0]).toMatchObject({ row: 2, values: { employeeId: 'E-1001', name: 'Dimas' } });
    done = await request(app).post(`/api/dna/imports/batches/${id}/commit`).set(as('hr')).send({});
    expect(done.body.data.result).toMatchObject({ imported: 2, created: 2, supervisorsLinked: 1 });
    const people = (await request(app).get('/api/dna/employees').set(as('hr'))).body.data;
    const dimas = people.find((p) => p.employeeId === 'E-1001');
    const sinta = people.find((p) => p.employeeId === 'E-1000');
    expect(dimas).toMatchObject({ supervisorId: sinta.id, jobRoleName: 'Service Desk' });

    // 3. Kamus kompetensi
    up = await upload('dna', 'dna_competencies', 'kamus.csv', csv([
      'Job Role,Jenjang,Kompetensi,Skor Minimal,Kepentingan,Indikator,Sumber',
      'Service Desk,Junior,Triase tiket,3,5,Mengenali prioritas; Eskalasi tepat,dacum',
      ',,Komunikasi pelanggan,2,,,',
      'Service Desk,Junior,Triase tiket,3,5,,',
      'Service Desk,,Skor salah,7,,,',
    ]));
    id = up.body.data.id;
    done = await request(app).post(`/api/dna/imports/batches/${id}/commit`).set(as('hr')).send({});
    expect(done.body.data.result).toMatchObject({ imported: 2, rejectedCount: 2 });
    const comps = (await request(app).get('/api/dna/competencies').set(as('hr'))).body.data;
    expect(comps.find((c) => c.name === 'Triase tiket')).toMatchObject({ kind: 'job', source: 'dacum', importance: 5, indicators: ['Mengenali prioritas', 'Eskalasi tepat'] });
    expect(comps.find((c) => c.name === 'Komunikasi pelanggan')).toMatchObject({ kind: 'core', requiredScore: 2 });

    // 3b. B4: job function, lalu melengkapi kamus yang sudah ada dengan kode, level program, dan job function
    up = await upload('dna', 'dna_job_functions', 'jf.csv', csv(['Job Role,No,Job Function', 'Service Desk,1,Penanganan tiket', 'Service Desk,,Eskalasi', 'Service Desk,1,Bentrok nomor']));
    done = await request(app).post(`/api/dna/imports/batches/${up.body.data.id}/commit`).set(as('hr')).send({});
    expect(done.body.data.result).toMatchObject({ imported: 2, rejectedCount: 1, jobFunctions: 2 });
    up = await upload('dna', 'dna_competencies', 'kamus-b4.csv', csv([
      'Job Role,Jenjang,Kompetensi,Kode,Rumpun,Level,Job Function',
      'Service Desk,Junior,Triase tiket,SD-B1,Specific Technical,B,1; 2',
      'Service Desk,,Penulisan laporan,SD-I1,Non-Technical,Intermediate,2',
      'Service Desk,,Kode kembar,sd-b1,,,',
      'Service Desk,,JF tidak ada,SD-X,,,9',
    ]));
    expect(up.body.data.mapping).toMatchObject({ code: 'Kode', stream: 'Rumpun', programTier: 'Level', jobFunctions: 'Job Function', careerLevel: 'Jenjang' });
    done = await request(app).post(`/api/dna/imports/batches/${up.body.data.id}/commit`).set(as('hr')).send({});
    expect(done.body.data.result).toMatchObject({ imported: 2, rejectedCount: 2, competencies: 1, updated: 1 });
    const sdRole = (await request(app).get('/api/dna/job-roles').set(as('hr'))).body.data.find((r) => r.name === 'Service Desk');
    const dict = (await request(app).get(`/api/dna/job-roles/${sdRole.id}/dictionary`).set(as('hr'))).body.data;
    expect(dict.jobFunctions.map((f) => [f.order, f.name, f.competencyCount])).toEqual([[1, 'Penanganan tiket', 1], [2, 'Eskalasi', 2]]);
    expect(dict.competencies.map((c) => [c.code, c.name, c.programTier, c.jobFunctionIds.length])).toEqual([['SD-B1', 'Triase tiket', 'basic', 2], ['SD-I1', 'Penulisan laporan', 'intermediate', 1]]);
    // kolom lama kompetensi yang diperbarui tidak berubah
    expect((await request(app).get('/api/dna/competencies').set(as('hr'))).body.data.find((c) => c.name === 'Triase tiket')).toMatchObject({ source: 'dacum', importance: 5, stream: 'Specific Technical' });

    // 4. Status lulus program
    up = await upload('dna', 'dna_completions', 'lulus.csv', csv(['Email,Program,Status,Tanggal Lulus', 'dimas@imp.test,dasar,lulus,30/10/2026', 'nobody@imp.test,basic,lulus,']));
    done = await request(app).post(`/api/dna/imports/batches/${up.body.data.id}/commit`).set(as('hr')).send({});
    expect(done.body.data.result).toMatchObject({ imported: 1, rejected: [{ row: 3, reason: expect.stringMatching(/tidak ditemukan/) }] });

    // 5. Hasil DNA manual; pewawancara & tanggal dari isian layar
    up = await upload('dna', 'dna_results', 'hasil.xlsx', await xlsx([
      ['ID Karyawan', 'Kompetensi', 'Skor', 'Bukti'],
      ['E-1001', 'triase tiket', 2, 'Belum konsisten'],
      ['E-1001', 'Komunikasi pelanggan', '3', ''],
      ['E-1001', 'Tidak ada', 3, ''],
    ]));
    id = up.body.data.id;
    expect((await request(app).post(`/api/dna/imports/batches/${id}/preview`).set(as('hr')).send({ options: { assessedAt: '31/02/2026' } })).status).toBe(400);
    done = await request(app).post(`/api/dna/imports/batches/${id}/commit`).set(as('hr')).send({ options: { assessor: 'Abdan', assessedAt: '2026-11-10' } });
    expect(done.body.data.result).toMatchObject({ imported: 2, rejectedCount: 1 });
    const detail = (await request(app).get(`/api/dna/employees/${dimas.id}`).set(as('hr'))).body.data;
    expect(detail.gap.items.find((g) => g.name === 'Triase tiket')).toMatchObject({ score: 2, status: 'gap', source: 'manual_interview' });
    expect(detail.career.passedTiers || detail.completions.map((c) => c.programTier)).toContain('basic');

    // 6. Kinerja (TNA) dengan tipe nilai BT-26
    up = await upload('tna', 'tna_performance', 'happyfive.csv', csv([
      'NIK,Jenis,Key Result,Tipe,Target,Pencapaian,Arah',
      'E-1001,kpi,Resolusi tiket,persen,90%,"72,5%",',
      'E-1001,sla,Laporan bulanan,tenggat,30/11/2026,2026-11-28,',
      'E-1001,okr,Ikut kelas,biner,,tidak,',
    ]));
    id = up.body.data.id;
    const perfMap = { ...up.body.data.mapping, metricType: 'Jenis', valueType: 'Tipe', direction: 'Arah' };
    expect((await request(app).post(`/api/tna/imports/batches/${id}/preview`).set(as('hr')).send({ mapping: perfMap })).status).toBe(400); // periode wajib
    done = await request(app).post(`/api/tna/imports/batches/${id}/commit`).set(as('hr')).send({ mapping: perfMap, options: { period: '2026-11' } });
    expect(done.body.data.result).toMatchObject({ imported: 3, records: 3, red: 2 });
    const perf = (await request(app).get('/api/tna/performance').set(as('hr'))).body.data;
    expect(perf.find((p) => p.name === 'Resolusi tiket')).toMatchObject({ valueType: 'persen', target: 90, actual: 72.5, isMet: false, unit: '%' });
    expect(perf.find((p) => p.name === 'Laporan bulanan')).toMatchObject({ valueType: 'tenggat', isMet: true });

    // Riwayat + audit; baris mentah dibuang setelah disimpan
    const hist = (await request(app).get('/api/dna/imports/batches').set(as('hr'))).body.data;
    expect(hist.length).toBe(7);
    expect(hist.every((b) => b.status === 'committed' && b.createdByName === 'hr')).toBe(true);
    const [{ n }] = await db.query(`SELECT count(*)::int AS n FROM import_batches WHERE tenant_id = :t AND (jsonb_typeof(rows) <> 'array' OR jsonb_array_length(rows) > 0)`, { replacements: { t: tenant.id }, type: 'SELECT' });
    expect(n).toBe(0);
    const audits = await db.query(`SELECT resource FROM audit_logs WHERE tenant_id = :t AND action = 'create' AND resource LIKE 'import.%'`, { replacements: { t: tenant.id }, type: 'SELECT' });
    expect(audits.length).toBe(8);

    // C5 demo 25 Nov: isian Periode kosong, periode dibaca dari kolom berkas; baris tanpa periode tetap ditolak per baris
    up = await upload('tna', 'tna_performance', 'kpi-periode.csv', csv([
      'NIK,Jenis,Key Result,Target,Pencapaian,Periode',
      'E-1001,kpi,Tiket per jam C5,10,8,2026-10',
      'E-1001,kpi,Tiket per jam C5,10,11,',
    ]));
    id = up.body.data.id;
    const c5Map = { ...up.body.data.mapping, metricType: 'Jenis', period: 'Periode' };
    const pv = await request(app).post(`/api/tna/imports/batches/${id}/preview`).set(as('hr')).send({ mapping: c5Map, options: {} });
    expect(pv.status).toBe(200);
    done = await request(app).post(`/api/tna/imports/batches/${id}/commit`).set(as('hr')).send({ mapping: c5Map, options: {} });
    expect(done.status).toBe(200);
    expect(done.body.data.result).toMatchObject({ imported: 1, rejectedCount: 1 });
    const c5 = (await request(app).get('/api/tna/performance').set(as('hr'))).body.data.filter((p) => p.name === 'Tiket per jam C5');
    expect(c5.map((p) => p.period)).toEqual(['2026-10']);

    // PK-U7 (D2): format sederhana lima kolom (ekspor HappyFive), tanpa Jenis Metrik -> okr, kuartal dinormalkan
    up = await upload('tna', 'tna_performance', 'happyfive-sederhana.csv', csv([
      'ID Karyawan,Nama OKR,Target,Realisasi,Periode',
      'E-1001,OKR sederhana A,100,85,Q1 2026',
      'E-1001,OKR sederhana B,100,60,Q1 2026',
      'E-1001,OKR sederhana C,100,90,Q1',
    ]));
    id = up.body.data.id;
    expect(up.body.data.mapping).toMatchObject({ employeeId: 'ID Karyawan', name: 'Nama OKR', target: 'Target', actual: 'Realisasi', period: 'Periode', metricType: null });
    const pvSimple = await request(app).post(`/api/tna/imports/batches/${id}/preview`).set(as('hr')).send({ mapping: up.body.data.mapping, options: {} });
    expect(pvSimple.status).toBe(200);
    expect(pvSimple.body.data).toMatchObject({ valid: 2, rejectedCount: 1 });
    expect(pvSimple.body.data.rejected[0].reason).toMatch(/harus menyertakan tahun/);
    done = await request(app).post(`/api/tna/imports/batches/${id}/commit`).set(as('hr')).send({ mapping: up.body.data.mapping, options: {} });
    expect(done.status).toBe(200);
    expect(done.body.data.result).toMatchObject({ imported: 2, rejectedCount: 1, red: 2 });
    const simple = (await request(app).get('/api/tna/performance').set(as('hr'))).body.data.filter((p) => p.name.startsWith('OKR sederhana'));
    expect(simple.map((p) => [p.name, p.metricType, p.period, p.isMet]).sort()).toEqual([
      ['OKR sederhana A', 'okr', '2026-Q1', false], ['OKR sederhana B', 'okr', '2026-Q1', false],
    ]);
  });

  it('flag dna.development mati: impor kamus berperilaku seperti sebelum B4 (tanpa kolom B4, "Level" = Jenjang, tanpa jenis Job function)', async () => {
    await db.query(`UPDATE feature_flags SET enabled = false WHERE tenant_id = :t AND key = 'dna.development'`, { replacements: { t: other.id } });
    const list = (await request(app).get('/api/dna/imports/templates').set(as('luar'))).body.data;
    expect(list.map((k) => k.key)).not.toContain('dna_job_functions');
    const comp = list.find((k) => k.key === 'dna_competencies');
    expect(comp.fields.map((f) => f.key)).not.toEqual(expect.arrayContaining(['code']));
    expect(comp.fields.map((f) => f.key)).not.toContain('programTier');
    expect((await upload('dna', 'dna_job_functions', 'jf.csv', csv(['Job Role,No,Job Function', 'X,1,Y']), 'luar')).status).toBe(404);
    const up = await upload('dna', 'dna_competencies', 'lama.csv', csv(['Job Role,Kompetensi,Level', 'Lain,Uji,Junior']), 'luar');
    expect(up.status).toBe(201);
    expect(up.body.data.mapping).toMatchObject({ careerLevel: 'Level' });
    expect(up.body.data.mapping.programTier).toBeUndefined();
    const bad = await request(app).post(`/api/dna/imports/batches/${up.body.data.id}/preview`).set(as('luar')).send({ mapping: { jobRole: 'Job Role', name: 'Kompetensi', programTier: 'Level' } });
    expect(bad.status).toBe(400);
  });

  // P-C CP-4 (docs/designs/poc30-pc.md 6.4): kolom opsional Departemen di impor Karyawan
  it('impor Karyawan mengisi departemen; sel kosong null; kolom tidak ada membiarkan nilai lama; lebih dari 255 karakter ditolak', async () => {
    const up = await upload('dna', 'employees', 'dept.csv', csv([
      'ID Karyawan,Nama,Email,Departemen',
      'D-1,Dewi,dewi@imp.test,Platform & Migration',
      'D-2,Doni,doni@imp.test,',
      `D-3,Dina,dina@imp.test,${'x'.repeat(256)}`,
    ]));
    expect(up.body.data.mapping).toMatchObject({ department: 'Departemen' });
    const prev = await request(app).post(`/api/dna/imports/batches/${up.body.data.id}/preview`).set(as('hr')).send({ mapping: up.body.data.mapping });
    expect(prev.body.data.valid).toBe(2);
    expect(prev.body.data.rejected).toEqual([expect.objectContaining({ row: 4, reason: 'Departemen maksimal 255 karakter' })]);
    expect((await request(app).post(`/api/dna/imports/batches/${up.body.data.id}/commit`).set(as('hr')).send({})).status).toBe(200);
    const [rows] = await db.query(`SELECT employee_id AS "employeeId", department FROM users WHERE employee_id IN ('D-1','D-2') ORDER BY employee_id`);
    expect(rows).toEqual([{ employeeId: 'D-1', department: 'Platform & Migration' }, { employeeId: 'D-2', department: null }]);
    // impor ulang tanpa kolom Departemen di berkas membiarkan nilai lama (sel kosong yang dipetakan = null, lihat D-2)
    const again = await upload('dna', 'employees', 'ulang.csv', csv(['ID Karyawan,Nama,Email', 'D-1,Dewi,dewi@imp.test']));
    await request(app).post(`/api/dna/imports/batches/${again.body.data.id}/preview`).set(as('hr')).send({ mapping: again.body.data.mapping });
    expect((await request(app).post(`/api/dna/imports/batches/${again.body.data.id}/commit`).set(as('hr')).send({})).status).toBe(200);
    const [[d1]] = await db.query(`SELECT department FROM users WHERE employee_id = 'D-1'`);
    expect(d1.department).toBe('Platform & Migration');
  });

  it('isolasi tenant dan validasi unggahan', async () => {
    const up = await upload('dna', 'employees', 'k.csv', csv(['ID Karyawan,Nama,Email', 'E-9,Nn,nn@imp.test']));
    // R2-3: baris mentah tersimpan terenkripsi
    const [[raw]] = await db.query('SELECT rows #>> \'{}\' AS rows FROM import_batches WHERE id = :id', { replacements: { id: up.body.data.id } });
    expect(raw.rows).toMatch(/^enc:v1:/);
    expect(raw.rows).not.toContain('nn@imp.test');
    expect(up.body.data.sample[0]).toMatchObject({ Email: 'nn@imp.test' });
    expect((await request(app).get(`/api/dna/imports/batches/${up.body.data.id}`).set(as('luar'))).status).toBe(404);
    expect((await request(app).post(`/api/dna/imports/batches/${up.body.data.id}/commit`).set(as('luar')).send({})).status).toBe(404);
    expect((await request(app).get(`/api/tna/imports/batches/${up.body.data.id}`).set(as('hr'))).status).toBe(404); // beda submodul
    expect((await upload('dna', 'employees', 'k.pdf', Buffer.from('x'))).status).toBe(400);
    expect((await upload('dna', 'tidak_ada', 'k.csv', Buffer.from('a\n1'))).status).toBe(404);
    expect((await request(app).post('/api/dna/imports/employees?filename=a.csv').set(as('hr')).send({ a: 1 })).status).toBe(400);
  });
  it('temuan UAT 10 Des: jabatan dari Tambah jabatan dilengkapi jenjang, kamus per jenjang tetap bisa dinilai, Sahkan mencakup kompetensi inti berjabatan, course EliteMentor dari katalog', async () => {
    const commit = async (sm, kind, name, rows, opts = {}) => {
      const u = await upload(sm, kind, name, await xlsx(rows));
      expect(u.status).toBe(201);
      const pv = await request(app).post(`/api/${sm}/imports/batches/${u.body.data.id}/preview`).set(as('hr')).send(opts);
      const done = await request(app).post(`/api/${sm}/imports/batches/${u.body.data.id}/commit`).set(as('hr')).send(opts);
      return { pv: pv.body.data, done: done.body.data, status: done.status };
    };
    // T3: jabatan tanpa jenjang (seperti Admin > Tambah jabatan), lalu impor Jenjang & program melengkapinya
    const [[jr]] = await db.query(`INSERT INTO lna_job_roles (tenant_id, name) VALUES (:t, 'SD UAT') RETURNING id`, { replacements: { t: tenant.id } });
    let r = await commit('dna', 'dna_job_levels', 'jenjang.xlsx', [['Job Role', 'Jenjang', 'Urutan', 'Program Wajib'], ['SD UAT', 'Junior', 1, 'basic'], ['SD UAT', 'Senior', 2, 'intermediate']]);
    expect(r.status).toBe(200);
    expect(r.done.result).toMatchObject({ imported: 2, jobRoles: 0, jobRolesCompleted: 1 });
    const role = (await request(app).get('/api/dna/job-roles').set(as('hr'))).body.data.find((x) => x.id === jr.id);
    expect(role.levels.map((l) => l.name)).toEqual(['Junior', 'Senior']);
    // jabatan yang sudah berjenjang tetap ditolak
    r = await commit('dna', 'dna_job_levels', 'jenjang2.xlsx', [['Job Role', 'Jenjang'], ['SD UAT', 'Lead']]);
    expect(r.pv.rejected[0].reason).toMatch(/sudah punya jenjang/);

    // karyawan berjenjang
    r = await commit('dna', 'employees', 'k.xlsx', [['ID Karyawan', 'Nama', 'Email', 'Job Role', 'Jenjang'], ['U-1', 'Uji Junior', 'uj@imp.test', 'SD UAT', 'Junior'], ['U-2', 'Uji Senior', 'us@imp.test', 'SD UAT', 'Senior']]);
    expect(r.done.result.imported).toBe(2);
    // T4: kamus per jenjang (nama sama Junior dan Senior) + kompetensi inti berjabatan
    r = await commit('dna', 'dna_competencies', 'kamus.xlsx', [
      ['Job Role', 'Jenjang', 'Jenis', 'Kompetensi', 'Kode', 'Level Program', 'Skor Minimal'],
      ['SD UAT', 'Junior', 'jabatan', 'Incident Intake UAT', 'UI-B1', 'basic', 3],
      ['SD UAT', 'Senior', 'jabatan', 'Incident Intake UAT', 'UI-I1', 'intermediate', 3],
      ['SD UAT', '', 'inti', 'Etika UAT', '', '', 3],
      ['', '', 'inti', 'Integritas UAT', '', '', 3],
    ]);
    expect(r.done.result.imported).toBe(4);
    r = await commit('dna', 'dna_results', 'dna.xlsx', [['ID Karyawan', 'Kompetensi', 'Skor'], ['U-1', 'Incident Intake UAT', 2], ['U-2', 'Incident Intake UAT', 1]]);
    expect(r.pv.rejectedCount).toBe(0);
    const [jrComp] = await db.query(`SELECT u.employee_id, c.code FROM lna_assessments a JOIN lna_competencies c ON c.id = a.competency_id JOIN users u ON u.id = a.user_id
                                       WHERE a.tenant_id = :t AND u.employee_id IN ('U-1', 'U-2') ORDER BY u.employee_id`, { replacements: { t: tenant.id } });
    expect(jrComp).toEqual([{ employee_id: 'U-1', code: 'UI-B1' }, { employee_id: 'U-2', code: 'UI-I1' }]);

    // T2: Sahkan kamus mengesahkan kompetensi inti yang terikat jabatan itu juga
    const ok = await request(app).post(`/api/dna/job-roles/${jr.id}/dictionary/approve`).set(as('hr'));
    expect(ok.body.data.approved).toBe(3);
    const [[left]] = await db.query('SELECT count(*)::int AS n FROM lna_competencies WHERE tenant_id = :t AND job_role_id = :r AND approved_at IS NULL', { replacements: { t: tenant.id, r: jr.id } });
    expect(left.n).toBe(0);
    // Dashboard menghitung kompetensi tanpa approved_at (dashboard/index.js): yang tersisa hanya inti tanpa jabatan
    const sisa = (await stores.dna.listCompetencies(tenant.id)).filter((c) => !c.approvedAt && /UAT$/.test(c.name)).map((c) => c.name);
    expect(sisa).toEqual(['Integritas UAT']);

    // T5: course LMS elitementor tersimpan dengan sumber elitementor; kode yang sama di Moodle tetap baris terpisah
    r = await commit('tna', 'catalog_courses', 'katalog.xlsx', [
      ['Kode Course', 'Judul Course', 'Kompetensi', 'LMS'],
      ['UI-B1', 'Incident Intake (EM)', 'Incident Intake UAT', 'elitementor'],
      ['UI-B1', 'Incident Intake (Moodle)', 'Incident Intake UAT', ''],
    ]);
    expect(r.done.result).toMatchObject({ courses: 2, created: 2 });
    const items = await db.query(`SELECT source, title FROM lna_catalog_items WHERE tenant_id = :t AND external_ref = 'UI-B1' ORDER BY source`, { replacements: { t: tenant.id }, type: 'SELECT' });
    expect(items).toEqual([{ source: 'elitementor', title: 'Incident Intake (EM)' }, { source: 'moodle', title: 'Incident Intake (Moodle)' }]);
  });

  describe('PK-U4 (U-10): dua penyimpanan bersamaan dan peran lewat impor karyawan', () => {
    const commit = (sm, bid, body = {}) => request(app).post(`/api/${sm}/imports/batches/${bid}/commit`).set(as('hr')).send(body);
    const kinerja = (n) => csv(['ID Karyawan,Jenis Metrik,Nama Metrik,Target,Realisasi,Periode', `E-0900,okr,Metrik serentak ${n},90,72,2026-Q3`]);

    it('dua klik Simpan bersamaan pada batch yang sama: satu tersimpan, satu 409, data tidak ganda', async () => {
      const up = await upload('tna', 'tna_performance', 'serentak.csv', kinerja('A'));
      expect(up.status).toBe(201);
      const [a, b] = await Promise.all([commit('tna', up.body.data.id), commit('tna', up.body.data.id)]);
      expect([a.status, b.status].sort()).toEqual([200, 409]);
      const [[n]] = await db.query(`SELECT count(*)::int AS n FROM lna_performance_records WHERE tenant_id = :t AND import_batch_id = :b`,
        { replacements: { t: tenant.id, b: up.body.data.id } });
      expect(n.n).toBe(1);
    });

    it('klaim: batch lain jenis allOrNothing yang sedang disimpan membuat simpan kedua 409 IMPORT_BUSY; klaim kedaluwarsa bisa diambil alih dengan pagar', async () => {
      const up = await upload('tna', 'tna_performance', 'klaim.csv', kinerja('B'));
      const bid = up.body.data.id;
      const [[hr]] = await db.query("SELECT id FROM users WHERE email = 'hr@imp.test'");
      // klaim pertama hidup -> klaim kedua pada batch sama gagal (busy)
      const first = await stores.imports.claim(tenant.id, bid, hr.id);
      expect(first.ok).toBe(true);
      expect(await stores.imports.claim(tenant.id, bid, hr.id)).toEqual({ ok: false, reason: 'busy' });
      expect((await commit('tna', bid)).body.error.code).toBe('IMPORT_BUSY');
      // klaim dibuat kedaluwarsa (proses mati): pemanggil baru mengambil alih; penulisan akhir pemilik lama ditolak pagar
      await db.query(`UPDATE import_batches SET claimed_at = claimed_at - interval '20 minutes' WHERE id = :b`, { replacements: { b: bid } });
      const stale = (await db.query('SELECT claimed_at::text AS c FROM import_batches WHERE id = :b', { replacements: { b: bid }, type: 'SELECT' }))[0].c;
      const second = await stores.imports.claim(tenant.id, bid, hr.id);
      expect(second.ok).toBe(true);
      expect(await stores.imports.markCommitted(tenant.id, bid, hr.id, stale, {})).toBeNull();
      await stores.imports.release(tenant.id, bid, hr.id, stale); // token lama tidak melepas klaim baru
      expect((await commit('tna', bid)).body.error.code).toBe('IMPORT_BUSY');
      await stores.imports.release(tenant.id, bid, hr.id, second.claimedAt);
      expect((await commit('tna', bid)).status).toBe(200);
      expect((await commit('tna', bid)).body.error.code).toBe('INVALID_STATE');
    });

    it('U-10 dua admin, dua batch jenis sama: selama batch pertama diklaim, simpan batch kedua lewat rute 409 IMPORT_BUSY (semua jenis eksklusif)', async () => {
      const mk = async (name) => (await upload('tna', 'tna_performance', name, kinerja(name))).body.data.id;
      const [x, y] = [await mk('x.csv'), await mk('y.csv')];
      const [[hr]] = await db.query("SELECT id FROM users WHERE email = 'hr@imp.test'");
      const cx = await stores.imports.claim(tenant.id, x, hr.id, { exclusive: true });
      expect(cx.ok).toBe(true);
      const busy = await commit('tna', y);
      expect([busy.status, busy.body.error?.code]).toEqual([409, 'IMPORT_BUSY']);
      const [[n]] = await db.query('SELECT count(*)::int AS n FROM lna_performance_records WHERE tenant_id = :t AND import_batch_id = :b', { replacements: { t: tenant.id, b: y } });
      expect(n.n).toBe(0);
      await stores.imports.release(tenant.id, x, hr.id, cx.claimedAt);
      expect((await commit('tna', y)).status).toBe(200);
    });

    it('galat validasi setelah klaim melepas klaim (batch bisa disimpan lagi setelah pemetaan diperbaiki)', async () => {
      const up = await upload('tna', 'tna_performance', 'salah.csv', kinerja('C'));
      const bid = up.body.data.id;
      expect((await commit('tna', bid, { mapping: { employeeId: 'Tidak Ada' } })).status).toBe(400);
      const [[row]] = await db.query('SELECT claimed_by FROM import_batches WHERE id = :b', { replacements: { b: bid } });
      expect(row.claimed_by).toBeNull();
      expect((await commit('tna', bid)).status).toBe(200);
    });

    it('impor karyawan yang mengganti peran: audit user.role dari/ke, dan izin temuan non-training atasan dicabut', async () => {
      const [[spv]] = await db.query(
        `INSERT INTO users (tenant_id, email, name, employee_id, role, status) VALUES (:t, 'spvx@imp.test', 'Spv X', 'E-SPVX', 'supervisor', 'active') RETURNING id`,
        { replacements: { t: tenant.id } });
      const [[hr]] = await db.query("SELECT id FROM users WHERE email = 'hr@imp.test'");
      await db.query('INSERT INTO lna_non_training_grants (tenant_id, supervisor_id, granted_by) VALUES (:t, :s, :g)', { replacements: { t: tenant.id, s: spv.id, g: hr.id } });
      const up = await upload('tna', 'employees', 'karyawan-peran.csv', csv(['ID Karyawan,Nama,Email,Peran', 'E-SPVX,Spv X,spvx@imp.test,karyawan']));
      expect((await commit('tna', up.body.data.id)).status).toBe(200);
      const log = await db.query(`SELECT meta FROM audit_logs WHERE tenant_id = :t AND resource = 'user.role' ORDER BY id`, { replacements: { t: tenant.id }, type: 'SELECT' });
      expect(log.at(-1).meta).toMatchObject({ userId: spv.id, employeeId: 'E-SPVX', from: 'supervisor', to: 'learner', via: 'import', batchId: up.body.data.id });
      const [[g]] = await db.query('SELECT revoked_at FROM lna_non_training_grants WHERE supervisor_id = :s', { replacements: { s: spv.id } });
      expect(g.revoked_at).not.toBeNull();
    });
  });
});
