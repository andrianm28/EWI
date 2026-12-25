// PK-U3: pengenal form DACUM ETA layout v2.x (docs/designs/pk-u3-paket-dacum.md bagian 6.2). DACUM sintetis, bukan berkas asli.
const { recognizeEta } = require('../../src/modules/dacum/eta-format');

const sheet = (name, rows) => ({ name, grid: rows.map((vals, i) => ({ n: i + 1, vals })).filter((r) => r.vals.some((x) => x !== null && x !== '')) });
const JUDUL = [['Title Position', ':', 'Engineer'], ['Job Holder', ':', 'Narasumber Contoh']];

function dacumEta({ ksa } = {}) {
  return [
    sheet('Tool 1 - JCM - Note', [['Catatan bebas', 1, 'bukan job function']]),
    sheet('Tool 1 - JCM', [
      [null, null, null, 'TOOL #1 - JOB COMPETENCY MODEL'], ...JUDUL,
      ['JOB ROLE', 'JOB FUNCTIONS', null, 'JOB TASK'],
      [null, null, null, 1, 2, 3, 4, 5],
      ['Engineer', 1, 'Menyiapkan layanan pelanggan', '1.1.a Analisis kebutuhan'],
      ['Engineer', 2, 'Menangani insiden sesuai SLA', '2.1.a Triage'],
      ['Engineer', 3, 'Berkolaborasi dengan tim', '3.1.a Koordinasi'],
    ]),
    sheet('Tool 2 - LC KSA Consolidation', [
      ['TOOL #3 - LEARNING ROADMAP'], ...JUDUL,
      ['LEVEL', 'COURSE', 'SUB STREAMING', 'KSA', 'CONTEXT', 'CODING', 'MERGED FROM', 'LEARNING TOPIC', 'LEARNING OBJECTIVE'],
      ...(ksa || [
        ['Basic', 'ST-B1', 'Specific Technical', 'K', 'Isi kontrak SOW', '1.1.a//2.1.b', null, 'Fondasi Layanan', 'Memahami kontrak layanan'],
        ['Intermediate', 'ST-B1', 'Specific Technical', 'S', 'Membaca  SLA', '2.3.c//9.1.a', null, 'Topik lain diabaikan', 'Tujuan lain diabaikan'],
        ['Basic', 'ST-B1', 'Specific Technical', 'K', 'Isi kontrak SOW', '1.2.a', null, null, null],
        ['Basic', 'T-I1', 'Technical', 'A', 'Teliti saat eskalasi', '3.1.a', null, null, 'Mengelola eskalasi'],
        ['Advance', 'NT-A1', 'Non Technical', 'S', 'Memimpin rapat pemulihan', '', null, 'Kepemimpinan Pemulihan', 'Memimpin pemulihan layanan'],
      ]),
    ]),
    sheet('Tool 3 - Learning Road Map', [
      [null, 'TOOL #3 - LEARNING ROADMAP'], ...JUDUL,
      ['STREAM', 'Basic', 'Intermediate', 'Advance'],
      ['Specific Technical', 'ST-B1 · Fondasi Layanan Managed Service', null, null],
      ['Technical', null, 'T-I1 · Eskalasi Insiden', null],
    ]),
  ];
}

describe('recognizeEta', () => {
  it('mengubah form DACUM ETA menjadi Paket: jabatan pilihan pengguna, 3 jenjang, job function, kamus, modul', () => {
    const pkg = recognizeEta(dacumEta(), { jobRole: 'Engineer Layanan' });
    expect(pkg.jobRole).toEqual({ name: 'Engineer Layanan', division: null, description: null });
    expect(pkg.levels).toEqual([{ name: 'Junior', programTier: 'basic' }, { name: 'Senior', programTier: 'intermediate' }, { name: 'Lead', programTier: 'advanced' }]);
    expect(pkg.jobFunctions).toEqual([{ order: 1, name: 'Menyiapkan layanan pelanggan' }, { order: 2, name: 'Menangani insiden sesuai SLA' }, { order: 3, name: 'Berkolaborasi dengan tim' }]);
    // RV-3.19: form ETA tidak memuat Skor Minimal dan Kepentingan, jadi keduanya kosong sampai diisi SME
    expect(pkg.competencies).toEqual([
      { code: 'ST-B1', name: 'Fondasi Layanan', kind: 'job', stream: 'Specific Technical', programTier: 'basic', careerLevel: null,
        definition: 'Memahami kontrak layanan', indicators: ['Isi kontrak SOW', 'Membaca SLA'], requiredScore: null, importance: null, stage: null, jobFunctions: [1, 2] },
      { code: 'T-I1', name: 'Eskalasi Insiden', kind: 'job', stream: 'Technical', programTier: 'intermediate', careerLevel: null,
        definition: 'Mengelola eskalasi', indicators: ['Teliti saat eskalasi'], requiredScore: null, importance: null, stage: null, jobFunctions: [3] },
      { code: 'NT-A1', name: 'Kepemimpinan Pemulihan', kind: 'job', stream: 'Non Technical', programTier: 'advanced', careerLevel: null,
        definition: 'Memimpin pemulihan layanan', indicators: ['Memimpin rapat pemulihan'], requiredScore: null, importance: null, stage: null, jobFunctions: null },
    ]);
    expect(pkg.modules.map((m) => [m.code, m.name, m.level, m.stream, m.objective, m.items])).toEqual([
      ['ST-B1', 'Fondasi Layanan', 'basic', 'Specific Technical', 'Memahami kontrak layanan', [{ kind: 'K', text: 'Isi kontrak SOW' }, { kind: 'S', text: 'Membaca SLA' }]],
      ['T-I1', 'Eskalasi Insiden', 'intermediate', 'Technical', 'Mengelola eskalasi', [{ kind: 'A', text: 'Teliti saat eskalasi' }]],
      ['NT-A1', 'Kepemimpinan Pemulihan', 'advanced', 'Non Technical', 'Memimpin pemulihan layanan', [{ kind: 'S', text: 'Memimpin rapat pemulihan' }]],
    ]);
  });

  it('berkas yang bukan form DACUM ETA -> null', () => {
    expect(recognizeEta([sheet('Jabatan', [['Job Role'], ['X']]), sheet('Kamus', [['Kode', 'Kompetensi']])], { jobRole: 'X' })).toBeNull();
    expect(recognizeEta(dacumEta().filter((s) => !/ksa/i.test(s.name)), { jobRole: 'X' })).toBeNull();
  });

  it('lembar KSA tanpa baris kode kursus -> null', () => {
    expect(recognizeEta(dacumEta({ ksa: [['Basic', 'bukan kode', 'X', 'K', 'Y', '', null, 'Z', 'W']] }), { jobRole: 'X' })).toBeNull();
  });
});
