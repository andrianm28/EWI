'use strict';
// MoM UAT final, butir 3.4 / action item 4 (putaran 2): setelah tindakan perbaikan Selesai, HR memicu wawancara ulang
// karyawan asal temuan untuk mengukur dampaknya. Satu per tindakan, di luar batas 3 run per gap.
// Spek: docs/designs/mom-uat-final-15des.md bagian 11.2. Jalan hanya bila DATABASE_URL di-set dan migrasi sudah dijalankan.
const crypto = require('crypto');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { createStubProvider } = require('../../src/ai/stub-provider');
const { FLAGS } = require('../../src/core/flags');
const { todayWib } = require('../../src/modules/ina/domain');
const { makeConfig } = require('../helpers');
const { siapkanTenant, tambahPengguna, pembuatMasuk, hapusTenant, langkah, kodeGalat, selamaMati } = require('../alur/driver');
const { JABATAN, KOMPETENSI, PERIODE } = require('../alur/data');

const run = process.env.DATABASE_URL ? describe : describe.skip;
const KPI = 'First Contact Resolution (%)';
const wibDate = (offsetDays) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(Date.now() + offsetDays * 86400_000));
const DONE = { status: 'done', note: 'SOP eskalasi baru sudah dibagikan ke tim.', evidenceUrl: 'https://docs.example.test/sop-baru' };

run('Wawancara ulang ukur dampak tindakan perbaikan', () => {
  let db; let a; let stores; let tenantId; let projectId; let ref; let sesiAsal;
  const tenantIds = [];
  const orang = {};
  const konteksAi = []; // konteks tiap pertanyaan yang diminta ke AI
  const slug = `dampak-${crypto.randomBytes(3).toString('hex')}`;
  const sql = (q, replacements = {}) => db.query(q, { replacements, type: 'SELECT' });
  const ina = (method, path, siapa, body) => a.mentah(method, `/api/ina${path}`, siapa, body);
  const dampak = (aid, siapa = orang.hr, body = {}) => ina('post', `/actions/${aid}/impact-interview`, siapa, body);
  const lihat = async (aid) => (await ina('get', `/actions/${aid}`, orang.hr)).body.data;

  /** Temuan non-pelatihan dari sesi `sessionId` -> serah ke Improvement Needs -> HR setujui untuk atasan. */
  async function tindakan(judul, sessionId = sesiAsal) {
    const f = await stores.tna.insertFinding(tenantId, { projectId, userId: orang.x.id, sessionId, category: 'non_training', title: judul, reviewStatus: 'approved' });
    expect((await a.mentah('post', '/api/tna/review/improvement-handoff', orang.hr, { findingIds: [f.id] })).status).toBe(200);
    const [{ id }] = await sql('SELECT id FROM ina_actions WHERE tenant_id = :t AND finding_id = :f', { t: tenantId, f: f.id });
    expect((await ina('post', `/actions/${id}/approve`, orang.hr, { category: 'sop', actionText: 'Perbarui SOP eskalasi tiket.', dueDate: todayWib(), ownerUserId: orang.spv.id })).status).toBe(200);
    return id;
  }
  const selesaikan = async (aid) => {
    expect((await ina('post', `/actions/${aid}/owner-status`, orang.spv, { status: 'in_progress' })).status).toBe(200);
    expect((await ina('post', `/actions/${aid}/owner-status`, orang.spv, DONE)).status).toBe(200);
  };

  beforeAll(async () => {
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    const config = makeConfig();
    const stub = createStubProvider();
    const ai = { ...stub, nextQuestion: (x) => { konteksAi.push(x.context); return stub.nextQuestion(x); } };
    a = langkah(createApp({ config, stores: (stores = createStores(db)), ai }), pembuatMasuk(config, stores.authSessions));
    const t = await siapkanTenant(db, {
      slug,
      flags: [FLAGS.MODULE_DNA, FLAGS.MODULE_TNA, FLAGS.TNA_GAP_BOARD, FLAGS.TNA_INTERVIEW_ASSIGNMENT, FLAGS.TNA_REVIEW_WORKSPACE,
        FLAGS.MODULE_INA, FLAGS.INA_DASHBOARD, FLAGS.INA_WORKFLOW, FLAGS.INA_IMPACT_INTERVIEW],
    });
    tenantId = t.id; tenantIds.push(t.id);
    orang.hr = await tambahPengguna(db, t.id, { nama: 'HR Contoh', email: `hr@${slug}.test`, employeeId: 'E-HR', peran: 'hr_admin' });
    orang.spv = await tambahPengguna(db, t.id, { nama: 'Atasan Contoh', email: `spv@${slug}.test`, employeeId: 'E-SPV', peran: 'supervisor' });
    orang.x = await tambahPengguna(db, t.id, { nama: 'Rina Contoh', email: `rina@${slug}.test`, employeeId: 'E-UJI-01', peran: 'learner', atasanId: orang.spv.id });
    const role = await a.dna.buatJabatan(orang.hr, JABATAN, KOMPETENSI);
    await a.dna.tempatkan(orang.hr, orang.x, role);
    projectId = await a.buatProyek(orang.hr, 'Ukur dampak');
    await a.tna.imporKinerja(orang.hr, { period: PERIODE, projectId, rows: [{ employeeId: orang.x.employeeId, metricType: 'kpi', name: KPI, target: 80, actual: 62 }] });
    ref = a.gap.refDari((await a.gap.okr(orang.hr, PERIODE)).find((r) => r.name === KPI));
    const res = await a.gap.tugaskan(orang.hr, { projectId, gap: ref, mode: 'affected', dueDate: wibDate(5), durationMinutes: 30 });
    expect(res.status).toBe(201);
    sesiAsal = res.body.data.assigned[0].sessionId;
    // Sesi asal sudah dipakai 3 run (mulai + 2 kali ulangi) dan selesai: batas per gap tercapai
    await db.query(`UPDATE lna_interview_sessions SET status = 'completed', started_at = now(), ended_at = now(), restart_count = 2
                     WHERE tenant_id = :t AND id = :id`, { replacements: { t: tenantId, id: sesiAsal } });
  });

  afterAll(async () => {
    await hapusTenant(db, tenantIds);
    await db.close();
  });

  it('sebelum Selesai: impactAvailable true, impact null, permintaan 409 NOT_DONE; atasan 403', async () => {
    orang.a1 = await tindakan('Eskalasi tiket marah belum jelas');
    expect(await lihat(orang.a1)).toMatchObject({ impact: null, impactAvailable: true });
    const res = await dampak(orang.a1);
    expect(res.status).toBe(409);
    expect(kodeGalat(res)).toBe('NOT_DONE');
    await selesaikan(orang.a1);
    expect((await dampak(orang.a1, orang.spv)).status).toBe(403);
  });

  it('flag mati: 403 dan jawaban tanpa kolom dampak', async () => {
    await selamaMati(db, tenantId, { flag: FLAGS.INA_IMPACT_INTERVIEW }, async () => {
      expect((await dampak(orang.a1)).status).toBe(403);
      const d = await lihat(orang.a1);
      expect(d.impact).toBeUndefined();
      expect(d.impactAvailable).toBeUndefined();
    });
  });

  it('Selesai: 201, sesi baru untuk karyawan temuan dengan gap sama dan label "(ukur dampak)", walau batas 3 run sudah tercapai', async () => {
    const batas = await a.gap.tugaskan(orang.hr, { projectId, gap: ref, mode: 'affected', dueDate: wibDate(5), durationMinutes: 15, employeeIds: [orang.x.id] });
    expect(kodeGalat(batas)).toBe('INTERVIEW_LIMIT');

    const res = await dampak(orang.a1, orang.hr, { dueDate: wibDate(3) });
    expect(res.status).toBe(201);
    const { impact } = res.body.data;
    expect(impact).toMatchObject({ status: 'scheduled' });
    const [s] = await sql(`SELECT interviewee_id AS "who", project_id AS "projectId", focus_kind AS kind, focus_metric_key AS "key", focus_period AS period,
                                  focus_label AS label, duration_minutes AS minutes, to_char(invite_expires_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS due
                             FROM lna_interview_sessions WHERE tenant_id = :t AND id = :id`, { t: tenantId, id: impact.sessionId });
    const [asal] = await sql('SELECT focus_metric_key AS "key", focus_label AS label FROM lna_interview_sessions WHERE id = :id', { id: sesiAsal });
    expect(s).toMatchObject({ who: orang.x.id, projectId, kind: 'okr', key: asal.key, period: PERIODE, label: `${asal.label} (ukur dampak)`, minutes: 15, due: wibDate(3) });
    expect(await lihat(orang.a1)).toMatchObject({ impact: { sessionId: impact.sessionId, status: 'scheduled' }, impactAvailable: true });
    // Karyawan melihat undangannya, dengan topik per jenis gap (bukan selalu "KPI")
    const milik = (await a.tna.sesiSaya(orang.x)).find((x) => x.id === impact.sessionId);
    expect(milik).toMatchObject({ focusKind: 'okr', focusMetricType: 'kpi', focusLabel: `${asal.label} (ukur dampak)`, focusImpact: true });
    const [audit] = await sql(`SELECT meta FROM audit_logs WHERE tenant_id = :t AND resource = 'tna.interview_assignment' AND meta->>'reason' = 'ina_impact'`, { t: tenantId });
    expect(audit.meta).toMatchObject({ actionId: orang.a1, objectIds: [impact.sessionId], employeeIds: [orang.x.id] });
  });

  it('kedua kalinya: 409 IMPACT_EXISTS; tindakan lain dari karyawan yang sama selama sesi dampak terbuka: 409 OPEN_SESSION', async () => {
    const lagi = await dampak(orang.a1);
    expect(lagi.status).toBe(409);
    expect(kodeGalat(lagi)).toBe('IMPACT_EXISTS');
    orang.a2 = await tindakan('Panduan shift malam belum ada');
    await selesaikan(orang.a2);
    const terbuka = await dampak(orang.a2);
    expect(terbuka.status).toBe(409);
    expect(kodeGalat(terbuka)).toBe('OPEN_SESSION');
  });

  it('sesi dampak dibatalkan: HR boleh meminta lagi', async () => {
    const { impact } = await lihat(orang.a1);
    expect((await a.gap.batalkan(orang.hr, impact.sessionId)).status).toBe(200);
    expect(await lihat(orang.a1)).toMatchObject({ impact: { sessionId: impact.sessionId, status: 'abandoned' } });
    const res = await dampak(orang.a1);
    expect(res.status).toBe(201);
    expect(res.body.data.impact.sessionId).not.toBe(impact.sessionId);
  });

  // Review 25 Des PR89-2: dampak diukur setelah penyelesaian; tindakan yang dibuka lagi harus bisa diukur ulang
  describe('tindakan Selesai dibuka lagi', () => {
    const ubah = (aid, status) => ina('patch', `/actions/${aid}`, orang.hr, { status });
    const statusSesi = async (id) => (await sql('SELECT status FROM lna_interview_sessions WHERE id = :id', { id }))[0].status;

    it('wawancara dampak yang belum dimulai dibatalkan dan dilepas; setelah Selesai lagi bisa diminta baru', async () => {
      const { impact } = await lihat(orang.a1);
      expect(impact.status).toBe('scheduled');
      const buka = await ubah(orang.a1, 'in_progress');
      expect(buka.status).toBe(200);
      expect(buka.body.data.impact).toBeNull();
      expect(await statusSesi(impact.sessionId)).toBe('abandoned');
      const [audit] = await sql(`SELECT meta FROM audit_logs WHERE tenant_id = :t AND resource = 'ina.action' AND meta ? 'impactReleased' ORDER BY id DESC LIMIT 1`, { t: tenantId });
      expect(audit.meta.impactReleased).toEqual({ sessionId: impact.sessionId, cancelled: true });

      expect((await ubah(orang.a1, 'done')).status).toBe(200);
      const res = await dampak(orang.a1);
      expect(res.status).toBe(201);
      expect(res.body.data.impact.sessionId).not.toBe(impact.sessionId);
      orang.sesiDampak = res.body.data.impact.sessionId;
    });

    it('wawancara dampak yang sudah selesai: hasilnya tetap, hanya tautannya dilepas', async () => {
      await db.query(`UPDATE lna_interview_sessions SET status = 'completed', started_at = now(), ended_at = now() WHERE id = :id`, { replacements: { id: orang.sesiDampak } });
      expect((await ubah(orang.a1, 'in_progress')).body.data.impact).toBeNull();
      expect(await statusSesi(orang.sesiDampak)).toBe('completed');
      expect((await ubah(orang.a1, 'done')).status).toBe(200);
      const res = await dampak(orang.a1);
      expect(res.status).toBe(201);
      expect((await a.gap.batalkan(orang.hr, res.body.data.impact.sessionId)).status).toBe(200);
    });
  });

  // Review 25 Des PR89-3
  it('akun karyawan nonaktif: impactAvailable false, permintaan 409 EMPLOYEE_INACTIVE; status yang sudah ada tetap', async () => {
    await db.query("UPDATE users SET status = 'disabled' WHERE id = :id", { replacements: { id: orang.x.id } });
    try {
      expect(await lihat(orang.a1)).toMatchObject({ impactAvailable: false, impact: { status: 'abandoned' } });
      const sebelum = await sql('SELECT count(*)::int AS n FROM lna_interview_sessions WHERE tenant_id = :t', { t: tenantId });
      const res = await dampak(orang.a1);
      expect(res.status).toBe(409);
      expect(kodeGalat(res)).toBe('EMPLOYEE_INACTIVE');
      expect(await sql('SELECT count(*)::int AS n FROM lna_interview_sessions WHERE tenant_id = :t', { t: tenantId })).toEqual(sebelum);
    } finally {
      await db.query("UPDATE users SET status = 'active' WHERE id = :id", { replacements: { id: orang.x.id } });
    }
    expect((await lihat(orang.a1)).impactAvailable).toBe(true);
  });

  it('temuan tanpa sesi wawancara bergap: impactAvailable false, permintaan 409 NO_INTERVIEW; tindakan tanpa temuan juga', async () => {
    const aid = await tindakan('Laporan dari survei, bukan wawancara', null);
    await selesaikan(aid);
    expect(await lihat(aid)).toMatchObject({ impactAvailable: false, impact: null });
    const res = await dampak(aid);
    expect(res.status).toBe(409);
    expect(kodeGalat(res)).toBe('NO_INTERVIEW');
  });

  it('proyek ditutup: 409 PROJECT_CLOSED', async () => {
    const aid = await tindakan('Template jawaban belum diperbarui');
    await selesaikan(aid);
    const [{ status: semula }] = await sql('SELECT status FROM lna_projects WHERE id = :p', { p: projectId });
    await db.query("UPDATE lna_projects SET status = 'closed' WHERE id = :p", { replacements: { p: projectId } });
    try {
      const res = await dampak(aid);
      expect(res.status).toBe(409);
      expect(kodeGalat(res)).toBe('PROJECT_CLOSED');
    } finally {
      await db.query('UPDATE lna_projects SET status = :semula WHERE id = :p', { replacements: { p: projectId, semula } });
    }
  });

  it('AI di sesi ukur dampak menerima topiknya dan daftar kompetensi jabatan, tanpa target kerja karyawan', async () => {
    // Sesi yang baru, apa pun keadaan sesi ukur dampak sebelumnya
    await a.gap.batalkan(orang.hr, (await lihat(orang.a1)).impact.sessionId);
    const { impact } = (await dampak(orang.a1)).body.data;
    expect((await a.mentah('post', `/api/tna/sessions/${impact.sessionId}/consent`, orang.x, { consentVersion: 'tna-dampak-v1.1' })).status).toBe(200);
    const dampakKe = konteksAi.at(-1);
    expect(dampakKe).toEqual({ focus: { kind: 'okr', label: expect.stringContaining(KPI), impact: true }, competencies: expect.any(Array), triggers: [] });
    expect(dampakKe.competencies.map((c) => c.name).sort()).toEqual(KOMPETENSI.map((k) => k.name).sort());
    // Targetnya ada dan belum tercapai, dan wawancara biasa memang menerimanya
    const [{ target }] = await sql('SELECT trigger_record_ids AS target FROM lna_interview_sessions WHERE id = :id', { id: sesiAsal });
    expect(target).toHaveLength(1);
  });
});
