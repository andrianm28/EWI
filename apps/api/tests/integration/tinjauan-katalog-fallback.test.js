// PK-U1 katalog EliteMentor ke rencana belajar: pencocokan course lewat modul Library dan pilihan saat tidak ada modul
// (flag tna.catalog_fallback). Spek: docs/designs/pk-u1-katalog-rencana-belajar.md bagian 7.
// Katalog sungguhan (createCatalogService bawaan createApp + store), bukan katalog palsu seperti tinjauan-hr.test.js.
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { makeConfig, sessionSigner } = require('../helpers');

const run = process.env.DATABASE_URL ? describe : describe.skip;

run('PK-U1 katalog fallback (Postgres)', () => {
  let db; let stores; let tokens; let config; let tenant; let other; let projectId;
  const u = {}; const tok = {}; const c = {}; const ci = {}; const m = {};
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });
  const app = () => createApp({ config, stores });
  const q = (sql, replacements) => db.query(sql, { replacements });
  const setFlag = (key, enabled, t = tenant.id) => q(
    `INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, :key, :enabled)
     ON CONFLICT (tenant_id, key) DO UPDATE SET enabled = EXCLUDED.enabled`, { t, key, enabled },
  );
  const setSettings = (settings) => q('UPDATE tenants SET settings = :s::jsonb WHERE id = :t', { t: tenant.id, s: JSON.stringify(settings) });
  const competency = async (key, name, t = tenant.id) => {
    const [[row]] = await q(`INSERT INTO lna_competencies (tenant_id, kind, name) VALUES (:t, 'job', :name) RETURNING id`, { t, name });
    c[key] = row.id;
  };
  const course = async (key, { source = 'elitementor', ref, title, active = true, t = tenant.id }) => {
    const [[row]] = await q(
      `INSERT INTO lna_catalog_items (tenant_id, source, external_ref, title, url, active) VALUES (:t, :source, :ref, :title, :url, :active) RETURNING id`,
      { t, source, ref, title, url: `https://em.test/${ref}`, active },
    );
    ci[key] = row.id;
  };
  const libModule = async (key, { code, name, competencyKeys = [], courseKey = null, t = tenant.id }) => {
    const [[row]] = await q(
      `INSERT INTO li_modules (tenant_id, code, name, level, catalog_item_id) VALUES (:t, :code, :name, 'basic', :ci) RETURNING id`,
      { t, code, name, ci: courseKey ? ci[courseKey] : null },
    );
    m[key] = row.id;
    for (const k of competencyKeys) {
      await q('INSERT INTO li_module_competencies (tenant_id, module_id, competency_id) VALUES (:t, :m, :c)', { t, m: row.id, c: c[k] });
    }
  };
  const finding = async (competencyKey, over = {}) => (await stores.tna.insertFinding(tenant.id, {
    projectId, userId: u.ani, category: 'training', title: `Gap ${competencyKey}`, detail: 'Rincian', competencyId: competencyKey ? c[competencyKey] : null, reviewStatus: 'approved', ...over,
  })).id;
  const gapQuery = (key) => new URLSearchParams({ kind: 'competency', competencyId: c[key] }).toString();
  const solutions = async (key) => request(app()).get(`/api/tna/review/solutions?${gapQuery(key)}`).set(as('hr'));

  beforeAll(async () => {
    config = makeConfig();
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    stores = createStores(db);
    tokens = sessionSigner(config, stores.authSessions);
    const stamp = Date.now();
    [[tenant]] = await q(`INSERT INTO tenants (slug, name) VALUES (:slug, 'PK-U1 uji') RETURNING id`, { slug: `pku1-${stamp}` });
    [[other]] = await q(`INSERT INTO tenants (slug, name) VALUES (:slug, 'PK-U1 lain') RETURNING id`, { slug: `pku1x-${stamp}` });
    const add = async (key, role, t = tenant.id) => {
      const [[row]] = await q(
        `INSERT INTO users (tenant_id, email, name, employee_id, role, status) VALUES (:t, :email, :name, :emp, :role, 'active') RETURNING id`,
        { t, email: `${key}-${stamp}@pku1.test`, name: key, emp: `E-${key}`, role },
      );
      u[key] = row.id;
      tok[key] = await tokens.sign({ id: row.id, tenantId: t, role, email: `${key}-${stamp}@pku1.test` });
    };
    await add('hr', 'hr_admin'); await add('spv', 'supervisor'); await add('ani', 'learner'); await add('xhr', 'hr_admin', other.id);
    for (const t of [tenant.id, other.id]) {
      await q(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')`, { t });
      await setFlag('module.tna', true, t);
      await setFlag('tna.review_workspace', true, t);
    }
    const [[p]] = await q(`INSERT INTO lna_projects (tenant_id, name) VALUES (:t, 'PK-U1') RETURNING id`, { t: tenant.id });
    projectId = p.id;

    // Paket DACUM menautkan modul ke kompetensi jabatan A; temuan karyawan membawa kompetensi jabatan B dengan nama sama
    await competency('jabatanA', 'Fondasi Layanan');
    await competency('jabatanB', '  fondasi   layanan ');
    await competency('tanpaModul', 'Komunikasi Tertulis');
    await course('sdBasic', { ref: 'SD-BASIC', title: 'Service Delivery - Basic' });
    await libModule('sd01', { code: 'SD-B1-01', name: 'Fondasi layanan', competencyKeys: ['jabatanA'], courseKey: 'sdBasic' });
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id IN (:ids)', { replacements: { ids: [tenant.id, other.id] }, transaction });
    });
    await db.close();
  });

  describe('pencocokan lewat modul Library', () => {
    it('flag mati: tanpa fallback, modul tertaut tidak dipakai, /review/catalog 403', async () => {
      await setFlag('tna.catalog_fallback', false);
      const f1 = await finding('jabatanB');
      const res = await solutions('jabatanB');
      expect(res.status).toBe(200);
      expect(res.body.data.fallback).toBeUndefined();
      expect(res.body.data.training.find((t) => t.findingId === f1).recommendation).toBeNull();
      const cat = await request(app()).get('/api/tna/review/catalog').set(as('hr'));
      expect(cat.status).toBe(403);
      expect(cat.body.error.code).toBe('FEATURE_DISABLED');
      const plan = await request(app()).post(`/api/tna/findings/${f1}/plan`).set(as('hr')).send({});
      expect(plan.status).toBe(201);
      expect(plan.body.data.catalogItemRef).toBeNull();
    });

    it('flag menyala: kompetensi jabatan lain dengan nama sama mendapat course modul, juga saat membuat rencana', async () => {
      await setFlag('tna.catalog_fallback', true);
      const f2 = await finding('jabatanB', { title: 'Gap kedua' });
      const res = await solutions('jabatanB');
      expect(res.status).toBe(200);
      expect(res.body.data.training.find((t) => t.findingId === f2).recommendation).toMatchObject({
        source: 'elitementor', ref: 'SD-BASIC', title: 'Service Delivery - Basic', catalogItemId: ci.sdBasic,
      });
      const plan = await request(app()).post(`/api/tna/findings/${f2}/plan`).set(as('hr')).send({});
      expect(plan.status).toBe(201);
      expect(plan.body.data).toMatchObject({ catalogSource: 'elitementor', catalogItemRef: 'SD-BASIC', catalogItemTitle: 'Service Delivery - Basic' });
    });

    it('course nonaktif, milik tenant lain, atau Moodle saat belajar di EliteMentor tidak dipakai lewat modul', async () => {
      await setFlag('tna.catalog_fallback', true);
      await competency('nonaktif', 'Eskalasi Insiden');
      await course('mati', { ref: 'ESK-01', title: 'Eskalasi (lama)', active: false });
      await libModule('esk', { code: 'SD-B1-02', name: 'Eskalasi', competencyKeys: ['nonaktif'], courseKey: 'mati' });
      await competency('moodleSaja', 'Dokumentasi Tiket');
      await course('moodle', { source: 'moodle', ref: 'MDL-7', title: 'Dokumentasi di Moodle' });
      await libModule('dok', { code: 'SD-B1-03', name: 'Dokumentasi', competencyKeys: ['moodleSaja'], courseKey: 'moodle' });
      // tenant lain: modul dan course bernama sama tidak boleh bocor
      await competency('asing', 'Komunikasi Tertulis', other.id);
      await course('asing', { ref: 'KOM-X', title: 'Komunikasi tenant lain', t: other.id });
      await libModule('asing', { code: 'X-01', name: 'Komunikasi', competencyKeys: ['asing'], courseKey: 'asing', t: other.id });
      const ids = [await finding('nonaktif'), await finding('moodleSaja'), await finding('tanpaModul')];
      for (const [key, id] of [['nonaktif', ids[0]], ['moodleSaja', ids[1]], ['tanpaModul', ids[2]]]) {
        const res = await solutions(key);
        expect(res.status).toBe(200);
        expect(res.body.data.training.find((t) => t.findingId === id).recommendation).toBeNull();
      }
      // LMS sendiri (lms_export): course Moodle lewat modul boleh
      await setSettings({ lms: { delivery: 'lms_export', lmsName: 'Moodle perusahaan' } });
      try {
        const res = await solutions('moodleSaja');
        expect(res.body.data.training.find((t) => t.findingId === ids[1]).recommendation).toMatchObject({ source: 'moodle', ref: 'MDL-7', catalogItemId: ci.moodle });
      } finally { await setSettings({}); }
    });

    it('course Moodle yang dipetakan langsung tetap direkomendasikan, tetapi tanpa catalogItemId saat belajar di EliteMentor', async () => {
      await setFlag('tna.catalog_fallback', true);
      await competency('moodleLangsung', 'Pelaporan Insiden');
      await course('mdlLangsung', { source: 'moodle', ref: 'MDL-9', title: 'Pelaporan di Moodle' });
      await q('INSERT INTO lna_catalog_item_competencies (tenant_id, catalog_item_id, competency_id) VALUES (:t, :ci, :c)', { t: tenant.id, ci: ci.mdlLangsung, c: c.moodleLangsung });
      const id = await finding('moodleLangsung');
      const rec = (await solutions('moodleLangsung')).body.data.training.find((t) => t.findingId === id).recommendation;
      expect(rec).toMatchObject({ source: 'moodle', ref: 'MDL-9' });
      expect(rec.catalogItemId).toBeUndefined();
    });

    it('rencana yang belum punya course mendapat rekomendasi saat flag menyala', async () => {
      await setFlag('tna.catalog_fallback', false);
      await competency('belakangan', 'Analisis SLA');
      const id = await finding('belakangan');
      const plan = await request(app()).post(`/api/tna/findings/${id}/plan`).set(as('hr')).send({});
      expect(plan.body.data.catalogItemRef).toBeNull();
      // HR menautkan modul ke course di Library setelah rencana dibuat
      await course('sla', { ref: 'SLA-01', title: 'Dasar SLA' });
      await libModule('sla', { code: 'SD-B1-04', name: 'SLA', competencyKeys: ['belakangan'], courseKey: 'sla' });
      expect((await solutions('belakangan')).body.data.training.find((t) => t.findingId === id).recommendation).toBeNull();
      await setFlag('tna.catalog_fallback', true);
      const row = (await solutions('belakangan')).body.data.training.find((t) => t.findingId === id);
      expect(row.planItem).toMatchObject({ id: plan.body.data.id, catalogItemRef: null });
      expect(row.recommendation).toMatchObject({ ref: 'SLA-01', catalogItemId: ci.sla });
    });
  });

  describe('pilihan saat tidak ada modul', () => {
    beforeAll(async () => {
      await setFlag('tna.catalog_fallback', true);
      await setFlag('tna.new_module_options', true);
      await competency('kosong', 'Negosiasi Klien');
      await competency('kosongLain', 'negosiasi klien');
      await libModule('neg2', { code: 'SD-B2-09', name: 'Negosiasi lanjut', competencyKeys: ['kosongLain'] });
      await libModule('neg1', { code: 'SD-B2-01', name: 'Negosiasi dasar', competencyKeys: ['kosong'] });
    });

    it('fallback: jumlah course yang bisa dipilih dan modul Library terkait untuk Pesan ke vendor', async () => {
      await setFlag('module.li', true);
      const id = await finding('kosong');
      const res = await solutions('kosong');
      expect(res.status).toBe(200);
      expect(res.body.data.training.find((t) => t.findingId === id).recommendation).toBeNull();
      const { fallback } = res.body.data;
      // course EliteMentor aktif tenant ini (Moodle dan nonaktif tidak dihitung karena tenant belajar di EliteMentor)
      const [[{ n }]] = await q(`SELECT count(*)::int AS n FROM lna_catalog_items WHERE tenant_id = :t AND active AND source = 'elitementor'`, { t: tenant.id });
      expect(fallback.catalogCount).toBe(n);
      expect(fallback.vendor).toEqual({
        enabled: true,
        modules: [{ id: m.neg1, code: 'SD-B2-01', name: 'Negosiasi dasar' }, { id: m.neg2, code: 'SD-B2-09', name: 'Negosiasi lanjut' }],
      });
    });

    // RV-1.19 butir 4 (rapat 23 Des): alurnya belum siap dipakai, jadi "Pesan ke vendor" dan "Buat modul" disembunyikan dulu
    it('pilihan modul baru mati secara bawaan: vendor tidak ditawarkan walau Learning Intervention aktif', async () => {
      await setFlag('module.li', true);
      await q(`DELETE FROM feature_flags WHERE tenant_id = :t AND key = 'tna.new_module_options'`, { t: tenant.id });
      try {
        const { fallback } = (await solutions('kosong')).body.data;
        expect(fallback.vendor).toEqual({ enabled: false, modules: [] });
        // "Ambil dari modul Pareto" tidak ikut hilang
        expect(fallback.catalogCount).toBeGreaterThan(0);
      } finally { await setFlag('tna.new_module_options', true); }
    });

    it('vendor.enabled mengikuti modul Learning Intervention (flag dan entitlement)', async () => {
      await setFlag('module.li', false);
      expect((await solutions('kosong')).body.data.fallback.vendor.enabled).toBe(false);
      await setFlag('module.li', true);
      // hanya produk TNA (bukan full_suite): Training Needs terbuka, Learning Intervention tidak
      await q(`DELETE FROM entitlements WHERE tenant_id = :t`, { t: tenant.id });
      await q(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'tna')`, { t: tenant.id });
      try {
        expect((await solutions('kosong')).body.data.fallback.vendor.enabled).toBe(false);
      } finally {
        await q(`DELETE FROM entitlements WHERE tenant_id = :t`, { t: tenant.id });
        await q(`INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')`, { t: tenant.id });
      }
    });

    it('/review/catalog: course yang bisa ditugaskan, terkait gap dulu, tanpa tenant lain', async () => {
      await course('alpha', { ref: 'ALP-1', title: 'Alpha umum' });
      const res = await request(app()).get(`/api/tna/review/catalog?${gapQuery('jabatanB')}`).set(as('hr'));
      expect(res.status).toBe(200);
      const refs = res.body.data.map((x) => x.ref);
      expect(refs[0]).toBe('SD-BASIC');
      expect(res.body.data[0]).toMatchObject({ id: ci.sdBasic, source: 'elitementor', title: 'Service Delivery - Basic', related: true, modules: [{ code: 'SD-B1-01', name: 'Fondasi layanan' }] });
      expect(refs).toContain('ALP-1');
      expect(refs).not.toContain('MDL-7');
      expect(refs).not.toContain('ESK-01');
      expect(refs).not.toContain('KOM-X');
      // course bermodul mendahului course tanpa modul, lalu judul
      const withModules = res.body.data.filter((x) => !x.related && x.modules.length);
      const lastWith = res.body.data.lastIndexOf(withModules[withModules.length - 1]);
      expect(res.body.data.slice(lastWith + 1).every((x) => !x.modules.length)).toBe(true);
      expect(res.body.data.find((x) => x.ref === 'ALP-1')).toMatchObject({ related: false, modules: [] });

      await setSettings({ lms: { delivery: 'lms_export', lmsName: 'Moodle perusahaan' } });
      try {
        const all = (await request(app()).get('/api/tna/review/catalog').set(as('hr'))).body.data.map((x) => x.ref);
        expect(all).toContain('MDL-7');
      } finally { await setSettings({}); }
    });

    it('/review/catalog: hanya HR, dan butuh tinjauan HR versi baru', async () => {
      expect((await request(app()).get('/api/tna/review/catalog').set(as('spv'))).status).toBe(403);
      await setFlag('tna.review_workspace', false);
      try {
        expect((await request(app()).get('/api/tna/review/catalog').set(as('hr'))).status).toBe(403);
      } finally { await setFlag('tna.review_workspace', true); }
      expect((await request(app()).get(`/api/tna/review/catalog?${gapQuery('asing')}`).set(as('hr'))).status).toBe(404);
    });
  });

  describe('PATCH rencana dengan catalogItemId', () => {
    const plan = async (key) => (await request(app()).post(`/api/tna/findings/${await finding(key)}/plan`).set(as('hr')).send({})).body.data.id;
    const patch = (id, body, who = 'hr') => request(app()).patch(`/api/tna/plan-items/${id}`).set(as(who)).send(body);

    it('course diambil dari katalog di server, bukan dari isian klien', async () => {
      await setFlag('tna.catalog_fallback', true);
      const id = await plan('tanpaModul');
      const res = await patch(id, { catalogItemId: ci.alpha });
      expect(res.status).toBe(200);
      const saved = await stores.tna.getPlanItem(tenant.id, id);
      expect(saved).toMatchObject({ catalogSource: 'elitementor', catalogItemRef: 'ALP-1', catalogItemTitle: 'Alpha umum' });
      const audit = await db.query(`SELECT meta FROM audit_logs WHERE tenant_id = :t AND resource = 'tna.plan_item' ORDER BY id DESC LIMIT 1`, { replacements: { t: tenant.id }, type: 'SELECT' });
      expect(audit[0].meta.changed).toMatchObject({ catalogItemId: ci.alpha });
    });

    it('course tenant lain, nonaktif, atau sumber yang tidak bisa ditugaskan -> 400 COURSE_NOT_FOUND', async () => {
      const id = await plan('tanpaModul');
      for (const bad of [ci.asing, ci.mati, ci.moodle, '00000000-0000-4000-8000-000000000000']) {
        const res = await patch(id, { catalogItemId: bad });
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('COURSE_NOT_FOUND');
      }
      expect((await patch(id, { catalogItemId: 'bukan-uuid' })).status).toBe(400);
      expect((await patch(id, { catalogItemId: ci.alpha, catalogItemRef: 'LAIN' })).status).toBe(400);
      expect((await stores.tna.getPlanItem(tenant.id, id)).catalogItemRef).toBeNull();
    });

    it('rencana yang sudah punya course tidak ditimpa -> 409 COURSE_ALREADY_SET', async () => {
      const id = await plan('tanpaModul');
      expect((await patch(id, { catalogItemId: ci.alpha })).status).toBe(200);
      const res = await patch(id, { catalogItemId: ci.sdBasic });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('COURSE_ALREADY_SET');
      expect((await stores.tna.getPlanItem(tenant.id, id)).catalogItemRef).toBe('ALP-1');
    });
  });
});
