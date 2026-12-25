'use strict';
const v = require('../values');

/** Kolom identitas karyawan: salah satu wajib (ID karyawan atau email). */
const EMPLOYEE_FIELDS = [
  { key: 'employeeId', header: 'ID Karyawan', oneOf: 'employee', aliases: ['nik', 'nip', 'employee id', 'employeeid', 'id pegawai', 'no karyawan', 'nomor karyawan'], example: 'E-1001', help: 'ID karyawan di sistem HR. Isi ini atau Email.' },
  { key: 'email', header: 'Email', oneOf: 'employee', aliases: ['e-mail', 'email karyawan', 'alamat email', 'surel'], example: 'dimas@perusahaan.co.id', help: 'Email kerja karyawan. Isi ini atau ID Karyawan.' },
];

/** Cari karyawan yang disebut di file sekaligus; return fungsi row -> user | null. */
async function employeeFinder(stores, tenantId, rows) {
  const employeeIds = [...new Set(rows.map((r) => v.text(r.employeeId)).filter(Boolean))];
  const emails = [...new Set(rows.map((r) => v.email(r.email)).filter(Boolean))];
  const users = await stores.people.resolve(tenantId, { employeeIds, emails });
  return (row) => {
    const id = v.text(row.employeeId); const em = v.email(row.email);
    return users.find((u) => (id && u.employeeId === id) || (em && u.email === em)) || null;
  };
}

function employeeError(row) {
  if (v.blank(row.employeeId) && v.blank(row.email)) return 'ID Karyawan atau Email wajib diisi';
  return null;
}

const NOT_FOUND = 'Karyawan tidak ditemukan di organisasi ini (impor Data Karyawan dulu)';

/** RV-3.17: impor tidak pernah menulis ke, menautkan ke, atau mengaktifkan kompetensi pensiun; hanya HR yang mengaktifkannya. */
const retiredError = (name) => `Kompetensi "${name}" sudah dipensiunkan. Hapus dari berkas, atau minta HR mengaktifkannya lagi di Developmental Needs, tab Kamus kompetensi.`;
/** RV-3.17: kode tidak dilepas saat pensiun; bila dipakai kompetensi lain, skor lama terbaca sebagai skor kompetensi itu. */
const retiredCodeError = (code, name) => `Kode ${code} milik kompetensi "${name}" yang sudah dipensiunkan. Pakai kode lain.`;

/**
 * RV-3.17: penaut nama kompetensi untuk modul dan katalog. Satu nama menaut ke semua kompetensi aktif bernama itu, bisa di
 * beberapa jabatan. Nama yang hanya dimiliki kompetensi pensiun, atau yang tidak ada di kamus, menolak seluruh selnya.
 * Dengan skipRetired, nama yang pensiun dilewati dan tidak menolak selnya.
 * Return fungsi (names, { skipRetired }) -> { ids } atau { error }.
 */
function competencyLinker(comps, keyOf) {
  const active = new Map(); const retired = new Map();
  for (const c of comps) {
    const k = keyOf(c.name);
    if (c.retired) retired.set(k, c.name);
    else active.set(k, [...(active.get(k) || []), c.id]);
  }
  return (names, { skipRetired = false } = {}) => {
    const ids = new Set();
    for (const n of names) {
      const k = keyOf(n);
      if (active.has(k)) active.get(k).forEach((id) => ids.add(id));
      else if (!retired.has(k)) return { error: `Kompetensi "${n}" belum ada di kamus (impor Kamus kompetensi dulu)` };
      else if (!skipRetired) return { error: retiredError(retired.get(k)) };
    }
    return { ids: [...ids] };
  };
}

const TIER_CHOICES = {
  basic: ['b', 'dasar', 'program dasar', 'learning program basic'],
  intermediate: ['i', 'menengah', 'program menengah', 'learning program intermediate'],
  advanced: ['a', 'advance', 'lanjutan', 'mahir', 'program lanjutan', 'learning program advanced'],
};

module.exports = { EMPLOYEE_FIELDS, employeeFinder, employeeError, NOT_FOUND, retiredError, retiredCodeError, competencyLinker, TIER_CHOICES };
