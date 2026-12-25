'use strict';
// MoM UAT final (c): paling banyak 3 run wawancara AI per karyawan per gap per proyek (spek mom-uat-final-15des bagian 3).
// Lewat API sungguhan, Postgres, dan penyedia stub. Jalan hanya bila DATABASE_URL di-set dan migrasi sudah dijalankan.
const crypto = require('crypto');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { createStubProvider } = require('../../src/ai/stub-provider');
const { FLAGS } = require('../../src/core/flags');
const { makeConfig } = require('../helpers');
const { siapkanTenant, tambahPengguna, pembuatMasuk, hapusTenant, langkah, kodeGalat } = require('../alur/driver');
const { JABATAN, KOMPETENSI, PERIODE } = require('../alur/data');

const run = process.env.DATABASE_URL ? describe : describe.skip;
const KPI = 'First Contact Resolution (%)';
const KPI_LAIN = 'Customer Satisfaction (%)';
const JAWABAN = 'Saya belum paham langkah eskalasi pelanggan yang marah.';
const wibDate = (offsetDays) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(Date.now() + offsetDays * 86400_000));

run('Batas 3 wawancara per karyawan per gap per proyek', () => {
  let db; let a; let projectId; let ref; let refLain; let semua;
  const tenantIds = [];
  const orang = {};
  const slug = `batas-wwc-${crypto.randomBytes(3).toString('hex')}`;
  const tugas = (body) => ({ projectId, gap: ref, mode: 'affected', dueDate: wibDate(5), durationMinutes: 15, ...body });
  const sesiBaru = async (body) => {
    const res = await a.gap.tugaskan(orang.hr, tugas(body));
    expect(res.status).toBe(201);
    return res.body.data.assigned[0].sessionId;
  };
  const mulai = async (sid) => expect((await a.tna.setuju(orang.x, sid)).status).toBe(200);

  beforeAll(async () => {
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    const config = makeConfig();
    let st;
    a = langkah(createApp({ config, stores: (st = createStores(db)), ai: createStubProvider() }), pembuatMasuk(config, st.authSessions));
    const t = await siapkanTenant(db, {
      slug,
      flags: [FLAGS.MODULE_DNA, FLAGS.MODULE_TNA, FLAGS.TNA_GAP_BOARD, FLAGS.TNA_INTERVIEW_ASSIGNMENT, FLAGS.TNA_INTERVIEW_SUMMARY],
    });
    tenantIds.push(t.id);
    orang.hr = await tambahPengguna(db, t.id, { nama: 'HR Contoh', email: `hr@${slug}.test`, employeeId: 'E-HR', peran: 'hr_admin' });
    orang.x = await tambahPengguna(db, t.id, { nama: 'Rina Contoh', email: `rina@${slug}.test`, employeeId: 'E-UJI-01', peran: 'learner' });
    orang.y = await tambahPengguna(db, t.id, { nama: 'Budi Contoh', email: `budi@${slug}.test`, employeeId: 'E-UJI-02', peran: 'learner' });
    const role = await a.dna.buatJabatan(orang.hr, JABATAN, KOMPETENSI);
    semua = { mode: 'all_job_role', jobRoleId: role.id };
    await a.dna.tempatkan(orang.hr, orang.x, role);
    await a.dna.tempatkan(orang.hr, orang.y, role);
    projectId = await a.buatProyek(orang.hr, 'Batas wawancara');
    await a.tna.imporKinerja(orang.hr, {
      period: PERIODE,
      projectId,
      rows: [
        { employeeId: orang.x.employeeId, metricType: 'kpi', name: KPI, target: 80, actual: 62 },
        { employeeId: orang.x.employeeId, metricType: 'kpi', name: KPI_LAIN, target: 90, actual: 70 },
      ],
    });
    const rows = await a.gap.okr(orang.hr, PERIODE);
    ref = a.gap.refDari(rows.find((r) => r.name === KPI));
    refLain = a.gap.refDari(rows.find((r) => r.name === KPI_LAIN));
  });

  afterAll(async () => {
    await hapusTenant(db, tenantIds);
    await db.close();
  });

  it('run dihitung per mulai dan per ulangi; sesi yang diulang lalu dibatalkan tetap terhitung; ulangi ke-4 ditolak INTERVIEW_LIMIT', async () => {
    const pertama = await sesiBaru();
    await mulai(pertama); // run 1
    expect((await a.tna.ulangi(orang.x, pertama)).status).toBe(200);
    expect((await a.gap.batalkan(orang.hr, pertama)).status).toBe(200);

    const kedua = await sesiBaru();
    await mulai(kedua); // run 2
    expect((await a.tna.ulangi(orang.x, kedua)).status).toBe(200);
    await mulai(kedua); // run 3
    const ditolak = await a.tna.ulangi(orang.x, kedua);
    expect(ditolak.status).toBe(409);
    expect(kodeGalat(ditolak)).toBe('INTERVIEW_LIMIT');
    expect(ditolak.body.error.message).toContain('Batas 3 wawancara untuk gap ini sudah tercapai');
    // Jawaban yang sudah ada tidak terhapus oleh penolakan
    expect(await a.tna.sesi(orang.x, kedua)).toMatchObject({ status: 'in_progress' });
  });

  it('setelah 3 run, penugasan gap yang sama ke karyawan itu saja ditolak 409 INTERVIEW_LIMIT dengan batas di jawaban', async () => {
    const [sesi] = (await a.tna.sesiSaya(orang.x)).filter((s) => s.status === 'in_progress');
    expect((await a.tna.jawab(orang.x, sesi.id, JAWABAN)).status).toBe(200);
    expect((await a.tna.ringkasan(orang.x, sesi.id)).status).toBe(201);
    expect((await a.tna.kirimRingkasan(orang.x, sesi.id, {})).status).toBe(202);
    await a.tungguAnalisis();

    const res = await a.gap.tugaskan(orang.hr, tugas({ ...semua, employeeIds: [orang.x.id] }));
    expect(res.status).toBe(409);
    expect(kodeGalat(res)).toBe('INTERVIEW_LIMIT');
    expect(res.body.error.message).toBe('Batas 3 wawancara untuk gap ini sudah tercapai. Tinjau hasil wawancara sebelumnya.');
  });

  it('karyawan lain tetap ditugaskan; campuran alasan tanpa yang ditugaskan memberi 200 dengan alasan per karyawan', async () => {
    const campur = await a.gap.tugaskan(orang.hr, tugas(semua));
    expect(campur.status).toBe(201);
    expect(campur.body.data).toMatchObject({ limit: 3, assigned: [{ employeeId: orang.y.id }], skipped: [{ employeeId: orang.x.id, reason: 'limit' }] });

    const lagi = await a.gap.tugaskan(orang.hr, tugas(semua));
    expect(lagi.status).toBe(200);
    expect(lagi.body.data.assigned).toEqual([]);
    expect(lagi.body.data.skipped).toEqual(expect.arrayContaining([
      { employeeId: orang.x.id, reason: 'limit' }, { employeeId: orang.y.id, reason: 'open_session' },
    ]));
  });

  it('gap lain dan proyek lain untuk karyawan yang sama tetap bisa ditugaskan', async () => {
    const gapLain = await a.gap.tugaskan(orang.hr, tugas({ gap: refLain, employeeIds: [orang.x.id] }));
    expect(gapLain.status).toBe(201);
    expect((await a.gap.batalkan(orang.hr, gapLain.body.data.assigned[0].sessionId)).status).toBe(200);

    const proyekLain = await a.buatProyek(orang.hr, 'Batas wawancara periode berikut');
    const res = await a.gap.tugaskan(orang.hr, tugas({ projectId: proyekLain, employeeIds: [orang.x.id] }));
    expect(res.status).toBe(201);
  });
});
