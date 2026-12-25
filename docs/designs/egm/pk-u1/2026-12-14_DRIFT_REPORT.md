# Drift report 2026-12-14 (egm-drift-report)

Cakupan: `docs/designs/pk-u1-katalog-rencana-belajar.md` terhadap kode di branch `claude/project-thread-h13upv`
(fb0374c + pembaruan spek). Diperiksa ulang: flag, `allowedSources`, `competency-key.js`, store katalog/rencana,
adapter katalog, `review-workspace.js`, `tna/index.js` PATCH, `lna.ts`, `CourseChooser.vue`, `TinjauanView.vue`, test.

## pk-u1-katalog-rencana-belajar.md

Drift yang ditemukan sebelum spek disamakan (semuanya kini sudah diselaraskan di spek, bukan di kode):

- 4.1 kontrak adapter menyebut `sources` dan `viaModules` di `match`; kode memakai `moduleSources` di `match` dan
  boolean `viaModules` per sumber di adapter.
- 4.3 store `listForReview({ sources, competencyKeys })`; kode `listForReview({ sources, competencyIds, limit })`,
  `related` juga untuk gap OKR.
- 4.4 tidak menyebut flag dan penolakan `status`; kode mewajibkan flag (403) dan menolak semua field lain.
- 7/8 letak test (`tinjauan-hr.test.js`, `catalog-service.test.js`) dan nama store (`modulesForCompetencyNames`);
  kode: `tinjauan-katalog-fallback.test.js`, `tna-domain.test.js`, `modulesForCompetencies`, `countForReview`,
  `competency-key.js`.
- 3.1/3.3 belum memuat `needsAttach`, label "Moodle", chip "Modul <kode>", fokus ke "Ganti course", 409 tanpa assign.

Setelah pembaruan spek: No drift detected.
