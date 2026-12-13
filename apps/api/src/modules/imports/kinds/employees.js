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
    { key: 'role', header: 'Peran', aliases: ['role', 'peran di elgos'], example: 'karyawan', help: 'karyawan (default), atasan, role leader, narasumber, atau pimpinan.' },
    { key: 'supervisorEmployeeId', header: 'ID Atasan', aliases: ['id atasan langsung', 'nik atasan', 'supervisor id'], example: 'E-0900', help: 'ID Karyawan atasan langsung (boleh ada di file yang sama).' },
    { key: 'jobRole', header: 'Job Role', aliases: ['jabatan', 'posisi', 'job role', 'role pekerjaan'], example: 'Service Delivery L1', help: 'Nama job role persis seperti di template Jenjang & program.' },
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
    return { existing, roles, fileIds: new Set(ids), seenIds: new Set(), seenEmails: new Set() };
  },
  validate(row, ctx) {
    const employeeId = v.text(row.employeeId); const name = v.text(row.name); const email = v.email(row.email);
    if (!employeeId || !name || !email) return { error: 'ID Karyawan, Nama, dan Email wajib diisi' };
    if (!v.isEmail(email)) return { error: 'Format email tidak valid' };
    if (ctx.seenIds.has(employeeId)) return { error: 'ID Karyawan muncul lebih dari sekali di file' };
    if (ctx.seenEmails.has(email)) return { error: 'Email muncul lebih dari sekali di file' };
    const role = v.blank(row.role) ? 'learner' : v.choice(row.role, ROLE_CHOICES);
    if (!role) return { error: 'Peran harus karyawan, atasan, role leader, narasumber, atau pimpinan' };
    const byId = ctx.existing.find((u) => u.employeeId === employeeId);
    const byEmail = ctx.existing.find((u) => u.email === email);
    if (byId && byEmail && byId.id !== byEmail.id) return { error: 'ID Karyawan dan Email milik dua akun berbeda' };
    const current = byId || byEmail;
    if (current && (current.privileged || PRIVILEGED_ROLES.includes(current.role))) return { error: 'Akun HR/Admin tidak bisa diubah lewat impor' };
    const sup = v.text(row.supervisorEmployeeId);
    if (sup && sup === employeeId) return { error: 'Atasan tidak boleh dirinya sendiri' };
    if (sup && !ctx.fileIds.has(sup) && !ctx.existing.some((u) => u.employeeId === sup)) return { error: `ID Atasan ${sup} tidak ditemukan di file maupun organisasi` };
    let jobRoleId = null; let careerLevelId = null;
    if (!v.blank(row.jobRole)) {
      const jr = ctx.roles.find((r) => r.name.trim().toLowerCase() === v.text(row.jobRole).toLowerCase());
      if (!jr) return { error: `Job role "${v.text(row.jobRole)}" belum ada (impor Jenjang & program dulu)` };
      jobRoleId = jr.id;
      if (!v.blank(row.careerLevel)) {
        const lvl = jr.levels.find((l) => l.name.trim().toLowerCase() === v.text(row.careerLevel).toLowerCase());
        if (!lvl) return { error: `Jenjang "${v.text(row.careerLevel)}" tidak ada di job role ${jr.name}` };
        careerLevelId = lvl.id;
      }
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
