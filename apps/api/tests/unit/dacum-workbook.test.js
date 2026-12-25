// PK-U3: workbook Paket DACUM (docs/designs/pk-u3-paket-dacum.md bagian 6). Tulis -> baca ulang harus sama.
const ExcelJS = require('exceljs');
const { readSheets, writePackage, templatePackage } = require('../../src/modules/dacum/workbook');
const { readPackage } = require('../../src/modules/dacum/package');

const paket = () => ({
  jobRole: { name: 'Engineer Layanan', division: 'Service Delivery', description: null },
  levels: [{ name: 'Junior', programTier: 'basic' }, { name: 'Senior', programTier: 'intermediate' }],
  jobFunctions: [{ order: 1, name: 'Menyiapkan layanan' }, { order: 2, name: 'Menangani insiden' }],
  competencies: [
    { code: 'ST-B1', name: 'Fondasi layanan', kind: 'job', stream: 'Specific Technical', programTier: 'basic', careerLevel: null,
      definition: 'Memahami kontrak', indicators: ['SOW', 'SLA'], requiredScore: 3, importance: 4, stage: null, jobFunctions: [1, 2] },
    { code: 'NT-B1', name: '=Komunikasi', kind: 'core', stream: null, programTier: 'basic', careerLevel: null,
      definition: '+62 bukan rumus', indicators: [], requiredScore: 3, importance: 3, stage: null, jobFunctions: null },
  ],
  modules: [{ code: 'ST-B1', name: 'Fondasi layanan', level: 'basic', stream: 'Specific Technical', objective: 'Memahami kontrak',
    items: [{ kind: 'K', text: 'Isi kontrak SOW' }, { kind: 'S', text: '-Membaca SLA' }] }],
});

describe('workbook Paket DACUM', () => {
  it('writePackage lalu readSheets + readPackage menghasilkan paket yang sama', async () => {
    const { pkg, errors } = readPackage(await readSheets(await writePackage(paket())));
    expect(errors).toEqual([]);
    expect(pkg.jobRole).toEqual({ name: 'Engineer Layanan', division: 'Service Delivery', description: null });
    expect(pkg.levels.map((l) => [l.name, l.programTier])).toEqual([['Junior', 'basic'], ['Senior', 'intermediate']]);
    expect(pkg.jobFunctions.map((f) => [f.order, f.name])).toEqual([[1, 'Menyiapkan layanan'], [2, 'Menangani insiden']]);
    expect(pkg.competencies.map((c) => [c.code, c.name, c.kind, c.indicators, c.jobFunctions, c.importance])).toEqual([
      ['ST-B1', 'Fondasi layanan', 'job', ['SOW', 'SLA'], [1, 2], 4],
      ['NT-B1', '=Komunikasi', 'core', [], null, 3],
    ]);
    expect(pkg.competencies[1].definition).toBe('+62 bukan rumus');
    expect(pkg.modules).toHaveLength(1);
    expect(pkg.modules[0].items).toEqual([{ kind: 'K', text: 'Isi kontrak SOW' }, { kind: 'S', text: '-Membaca SLA' }]);
  });

  it('Skor Minimal dan Kepentingan yang belum diisi tetap kosong, dan Petunjuk menyebut SME yang mengisinya (RV-3.19)', async () => {
    const isi = paket();
    Object.assign(isi.competencies[0], { requiredScore: null, importance: null });
    const sheets = await readSheets(await writePackage(isi));
    expect(readPackage(sheets).pkg.competencies.map((c) => [c.requiredScore, c.importance])).toEqual([[null, null], [3, 3]]);
    expect(sheets.find((s) => s.name === 'Petunjuk').grid.map((r) => r.vals[0]).join('\n')).toMatch(/Skor Minimal .*Kepentingan .*diisi SME\. Kosong berarti belum diisi/);
  });

  it('tidak pernah menulis rumus ke sel', async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await writePackage(paket()));
    const kinds = [];
    wb.eachSheet((ws) => ws.eachRow((r) => r.eachCell((c) => kinds.push(c.type))));
    expect(kinds).not.toContain(ExcelJS.ValueType.Formula);
  });

  it('readSheets membaca semua lembar, sel gabungan membawa nilai induknya', async () => {
    const wb = new ExcelJS.Workbook();
    const a = wb.addWorksheet('Tool 1 - JCM');
    a.getCell('A1').value = 'JOB COMPETENCY MODEL';
    a.mergeCells('A1:C1');
    a.getCell('A2').value = '1.0'; a.getCell('B2').value = 'Fungsi satu';
    wb.addWorksheet('Kosong');
    const sheets = await readSheets(Buffer.from(await wb.xlsx.writeBuffer()));
    expect(sheets.map((s) => s.name)).toEqual(['Tool 1 - JCM', 'Kosong']);
    expect(sheets[0].grid[0]).toEqual({ n: 1, vals: ['JOB COMPETENCY MODEL', 'JOB COMPETENCY MODEL', 'JOB COMPETENCY MODEL'] });
    expect(sheets[1].grid).toEqual([]);
  });

  it('berkas bukan xlsx ditolak dengan galat 400', async () => {
    await expect(readSheets(Buffer.from('bukan excel'))).rejects.toMatchObject({ status: 400 });
  });

  it('template berisi lima lembar paket yang terbaca tanpa galat', async () => {
    const { errors, pkg } = readPackage(await readSheets(await templatePackage()));
    expect(errors).toEqual([]);
    expect(pkg.competencies.length).toBeGreaterThan(0);
  });
});
