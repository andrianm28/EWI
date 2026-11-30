// P-C CP-7 (docs/designs/poc30-pc.md 6.4): verdict wawancara ulang satu karyawan untuk bukti Career & Promotion.
const { reinterviewVerdict } = require('../../src/modules/lim/reinterview-rules');

describe('reinterviewVerdict', () => {
  it('terkonfirmasi bila semua skor wawancara ulang paling banyak 10 poin di bawah post-test', () => {
    expect(reinterviewVerdict([{ postScore: 80, reinterviewScore: 70 }, { postScore: 60, reinterviewScore: 75 }])).toBe('confirmed');
  });
  it('perlu penguatan bila satu kompetensi turun lebih dari 10 poin', () => {
    expect(reinterviewVerdict([{ postScore: 80, reinterviewScore: 69 }, { postScore: 60, reinterviewScore: 60 }])).toBe('retention_drop');
  });
  it('data kosong menang atas turun, urutan yang sama dengan keyakinan employeeResult (missing lebih dulu)', () => {
    expect(reinterviewVerdict([{ postScore: 90, reinterviewScore: 50 }, { postScore: null, reinterviewScore: 70 }])).toBe('missing');
  });
  it('data belum lengkap bila ada skor kosong atau tidak ada baris', () => {
    expect(reinterviewVerdict([{ postScore: null, reinterviewScore: 70 }])).toBe('missing');
    expect(reinterviewVerdict([{ postScore: 70, reinterviewScore: null }])).toBe('missing');
    expect(reinterviewVerdict([])).toBe('missing');
  });
});
