// Unggahan OKR wajib rinci per butir lewat unggah -> pratinjau (Postgres), docs/designs/okr-per-butir.md.
const request = require('supertest');
const ExcelJS = require('exceljs');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { makeConfig, sessionSigner } = require('../helpers');

const run = process.env.DATABASE_URL ? describe : describe.skip;

run('OKR per butir (Postgres)', () => {
  let db; let app; let tenant; let tok;
  const as = () => ({ Authorization: `Bearer ${tok}` });
  async function xlsx(rows) {
    const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Data');
    rows.forEach((r) => ws.addRow(r));
    return Buffer.from(await wb.xlsx.writeBuffer());
  }
  async function preview(rows) {
    const up = await request(app).post('/api/tna/imports/tna_performance?filename=okr.xlsx').set(as()).set('Content-Type', 'application/octet-stream').send(await xlsx(rows));
    expect(up.status).toBe(201);
    return request(app).post(`/api/tna/imports/batches/${up.body.data.id}/preview`).set(as()).send({});
  }

  beforeAll(async () => {
    const config = makeConfig();
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    const stores = createStores(db);
    app = createApp({ config, stores });
    const tokens = sessionSigner(config, stores.authSessions);
    [[tenant]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:s, 'OKR per butir') RETURNING id`, { replacements: { s: `okrb-${Date.now()}` } });
    const [[hr]] = await db.query(`INSERT INTO users (tenant_id, email, name, employee_id, role, status) VALUES (:t, 'hr@okrb.test', 'HR', 'X-HR', 'hr_admin', 'active') RETURNING id`, { replacements: { t: tenant.id } });
    for (const [e, n] of [['K-1', 'Satu'], ['K-2', 'Dua']]) {
      await db.query(`INSERT INTO users (tenant_id, email, name, employee_id, role, status) VALUES (:t, :m, :n, :e, 'learner', 'active')`, { replacements: { t: tenant.id, m: `${e.toLowerCase()}@okrb.test`, n, e } });
    }
    tok = await tokens.sign({ id: hr.id, tenantId: tenant.id, role: 'hr_admin', email: 'hr@okrb.test' });
    await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')`, { replacements: { t: tenant.id } });
    await db.query(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, 'module.tna', true)`, { replacements: { t: tenant.id } });
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id = :id', { replacements: { id: tenant.id }, transaction });
    });
    await db.close();
  });

  it('OB-4: pratinjau menyebut butir tercapai dan belum, dan status tiap contoh baris', async () => {
    const pv = await preview([
      ['ID Karyawan', 'Nama OKR', 'Target', 'Realisasi', 'Periode'],
      ['K-1', 'Tiket P2 selesai tepat waktu', 90, 95, 'Q4 2026'],
      ['K-1', 'Laporan insiden tepat waktu', 100, 80, 'Q4 2026'],
      ['K-2', 'Tiket P2 selesai tepat waktu', 90, 70, 'Q4 2026'],
    ]);
    expect(pv.status).toBe(200);
    expect(pv.body.data.summary).toBe('3 butir OKR untuk 2 karyawan: 1 tercapai, 2 belum tercapai.');
    expect(pv.body.data.sample.map((s) => s.status)).toEqual(['Tercapai', 'Belum tercapai', 'Belum tercapai']);
  });

  it('OB-1 dan OB-2: berkas satu nilai per orang ditolak dengan pesan per butir', async () => {
    let pv = await preview([['Email', 'Nama', 'Skor OKR', 'Quarter'], ['k-1@okrb.test', 'Satu', 80, 'Q4 2026'], ['k-2@okrb.test', 'Dua', 90, 'Q4 2026']]);
    expect(pv.status).toBe(400);
    expect(pv.body.error.message).toMatch(/wajib rinci per butir/);
    pv = await preview([['ID Karyawan', 'Nama OKR', 'Target', 'Realisasi', 'Periode'], ['K-1', 'Pencapaian Q4', 100, 80, 'Q4 2026'], ['K-2', 'Pencapaian Q4', 100, 90, 'Q4 2026']]);
    expect(pv.status).toBe(200);
    expect(pv.body.data.valid).toBe(0);
    expect(pv.body.data.rejected.map((r) => r.reason)).toEqual([expect.stringMatching(/bukan nama butir/), expect.stringMatching(/bukan nama butir/)]);
  });
});
