// PK-U3: Paket DACUM (docs/designs/pk-u3-paket-dacum.md bagian 4-5). Fungsi murni, tanpa Postgres.
const { readPackage, planPackage, emptySnapshot } = require('../../src/modules/dacum/package');

/** Lembar dari baris array (baris pertama = judul). */
const sheet = (name, rows) => ({ name, grid: rows.map((vals, i) => ({ n: i + 1, vals })) });

function paketDasar(extra = {}) {
  return [
    sheet('Petunjuk', [['Isi lembar berikut']]),
    sheet('Jabatan', [['Job Role', 'Divisi'], ['Engineer Layanan', 'Service Delivery']]),
    sheet('Jenjang', extra.jenjang || [['Jenjang', 'Urutan', 'Program Wajib'], ['Junior', 1, 'basic'], ['Senior', 2, 'intermediate'], ['Lead', 3, 'advanced']]),
    sheet('Job Function', [['No', 'Job Function'], [1, 'Menyiapkan layanan'], [2, 'Menangani insiden']]),
    sheet('Kamus', extra.kamus || [
      ['Kode', 'Kompetensi', 'Rumpun', 'Level Program', 'Definisi', 'Indikator', 'Job Function'],
      ['ST-B1', 'Fondasi layanan', 'Specific Technical', 'basic', 'Memahami kontrak', 'SOW; SLA', '1'],
      ['ST-I1', 'Penanganan insiden', 'Specific Technical', 'intermediate', 'Menangani insiden', 'Eskalasi', '2'],
    ]),
    sheet('Modul', extra.modul || [
      ['Kode Modul', 'Tipe Butir', 'Butir'],
      ['ST-B1', 'K', 'Isi kontrak SOW'], ['ST-B1', 'S', 'Membaca SLA'],
      ['ST-I1', 'K', 'Matriks eskalasi'],
    ]),
  ];
}

const read = (sheets, opts) => readPackage(sheets, opts);

describe('readPackage', () => {
  it('membaca lima lembar menjadi satu paket, lembar Petunjuk diabaikan', () => {
    const { pkg, errors } = read(paketDasar());
    expect(errors).toEqual([]);
    expect(pkg.jobRole).toEqual({ name: 'Engineer Layanan', division: 'Service Delivery', description: null });
    expect(pkg.levels.map((l) => [l.name, l.programTier])).toEqual([['Junior', 'basic'], ['Senior', 'intermediate'], ['Lead', 'advanced']]);
    expect(pkg.jobFunctions).toEqual([{ order: 1, name: 'Menyiapkan layanan', row: 2 }, { order: 2, name: 'Menangani insiden', row: 3 }]);
    expect(pkg.competencies[0]).toMatchObject({ code: 'ST-B1', name: 'Fondasi layanan', kind: 'job', programTier: 'basic', indicators: ['SOW', 'SLA'], jobFunctions: [1], requiredScore: null, importance: null });
    expect(pkg.modules.map((m) => [m.code, m.items.length])).toEqual([['ST-B1', 2], ['ST-I1', 1]]);
  });

  it('nama lembar dikenali tanpa huruf besar/kecil dan lewat sinonim', () => {
    const sheets = paketDasar().map((s) => ({ ...s, name: { Jabatan: 'JOB ROLE', Kamus: 'kamus kompetensi', Modul: 'Library Modul' }[s.name] || s.name }));
    expect(read(sheets).errors).toEqual([]);
  });

  it('lembar wajib hilang, Jabatan lebih dari satu baris, dan kolom wajib hilang menjadi galat per lembar', () => {
    const tanpaKamus = paketDasar().filter((s) => s.name !== 'Kamus');
    expect(read(tanpaKamus).errors).toEqual([{ sheet: 'Kamus', row: null, message: 'Lembar Kamus tidak ada di berkas' }]);
    const duaJabatan = paketDasar().map((s) => (s.name === 'Jabatan' ? sheet('Jabatan', [['Job Role'], ['A'], ['B']]) : s));
    expect(read(duaJabatan).errors).toEqual([{ sheet: 'Jabatan', row: null, message: 'Lembar Jabatan harus berisi tepat satu jabatan' }]);
    const tanpaKode = paketDasar({ kamus: [['Kompetensi'], ['X']] });
    expect(read(tanpaKode).errors).toEqual([{ sheet: 'Kamus', row: null, message: 'Kolom wajib tidak ada: Kode' }]);
  });

  it('nilai sel yang salah dilaporkan dengan nomor baris spreadsheet', () => {
    const { errors } = read(paketDasar({ kamus: [
      ['Kode', 'Kompetensi', 'Level Program', 'Skor Minimal'],
      ['ST-B1', 'A', 'mahir sekali', 3],
      ['ST-B1', 'B', 'basic', 3],
      ['ST-B2', 'C', 'basic', 9],
    ] }));
    expect(errors).toEqual([
      { sheet: 'Kamus', row: 2, message: 'Level Program harus basic, intermediate, atau advanced' },
      { sheet: 'Kamus', row: 3, message: 'Kode ST-B1 muncul lebih dari sekali' },
      { sheet: 'Kamus', row: 4, message: 'Skor Minimal harus bilangan bulat 0-4' },
    ]);
  });
});

describe('planPackage: jabatan baru', () => {
  it('semua entitas dibuat dan modul tertaut ke kompetensi berkode sama (U-20)', () => {
    const { pkg } = read(paketDasar());
    const r = planPackage(pkg, emptySnapshot());
    expect(r.errors).toEqual([]);
    expect(r.summary).toEqual({
      jobRole: 'baru',
      levels: { created: 3, updated: 0, unchanged: 0 },
      jobFunctions: { created: 2, updated: 0, unchanged: 0 },
      competencies: { created: 2, updated: 0, unchanged: 0 },
      modules: { created: 2, updated: 0, unchanged: 0 },
      items: 3,
      pendingApproval: 2,
    });
    expect(r.plan.modules[0]).toMatchObject({ code: 'ST-B1', name: 'Fondasi layanan', level: 'basic', stream: 'Specific Technical', objective: 'Memahami kontrak', competencyCode: 'ST-B1' });
  });

  it('kode JF dan jenjang yang tidak dikenal, modul tanpa kamus tanpa Level, ditolak', () => {
    const { pkg } = read(paketDasar({
      kamus: [['Kode', 'Kompetensi', 'Jenjang', 'Job Function'], ['ST-B1', 'A', 'Manajer', '7']],
      modul: [['Kode Modul', 'Nama Modul', 'Tipe Butir', 'Butir'], ['X-1', 'Lain', 'K', 'Butir']],
    }));
    const r = planPackage(pkg, emptySnapshot());
    expect(r.errors).toEqual([
      { sheet: 'Kamus', row: 2, message: 'Jenjang "Manajer" tidak ada di lembar Jenjang' },
      { sheet: 'Kamus', row: 2, message: 'Job function nomor 7 tidak ada' },
      { sheet: 'Modul', row: 2, message: 'Level modul X-1 harus basic, intermediate, atau advanced (baris pertama modul)' },
    ]);
  });

  it('lembar Modul ditolak bila Learning Intervention tidak aktif untuk tenant', () => {
    const { pkg } = read(paketDasar());
    const r = planPackage(pkg, { ...emptySnapshot(), liEnabled: false });
    expect(r.errors).toEqual([{ sheet: 'Modul', row: null, message: 'Library modul butuh modul Learning Intervention yang aktif untuk organisasi ini' }]);
  });
});

/** Snapshot jabatan yang sudah ada (bentuk stores.dacum.snapshot). */
function snapshotAda(over = {}) {
  return {
    ...emptySnapshot(),
    jobRole: { id: 'jr1', name: 'Engineer Layanan', division: 'Service Delivery', description: null, levels: [
      { id: 'l1', name: 'Junior', levelOrder: 0, requiredProgramTier: 'basic' },
      { id: 'l2', name: 'Senior', levelOrder: 1, requiredProgramTier: 'intermediate' },
    ] },
    jobFunctions: [{ id: 'f1', order: 1, name: 'Menyiapkan layanan' }, { id: 'f2', order: 2, name: 'Menangani insiden' }],
    competencies: [
      { id: 'c1', code: 'ST-B1', name: 'Fondasi layanan', kind: 'job', careerLevelId: null, definition: 'Memahami kontrak', indicators: ['SOW', 'SLA'], requiredScore: 3, importance: 3, stream: 'Specific Technical', programTier: 'basic', stage: null, jobFunctionIds: ['f1'], assessed: true },
    ],
    modules: new Map([['ST-B1', { id: 'm1', jobRoles: [{ id: 'jr1', name: 'Engineer Layanan' }] }]]),
    ...over,
  };
}

describe('planPackage: jabatan yang sudah ada', () => {
  it('jenjang baru ditambah di atas jenjang tertinggi (U-06/U-07); yang sama dihitung "sama"', () => {
    const { pkg } = read(paketDasar());
    const r = planPackage(pkg, snapshotAda());
    expect(r.errors).toEqual([]);
    expect(r.summary.jobRole).toBe('ada');
    expect(r.plan.levels.add).toEqual([{ name: 'Lead', order: 2, programTier: 'advanced' }]);
    expect(r.summary.levels).toEqual({ created: 1, updated: 0, unchanged: 2 });
  });

  it('jenjang baru di tengah dan urutan jenjang lama yang berbeda ditolak', () => {
    const tengah = read(paketDasar({ jenjang: [['Jenjang'], ['Junior'], ['Madya'], ['Senior']] })).pkg;
    expect(planPackage(tengah, snapshotAda()).errors).toEqual([{ sheet: 'Jenjang', row: 3, message: 'Jenjang baru "Madya" hanya bisa ditambah di atas jenjang tertinggi (Senior); ubah urutan lewat layar DNA' }]);
    const terbalik = read(paketDasar({ jenjang: [['Jenjang'], ['Senior'], ['Junior']] })).pkg;
    expect(planPackage(terbalik, snapshotAda()).errors).toEqual([{ sheet: 'Jenjang', row: 3, message: 'Urutan jenjang Junior berbeda dengan jabatan yang ada (Junior, Senior)' }]);
  });

  it('Program Wajib jenjang lama yang berbeda diubah dengan peringatan', () => {
    const { pkg } = read(paketDasar({ jenjang: [['Jenjang', 'Program Wajib'], ['Junior', 'intermediate'], ['Senior', 'intermediate']] }));
    const r = planPackage(pkg, snapshotAda());
    expect(r.plan.levels.tier).toEqual([{ id: 'l1', programTier: 'intermediate' }]);
    expect(r.warnings).toContainEqual({ sheet: 'Jenjang', row: 2, message: 'Program Wajib jenjang Junior berubah dari basic ke intermediate' });
  });

  it('paket yang sama dengan data yang ada tidak mengubah kompetensi', () => {
    const { pkg } = read(paketDasar({ kamus: [
      ['Kode', 'Kompetensi', 'Rumpun', 'Level Program', 'Definisi', 'Indikator', 'Job Function'],
      ['ST-B1', 'Fondasi layanan', 'Specific Technical', 'basic', 'Memahami kontrak', 'SOW; SLA', '1'],
    ], modul: [['Kode Modul', 'Tipe Butir', 'Butir'], ['ST-B1', 'K', 'Isi kontrak SOW']] }));
    const r = planPackage(pkg, snapshotAda());
    expect(r.summary.competencies).toEqual({ created: 0, updated: 0, unchanged: 1 });
    expect(r.plan.competencies.update).toEqual([]);
    expect(r.summary.pendingApproval).toBe(0);
  });

  it('kolom kompetensi yang berubah = diubah, reset pengesahan, peringatan menyebut yang sudah dinilai', () => {
    const { pkg } = read(paketDasar({ kamus: [
      ['Kode', 'Kompetensi', 'Level Program', 'Definisi', 'Indikator', 'Skor Minimal'],
      ['st-b1', 'Fondasi layanan managed service', 'basic', 'Memahami kontrak', 'SOW; SLA', 4],
    ], modul: [['Kode Modul', 'Tipe Butir', 'Butir'], ['ST-B1', 'K', 'Isi kontrak SOW']] }));
    const r = planPackage(pkg, snapshotAda());
    expect(r.errors).toEqual([]);
    expect(r.plan.competencies.update).toEqual([{ id: 'c1', patch: { name: 'Fondasi layanan managed service', requiredScore: 4 }, jobFunctions: null }]);
    expect(r.summary.pendingApproval).toBe(1);
    expect(r.warnings).toContainEqual({ sheet: 'Kamus', row: null, message: '1 kompetensi yang sudah punya hasil asesmen ikut berubah; skor lama dibaca dengan definisi baru' });
  });

  it('kompetensi lama tanpa kode dicocokkan lewat nama dan mendapat kode', () => {
    const snap = snapshotAda({ competencies: [{ ...snapshotAda().competencies[0], code: null }] });
    const { pkg } = read(paketDasar());
    const r = planPackage(pkg, snap);
    expect(r.plan.competencies.update[0]).toMatchObject({ id: 'c1', patch: { code: 'ST-B1' } });
  });

  it('jenjang kompetensi berbeda dan kode yang dipakai kompetensi lain ditolak', () => {
    const snap = snapshotAda({ competencies: [
      { ...snapshotAda().competencies[0], careerLevelId: 'l1' },
      { ...snapshotAda().competencies[0], id: 'c2', code: 'ST-I1', name: 'Lama lain' },
    ] });
    const { pkg } = read(paketDasar({ kamus: [
      ['Kode', 'Kompetensi', 'Level Program', 'Jenjang'],
      ['ST-B1', 'Fondasi layanan', 'basic', ''],
      ['ST-I9', 'Lama lain', 'intermediate', ''],
    ], modul: [['Kode Modul', 'Tipe Butir', 'Butir'], ['ST-B1', 'K', 'x']] }));
    const r = planPackage(pkg, snap);
    expect(r.errors).toEqual([
      { sheet: 'Kamus', row: 2, message: 'Kompetensi ST-B1 sudah ada dengan jenjang Junior; jenjang tidak diubah lewat paket' },
      { sheet: 'Kamus', row: 3, message: 'Kompetensi "Lama lain" sudah ada dengan kode ST-I1; ubah kodenya lewat layar kamus' },
    ]);
  });

  it('job function: nama baru diubah dengan peringatan, tukar nama ditolak', () => {
    const ganti = read(paketDasar()).pkg;
    ganti.jobFunctions[0].name = 'Menyiapkan dan mengonfigurasi layanan';
    const r = planPackage(ganti, snapshotAda());
    expect(r.plan.jobFunctions.rename).toEqual([{ id: 'f1', name: 'Menyiapkan dan mengonfigurasi layanan' }]);
    expect(r.warnings).toContainEqual({ sheet: 'Job Function', row: 2, message: 'Nama job function 1 berubah; pemetaan kompetensinya tetap' });
    const tukar = read(paketDasar()).pkg;
    tukar.jobFunctions[0].name = 'Menangani insiden';
    tukar.jobFunctions[1].name = 'Menyiapkan layanan';
    expect(planPackage(tukar, snapshotAda()).errors).toContainEqual({ sheet: 'Job Function', row: 2, message: 'Nama "Menangani insiden" sudah dipakai job function lain di jabatan ini' });
  });

  it('modul yang juga dipakai jabatan lain diberi peringatan', () => {
    const snap = snapshotAda({ modules: new Map([['ST-B1', { id: 'm1', jobRoles: [{ id: 'jr1', name: 'Engineer Layanan' }, { id: 'jr9', name: 'SRE' }] }]]) });
    const r = planPackage(read(paketDasar()).pkg, snap);
    expect(r.summary.modules).toEqual({ created: 1, updated: 1, unchanged: 0 });
    expect(r.warnings).toContainEqual({ sheet: 'Modul', row: 2, message: 'Modul ST-B1 juga dipakai jabatan SRE; butirnya ikut berubah untuk jabatan itu' });
  });
});

describe('kompetensi per jenjang (T4)', () => {
  const kamus = (rows) => paketDasar({ kamus: [['Kode', 'Kompetensi', 'Jenjang', 'Level Program'], ...rows], modul: [['Kode Modul', 'Tipe Butir', 'Butir']] })
  it('nama sama di jenjang berbeda diterima; di jenjang sama ditolak', () => {
    expect(readPackage(kamus([['RC-J', 'Analisis akar masalah', 'Junior', 'advanced'], ['RC-S', 'Analisis akar masalah', 'Senior', 'advanced']])).errors).toEqual([]);
    expect(readPackage(kamus([['RC-J', 'Analisis akar masalah', 'Junior', 'advanced'], ['RC-S', 'Analisis akar masalah', 'junior', 'advanced']])).errors)
      .toEqual([{ sheet: 'Kamus', row: 3, message: 'Kompetensi "Analisis akar masalah" muncul lebih dari sekali di jenjang yang sama' }]);
  });
  it('kompetensi lama tanpa kode dicocokkan lewat nama + jenjang', () => {
    const { pkg } = readPackage(kamus([['RC-J', 'Analisis akar masalah', 'Junior', 'advanced'], ['RC-S', 'Analisis akar masalah', 'Senior', 'advanced']]));
    const snap = snapshotAda({
      competencies: [
        { id: 'cj', code: null, name: 'Analisis akar masalah', kind: 'job', careerLevelId: 'l1', definition: null, indicators: [], requiredScore: 3, importance: 3, stream: null, programTier: 'advanced', stage: null, jobFunctionIds: [], assessed: false },
        { id: 'cs', code: null, name: 'Analisis akar masalah', kind: 'job', careerLevelId: 'l2', definition: null, indicators: [], requiredScore: 3, importance: 3, stream: null, programTier: 'advanced', stage: null, jobFunctionIds: [], assessed: false },
      ],
    });
    const out = planPackage(pkg, snap);
    expect(out.errors).toEqual([]);
    expect(out.plan.competencies.update.map((u) => [u.id, u.patch.code])).toEqual([['cj', 'RC-J'], ['cs', 'RC-S']]);
  });
});

describe('temuan review egm diff (PK-U3)', () => {
  it('jabatan berjenjang tetapi tidak ada nama jenjang paket yang cocok -> galat, bukan tambah 3 jenjang', () => {
    const { pkg } = read(paketDasar({ jenjang: [['Jenjang', 'Program Wajib'], ['L1', 'basic'], ['L2', 'intermediate']] }));
    const r = planPackage(pkg, snapshotAda());
    expect(r.errors).toEqual(expect.arrayContaining([expect.objectContaining({ sheet: 'Jenjang', message: expect.stringContaining('tidak cocok dengan jenjang jabatan') })]));
    expect(r.plan.levels.add).toEqual([]);
  });

  it('modul yang isinya sama dihitung "sama" dan tidak memberi peringatan modul bersama', () => {
    const { pkg } = read(paketDasar());
    const snap = snapshotAda({ modules: new Map([['ST-B1', { id: 'm1', name: 'Fondasi layanan', level: 'basic', stream: 'Specific Technical', objective: 'Memahami kontrak',
      items: [{ kind: 'K', text: 'Isi kontrak SOW' }, { kind: 'S', text: 'Membaca SLA' }], jobRoles: [{ id: 'jr1', name: 'Engineer Layanan' }, { id: 'jr9', name: 'Sales' }] }]]) });
    const r = planPackage(pkg, snap);
    expect(r.summary.modules).toEqual({ created: 1, updated: 0, unchanged: 1 });
    expect(r.warnings.filter((w) => w.sheet === 'Modul')).toEqual([]);
  });

  it('Deskripsi jabatan berbeda -> peringatan', () => {
    const sheets = paketDasar().map((s) => (s.name === 'Jabatan' ? sheet('Jabatan', [['Job Role', 'Divisi', 'Deskripsi'], ['Engineer Layanan', 'Service Delivery', 'Deskripsi baru']]) : s));
    const r = planPackage(read(sheets).pkg, snapshotAda());
    expect(r.warnings).toEqual(expect.arrayContaining([expect.objectContaining({ sheet: 'Jabatan', message: expect.stringContaining('Deskripsi') })]));
  });
});

describe('temuan code review (PK-U3)', () => {
  it('sel Skor Minimal/Kepentingan kosong tidak menimpa nilai lama', () => {
    const snap = snapshotAda({ competencies: [{ ...snapshotAda().competencies[0], requiredScore: 4, importance: 5 }] });
    const { pkg } = read(paketDasar({ kamus: [
      ['Kode', 'Kompetensi', 'Rumpun', 'Level Program', 'Definisi', 'Indikator', 'Job Function', 'Skor Minimal', 'Kepentingan'],
      ['ST-B1', 'Fondasi layanan', 'Specific Technical', 'basic', 'Memahami kontrak', 'SOW; SLA', '1', '', ''],
    ], modul: [['Kode Modul', 'Tipe Butir', 'Butir'], ['ST-B1', 'K', 'Isi kontrak SOW']] }));
    const r = planPackage(pkg, snap);
    expect(r.plan.competencies.update).toEqual([]);
    expect(r.summary.competencies).toEqual({ created: 0, updated: 0, unchanged: 1 });
  });

  it('kompetensi baru dengan skor kosong tetap memakai bawaan 3', () => {
    const { pkg } = read(paketDasar({ kamus: [
      ['Kode', 'Kompetensi', 'Level Program', 'Skor Minimal', 'Kepentingan'],
      ['ST-B9', 'Kompetensi baru', 'basic', '', ''],
    ], modul: [['Kode Modul', 'Tipe Butir', 'Butir']] }));
    const r = planPackage(pkg, emptySnapshot());
    expect(r.plan.competencies.create[0]).toMatchObject({ requiredScore: 3, importance: 3 });
  });

  it('Kamus tanpa kolom Jenjang tidak menolak kompetensi lama yang berjenjang', () => {
    const snap = snapshotAda({ competencies: [{ ...snapshotAda().competencies[0], careerLevelId: 'l1' }] });
    const { pkg } = read(paketDasar({ kamus: [
      ['Kode', 'Kompetensi', 'Level Program'],
      ['ST-B1', 'Fondasi layanan', 'basic'],
    ], modul: [['Kode Modul', 'Tipe Butir', 'Butir'], ['ST-B1', 'K', 'Isi kontrak SOW']] }));
    expect(planPackage(pkg, snap).errors).toEqual([]);
  });
});

describe('angka SME yang belum diisi (RV-3.19)', () => {
  const kamus = (rows) => paketDasar({ kamus: [['Kode', 'Kompetensi', 'Level Program', 'Skor Minimal', 'Kepentingan'], ...rows], modul: [['Kode Modul', 'Tipe Butir', 'Butir']] });
  const belumDiisi = (rows, snap) => {
    const r = planPackage(read(kamus(rows)).pkg, snap);
    expect(r.errors).toEqual([]);
    return r.warnings.filter((w) => /Belum diisi/.test(w.message));
  };

  it('pratinjau menghitung sel kosong per kolom, untuk kompetensi baru dan yang sudah ada', () => {
    const rows = [['ST-B1', 'Fondasi layanan', 'basic', '', 4], ['ST-B2', 'Penanganan insiden', 'basic', '', ''], ['ST-B3', 'Laporan', 'basic', 0, 1]];
    expect(belumDiisi(rows, snapshotAda())).toEqual([{
      sheet: 'Kamus', row: null,
      message: 'Belum diisi: Skor Minimal di 2 kompetensi, Kepentingan di 1 kompetensi. Kompetensi baru sementara memakai 3, angka kompetensi yang sudah ada tidak berubah. Lengkapi di lembar Kamus, lalu unggah lagi.',
    }]);
  });

  it('kolom yang lengkap tidak disebut; keduanya lengkap = tanpa peringatan', () => {
    expect(belumDiisi([['ST-B2', 'Penanganan insiden', 'basic', 3, '']], emptySnapshot()).map((w) => w.message)).toEqual([expect.stringMatching(/^Belum diisi: Kepentingan di 1 kompetensi\. /)]);
    expect(belumDiisi([['ST-B2', 'Penanganan insiden', 'basic', 3, 4]], emptySnapshot())).toEqual([]);
  });

  it('kamus yang sudah diimpor bisa diisi lewat paket tiga lembar: hanya angka yang ditulis yang berubah', () => {
    const { pkg, errors } = read([
      sheet('Jabatan', [['Job Role'], ['Engineer Layanan']]),
      sheet('Jenjang', [['Jenjang'], ['Junior'], ['Senior']]),
      sheet('Kamus', [['Kode', 'Kompetensi', 'Skor Minimal', 'Kepentingan'], ['ST-B1', 'Fondasi layanan', '', 5]]),
    ]);
    expect(errors).toEqual([]);
    const lain = { ...snapshotAda().competencies[0], id: 'c2', code: 'ST-I1', name: 'Penanganan insiden', careerLevelId: 'l2' };
    const { plan, errors: galat } = planPackage(pkg, snapshotAda({ competencies: [...snapshotAda().competencies, lain] }));
    expect(galat).toEqual([]);
    expect(plan).toEqual({
      jobRole: { id: 'jr1' }, levels: { add: [], tier: [] }, jobFunctions: { create: [], rename: [] },
      competencies: { create: [], update: [{ id: 'c1', patch: { importance: 5 }, jobFunctions: null }] }, modules: [],
    });
  });
});

describe('RV-3.17: paket yang memuat kompetensi pensiun', () => {
  const kompetensi = (over) => ({ id: 'c-lain', code: null, name: 'Lain', kind: 'job', careerLevelId: null, definition: null, indicators: [], requiredScore: 3, importance: 3, stream: null, programTier: 'basic', stage: null, jobFunctionIds: [], assessed: false, retired: false, ...over });
  const pensiun = kompetensi({ id: 'c-pensiun', code: 'ST-B4', name: 'Eskalasi insiden', retired: true });
  const pesanPensiun = 'Kompetensi "Eskalasi insiden" sudah dipensiunkan. Hapus dari berkas, atau minta HR mengaktifkannya lagi di Developmental Needs, tab Kamus kompetensi.';
  const pesanKode = (kode) => `Kode ${kode} milik kompetensi "Eskalasi insiden" yang sudah dipensiunkan. Pakai kode lain.`;
  const pesanModul = (kode) => `Modul ${kode} dilewati. ${pesanPensiun}`;
  const rencana = (kamusAda, kamus, modul = []) => {
    const { pkg, errors } = read(paketDasar({
      jenjang: [['Jenjang'], ['Junior'], ['Senior']],
      // kedua angka diisi supaya peringatan di test ini hanya soal kompetensi pensiun
      kamus: [['Kode', 'Kompetensi', 'Jenjang', 'Level Program', 'Job Function', 'Skor Minimal', 'Kepentingan'], ...kamus.map((k) => [...k, 3, 3])],
      modul: [['Kode Modul', 'Tipe Butir', 'Butir'], ...modul],
    }));
    expect(errors).toEqual([]);
    return planPackage(pkg, snapshotAda({ competencies: kamusAda, modules: new Map() }));
  };

  it('angka kosong di baris yang dilewati tidak ikut dihitung di peringatan "Belum diisi" (RV-3.19)', () => {
    const { pkg, errors } = read(paketDasar({
      kamus: [['Kode', 'Kompetensi', 'Level Program', 'Skor Minimal', 'Kepentingan'], ['ST-B4', 'Eskalasi insiden', 'basic', '', ''], ['ST-B9', 'Topik baru', 'basic', 3, '']],
      modul: [['Kode Modul', 'Tipe Butir', 'Butir']],
    }));
    expect(errors).toEqual([]);
    const r = planPackage(pkg, snapshotAda({ competencies: [pensiun], modules: new Map() }));
    expect(r.warnings.map((w) => w.message)).toEqual([pesanPensiun, expect.stringMatching(/^Belum diisi: Kepentingan di 1 kompetensi\. /)]);
  });

  it('baris dan modulnya dilewati dengan peringatan, tidak dihitung, dan sisa paket tetap direncanakan', () => {
    const r = rencana([pensiun], [['ST-B4', 'eskalasi insiden', '', 'basic', '99'], ['ST-B9', 'Topik baru', '', 'basic', '']], [['ST-B4', 'K', 'Alur'], ['ST-B4', 'S', 'Menulis'], ['ST-B9', 'K', 'Butir']]);
    expect(r.errors).toEqual([]); // job function 99 tidak ada, tetapi barisnya dilewati
    expect(r.warnings).toEqual([
      { sheet: 'Kamus', row: 2, message: pesanPensiun },
      { sheet: 'Modul', row: 2, message: pesanModul('ST-B4') },
    ]);
    expect(r.summary).toMatchObject({ competencies: { created: 1, updated: 0, unchanged: 0 }, modules: { created: 1, updated: 0, unchanged: 0 }, items: 1, pendingApproval: 1 });
    expect(r.plan.competencies.create.map((c) => c.code)).toEqual(['ST-B9']);
    expect(r.plan.modules.map((m) => m.code)).toEqual(['ST-B9']);
    expect(r.sample.map((c) => [c.code, c.status])).toEqual([['ST-B4', 'dilewati'], ['ST-B9', 'baru']]);
  });

  it('kode milik kompetensi pensiun untuk nama lain, atau saat ada kembaran aktif: dilewati dengan pesan kode', () => {
    const aktif = kompetensi({ id: 'c-aktif', name: 'Eskalasi insiden' });
    expect(rencana([pensiun], [['st-b4', 'Topik lain', '', 'basic', '']]).warnings).toEqual([{ sheet: 'Kamus', row: 2, message: pesanKode('st-b4') }]);
    expect(rencana([pensiun, aktif], [['ST-B4', 'Eskalasi insiden', '', 'basic', '']]).warnings).toEqual([{ sheet: 'Kamus', row: 2, message: pesanKode('ST-B4') }]);
  });

  it('kode baru dengan nama dan jenjang milik kompetensi pensiun: baris dan modul berkode baru itu dilewati', () => {
    const junior = { ...pensiun, careerLevelId: 'l1' };
    const r = rencana([junior], [['ST-J8', 'Eskalasi insiden', 'Junior', 'basic', ''], ['ST-S8', 'Eskalasi insiden', 'Senior', 'basic', '']], [['ST-J8', 'K', 'Alur'], ['ST-S8', 'K', 'Alur']]);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([
      { sheet: 'Kamus', row: 2, message: pesanPensiun },
      { sheet: 'Modul', row: 2, message: pesanModul('ST-J8') },
    ]);
    expect(r.plan.competencies.create.map((c) => c.code)).toEqual(['ST-S8']);
  });

  it('jenjang yang tidak dikenal tetap galat, bukan dianggap kompetensi pensiun', () => {
    const r = rencana([pensiun], [['ST-B8', 'Eskalasi insiden', 'Manajer', 'basic', '']]);
    expect(r.errors).toEqual([{ sheet: 'Kamus', row: 2, message: 'Jenjang "Manajer" tidak ada di lembar Jenjang' }]);
    expect(r.warnings).toEqual([]);
  });

  it('kembaran aktif dipakai: kode baru melekat ke yang aktif, dan yang aktif boleh memakai nama milik yang pensiun', () => {
    const aktif = kompetensi({ id: 'c-aktif', name: 'Eskalasi insiden' });
    const kode = rencana([pensiun, aktif], [['ST-B8', 'Eskalasi insiden', '', 'basic', '']]);
    expect(kode).toMatchObject({ errors: [], warnings: [], plan: { competencies: { update: [{ id: 'c-aktif', patch: { code: 'ST-B8' } }] } } });
    const nama = rencana([pensiun, { ...aktif, name: 'Eskalasi', code: 'ST-B8' }], [['ST-B8', 'Eskalasi insiden', '', 'basic', '']]);
    expect(nama).toMatchObject({ errors: [], warnings: [], plan: { competencies: { update: [{ id: 'c-aktif', patch: { name: 'Eskalasi insiden' } }] } } });
  });

  it('modul berkode milik kompetensi pensiun dilewati juga bila kamusnya tidak memuat kode itu', () => {
    const r = rencana([pensiun], [['ST-B9', 'Topik baru', '', 'basic', '']], [['ST-B4', 'K', 'Alur']]);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([{ sheet: 'Modul', row: 2, message: pesanModul('ST-B4') }]);
  });
});
