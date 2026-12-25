'use strict';
// Port katalog pembelajaran untuk training plan. Kontrak API katalog EliteMentor (FR-EM) belum final, jadi
// adapter EliteMentor memakai katalog statis (temuan UAT T5). PK-18 (17 Nov): Moodle dilayani dari katalog statis yang diimpor HR
// (template "Katalog course" + pemetaan ke kompetensi); sinkron API Moodle menyusul setelah pilot (PO-1 opsi B).
// Kontrak adapter: { source, findForCompetency({ tenantId, competency, tier, viaModules }) -> [{ id?, ref, title, url? }] }
// viaModules (PK-U1): adapter statis juga mencari course lewat modul Library; adapter memori mengabaikannya.

/**
 * EliteMentor: kontrak API katalog EM belum final. Temuan UAT 10 Des (T5): sampai saat itu dilayani dari katalog statis
 * yang diimpor HR dengan kolom LMS = elitementor (sama seperti Moodle). Tanpa store hasilnya kosong.
 */
function elitementorAdapter(store) {
  return staticAdapter('elitementor', store);
}

/**
 * LMS klien (Moodle untuk ELGOS) dari katalog statis hasil impor: course aktif yang dipetakan ke kompetensi
 * temuan, course dengan program yang sama diutamakan. store = stores.catalog; tanpa store hasilnya kosong.
 */
function moodleAdapter(store) {
  return staticAdapter('moodle', store);
}

function staticAdapter(source, store) {
  return {
    source,
    async findForCompetency({ tenantId, competency, tier, viaModules = false }) {
      if (!store || !competency || !competency.id) return [];
      const rows = await store.findForCompetency(tenantId, { source, competencyId: competency.id, tier, viaModules });
      return rows.map(({ id, ref, title, url, programTier }) => ({ id, ref, title, url: url || null, ...(programTier ? { programTier } : {}) }));
    },
  };
}

/** Katalog di memori untuk test dan demo. items: [{ ref, title, keywords[] }] */
function memoryAdapter(source, items = []) {
  return {
    source,
    async findForCompetency({ competency }) {
      const name = String(competency?.name || '').toLowerCase();
      return items.filter((i) => (i.keywords || []).some((k) => name.includes(k.toLowerCase()))).map(({ ref, title }) => ({ ref, title }));
    },
  };
}

/**
 * Cari modul di semua LMS tujuan tenant, berurutan. Tidak ada hasil -> rencana tanpa course (needsModule, K-3)
 * (RG-2: HR membuat modul atau memanggil vendor).
 * PK-U1: `moduleSources` = sumber yang boleh dicocokkan lewat modul Library (allowedSources); kosong = jalur modul mati.
 * `programTier` ikut bila tingkat course diketahui; `catalogItemId` ikut bila adapter mengenal id course (katalog statis).
 */
function createCatalogService(adapters = {}) {
  return {
    async match({ tenantId, targets, competency, tier, moduleSources = [] }) {
      if (!competency) return null;
      for (const source of targets) {
        const adapter = adapters[source];
        if (!adapter) continue;
        const [hit] = await adapter.findForCompetency({ tenantId, competency, tier, viaModules: moduleSources.includes(source) });
        if (hit) {
          return {
            source, ref: hit.ref, title: hit.title, url: hit.url || null,
            ...(hit.programTier ? { programTier: hit.programTier } : {}), ...(hit.id ? { catalogItemId: hit.id } : {}),
          };
        }
      }
      return null;
    },
  };
}

/**
 * RV-1.20: course yang dikenal tenant, yaitu baris katalog aktif dengan sumber dan kode yang sama persis, atau null.
 * Huruf besar dan kecil dibedakan karena EliteMentor juga membedakannya. store = stores.catalog.
 */
async function findCourse(store, tenantId, { source, ref }) {
  const [course] = await store.itemsByRef(tenantId, [ref], source);
  return course && course.active ? course : null;
}

const LMS_NAME = { elitementor: 'EliteMentor', moodle: 'Moodle' };
/** RV-1.20: satu pesan untuk semua penolakan kode course. Hanya Admin Organisasi yang bisa mengimpor katalog (PK-U4). */
function unknownCourseMessage({ source, ref }) {
  return `Kode course "${ref}" tidak aktif atau tidak ada di katalog course (LMS: ${LMS_NAME[source] || source}). Minta Admin Organisasi memeriksanya di Admin › Impor data & integrasi.`;
}

module.exports = { createCatalogService, elitementorAdapter, moodleAdapter, memoryAdapter, findCourse, unknownCourseMessage };
