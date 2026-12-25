'use strict';
// Hasil wawancara DNA manual (cadence 11 Nov, C2): satu baris = karyawan x kompetensi, skor 0-4.
// Kompetensi dicocokkan dengan kamus (nama tanpa beda huruf besar/kecil atau competencyId); tidak dibuat otomatis.
const v = require('../values');
const { todayJakarta } = require('../../ld/domain');
const { latestByCompetency } = require('../../dna/gap');
const { EMPLOYEE_FIELDS, employeeFinder, employeeError, NOT_FOUND, retiredError } = require('./common');

const UNKNOWN = 'Kompetensi tidak ada di kamus kompetensi organisasi ini';

/** Tanggal tanpa jam (tengah malam UTC = 07.00 WIB): sel angka Excel bisa membawa jam, dan 17.00 ke atas sudah besok di WIB. */
const dayOf = (value) => { const d = v.date(value); return d && v.date(v.isoDate(d)); };

/** RV-3.17: yang dihitung adalah hasil terbaru, jadi skor bertanggal masa depan menang atas semua koreksinya. */
function futureDateError(when) {
  const day = v.isoDate(when);
  return day > todayJakarta() ? `Tanggal Wawancara ${day} ada di masa depan` : null;
}

/**
 * T4 dan RV-3.17: dari kompetensi bernama sama, pilih yang berlaku untuk karyawan u. Langkahnya: yang berlaku untuk
 * posisinya (jabatan dan jenjangnya, lalu jabatannya tanpa jenjang, lalu tanpa jabatan), lalu jenjang lain di jabatannya,
 * lalu jabatan lain. Langkah pertama yang berisi menentukan: satu yang aktif dipakai, lebih dari satu ambigu, dan bila
 * hanya ada yang pensiun baris ditolak, supaya skornya tidak menempel ke kompetensi jabatan lain.
 * Return { comp } atau { error }.
 */
function pickForPosition(all, u) {
  const inRole = (c) => c.jobRoleId === u.jobRoleId;
  const steps = [
    [(c) => inRole(c) && c.careerLevelId === u.careerLevelId, (c) => inRole(c) && !c.careerLevelId, (c) => !c.jobRoleId],
    [inRole],
    [() => true],
  ];
  for (const tiers of steps) {
    const groups = tiers.map((t) => all.filter(t));
    const active = groups.map((g) => g.filter((c) => !c.retired)).find((g) => g.length);
    if (active) return active.length === 1 ? { comp: active[0] } : { error: 'Nama kompetensi dipakai beberapa jabatan atau jenjang; isi ID Kompetensi atau lengkapi jabatan dan jenjang karyawan' };
    const [retired] = groups.flat();
    if (retired) return { error: retiredError(retired.name) };
  }
  return { error: UNKNOWN };
}

module.exports = {
  key: 'dna_results',
  // RV-1.19 (U8-10): dulu "Hasil DNA manual (gap)", dikira tempat unggah OKR
  label: 'Skor kompetensi karyawan',
  description: 'Skor 0-4 per karyawan per kompetensi dari wawancara manual, dasar gap kompetensi. Bukan untuk data KPI atau OKR.',
  submodules: ['dna'],
  // PK-U4: data karyawan, ditolak untuk Super Admin (fail closed)
  configData: false,
  fields: [
    ...EMPLOYEE_FIELDS,
    { key: 'competency', header: 'Kompetensi', oneOf: 'competency', aliases: ['nama kompetensi', 'competency'], example: 'Memahami kontrak proyek', help: 'Nama persis seperti di kamus kompetensi.' },
    { key: 'competencyId', header: 'ID Kompetensi', oneOf: 'competency', aliases: ['competency id'], example: '', help: 'Opsional, pengganti nama kompetensi.' },
    { key: 'score', header: 'Skor', required: true, aliases: ['nilai', 'score', 'skor aktual', 'level kompetensi'], example: 2, help: 'Bilangan bulat 0-4.' },
    { key: 'evidence', header: 'Bukti', aliases: ['catatan', 'evidence', 'keterangan'], example: 'Belum bisa menjelaskan klausul SLA' },
    { key: 'assessor', header: 'Pewawancara', aliases: ['asesor', 'assessor', 'penilai'], example: 'Abdan', help: 'Kosong = memakai isian Pewawancara di layar impor.' },
    { key: 'assessedAt', header: 'Tanggal Wawancara', aliases: ['tanggal', 'tgl wawancara', 'assessed at', 'tanggal asesmen'], example: '2026-11-10' },
  ],
  options: [
    { key: 'assessor', label: 'Pewawancara (bila kolom kosong)', type: 'text' },
    { key: 'assessedAt', label: 'Tanggal wawancara (bila kolom kosong)', type: 'date' },
  ],
  checkOptions(o) {
    if (!o.assessedAt) return null;
    const when = v.date(o.assessedAt);
    return when ? futureDateError(when) : 'Tanggal wawancara tidak valid';
  },
  async context({ stores, tenantId, rows }) {
    const comps = await stores.dna.listCompetencies(tenantId, { withRetiredFlag: true });
    return { find: await employeeFinder(stores, tenantId, rows), comps };
  },
  validate(row, ctx, options = {}) {
    const e = employeeError(row); if (e) return { error: e };
    const score = v.integer(row.score);
    if (!(score >= 0 && score <= 4)) return { error: 'Skor harus bilangan bulat 0-4' };
    const u = ctx.find(row);
    let comp;
    if (!v.blank(row.competencyId)) {
      comp = ctx.comps.find((c) => c.id === v.text(row.competencyId));
      if (!comp) return { error: UNKNOWN };
      if (comp.retired) return { error: retiredError(comp.name) };
      if (!u) return { error: NOT_FOUND };
    } else {
      const name = v.text(row.competency).toLowerCase();
      const all = ctx.comps.filter((c) => c.name.trim().toLowerCase() === name);
      // temuan UAT 10 Des (T4): karyawan dicari dulu, supaya "tidak ditemukan" tidak tertutup galat nama ganda
      if (!u && all.length) return { error: NOT_FOUND };
      const picked = pickForPosition(all, u);
      if (picked.error) return picked;
      comp = picked.comp;
    }
    const when = dayOf(v.blank(row.assessedAt) ? options.assessedAt : row.assessedAt);
    if (!v.blank(row.assessedAt) && !when) return { error: 'Tanggal Wawancara tidak valid' };
    const future = when && futureDateError(when); if (future) return { error: future };
    return {
      value: {
        row: row.__row, userId: u.id, competencyId: comp.id, score, evidence: v.text(row.evidence) || null,
        assessor: v.text(row.assessor) || v.text(options.assessor) || null, assessedAt: when,
      },
    };
  },
  /** RV-3.17 `older`: nomor baris yang tersimpan tetapi belum dipakai, karena hasil sebelum impor ini lebih baru. */
  async commit({ stores, tenantId, values, batchId }) {
    const before = new Map();
    for (const a of await stores.dna.assessmentsFor(tenantId, [...new Set(values.map((x) => x.userId))])) {
      if (!before.has(a.userId)) before.set(a.userId, []);
      before.get(a.userId).push(a);
    }
    const older = [];
    for (const { row, ...a } of values) {
      const saved = await stores.dna.addAssessment(tenantId, { ...a, confidence: 1, source: 'manual_interview', importBatchId: batchId });
      if (latestByCompetency([...(before.get(a.userId) || []), saved]).get(a.competencyId) !== saved) older.push(row);
    }
    return { assessments: values.length, older };
  },
};
