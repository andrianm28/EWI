// RV-3.19 (Postgres): temuan yang sama memberi urutan yang sama di Training Needs, dashboard, dan Library modul.
// Angka harapan dihitung tangan dari rumus di docs/designs/rv-3-19-prioritas-pelatihan.md bagian 3.
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { makeConfig, sessionSigner } = require('../helpers');

const run = process.env.DATABASE_URL ? describe : describe.skip;

run('Prioritas Training Needs menurut BT-30 (Postgres)', () => {
  let db; let app; let stores; let tenantId; let hr;
  const get = (path) => request(app).get(path).set(hr);
  const q = async (sql, replacements) => (await db.query(sql, { replacements: { t: tenantId, ...replacements } }))[0];
  const TENGGAT = Date.UTC(2026, 10, 30) / 86400000; // tenggat disimpan sebagai nomor hari sejak 1970

  // [kebutuhan, jenis, kepentingan, nomor karyawan yang meleset, target kinerja mereka atau null]
  const KEBUTUHAN = [
    ['Kerapian tiket', 'job', 3, [1, 2, 3, 4, 5, 6], { valueType: 'persen', target: 100, actual: 95 }], // 6 x 5% x 3 = 0,9
    ['Serah terima shift', 'job', 4, [4, 5], { valueType: 'angka', target: 80, actual: 60 }], // 2 x 25% x 4 = 2
    ['Laporan bulanan', 'job', 5, [3], { valueType: 'tenggat', direction: 'lower', target: TENGGAT, actual: TENGGAT + 45 }], // 45/90 x 5 = 2,5
    ['Analisis akar masalah', 'job', 5, [1, 2], { valueType: 'persen', target: 100, actual: 70 }], // 2 x 30% x 5 = 3
    ['Komunikasi', 'core', 3, [1, 2], null], // tanpa target: 2 x 25% x 3 x pengali inti 3 = 4,5
  ];
  const TANPA_KOMPETENSI = 'Bahasa Inggris teknis'; // 1 orang, tanpa target dan tanpa kepentingan: 25% x 3 = 0,75

  beforeAll(async () => {
    const config = makeConfig();
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    stores = createStores(db);
    app = createApp({ config, stores });
    const [tenant] = await q(`INSERT INTO tenants (slug, name, settings) VALUES (:slug, 'Prioritas uji', :settings) RETURNING id`, {
      slug: `prioritas-${Date.now()}`, settings: JSON.stringify({ tna: { pareto: { coreMultiplier: 3 } } }),
    });
    tenantId = tenant.id;
    await q(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')`);
    await q(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, 'module.tna', true), (:t, 'module.li', true), (:t, 'dashboard.main', true)`);
    const [role] = await q(`INSERT INTO lna_job_roles (tenant_id, name) VALUES (:t, 'Service Delivery L1') RETURNING id`);
    const addUser = async (key, userRole) => (await q(
      `INSERT INTO users (tenant_id, email, name, employee_id, role, status, job_role_id) VALUES (:t, :email, :key, :key, :userRole, 'active', :role) RETURNING id`,
      { email: `${key}@prioritas.test`, key, userRole, role: role.id },
    ))[0].id;
    const hrId = await addUser('hr', 'hr_admin');
    hr = { Authorization: `Bearer ${await sessionSigner(config, stores.authSessions).sign({ id: hrId, tenantId, role: 'hr_admin', email: 'hr@prioritas.test' })}` };
    const karyawan = [];
    for (let i = 1; i <= 6; i += 1) karyawan.push(await addUser(`L1-0${i}`, 'learner'));
    const [project] = await q(`INSERT INTO lna_projects (tenant_id, name) VALUES (:t, 'Pilot') RETURNING id`);
    const finding = (f) => stores.tna.insertFinding(tenantId, { projectId: project.id, category: 'training', reviewStatus: 'approved', ...f });

    const modul = ['Kode Modul,Nama Modul,Level,Rumpun,Tujuan,Jabatan,Kompetensi,Tipe Butir,Butir'];
    for (const [name, kind, importance, orang, metrik] of KEBUTUHAN) {
      const competency = await stores.dna.createCompetency(tenantId, { jobRoleId: role.id, careerLevelId: null, kind, name, definition: null, indicators: [], source: 'dacum', requiredScore: 3, importance });
      for (const no of orang) {
        const userId = karyawan[no - 1];
        const [record] = metrik ? await q(
          `INSERT INTO lna_performance_records (tenant_id, user_id, metric_type, name, target, actual, is_met, period, value_type, direction)
           VALUES (:t, :userId, 'kpi', :name, :target, :actual, false, '2026-Q4', :valueType, :direction) RETURNING id`,
          { userId, name, direction: 'higher', ...metrik },
        ) : [];
        await finding({ userId, competencyId: competency.id, title: `Temuan ${name} ${no}`, performanceRecordId: record?.id });
      }
      modul.push(`M-${modul.length},Modul ${name},basic,Technical,,Service Delivery L1,${name},K,Butir ${name}`);
    }
    await finding({ userId: karyawan[5], competencyId: null, title: TANPA_KOMPETENSI });

    const up = await request(app).post('/api/li/imports/li_modules?filename=modul.csv').set(hr).set('Content-Type', 'application/octet-stream').send(Buffer.from(`${modul.join('\n')}\n`));
    const done = await request(app).post(`/api/li/imports/batches/${up.body.data.id}/commit`).set(hr).send({});
    expect(done.body.data.result).toMatchObject({ modules: KEBUTUHAN.length, rejectedCount: 0 });
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id = :t', { replacements: { t: tenantId }, transaction });
    });
    await db.close();
  });

  // Total skor 13,65. Rumus lama menaruh Kerapian tiket (6 orang meleset 5%) di puncak
  const HARAPAN = [
    ['Komunikasi', 2, 4.5, 0.33, 0.33],
    ['Analisis akar masalah', 2, 3, 0.22, 0.55],
    ['Laporan bulanan', 1, 2.5, 0.18, 0.73],
    ['Serah terima shift', 2, 2, 0.15, 0.88],
    ['Kerapian tiket', 6, 0.9, 0.07, 0.95],
    [TANPA_KOMPETENSI, 1, 0.75, 0.05, 1],
  ];
  const rows = (list) => list.map((r) => [r.label, r.people, r.score, r.share, r.cumulativeShare]);

  it('Training Needs: besar meleset x jumlah orang x kepentingan, dengan pengali inti dari setelan organisasi', async () => {
    const res = await get('/api/tna/pareto');
    expect(res.status).toBe(200);
    expect(res.body.formula).toEqual({ useMiss: true, useImportance: true, coreMultiplier: 3 });
    expect(rows(res.body.data)).toEqual(HARAPAN);
  });

  it('dashboard: baris dan angkanya sama dengan Training Needs', async () => {
    const res = await get('/api/dashboard');
    expect(res.status).toBe(200);
    expect(rows(res.body.data.pareto.rows)).toEqual(HARAPAN);
  });

  it('Library modul: urutan modul prioritas sama; temuan tanpa kompetensi tidak bisa ditautkan ke modul', async () => {
    const res = await get('/api/li/modules?priority=pareto');
    expect(res.status).toBe(200);
    expect(res.body.data.map((m) => [m.priority.rank, m.priority.label])).toEqual([[1, 'Komunikasi'], [2, 'Analisis akar masalah'], [3, 'Laporan bulanan']]);
    expect(res.body.pareto).toMatchObject({ available: true, count: 3, unlinkedFindings: 1 });
  });
});
