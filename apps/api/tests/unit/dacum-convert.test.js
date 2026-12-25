// PK-U3: Ubah DACUM mentah -> Paket (docs/designs/pk-u3-paket-dacum.md bagian 6 dan 6.5). DACUM sintetis.
const ExcelJS = require('exceljs');
const { convertDacum, sheetsText, MAX_TEXT } = require('../../src/modules/dacum/convert');
const { planPackage, emptySnapshot } = require('../../src/modules/dacum/package');
const { createJobs } = require('../../src/modules/dacum/jobs');
const { createBedrockProvider, MAX_TOKENS } = require('../../src/ai/bedrock-provider');
const { createStubProvider } = require('../../src/ai/stub-provider');
const { HttpError } = require('../../src/core/errors');

async function xlsx(sheets) {
  const wb = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) { const ws = wb.addWorksheet(name); rows.forEach((r) => ws.addRow(r)); }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
const etaBuffer = () => xlsx({
  'Tool 1 - JCM': [['JOB ROLE', 'JOB FUNCTIONS'], ['Engineer', 1, 'Menyiapkan layanan pelanggan']],
  'Tool 2 - LC KSA Consolidation': [
    ['LEVEL', 'COURSE', 'SUB STREAMING', 'KSA', 'CONTEXT', 'CODING', 'LEARNING TOPIC', 'LEARNING OBJECTIVE'],
    ['Basic', 'ST-B1', 'Specific Technical', 'K', 'Isi kontrak SOW', '1.1.a', 'Fondasi Layanan', 'Memahami kontrak'],
  ],
});
const rawBuffer = () => xlsx({ 'Form DACUM lain': [['Tugas', 'Pengetahuan'], ['Menyiapkan server', 'Linux dasar']] });
const aiPackage = {
  jobRole: { name: 'Nama dari AI diabaikan' },
  levels: [{ name: 'Junior', programTier: 'basic' }],
  jobFunctions: [{ order: 1, name: 'Menyiapkan server' }],
  competencies: [{ code: 'AI-B1', name: 'Administrasi Linux', kind: 'job', programTier: 'basic', definition: 'Mengelola server', indicators: ['Linux dasar'], jobFunctions: [1] }],
  modules: [{ code: 'AI-B1', name: 'Administrasi Linux', level: 'basic', items: [{ kind: 'K', text: 'Linux dasar' }] }],
};
const fakeAi = (out) => ({ calls: [], async convertDacum(args) { this.calls.push(args); if (out instanceof Error) throw out; return { package: out, usage: [{ operation: 'convert_dacum', provider: 'bedrock', model: 'm', inputTokens: 10, outputTokens: 20, latencyMs: 5 }] }; } });

describe('convertDacum', () => {
  it('form DACUM ETA dikenali tanpa AI; jabatan = pilihan pengguna', async () => {
    const ai = fakeAi(aiPackage);
    const out = await convertDacum({ buffer: await etaBuffer(), jobRole: 'Engineer Layanan', ai, agentOn: true });
    expect(out.method).toBe('eta');
    expect(ai.calls).toHaveLength(0);
    expect(out.sheets.map((s) => s.name)).toEqual(['Petunjuk', 'Jabatan', 'Jenjang', 'Job Function', 'Kamus', 'Modul']);
    expect(out.pkg.jobRole.name).toBe('Engineer Layanan');
    expect(out.pkg.competencies.map((c) => c.code)).toEqual(['ST-B1']);
  });

  it('form yang sama diubah lalu diimpor lagi: angka yang sudah diisi SME tidak berubah (RV-3.19)', async () => {
    const { pkg } = await convertDacum({ buffer: await etaBuffer(), jobRole: 'Engineer Layanan', agentOn: false });
    const [{ code, name, definition, indicators, stream, programTier }] = pkg.competencies;
    const { plan, summary, errors } = planPackage(pkg, {
      ...emptySnapshot(),
      jobRole: { id: 'jr1', name: 'Engineer Layanan', division: null, description: null, levels: [{ id: 'l1', name: 'Junior', levelOrder: 0, requiredProgramTier: 'basic' }] },
      jobFunctions: [{ id: 'f1', order: 1, name: 'Menyiapkan layanan pelanggan' }],
      competencies: [{ id: 'c1', code, name, kind: 'job', careerLevelId: null, definition, indicators, stream, programTier, stage: null, jobFunctionIds: ['f1'], requiredScore: 2, importance: 5 }],
    });
    expect(errors).toEqual([]);
    expect(plan.competencies.update).toEqual([]);
    expect(summary.competencies).toEqual({ created: 0, updated: 0, unchanged: 1 });
  });

  it('format lain + agen mati -> galat format tidak dikenali, AI tidak dipanggil', async () => {
    const ai = fakeAi(aiPackage);
    await expect(convertDacum({ buffer: await rawBuffer(), jobRole: 'X', ai, agentOn: false })).rejects.toMatchObject({ code: 'DACUM_UNRECOGNIZED' });
    expect(ai.calls).toHaveLength(0);
  });

  it('format lain + agen nyala -> AI menerima teks lembar; jabatan dari AI ditimpa', async () => {
    const ai = fakeAi(aiPackage);
    const out = await convertDacum({ buffer: await rawBuffer(), jobRole: 'Engineer Layanan', ai, agentOn: true });
    expect(out.method).toBe('ai');
    expect(ai.calls[0]).toEqual({ jobRole: 'Engineer Layanan', sheetsText: '## Form DACUM lain\nTugas\tPengetahuan\nMenyiapkan server\tLinux dasar' });
    expect(out.pkg.jobRole.name).toBe('Engineer Layanan');
    expect(out.pkg.competencies[0]).toMatchObject({ code: 'AI-B1' });
    expect(out.usage).toHaveLength(1);
  });

  it('AI: Skor Minimal dan Kepentingan yang tertulis di DACUM terbawa; tidak tertulis atau di luar skala tetap kosong (RV-3.19)', async () => {
    // model kadang menulis angka sebagai teks; teks kosong atau berisi kata tetap berarti belum diisi, bukan 0
    const angka = [[2, 5], [0, 1], ['4', ' 5 '], [undefined, undefined], ['', 'tinggi'], [5, 0], [3.5, 9]];
    const ai = fakeAi({
      ...aiPackage, modules: [],
      competencies: angka.map(([requiredScore, importance], i) => ({ ...aiPackage.competencies[0], code: `AI-B${i + 1}`, name: `Kompetensi ${i + 1}`, requiredScore, importance })),
    });
    const out = await convertDacum({ buffer: await rawBuffer(), jobRole: 'X', ai, agentOn: true });
    expect(out.pkg.competencies.map((c) => [c.requiredScore, c.importance])).toEqual([[2, 5], [0, 1], [4, 5], [null, null], [null, null], [null, null], [null, null]]);
  });

  it('keluaran AI rusak -> galat, bukan paket setengah jadi', async () => {
    const ai = fakeAi({ jobRole: {}, competencies: 'bukan daftar' });
    await expect(convertDacum({ buffer: await rawBuffer(), jobRole: 'X', ai, agentOn: true })).rejects.toMatchObject({ code: 'AI_BAD_OUTPUT' });
  });

  it('teks lembar melewati batas -> 413 DACUM_TOO_LARGE tanpa memanggil AI', async () => {
    const ai = fakeAi(aiPackage);
    const big = await xlsx({ Besar: Array.from({ length: 80 }, (_, i) => [`baris ${i}`, 'x'.repeat(2000)]) });
    await expect(convertDacum({ buffer: big, jobRole: 'X', ai, agentOn: true })).rejects.toMatchObject({ status: 413, code: 'DACUM_TOO_LARGE' });
    expect(ai.calls).toHaveLength(0);
    expect(MAX_TEXT).toBe(150000);
  });

  it('sheetsText membuang lembar kosong', () => {
    expect(sheetsText([{ name: 'A', grid: [] }, { name: 'B', grid: [{ n: 1, vals: ['x', null, 'y'] }] }])).toBe('## B\nx\ty');
  });

  it('stub tidak punya AI: galat AI_UNAVAILABLE', async () => {
    await expect(createStubProvider().convertDacum({ sheetsText: 'x', jobRole: 'X' })).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
  });
});

describe('Bedrock convertDacum', () => {
  const cfg = { provider: 'bedrock', region: 'ap-southeast-1', modelId: 'anthropic.model-uji', timeoutMs: 5000 };
  const reply = (text, stopReason = 'end_turn') => ({ output: { message: { content: [{ text }] } }, stopReason, usage: { inputTokens: 1000, outputTokens: 500 }, metrics: { latencyMs: 100 } });

  it('mengirim operasi convert_dacum dengan batas 32000 token dan mengurai JSON paket', async () => {
    const sent = [];
    const client = { async send(cmd) { sent.push(cmd); return reply(`\`\`\`json\n${JSON.stringify(aiPackage)}\n\`\`\``); } };
    const out = await createBedrockProvider(cfg, { client }).convertDacum({ sheetsText: '## Lembar\nisi', jobRole: 'Engineer' });
    expect(MAX_TOKENS.convert_dacum).toBe(32000);
    expect(sent[0].input.inferenceConfig.maxTokens).toBe(32000);
    expect(sent[0].input.messages[0].content[0].text).toContain('## Lembar');
    // RV-3.19: nama kunci dan skala di prompt harus sama dengan yang dibaca parseDacumPackage
    expect(sent[0].input.system[0].text).toMatch(/requiredScore \(.*0-4\) dan importance \(.*1-5.*\).*null/);
    expect(out.package.competencies[0].code).toBe('AI-B1');
    expect(out.usage).toEqual([expect.objectContaining({ operation: 'convert_dacum', inputTokens: 1000, outputTokens: 500 })]);
  });

  it('terpotong max_tokens: tidak dicoba ulang, galat membawa pemakaian token', async () => {
    let calls = 0;
    const client = { async send() { calls += 1; return reply('{"jobRole":', 'max_tokens'); } };
    const err = await createBedrockProvider(cfg, { client }).convertDacum({ sheetsText: 'x', jobRole: 'E' }).catch((e) => e);
    expect(calls).toBe(1);
    expect(err).toMatchObject({ code: 'DACUM_TOO_LARGE' });
    expect(err.usage).toHaveLength(1);
  });
});

describe('tugas Ubah DACUM di memori', () => {
  const clock = () => { let t = 0; return { now: () => t, add: (ms) => { t += ms; } }; };

  it('selesai -> status done dengan hasil; hanya pemiliknya yang bisa membaca', async () => {
    const jobs = createJobs({ now: clock().now });
    const id = jobs.start({ tenantId: 't1', userId: 'u1' }, async () => ({ batchId: 'b1', method: 'eta' }));
    await jobs.settled(id);
    expect(jobs.get({ tenantId: 't1', userId: 'u1' }, id)).toEqual({ status: 'done', method: 'eta', batchId: 'b1' });
    expect(jobs.get({ tenantId: 't1', userId: 'u2' }, id)).toBeNull();
    expect(jobs.get({ tenantId: 't2', userId: 'u1' }, id)).toBeNull();
  });

  it('gagal -> status failed dengan pesan galat', async () => {
    const jobs = createJobs({ now: clock().now });
    const id = jobs.start({ tenantId: 't1', userId: 'u1' }, async () => { throw new HttpError(422, 'DACUM_UNRECOGNIZED', 'Format DACUM tidak dikenali'); });
    await jobs.settled(id);
    expect(jobs.get({ tenantId: 't1', userId: 'u1' }, id)).toEqual({ status: 'failed', method: null, error: 'Format DACUM tidak dikenali' });
  });

  it('galat tak terduga tidak dibocorkan: pesan umum, galat asli dicatat ke log', async () => {
    const jobs = createJobs({ now: clock().now });
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const id = jobs.start({ tenantId: 't1', userId: 'u1' }, async () => { throw new Error('relation "x" does not exist'); });
    await jobs.settled(id);
    expect(jobs.get({ tenantId: 't1', userId: 'u1' }, id).error).toBe('Gagal mengubah DACUM. Coba lagi atau hubungi ETA.');
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it('pencatatan biaya AI gagal tidak membuang hasil AI', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const out = await convertDacum({ buffer: await rawBuffer(), jobRole: 'X', ai: fakeAi(aiPackage), agentOn: true, onUsage: async () => { throw new Error('CHECK'); } });
    expect(out.method).toBe('ai');
    log.mockRestore();
  });

  it('satu tugas berjalan per tenant dan dua di seluruh proses -> 409 CONVERT_BUSY', () => {
    const jobs = createJobs({ now: clock().now });
    const forever = () => new Promise(() => {});
    jobs.start({ tenantId: 't1', userId: 'u1' }, forever);
    expect(() => jobs.start({ tenantId: 't1', userId: 'u2' }, forever)).toThrow(expect.objectContaining({ status: 409, code: 'CONVERT_BUSY' }));
    jobs.start({ tenantId: 't2', userId: 'u1' }, forever);
    expect(() => jobs.start({ tenantId: 't3', userId: 'u1' }, forever)).toThrow(expect.objectContaining({ code: 'CONVERT_BUSY' }));
  });

  it('kedaluwarsa 30 menit setelah dibuat', async () => {
    const c = clock();
    const jobs = createJobs({ now: c.now });
    const id = jobs.start({ tenantId: 't1', userId: 'u1' }, async () => ({ batchId: 'b1', method: 'ai' }));
    await jobs.settled(id);
    c.add(30 * 60 * 1000 + 1);
    expect(jobs.get({ tenantId: 't1', userId: 'u1' }, id)).toBeNull();
  });
});

describe('temuan code review (PK-U3): jalur AI', () => {
  const { sheetsText } = require('../../src/modules/dacum/convert');
  it('teks untuk AI hanya memuat sel berisi', () => {
    const t = sheetsText([{ name: 'A', grid: [{ n: 1, vals: ['x', null, '', 'y', null] }, { n: 2, vals: [null, ''] }] }]);
    expect(t).toBe('## A\nx\ty');
  });
  it('AI tanpa jenjang -> Junior/Senior/Lead bawaan (spek 4)', async () => {
    const ai = fakeAi({ ...aiPackage, levels: [] });
    const out = await convertDacum({ buffer: await rawBuffer(), jobRole: 'X', ai, agentOn: true });
    expect(out.pkg.levels.map((l) => [l.name, l.programTier])).toEqual([['Junior', 'basic'], ['Senior', 'intermediate'], ['Lead', 'advanced']]);
  });
});
