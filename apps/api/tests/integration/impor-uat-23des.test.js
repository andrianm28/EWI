// UAT 23 Des: berkas karyawan + OKR di luar template ELGOS lewat alur unggah -> pratinjau -> simpan (Postgres).
const request = require('supertest');
const ExcelJS = require('exceljs');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { makeConfig, sessionSigner } = require('../helpers');

const run = process.env.DATABASE_URL ? describe : describe.skip;

run('Impor UAT 23 Des: berkas HR di luar template (Postgres)', () => {
  let db; let app; let tenant; let tok;
  async function xlsx(rows, fmt) {
    const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Data');
    rows.forEach((r) => ws.addRow(r));
    if (fmt) fmt(ws);
    return Buffer.from(await wb.xlsx.writeBuffer());
  }
  async function commit(sm, kind, rows, fmt, opts = {}) {
    const as = { Authorization: `Bearer ${tok}` };
    const up = await request(app).post(`/api/${sm}/imports/${kind}?filename=data.xlsx`).set(as).set('Content-Type', 'application/octet-stream').send(await xlsx(rows, fmt));
    expect(up.status).toBe(201);
    const pv = await request(app).post(`/api/${sm}/imports/batches/${up.body.data.id}/preview`).set(as).send(opts);
    expect(pv.status).toBe(200);
    const done = await request(app).post(`/api/${sm}/imports/batches/${up.body.data.id}/commit`).set(as).send(opts);
    return { up: up.body.data, pv: pv.body.data, done: done.body.data, status: done.status };
  }

  beforeAll(async () => {
    const config = makeConfig();
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    const stores = createStores(db);
    app = createApp({ config, stores });
    const tokens = sessionSigner(config, stores.authSessions);
    [[tenant]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:s, 'Impor UAT 23 Des') RETURNING id`, { replacements: { s: `u23-${Date.now()}` } });
    const [[hr]] = await db.query(`INSERT INTO users (tenant_id, email, name, employee_id, role, status) VALUES (:t, 'hr@u23.test', 'HR', 'X-HR', 'hr_admin', 'active') RETURNING id`, { replacements: { t: tenant.id } });
    tok = await tokens.sign({ id: hr.id, tenantId: tenant.id, role: 'hr_admin', email: 'hr@u23.test' });
    await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')`, { replacements: { t: tenant.id } });
    await db.query(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, 'module.dna', true), (:t, 'module.tna', true)`, { replacements: { t: tenant.id } });
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id = :id', { replacements: { id: tenant.id }, transaction });
    });
    await db.close();
  });

  it('karyawan: baris judul laporan, NIK angka, kolom Role berisi jabatan, Atasan berisi nama -> tersimpan lengkap', async () => {
    await commit('dna', 'dna_job_levels', [['Job Role', 'Jenjang', 'Urutan'], ['Service Desk L1', 'Junior', 1], ['Service Desk L1', 'Senior', 2]]);
    const r = await commit('tna', 'employees', [
      ['Laporan Data Karyawan'], ['Dicetak 22/12/2026'],
      ['NIK', 'Nama', 'Email', 'Role', 'Grade', 'Atasan'],
      [91001, 'Atasan Satu', 'atasan1@u23.test', 'Service Desk L1', 'Senior', ''],
      [91002, 'Staf Dua', 'staf2@u23.test', 'Service Desk L1', 'Junior', 'atasan satu'],
    ]);
    expect(r.pv.rejectedCount).toBe(0);
    expect(r.status).toBe(200);
    const [rows] = await db.query(`SELECT u.employee_id, s.employee_id AS sup, jr.name AS jr, cl.name AS lvl FROM users u
      LEFT JOIN users s ON s.id = u.supervisor_id LEFT JOIN lna_job_roles jr ON jr.id = u.job_role_id LEFT JOIN lna_career_levels cl ON cl.id = u.career_level_id
      WHERE u.tenant_id = :t AND u.employee_id LIKE '9100%' ORDER BY u.employee_id`, { replacements: { t: tenant.id } });
    expect(rows).toEqual([
      { employee_id: '91001', sup: null, jr: 'Service Desk L1', lvl: 'Senior' },
      { employee_id: '91002', sup: '91001', jr: 'Service Desk L1', lvl: 'Junior' },
    ]);
  });

  it('impor ulang tanpa kolom Peran/Jabatan: atasan tetap atasan, jabatan dan jenjang tidak dikosongkan', async () => {
    await db.query(`UPDATE users SET role = 'supervisor' WHERE tenant_id = :t AND employee_id = '91001'`, { replacements: { t: tenant.id } });
    const r = await commit('tna', 'employees', [['NIK', 'Nama', 'Email'], [91001, 'Atasan Satu', 'atasan1@u23.test']]);
    expect(r.status).toBe(200);
    expect(r.done.result).toMatchObject({ imported: 1, rolesChanged: 0 });
    const [[u]] = await db.query(`SELECT u.role, jr.name AS jr, cl.name AS lvl FROM users u LEFT JOIN lna_job_roles jr ON jr.id = u.job_role_id
      LEFT JOIN lna_career_levels cl ON cl.id = u.career_level_id WHERE u.tenant_id = :t AND u.employee_id = '91001'`, { replacements: { t: tenant.id } });
    expect(u).toEqual({ role: 'supervisor', jr: 'Service Desk L1', lvl: 'Senior' });
  });

  it('OKR: sel persen dan periode tanggal Excel tersimpan sebagai 72 dan 2026-11', async () => {
    const r = await commit('tna', 'tna_performance', [
      ['NIK', 'Goal', 'Target', 'Current', 'Periode'],
      [91002, 'SLA respons P2', 1, 0.72, new Date(Date.UTC(2026, 10, 1))],
    ], (ws) => { ws.getCell('C2').numFmt = '0%'; ws.getCell('D2').numFmt = '0%'; ws.getCell('E2').numFmt = 'mmm-yy'; });
    expect(r.pv.rejectedCount).toBe(0);
    expect(r.status).toBe(200);
    const [[rec]] = await db.query(`SELECT target::float, actual::float, period, is_met FROM lna_performance_records WHERE tenant_id = :t`, { replacements: { t: tenant.id } });
    expect(rec).toEqual({ target: 100, actual: 72, period: '2026-11', is_met: false });
  });
});
