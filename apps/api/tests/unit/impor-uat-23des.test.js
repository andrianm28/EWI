// Persiapan impor data asli UAT 23 Des (docs/designs/impor-uat-23des.md): berkas HR dari luar template ELGOS.
const ExcelJS = require('exceljs');
const { parseUpload } = require('../../src/modules/imports/parse');

async function xlsx(rows, fmt) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Data');
  rows.forEach((r) => ws.addRow(r));
  if (fmt) fmt(ws);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe('I-1 sel berformat persen di Excel dibaca sebagai persen, bukan pecahan', () => {
  it('Realisasi 72% (tersimpan 0,72) menjadi 72; target 90% menjadi 90', async () => {
    const buf = await xlsx([['NIK', 'Target', 'Realisasi'], ['E1', 100, 0.72], ['E2', 0.9, 0.855]], (ws) => {
      ws.getCell('C2').numFmt = '0%'; ws.getCell('B3').numFmt = '0%'; ws.getCell('C3').numFmt = '0.0%';
    });
    const { rows } = await parseUpload(buf, 'kinerja.xlsx');
    const v = require('../../src/modules/imports/values');
    expect(v.number(rows[0].Realisasi)).toBe(72);
    expect(v.number(rows[0].Target)).toBe(100);
    expect(v.number(rows[1].Target)).toBe(90);
    expect(v.number(rows[1].Realisasi)).toBe(85.5);
  });
  it('angka biasa dan teks "%" di dalam format kutip tidak diubah', async () => {
    const buf = await xlsx([['NIK', 'Nilai'], ['E1', 0.5]], (ws) => { ws.getCell('B2').numFmt = '0.00" %"'; });
    const { rows } = await parseUpload(buf, 'k.xlsx');
    expect(rows[0].Nilai).toBe(0.5);
  });
});

describe('I-2 kolom Periode berisi tanggal Excel disimpan sebagai bulan, bukan cap waktu', () => {
  const v = require('../../src/modules/imports/values');
  it('sel tanggal (Nov-26) dan cap waktu ISO hasil simpan batch menjadi YYYY-MM', async () => {
    const buf = await xlsx([['NIK', 'Periode'], ['E1', new Date(Date.UTC(2026, 10, 1))]], (ws) => { ws.getCell('B2').numFmt = 'mmm-yy'; });
    const { rows } = await parseUpload(buf, 'k.xlsx');
    expect(v.period(rows[0].Periode)).toEqual({ value: '2026-11' });
    // baris batch disimpan sebagai JSON, jadi saat pratinjau nilainya sudah berupa teks ISO
    expect(v.period(JSON.parse(JSON.stringify(rows[0])).Periode)).toEqual({ value: '2026-11' });
  });
});

describe('I-3 kolom Atasan berisi nama atasan', () => {
  const { suggestMapping } = require('../../src/modules/imports/mapping');
  const kind = require('../../src/modules/imports/kinds').getKind('employees');
  const stores = { people: { resolve: async () => [] }, dna: { listJobRoles: async () => [] } };
  const run = async (rows) => {
    const ctx = await kind.context({ stores, tenantId: 't', rows });
    return rows.map((r) => kind.validate(r, ctx));
  };
  it('judul "Atasan" dan "Nama Atasan" dipetakan ke ID Atasan (dulu tidak terpetakan, atasan hilang tanpa pesan)', () => {
    for (const h of ['Atasan', 'Nama Atasan', 'Atasan Langsung']) {
      expect(suggestMapping(['NIK', 'Nama', 'Email', h], kind.fields).supervisorEmployeeId).toBe(h);
    }
  });
  it('nama atasan yang ada tepat satu kali di berkas diganti ID Karyawannya', async () => {
    const res = await run([
      { employeeId: 'E1', name: 'Robby Rachmandias', email: 'r@x.test' },
      { employeeId: 'E2', name: 'Aji', email: 'a@x.test', supervisorEmployeeId: 'robby rachmandias' },
    ]);
    expect(res[1].value.supervisorEmployeeId).toBe('E1');
  });
  it('nama yang tidak ada atau kembar ditolak dengan petunjuk', async () => {
    const res = await run([
      { employeeId: 'E1', name: 'Budi', email: 'b1@x.test' },
      { employeeId: 'E2', name: 'Budi', email: 'b2@x.test' },
      { employeeId: 'E3', name: 'Cici', email: 'c@x.test', supervisorEmployeeId: 'Budi' },
      { employeeId: 'E4', name: 'Dedi', email: 'd@x.test', supervisorEmployeeId: 'Pak Eko' },
    ]);
    expect(res[2].error).toMatch(/Budi.*lebih dari satu karyawan/);
    expect(res[3].error).toMatch(/Atasan "Pak Eko" tidak ditemukan.*tambahkan atasan sebagai baris/i);
  });
});

describe('I-4 kolom "Role" berisi jabatan', () => {
  const { suggestMapping } = require('../../src/modules/imports/mapping');
  const kind = require('../../src/modules/imports/kinds').getKind('employees');
  it('judul "Role" dipetakan ke Job Role, bukan Peran ELGOS', () => {
    const m = suggestMapping(['NIK', 'Nama', 'Email', 'Role'], kind.fields);
    expect(m.jobRole).toBe('Role');
    expect(m.role).toBeNull();
  });
  it('berkas dengan "Peran" dan "Role" sekaligus tetap: Peran ke peran, Role ke jabatan', () => {
    const m = suggestMapping(['NIK', 'Nama', 'Email', 'Peran', 'Role'], kind.fields);
    expect(m).toMatchObject({ role: 'Peran', jobRole: 'Role' });
  });
});

describe('I-5 baris judul laporan di atas tabel', () => {
  const kind = require('../../src/modules/imports/kinds').getKind('employees');
  it('baris judul kolom dikenali dari kecocokan dengan kolom ELGOS; baris di atasnya dilewati', async () => {
    const buf = await xlsx([['Laporan Data Karyawan'], ['Per 22 Desember 2026'], [], ['NIK', 'Nama', 'Email'], ['E1', 'Aji', 'a@x.test']]);
    const { headers, rows } = await parseUpload(buf, 'k.xlsx', { fields: kind.fields });
    expect(headers).toEqual(['NIK', 'Nama', 'Email']);
    expect(rows).toEqual([{ __row: 5, NIK: 'E1', Nama: 'Aji', Email: 'a@x.test' }]);
  });
  it('tanpa daftar kolom atau tanpa baris yang lebih cocok: baris berisi pertama tetap judul (perilaku lama)', async () => {
    const buf = await xlsx([['A', 'B'], ['1', '2']]);
    expect((await parseUpload(buf, 'k.xlsx', { fields: kind.fields })).headers).toEqual(['A', 'B']);
    const buf2 = await xlsx([['Laporan'], ['NIK', 'Nama', 'Email'], ['E1', 'Aji', 'a@x.test']]);
    expect((await parseUpload(buf2, 'k.xlsx')).headers).toEqual(['Laporan', 'Kolom 2', 'Kolom 3']);
  });
});

describe('I-6 judul kolom kembar disebutkan namanya', () => {
  it('pesan menyebut judul yang kembar', async () => {
    const buf = await xlsx([['NIK', 'Catatan', 'Nama', 'Catatan'], ['E1', 'x', 'A', 'y']]);
    await expect(parseUpload(buf, 'k.xlsx')).rejects.toThrow(/Judul kolom kembar: Catatan/);
  });
});

describe('I-7 pesan dan sinonim untuk berkas OKR/karyawan di luar template', () => {
  const { suggestMapping } = require('../../src/modules/imports/mapping');
  const { getKind } = require('../../src/modules/imports/kinds');
  const perf = getKind('tna_performance');
  const emp = getKind('employees');
  const c = () => ({ find: () => ({ id: 'u1' }) });
  it('judul "Current" saja dipetakan ke Realisasi', () => {
    expect(suggestMapping(['NIK', 'Goal', 'Target', 'Current', 'Quarter'], perf.fields).actual).toBe('Current');
  });
  it('angka bersatuan menyebut nilainya dan arah perbaikannya', () => {
    const r = perf.validate({ employeeId: 'E1', name: 'Tiket', target: '90 tiket', actual: 72 }, c(), { period: '2026-11' });
    expect(r.error).toBe('Target "90 tiket" harus angka saja. Hapus satuannya (tulis di kolom Satuan bila perlu).');
  });
  const roles = [
    { id: 'j1', name: 'Service Desk L1', levels: [{ id: 'l1', name: 'Junior' }, { id: 'l2', name: 'Senior' }] },
    { id: 'j2', name: 'SRE', levels: [] },
  ];
  const ctx = () => ({ existing: [], roles, fileIds: new Set(), fileNames: new Map(), seenIds: new Set(), seenEmails: new Set() });
  const row = (x) => ({ employeeId: 'E1', name: 'A', email: 'a@x.test', ...x });
  it('jenjang yang tidak ada menyebut jenjang yang tersedia', () => {
    expect(emp.validate(row({ jobRole: 'Service Desk L1', careerLevel: 'Staff 2' }), ctx()).error)
      .toBe('Jenjang "Staff 2" tidak ada di job role Service Desk L1. Jenjang yang ada: Junior, Senior.');
  });
  it('jabatan tanpa jenjang (dari Tambah jabatan) memberi langkah perbaikan', () => {
    expect(emp.validate(row({ jobRole: 'SRE', careerLevel: 'Junior' }), ctx()).error)
      .toBe('Job role SRE belum punya jenjang. Impor Jenjang & program (langkah 1.1) untuk jabatan ini, atau kosongkan kolom Jenjang.');
    expect(emp.validate(row({ jobRole: 'SRE' }), ctx()).value.jobRoleId).toBe('j2');
  });
  it('jabatan yang belum ada menyebut cara menambahkannya', () => {
    expect(emp.validate(row({ jobRole: 'DevOps' }), ctx()).error)
      .toBe('Job role "DevOps" belum ada. Tambahkan di Admin Organisasi > Jabatan & kamus kompetensi atau impor Jenjang & program (langkah 1.1), atau kosongkan kolom Job Role.');
  });
});

describe('I-8 impor ulang karyawan yang sudah ada tidak menghapus data yang kolomnya tidak ada di berkas', () => {
  const emp = require('../../src/modules/imports/kinds').getKind('employees');
  const existing = [{ id: 'u-aji', employeeId: 'E2', email: 'aji@x.test', role: 'supervisor', jobRoleId: 'j1', careerLevelId: 'l2', privileged: false }];
  const roles = [{ id: 'j1', name: 'Service Desk L1', levels: [{ id: 'l1', name: 'Junior' }, { id: 'l2', name: 'Senior' }] }];
  const ctx = () => ({ existing, roles, fileIds: new Set(['E2']), fileNames: new Map(), seenIds: new Set(), seenEmails: new Set() });
  it('tanpa kolom Peran, atasan yang sudah ada tetap atasan (dulu turun jadi karyawan dan izin non-training dicabut)', () => {
    expect(emp.validate({ employeeId: 'E2', name: 'Aji', email: 'aji@x.test' }, ctx()).value.role).toBe('supervisor');
  });
  it('sel Peran kosong untuk akun yang sudah ada juga mempertahankan perannya; karyawan baru tetap karyawan', () => {
    expect(emp.validate({ employeeId: 'E2', name: 'Aji', email: 'aji@x.test', role: '' }, ctx()).value.role).toBe('supervisor');
    expect(emp.validate({ employeeId: 'E9', name: 'Baru', email: 'baru@x.test', role: '' }, ctx()).value.role).toBe('learner');
    expect(emp.validate({ employeeId: 'E2', name: 'Aji', email: 'aji@x.test', role: 'karyawan' }, ctx()).value.role).toBe('learner');
  });
  it('tanpa kolom Job Role, jabatan dan jenjang yang sudah ada dipertahankan (dulu dikosongkan)', () => {
    expect(emp.validate({ employeeId: 'E2', name: 'Aji', email: 'aji@x.test' }, ctx()).value).toMatchObject({ jobRoleId: 'j1', careerLevelId: 'l2' });
  });
  it('kolom Job Role ada tetapi tanpa kolom Jenjang: jenjang lama dipertahankan bila jabatannya sama', () => {
    expect(emp.validate({ employeeId: 'E2', name: 'Aji', email: 'aji@x.test', jobRole: 'Service Desk L1' }, ctx()).value).toMatchObject({ jobRoleId: 'j1', careerLevelId: 'l2' });
  });
  it('sel Job Role kosong (kolomnya ada) tetap berarti dikosongkan', () => {
    expect(emp.validate({ employeeId: 'E2', name: 'Aji', email: 'aji@x.test', jobRole: '', careerLevel: '' }, ctx()).value).toMatchObject({ jobRoleId: null, careerLevelId: null });
  });
});

describe('Review egm: kasus tepi', () => {
  const { getKind } = require('../../src/modules/imports/kinds');
  const v = require('../../src/modules/imports/values');
  it('persen tiga desimal (12,345%) tidak dibaca sebagai ribuan', async () => {
    const buf = await xlsx([['NIK', 'Realisasi'], ['E1', 0.12345]], (ws) => { ws.getCell('B2').numFmt = '0.000%'; });
    const { rows } = await parseUpload(buf, 'k.xlsx');
    expect(v.number(rows[0].Realisasi)).toBeCloseTo(12.345, 9);
  });
  it('baris data yang memuat kata seperti "Supervisor" tidak dipilih sebagai judul bila belum memetakan semua kolom wajib', async () => {
    const emp = getKind('employees');
    const buf = await xlsx([['ID', 'Nama Lengkap', 'Surel'], ['Supervisor', 'Atasan', 'x@x.test']]);
    expect((await parseUpload(buf, 'k.xlsx', { fields: emp.fields })).headers).toEqual(['ID', 'Nama Lengkap', 'Surel']);
  });
  it('kolom Jenjang tanpa kolom Job Role dinilai terhadap jabatan lama; sel kosong tidak menghapus jabatan', () => {
    const emp = getKind('employees');
    const roles = [{ id: 'j1', name: 'Service Desk L1', levels: [{ id: 'l1', name: 'Junior' }, { id: 'l2', name: 'Senior' }] }];
    const existing = [{ id: 'u', employeeId: 'E2', email: 'aji@x.test', role: 'supervisor', jobRoleId: 'j1', careerLevelId: 'l2', privileged: false }];
    const ctx = () => ({ existing, roles, fileIds: new Set(), fileNames: new Map(), seenIds: new Set(), seenEmails: new Set() });
    expect(emp.validate({ employeeId: 'E2', name: 'Aji', email: 'aji@x.test', careerLevel: 'Junior' }, ctx()).value).toMatchObject({ jobRoleId: 'j1', careerLevelId: 'l1' });
    expect(emp.validate({ employeeId: 'E2', name: 'Aji', email: 'aji@x.test', careerLevel: '' }, ctx()).value).toMatchObject({ jobRoleId: 'j1', careerLevelId: null });
  });
  it('I-9 Realisasi pecahan terhadap Target besar ditolak dengan saran angka persen', () => {
    const perf = getKind('tna_performance');
    const c = () => ({ find: () => ({ id: 'u1' }) });
    expect(perf.validate({ employeeId: 'E1', name: 'SLA', target: 100, actual: '0,72' }, c(), { period: '2026-11' }).error)
      .toBe('Realisasi 0,72 terlihat seperti pecahan dari Target 100. Bila maksudnya persen, tulis 72. Bila nilainya memang benar, isi kolom Tipe Nilai (mis. angka).');
    expect(perf.validate({ employeeId: 'E1', name: 'SLA', target: 100, actual: 0.5, valueType: 'persen' }, c(), { period: '2026-11' }).value.actual).toBe(0.5);
    expect(perf.validate({ employeeId: 'E1', name: 'Error rate', target: 5, actual: 0.8, direction: 'lebih rendah lebih baik' }, c(), { period: '2026-11' }).value.isMet).toBe(true);
    expect(perf.validate({ employeeId: 'E1', name: 'T', target: 90, actual: '30/11/2026' }, c(), { period: '2026-11' }).error).toBe('Target dan Realisasi harus angka');
  });
});
