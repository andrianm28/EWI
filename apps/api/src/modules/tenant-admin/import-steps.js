'use strict';
// PK-U4 (docs/designs/pk-u4-impor-di-admin.md bagian 2.1 dan 3.1): urutan langkah impor di Admin › Impor data &
// integrasi. Nomor statis; prasyarat dan kartu adalah teks layar (web). `areas` = submodul rute impor admin yang dicoba
// berurutan; area pertama yang terbuka untuk tenant dipakai klien.
const IMPORT_STEPS = Object.freeze([
  { no: '1.1', key: 'dna_job_levels', areas: ['dna', 'cca'] },
  { no: '1.2', key: 'dna_job_functions', areas: ['dna'] },
  { no: '1.3', key: 'dna_competencies', areas: ['dna'] },
  { no: '1.4', key: 'li_modules', areas: ['li'] },
  { no: '2.1', key: 'catalog_courses', areas: ['tna', 'dna'] },
  { no: '3.1', key: 'employees', areas: ['tna', 'dna', 'cca'] },
  { no: '4.1', key: 'tna_performance', areas: ['tna'] },
  { no: '5.1', key: 'dna_results', areas: ['dna'] },
  { no: '5.2', key: 'dna_completions', areas: ['dna'] },
  { no: '5.3', key: 'catalog_completions', areas: ['tna', 'dna'] },
  { no: '5.4', key: 'dna_certifications', areas: ['dna'] },
  { no: '6.1', key: 'cca_program_results', areas: ['cca'] },
  { no: '6.2', key: 'lim_measurements', areas: ['lim'] },
]);
// Submodul yang punya rute impor admin.
const IMPORT_AREAS = Object.freeze(['dna', 'tna', 'li', 'cca', 'lim']);
// Batch Paket DACUM (PK-U3) mengisi jenjang dan kamus sekaligus.
const PACKAGE_KIND = 'dna_dacum_package';
const PACKAGE_STEPS = new Set(['dna_job_levels', 'dna_competencies']);

module.exports = { IMPORT_STEPS, IMPORT_AREAS, PACKAGE_KIND, PACKAGE_STEPS };
