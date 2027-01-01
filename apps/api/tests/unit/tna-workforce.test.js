// UAT 23 Des butir 8 dan 9: status per karyawan dan hitungan wawancara. Spek: docs/designs/ui-alur-modul.md bagian 6.
const { competencyStatus, workforceOf } = require('../../src/modules/tna/workforce');

const comp = (id, requiredScore, approvedAt = '2026-11-02') => ({ id, requiredScore, approvedAt });
const person = (id, competencies, jobRoleId = 'jr') => ({ id, name: id, jobRoleId, jobRoleName: 'L1', competencies });
const score = (userId, competencyId, value, createdAt = '2026-11-01') => ({ userId, competencyId, score: value, createdAt });
const statusOf = (member, assessments) => {
  const { rows } = workforceOf({ members: [member], assessments, sessions: [] });
  return rows[0].status;
};

describe('status kompetensi per karyawan', () => {
  const A = comp('a', 3); const B = comp('b', 2);
  test.each([
    ['satu di bawah target = gap, walau yang lain di atas atau belum dinilai', [A, B, comp('c', 1)], [score('u', 'a', 2), score('u', 'b', 4)], 'gap'],
    ['semua tepat di target = met', [A, B], [score('u', 'a', 3), score('u', 'b', 2)], 'met'],
    ['semua dinilai dan satu di atas target = above', [A, B], [score('u', 'a', 4), score('u', 'b', 2)], 'above'],
    ['di atas target tetapi ada yang belum dinilai = incomplete', [A, B], [score('u', 'a', 4)], 'incomplete'],
    ['tanpa kompetensi = incomplete', [], [], 'incomplete'],
    ['skor terbaru yang dipakai', [A], [score('u', 'a', 4, '2026-10-01'), score('u', 'a', 1, '2026-12-01')], 'gap'],
    ['kompetensi yang belum disahkan tidak dihitung', [A, comp('x', 4, null)], [score('u', 'a', 3), score('u', 'x', 0)], 'met'],
  ])('%s', (_n, competencies, assessments, expected) => {
    expect(statusOf(person('u', competencies), assessments)).toBe(expected);
  });

  test('tanpa jabatan = incomplete walau kompetensi inti sudah di atas target', () => {
    expect(statusOf(person('u', [A], null), [score('u', 'a', 4)])).toBe('incomplete');
  });

  test('skor desimal dari database (teks) dibandingkan sebagai angka', () => {
    expect(competencyStatus(person('u', [comp('a', '3.00')]), new Map([['u|a', 3]])).status).toBe('met');
  });
});

describe('ringkasan karyawan', () => {
  const members = [person('u1', [comp('a', 3)]), person('u2', [comp('a', 3)]), person('u3', [comp('a', 3)]), person('u4', [comp('a', 3)])];
  const assessments = [score('u1', 'a', 1), score('u2', 'a', 4), score('u3', 'a', 3)];
  const sessions = [
    { intervieweeId: 'u1', status: 'completed' }, { intervieweeId: 'u1', status: 'scheduled', inviteExpiresAt: '2026-01-01T00:00:00Z' },
    { intervieweeId: 'u2', status: 'in_progress' }, { intervieweeId: 'u2', status: 'abandoned' },
    { intervieweeId: 'u3', status: 'completed', consentWithdrawnAt: '2026-12-01' }, { intervieweeId: 'orang-lain', status: 'completed' },
  ];

  test('jumlah keempat status sama dengan total karyawan', () => {
    const { workforce } = workforceOf({ members, assessments, sessions });
    expect(workforce).toEqual({ total: 4, competency: { gap: 1, above: 1, met: 1, incomplete: 1 }, interviews: { assigned: 4, completed: 2 } });
  });

  test('penarikan persetujuan tidak mengubah angka, supaya atasan tidak bisa menebaknya', () => {
    const tanpaPenarikan = sessions.map(({ consentWithdrawnAt, ...s }) => s); // eslint-disable-line no-unused-vars
    expect(workforceOf({ members, assessments, sessions })).toEqual(workforceOf({ members, assessments, sessions: tanpaPenarikan }));
  });

  test('baris per karyawan memuat hitungan kompetensi dan wawancaranya', () => {
    const { rows } = workforceOf({ members, assessments, sessions });
    expect(rows[0]).toEqual({ id: 'u1', name: 'u1', jobRoleName: 'L1', status: 'gap', assessed: 1, required: 1, below: 1, above: 0, interviews: { assigned: 2, completed: 1 } });
  });

  test('sumber yang tertutup bernilai null, bukan nol', () => {
    const { workforce, rows } = workforceOf({ members, assessments: null, sessions: null });
    expect(workforce).toEqual({ total: 4, competency: null, interviews: null });
    expect(rows[0]).toMatchObject({ status: null, assessed: null, required: null, below: null, above: null, interviews: null });
  });
});
