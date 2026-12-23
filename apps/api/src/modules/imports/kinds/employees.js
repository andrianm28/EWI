'use strict';
// Data karyawan & posisi: membuat/memperbarui akun karyawan (tanpa kata sandi; masuk lewat link email, R3-2),
// atasan langsung (RG-3), dan posisi job role + jenjang (DNA). Akun HR/Admin tidak bisa diubah lewat impor.
// PD-19 butir 7 (R-6): email adalah kunci masuk (link email), jadi perubahan email lewat impor dicatat di audit
// beserta alamat lama dan baru. Pemberitahuan ke alamat lama menyusul (butuh mailer di alur impor).
const v = require('../values');
const { PRIVILEGED_ROLES } = require('../../../core/rbac/roles');

const ROLE_CHOICES = {
  learner: ['karyawan', 'staf', 'staff', 'peserta'],
  supervisor: ['atasan', 'atasan langsung', 'spv', 'team leader', 'tl'],
  role_leader: ['role leader', 'pimpinan peran'],
  sme: ['narasumber', 'ahli'],
  pimpinan: ['manajer', 'manager', 'kepala', 'direktur'],
};

const nameKey = (s) => v.text(s).toLowerCase().replace(/\s+/g, ' ');

/**
 * UAT 23 Des (I-3): kolom Atasan sering berisi nama, bukan ID. ID dicari dulu (berkas, lalu organisasi); bila tidak
 * ada, nama yang tepat satu kali muncul di berkas diganti ID Karyawannya. Return { id } atau { error }.
 */
function resolveSupervisor(sup, ctx) {
  if (ctx.fileIds.has(sup) || ctx.existing.some((u) => u.employeeId === sup)) return { id: sup };
  const ids = (ctx.fileNames && ctx.fileNames.get(nameKey(sup))) || [];
  if (ids.length === 1) return { id: ids[0] };
  if (ids.length > 1) return { error: `Nama atasan "${sup}" dipakai lebih dari satu karyawan di berkas. Isi dengan ID Karyawan atasan.` };
  return { error: `Atasan "${sup}" tidak ditemukan di berkas maupun organisasi. Isi dengan ID Karyawan atasan, tambahkan atasan sebagai baris di berkas, atau kosongkan.` };
}

module.exports = {
  key: 'employees',
  label: 'Data karyawan & posisi',
  description: 'Daftar karyawan peserta, atasan langsung, job role, dan jenjang. Untuk DNA, impor Jenjang & program lebih dulu agar job role dikenali.',
  submodules: ['dna', 'tna', 'cca'],
  // PK-U4: data karyawan, ditolak untuk Super Admin (fail closed)
  configData: false,
  fields: [
    { key: 'employeeId', header: 'ID Karyawan', required: true, aliases: ['nik', 'nip', 'employee id', 'id pegawai', 'no karyawan'], example: 'E-1001' },
    { key: 'name', header: 'Nama', required: true, aliases: ['nama karyawan', 'nama lengkap', 'name', 'full name'], example: 'Dimas Pratama' },
    { key: 'email', header: 'Email', required: true, aliases: ['e-mail', 'email kerja', 'alamat email', 'surel'], example: 'dimas@perusahaan.co.id', help: 'Dipakai untuk mengirim link masuk.' },
    { key: 'role', header: 'Peran', matchKey: false, aliases: ['peran di elgos', 'peran elgos'], example: 'karyawan', help: 'karyawan, atasan, role leader, narasumber, atau pimpinan. Kosong = karyawan untuk akun baru, peran lama untuk akun yang sudah ada.' },
    { key: 'supervisorEmployeeId', header: 'ID Atasan', aliases: ['id atasan langsung', 'nik atasan', 'supervisor id', 'atasan', 'atasan langsung', 'nama atasan', 'supervisor', 'nama supervisor'], example: 'E-0900', help: 'ID Karyawan atasan langsung (boleh ada di file yang sama). Nama atasan juga diterima bila namanya tepat satu kali ada di berkas.' },
    { key: 'jobRole', header: 'Job Role', aliases: ['jabatan', 'posisi', 'job role', 'role pekerjaan', 'role', 'job title', 'position'], example: 'Service Delivery L1', help: 'Nama job role persis seperti di template Jenjang & program.' },
    { key: 'careerLevel', header: 'Jenjang', aliases: ['level', 'grade', 'jenjang karier'], example: 'Junior' },
    // P-C CP-4: departemen melekat pada karyawan; kolom tidak ada di berkas = nilai lama dibiarkan, sel kosong = dikosongkan
    { key: 'department', header: 'Departemen', aliases: ['department', 'dept'], example: 'Platform & Migration' },
  ],
  async context({ stores, tenantId, rows }) {
    const ids = rows.map((r) => v.text(r.employeeId)).filter(Boolean);
    const supIds = rows.map((r) => v.text(r.supervisorEmployeeId)).filter(Boolean);
    const emails = rows.map((r) => v.email(r.email)).filter(Boolean);
    const existing = await stores.people.resolve(tenantId, { employeeIds: [...new Set([...ids, ...supIds])], emails: [...new Set(emails)] });
    const roles = await stores.dna.listJobRoles(tenantId);
    const fileNames = new Map();
    for (const r of rows) {
      const id = v.text(r.employeeId); const k = nameKey(r.name);
      if (!id || !k) continue;
      if (!fileNames.has(k)) fileNames.set(k, []);
      if (!fileNames.get(k).includes(id)) fileNames.get(k).push(id);
    }
    return { existing, roles, fileIds: new Set(ids), fileNames, seenIds: new Set(), seenEmails: new Set() };
  },
  validate(row, ctx) {
    const employeeId = v.text(row.employeeId); const name = v.text(row.name); const email = v.email(row.email);
    if (!employeeId || !name || !email) return { error: 'ID Karyawan, Nama, dan Email wajib diisi' };
    if (!v.isEmail(email)) return { error: 'Format email tidak valid' };
    if (ctx.seenIds.has(employeeId)) return { error: 'ID Karyawan muncul lebih dari sekali di file' };
    if (ctx.seenEmails.has(email)) return { error: 'Email muncul lebih dari sekali di file' };
    const byId = ctx.existing.find((u) => u.employeeId === employeeId);
    const byEmail = ctx.existing.find((u) => u.email === email);
    if (byId && byEmail && byId.id !== byEmail.id) return { error: 'ID Karyawan dan Email milik dua akun berbeda' };
    const current = byId || byEmail;
    if (current && (current.privileged || PRIVILEGED_ROLES.includes(current.role))) return { error: 'Akun HR/Admin tidak bisa diubah lewat impor' };
    // UAT 23 Des (I-8): Peran kosong (kolom tidak ada atau sel kosong) = karyawan untuk akun baru, peran lama untuk akun
    // yang sudah ada. Dulu berkas HRIS tanpa kolom Peran menurunkan atasan menjadi karyawan dan mencabut izin non-training.
    const role = v.blank(row.role) ? (current && current.role) || 'learner' : v.choice(row.role, ROLE_CHOICES);
    if (!role) return { error: 'Peran harus karyawan, atasan, role leader, narasumber, atau pimpinan' };
    let sup = v.text(row.supervisorEmployeeId);
    if (sup) {
      const found = resolveSupervisor(sup, ctx);
      if (found.error) return { error: found.error };
      sup = found.id;
    }
    if (sup && sup === employeeId) return { error: 'Atasan tidak boleh dirinya sendiri' };
    let jobRoleId = null; let careerLevelId = null;
    const has = (k) => Object.prototype.hasOwnProperty.call(row, k);
    // I-8: kolom Job Role tidak ada di berkas = jabatan lama dipertahankan (seperti Departemen, CP-4); kolom Jenjang
    // (mis. "Grade") tanpa kolom Job Role dinilai terhadap jabatan lama itu
    let jr = null;
    if (!has('jobRole')) jr = current && current.jobRoleId ? ctx.roles.find((r) => r.id === current.jobRoleId) || null : null;
    else if (!v.blank(row.jobRole)) {
      jr = ctx.roles.find((r) => r.name.trim().toLowerCase() === v.text(row.jobRole).toLowerCase());
      if (!jr) return { error: `Job role "${v.text(row.jobRole)}" belum ada. Tambahkan di Admin Organisasi > Jabatan & kamus kompetensi atau impor Jenjang & program (langkah 1.1), atau kosongkan kolom Job Role.` };
    }
    if (jr) {
      jobRoleId = jr.id;
      if (!v.blank(row.careerLevel)) {
        // UAT 23 Des (I-7): Tambah jabatan membuat jabatan tanpa jenjang; pesan menyebut jalan keluarnya
        if (!jr.levels.length) return { error: `Job role ${jr.name} belum punya jenjang. Impor Jenjang & program (langkah 1.1) untuk jabatan ini, atau kosongkan kolom Jenjang.` };
        const lvl = jr.levels.find((l) => l.name.trim().toLowerCase() === v.text(row.careerLevel).toLowerCase());
        if (!lvl) return { error: `Jenjang "${v.text(row.careerLevel)}" tidak ada di job role ${jr.name}. Jenjang yang ada: ${jr.levels.map((l) => l.name).join(', ')}.` };
        careerLevelId = lvl.id;
      } else if (current && !has('careerLevel') && current.jobRoleId === jr.id) careerLevelId = current.careerLevelId || null; // I-8
    } else if (!v.blank(row.careerLevel)) return { error: 'Jenjang butuh Job Role' };
    let department;
    if (Object.prototype.hasOwnProperty.call(row, 'department')) {
      department = v.text(row.department) || null;
      if (department && department.length > 255) return { error: 'Departemen maksimal 255 karakter' };
    }
    ctx.seenIds.add(employeeId); ctx.seenEmails.add(email);
    const previousEmail = current && current.email && current.email !== email ? current.email : null;
    return { value: { id: current ? current.id : null, employeeId, name, email, previousEmail, previousRole: current ? current.role : null, role, supervisorEmployeeId: sup || null, jobRoleId, careerLevelId, department } };
  },
  async commit({ stores, tenantId, values, batchId, audit, user }) {
    const changes = values.filter((x) => x.id && x.previousEmail);
    // PK-U4 (B11 4.3 / CD-8): perubahan peran lewat berkas dicatat dan mencabut izin non-training atasan lama
    const roleChanges = values.filter((x) => x.id && x.previousRole && x.previousRole !== x.role);
    // fail closed (R2-2): tanpa jejak audit, email dan peran tidak boleh berubah
    if ((changes.length || roleChanges.length) && !audit) throw new Error('Perubahan email/peran lewat impor wajib dicatat di audit (PD-19 butir 7)');
    const result = await stores.people.importEmployees(tenantId, values);
    for (const c of changes) {
      await audit.record('update', 'user.email', { userId: c.id, employeeId: c.employeeId, from: c.previousEmail, to: c.email, via: 'import', batchId });
    }
    for (const c of roleChanges) {
      await audit.record('update', 'user.role', { userId: c.id, employeeId: c.employeeId, from: c.previousRole, to: c.role, via: 'import', batchId });
      if (c.previousRole === 'supervisor' && stores.tna && await stores.tna.revokeNonTraining(tenantId, c.id, user ? user.id : null)) {
        await audit.record('delete', 'tna.non_training_access', { supervisorId: c.id, via: 'import', reason: 'role_changed', batchId });
      }
    }
    return { ...result, emailsChanged: changes.length, rolesChanged: roleChanges.length };
  },
};
