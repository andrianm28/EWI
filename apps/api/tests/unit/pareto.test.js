// Kompetensi Pareto: aturan murni (spek docs/designs/pareto-wawancara-kompetensi.md §3, §6.4.3).
const { gapPercent, paretoMet, paretoSettings, MAX_PARETO } = require('../../src/modules/dna/pareto');
const { activePlanItem } = require('../../src/modules/tna/plan-order');

describe('gapPercent', () => {
  test.each([
    [0, 3, 100], [1, 3, 67], [2, 3, 33], [3, 3, 0], [4, 3, 0], [1, 2, 50], [2, 4, 50], [2, 0, 0],
  ])('skor %i target %i -> %i%%', (score, target, out) => expect(gapPercent(score, target)).toBe(out));

  test('tanpa skor: null', () => expect(gapPercent(null, 3)).toBeNull());
});

describe('paretoMet', () => {
  const list = [{ competencyId: 'a', requiredScore: 3 }, { competencyId: 'b', requiredScore: 2 }];
  test('semua kompetensi mencapai target', () => {
    expect(paretoMet(list, new Map([['a', 3], ['b', 4]]))).toEqual({ met: true, total: 2, metCount: 2, assessed: 2 });
  });
  test('satu di bawah target atau belum dinilai', () => {
    expect(paretoMet(list, new Map([['a', 2], ['b', 2]]))).toEqual({ met: false, total: 2, metCount: 1, assessed: 2 });
    expect(paretoMet(list, new Map([['a', 3]]))).toEqual({ met: false, total: 2, metCount: 1, assessed: 1 });
  });
  test('daftar kosong tidak pernah terpenuhi', () => {
    expect(paretoMet([], new Map())).toEqual({ met: false, total: 0, metCount: 0, assessed: 0 });
  });
});

describe('paretoSettings', () => {
  test('bawaan hr_or_leader; nilai tak dikenal jatuh ke bawaan', () => {
    expect(paretoSettings(undefined)).toEqual({ assignBy: 'hr_or_leader' });
    expect(paretoSettings({ pareto: { assignBy: 'leader_after_validation' } })).toEqual({ assignBy: 'leader_after_validation' });
    expect(paretoSettings({ pareto: { assignBy: 'siapa saja' } })).toEqual({ assignBy: 'hr_or_leader' });
  });
  test('daftar maks sepuluh', () => expect(MAX_PARETO).toBe(10));
});

describe('activePlanItem (satu modul dalam satu waktu)', () => {
  const item = (id, extra) => ({ id, status: 'new', assignmentStatus: 'sent', findingId: null, assignedAt: null, createdAt: '2026-12-01T00:00:00Z', ...extra });

  test('kosong atau tidak ada yang terkirim: null', () => {
    expect(activePlanItem([])).toBeNull();
    expect(activePlanItem([item('a', { assignmentStatus: 'failed' }), item('b', { status: 'completed' }), item('c', { assignmentStatus: null })])).toBeNull();
  });

  test('rencana dari temuan TNA didahulukan', () => {
    const tna = item('tna', { findingId: 'f', createdAt: '2026-12-09T00:00:00Z' });
    expect(activePlanItem([item('pareto', { status: 'in_progress' }), tna]).id).toBe('tna');
  });

  test('lalu in_progress sebelum new, lalu assignedAt naik dengan null terakhir', () => {
    expect(activePlanItem([item('n'), item('p', { status: 'in_progress' })]).id).toBe('p');
    expect(activePlanItem([item('nul'), item('late', { assignedAt: '2026-12-05T00:00:00Z' }), item('early', { assignedAt: '2026-12-02T00:00:00Z' })]).id).toBe('early');
  });

  test('seri: createdAt lalu id', () => {
    expect(activePlanItem([item('b', { createdAt: '2026-12-02T00:00:00Z' }), item('a', { createdAt: '2026-12-03T00:00:00Z' })]).id).toBe('b');
    expect(activePlanItem([item('b'), item('a')]).id).toBe('a');
  });
});
