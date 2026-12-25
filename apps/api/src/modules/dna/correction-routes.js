'use strict';
// RV-3.17: HR mengoreksi atau menghapus satu hasil asesmen (docs/designs/rv-3-17-koreksi-data.md bagian 7.1).
// Dipasang di router `dna` (requireSubmodule('dna')), di balik flag dna.development + dna.assessment_correction.
// Hanya HR, yang melihat semua karyawan organisasinya (RG-3), jadi visibleEmployeeScope tidak dipakai.
const { requireRole, ROLES } = require('../../core/rbac');
const { FLAGS, requireFlag } = require('../../core/flags');
const { badRequest, notFound, HttpError } = require('../../core/errors');
const { wrap } = require('../interviews');
const { date } = require('../imports/values');
const { todayJakarta } = require('../ld/domain');
const { isUuid, b4Flag } = require('./development-routes');
const { latestByCompetency, when } = require('./gap');

// Pilihan tetap, bukan teks bebas: audit tidak ikut terhapus saat data karyawan dihapus.
const DELETE_REASONS = ['wrong_employee', 'wrong_competency', 'duplicate', 'other'];

const isDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && date(s) !== null;
const sameValue = (a, b) => Boolean(a && b) && a.score === b.score && a.assessedOn === b.assessedOn;
const valueOf = ({ score, assessedOn }) => ({ score, assessedOn });

function correctionRoutes(r, { stores, audit, flags }) {
  const gate = [
    b4Flag(flags),
    requireFlag(flags, FLAGS.DNA_ASSESSMENT_CORRECTION, 'Koreksi hasil asesmen belum diaktifkan untuk organisasi Anda'),
    requireRole(ROLES.HR_ADMIN),
  ];

  r.get('/assessments/employees', ...gate, wrap(async (req, res) => {
    const people = await stores.assessmentCorrection.people(req.tenantId);
    await audit.readIndividual(req, 'dna.assessment_employees', { employeeIds: people.map((p) => p.id), objectType: 'dna_assessment' });
    res.json({ data: people });
  }));

  r.get('/employees/:userId/assessments', ...gate, wrap(async (req, res) => {
    const userId = String(req.params.userId).toLowerCase();
    const person = isUuid(userId) ? await stores.people.get(req.tenantId, userId) : null;
    if (!person) throw notFound('Karyawan tidak ditemukan');
    const rows = await stores.assessmentCorrection.list(req.tenantId, person.id);
    const latest = latestByCompetency(rows);
    await audit.readIndividual(req, 'dna.assessments', { employeeIds: [person.id], objectType: 'dna_assessment', objectIds: rows.map((a) => a.id) });
    res.json({
      data: {
        person: { id: person.id, name: person.name, employeeId: person.employeeId, jobRoleName: person.jobRoleName },
        assessments: [...rows].reverse().sort((a, b) => when(b) - when(a)).map((a) => ({
          id: a.id, score: a.score, assessedOn: a.assessedOn, source: a.source, assessor: a.assessor,
          latest: latest.get(a.competencyId) === a, correctedAt: a.correctedAt,
          competency: { id: a.competencyId, code: a.code, name: a.name, retired: a.retired, jobRoleName: a.jobRoleName, careerLevelName: a.careerLevelName },
        })),
      },
    });
  }));

  /**
   * Jalankan change(row, tx) atas hasil asesmen di path selagi barisnya terkunci, lalu catat audit di transaksi yang sama.
   * change mengembalikan isi audit khusus tindakannya.
   */
  async function correct(req, action, change) {
    const id = String(req.params.id).toLowerCase();
    if (!isUuid(id)) throw notFound('Hasil asesmen tidak ditemukan');
    await stores.assessmentCorrection.withAssessment(req.tenantId, id, async (row, tx) => {
      if (!row) throw notFound('Hasil asesmen tidak ditemukan');
      if (!sameValue(row, (req.body || {}).from)) throw new HttpError(409, 'INVALID_STATE', 'Hasil asesmen ini sudah berubah. Muat ulang lalu coba lagi.');
      const detail = await change(row, tx);
      await audit.record(req, action, 'dna.assessment', {
        employeeIds: [row.userId], self: row.userId === req.user.id, objectType: 'dna_assessment', objectIds: [row.id],
        competencyId: row.competencyId, source: row.source, importBatchId: row.importBatchId, from: valueOf(row), ...detail,
      }, { transaction: tx.transaction });
    });
    return id;
  }

  r.patch('/assessments/:id', ...gate, wrap(async (req, res) => {
    const to = (req.body || {}).to || {};
    if (!(Number.isInteger(to.score) && to.score >= 0 && to.score <= 4)) throw badRequest('Skor harus bilangan bulat 0-4');
    if (!isDay(to.assessedOn)) throw badRequest('Tanggal asesmen tidak valid');
    if (to.assessedOn > todayJakarta()) throw badRequest(`Tanggal asesmen ${to.assessedOn} ada di masa depan`);
    const id = await correct(req, 'update', async (row, tx) => {
      if (sameValue(row, to)) throw badRequest('Skor dan tanggal sama dengan yang tersimpan');
      // tanggal baru = tengah malam UTC (07.00 WIB), sama dengan tanggal dari berkas impor
      await tx.update({ score: to.score, assessedAt: to.assessedOn === row.assessedOn ? null : date(to.assessedOn) });
      return { to: valueOf(to) };
    });
    res.json({ data: { id, ...valueOf(to) } });
  }));

  // POST, bukan DELETE: permintaannya membawa isi, dan isi pada DELETE bisa dibuang proxy
  r.post('/assessments/:id/delete', ...gate, wrap(async (req, res) => {
    const { reason } = req.body || {};
    if (!DELETE_REASONS.includes(reason)) throw badRequest('Pilih alasan');
    const id = await correct(req, 'delete', async (_row, tx) => { await tx.remove(); return { reason }; });
    res.json({ data: { id } });
  }));
}

module.exports = { correctionRoutes };
