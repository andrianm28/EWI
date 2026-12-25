// RV-3.17 Koreksi data: hasil asesmen, kompetensi pensiun, dan proyek (spek: docs/designs/rv-3-17-koreksi-data.md bagian 9).
// Jalan hanya bila DATABASE_URL di-set dan migrasi sudah dijalankan (CI menyiapkannya).
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { writePackage } = require('../../src/modules/dacum/workbook');
const { makeConfig, sessionSigner } = require('../helpers');

const run = process.env.DATABASE_URL ? describe : describe.skip;

/** Tanggal kalender WIB hari ini + n hari, dihitung lepas dari kode aplikasi. */
const hari = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(Date.now() + n * 86400000));

/** Dua organisasi dengan akun tiap peran; satu dunia per describe supaya bagiannya tidak saling bergantung. */
async function dunia(label) {
  const config = makeConfig();
  const db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
  const stores = createStores(db);
  const app = createApp({ config, stores });
  const tokens = sessionSigner(config, stores.authSessions);
  const u = {}; const tok = {};
  const sql = async (text, replacements) => (await db.query(text, { replacements }))[0];
  const slug = `rv317-${label}-${Date.now()}-${process.pid}`;
  const [tenant] = await sql(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Koreksi data') RETURNING id`, { slug });
  const [lain] = await sql(`INSERT INTO tenants (slug, name) VALUES (:slug, 'Organisasi lain') RETURNING id`, { slug: `${slug}-x` });
  const akun = [
    ['hr', 'hr_admin', tenant, 'active'], ['spv', 'supervisor', tenant, 'active'], ['admin', 'tenant_admin', tenant, 'active'],
    ['ani', 'learner', tenant, 'active'], ['budi', 'learner', tenant, 'active'], ['mantan', 'learner', tenant, 'disabled'],
    ['luar', 'hr_admin', lain, 'active'], ['luarKaryawan', 'learner', lain, 'active'],
  ];
  const tambahAkun = async (key, role, t = tenant, status = 'active') => {
    const [row] = await sql(
      'INSERT INTO users (tenant_id, email, name, employee_id, role, status) VALUES (:t, :email, :name, :emp, :role, :status) RETURNING id',
      { t: t.id, email: `${key.toLowerCase()}@kd.test`, name: key, emp: `KD-${key}`, role, status },
    );
    u[key] = row.id;
    tok[key] = await tokens.sign({ id: row.id, tenantId: t.id, role, email: `${key.toLowerCase()}@kd.test` });
    return row.id;
  };
  for (const a of akun) await tambahAkun(...a);
  const flag = (key, enabled, t = tenant.id) => sql(
    'INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, :key, :enabled) ON CONFLICT (tenant_id, key) DO UPDATE SET enabled = EXCLUDED.enabled',
    { t, key, enabled },
  );
  for (const t of [tenant.id, lain.id]) {
    await sql("INSERT INTO entitlements (tenant_id, product) VALUES (:t, 'full_suite')", { t });
    for (const key of ['module.dna', 'module.tna', 'module.li', 'admin.tenant', 'dna.development', 'dna.dacum_package']) await flag(key, true, t);
  }
  await sql('UPDATE users SET supervisor_id = :spv WHERE id = :ani', { spv: u.spv, ani: u.ani });

  const api = (method, path, who, body) => {
    const r = request(app)[method](`/api${path}`).set({ Authorization: `Bearer ${tok[who]}` });
    return body === undefined ? r : r.send(body);
  };
  const unggah = (path, who, isi) => request(app).post(`/api${path}`).set({ Authorization: `Bearer ${tok[who]}`, 'Content-Type': 'application/octet-stream' }).send(isi);
  /** Impor berkas CSV lewat layar Admin Organisasi: unggah, periksa, simpan. */
  const impor = (submodul, jenis, baris) => {
    const root = `/tenant-admin/imports/${submodul}`;
    const batch = unggah(`${root}/${jenis}?filename=${jenis}.csv`, 'admin', Buffer.from(`${baris.join('\n')}\n`)).then((r) => r.body.data.id);
    return {
      periksa: async (options) => api('post', `${root}/batches/${await batch}/preview`, 'admin', { options }),
      simpan: async (options) => api('post', `${root}/batches/${await batch}/commit`, 'admin', { options }),
    };
  };
  const audit = (resource, action) => sql(
    `SELECT user_id AS "userId", action, meta FROM audit_logs WHERE tenant_id = :t AND resource = :resource ${action ? 'AND action = :action' : ''} ORDER BY id`,
    { t: tenant.id, resource, action },
  );
  const tutup = async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM tenants WHERE id IN (:ids)', { replacements: { ids: [tenant.id, lain.id] }, transaction });
    });
    await db.close();
  };
  return { stores, tenant, lain, u, sql, tambahAkun, flag, api, unggah, impor, audit, tutup };
}

run('RV-3.17 koreksi hasil asesmen (Postgres)', () => {
  let w; let jabatan; const kompetensi = {};
  /** Karyawan baru di jabatan uji, belum punya hasil asesmen. */
  const karyawan = async (key) => {
    const id = await w.tambahAkun(key, 'learner');
    await w.sql('UPDATE users SET job_role_id = :j WHERE id = :id', { j: jabatan.id, id });
    return id;
  };
  /** Hasil asesmen yang sudah tersimpan sebelum perbaikan ini (tanggal masa depan tidak bisa lagi masuk lewat impor). */
  const hasil = async (userId, nama, score, pada, { source = 'manual_interview' } = {}) => (await w.sql(
    `INSERT INTO lna_assessments (tenant_id, user_id, competency_id, score, source, assessed_at)
     VALUES (:t, :userId, :c, :score, :source, :pada) RETURNING id`,
    { t: w.tenant.id, userId, c: kompetensi[nama], score, source, pada },
  ))[0].id;
  /** Skor yang dipakai Developmental Needs untuk satu kompetensi. */
  const skorDipakai = async (userId, nama) => {
    const { tiers } = (await w.api('get', `/dna/employees/${userId}/development-plan`, 'hr')).body.data;
    return tiers.flatMap((t) => t.modules).find((m) => m.name === nama).score;
  };
  beforeAll(async () => {
    w = await dunia('asesmen');
    await w.flag('dna.assessment_correction', true);
    jabatan = (await w.api('post', '/dna/job-roles', 'hr', { name: 'Service Desk' })).body.data;
    const kamus = await w.api('post', '/dna/competencies/bulk', 'hr', { items: [
      { kind: 'job', jobRoleId: jabatan.id, name: 'Eskalasi insiden', code: 'SD-1', programTier: 'basic' },
      { kind: 'job', jobRoleId: jabatan.id, name: 'Analisis akar masalah', code: 'SD-2', programTier: 'basic' },
      { kind: 'job', jobRoleId: jabatan.id, name: 'Topologi lama', code: 'SD-9', programTier: 'basic' },
    ] });
    for (const c of kamus.body.data) kompetensi[c.name] = c.id;
    await w.sql('UPDATE lna_competencies SET retired_at = now() WHERE id = :id', { id: kompetensi['Topologi lama'] });
    await w.sql('UPDATE users SET job_role_id = :j WHERE id IN (:ids)', { j: jabatan.id, ids: [w.u.ani, w.u.budi, w.u.mantan] });
  });
  afterAll(() => w.tutup());

  it('T2 impor hasil DNA menolak tanggal masa depan di kolom berkas, isian layar, dan endpoint JSON; hari ini diterima', async () => {
    const berkas = w.impor('dna', 'dna_results', [
      'Email,Kompetensi,Skor,Tanggal Wawancara',
      'ani@kd.test,Eskalasi insiden,1,2062-12-01',
      `ani@kd.test,Analisis akar masalah,2,${hari(1)}`,
      `budi@kd.test,Eskalasi insiden,3,${hari(0)}`,
      'budi@kd.test,Analisis akar masalah,3,',
    ]);
    const periksa = await berkas.periksa({ assessedAt: hari(0) });
    expect(periksa.body.data).toMatchObject({ valid: 2, rejected: [
      { row: 2, reason: 'Tanggal Wawancara 2062-12-01 ada di masa depan' },
      { row: 3, reason: `Tanggal Wawancara ${hari(1)} ada di masa depan` },
    ] });
    const layar = await berkas.periksa({ assessedAt: hari(1) });
    expect(layar.status).toBe(400);
    expect(layar.body.error.message).toBe(`Tanggal Wawancara ${hari(1)} ada di masa depan`);

    const json = await w.api('post', '/dna/assessments/import', 'hr', { rows: [
      { email: 'ani@kd.test', competency: 'Eskalasi insiden', score: 1, assessedAt: '2062-12-01' },
      { email: 'ani@kd.test', competency: 'Eskalasi insiden', score: 2, assessedAt: hari(0) },
    ] });
    expect(json.body.data).toMatchObject({ imported: 1, rejected: [{ index: 0, reason: 'Tanggal Wawancara 2062-12-01 ada di masa depan' }] });
    expect((await w.api('post', '/dna/assessments/import', 'hr', { assessedAt: hari(1), rows: [{ email: 'ani@kd.test', competency: 'Eskalasi insiden', score: 1 }] })).status).toBe(400);
  });

  it('impor menyebut baris yang belum dipakai karena hasil sebelumnya lebih baru', async () => {
    // hasil lama tanpa tanggal dihitung dari jam impornya (10.00 WIB); berkas baru bertanggal hari itu tersimpan 07.00 WIB
    await w.sql(`INSERT INTO lna_assessments (tenant_id, user_id, competency_id, score, source, created_at)
                 SELECT c.tenant_id, :user, c.id, 4, 'manual_interview', '2026-11-10T10:00:00+07:00' FROM lna_competencies c
                  WHERE c.tenant_id = :t AND c.name = 'Analisis akar masalah'`, { t: w.tenant.id, user: w.u.mantan });
    await w.impor('dna', 'dna_results', ['Email,Kompetensi,Skor,Tanggal Wawancara', 'mantan@kd.test,Eskalasi insiden,4,2026-11-20']).simpan();
    const simpan = await w.impor('dna', 'dna_results', [
      'Email,Kompetensi,Skor,Tanggal Wawancara',
      'mantan@kd.test,Eskalasi insiden,2,2026-10-20', // kalah dari 20 November
      'mantan@kd.test,Analisis akar masalah,1,2026-11-10', // kalah dari jam 10.00 di hari yang sama
      'spv@kd.test,Eskalasi insiden,2,2026-10-05',
      'spv@kd.test,Eskalasi insiden,1,2026-10-01', // hanya kalah dari baris lain di berkas ini
      'mantan@kd.test,Eskalasi insiden,3,2026-11-21', // menang
    ]).simpan();
    expect(simpan.body.data.result).toMatchObject({ imported: 5, rejectedCount: 0, older: [2, 3] });

    const json = await w.api('post', '/dna/assessments/import', 'hr', { rows: [{ email: 'mantan@kd.test', competency: 'Eskalasi insiden', score: 1, assessedAt: '2026-10-01' }] });
    expect(Object.keys(json.body.data).sort()).toEqual(['batchId', 'imported', 'rejected']);
  });

  it('T1 koreksi tanggal membuat hasil yang benar dipakai lagi, dan audit memuat nilai lama, nilai baru, serta pelaku', async () => {
    const citra = await karyawan('citra');
    const salah = await hasil(citra, 'Eskalasi insiden', 1, '2062-12-01');
    await hasil(citra, 'Eskalasi insiden', 4, '2026-11-20');
    expect(await skorDipakai(citra, 'Eskalasi insiden')).toBe(1);

    const res = await w.api('patch', `/dna/assessments/${salah}`, 'hr', { from: { score: 1, assessedOn: '2062-12-01' }, to: { score: 1, assessedOn: '2026-11-10' } });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ id: salah, score: 1, assessedOn: '2026-11-10' });
    expect(await skorDipakai(citra, 'Eskalasi insiden')).toBe(4);

    const catatan = await w.audit('dna.assessment');
    expect(catatan).toEqual([{ userId: w.u.hr, action: 'update', meta: {
      role: 'hr_admin', self: false, employeeIds: [citra], objectType: 'dna_assessment', objectIds: [salah],
      competencyId: kompetensi['Eskalasi insiden'], source: 'manual_interview', importBatchId: null,
      from: { score: 1, assessedOn: '2062-12-01' }, to: { score: 1, assessedOn: '2026-11-10' },
    } }]);
  });

  it('T1 daftar hasil satu karyawan menandai yang terbaru, yang dikoreksi, dan yang kompetensinya pensiun; ekspor data memuat waktu koreksi', async () => {
    const dewi = await karyawan('dewi');
    const lama = await hasil(dewi, 'Eskalasi insiden', 2, '2026-10-01');
    const baru = await hasil(dewi, 'Eskalasi insiden', 3, '2026-11-01');
    const pensiun = await hasil(dewi, 'Topologi lama', 1, '2026-09-01');
    await w.api('patch', `/dna/assessments/${lama}`, 'hr', { from: { score: 2, assessedOn: '2026-10-01' }, to: { score: 1, assessedOn: '2026-10-01' } }).expect(200);

    const { body } = await w.api('get', `/dna/employees/${dewi}/assessments`, 'hr').expect(200);
    expect(body.data.person).toEqual({ id: dewi, name: 'dewi', employeeId: 'KD-dewi', jobRoleName: 'Service Desk' });
    const eskalasi = { id: kompetensi['Eskalasi insiden'], code: 'SD-1', name: 'Eskalasi insiden', retired: false, jobRoleName: 'Service Desk', careerLevelName: null };
    expect(body.data.assessments).toEqual([
      { id: baru, score: 3, assessedOn: '2026-11-01', source: 'manual_interview', assessor: null, latest: true, correctedAt: null, competency: eskalasi },
      { id: lama, score: 1, assessedOn: '2026-10-01', source: 'manual_interview', assessor: null, latest: false, correctedAt: expect.any(String), competency: eskalasi },
      expect.objectContaining({ id: pensiun, latest: true, competency: expect.objectContaining({ name: 'Topologi lama', retired: true }) }),
    ]);
    const [baca] = await w.audit('dna.assessments', 'read');
    expect(baca).toMatchObject({ userId: w.u.hr, meta: { employeeIds: [dewi], objectType: 'dna_assessment' } });
    expect([...baca.meta.objectIds].sort()).toEqual([lama, baru, pensiun].sort());

    const ekspor = (await w.api('get', `/employees/${dewi}/export`, 'hr').expect(200)).body.data.dna.assessments;
    expect(ekspor.find((a) => a.id === lama).correctedAt).toEqual(expect.any(String));
    expect(ekspor.find((a) => a.id === baru).correctedAt).toBeNull();
  });

  it('T5 daftar orang yang punya hasil memuat akun nonaktif dan akun HR, menghitung tanggal masa depan, dan tidak memuat organisasi lain', async () => {
    const eko = await karyawan('eko');
    await hasil(eko, 'Eskalasi insiden', 1, '2062-12-01');
    await hasil(eko, 'Eskalasi insiden', 2, `${hari(1)}T00:00:00+07:00`); // besok pukul 00.00 WIB
    await hasil(eko, 'Eskalasi insiden', 3, `${hari(0)}T23:59:00+07:00`); // hari ini pukul 23.59 WIB
    await hasil(w.u.hr, 'Eskalasi insiden', 3, '2026-10-01');
    const nonaktif = await w.tambahAkun('fajar', 'learner', undefined, 'disabled');
    await hasil(nonaktif, 'Eskalasi insiden', 2, '2026-10-01');
    await w.sql(`INSERT INTO lna_assessments (tenant_id, user_id, competency_id, score, source) VALUES (:t, :u, :c, 2, 'manual_interview')`,
      { t: w.lain.id, u: w.u.luarKaryawan, c: kompetensi['Eskalasi insiden'] });

    const { body } = await w.api('get', '/dna/assessments/employees', 'hr').expect(200);
    const orang = Object.fromEntries(body.data.map((o) => [o.name, o]));
    expect(orang.eko).toEqual({ id: eko, name: 'eko', employeeId: 'KD-eko', jobRoleName: 'Service Desk', disabled: false, count: 3, futureCount: 2 });
    expect(orang.hr).toMatchObject({ count: 1, futureCount: 0, jobRoleName: null });
    expect(orang.fajar).toMatchObject({ disabled: true, count: 1 });
    expect(orang.luarKaryawan).toBeUndefined();
    expect(body.data.map((o) => o.name)).toEqual([...body.data.map((o) => o.name)].sort());
    const [baca] = await w.audit('dna.assessment_employees', 'read');
    expect(baca.meta.employeeIds).toEqual(expect.arrayContaining([eko, w.u.hr, nonaktif]));
  });

  it('T1 menghapus hasil mengembalikan hasil sebelumnya dan mencatat alasannya di audit', async () => {
    const gita = await karyawan('gita');
    await hasil(gita, 'Eskalasi insiden', 3, '2026-10-01');
    const salahOrang = await hasil(gita, 'Eskalasi insiden', 0, '2026-11-01');
    const from = { score: 0, assessedOn: '2026-11-01' };

    const tanpaAlasan = await w.api('post', `/dna/assessments/${salahOrang}/delete`, 'hr', { from, reason: 'salah ketik' });
    expect(tanpaAlasan.status).toBe(400);
    expect(tanpaAlasan.body.error.message).toBe('Pilih alasan');
    expect(await skorDipakai(gita, 'Eskalasi insiden')).toBe(0);

    const res = await w.api('post', `/dna/assessments/${salahOrang}/delete`, 'hr', { from, reason: 'wrong_employee' });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ id: salahOrang });
    expect(await skorDipakai(gita, 'Eskalasi insiden')).toBe(3);
    const [catatan] = await w.audit('dna.assessment', 'delete');
    expect(catatan).toMatchObject({ userId: w.u.hr, meta: { employeeIds: [gita], objectIds: [salahOrang], from, reason: 'wrong_employee' } });
    expect(catatan.meta).not.toHaveProperty('to');
    expect((await w.api('post', `/dna/assessments/${salahOrang}/delete`, 'hr', { from, reason: 'wrong_employee' })).status).toBe(404);
  });

  describe('T5 koreksi yang ditolak', () => {
    let hana; let id; const kini = { score: 2, assessedOn: '2026-11-05' };
    const patch = (body, who = 'hr', target = id) => w.api('patch', `/dna/assessments/${target}`, who, body);
    const hapus = (body, who = 'hr', target = id) => w.api('post', `/dna/assessments/${target}/delete`, who, body);
    beforeAll(async () => { hana = await karyawan('hana'); id = await hasil(hana, 'Eskalasi insiden', kini.score, kini.assessedOn); });
    /** Sesudah tiap penolakan, hasilnya tetap dan tidak ada audit perubahan baru. */
    const tetap = async () => (await w.api('get', `/dna/employees/${hana}/assessments`, 'hr')).body.data.assessments
      .map(({ score, assessedOn, correctedAt }) => ({ score, assessedOn, correctedAt }));
    afterEach(async () => {
      expect(await tetap()).toEqual([{ ...kini, correctedAt: null }]);
      expect((await w.audit('dna.assessment')).filter((a) => a.meta.objectIds[0] === id)).toEqual([]);
    });

    it.each([
      ['skor di luar 0-4', { score: 5, assessedOn: '2026-11-05' }, 'Skor harus bilangan bulat 0-4'],
      ['skor bukan bilangan bulat', { score: '3', assessedOn: '2026-11-05' }, 'Skor harus bilangan bulat 0-4'],
      ['tanggal mustahil', { score: 3, assessedOn: '2026-02-30' }, 'Tanggal asesmen tidak valid'],
      ['tanggal kosong', { score: 3 }, 'Tanggal asesmen tidak valid'],
      ['T2 tanggal masa depan', { score: 3, assessedOn: '2062-12-01' }, 'Tanggal asesmen 2062-12-01 ada di masa depan'],
      ['tanpa perubahan', kini, 'Skor dan tanggal sama dengan yang tersimpan'],
    ])('%s: 400', async (_nama, to, pesan) => {
      const res = await patch({ from: kini, to });
      expect(res.status).toBe(400);
      expect(res.body.error.message).toBe(pesan);
    });

    it('nilai yang dilihat HR sudah berubah, atau tidak dikirim: 409', async () => {
      for (const from of [{ ...kini, score: 1 }, { ...kini, assessedOn: '2026-11-04' }, undefined]) {
        for (const res of [await patch({ from, to: { score: 3, assessedOn: '2026-11-05' } }), await hapus({ from, reason: 'duplicate' })]) {
          expect(res.status).toBe(409);
          expect(res.body.error).toEqual({ code: 'INVALID_STATE', message: 'Hasil asesmen ini sudah berubah. Muat ulang lalu coba lagi.' });
        }
      }
    });

    it('organisasi lain, id bukan UUID, dan id yang tidak ada: 404', async () => {
      await w.flag('dna.assessment_correction', true, w.lain.id);
      const isi = { from: kini, to: { score: 3, assessedOn: '2026-11-05' }, reason: 'other' };
      const tidakAda = '00000000-0000-4000-8000-000000000000';
      for (const [who, target] of [['luar', id], ['hr', 'bukan-uuid'], ['hr', tidakAda]]) {
        expect((await patch(isi, who, target)).status).toBe(404);
        expect((await hapus(isi, who, target)).status).toBe(404);
      }
      for (const [who, target] of [['luar', hana], ['hr', 'bukan-uuid'], ['hr', tidakAda]]) {
        expect((await w.api('get', `/dna/employees/${target}/assessments`, who)).status).toBe(404);
      }
    });

    it('selain HR: 403, juga untuk membaca', async () => {
      for (const who of ['spv', 'ani', 'admin']) {
        for (const res of [await patch({}, who), await hapus({}, who), await w.api('get', '/dna/assessments/employees', who), await w.api('get', `/dna/employees/${w.u.ani}/assessments`, who)]) {
          expect(res.status).toBe(403);
        }
      }
    });

    it.each(['dna.assessment_correction', 'dna.development'])('flag %s mati: 403 FEATURE_DISABLED', async (key) => {
      await w.flag(key, false);
      try {
        for (const res of [await patch({}), await hapus({}), await w.api('get', '/dna/assessments/employees', 'hr'), await w.api('get', `/dna/employees/${hana}/assessments`, 'hr')]) {
          expect(res.status).toBe(403);
          expect(res.body.error.code).toBe('FEATURE_DISABLED');
        }
      } finally { await w.flag(key, true); }
    });

    it('audit gagal: perubahan dan penghapusan batal', async () => {
      for (const kirim of [() => patch({ from: kini, to: { score: 3, assessedOn: '2026-11-05' } }), () => hapus({ from: kini, reason: 'other' })]) {
        const insert = jest.spyOn(w.stores.audit, 'insert').mockRejectedValueOnce(new Error('audit tidak bisa ditulis'));
        const log = jest.spyOn(console, 'error').mockImplementation(() => {});
        try { expect((await kirim()).status).toBe(500); } finally { insert.mockRestore(); log.mockRestore(); }
      }
    });
  });

  it('T2 koreksi tanggal ke hari ini di WIB diterima, ke besok ditolak', async () => {
    const from = { score: 2, assessedOn: '2026-11-05' };
    const id = await hasil(await karyawan('indra'), 'Eskalasi insiden', from.score, from.assessedOn);
    const ke = (assessedOn) => w.api('patch', `/dna/assessments/${id}`, 'hr', { from, to: { score: 2, assessedOn } });
    const besok = await ke(hari(1));
    expect([besok.status, besok.body.error.message]).toEqual([400, `Tanggal asesmen ${hari(1)} ada di masa depan`]);
    expect((await ke(hari(0))).status).toBe(200);
  });

  it('T5 koreksi skor wawancara AI tidak menggeser jam selesainya, dan koreksi atas hasil sendiri ditandai di audit', async () => {
    const id = await hasil(w.u.hr, 'Analisis akar masalah', 1, '2026-11-10T20:15:00+07:00', { source: 'ai_interview' });
    await w.api('patch', `/dna/assessments/${id}`, 'hr', { from: { score: 1, assessedOn: '2026-11-10' }, to: { score: 2, assessedOn: '2026-11-10' } }).expect(200);
    const ekspor = (await w.api('get', `/employees/${w.u.hr}/export`, 'hr')).body.data.dna.assessments.find((a) => a.id === id);
    expect(ekspor).toMatchObject({ score: 2, source: 'ai_interview', assessedAt: '2026-11-10T13:15:00.000Z' });
    const catatan = (await w.audit('dna.assessment', 'update')).find((a) => a.meta.objectIds[0] === id);
    expect(catatan.meta.self).toBe(true);
  });
});

run('RV-3.17 kompetensi pensiun di impor dan pengaktifannya (Postgres)', () => {
  let w; let jabatan; const kompetensi = {};
  const pensiun = (nama) => `Kompetensi "${nama}" sudah dipensiunkan. Hapus dari berkas, atau minta HR mengaktifkannya lagi di Developmental Needs, tab Kamus kompetensi.`;
  const kamus = async () => (await w.api('get', `/dna/job-roles/${jabatan.id}/dictionary`, 'hr')).body.data;
  const namaKamus = async () => (await kamus()).competencies.map((c) => c.name);
  beforeAll(async () => {
    w = await dunia('pensiun');
    jabatan = (await w.api('post', '/dna/job-roles', 'hr', { name: 'Operator NOC' })).body.data;
    const isi = await w.api('post', '/dna/competencies/bulk', 'hr', { items: [
      { kind: 'job', jobRoleId: jabatan.id, name: 'Eskalasi insiden', code: 'ST-B4', programTier: 'basic' },
      { kind: 'job', jobRoleId: jabatan.id, name: 'Analisis log', code: 'ST-B1', programTier: 'basic' },
    ] });
    for (const c of isi.body.data) kompetensi[c.name] = c.id;
    await w.sql('UPDATE lna_competencies SET retired_at = now() WHERE id = :id', { id: kompetensi['Eskalasi insiden'] });
    await w.sql('UPDATE users SET job_role_id = :j WHERE id = :id', { j: jabatan.id, id: w.u.ani });
  });
  afterAll(() => w.tutup());

  it('T3 impor kamus menolak kompetensi pensiun dan tidak mengaktifkannya; baris lain tersimpan', async () => {
    const simpan = await w.impor('dna', 'dna_competencies', [
      'Job Role,Kompetensi,Kode,Level Program',
      'Operator NOC,eskalasi insiden,ST-B4,basic',
      'Operator NOC,Pemantauan jaringan,ST-B7,basic',
    ]).simpan();
    expect(simpan.body.data.result).toMatchObject({ imported: 1, rejected: [{ row: 2, reason: pensiun('Eskalasi insiden') }] });
    expect(await namaKamus()).toEqual(['Analisis log', 'Pemantauan jaringan']);
  });

  it('T3 impor hasil DNA menolak skor untuk kompetensi pensiun, lewat nama dan lewat ID', async () => {
    const simpan = await w.impor('dna', 'dna_results', [
      'Email,Kompetensi,ID Kompetensi,Skor',
      'ani@kd.test,eskalasi insiden,,3',
      `ani@kd.test,,${kompetensi['Eskalasi insiden']},3`,
      'ani@kd.test,Analisis log,,3',
    ]).simpan();
    expect(simpan.body.data.result).toMatchObject({ imported: 1, rejected: [{ row: 2, reason: pensiun('Eskalasi insiden') }, { row: 3, reason: pensiun('Eskalasi insiden') }] });
  });

  it('T3 impor modul dan katalog menolak nama yang hanya dimiliki kompetensi pensiun, dan menautkan kembaran aktifnya', async () => {
    const lama = (await w.api('post', '/dna/competencies', 'hr', { kind: 'job', jobRoleId: jabatan.id, name: 'Dokumentasi tiket' })).body.data.id;
    await w.sql('UPDATE lna_competencies SET retired_at = now() WHERE id = :id', { id: lama });
    const baru = (await w.api('post', '/dna/competencies', 'hr', { kind: 'job', jobRoleId: jabatan.id, name: 'Dokumentasi tiket' })).body.data.id;

    const modul = await w.impor('li', 'li_modules', [
      'Kode Modul,Nama Modul,Level,Kompetensi,Tipe Butir,Butir',
      'NOC-1,Eskalasi,basic,Analisis log; Eskalasi  Insiden,K,Alur eskalasi', // spasi ganda dan huruf besar: tetap dikenali
      'NOC-1,,,,S,Menulis eskalasi',
      'NOC-2,Dokumentasi,basic,Analisis log; Dokumentasi tiket,K,Isi tiket',
    ]).simpan();
    expect(modul.body.data.result).toMatchObject({ imported: 1, modules: 1, rejected: [{ row: 2, reason: pensiun('Eskalasi insiden') }, { row: 3, reason: pensiun('Eskalasi insiden') }] });
    expect((await w.api('get', '/li/modules', 'hr')).body.data.map((m) => m.code)).toEqual(['NOC-2']);
    const tautan = await w.sql('SELECT competency_id AS id FROM li_module_competencies WHERE tenant_id = :t', { t: w.tenant.id });
    expect(tautan.map((x) => x.id).sort()).toEqual([kompetensi['Analisis log'], baru].sort());

    const katalog = await w.impor('tna', 'catalog_courses', [
      'Kode Course,Judul Course,Kompetensi',
      'C-1,Eskalasi,Analisis log; Eskalasi insiden',
      'C-2,Dokumentasi,Dokumentasi tiket',
    ]).simpan();
    expect(katalog.body.data.result).toMatchObject({ imported: 1, rejected: [{ row: 2, reason: pensiun('Eskalasi insiden') }] });
    const [course] = (await w.api('get', '/tna/catalog', 'hr')).body.data;
    expect(course).toMatchObject({ ref: 'C-2', competencies: [{ id: baru }] });
  });

  it('T3 course tetap bisa dinonaktifkan sesudah kompetensinya pensiun, tanpa menautkan yang pensiun', async () => {
    const usang = (await w.api('post', '/dna/competencies', 'hr', { kind: 'job', jobRoleId: jabatan.id, name: 'Protokol usang' })).body.data.id;
    const impor = async (...baris) => (await w.impor('tna', 'catalog_courses', ['Kode Course,Judul Course,Kompetensi,Status', ...baris]).simpan()).body.data.result;
    const course = async (ref) => (await w.api('get', '/tna/catalog', 'hr')).body.data.find((c) => c.ref === ref);
    await impor('C-3,Protokol,Protokol usang; Analisis log,aktif', 'C-4,Protokol lama,Protokol usang,aktif', 'C-5,Protokol baru,Protokol usang,aktif');
    expect(await course('C-4')).toMatchObject({ active: true, competencies: [{ id: usang }] });
    await w.sql('UPDATE lna_competencies SET retired_at = now() WHERE id = :id', { id: usang });

    const sesudah = await impor(
      'C-1,Log,Analisis log,aktif',
      'C-3,Protokol,Protokol usang; Analisis log,nonaktif',
      'C-4,Protokol lama,protokol usang,nonaktif',
      'C-5,Protokol baru,Protokol usang,aktif',
      'C-6,Salah ketik,Protokol usagn,nonaktif', // tidak dikenal, bukan pensiun: tetap ditolak
    );
    expect(sesudah).toMatchObject({ imported: 3, rejected: [
      { row: 5, reason: pensiun('Protokol usang') },
      { row: 6, reason: 'Kompetensi "Protokol usagn" belum ada di kamus (impor Kamus kompetensi dulu)' },
    ] });
    expect(await course('C-3')).toMatchObject({ active: false, competencies: [{ id: kompetensi['Analisis log'] }] });
    expect(await course('C-4')).toMatchObject({ active: false, competencies: [] });
  });

  it('T3 Paket DACUM melewati kompetensi pensiun dan modulnya dengan peringatan, lalu menyimpan sisanya', async () => {
    const komp = (code, name) => ({ code, name, kind: 'job', programTier: 'basic', requiredScore: 3, importance: 3 });
    const modul = (code) => ({ code, name: `Modul ${code}`, level: 'basic', items: [{ kind: 'K', text: `Butir ${code}` }] });
    const paket = await writePackage({
      jobRole: { name: 'Operator NOC' }, levels: [{ name: 'Junior', programTier: 'basic' }],
      competencies: [komp('ST-B4', 'Eskalasi insiden'), komp('ST-B2', 'Membaca dasbor')], modules: [modul('ST-B4'), modul('ST-B2')],
    });
    const { batch, preview } = (await w.unggah('/tenant-admin/dacum-package?filename=paket.xlsx', 'admin', paket)).body.data;
    expect(preview).toMatchObject({ canCommit: true, errors: [], warnings: [
      { sheet: 'Kamus', row: 2, message: pensiun('Eskalasi insiden') },
      { sheet: 'Modul', row: 2, message: `Modul ST-B4 dilewati. ${pensiun('Eskalasi insiden')}` },
    ] });
    await w.api('post', `/tenant-admin/dacum-package/${batch.id}/commit`, 'admin', {}).expect(200);
    expect(await namaKamus()).toContain('Membaca dasbor');
    expect(await namaKamus()).not.toContain('Eskalasi insiden');
    const kode = (await w.api('get', '/li/modules', 'hr')).body.data.map((m) => m.code);
    expect(kode).toContain('ST-B2');
    expect(kode).not.toContain('ST-B4');
  });

  describe('T6 HR mengaktifkan lagi kompetensi pensiun', () => {
    let peran; let id;
    const aktifkan = (who = 'hr', target = id) => w.api('post', `/dna/competencies/${target}/reactivate`, who, {});
    const jabatanDi = async (who) => (await w.api('get', '/dna/development/overview', who)).body.data.jobs.find((j) => j.id === peran.id);
    const kamusDi = async (who) => (await w.api('get', `/dna/job-roles/${peran.id}/dictionary`, who)).body.data;
    beforeAll(async () => {
      peran = (await w.api('post', '/dna/job-roles', 'hr', { name: 'Analis NOC', levels: [{ name: 'Junior' }] })).body.data;
      id = (await w.api('post', '/dna/competencies', 'hr', { kind: 'job', jobRoleId: peran.id, careerLevelId: peran.levels[0].id, name: 'Topologi lama', code: 'AN-1' })).body.data.id;
      await w.sql('UPDATE lna_competencies SET retired_at = now(), approved_at = now(), approved_by = :hr WHERE id = :id', { id, hr: w.u.hr });
    });

    it('HR melihat apa yang pensiun, juga di jabatan yang tidak punya kompetensi lain; atasan tidak', async () => {
      expect(await jabatanDi('hr')).toMatchObject({ dictionary: 'none', hasRetired: true });
      expect((await kamusDi('hr')).retired).toEqual([{ id, code: 'AN-1', name: 'Topologi lama', careerLevelName: 'Junior' }]);
      expect(await jabatanDi('spv')).not.toHaveProperty('hasRetired');
      expect(await kamusDi('spv')).not.toHaveProperty('retired');
    });

    it('ditolak: kembaran aktif 409, organisasi lain dan id asing 404, selain HR dan flag mati 403', async () => {
      const kembar = (await w.api('post', '/dna/competencies', 'hr', { kind: 'job', jobRoleId: peran.id, careerLevelId: peran.levels[0].id, name: ' topologi LAMA' })).body.data.id;
      const ada = await aktifkan();
      expect(ada.status).toBe(409);
      expect(ada.body.error).toEqual({ code: 'CONFLICT', message: 'Sudah ada kompetensi aktif dengan nama yang sama di jabatan dan jenjang ini' });
      await w.sql('DELETE FROM lna_competencies WHERE id = :kembar', { kembar });
      for (const [who, target] of [['luar', id], ['hr', 'bukan-uuid'], ['hr', '00000000-0000-4000-8000-000000000000']]) expect((await aktifkan(who, target)).status).toBe(404);
      for (const who of ['spv', 'ani', 'admin']) expect((await aktifkan(who)).status).toBe(403);
      await w.flag('dna.development', false);
      const mati = await aktifkan();
      await w.flag('dna.development', true);
      expect([mati.status, mati.body.error.code]).toEqual([403, 'FEATURE_DISABLED']);
    });

    it('audit gagal: kompetensi tetap pensiun', async () => {
      const insert = jest.spyOn(w.stores.audit, 'insert').mockRejectedValueOnce(new Error('audit tidak bisa ditulis'));
      const log = jest.spyOn(console, 'error').mockImplementation(() => {});
      try { expect((await aktifkan()).status).toBe(500); } finally { insert.mockRestore(); log.mockRestore(); }
      expect((await kamusDi('hr')).retired).toHaveLength(1);
    });

    it('berhasil: masuk kamus tanpa pengesahan, tercatat di audit, dan tidak bisa diaktifkan dua kali', async () => {
      const res = await aktifkan();
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({ id, name: 'Topologi lama' });
      const sesudah = await kamusDi('hr');
      expect(sesudah).toMatchObject({ retired: [], competencies: [{ id, approvedAt: null }] });
      expect(await jabatanDi('hr')).toMatchObject({ dictionary: 'available', hasRetired: false });
      expect(await w.audit('dna.dictionary')).toEqual([{ userId: w.u.hr, action: 'update', meta: { role: 'hr_admin', event: 'reactivate', jobRoleId: peran.id, competencyId: id } }]);

      const lagi = await aktifkan();
      expect(lagi.status).toBe(409);
      expect(lagi.body.error).toEqual({ code: 'CONFLICT', message: 'Kompetensi ini sudah aktif' });
    });

    it('nama yang sama di jenjang lain atau di jabatan lain bukan kembaran', async () => {
      const buat = async (name, jobRoleId, careerLevelId) => (await w.api('post', '/dna/competencies', 'hr', { kind: 'job', jobRoleId, careerLevelId, name })).body.data.id;
      const pensiunkan = (x) => w.sql('UPDATE lna_competencies SET retired_at = now() WHERE id = :x', { x });
      const junior = await buat('Rotasi jaga', peran.id, peran.levels[0].id);
      const umum = await buat('Rotasi jaga', peran.id);
      const lain = await buat('Rotasi jaga', jabatan.id);
      await pensiunkan(junior);
      expect((await aktifkan('hr', junior)).status).toBe(200); // umum aktif, tetapi berlaku untuk semua jenjang
      await pensiunkan(umum);
      expect((await aktifkan('hr', umum)).status).toBe(200); // lain aktif, tetapi di jabatan lain
      expect(lain).toEqual(expect.any(String));
    });
  });
});

run('RV-3.17 daur hidup proyek (Postgres)', () => {
  let w;
  const proyek = async (name) => (await w.api('post', '/projects', 'hr', { name })).body.data.id;
  const ubah = (id, body, who = 'hr') => w.api('patch', `/projects/${id}`, who, body);
  const daftar = async (query = '') => (await w.api('get', `/projects${query}`, 'hr')).body.data.map((p) => p.name);
  beforeAll(async () => {
    w = await dunia('proyek');
    for (const t of [w.tenant.id, w.lain.id]) await w.flag('projects.lifecycle', true, t);
  }, 30000);
  afterAll(() => w.tutup());

  it('T4 proyek yang diarsipkan hilang dari daftar, ada di arsip, dan kembali sesudah Kembalikan; tiap langkah tercatat di audit', async () => {
    const id = await proyek('Siklus Q3');
    const berikutnya = await proyek('Siklus Q4');

    const tutup = await ubah(id, { status: 'closed' });
    expect(tutup.status).toBe(200);
    expect(tutup.body.data).toEqual({ id, name: 'Siklus Q3', status: 'closed', archivedAt: null });
    expect(await daftar()).toEqual(['Siklus Q4', 'Siklus Q3']);
    expect(await daftar('?archived=true')).toEqual([]);

    expect((await ubah(id, { archived: true })).body.data).toEqual({ id, name: 'Siklus Q3', status: 'closed', archivedAt: expect.any(String) });
    expect(await daftar()).toEqual(['Siklus Q4']);
    expect(await daftar('?archived=true')).toEqual(['Siklus Q3']);

    expect((await ubah(id, { archived: false })).body.data).toEqual({ id, name: 'Siklus Q3', status: 'closed', archivedAt: null });
    expect(await daftar()).toEqual(['Siklus Q4', 'Siklus Q3']);
    expect((await ubah(id, { status: 'active' })).body.data).toMatchObject({ status: 'active' });

    const [terbuka, ditutup, arsip, aktif] = [{ status: 'draft', archived: false }, { status: 'closed', archived: false }, { status: 'closed', archived: true }, { status: 'active', archived: false }];
    const dibuat = (projectId) => ({ userId: w.u.hr, action: 'create', meta: { role: 'hr_admin', projectId } });
    const catatan = (from, to) => ({ userId: w.u.hr, action: 'update', meta: { role: 'hr_admin', projectId: id, from, to } });
    expect(await w.audit('project')).toEqual([
      dibuat(id), dibuat(berikutnya), catatan(terbuka, ditutup), catatan(ditutup, arsip), catatan(arsip, ditutup), catatan(ditutup, aktif),
    ]);
  });

  it('T7 nama proyek lebih panjang dari kolomnya ditolak dengan pesan, 255 karakter diterima', async () => {
    const buat = (n) => w.api('post', '/projects', 'hr', { name: 'N'.repeat(n) });
    const res = await buat(256);
    expect([res.status, res.body.error.message]).toEqual([400, 'Nama proyek maksimal 255 karakter']);
    expect((await buat(255)).status).toBe(201);
  });

  it('T7 proyek yang ditutup menolak pekerjaan baru di tiga tempat dan tidak ditawarkan ke impor, lalu menerimanya lagi sesudah dibuka', async () => {
    await w.flag('dna.ai_interview', true);
    const id = await proyek('Siklus lama');
    const pilihan = async () => (await w.api('get', '/tenant-admin/imports/choices', 'admin')).body.data.projects.map((p) => p.name);
    const berkas = w.impor('tna', 'tna_performance', ['Employee ID,Email,OKR,Target,Realisasi,Periode', 'KD-ani,,Tiket selesai,10,8,Q4 2026']);
    const kirim = {
      jadwalTna: () => w.api('post', `/tna/projects/${id}/interviews`, 'hr', { scope: 'red_only' }),
      jadwalDna: () => w.api('post', '/dna/sessions', 'hr', { projectId: id, intervieweeIds: [w.u.budi] }),
      kinerjaJson: () => w.api('post', '/tna/performance/import', 'hr', { period: '2026-Q4', projectId: id, rows: [{ email: 'ani@kd.test', name: 'Tiket selesai', target: 10, actual: 8 }] }),
      kinerjaBerkas: () => berkas.periksa({ projectId: id }),
    };
    expect(await pilihan()).toContain('Siklus lama');

    await ubah(id, { status: 'closed' });
    const pesan = 'Proyek sudah ditutup, pilih proyek lain';
    for (const k of ['jadwalTna', 'jadwalDna', 'kinerjaJson']) {
      const res = await kirim[k]();
      expect({ k, status: res.status, error: res.body.error }).toEqual({ k, status: 409, error: { code: 'PROJECT_CLOSED', message: pesan } });
    }
    const ditolak = await kirim.kinerjaBerkas();
    expect([ditolak.status, ditolak.body.error.message]).toEqual([400, pesan]);
    const asing = await berkas.periksa({ projectId: 'bukan-uuid' });
    expect([asing.status, asing.body.error.message]).toEqual([400, 'Proyek tidak ditemukan']);
    expect(await pilihan()).not.toContain('Siklus lama');

    await ubah(id, { status: 'active' });
    expect(await pilihan()).toContain('Siklus lama');
    for (const [k, status] of [['kinerjaBerkas', 200], ['kinerjaJson', 201], ['jadwalTna', 201], ['jadwalDna', 201]]) expect({ k, status: (await kirim[k]()).status }).toEqual({ k, status });
  });

  it('T7 langkah yang tidak sah 409, isi tidak dikenal 400, proyek asing 404, selain HR dan flag mati 403, audit gagal membatalkan', async () => {
    const id = await proyek('Siklus uji');
    const usang = async (body) => {
      const res = await ubah(id, body);
      expect({ body, status: res.status, error: res.body.error }).toEqual({ body, status: 409, error: { code: 'INVALID_STATE', message: 'Status proyek sudah berubah. Muat ulang lalu coba lagi.' } });
    };
    for (const body of [{ status: 'active' }, { archived: true }, { archived: false }]) await usang(body); // masih terbuka
    await ubah(id, { status: 'closed' });
    for (const body of [{ status: 'closed' }, { archived: false }]) await usang(body); // ditutup, belum diarsipkan
    await ubah(id, { archived: true });
    for (const body of [{ status: 'closed' }, { status: 'active' }, { archived: true }]) await usang(body); // diarsipkan

    for (const body of [{}, { status: 'draft' }, { archived: 'false' }, { archived: false, status: 'closed' }, { name: 'Ganti' }]) {
      const res = await ubah(id, body);
      expect({ body, status: res.status, pesan: res.body.error.message }).toEqual({ body, status: 400, pesan: 'Isi status (active atau closed) atau archived (true atau false)' });
    }
    for (const [target, who] of [[id, 'luar'], ['bukan-uuid', 'hr'], ['00000000-0000-4000-8000-000000000000', 'hr']]) {
      expect((await ubah(target, { archived: false }, who)).status).toBe(404);
    }
    for (const who of ['spv', 'ani', 'admin']) {
      expect((await ubah(id, { archived: false }, who)).status).toBe(403);
      expect((await w.api('get', '/projects?archived=true', who)).status).toBe(403);
      expect((await w.api('get', '/projects', who)).status).toBe(200);
    }
    await w.flag('projects.lifecycle', false);
    const mati = [await ubah(id, { archived: false }), await w.api('get', '/projects?archived=true', 'hr')];
    await w.flag('projects.lifecycle', true);
    expect(mati.map((r) => [r.status, r.body.error.code])).toEqual([[403, 'FEATURE_DISABLED'], [403, 'FEATURE_DISABLED']]);

    const insert = jest.spyOn(w.stores.audit, 'insert').mockRejectedValueOnce(new Error('audit tidak bisa ditulis'));
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    try { expect((await ubah(id, { archived: false })).status).toBe(500); } finally { insert.mockRestore(); log.mockRestore(); }
    expect(await daftar('?archived=true')).toEqual(['Siklus uji']);
  });
});
