// UJI-TNA-01, 05-07: angka Gap Engine terhadap matriks DACUM acuan (docs/designs/uji-tna-brd.md bagian 3-4).
// Nilai harapan dihitung tangan di spek; uji ini membandingkan keluaran engine dengan angka itu, bukan sebaliknya.
const { competencyGaps, summarize } = require('../../src/modules/tna/gaps');
const { KOMPETENSI, KARYAWAN, ASESMEN, HARAPAN } = require('../fixtures/tna-acuan/acuan-v1');

const comps = KOMPETENSI.map((k) => ({
  id: k.kode, code: k.kode, name: k.nama, requiredScore: k.skorMinimal, approvedAt: k.disahkan ? '2026-11-01T00:00:00Z' : null,
}));
const members = (filter = () => true) => KARYAWAN.filter(filter).map((m) => ({ id: m.id, competencies: comps }));
const assessments = ASESMEN.map(([userId, competencyId, score, at]) => ({ userId, competencyId, score, assessedAt: `${at}T03:00:00Z` }));
const pick = (row) => ({
  code: row.code, target: row.target, actual: row.actual, gap: row.gap, targetPct: row.targetPct, actualPct: row.actualPct, gapPct: row.gapPct,
  assessed: row.assessed, peopleWithGap: row.peopleWithGap, peopleTotal: row.peopleTotal, cumulativeShare: row.cumulativeShare,
});

describe('UJI-TNA-01 Gap Engine vs DACUM acuan (cakupan HR)', () => {
  const { rows, unapprovedCompetencies } = competencyGaps({ members: members(), assessments });

  it('angka tiap kompetensi sama persis dengan tabel 3.3 (urutan Pareto, gap, persen, jumlah orang)', () => {
    expect(rows.map(pick)).toEqual(HARAPAN.hrKompetensi);
  });

  it('kompetensi yang belum disahkan HR tidak menjadi target dan dihitung sebagai belum disahkan', () => {
    expect(rows.some((r) => r.code === 'ST-X9')).toBe(false);
    expect(unapprovedCompetencies).toBe(HARAPAN.unapprovedCompetencies);
  });

  it('kompetensi dengan gap terbesar = ST-B1 (Analisis akar masalah), sesuai hitungan tangan', () => {
    expect(rows[0]).toMatchObject({ code: 'ST-B1', name: 'Analisis akar masalah (5 Whys)' });
  });

  it('kartu Ringkasan dari baris kompetensi (tanpa OKR di uji unit)', () => {
    const s = summarize({ competencyRows: rows.map((r) => ({ ...r, interviewed: false, classification: r.gap > 0 ? 'pending' : 'ok' })), okrRows: [] });
    expect(s.kpis).toMatchObject({ competencyGaps: HARAPAN.hrRingkasan.competencyGaps, top4Share: HARAPAN.hrRingkasan.top4Share });
  });
});

describe('UJI-TNA-01 Gap Engine vs DACUM acuan (cakupan atasan SPV-A, AT-03)', () => {
  it('hanya tim SPV-A yang dihitung; angka sama dengan tabel 3.4', () => {
    const { rows } = competencyGaps({ members: members((m) => m.atasan === 'SPV-A'), assessments });
    expect(rows.map(({ code, target, actual, gap, actualPct, gapPct, assessed, peopleWithGap, peopleTotal, cumulativeShare }) => ({
      code, target, actual, gap, actualPct, gapPct, assessed, peopleWithGap, peopleTotal, cumulativeShare,
    }))).toEqual(HARAPAN.spvAKompetensi);
  });
});

// Butir BRD yang belum ada di kode (spek 2 butir 1, 3, 4, 5). Dilaporkan ke user; tidak dibangun di paket ini.
describe('BRD TNA yang belum dibangun (uji tertunda, nilai harapan di HARAPAN dan spek 3.6)', () => {
  it.todo('UJI-TNA-05 Competency Lag per tahap POIME = HARAPAN.lagPerTahapHr (BRD butir 4, BT-8)');
  it.todo('UJI-TNA-05b tahap gap terbesar tim = Evaluate dan per learner = HARAPAN.tahapGapTerbesarPerLearner (AC TNA, BT-4)');
  it.todo('UJI-TNA-06 Curriculum Mismatch: gap tanpa materi katalog = HARAPAN.curriculumMismatch, dilaporkan ke HR (BT-10)');
  it.todo('UJI-TNA-06b modul dipilih per learner hanya untuk gap learner itu (kurikulum personal, BT-3)');
  it.todo('UJI-TNA-10 bukti berlabel pemahaman/eksekusi; skor >= 3 wajib punya bukti eksekusi (BT-7)');
  it.todo('UJI-TNA-11 prioritas Pareto = besar meleset x jumlah orang x kepentingan DNA (BT-30); kini Pareto hanya dari gap');
  it.todo('UJI-TNA-07 wawancara TNA menggali pemahaman dan eksekusi di tiap tahap Plan-Evaluate (BRD Functional Scope, BT-7)');
});
