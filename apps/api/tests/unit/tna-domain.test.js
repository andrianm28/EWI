const { evaluate, effectiveRule, metricKey } = require('../../src/modules/tna/performance');
const { moodleAdapter, elitementorAdapter, createCatalogService } = require('../../src/integrations/catalog');
const { selectInterviewees } = require('../../src/modules/tna/targeting');
const { rankFindings } = require('../../src/modules/tna/pareto');

describe('evaluate target kinerja (RG-2)', () => {
  it('lebih tinggi lebih baik', () => {
    expect(evaluate({ target: 100, actual: 80 })).toEqual({ isMet: false, missRatio: 0.2 });
    expect(evaluate({ target: 100, actual: 120 })).toEqual({ isMet: true, missRatio: 0 });
  });
  it('lebih rendah lebih baik (mis. SLA waktu respons)', () => {
    expect(evaluate({ target: 15, actual: 30, direction: 'lower' })).toEqual({ isMet: false, missRatio: 1 });
    expect(evaluate({ target: 15, actual: 10, direction: 'lower' }).isMet).toBe(true);
  });
});

describe('toleransi per KPI (PK-20, PM-1 opsi B)', () => {
  it('lebih tinggi: tercapai bila realisasi >= target - toleransi', () => {
    expect(evaluate({ target: 90, actual: 86, tolerance: 5 }).isMet).toBe(true);
    expect(evaluate({ target: 90, actual: 84, tolerance: 5 })).toEqual({ isMet: false, missRatio: 6 / 90 });
  });
  it('lebih rendah: tercapai bila realisasi <= target + toleransi', () => {
    expect(evaluate({ target: 4, actual: 4.5, direction: 'lower', tolerance: 0.5 }).isMet).toBe(true);
    expect(evaluate({ target: 4, actual: 4.6, direction: 'lower', tolerance: 0.5 }).isMet).toBe(false);
  });
  it('tenggat selalu lebih awal lebih baik, biner tanpa toleransi', () => {
    expect(effectiveRule('tenggat', { direction: 'higher', tolerance: 2 })).toEqual({ direction: 'lower', tolerance: 2 });
    expect(effectiveRule('biner', { direction: 'lower', tolerance: 3 })).toEqual({ direction: 'higher', tolerance: 0 });
    expect(effectiveRule('persen', {})).toEqual({ direction: 'higher', tolerance: 0 });
  });
  it('kunci KPI tidak peka huruf dan spasi', () => {
    expect(metricKey('  Resolusi   Tiket ')).toBe('resolusi tiket');
  });
});

// RV-3.19 (docs/designs/rv-3-19-prioritas-pelatihan.md bagian 3)
describe('besar meleset per tipe nilai (D-17)', () => {
  // Tenggat disimpan sebagai nomor hari sejak 1970
  const TENGGAT = Date.UTC(2026, 10, 30) / 86400000;
  const late = (days, tolerance = 0) => evaluate({ valueType: 'tenggat', direction: 'lower', target: TENGGAT, actual: TENGGAT + days, tolerance });

  it('tenggat: hari telat dibanding satu kuartal, bukan dibanding nomor harinya', () => {
    expect([9, 30, 90, 365].map((days) => Number(late(days).missRatio.toFixed(2)))).toEqual([0.1, 0.33, 1, 1]);
  });
  it('tenggat yang tepat waktu atau masih dalam toleransi tetap tercapai', () => {
    expect([late(0), late(-5), late(3, 3)]).toEqual(Array(3).fill({ isMet: true, missRatio: 0 }));
    expect(late(4, 3).isMet).toBe(false);
  });
  it('ya/tidak dan target 0: tercapai atau tidak tetap diketahui, jaraknya tidak terukur', () => {
    expect(evaluate({ valueType: 'biner', target: 1, actual: 0 })).toEqual({ isMet: false, missRatio: null });
    expect(evaluate({ valueType: 'biner', target: 1, actual: 1 })).toEqual({ isMet: true, missRatio: 0 });
    expect(evaluate({ valueType: 'angka', target: 0, actual: 2, direction: 'lower' })).toEqual({ isMet: false, missRatio: null });
    expect(evaluate({ valueType: 'angka', target: 0, actual: 0, direction: 'lower' })).toEqual({ isMet: true, missRatio: 0 });
  });
  it('angka, persen, dan rating tetap dibanding targetnya', () => {
    for (const valueType of ['angka', 'persen', 'rating']) expect(evaluate({ valueType, target: 80, actual: 60 })).toEqual({ isMet: false, missRatio: 0.25 });
  });
});

describe('katalog statis Moodle (PK-18)', () => {
  it('adapter memakai course hasil impor yang dipetakan ke kompetensi', async () => {
    const calls = [];
    const store = { async findForCompetency(tenantId, q) { calls.push({ tenantId, ...q }); return [{ ref: 'SDL1-101', title: 'Membaca SLA', url: null }]; } };
    const svc = createCatalogService({ moodle: moodleAdapter(store) });
    const hit = await svc.match({ tenantId: 't', targets: ['elitementor', 'moodle'], competency: { id: 'c1', name: 'SLA' }, tier: 'basic' });
    expect(hit).toEqual({ source: 'moodle', ref: 'SDL1-101', title: 'Membaca SLA', url: null });
    expect(calls).toEqual([{ tenantId: 't', source: 'moodle', competencyId: 'c1', tier: 'basic', viaModules: false }]);
  });
  it('temuan UAT T5: course EliteMentor dari katalog statis diutamakan sebelum Moodle', async () => {
    const store = { async findForCompetency(_t, q) { return q.source === 'elitementor' ? [{ ref: 'SDL1-RCA', title: 'RCA (EM)', url: null }] : [{ ref: 'M-1', title: 'RCA Moodle' }]; } };
    const svc = createCatalogService({ elitementor: elitementorAdapter(store), moodle: moodleAdapter(store) });
    expect(await svc.match({ tenantId: 't', targets: ['elitementor', 'moodle'], competency: { id: 'c1', name: 'RCA' } }))
      .toEqual({ source: 'elitementor', ref: 'SDL1-RCA', title: 'RCA (EM)', url: null });
    // tenant yang hanya memakai Moodle tidak mendapat course EliteMentor
    expect(await svc.match({ tenantId: 't', targets: ['moodle'], competency: { id: 'c1', name: 'RCA' } })).toMatchObject({ source: 'moodle', ref: 'M-1' });
  });
  it('PK-U1: jalur modul Library hanya untuk sumber di moduleSources, id course ikut sebagai catalogItemId', async () => {
    const calls = [];
    const store = { async findForCompetency(_t, q) { calls.push(q); return q.viaModules ? [{ id: 'ci-1', ref: 'SD-BASIC', title: 'SD Basic', url: null }] : []; } };
    const svc = createCatalogService({ elitementor: elitementorAdapter(store), moodle: moodleAdapter(store) });
    expect(await svc.match({ tenantId: 't', targets: ['moodle', 'elitementor'], competency: { id: 'c1', name: 'X' }, moduleSources: ['elitementor'] }))
      .toEqual({ source: 'elitementor', ref: 'SD-BASIC', title: 'SD Basic', url: null, catalogItemId: 'ci-1' });
    expect(calls.map((c) => [c.source, c.viaModules])).toEqual([['moodle', false], ['elitementor', true]]);
    expect(await svc.match({ tenantId: 't', targets: ['elitementor'], competency: { id: 'c1', name: 'X' } })).toBeNull();
  });
  it('tanpa store atau tanpa kompetensi hasilnya kosong', async () => {
    expect(await moodleAdapter().findForCompetency({ tenantId: 't', competency: { id: 'c1' } })).toEqual([]);
    expect(await moodleAdapter({ findForCompetency: async () => [{ ref: 'x' }] }).findForCompetency({ tenantId: 't', competency: null })).toEqual([]);
  });
});

describe('selectInterviewees (BT-29 terbuka: dua aturan)', () => {
  const members = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const records = [
    { id: 'r1', userId: 'a', isMet: false }, { id: 'r2', userId: 'a', isMet: true },
    { id: 'r3', userId: 'b', isMet: true }, { id: 'r4', userId: 'a', isMet: false },
  ];
  it('all_members: semua anggota, target merah jadi pemicu', () => {
    expect(selectInterviewees({ members, records, scope: 'all_members' })).toEqual([
      { userId: 'a', triggerRecordIds: ['r1', 'r4'], focus: 'red' },
      { userId: 'b', triggerRecordIds: [], focus: 'competency' },
      { userId: 'c', triggerRecordIds: [], focus: 'competency' },
    ]);
  });
  it('red_only: hanya yang punya target merah', () => {
    expect(selectInterviewees({ members, records, scope: 'red_only' }).map((x) => x.userId)).toEqual(['a']);
  });
  it('scope wajib eksplisit', () => {
    expect(() => selectInterviewees({ members, records, scope: null })).toThrow();
  });
});

// RV-3.19 (docs/designs/rv-3-19-prioritas-pelatihan.md bagian 3)
describe('rankFindings: Prioritas Training Needs menurut BT-30', () => {
  /** `people` orang yang meleset `miss` persen dari target 100 pada satu kompetensi. */
  const need = (name, people, miss, extra = {}) => Array.from({ length: people }, (_, i) => ({
    userId: `${name}-${i + 1}`, competencyId: name, competencyName: name, importance: 3, target: 100, actual: 100 - miss, ...extra,
  }));
  const scores = (rows) => rows.map((r) => [r.label, r.people, r.score]);

  it('contoh review 24 Des: dua orang meleset 80% berada di atas enam orang meleset 5%', () => {
    const rows = rankFindings([...need('Pelaporan', 6, 5), ...need('Eskalasi', 2, 80, { importance: 5 })]);
    expect(scores(rows)).toEqual([['Eskalasi', 2, 8], ['Pelaporan', 6, 0.9]]);
  });

  it('jarak yang tidak terukur dihitung 25%: tanpa target, tanpa realisasi, target ya/tidak, dan target 0', () => {
    const rows = rankFindings([
      ...need('Tanpa target', 4, 0, { target: null, actual: null }),
      ...need('Tanpa realisasi', 3, 0, { actual: null }),
      ...need('Ya/tidak', 2, 0, { valueType: 'biner', target: 1, actual: 0 }),
      ...need('Target 0', 1, 0, { direction: 'lower', target: 0, actual: 7 }),
    ]);
    expect(scores(rows)).toEqual([['Tanpa target', 4, 3], ['Tanpa realisasi', 3, 2.25], ['Ya/tidak', 2, 1.5], ['Target 0', 1, 0.75]]);
  });

  it('satu orang dihitung sekali dengan temuan terbesarnya, jadi temuan tambahan tidak menurunkan skor', () => {
    const [big] = need('Eskalasi', 1, 80);
    const small = { ...big, actual: 95 };
    const unmeasured = { ...big, target: null };
    expect(scores(rankFindings([big]))).toEqual([['Eskalasi', 1, 2.4]]);
    expect(scores(rankFindings([big, small, unmeasured]))).toEqual([['Eskalasi', 1, 2.4]]);
    expect(scores(rankFindings([small, big]))).toEqual([['Eskalasi', 1, 2.4]]);
    expect(scores(rankFindings([unmeasured, small]))).toEqual([['Eskalasi', 1, 0.75]]);
  });

  it('kompetensi inti dikali 1,5; organisasi bisa mengubah atau mematikannya', () => {
    const findings = [...need('Respons SLA', 2, 60), ...need('Integritas', 2, 50, { competencyKind: 'core' })];
    expect(scores(rankFindings(findings))).toEqual([['Integritas', 2, 4.5], ['Respons SLA', 2, 3.6]]);
    expect(scores(rankFindings(findings, { coreMultiplier: 3 }))[0]).toEqual(['Integritas', 2, 9]);
    expect(scores(rankFindings(findings, { coreMultiplier: 1 }))).toEqual([['Respons SLA', 2, 3.6], ['Integritas', 2, 3]]);
  });

  it('komponen yang dimatikan bernilai 1 untuk semua temuan', () => {
    const findings = [
      ...need('Kontrak proyek', 3, 10, { importance: 2 }), ...need('SOP L1', 1, 100, { importance: 5 }),
      { userId: 'a', competencyId: null, title: 'Bahasa Inggris teknis', target: null },
    ];
    expect(scores(rankFindings(findings))).toEqual([['SOP L1', 1, 5], ['Bahasa Inggris teknis', 1, 0.75], ['Kontrak proyek', 3, 0.6]]);
    expect(scores(rankFindings(findings, { useMiss: false }))).toEqual([['Kontrak proyek', 3, 6], ['SOP L1', 1, 5], ['Bahasa Inggris teknis', 1, 3]]);
    expect(scores(rankFindings(findings, { useImportance: false }))).toEqual([['SOP L1', 1, 1], ['Kontrak proyek', 3, 0.3], ['Bahasa Inggris teknis', 1, 0.25]]);
    expect(rankFindings(findings, { useMiss: false, useImportance: false }).map((r) => r.score)).toEqual([3, 1, 1]);
  });

  it('satu nama dari dua baris kamus: tiap temuan memakai kepentingan barisnya, skornya jumlah kedua baris', () => {
    // Library mengelompokkan per nama kompetensi, sedangkan jabatan L1 dan L2 punya baris kamus sendiri
    const l1 = need('Eskalasi', 2, 50, { importance: 5 }); // 5
    const l2 = need('Eskalasi', 1, 50, { importance: 2, userId: 'orang-l2' }); // 1
    expect(scores(rankFindings([...l1, ...l2]))).toEqual([['Eskalasi', 3, 6]]);
    expect(scores(rankFindings([...l2, ...l1]))).toEqual([['Eskalasi', 3, 6]]);
    // orang yang punya temuan di kedua baris tetap satu orang: 2,5 dari baris L1, bukan 2,5 + 1
    const keduanya = { ...l2[0], userId: l1[0].userId };
    expect(scores(rankFindings([...l1, keduanya]))).toEqual([['Eskalasi', 2, 5]]);
    expect(scores(rankFindings([keduanya, ...l1]))).toEqual([['Eskalasi', 2, 5]]);
  });

  it('skor seri: orang terbanyak, lalu nama A-Z, lalu kunci; tidak bergantung pada urutan data', () => {
    // 3 x 30% dan 1 x 90% sama-sama 2,7, walau penjumlahan pecahannya berselisih di desimal ke-16
    const findings = [...need('Satu orang', 1, 90), ...need('Tiga orang', 3, 30), ...need('Zeta', 2, 20), ...need('beta', 2, 20), ...need('Alfa', 2, 20)];
    const twins = ['k2', 'k1'].flatMap((id) => need('Serah terima', 2, 10).map((f) => ({ ...f, competencyId: id })));
    const order = (list) => rankFindings(list).map((r) => (r.label === 'Serah terima' ? r.key : r.label));
    const expected = ['Tiga orang', 'Satu orang', 'Alfa', 'beta', 'Zeta', 'k1', 'k2'];
    expect(order([...findings, ...twins])).toEqual(expected);
    expect(order([...findings, ...twins].reverse())).toEqual(expected);
  });

  it('bagian dan kumulatif dihitung dari skor yang belum dibulatkan', () => {
    // 0,03 + 0,014 + 0,014: skor bulatnya 0,03 + 0,01 + 0,01 akan memberi bagian pertama 0,6
    const rows = rankFindings([...need('A', 1, 1), ...need('B', 1, 1.4, { importance: 1 }), ...need('C', 1, 1.4, { importance: 1 })]);
    expect(rows.map((r) => [r.label, r.score, r.share, r.cumulativeShare])).toEqual([['A', 0.03, 0.52, 0.52], ['B', 0.01, 0.24, 0.76], ['C', 0.01, 0.24, 1]]);
  });

  it('aturan KPI dilonggarkan sampai semua target tertaut tercapai: skor 0, bagian 0, dan kumulatif 1 supaya tidak semua baris ditandai Prioritas', () => {
    const rows = rankFindings([...need('Alfa', 1, 10, { tolerance: 10 }), ...need('Beta', 2, 5, { tolerance: 10 })]);
    expect(rows.map((r) => [r.label, r.score, r.avgMiss, r.share, r.cumulativeShare])).toEqual([['Beta', 0, 0, 0, 1], ['Alfa', 0, 0, 0, 1]]);
    expect(rankFindings([])).toEqual([]);
  });

  it('bentuk baris tidak berubah; avgMiss hanya dari temuan yang terukur', () => {
    const [big] = need('Eskalasi', 1, 80);
    expect(rankFindings([big, { ...big, actual: 90 }, { ...big, target: null }])).toEqual([
      { key: 'Eskalasi', label: 'Eskalasi', competencyId: 'Eskalasi', people: 1, avgMiss: 0.45, score: 2.4, share: 1, cumulativeShare: 1 },
    ]);
    expect(rankFindings([{ userId: 'a', competencyId: null, title: 'Bahasa Inggris', target: null }])[0]).toMatchObject({ key: 't:bahasa inggris', label: 'Bahasa Inggris', competencyId: null, avgMiss: 0 });
  });
});
