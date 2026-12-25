// UJI-TNA-01, 05-07, 11: angka Gap Engine dan prioritas terhadap matriks DACUM acuan (docs/designs/uji-tna-brd.md bagian 3-4).
// Nilai harapan dihitung tangan di spek; uji ini membandingkan keluaran engine dengan angka itu, bukan sebaliknya.
const {
  competencyGaps, summarize, stageLag, largestStage, learnerStageLags, curriculumMismatch, STAGES,
} = require('../../src/modules/tna/gaps');
const { rankFindings } = require('../../src/modules/tna/pareto');
const { KOMPETENSI, KARYAWAN, ASESMEN, KINERJA, TEMUAN, HARAPAN } = require('../fixtures/tna-acuan/acuan-v1');

const comps = KOMPETENSI.map((k) => ({
  id: k.kode, code: k.kode, name: k.nama, requiredScore: k.skorMinimal, importance: k.kepentingan, stage: k.tahap.toLowerCase(),
  approvedAt: k.disahkan ? '2026-11-01T00:00:00Z' : null,
}));
const lower = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.toLowerCase(), v]));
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

// B5b (docs/designs/b5b-gap-per-tahap.md, keputusan user 10 Des "bangun sebelum uat")
describe('UJI-TNA-05 Competency Lag per tahap POIME (S1, S2)', () => {
  const { rows } = competencyGaps({ members: members(), assessments });

  it('lag tiap tahap tim = HARAPAN.lagPerTahapHr, urutan POIME tetap', () => {
    const stages = stageLag(rows);
    expect(stages.map((x) => x.stage)).toEqual(STAGES);
    expect(Object.fromEntries(stages.map((x) => [x.stage, x.lag]))).toEqual(lower(HARAPAN.lagPerTahapHr));
  });

  it('UJI-TNA-05b tahap gap terbesar tim = Evaluate (AC TNA)', () => {
    expect(largestStage(stageLag(rows))).toBe(HARAPAN.tahapGapTerbesarHr.toLowerCase());
  });

  it('rata-rata beberapa kompetensi dalam satu tahap; tahap tanpa kompetensi bertahap = null; kompetensi tanpa tahap diabaikan', () => {
    const stages = stageLag([
      { stage: 'plan', gap: 1, importance: 3 }, { stage: 'plan', gap: 0.5, importance: 2 }, { stage: null, gap: 3, importance: 5 },
    ]);
    expect(stages.find((x) => x.stage === 'plan')).toMatchObject({ lag: 0.75, competencies: 2, gapCompetencies: 2, importance: 5 });
    expect(stages.find((x) => x.stage === 'monitor')).toMatchObject({ lag: null, competencies: 0 });
  });

  it('seri: tahap dengan jumlah kepentingan terbesar, lalu urutan POIME; semua nol = null', () => {
    expect(largestStage(stageLag([{ stage: 'plan', gap: 1, importance: 2 }, { stage: 'evaluate', gap: 1, importance: 5 }]))).toBe('evaluate');
    expect(largestStage(stageLag([{ stage: 'monitor', gap: 1, importance: 3 }, { stage: 'organize', gap: 1, importance: 3 }]))).toBe('organize');
    expect(largestStage(stageLag([{ stage: 'plan', gap: 0, importance: 3 }]))).toBeNull();
    expect(largestStage(stageLag([]))).toBeNull();
  });
});

describe('UJI-TNA-05b tahap gap terbesar per karyawan (S3)', () => {
  it('per learner = HARAPAN.tahapGapTerbesarPerLearner; L1-06 tanpa penilaian = null; kompetensi draf diabaikan', () => {
    const out = learnerStageLags({ members: members(), assessments });
    const map = Object.fromEntries(out.map((x) => [x.id, x.largestStage]));
    const harapan = Object.fromEntries(Object.entries(HARAPAN.tahapGapTerbesarPerLearner).map(([k, v]) => [k, v.toLowerCase()]));
    expect(map).toEqual({ ...harapan, 'L1-06': null });
    const l101 = out.find((x) => x.id === 'L1-01');
    expect(l101.lags).toEqual({ plan: 0, organize: 0, implement: 1, monitor: 0, evaluate: 2 });
    expect(out.find((x) => x.id === 'L1-03').lags.organize).toBeNull(); // ST-B3 tidak dinilai
  });

  it('hanya kompetensi posisi orang itu: asesmen kompetensi di luar posisinya tidak dihitung', () => {
    const out = learnerStageLags({
      members: [{ id: 'x', competencies: comps.filter((c) => c.code === 'ST-A1') }],
      assessments: [{ userId: 'x', competencyId: 'ST-A1', score: 3, assessedAt: '2026-11-10' }, { userId: 'x', competencyId: 'ST-B1', score: 0, assessedAt: '2026-11-10' }],
    });
    expect(out[0]).toMatchObject({ largestStage: null, lags: { plan: 0, evaluate: null } });
  });
});

describe('UJI-TNA-06 Curriculum Mismatch (S4, BT-10)', () => {
  it('gap tanpa materi katalog = HARAPAN.curriculumMismatch, urut gap menurun; baris tanpa gap tidak ikut', () => {
    const { rows } = competencyGaps({ members: members(), assessments });
    const out = curriculumMismatch(rows, new Set(HARAPAN.katalogKode));
    expect(out.map((r) => r.code)).toEqual(HARAPAN.curriculumMismatch);
    expect(curriculumMismatch(rows, new Set(rows.map((r) => r.competencyId)))).toEqual([]);
  });
});

// RV-3.19 (docs/designs/rv-3-19-prioritas-pelatihan.md bagian 3)
describe('UJI-TNA-11 prioritas Pareto = besar meleset x jumlah orang x kepentingan DNA (BT-30)', () => {
  it('urutan, skor, bagian, dan kumulatif = HARAPAN.prioritas', () => {
    const findings = TEMUAN.map(([userId, kode, metrik]) => {
      const { nama, kepentingan } = KOMPETENSI.find((k) => k.kode === kode);
      const [, , , valueType, target, actual, direction] = KINERJA.find(([id, , name]) => id === userId && name === metrik) || [];
      return { userId, competencyId: kode, competencyName: nama, competencyKind: 'job', importance: kepentingan, valueType, target, actual, direction };
    });
    expect(rankFindings(findings).map(({ competencyId, people, score, share, cumulativeShare }) => ({ code: competencyId, people, score, share, cumulativeShare })))
      .toEqual(HARAPAN.prioritas);
  });
});

// Butir BRD yang belum ada di kode dan di luar paket B5b. Dilaporkan ke user.
describe('BRD TNA yang belum dibangun (uji tertunda)', () => {
  it.todo('UJI-TNA-06b modul dipilih per learner hanya untuk gap learner itu (kurikulum personal, BT-3)');
  it.todo('UJI-TNA-10 bukti berlabel pemahaman/eksekusi; skor >= 3 wajib punya bukti eksekusi (BT-7)');
  it.todo('UJI-TNA-07 wawancara TNA menggali pemahaman dan eksekusi di tiap tahap Plan-Evaluate (BRD Functional Scope, BT-7)');
});
