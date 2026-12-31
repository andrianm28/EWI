// Unggahan OKR wajib rinci per butir (docs/designs/okr-per-butir.md, cadence 30 Des).
const { getKind } = require('../../src/modules/imports/kinds');
const { suggestMapping, checkMapping } = require('../../src/modules/imports/mapping');

const perf = getKind('tna_performance');
const PER_BUTIR = /wajib rinci per butir/;

describe('OB-1 berkas tanpa kolom butir OKR', () => {
  it('ekspor satu nilai per orang (Nama, Email, Skor OKR) mendapat pesan per butir, bukan "kolom wajib belum dipetakan"', () => {
    const headers = ['Nama', 'Email', 'Skor OKR', 'Quarter'];
    const mapping = suggestMapping(headers, perf.fields);
    const err = checkMapping(mapping, headers, perf.fields);
    expect(err).toMatch(/Nama OKR/);
    expect(perf.mappingHint(mapping, err)).toMatch(PER_BUTIR);
  });
  it('galat lain (kolom tidak ada di file) tidak diberi awalan per butir', () => {
    expect(perf.mappingHint({}, 'Kolom "X" tidak ada di file')).toBe('Kolom "X" tidak ada di file');
  });
  it('kolom butir ada tetapi Target tidak: pesan biasa dipertahankan', () => {
    const headers = ['Email', 'Nama OKR', 'Realisasi'];
    const mapping = suggestMapping(headers, perf.fields);
    const err = checkMapping(mapping, headers, perf.fields);
    expect(perf.mappingHint(mapping, err)).toBe(err);
  });
});

describe('OB-2 Nama OKR berupa label ringkasan', () => {
  const c = () => ({ find: () => ({ id: 'u1' }) });
  const row = (name) => ({ employeeId: 'E1', name, target: 100, actual: 80, period: 'Q4 2026' });
  it('label ringkasan ditolak per baris', () => {
    for (const n of ['Nilai OKR', 'Skor', 'Total', 'Overall Score', 'Rata-rata', 'OKR Q4 2026', 'Nilai Kinerja', 'Overall progress', 'OKR', 'Capaian OKR', 'OKR Q4-2026', 'Nilai OKR 2026-Q4']) {
      expect(perf.validate(row(n), c(), {}).error).toMatch(/bukan nama butir/);
    }
  });
  it('nama butir yang menyebut kata yang sama tetap diterima', () => {
    for (const n of ['Skor CSAT tiket P2', 'Total tiket selesai tepat waktu', 'Nilai audit SLA bulanan', 'OKR 1', 'KR II', 'OKR 3']) {
      expect(perf.validate(row(n), c(), {}).value).toBeTruthy();
    }
  });
  it('baris KPI/SLA tidak diperiksa: satu KPI per orang (mis. "Rating kinerja") tetap sah', () => {
    for (const metricType of ['kpi', 'sla']) {
      expect(perf.validate({ ...row('Rating'), metricType }, c(), {}).value).toBeTruthy();
    }
  });
});

describe('OB-3 satu butir per orang: peringatan di ringkasan pratinjau, bukan penolakan', () => {
  const val = (userId, isMet) => ({ userId, isMet });
  it('dua karyawan masing-masing satu butir: ringkasan memberi peringatan', () => {
    expect(perf.previewSummary([val('u1', true), val('u2', false)]))
      .toBe('2 butir OKR untuk 2 karyawan: 1 tercapai, 1 belum tercapai. Setiap karyawan hanya punya satu butir. Pastikan berkas ini rinci per butir, bukan satu nilai per orang.');
  });
  it('satu nilai per orang untuk dua periode tetap diberi peringatan', () => {
    const vals = [{ userId: 'u1', period: '2026-Q3', isMet: true }, { userId: 'u1', period: '2026-Q4', isMet: true }, { userId: 'u2', period: '2026-Q3', isMet: false }, { userId: 'u2', period: '2026-Q4', isMet: true }];
    expect(perf.previewSummary(vals)).toMatch(/hanya punya satu butir/);
  });
  it('berkas KPI saja disebut "butir target kerja", bukan "butir OKR"', () => {
    expect(perf.previewSummary([{ userId: 'u1', metricType: 'kpi', isMet: true }, { userId: 'u1', metricType: 'sla', isMet: false }]))
      .toBe('2 butir target kerja untuk 1 karyawan: 1 tercapai, 1 belum tercapai.');
  });
  it('teks template tidak lagi menyarankan ekspor HappyFive', () => {
    expect(perf.description).not.toMatch(/HappyFive/);
    expect(perf.fields.find((f) => f.key === 'name').help).toMatch(/Key Result/);
  });
  it('ada karyawan dengan beberapa butir, atau hanya satu karyawan: tanpa peringatan', () => {
    expect(perf.previewSummary([val('u1', true), val('u1', false), val('u2', false)])).toBe('3 butir OKR untuk 2 karyawan: 1 tercapai, 2 belum tercapai.');
    expect(perf.previewSummary([val('u1', true)])).toBe('1 butir OKR untuk 1 karyawan: 1 tercapai, 0 belum tercapai.');
  });
});
