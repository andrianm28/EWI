// RV-1.29: aturan afterTurnId dan pemilihan kode 409 (spek docs/designs/rv-1-29-jawaban-ganda.md bagian 2.1).
const { parseAfterTurnId, lastTurnId, staleTurn } = require('../../src/modules/interviews/turn-order');

describe('RV-1.29 turn-order', () => {
  it('parseAfterTurnId: tidak dikirim, null, angka aman, dan string dikanonkan', () => {
    expect(parseAfterTurnId({})).toBeUndefined();
    expect(parseAfterTurnId({ afterTurnId: null })).toBeNull();
    expect(parseAfterTurnId({ afterTurnId: 42 })).toBe('42');
    expect(parseAfterTurnId({ afterTurnId: '9223372036854775807' })).toBe('9223372036854775807');
    for (const bad of ['9223372036854775808', '007', 2 ** 53, '', ' 1']) expect(() => parseAfterTurnId({ afterTurnId: bad })).toThrow();
  });

  it('lastTurnId: string id terakhir atau null', () => {
    expect(lastTurnId([])).toBeNull();
    expect(lastTurnId([{ id: 5 }, { id: '6' }])).toBe('6');
  });

  it('staleTurn: duplikat bila jawaban sesudah afterTurnId sama, termasuk jawaban yang sudah dikoreksi', () => {
    const turns = [{ id: '1', speaker: 'ai', text: 'q' }, { id: '2', speaker: 'human', text: 'dikoreksi', originalText: 'asli' }, { id: '3', speaker: 'ai', text: 'q2' }];
    expect(staleTurn(turns, '1', 'asli').code).toBe('TURN_DUPLICATE');
    expect(staleTurn(turns, '1', 'dikoreksi').code).toBe('TURN_DUPLICATE');
    expect(staleTurn(turns, '1', 'lain').code).toBe('TURN_STALE');
    expect(staleTurn(turns, '99', 'asli').code).toBe('TURN_STALE');
    expect(staleTurn([{ id: '1', speaker: 'human', text: 'a' }], null, 'a').code).toBe('TURN_DUPLICATE');
  });
});
