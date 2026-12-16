'use strict';
// Kunci kompetensi lintas jabatan: nama tanpa spasi berlebih, huruf kecil. Library Learning Intervention (competencyKeys,
// prioritas Pareto) dan pencocokan course PK-U1 memakai kunci yang sama, jadi satu definisi di sini.
/** Ekspresi SQL kunci nama kompetensi untuk alias tabel `alias` (lna_competencies). */
const competencyKeySql = (alias) => `lower(regexp_replace(btrim(${alias}.name), '\\s+', ' ', 'g'))`;

module.exports = { competencyKeySql };
