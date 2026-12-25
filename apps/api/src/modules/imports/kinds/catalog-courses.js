'use strict';
// PK-18: daftar course LMS (Moodle, atau EliteMentor sejak temuan UAT T5) sebagai katalog statis + pemetaan course -> kompetensi (P1-8 bagian statis).
// Impor ulang dengan Kode Course yang sama memperbarui course dan mengganti pemetaannya.
// Setelah disimpan, rencana training 'perlu modul' yang kompetensinya kini punya course langsung terisi.
const v = require('../values');
const { TIER_CHOICES } = require('./common');
const { createSettingsService, DEFAULTS } = require('../../../core/settings');

const ACTIVE_CHOICES = { active: ['aktif', 'ya', 'tampil', 'visible', '1', 'true'], inactive: ['nonaktif', 'tidak aktif', 'tidak', 'disembunyikan', 'hidden', '0', 'false'] };
// Temuan UAT 10 Des (T5): course EliteMentor juga dari katalog statis sampai kontrak API katalog EM final
const STATIC_SOURCES = ['moodle', 'elitementor'];
const SOURCE_CHOICES = { moodle: ['moodle', 'lms', 'lms perusahaan'], elitementor: ['elitementor', 'elite mentor', 'em'] };
/** Kunci pembanding kode course per LMS, tanpa membedakan huruf besar dan kecil. */
const refKey = (source, ref) => `${source}|${ref.toLowerCase()}`;
/** Tujuan LMS tenant dari setelan yang sudah dinormalisasi (setelan rusak jatuh ke bawaan, bukan 500). */
async function lmsTargets(stores, tenantId) {
  const conf = await createSettingsService(stores.settings).get(tenantId);
  const t = conf.lms && Array.isArray(conf.lms.targets) ? conf.lms.targets : DEFAULTS.lms.targets;
  return t.filter((s) => STATIC_SOURCES.includes(s));
}

module.exports = {
  key: 'catalog_courses',
  label: 'Katalog course',
  description: 'Daftar course LMS (Moodle atau EliteMentor) dan kompetensi yang dilatihnya. Dipakai rencana training untuk menunjuk course.',
  submodules: ['tna', 'dna'],
  // PK-U4: konfigurasi, boleh diimpor Super Admin
  configData: true,
  fields: [
    { key: 'courseRef', header: 'Kode Course', required: true, aliases: ['id course', 'course id', 'shortname', 'short name', 'kode', 'kode kursus', 'idnumber', 'id number'], example: 'SDL1-101', help: 'Kode unik course di LMS (shortname Moodle atau kode program EliteMentor). Huruf besar dan kecil dibedakan, jadi salin persis dari LMS.' },
    { key: 'title', header: 'Judul Course', required: true, aliases: ['nama course', 'fullname', 'full name', 'judul', 'nama kursus', 'course name', 'course'], example: 'Membaca SLA dan Kontrak Layanan' },
    { key: 'competencies', header: 'Kompetensi', aliases: ['kompetensi terkait', 'competency', 'competencies', 'nama kompetensi'], example: 'Memahami kontrak proyek', help: 'Nama kompetensi persis seperti di Kamus kompetensi; pisahkan dengan titik koma. Kosong = course masuk katalog tanpa pemetaan.' },
    { key: 'programTier', header: 'Program', aliases: ['learning program', 'tier', 'level program'], example: 'basic', help: 'Opsional: basic/dasar, intermediate/menengah, advanced/lanjutan.' },
    { key: 'url', header: 'Tautan', aliases: ['url', 'link', 'course url', 'tautan course'], example: 'https://lms.perusahaan.co.id/course/view.php?id=101', help: 'Opsional: alamat course di LMS.' },
    { key: 'category', header: 'Kategori', aliases: ['category', 'kategori course'], example: 'Service Delivery' },
    { key: 'source', header: 'LMS', aliases: ['lms tujuan'], example: 'moodle', help: 'Opsional: moodle (bawaan) atau elitementor. Course elitementor bisa ditugaskan ke EliteMentor.' },
    { key: 'active', header: 'Status', aliases: ['aktif', 'visible', 'status course'], example: 'aktif', help: 'aktif (default) atau nonaktif. Course nonaktif tidak diusulkan ke rencana training. Course EliteMentor yang nonaktif juga dilepas dari rencana yang belum ditugaskan, jadi rencananya kembali perlu modul.' },
  ],
  async context({ stores, tenantId }) {
    const comps = await stores.dna.listCompetencies(tenantId);
    const byName = new Map();
    for (const c of comps) {
      const k = c.name.trim().toLowerCase();
      byName.set(k, [...(byName.get(k) || []), c.id]);
    }
    const courses = new Map();
    for (const c of await stores.catalog.listItems(tenantId)) {
      const k = refKey(c.source, c.ref);
      courses.set(k, [...(courses.get(k) || []), c]);
    }
    return { byName, courses, seen: new Set(), targets: await lmsTargets(stores, tenantId) };
  },
  validate(row, ctx) {
    const courseRef = v.text(row.courseRef); const title = v.text(row.title);
    if (!courseRef) return { error: 'Kode Course wajib diisi' };
    if (!title) return { error: 'Judul Course wajib diisi' };
    if (courseRef.length > 128) return { error: 'Kode Course paling panjang 128 karakter' };
    if (title.length > 255) return { error: 'Judul Course paling panjang 255 karakter' };
    // Kolom LMS kosong = moodle seperti sebelum T5 (file lama tetap diterima). Hanya LMS yang diisi eksplisit
    // diperiksa terhadap tujuan LMS tenant.
    const source = v.blank(row.source) ? 'moodle' : v.choice(row.source, SOURCE_CHOICES);
    if (!source) return { error: 'LMS harus moodle atau elitementor' };
    if (!v.blank(row.source) && !(ctx.targets || []).includes(source)) return { error: `LMS ${source} belum diaktifkan untuk organisasi ini; hubungi admin ELGOS` };
    const seenKey = refKey(source, courseRef);
    if (ctx.seen.has(seenKey)) return { error: 'Kode Course muncul lebih dari sekali di file' };
    const programTier = v.blank(row.programTier) ? null : v.choice(row.programTier, TIER_CHOICES);
    if (!v.blank(row.programTier) && !programTier) return { error: 'Program harus basic, intermediate, atau advanced' };
    const active = v.blank(row.active) ? 'active' : v.choice(row.active, ACTIVE_CHOICES);
    if (!active) return { error: 'Status harus aktif atau nonaktif' };
    // RV-1.20: kode dicocokkan persis, jadi tanpa cek ini "sd-basic" menjadi course kedua di samping "SD-BASIC".
    // Kode persis yang sudah ada tetap boleh diperbarui bila aktif, atau dinonaktifkan supaya dilepas dari rencana.
    const spellings = (ctx.courses || new Map()).get(seenKey) || [];
    const same = spellings.find((c) => c.ref === courseRef);
    const twin = spellings.find((c) => c.ref !== courseRef && c.active);
    if (twin && !(same && (same.active || active === 'inactive'))) {
      return { error: `Kode Course "${courseRef}" sudah ada di katalog sebagai "${twin.ref}". Samakan huruf besar dan kecilnya; bila "${twin.ref}" yang salah, nonaktifkan dulu lewat impor terpisah` };
    }
    const url = v.text(row.url) || null;
    if (url && !/^https?:\/\/\S+$/i.test(url)) return { error: 'Tautan harus diawali http:// atau https://' };
    const names = v.text(row.competencies).split(/[;\n]/).map((s) => s.trim()).filter(Boolean);
    const competencyIds = [];
    for (const n of names) {
      const ids = ctx.byName.get(n.toLowerCase());
      if (!ids) return { error: `Kompetensi "${n}" belum ada di kamus (impor Kamus kompetensi dulu)` };
      competencyIds.push(...ids);
    }
    ctx.seen.add(seenKey);
    return { value: { source, ref: courseRef, title, url, category: v.text(row.category) || null, programTier, active: active === 'active', competencyIds: [...new Set(competencyIds)] } };
  },
  async commit({ stores, tenantId, values, batchId, audit }) {
    let created = 0; let updated = 0;
    for (const source of STATIC_SOURCES) {
      const items = values.filter((x) => x.source === source);
      if (!items.length) continue;
      const r = await stores.catalog.upsertItems(tenantId, items, { source, batchId });
      created += r.created; updated += r.updated;
    }
    const sources = await lmsTargets(stores, tenantId);
    const plansMatched = await stores.catalog.rematchNeedsModule(tenantId, sources);
    // RV-1.20: sesudah pengisian di atas, supaya rencana yang baru dilepas tidak langsung dipindahkan ke course lain.
    // Rencana Moodle tidak dilepas, karena bisa sudah berjalan di LMS perusahaan lewat ekspor.
    const turnedOff = values.filter((x) => x.source === 'elitementor' && !x.active).map((x) => x.ref);
    const released = await stores.catalog.releaseInactiveCourses(tenantId, turnedOff, {
      source: 'elitementor',
      async beforeCommit(all, transaction) {
        for (const ref of new Set(all.map((p) => p.ref))) {
          const plans = all.filter((p) => p.ref === ref);
          await audit.record('update', 'tna.plan_item', {
            employeeIds: [...new Set(plans.map((p) => p.userId))], objectType: 'tna_plan_item', objectIds: plans.map((p) => p.id),
            from: { catalogSource: 'elitementor', catalogItemRef: ref }, changed: { catalogSource: null, catalogItemRef: null }, via: 'import', batchId,
          }, { transaction });
        }
      },
    });
    return { courses: values.length, created, updated, mapped: values.filter((x) => x.competencyIds.length).length, plansMatched, plansReleased: released.length };
  },
};
