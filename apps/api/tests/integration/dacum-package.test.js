// PK-U3: Paket DACUM di Postgres (docs/designs/pk-u3-paket-dacum.md bagian 5-7 dan 11).
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { memoryMailer } = require('../../src/integrations/mailer');
const { makeConfig, sessionSigner } = require('../helpers');
const ExcelJS = require('exceljs');
const { writePackage } = require('../../src/modules/dacum/workbook');

const run = process.env.DATABASE_URL ? describe : describe.skip;
const ADMIN = '/api/tenant-admin/dacum-package';
const HR = '/api/dna/dacum-package';
const FLAGS = ['admin.tenant', 'module.dna', 'module.li', 'dna.development', 'dna.dacum_package'];

/** Paket sintetis (bukan DACUM asli; repo publik). */
function paket(over = {}) {
  return {
    jobRole: { name: 'Engineer Layanan Uji', division: 'Layanan', description: null },
    levels: [{ name: 'Junior', programTier: 'basic' }, { name: 'Senior', programTier: 'intermediate' }, { name: 'Lead', programTier: 'advanced' }],
    jobFunctions: [{ order: 1, name: 'Menyiapkan layanan' }, { order: 2, name: 'Menangani insiden' }],
    competencies: [
      { code: 'UJ-B1', name: 'Memahami kontrak', kind: 'job', stream: 'Teknis', programTier: 'basic', definition: 'Kontrak dan SLA', indicators: ['SOW', 'SLA'], requiredScore: 3, importance: 3, jobFunctions: [1] },
      { code: 'UJ-I1', name: 'Menangani eskalasi', kind: 'job', stream: 'Teknis', programTier: 'intermediate', definition: 'Eskalasi insiden', indicators: ['Matriks'], requiredScore: 3, importance: 4, jobFunctions: [2] },
      { code: 'UJ-A1', name: 'Memimpin pemulihan', kind: 'job', stream: 'Teknis', programTier: 'advanced', definition: 'Pemulihan layanan', indicators: [], requiredScore: 3, importance: 5, jobFunctions: [1, 2] },
    ],
    modules: [
      { code: 'UJ-B1', name: 'Memahami kontrak', level: 'basic', stream: 'Teknis', objective: 'Kontrak dan SLA', items: [{ kind: 'K', text: 'Isi SOW' }, { kind: 'S', text: 'Membaca SLA' }] },
      { code: 'UJ-I1', name: 'Menangani eskalasi', level: 'intermediate', stream: 'Teknis', objective: 'Eskalasi insiden', items: [{ kind: 'K', text: 'Matriks eskalasi' }] },
    ],
    ...over,
  };
}

async function xlsx(sheets) {
  const wb = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) { const ws = wb.addWorksheet(name); rows.forEach((r) => ws.addRow(r)); }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
/** Form DACUM layout ETA sintetis. */
const dacumEta = () => xlsx({
  'Tool 1 - JCM': [['JOB ROLE', 'JOB FUNCTIONS'], ['Engineer', 1, 'Menyiapkan layanan pelanggan'], ['Engineer', 2, 'Menangani insiden']],
  'Tool 2 - LC KSA Consolidation': [
    ['LEVEL', 'COURSE', 'SUB STREAMING', 'KSA', 'CONTEXT', 'CODING', 'LEARNING TOPIC', 'LEARNING OBJECTIVE'],
    ['Basic', 'EK-B1', 'Teknis', 'K', 'Isi kontrak SOW', '1.1.a', 'Fondasi Layanan', 'Memahami kontrak'],
    ['Basic', 'EK-I1', 'Teknis', 'S', 'Eskalasi insiden', '2.1.a', 'Eskalasi', 'Mengelola eskalasi'],
  ],
});
const dacumLain = () => xlsx({ 'Form lain': [['Tugas', 'Pengetahuan'], ['Menyiapkan server', 'Linux dasar']] });

run('Paket DACUM PK-U3 (Postgres)', () => {
  let db; let app; let stores; let tokens; let A; let B;
  const tok = {};
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });
  const upload = async (pkg, who = 'admin', base = ADMIN, filename = 'paket.xlsx') => request(app)
    .post(`${base}?filename=${encodeURIComponent(filename)}`).set(as(who)).set('Content-Type', 'application/octet-stream').send(await writePackage(pkg));
  const commit = (id, who = 'admin', base = ADMIN) => request(app).post(`${base}/${id}/commit`).set(as(who)).send({});
  const convert = async (buffer, jobRole, who = 'admin', theApp = app) => request(theApp)
    .post(`${ADMIN}/convert?jobRole=${encodeURIComponent(jobRole)}&filename=dacum.xlsx`).set(as(who)).set('Content-Type', 'application/octet-stream').send(buffer);
  async function waitJob(id, who = 'admin', theApp = app) {
    for (let i = 0; i < 100; i += 1) {
      const res = await request(theApp).get(`${ADMIN}/convert/${id}`).set(as(who));
      if (res.status !== 200 || res.body.data.status !== 'running') return res;
      await new Promise((r) => { setTimeout(r, 20); });
    }
    throw new Error('tugas tidak selesai');
  }
  const roleByName = async (tenantId, name) => (await stores.dna.listJobRoles(tenantId)).find((r) => r.name === name);

  async function addUser(tenantId, key, role) {
    const [[row]] = await db.query(
      `INSERT INTO users (tenant_id, email, name, role, status) VALUES (:t, :email, :name, :role, 'active') RETURNING id`,
      { replacements: { t: tenantId, email: `${key}@u3.test`, name: key, role } });
    tok[key] = await tokens.sign({ id: row.id, tenantId, role, email: `${key}@u3.test` });
    return row.id;
  }
  const setFlag = (tenantId, key, enabled) => db.query(
    `INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, :key, :enabled) ON CONFLICT (tenant_id, key) DO UPDATE SET enabled = EXCLUDED.enabled`,
    { replacements: { t: tenantId, key, enabled } });

  beforeAll(async () => {
    const config = makeConfig();
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    stores = createStores(db);
    app = createApp({ config, stores, mailer: memoryMailer() });
    tokens = sessionSigner(config, stores.authSessions);
    const slug = `u3-${Date.now()}`;
    [[A]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Tenant A') RETURNING id`, { replacements: { slug } });
    [[B]] = await db.query(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Tenant B') RETURNING id`, { replacements: { slug: `${slug}-b` } });
    for (const t of [A, B]) {
      await db.query(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')`, { replacements: { t: t.id } });
      for (const f of FLAGS) await setFlag(t.id, f, true);
    }
    await addUser(A.id, 'admin', 'tenant_admin');
    await addUser(A.id, 'hr', 'hr_admin');
    await addUser(A.id, 'staf', 'learner');
    await addUser(B.id, 'adminB', 'tenant_admin');
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id IN (:ids)', { replacements: { ids: [A.id, B.id] }, transaction });
    });
    await db.close();
  });

  it('unggah -> pratinjau -> simpan membuat jabatan, 3 jenjang, job function, kamus, dan modul tertaut', async () => {
    const up = await upload(paket());
    expect(up.status).toBe(201);
    const { batch, preview } = up.body.data;
    expect(preview).toMatchObject({ isNewJobRole: true, canCommit: true, errors: [] });
    expect(preview.summary).toMatchObject({ jobRole: 'baru', levels: { created: 3 }, jobFunctions: { created: 2 }, competencies: { created: 3 }, modules: { created: 2 }, items: 3, pendingApproval: 3 });

    const ok = await commit(batch.id);
    expect(ok.status).toBe(200);
    expect(ok.body.data.batch.status).toBe('committed');
    const role = await roleByName(A.id, 'Engineer Layanan Uji');
    expect(role.levels.map((l) => [l.name, l.levelOrder, l.requiredProgramTier])).toEqual([['Junior', 0, 'basic'], ['Senior', 1, 'intermediate'], ['Lead', 2, 'advanced']]);
    const comps = await stores.dna.listJobCompetencies(A.id, role.id);
    expect(comps.map((c) => [c.code, c.source, c.approvedAt])).toEqual([['UJ-A1', 'dacum', null], ['UJ-B1', 'dacum', null], ['UJ-I1', 'dacum', null]]);
    const fns = await stores.dna.listJobFunctions(A.id, role.id);
    expect(fns.map((f) => [f.order, f.competencyIds.length])).toEqual([[1, 2], [2, 2]]);
    const mods = (await stores.li.listModules(A.id)).filter((m) => m.code.startsWith('UJ-'));
    expect(mods.map((m) => [m.code, m.items.length, m.jobRoles.map((j) => j.id), m.competencyKeys])).toEqual([
      ['UJ-B1', 2, [role.id], ['memahami kontrak']], ['UJ-I1', 1, [role.id], ['menangani eskalasi']],
    ]);

    // ringkasan Admin menampilkan berkas paket di kartu Model kompetensi
    const sum = await request(app).get('/api/tenant-admin/imports/summary').set(as('admin'));
    const row = sum.body.data.competencyModel.find((x) => x.jobRoleId === role.id);
    expect(row.lastImport).toMatchObject({ filename: 'paket.xlsx', imported: 3 });

    // simpan ulang yang sama: tidak ada perubahan, tetap tercatat
    const again = await upload(paket());
    expect(again.body.data.preview.summary).toMatchObject({ jobRole: 'ada', levels: { created: 0, unchanged: 3 }, jobFunctions: { created: 0, updated: 0, unchanged: 2 }, competencies: { created: 0, updated: 0, unchanged: 3 }, modules: { created: 0, updated: 0, unchanged: 2 }, pendingApproval: 0 });
    expect((await commit(again.body.data.batch.id)).status).toBe(200);
    expect(await commit(again.body.data.batch.id)).toMatchObject({ status: 409 });
  });

  it('jabatan 2 jenjang + paket 3 jenjang: jenjang ke-3 ditambah di atas', async () => {
    await stores.dna.createJobRole(A.id, { name: 'Jabatan Dua Jenjang', levels: [{ name: 'Junior', programTier: 'basic' }, { name: 'Senior', programTier: 'intermediate' }] });
    const up = await upload(paket({ jobRole: { name: 'jabatan dua jenjang' }, modules: [] }));
    expect(up.body.data.preview.summary.levels).toEqual({ created: 1, updated: 0, unchanged: 2 });
    expect((await commit(up.body.data.batch.id)).status).toBe(200);
    const role = await roleByName(A.id, 'Jabatan Dua Jenjang');
    expect(role.levels.map((l) => [l.name, l.levelOrder])).toEqual([['Junior', 0], ['Senior', 1], ['Lead', 2]]);
  });

  it('kompetensi berubah: pengesahan direset dan versi naik', async () => {
    const role = await roleByName(A.id, 'Engineer Layanan Uji');
    await stores.dna.approveDictionary(A.id, role.id, null);
    const p = paket();
    p.competencies[0] = { ...p.competencies[0], definition: 'Kontrak, SLA, dan SOW' };
    const up = await upload(p);
    expect(up.body.data.preview.summary.competencies).toEqual({ created: 0, updated: 1, unchanged: 2 });
    expect((await commit(up.body.data.batch.id)).status).toBe(200);
    const comps = await stores.dna.listJobCompetencies(A.id, role.id);
    const b1 = comps.find((c) => c.code === 'UJ-B1');
    expect(b1).toMatchObject({ definition: 'Kontrak, SLA, dan SOW', approvedAt: null, version: 2 });
    expect(comps.find((c) => c.code === 'UJ-I1').approvedAt).not.toBeNull();
  });

  it('paket bergalat: simpan ditolak 400 PACKAGE_INVALID dan tidak ada yang tersimpan', async () => {
    const p = paket({ jobRole: { name: 'Jabatan Galat' } });
    p.competencies[1] = { ...p.competencies[1], jobFunctions: [9] };
    const up = await upload(p);
    expect(up.body.data.preview.canCommit).toBe(false);
    expect(up.body.data.preview.errors).toEqual([expect.objectContaining({ sheet: 'Kamus', message: 'Job function nomor 9 tidak ada' })]);
    const res = await commit(up.body.data.batch.id);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('PACKAGE_INVALID');
    expect(await roleByName(A.id, 'Jabatan Galat')).toBeUndefined();
  });

  it('kegagalan di tengah simpan membatalkan seluruh paket', async () => {
    const broken = { ...stores, li: { ...stores.li, upsertModules: async () => { throw new Error('modul gagal'); } } };
    const brokenApp = createApp({ config: makeConfig(), stores: broken, mailer: memoryMailer() });
    const up = await upload(paket({ jobRole: { name: 'Jabatan Rollback' } }));
    const res = await request(brokenApp).post(`${ADMIN}/${up.body.data.batch.id}/commit`).set(as('admin')).send({});
    expect(res.status).toBe(500);
    expect(await roleByName(A.id, 'Jabatan Rollback')).toBeUndefined();
    expect((await stores.imports.get(A.id, up.body.data.batch.id)).status).toBe('uploaded');
  });

  it('modul bersama dua jabatan mempertahankan tautan lama dan memberi peringatan', async () => {
    const first = await roleByName(A.id, 'Engineer Layanan Uji');
    const mod0 = paket().modules[0];
    const p = paket({ jobRole: { name: 'Jabatan Kedua' }, modules: [{ ...mod0, items: [...mod0.items, { kind: 'A', text: 'Teliti' }] }] });
    p.competencies = p.competencies.map((c) => ({ ...c, code: c.code.replace('UJ-', 'UK-') }));
    p.competencies[0].code = 'UJ-B1';
    const up = await upload(p);
    expect(up.body.data.preview.warnings).toEqual(expect.arrayContaining([expect.objectContaining({ sheet: 'Modul', message: expect.stringContaining('Engineer Layanan Uji') })]));
    expect((await commit(up.body.data.batch.id)).status).toBe(200);
    const second = await roleByName(A.id, 'Jabatan Kedua');
    const mod = (await stores.li.listModules(A.id)).find((m) => m.code === 'UJ-B1');
    expect(mod.jobRoles.map((j) => j.id).sort()).toEqual([first.id, second.id].sort());
    const [[{ n }]] = await db.query('SELECT count(*)::int AS n FROM li_module_competencies WHERE module_id = :id', { replacements: { id: mod.id } });
    expect(n).toBe(2);
  });

  it('HR memakai jalur /api/dna; karyawan ditolak di kedua jalur', async () => {
    expect((await upload(paket({ jobRole: { name: 'Jabatan HR' } }), 'hr', HR)).status).toBe(201);
    expect((await upload(paket(), 'staf', HR)).status).toBe(403);
    expect((await upload(paket(), 'staf', ADMIN)).status).toBe(403);
    expect((await upload(paket(), 'hr', ADMIN)).status).toBe(403);
  });

  it('template bisa diunduh', async () => {
    const res = await request(app).get(`${ADMIN}/template.xlsx`).set(as('admin')).buffer(true).parse((r, cb) => { const d = []; r.on('data', (c) => d.push(c)); r.on('end', () => cb(null, Buffer.concat(d))); });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
  });

  it('tenant lain tidak bisa membuka batch paket', async () => {
    const up = await upload(paket({ jobRole: { name: 'Jabatan Rahasia' } }));
    expect((await request(app).get(`${ADMIN}/${up.body.data.batch.id}`).set(as('adminB'))).status).toBe(404);
    expect((await commit(up.body.data.batch.id, 'adminB')).status).toBe(404);
    expect((await request(app).get(`${ADMIN}/${up.body.data.batch.id}`).set(as('admin'))).status).toBe(200);
  });

  it('flag dna.development mati -> 403 FEATURE_DISABLED', async () => {
    await setFlag(A.id, 'dna.development', false);
    try {
      expect(await upload(paket())).toMatchObject({ status: 403 });
    } finally { await setFlag(A.id, 'dna.development', true); }
  });

  it('flag dna.dacum_package mati -> 403 FEATURE_DISABLED', async () => {
    await setFlag(A.id, 'dna.dacum_package', false);
    try {
      const res = await upload(paket());
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FEATURE_DISABLED');
    } finally { await setFlag(A.id, 'dna.dacum_package', true); }
  });

  describe('Ubah DACUM mentah', () => {
    it('form DACUM ETA -> tugas selesai tanpa AI -> batch paket dengan pratinjau dan workbook', async () => {
      const start = await convert(await dacumEta(), 'Engineer Dari DACUM');
      expect(start.status).toBe(202);
      const job = await waitJob(start.body.data.id);
      expect(job.body.data).toMatchObject({ status: 'done', method: 'eta' });
      const b = await request(app).get(`${ADMIN}/${job.body.data.batchId}`).set(as('admin'));
      expect(b.body.data.batch.source).toBe('eta');
      expect(b.body.data.preview).toMatchObject({ jobRole: 'Engineer Dari DACUM', canCommit: true, summary: { jobFunctions: { created: 2 }, competencies: { created: 2 }, modules: { created: 2 } } });
      const wb = await request(app).get(`${ADMIN}/${job.body.data.batchId}/workbook.xlsx`).set(as('admin')).buffer(true)
        .parse((r, cb) => { const d = []; r.on('data', (c) => d.push(c)); r.on('end', () => cb(null, Buffer.concat(d))); });
      expect(wb.status).toBe(200);
      // tugas orang lain tidak terlihat
      expect((await request(app).get(`${ADMIN}/convert/${start.body.data.id}`).set(as('adminB'))).status).toBe(404);
    });

    it('jabatan tujuan wajib', async () => {
      expect((await convert(await dacumEta(), '')).status).toBe(400);
    });

    it('format lain + agen mati -> tugas gagal dengan pesan format tidak dikenali', async () => {
      const job = await waitJob((await convert(await dacumLain(), 'Jabatan X')).body.data.id);
      expect(job.body.data).toMatchObject({ status: 'failed', error: expect.stringContaining('Format DACUM tidak dikenali') });
    });

    it('format lain + agen nyala -> AI mengubah, pemakaian token tercatat', async () => {
      await setFlag(A.id, 'dna.dacum_agent', true);
      const ai = {
        name: 'palsu', model: 'm', async verify() { return true; },
        async convertDacum() {
          return {
            package: {
              levels: [{ name: 'Junior', programTier: 'basic' }], jobFunctions: [{ order: 1, name: 'Menyiapkan server' }],
              competencies: [{ code: 'AI-B1', name: 'Administrasi Linux', programTier: 'basic', definition: 'Server', indicators: ['Linux'], jobFunctions: [1] }],
              modules: [],
            },
            usage: [{ operation: 'convert_dacum', provider: 'bedrock', model: 'm', inputTokens: 1200, outputTokens: 300, latencyMs: 900 }],
          };
        },
      };
      const aiApp = createApp({ config: makeConfig(), stores, mailer: memoryMailer(), ai });
      try {
        const job = await waitJob((await convert(await dacumLain(), 'Jabatan AI', 'admin', aiApp)).body.data.id, 'admin', aiApp);
        expect(job.body.data).toMatchObject({ status: 'done', method: 'ai' });
        const b = await request(aiApp).get(`${ADMIN}/${job.body.data.batchId}`).set(as('admin'));
        expect(b.body.data.batch.source).toBe('ai');
        expect(b.body.data.preview.summary.competencies.created).toBe(1);
        const [[log]] = await db.query(`SELECT submodule, operation, input_tokens AS "in" FROM ai_usage_logs WHERE tenant_id = :t AND operation = 'convert_dacum'`, { replacements: { t: A.id } });
        expect(log).toEqual({ submodule: 'dna', operation: 'convert_dacum', in: 1200 });
      } finally { await setFlag(A.id, 'dna.dacum_agent', false); }
    });
  });
});
