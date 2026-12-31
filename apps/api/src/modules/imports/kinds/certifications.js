'use strict';
// Sertifikat karyawan dari luar ELGOS (MoM UAT 23 Des, action item 10; spek docs/designs/sertifikat-kompetensi.md bagian 7).
// Kolom diminta Mas Abdan: judul, penyelenggara, tanggal lulus, tanggal kedaluwarsa. "Email tidak perlu" = tidak ada kolom
// email tambahan; Email tetap boleh dipakai sebagai pengenal karyawan seperti semua impor.
const v = require('../values');
const { FLAGS } = require('../../../core/flags');
const { EMPLOYEE_FIELDS, employeeFinder, employeeError, NOT_FOUND } = require('./common');

const MAX_TEXT = 200;
const todayWib = (now = new Date()) => new Date(now.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
const keyOf = (userId, title, issuer) => `${userId}|${title.toLowerCase()}|${issuer.toLowerCase()}`;

function requiredText(row, key, label) {
  const s = v.text(row[key]);
  if (!s) return { error: `${label} wajib diisi` };
  if (s.length > MAX_TEXT) return { error: `${label} paling banyak ${MAX_TEXT} karakter` };
  return { value: s };
}

module.exports = {
  key: 'dna_certifications',
  label: 'Sertifikat karyawan',
  description: 'Sertifikat dari luar ELGOS (mis. AWS, PMP): judul, penyelenggara, tanggal lulus, dan tanggal kedaluwarsa.',
  submodules: ['dna'],
  flag: FLAGS.DNA_CERTIFICATIONS,
  // data karyawan: ditolak untuk Admin Platform (fail closed, PK-U4)
  configData: false,
  fields: [
    ...EMPLOYEE_FIELDS,
    { key: 'title', header: 'Judul Sertifikasi', required: true, aliases: ['judul', 'judul sertifikat', 'nama sertifikasi', 'nama sertifikat', 'sertifikasi', 'sertifikat', 'certification', 'certificate'], example: 'AWS Certified Cloud Practitioner', help: 'Nama sertifikat seperti tertulis di sertifikatnya.' },
    { key: 'issuer', header: 'Penyelenggara', required: true, aliases: ['issuer', 'issued by', 'dikeluarkan oleh', 'diterbitkan oleh', 'lembaga', 'penerbit'], example: 'Amazon Web Services', help: 'Lembaga yang mengeluarkan sertifikat.' },
    { key: 'passedAt', header: 'Tanggal Lulus', required: true, aliases: ['tgl lulus', 'tanggal terbit', 'passed at', 'issue date', 'tanggal sertifikat'], example: '2026-06-01', help: 'Format 2026-06-01 atau 01/06/2026.' },
    { key: 'expiresAt', header: 'Tanggal Kedaluwarsa', aliases: ['tgl kedaluwarsa', 'kedaluwarsa', 'expired', 'expiry', 'expiry date', 'berlaku sampai', 'masa berlaku'], example: '2029-06-01', help: 'Kosong bila sertifikat tidak kedaluwarsa.' },
  ],
  async context({ stores, tenantId, rows }) {
    const find = await employeeFinder(stores, tenantId, rows);
    const existing = await stores.certifications.importContext(tenantId);
    return { find, seen: new Set(), existing, today: todayWib() };
  },
  validate(row, ctx) {
    const e = employeeError(row); if (e) return { error: e };
    const title = requiredText(row, 'title', 'Judul Sertifikasi'); if (title.error) return title;
    const issuer = requiredText(row, 'issuer', 'Penyelenggara'); if (issuer.error) return issuer;
    if (v.blank(row.passedAt)) return { error: 'Tanggal Lulus wajib diisi' };
    const passed = v.date(row.passedAt);
    if (!passed) return { error: 'Tanggal Lulus tidak valid' };
    const passedAt = v.isoDate(passed);
    if (passedAt > ctx.today) return { error: 'Tanggal Lulus tidak boleh di masa depan' };
    let expiresAt = null;
    if (!v.blank(row.expiresAt)) {
      const exp = v.date(row.expiresAt);
      if (!exp) return { error: 'Tanggal Kedaluwarsa tidak valid' };
      expiresAt = v.isoDate(exp);
      if (expiresAt < passedAt) return { error: 'Tanggal Kedaluwarsa tidak boleh sebelum Tanggal Lulus' };
    }
    const u = ctx.find(row); if (!u) return { error: NOT_FOUND };
    const key = keyOf(u.id, title.value, issuer.value);
    if (ctx.seen.has(key)) return { error: 'Karyawan dengan judul dan penyelenggara sertifikat yang sama muncul lebih dari sekali' };
    ctx.seen.add(key);
    const prior = ctx.existing.find((c) => keyOf(c.userId, c.title, c.issuer) === key);
    if (prior && prior.source === 'upload') return { error: 'Sertifikat ini diunggah karyawan; ubah di layar sertifikat' };
    return { value: { userId: u.id, title: title.value, issuer: issuer.value, passedAt, expiresAt } };
  },
  async commit({ stores, tenantId, values, user, batchId }) {
    const r = await stores.certifications.upsertImported(tenantId, values, { createdBy: user && user.id, importBatchId: batchId || null });
    return { certifications: r.created + r.updated, created: r.created, updated: r.updated };
  },
};
