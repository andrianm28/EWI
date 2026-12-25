const ExcelJS = require('exceljs');
const v = require('../../src/modules/imports/values');
const JSZip = require('jszip');
const { parseUpload, parseCsv, MAX_ROWS, MAX_COLS, MAX_UNZIPPED_BYTES } = require('../../src/modules/imports/parse');
const { suggestMapping, checkMapping, applyMapping } = require('../../src/modules/imports/mapping');
const { templateXlsx, templateCsv } = require('../../src/modules/imports/template');
const { KINDS, getKind } = require('../../src/modules/imports/kinds');
const { validateRows } = require('../../src/modules/imports/engine');

describe('R3-3 nilai sel Indonesia', () => {
  it('angka dengan koma desimal, ribuan, dan persen', () => {
    expect(v.number('85,5')).toBe(85.5);
    expect(v.number('1.234,5')).toBe(1234.5);
    expect(v.number('1,234.5')).toBe(1234.5);
    expect(v.number('1.000')).toBe(1000);
    expect(v.number('90%')).toBe(90);
    expect(v.number(12)).toBe(12);
    expect(v.number('abc')).toBeNaN();
  });
  it('tanggal ISO, dd/mm/yyyy, serial Excel; tanggal mustahil ditolak', () => {
    expect(v.isoDate(v.date('2026-11-30'))).toBe('2026-11-30');
    expect(v.isoDate(v.date('30/11/2026'))).toBe('2026-11-30');
    expect(v.isoDate(v.date(46356))).toBe('2026-11-30');
    expect(v.date('31/02/2026')).toBeNull();
  });
  it('biner ya/tidak', () => {
    expect(v.binary('Ya')).toBe(1);
    expect(v.binary('tidak tercapai')).toBe(0);
    expect(v.binary('mungkin')).toBeNull();
  });
});

describe('R3-3 parser file', () => {
  it('CSV titik koma (Excel Indonesia), kutip, BOM, baris kosong dibuang', async () => {
    const csv = '\uFEFFID Karyawan;Nama;Catatan\nE-1;"Dimas; P";"kata ""kunci"""\n\n;;\nE-2;Rina;\n';
    expect(parseCsv(csv)[1]).toEqual(['E-1', 'Dimas; P', 'kata "kunci"']);
    const { headers, rows } = await parseUpload(Buffer.from(csv), 'data.csv');
    expect(headers).toEqual(['ID Karyawan', 'Nama', 'Catatan']);
    expect(rows.map((r) => [r.__row, r.Nama])).toEqual([[2, 'Dimas; P'], [5, 'Rina']]);
  });
  it('XLSX: lembar Petunjuk dilewati, tanggal & rumus jadi nilai', async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet('Petunjuk').addRow(['abaikan']);
    const ws = wb.addWorksheet('Data');
    ws.addRow(['Email', 'Skor', 'Tanggal']);
    ws.addRow(['a@b.co', { formula: '1+1', result: 2 }, new Date(Date.UTC(2026, 10, 10))]);
    const { rows } = await parseUpload(Buffer.from(await wb.xlsx.writeBuffer()), 'x.xlsx');
    expect(rows[0]).toMatchObject({ __row: 2, Email: 'a@b.co', Skor: 2 });
    expect(v.isoDate(v.date(rows[0].Tanggal))).toBe('2026-11-10');
  });
  it('menolak format lain dan file kosong', async () => {
    await expect(parseUpload(Buffer.from('x'), 'a.pdf')).rejects.toThrow(/xlsx atau .csv/);
    await expect(parseUpload(Buffer.from('A,B\n'), 'a.csv')).rejects.toThrow(/baris data/);
  });
});

describe('Audit 24 Nov: XLSX jarang dan lebar tidak menghabiskan memori (8-9)', () => {
  it('sel di baris 1.048.576 tidak membuat sejuta baris kosong; nomor baris tetap benar', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Data');
    ws.getCell('A1').value = 'Email';
    ws.getCell('A2').value = 'a@b.co';
    ws.getCell('A1048576').value = 'z@b.co';
    const started = Date.now();
    const { rows } = await parseUpload(Buffer.from(await wb.xlsx.writeBuffer()), 'x.xlsx');
    expect(Date.now() - started).toBeLessThan(3000);
    expect(rows.map((r) => [r.__row, r.Email])).toEqual([[2, 'a@b.co'], [1048576, 'z@b.co']]);
  });
  it('sel di kolom XFD ditolak dengan pesan jelas, bukan diproses 16.384 kolom', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Data');
    ws.getCell('A1').value = 'Email';
    ws.getCell('A2').value = 'a@b.co';
    ws.getCell('XFD2').value = 'x';
    await expect(parseUpload(Buffer.from(await wb.xlsx.writeBuffer()), 'x.xlsx')).rejects.toThrow(`Maksimal ${MAX_COLS} kolom`);
  });
  it('CSV dengan ribuan kolom juga ditolak', async () => {
    const csv = `${Array.from({ length: MAX_COLS + 1 }, (_, i) => `K${i}`).join(',')}\n${'x,'.repeat(MAX_COLS)}x\n`;
    await expect(parseUpload(Buffer.from(csv), 'a.csv')).rejects.toThrow(`Maksimal ${MAX_COLS} kolom`);
  });
  it('baris data lebih dari batas ditolak 413 tanpa membaca seluruh lembar', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Data');
    ws.addRow(['Email']);
    for (let i = 0; i <= MAX_ROWS; i += 1) ws.addRow([`u${i}@b.co`]);
    await expect(parseUpload(Buffer.from(await wb.xlsx.writeBuffer()), 'x.xlsx')).rejects.toMatchObject({ status: 413 });
  });
  it('tepat MAX_ROWS baris data dengan baris kosong di atas judul tetap diterima', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Data');
    ws.getCell('A3').value = 'Email';
    for (let i = 0; i < MAX_ROWS; i += 1) ws.getCell(`A${i + 4}`).value = `u${i}@b.co`;
    const { rows } = await parseUpload(Buffer.from(await wb.xlsx.writeBuffer()), 'x.xlsx');
    expect(rows).toHaveLength(MAX_ROWS);
    expect(rows[0].__row).toBe(4);
  });
  it('baris berisi rumus kosong atau spasi di bawah data tidak dihitung ke batas baris', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Data');
    ws.addRow(['Email', 'Skor']);
    for (let i = 0; i < 100; i += 1) ws.addRow([`u${i}@b.co`, 1]);
    for (let i = 0; i < MAX_ROWS + 500; i += 1) ws.addRow([' ', { formula: 'IF(1=0,1,"")', result: '' }]);
    const { rows } = await parseUpload(Buffer.from(await wb.xlsx.writeBuffer()), 'x.xlsx');
    expect(rows).toHaveLength(100);
  });
  it('XLSX yang membengkak saat dibuka (bom zip) ditolak sebelum dibaca exceljs', async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet('Data').addRow(['Email']);
    const zip = await JSZip.loadAsync(await wb.xlsx.writeBuffer());
    zip.file('xl/media/besar.bin', Buffer.alloc(MAX_UNZIPPED_BYTES + 1, 0x41));
    const bomb = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    expect(bomb.length).toBeLessThan(1024 * 1024);
    await expect(parseUpload(bomb, 'x.xlsx')).rejects.toMatchObject({ status: 413, code: 'FILE_TOO_LARGE' });
  });
  it('bom zip yang memalsukan ukuran di header zip tetap ditolak: ukuran dihitung dari isi yang benar-benar dibuka (R8-2)', async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet('Data').addRow(['Email']);
    const zip = await JSZip.loadAsync(await wb.xlsx.writeBuffer());
    zip.file('xl/media/besar.bin', Buffer.alloc(MAX_UNZIPPED_BYTES + 1, 0x41));
    const bomb = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    // tulis ulang ukuran tak terkompresi entri besar.bin menjadi 10 byte, di header lokal (sig 0x04034b50: ukuran +22,
    // panjang nama +26, nama +30) dan di direktori pusat (0x02014b50: ukuran +24, panjang nama +28, nama +46)
    const forged = [];
    for (let i = 0; i < bomb.length - 46; i += 1) {
      const sig = bomb.readUInt32LE(i);
      const at = sig === 0x04034b50 ? [22, 26, 30] : sig === 0x02014b50 ? [24, 28, 46] : null;
      if (!at) continue;
      const name = bomb.toString('utf8', i + at[2], i + at[2] + bomb.readUInt16LE(i + at[1]));
      if (name === 'xl/media/besar.bin') { bomb.writeUInt32LE(10, i + at[0]); forged.push(sig); }
    }
    expect(forged).toHaveLength(2);
    await expect(parseUpload(bomb, 'x.xlsx')).rejects.toMatchObject({ status: 413, code: 'FILE_TOO_LARGE' });
  });
  it('ukuran di header zip yang tidak cocok dengan isi (di bawah batas) ditolak 400 sebelum exceljs', async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet('Data').addRow(['Email']);
    const zip = await JSZip.loadAsync(await wb.xlsx.writeBuffer());
    zip.file('xl/media/kecil.bin', Buffer.alloc(1024, 0x41));
    const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    for (let i = 0; i < buf.length - 46; i += 1) {
      const sig = buf.readUInt32LE(i);
      const at = sig === 0x04034b50 ? [22, 26, 30] : sig === 0x02014b50 ? [24, 28, 46] : null;
      if (at && buf.toString('utf8', i + at[2], i + at[2] + buf.readUInt16LE(i + at[1])) === 'xl/media/kecil.bin') buf.writeUInt32LE(10, i + at[0]);
    }
    await expect(parseUpload(buf, 'x.xlsx')).rejects.toMatchObject({ status: 400 });
  });
  it('CSV dari Excel dengan titik koma pengisi sampai ratusan kolom: lebar mengikuti isi', async () => {
    const pad = ';'.repeat(MAX_COLS + 50);
    const { headers, rows } = await parseUpload(Buffer.from(`Email;Nama${pad}\na@b.co;Ani${pad}\n`), 'a.csv');
    expect(headers).toEqual(['Email', 'Nama']);
    expect(rows).toHaveLength(1);
  });
  it('CSV berisi jutaan baris kosong selesai cepat dan menolak dengan pesan biasa', async () => {
    const started = Date.now();
    await expect(parseUpload(Buffer.from(`Email\n${'\n'.repeat(5_000_000)}`), 'a.csv')).rejects.toThrow(/baris data/);
    expect(Date.now() - started).toBeLessThan(3000);
  });
});

describe('R3-3 pemetaan kolom', () => {
  const kind = getKind('tna_performance');
  it('menyarankan pemetaan dari judul dan sinonim (ekspor HappyFive)', () => {
    const m = suggestMapping(['NIK', 'Key Result', 'Target', 'Pencapaian', 'Tipe'], kind.fields);
    expect(m).toMatchObject({ employeeId: 'NIK', name: 'Key Result', target: 'Target', actual: 'Pencapaian', email: null });
  });
  it('wajib memetakan kolom wajib dan salah satu identitas karyawan', () => {
    const headers = ['NIK', 'Jenis', 'Nama', 'T', 'R'];
    expect(checkMapping({ metricType: 'Jenis', name: 'Nama', target: 'T', actual: 'R' }, headers, kind.fields)).toMatch(/ID Karyawan atau Email/);
    expect(checkMapping({ employeeId: 'NIK', target: 'T', actual: 'R' }, headers, kind.fields)).toMatch(/Nama OKR/);
    expect(checkMapping({ employeeId: 'NIK', metricType: 'Jenis', name: 'Nama', target: 'T', actual: 'X' }, headers, kind.fields)).toMatch(/tidak ada di file/);
    expect(checkMapping({ employeeId: 'NIK', metricType: 'Jenis', name: 'Nama', target: 'T', actual: 'R' }, headers, kind.fields)).toBeNull();
    expect(applyMapping({ NIK: 'E-1', T: 3 }, { employeeId: 'NIK', target: 'T', email: null })).toEqual({ employeeId: 'E-1', target: 3 });
  });
});

describe('R3-3 kinerja: tipe nilai BT-26', () => {
  const kind = getKind('tna_performance');
  // ctx baru per kasus: satu file tidak boleh memuat arah/toleransi berbeda untuk KPI yang sama (PK-20)
  const c = () => ({ find: () => ({ id: 'u1' }) });
  const base = { employeeId: 'E-1', metricType: 'KPI', name: 'Resolusi tiket' };
  it('persen, biner, tenggat, dan arah', () => {
    expect(kind.validate({ ...base, valueType: 'persen', target: '90%', actual: '72,5%' }, c(), { period: '2026-11' }).value)
      .toMatchObject({ target: 90, actual: 72.5, isMet: false, unit: '%', period: '2026-11', valueType: 'persen' });
    expect(kind.validate({ ...base, valueType: 'biner', actual: 'ya' }, c(), {}).value).toMatchObject({ target: 1, actual: 1, isMet: true });
    const late = kind.validate({ ...base, valueType: 'tenggat', target: '30/11/2026', actual: '2026-12-02' }, c(), {}).value;
    expect(late).toMatchObject({ direction: 'lower', isMet: false });
    expect(kind.validate({ ...base, target: 15, actual: 10, direction: 'lebih rendah lebih baik' }, c(), {}).value.isMet).toBe(true);
  });
  it('alasan penolakan dalam bahasa Indonesia', () => {
    expect(kind.validate({ ...base, metricType: 'nps', target: 1, actual: 1 }, c(), {}).error).toMatch(/okr, kpi, atau sla/);
    expect(kind.validate({ ...base, valueType: 'biner', actual: 'mungkin' }, c(), {}).error).toMatch(/ya atau tidak/);
    expect(kind.validate({ ...base, target: 'a', actual: 1 }, c(), {}).error).toMatch(/harus angka/);
    expect(kind.validate({ ...base, target: 1, actual: 1 }, { find: () => null }, {}).error).toMatch(/tidak ditemukan/);
  });
});

describe('B4 impor kamus: kode, rumpun, level program, job function', () => {
  const kind = getKind('dna_competencies');
  const role = { id: 'r1', name: 'Engineer Service Delivery', levels: [{ id: 'l1', name: 'Junior' }] };
  const makeCtx = () => {
    const keyOf = (c) => `${c.jobRoleId || ''}|${c.careerLevelId || ''}|${c.name.trim().toLowerCase()}`;
    return {
      roles: [role], keyOf, seen: new Set(), existing: new Map([[keyOf({ jobRoleId: 'r1', name: 'Ticket life cycle' }), { id: 'c-old', kind: 'job' }], [keyOf({ jobRoleId: 'r1', name: 'Integritas kerja' }), { id: 'c-core', kind: 'core' }]]),
      jobFunctions: new Map([['r1', new Map([[1, 'jf-1'], [3, 'jf-3']])]]),
      codeKey: (jobRoleId, code) => `${jobRoleId}|${code.trim().toLowerCase()}`, codes: new Map([['r1|st-b1', 'c-b1']]), retiredCodes: new Map(),
    };
  };
  const base = { jobRole: 'engineer service delivery', name: 'Automation & IaC' };
  const makeCtxWith = (ctx) => ({ ...ctx, seen: new Set() });

  it('judul "Level" dipetakan ke Level Program, bukan Jenjang karier', () => {
    const m = suggestMapping(['Jabatan', 'Kode', 'Kompetensi', 'Rumpun', 'Level', 'Grade'], kind.fields);
    expect(m).toMatchObject({ jobRole: 'Jabatan', code: 'Kode', name: 'Kompetensi', stream: 'Rumpun', programTier: 'Level', careerLevel: 'Grade' });
  });
  it('baris baru membawa kode, rumpun, tingkat (B/I/A), dan job function bernomor', () => {
    const res = kind.validate({ ...base, code: 'TC-I1', stream: 'Technical', programTier: 'I', jobFunctions: 'JF1; 3' }, makeCtx());
    expect(res.value).toMatchObject({ jobRoleId: 'r1', kind: 'job', code: 'TC-I1', stream: 'Technical', programTier: 'intermediate', jobFunctionIds: ['jf-1', 'jf-3'] });
    expect(kind.validate({ ...base, programTier: 'Advance' }, makeCtx()).value.programTier).toBe('advanced');
    expect(kind.validate(base, makeCtx()).value).toMatchObject({ code: null, programTier: null, jobFunctionIds: null });
  });
  it('file lama: kolom "Level" berisi nama jenjang (mis. Junior) dibaca sebagai Jenjang, bukan ditolak', () => {
    expect(kind.validate({ ...base, programTier: 'junior' }, makeCtx()).value).toMatchObject({ careerLevelId: 'l1', programTier: null });
    // kolom Jenjang sudah terisi: nilai bukan B/I/A tetap ditolak
    expect(kind.validate({ ...base, careerLevel: 'Junior', programTier: 'junior' }, makeCtx()).error).toMatch(/Level Program/);
  });
  it('alasan penolakan kolom baru', () => {
    expect(kind.validate({ ...base, programTier: 'expert' }, makeCtx()).error).toMatch(/Level Program/);
    expect(kind.validate({ ...base, jobFunctions: '2' }, makeCtx()).error).toMatch(/nomor 2 belum ada/);
    expect(kind.validate({ ...base, jobFunctions: 'insiden' }, makeCtx()).error).toMatch(/berisi nomor/);
    expect(kind.validate({ ...base, code: 'st-b1' }, makeCtx()).error).toMatch(/sudah dipakai kompetensi lain/);
    expect(kind.validate({ name: 'Integritas', code: 'C-1' }, makeCtx()).error).toMatch(/Kode butuh Job Role/);
    const ctx = makeCtx();
    expect(kind.validate({ ...base, code: 'X-1' }, ctx).value.code).toBe('X-1');
    expect(kind.validate({ ...base, name: 'Lain', code: 'x-1' }, ctx).error).toMatch(/sudah dipakai/);
  });
  it('kompetensi yang sudah ada: diperbarui bila kolom B4 terisi, ditolak bila tidak', () => {
    expect(kind.validate({ jobRole: role.name, name: 'ticket life cycle' }, makeCtx()).error).toMatch(/sudah ada di kamus/);
    const res = kind.validate({ jobRole: role.name, name: 'ticket life cycle', code: 'ST-B4', programTier: 'basic', jobFunctions: '3' }, makeCtx());
    expect(res.value).toEqual({ id: 'c-old', patch: { code: 'ST-B4', programTier: 'basic' }, jobFunctionIds: ['jf-3'] });
  });
  it('impor ulang dengan nilai yang sama tidak mengubah apa pun (pengesahan tidak direset); hanya kolom yang berubah masuk patch', () => {
    const ctx = makeCtx();
    ctx.existing.set(ctx.keyOf({ jobRoleId: 'r1', name: 'Approved' }), { id: 'c-ok', kind: 'job', code: 'ST-B9', stream: 'Technical', programTier: 'basic' });
    ctx.codes.set('r1|st-b9', 'c-ok');
    expect(kind.validate({ jobRole: role.name, name: 'approved', code: 'ST-B9', stream: 'Technical', programTier: 'B' }, ctx).error).toMatch(/sudah ada di kamus.*tidak ada perubahan/);
    expect(kind.validate({ jobRole: role.name, name: 'approved', code: 'ST-B9', programTier: 'intermediate' }, makeCtxWith(ctx)).value).toEqual({ id: 'c-ok', patch: { programTier: 'intermediate' }, jobFunctionIds: null });
    // hanya pemetaan job function: diterima tanpa patch (pemetaan tidak mereset pengesahan)
    expect(kind.validate({ jobRole: role.name, name: 'approved', code: 'ST-B9', jobFunctions: '1' }, makeCtxWith(ctx)).value).toEqual({ id: 'c-ok', patch: {}, jobFunctionIds: ['jf-1'] });
  });
  it('sel Job Function tanpa nomor ditolak (tidak menghapus pemetaan); kompetensi inti yang sudah ada tidak bisa dipetakan', () => {
    expect(kind.validate({ jobRole: role.name, name: 'ticket life cycle', jobFunctions: ';' }, makeCtx()).error).toMatch(/berisi nomor/);
    expect(kind.validate({ jobRole: role.name, name: 'ticket life cycle', jobFunctions: 'JF' }, makeCtx()).error).toMatch(/berisi nomor/);
    expect(kind.validate({ jobRole: role.name, name: 'Integritas kerja', jobFunctions: '1' }, makeCtx()).error).toMatch(/hanya untuk kompetensi jabatan/);
  });
});

describe('RV-3.17 impor kamus saat ada kompetensi pensiun', () => {
  const kind = getKind('dna_competencies');
  const komp = (id, name, code, retired) => ({ id, name, code, retired, kind: 'job', jobRoleId: 'r1', careerLevelId: null, stream: null, programTier: 'basic', stage: null });
  const periksa = async (kamus, row) => {
    const dna = { listJobRoles: async () => [{ id: 'r1', name: 'Operator NOC', levels: [] }], listJobFunctions: async () => [], listCompetencies: async () => kamus };
    const { accepted, rejected } = await validateRows(kind, [{ jobRole: 'Operator NOC', ...row }], { stores: { dna }, tenantId: 't1' });
    return accepted[0] ? accepted[0].value : rejected[0].reason;
  };
  const pensiun = komp('c-pensiun', 'Eskalasi insiden', 'ST-B4', true);
  const aktif = komp('c-aktif', 'Eskalasi insiden', null, false);

  it('yang aktif didahulukan dari yang pensiun bernama sama, apa pun urutannya di kamus', async () => {
    for (const kamus of [[pensiun, aktif], [aktif, pensiun]]) {
      expect(await periksa(kamus, { name: 'eskalasi insiden', programTier: 'intermediate' })).toEqual({ id: 'c-aktif', patch: { programTier: 'intermediate' }, jobFunctionIds: null });
    }
  });
  it('kode milik kompetensi pensiun ditolak untuk kompetensi lain, juga untuk kembaran aktifnya', async () => {
    const pesan = (kode) => `Kode ${kode} milik kompetensi "Eskalasi insiden" yang sudah dipensiunkan. Pakai kode lain.`;
    expect(await periksa([pensiun], { name: 'Pemantauan jaringan', code: 'st-b4' })).toBe(pesan('st-b4'));
    expect(await periksa([pensiun, aktif], { name: 'Eskalasi insiden', code: 'ST-B4' })).toBe(pesan('ST-B4'));
  });
});

describe('B5b impor kamus: kolom Tahap (Plan-Evaluate)', () => {
  const kind = getKind('dna_competencies');
  const role = { id: 'r1', name: 'Service Delivery L1', levels: [] };
  const keyOf = (c) => `${c.jobRoleId || ''}|${c.careerLevelId || ''}|${c.name.trim().toLowerCase()}`;
  const makeCtx = (existing = []) => ({
    roles: [role], keyOf, seen: new Set(), existing: new Map(existing.map((c) => [keyOf({ jobRoleId: 'r1', name: c.name }), c])),
    jobFunctions: new Map([['r1', new Map()]]), codeKey: (j, c) => `${j}|${c.toLowerCase()}`, codes: new Map(), retiredCodes: new Map(),
  });

  it('field Tahap di balik flag tna.stage_lag, dipetakan dari judul "Tahap"/"POIME"', () => {
    expect(kind.fields.find((f) => f.key === 'stage')).toMatchObject({ header: 'Tahap', flag: 'tna.stage_lag' });
    expect(suggestMapping(['Kompetensi', 'POIME'], kind.fields)).toMatchObject({ name: 'Kompetensi', stage: 'POIME' });
  });

  it('nilai Inggris dan Indonesia diterima tanpa beda huruf; nilai lain ditolak; kosong = null', () => {
    const v = (stage) => kind.validate({ jobRole: role.name, name: 'Eskalasi', stage }, makeCtx());
    expect(v('Plan').value.stage).toBe('plan');
    expect(v('pelaksanaan').value.stage).toBe('implement');
    expect(v('EVALUASI').value.stage).toBe('evaluate');
    expect(v('').value.stage).toBeNull();
    expect(v('Review').error).toBe('Tahap harus Plan, Organize, Implement, Monitor, atau Evaluate');
  });

  it('kompetensi yang sudah ada: Tahap saja cukup untuk memperbarui; tahap sama = tidak ada perubahan', () => {
    const ctx = makeCtx([{ id: 'c1', kind: 'job', name: 'Eskalasi', stage: null }]);
    expect(kind.validate({ jobRole: role.name, name: 'eskalasi', stage: 'monitor' }, ctx).value).toEqual({ id: 'c1', patch: { stage: 'monitor' }, jobFunctionIds: null });
    const same = makeCtx([{ id: 'c1', kind: 'job', name: 'Eskalasi', stage: 'monitor' }]);
    expect(kind.validate({ jobRole: role.name, name: 'eskalasi', stage: 'Monitor' }, same).error).toMatch(/tidak ada perubahan/);
  });
});

describe('B4 impor job function', () => {
  const kind = getKind('dna_job_functions');
  const makeCtx = () => ({
    roles: [{ id: 'r1', name: 'Engineer Service Delivery' }],
    state: new Map([['r1', { orders: new Set([1]), names: new Set(['penanganan insiden']), next: 2 }]]),
  });
  it('nomor kosong melanjutkan nomor terakhir; nomor dan nama ganda ditolak', () => {
    const ctx = makeCtx();
    expect(kind.validate({ jobRole: 'Engineer Service Delivery', name: 'Change management' }, ctx).value).toEqual({ jobRoleId: 'r1', order: 2, name: 'Change management' });
    expect(kind.validate({ jobRole: 'Engineer Service Delivery', name: 'Automation', order: 5 }, ctx).value.order).toBe(5);
    expect(kind.validate({ jobRole: 'Engineer Service Delivery', name: 'Migrasi' }, ctx).value.order).toBe(3);
    expect(kind.validate({ jobRole: 'Engineer Service Delivery', name: 'Keamanan', order: 1 }, ctx).error).toMatch(/No 1 sudah dipakai/);
    expect(kind.validate({ jobRole: 'Engineer Service Delivery', name: 'PENANGANAN insiden' }, ctx).error).toMatch(/sudah ada/);
    expect(kind.validate({ jobRole: 'Tidak ada', name: 'X' }, ctx).error).toMatch(/belum ada/);
    expect(kind.validate({ jobRole: 'Engineer Service Delivery', name: 'X', order: 0 }, ctx).error).toMatch(/1-999/);
  });
});

describe('PK-20 toleransi per KPI (PM-1 opsi B)', () => {
  const kind = getKind('tna_performance');
  const base = { employeeId: 'E-1', metricType: 'kpi', name: 'Resolusi tiket < 4 jam', valueType: 'persen', target: '90%' };
  const ctxWith = (rules = []) => ({ find: () => ({ id: 'u1' }), rules: new Map(rules.map((r) => [`${r.metricType}|${r.metricKey}`, r])) });

  it('toleransi kosong = 0 (sama dengan arah saja)', () => {
    const r = kind.validate({ ...base, actual: '88%' }, ctxWith(), { period: '2026-11' }).value;
    expect(r).toMatchObject({ tolerance: 0, isMet: false, ruleChanged: false });
  });
  it('realisasi di dalam toleransi dianggap tercapai, di luar toleransi meleset', () => {
    expect(kind.validate({ ...base, actual: '86%', tolerance: '5' }, ctxWith(), {}).value).toMatchObject({ tolerance: 5, isMet: true, ruleChanged: true });
    expect(kind.validate({ ...base, actual: '84%', tolerance: '5%' }, ctxWith(), {}).value).toMatchObject({ tolerance: 5, isMet: false });
    const lower = kind.validate({ ...base, valueType: 'angka', target: 4, actual: 4.5, direction: 'lebih rendah lebih baik', tolerance: '0,5' }, ctxWith(), {}).value;
    expect(lower).toMatchObject({ direction: 'lower', tolerance: 0.5, isMet: true });
    const late = kind.validate({ ...base, valueType: 'tenggat', target: '2026-11-30', actual: '2026-12-02', tolerance: 2 }, ctxWith(), {}).value;
    expect(late).toMatchObject({ direction: 'lower', tolerance: 2, isMet: true });
  });
  it('kolom kosong memakai aturan KPI tersimpan; nilai sama dengan aturan bukan perubahan', () => {
    const saved = [{ metricType: 'kpi', metricKey: 'resolusi tiket < 4 jam', direction: 'higher', tolerance: 3 }];
    expect(kind.validate({ ...base, name: '  Resolusi  tiket < 4 JAM ', actual: '88%' }, ctxWith(saved), {}).value).toMatchObject({ tolerance: 3, isMet: true, ruleChanged: false });
    expect(kind.validate({ ...base, actual: '88%', tolerance: 3 }, ctxWith(saved), {}).value.ruleChanged).toBe(false);
    expect(kind.validate({ ...base, actual: '88%', tolerance: 1 }, ctxWith(saved), {}).value).toMatchObject({ isMet: false, ruleChanged: true });
  });
  it('menolak toleransi negatif, biner bertoleransi, dan aturan berbeda untuk KPI yang sama dalam satu file', () => {
    expect(kind.validate({ ...base, actual: '80%', tolerance: '-1' }, ctxWith(), {}).error).toMatch(/Toleransi harus angka 0 atau lebih/);
    expect(kind.validate({ ...base, valueType: 'biner', target: 'ya', actual: 'tidak', tolerance: 1 }, ctxWith(), {}).error).toMatch(/biner tidak memakai toleransi/);
    const ctx = ctxWith();
    expect(kind.validate({ ...base, actual: '80%', tolerance: 5 }, ctx, {}).value).toBeTruthy();
    expect(kind.validate({ ...base, employeeId: 'E-2', actual: '80%' }, ctx, {}).value.tolerance).toBe(5);
    expect(kind.validate({ ...base, employeeId: 'E-3', actual: '80%', tolerance: 2 }, ctx, {}).error).toMatch(/berbeda dengan baris sebelumnya/);
  });
});

describe('R3-3 template', () => {
  it('setiap jenis punya template XLSX (dengan Petunjuk) dan CSV yang bisa dibaca ulang dan terpetakan penuh', async () => {
    for (const kind of KINDS) {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await templateXlsx(kind));
      expect(wb.worksheets.map((w) => w.name)).toContain('Petunjuk');
      const { headers } = await parseUpload(await templateXlsx(kind), 't.xlsx');
      const m = suggestMapping(headers, kind.fields);
      expect(Object.values(m).every(Boolean)).toBe(true);
      const csv = await parseUpload(Buffer.from(templateCsv(kind)), 't.csv');
      expect(csv.headers).toEqual(kind.fields.map((f) => f.header));
    }
  });

  // RV-1.19 butir 2 (UAT 23 Des, U8-10): "Hasil DNA manual (gap)" dikira tempat unggah OKR
  it('skor kompetensi: nama dan keterangan menyebut isinya, dan template dengan nama lembar lama tetap terbaca', async () => {
    const kind = getKind('dna_results');
    expect(kind.label).toBe('Skor kompetensi karyawan');
    expect(kind.description).toBe('Skor 0-4 per karyawan per kompetensi dari wawancara manual, dasar gap kompetensi. Bukan untuk data KPI atau OKR.');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await templateXlsx(kind));
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Skor kompetensi karyawan', 'Petunjuk']);
    wb.worksheets[0].name = 'Hasil DNA manual (gap)';
    const { headers } = await parseUpload(Buffer.from(await wb.xlsx.writeBuffer()), 'template-lama.xlsx');
    expect(headers).toEqual(kind.fields.map((f) => f.header));
  });
});

describe('Temuan UAT 10 Des: jebakan urutan impor (docs/designs/uat-11des-temuan.md)', () => {
  it('T3: Jenjang & program menerima jabatan yang sudah ada tetapi belum punya jenjang; jabatan berjenjang tetap ditolak', () => {
    const kind = getKind('dna_job_levels');
    const ctx = () => ({ existing: [{ id: 'r1', name: 'Service Delivery L1', levels: [] }, { id: 'r2', name: 'NOC', levels: [{ id: 'l1', name: 'Junior' }] }], seen: new Set() });
    expect(kind.validate({ jobRole: 'service delivery l1', level: 'Junior', programTier: 'basic' }, ctx()).value)
      .toMatchObject({ jobRole: 'service delivery l1', existingRoleId: 'r1', level: 'Junior', programTier: 'basic' });
    expect(kind.validate({ jobRole: 'NOC', level: 'Senior' }, ctx()).error).toMatch(/sudah punya jenjang/);
    expect(kind.validate({ jobRole: 'Baru', level: 'Junior' }, ctx()).value.existingRoleId).toBeNull();
  });

  describe('T4: Hasil DNA manual dengan kamus per jenjang', () => {
    const kind = getKind('dna_results');
    const users = [
      { id: 'u-jr', employeeId: 'E1', email: 'jr@x.test', jobRoleId: 'r1', careerLevelId: 'l-jr' },
      { id: 'u-sr', employeeId: 'E2', email: 'sr@x.test', jobRoleId: 'r1', careerLevelId: 'l-sr' },
      { id: 'u-mid', employeeId: 'E3', email: 'mid@x.test', jobRoleId: 'r1', careerLevelId: 'l-mid' },
      { id: 'u-nolvl', employeeId: 'E4', email: 'no@x.test', jobRoleId: 'r1', careerLevelId: null },
    ];
    const find = (row) => users.find((u) => u.employeeId === row.employeeId) || null;
    const comps = [
      { id: 'c-jr', name: 'Incident Intake', jobRoleId: 'r1', careerLevelId: 'l-jr' },
      { id: 'c-sr', name: 'Incident Intake', jobRoleId: 'r1', careerLevelId: 'l-sr' },
      { id: 'c-all', name: 'RCA', jobRoleId: 'r1', careerLevelId: null },
      { id: 'c-rca-sr', name: 'RCA', jobRoleId: 'r1', careerLevelId: 'l-sr' },
      { id: 'c-other', name: 'Incident Intake', jobRoleId: 'r9', careerLevelId: null },
    ];
    const ctx = { find, comps };
    const pick = (employeeId, competency) => kind.validate({ employeeId, competency, score: 2 }, ctx);
    it('memilih kompetensi yang jenjangnya sama dengan jenjang karyawan', () => {
      expect(pick('E1', 'incident intake').value.competencyId).toBe('c-jr');
      expect(pick('E2', 'Incident Intake').value.competencyId).toBe('c-sr');
    });
    it('jenjang karyawan tidak punya baris khusus: memakai baris tanpa jenjang; tidak ada juga: tetap ditolak', () => {
      expect(pick('E3', 'RCA').value.competencyId).toBe('c-all');
      expect(pick('E2', 'RCA').value.competencyId).toBe('c-rca-sr');
      expect(pick('E3', 'Incident Intake').error).toMatch(/beberapa jabatan atau jenjang/);
      expect(pick('E4', 'Incident Intake').error).toMatch(/beberapa jabatan atau jenjang/);
    });
    it('review: satu-satunya kandidat di jabatan karyawan tetap dipakai walau jenjangnya lain (perilaku sebelum T4)', () => {
      const ctx2 = { find, comps: [{ id: 'c-a-jr', name: 'SLA', jobRoleId: 'r1', careerLevelId: 'l-jr' }, { id: 'c-b', name: 'SLA', jobRoleId: 'r9', careerLevelId: null }] };
      expect(kind.validate({ employeeId: 'E2', competency: 'SLA', score: 2 }, ctx2).value.competencyId).toBe('c-a-jr');
      expect(kind.validate({ employeeId: 'E4', competency: 'SLA', score: 2 }, ctx2).value.competencyId).toBe('c-a-jr');
    });
    it('karyawan tidak ditemukan dilaporkan lebih dulu daripada nama kompetensi ganda', () => {
      expect(pick('E-x', 'Incident Intake').error).toMatch(/Karyawan tidak ditemukan/);
    });
  });

  describe('RV-3.17: Hasil DNA manual saat ada kompetensi pensiun', () => {
    // karyawan: jabatan r1, jenjang l-sr. Tiap kompetensi: [id, jabatan, jenjang, 'pensiun' bila pensiun]
    const pilih = async (kamus, row = { competency: 'SLA' }) => {
      const comps = kamus.map(([id, jobRoleId, careerLevelId, status]) => ({ id, name: 'SLA', jobRoleId, careerLevelId, retired: status === 'pensiun' }));
      const stores = {
        people: { resolve: async () => [{ id: 'u-sr', employeeId: 'E2', jobRoleId: 'r1', careerLevelId: 'l-sr' }] },
        dna: { listCompetencies: async () => comps },
      };
      const { accepted, rejected } = await validateRows(getKind('dna_results'), [{ employeeId: 'E2', score: 2, ...row }], { stores, tenantId: 't1' });
      return accepted[0] ? accepted[0].value.competencyId : rejected[0].reason;
    };
    const pensiun = expect.stringContaining('Kompetensi "SLA" sudah dipensiunkan');
    it.each([
      ['kembaran aktif di posisi yang sama dipakai', [['lama', 'r1', 'l-sr', 'pensiun'], ['baru', 'r1', 'l-sr']], 'baru'],
      ['yang khusus jenjangnya pensiun, yang berlaku semua jenjang dipakai', [['lama', 'r1', 'l-sr', 'pensiun'], ['umum', 'r1', null]], 'umum'],
      ['yang berlaku untuk posisinya pensiun: tidak pindah ke jenjang lain', [['lama', 'r1', null, 'pensiun'], ['junior', 'r1', 'l-jr']], pensiun],
      ['yang berlaku untuk posisinya pensiun: tidak pindah ke jabatan lain', [['lama', 'r1', null, 'pensiun'], ['lain', 'r9', null]], pensiun],
      ['kompetensi inti pensiun: tidak pindah ke jabatan lain', [['inti', null, null, 'pensiun'], ['lain', 'r9', null]], pensiun],
      ['jenjang lain di jabatannya pensiun: tidak pindah ke jabatan lain', [['junior', 'r1', 'l-jr', 'pensiun'], ['lain', 'r9', null]], pensiun],
      ['hanya ada di jabatan lain dan pensiun', [['lain', 'r9', null, 'pensiun']], pensiun],
      ['yang pensiun di jabatan lain tidak menghalangi yang aktif', [['lain', 'r9', null, 'pensiun'], ['milik', 'r1', 'l-jr']], 'milik'],
    ])('%s', async (_nama, kamus, hasil) => {
      expect(await pilih(kamus)).toEqual(hasil);
      expect(await pilih([...kamus].reverse())).toEqual(hasil);
    });
    it('ID Kompetensi yang menunjuk kompetensi pensiun ditolak walau ada kembaran aktif', async () => {
      expect(await pilih([['lama', 'r1', null, 'pensiun'], ['baru', 'r1', null]], { competencyId: 'lama' })).toEqual(pensiun);
    });
  });

  describe('RV-3.17: tanggal wawancara dibandingkan dengan hari ini di WIB, bukan UTC', () => {
    const kind = getKind('dna_results');
    const ctx = { find: () => ({ id: 'u1', jobRoleId: 'r1', careerLevelId: null }), comps: [{ id: 'c1', name: 'SLA', jobRoleId: 'r1', careerLevelId: null }] };
    const cek = (assessedAt) => kind.validate({ employeeId: 'E1', competency: 'SLA', score: 2, assessedAt }, ctx);
    afterEach(() => jest.useRealTimers());
    it.each([
      ['2026-12-25T16:59:59Z', '23.59 WIB tanggal 25', 'ditolak'],
      ['2026-12-25T17:00:00Z', '00.00 WIB tanggal 26, di UTC masih tanggal 25', 'diterima'],
    ])('%s (%s): tanggal 26 Desember %s', (kini, _jam, hasil) => {
      jest.useFakeTimers({ now: new Date(kini) });
      for (const tanggal of ['2026-12-26', '26/12/2026']) {
        if (hasil === 'ditolak') expect(cek(tanggal).error).toBe('Tanggal Wawancara 2026-12-26 ada di masa depan');
        else expect(cek(tanggal).value.assessedAt.toISOString()).toBe('2026-12-26T00:00:00.000Z');
      }
      expect(kind.checkOptions({ assessedAt: '2026-12-26' })).toBe(hasil === 'ditolak' ? 'Tanggal Wawancara 2026-12-26 ada di masa depan' : null);
    });
    it('sel angka Excel yang membawa jam disimpan tanggalnya saja, supaya jam 18.00 tidak terbaca sebagai besok di WIB', () => {
      const serial10Nov2026Jam18 = 46336.75;
      expect(cek(serial10Nov2026Jam18).value.assessedAt.toISOString()).toBe('2026-11-10T00:00:00.000Z');
    });
  });

  it('T5: Katalog course membawa kolom LMS (moodle bawaan, elitementor); kode sama di LMS berbeda boleh, ganda di LMS sama ditolak', () => {
    const kind = getKind('catalog_courses');
    const ctx = { linkCompetencies: () => ({ ids: ['c1'] }), seen: new Set(), targets: ['elitementor', 'moodle'] };
    expect(kind.validate({ courseRef: 'SD-1', title: 'RCA', competencies: 'RCA' }, ctx).value.source).toBe('moodle');
    expect(kind.validate({ courseRef: 'SD-1', title: 'RCA EM', competencies: 'RCA', source: 'EliteMentor' }, ctx).value.source).toBe('elitementor');
    expect(kind.validate({ courseRef: 'sd-1', title: 'x', source: 'elitementor' }, ctx).error).toMatch(/lebih dari sekali/);
    expect(kind.validate({ courseRef: 'SD-2', title: 'x', source: 'canvas' }, ctx).error).toMatch(/LMS harus moodle atau elitementor/);
    expect(kind.validate({ courseRef: 'SD-3', title: 'x', source: 'elitementor' }, { ...ctx, targets: ['moodle'] }).error).toMatch(/belum diaktifkan untuk organisasi ini/);
    // review: file lama tanpa kolom LMS tetap diterima walau tenant hanya memakai EliteMentor
    expect(kind.validate({ courseRef: 'SD-4', title: 'x' }, { ...ctx, targets: ['elitementor'] }).value.source).toBe('moodle');
    // review: kolom generik "Sumber" di ekspor lama bukan kolom LMS
    expect(kind.fields.find((f) => f.key === 'source').aliases).not.toContain('sumber');
  });
});

describe('PK-U4: kelas data tiap jenis impor (fail closed untuk Super Admin)', () => {
  const { KINDS } = require('../../src/modules/imports/kinds');
  it('setiap jenis menyatakan configData boolean secara eksplisit', () => {
    for (const k of KINDS) expect([k.key, typeof k.configData]).toEqual([k.key, 'boolean']);
  });
  it('hanya jenis konfigurasi yang configData', () => {
    expect(KINDS.filter((k) => k.configData).map((k) => k.key).sort())
      .toEqual(['catalog_courses', 'dna_competencies', 'dna_job_functions', 'dna_job_levels', 'li_modules']);
  });
});

describe('PK-U7 periode kuartal dinormalkan (F5)', () => {
  it('berbagai tulisan kuartal menjadi YYYY-Qn', () => {
    for (const s of ['Q1 2026', '2026 Q1', 'Q1-2026', 'Q1/2026', '2026-q1', 'TW1 2026', 'TW I 2026', 'Triwulan 1 2026', 'triwulan I 2026', 'Kuartal 1 2026', 'Quarter 1 2026']) {
      expect(v.period(s)).toEqual({ value: '2026-Q1' });
    }
    expect(v.period('Q4 2025')).toEqual({ value: '2025-Q4' });
    expect(v.period('TW IV 2025')).toEqual({ value: '2025-Q4' });
  });
  it('periode bukan kuartal tetap apa adanya; kosong = null', () => {
    expect(v.period('2026-11')).toEqual({ value: '2026-11' });
    expect(v.period(' Semester 1 2026 ')).toEqual({ value: 'Semester 1 2026' });
    expect(v.period('')).toEqual({ value: null });
  });
  it('kuartal tanpa tahun ditolak', () => {
    expect(v.period('Q1').error).toMatch(/harus menyertakan tahun/);
    expect(v.period('TW 2').error).toMatch(/harus menyertakan tahun/);
  });
  it('tulisan kuartal yang tidak dikenali ditolak, bukan disimpan apa adanya (review code-review)', () => {
    for (const s of ['Q5 2026', 'Q0 2026', 'Quarter 1 FY2026', 'Q1 26', '2026 Q5', 'TW V 2026']) expect(v.period(s).error).toMatch(/kuartal tidak dikenali/);
    expect(v.period('Quarterly review')).toEqual({ value: 'Quarterly review' });
  });
  it('urutan teks hasil normalisasi = urutan waktu (T6 memilih periode terbaru dengan perbandingan teks)', () => {
    const sorted = ['Q1 2026', 'Q4 2025', 'Q2 2026'].map((s) => v.period(s).value).sort();
    expect(sorted).toEqual(['2025-Q4', '2026-Q1', '2026-Q2']);
  });
});

describe('PK-U7 kinerja format sederhana (keputusan D2)', () => {
  const kind = getKind('tna_performance');
  const c = (rules = []) => ({ find: () => ({ id: 'u1' }), rules: new Map(rules.map((r) => [`${r.metricType}|${r.metricKey}`, r])) });
  const simple = { employeeId: 'E-1', name: 'Tiket P2 selesai tepat waktu', target: 90, actual: 72, period: 'Q1 2026' };
  it('tanpa Jenis Metrik = okr, arah lebih tinggi lebih baik, periode kuartal dinormalkan', () => {
    expect(kind.validate(simple, c(), {}).value).toMatchObject({ metricType: 'okr', direction: 'higher', tolerance: 0, isMet: false, period: '2026-Q1', valueType: 'angka' });
    expect(kind.validate({ ...simple, metricType: 'KPI' }, c(), {}).value.metricType).toBe('kpi');
    expect(kind.validate({ ...simple, metricType: 'nps' }, c(), {}).error).toMatch(/okr, kpi, atau sla/);
  });
  it('isian Periode di layar ikut dinormalkan; kuartal tanpa tahun ditolak', () => {
    expect(kind.validate({ ...simple, period: '' }, c(), { period: 'TW 4 2025' }).value.period).toBe('2025-Q4');
    expect(kind.validate({ ...simple, period: 'Q1' }, c(), {}).error).toMatch(/harus menyertakan tahun/);
    expect(kind.validate({ ...simple, period: '' }, c(), { period: 'Q2' }).error).toMatch(/harus menyertakan tahun/);
    // isian layar yang salah dihentikan sekali di checkOptions, bukan per baris
    expect(kind.checkOptions({ period: 'Q2' }, [simple])).toMatch(/harus menyertakan tahun/);
    expect(kind.checkOptions({ period: 'Q2 2026' }, [simple])).toBeNull();
  });
  it('F4c: Jenis Metrik di baris sebelumnya dalam berkas yang sama juga dipakai', () => {
    const ctx = c();
    const kpi = { employeeId: 'E-1', name: 'Waktu insiden P2', metricType: 'kpi', direction: 'lebih rendah lebih baik', target: 4, actual: 3, period: '2026-11' };
    expect(kind.validate(kpi, ctx, {}).value.metricType).toBe('kpi');
    expect(kind.validate({ ...kpi, metricType: '', direction: '', employeeId: 'E-2' }, ctx, {}).value).toMatchObject({ metricType: 'kpi', direction: 'lower' });
  });
  it('pesan memakai istilah Nama OKR', () => {
    expect(kind.validate({ ...simple, name: '' }, c(), {}).error).toBe('Nama OKR wajib diisi');
  });
  it('F4c: tanpa Jenis Metrik memakai aturan KPI/SLA tersimpan tunggal dengan nama sama', () => {
    const saved = [{ metricType: 'kpi', metricKey: 'waktu insiden p2', direction: 'lower', tolerance: 0.5 }];
    const row = { employeeId: 'E-1', name: 'Waktu insiden P2', target: 4, actual: 4.4, period: '2026-11' };
    expect(kind.validate(row, c(saved), {}).value).toMatchObject({ metricType: 'kpi', direction: 'lower', tolerance: 0.5, isMet: true });
    // aturan okr dengan nama sama menang
    const withOkr = [...saved, { metricType: 'okr', metricKey: 'waktu insiden p2', direction: 'higher', tolerance: 0 }];
    expect(kind.validate(row, c(withOkr), {}).value.metricType).toBe('okr');
    // dua jenis lain dengan nama sama = ambigu -> okr
    const two = [...saved, { metricType: 'sla', metricKey: 'waktu insiden p2', direction: 'higher', tolerance: 0 }];
    expect(kind.validate(row, c(two), {}).value).toMatchObject({ metricType: 'okr', direction: 'higher' });
  });
});

describe('PK-U7 template dan pemetaan kinerja (F2-F4)', () => {
  const kind = getKind('tna_performance');
  it('kolom wajib di depan: identitas, Nama OKR, Target, Realisasi, Periode; sisanya opsional', () => {
    expect(kind.fields.map((f) => f.header)).toEqual(['ID Karyawan', 'Email', 'Nama OKR', 'Target', 'Realisasi', 'Periode', 'Jenis Metrik', 'Tipe Nilai', 'Arah', 'Toleransi', 'Satuan']);
    expect(kind.fields.filter((f) => f.required).map((f) => f.header)).toEqual(['Nama OKR', 'Target', 'Realisasi']);
  });
  it('berkas lima kolom lolos pemetaan tanpa Jenis Metrik', () => {
    const headers = ['ID Karyawan', 'Nama OKR', 'Target', 'Realisasi', 'Periode'];
    const m = suggestMapping(headers, kind.fields);
    expect(m).toMatchObject({ employeeId: 'ID Karyawan', name: 'Nama OKR', target: 'Target', actual: 'Realisasi', period: 'Periode', metricType: null });
    expect(checkMapping(m, headers, kind.fields)).toBeNull();
  });
  it('berkas lama (Nama Metrik, Jenis Metrik) tetap terpetakan', () => {
    const headers = ['Email', 'Jenis Metrik', 'Nama Metrik', 'Tipe Nilai', 'Target', 'Realisasi', 'Arah', 'Toleransi', 'Satuan', 'Periode'];
    expect(suggestMapping(headers, kind.fields)).toEqual({ employeeId: null, email: 'Email', name: 'Nama Metrik', target: 'Target', actual: 'Realisasi', period: 'Periode', metricType: 'Jenis Metrik', valueType: 'Tipe Nilai', direction: 'Arah', tolerance: 'Toleransi', unit: 'Satuan' });
  });
  it('ekspor bergaya HappyFive terpetakan; Key Result didahulukan dari Objective; kolom Name bukan Nama OKR', () => {
    const hf = ['Employee ID', 'Name', 'Objective', 'Key Result', 'Target Value', 'Current Value', 'Quarter'];
    expect(suggestMapping(hf, kind.fields)).toMatchObject({ employeeId: 'Employee ID', name: 'Key Result', target: 'Target Value', actual: 'Current Value', period: 'Quarter' });
    expect(suggestMapping(['Employee ID', 'Name', 'Goal', 'Target', 'Progress', 'Quarter'], kind.fields)).toMatchObject({ name: 'Goal', actual: 'Progress' });
  });
  it('lembar Petunjuk template menandai Jenis Metrik opsional dengan default okr', async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await templateXlsx(kind));
    const rows = []; wb.getWorksheet('Petunjuk').eachRow((r) => rows.push(r.values.slice(1)));
    const jm = rows.find((r) => r[0] === 'Jenis Metrik');
    expect(jm[1]).toBe('Tidak');
    expect(jm[2]).toMatch(/kosong = okr/i);
  });
});

describe('PK-U4: configKind (aturan tunggal Super Admin untuk importRouter dan ringkasan langkah)', () => {
  const { configKind } = require('../../src/modules/imports');
  it('jenis konfigurasi boleh, isi karyawan dan jenis tak dikenal ditolak (fail closed)', () => {
    expect(['dna_competencies', 'catalog_courses', 'employees', 'dna_results', 'tidak_ada'].map(configKind)).toEqual([true, true, false, false, false]);
  });
});
