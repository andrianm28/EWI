// DN-1 (spek docs/designs/dn1-wawancara-ai-dna.md §5): kontrak AI wawancara Developmental Needs.
const P = require('../../src/ai/prompts');
const { createStubProvider } = require('../../src/ai/stub-provider');
const { MAX_TOKENS } = require('../../src/ai/bedrock-provider');

const comps = [
  { id: 'c-1', code: 'SD-01', name: 'Analisis log', programTier: 'basic', requiredScore: 2 },
  { id: 'c-2', code: 'SD-02', name: 'Penanganan insiden', programTier: 'intermediate', requiredScore: 3 },
];
const turnsFor = (tier, answers) => P.DNA_THEMES[tier].flatMap((theme, i) => [
  { role: 'ai', theme, text: `Pertanyaan ${theme}` },
  { role: 'participant', theme, text: answers[i] || 'jawaban' },
]);

describe('DN-1 tema dan pertanyaan', () => {
  test('empat tema per tier, tanpa tema job function', () => {
    expect(P.DNA_THEMES.leader).toEqual(['competencies', 'levels', 'targets', 'priorities']);
    expect(P.DNA_THEMES.employee).toEqual(['basic', 'intermediate', 'advanced', 'support']);
  });

  test('parseDnaQuestion memotong pilihan menjadi tiga', () => {
    const q = P.parseDnaQuestion('{"text":"Apa kompetensi yang kurang?","options":["a","b","c","d"]}');
    expect(q).toEqual({ text: 'Apa kompetensi yang kurang?', options: ['a', 'b', 'c'] });
    expect(() => P.parseDnaQuestion('{"text":""}')).toThrow();
  });

  test('prompt pertanyaan memuat jabatan dan kompetensi, tanpa data orang', () => {
    const p = P.dnaQuestionPrompt({ tier: 'leader', theme: 'levels', position: 2, jobRole: { name: 'Service Desk L1' }, competencies: comps, turns: [] });
    expect(p.system).toContain('Service Desk L1');
    expect(p.system).toContain('Analisis log');
    expect(p.system).toContain('pertanyaan 2 dari 4');
  });

  test('pertanyaan bawaan ada untuk setiap tema', () => {
    for (const tier of ['leader', 'employee']) {
      for (const theme of P.DNA_THEMES[tier]) expect(P.dnaDefaultQuestion(tier, theme, { name: 'Jabatan X' }).text).toBeTruthy();
    }
  });
});

describe('DN-1 parseDnaSummary', () => {
  const leaderPrompt = () => P.dnaSummaryPrompt({ tier: 'leader', turns: turnsFor('leader', []), competencies: comps });

  test('tier leader: usulan disaring sesuai aturan §5', () => {
    const p = leaderPrompt();
    const raw = JSON.stringify({
      themes: [{ theme: 'competencies', summary: 'Kurang troubleshooting jaringan.' }, { theme: 'levels', summary: 'Insiden harus basic.' }],
      proposals: [
        { kind: 'add', name: 'Troubleshooting jaringan', programTier: 'basic', requiredScore: 2, reason: 'Sering dibutuhkan.' },
        { kind: 'add', name: 'analisis LOG', reason: 'sudah ada' }, // nama sudah ada di kamus
        { kind: 'change', kompetensi: 'K2', programTier: 'basic', reason: 'Dipakai sejak hari pertama.' },
        { kind: 'change', kompetensi: 'K1', programTier: 'basic', requiredScore: 2, reason: 'sama dengan kamus' }, // tanpa perubahan
        { kind: 'change', kompetensi: 'K9', programTier: 'advanced' }, // di luar potret
        { kind: 'retire', kompetensi: 'K1', reason: 'Diganti alat otomatis.' },
        { kind: 'change', kompetensi: 'K2', programTier: 'expert', requiredScore: 7 }, // nilai tidak sah dibuang -> tanpa perubahan
        { kind: 'hapus', kompetensi: 'K1' },
      ],
    });
    const out = P.parseDnaSummary(raw, { tier: 'leader', turns: turnsFor('leader', []), codes: p.codes });
    expect(out.themes.map((t) => t.theme)).toEqual(P.DNA_THEMES.leader);
    expect(out.themes[0]).toEqual({ theme: 'competencies', question: 'Pertanyaan competencies', answer: 'Kurang troubleshooting jaringan.' });
    expect(out.proposals).toEqual([
      { kind: 'add', competencyId: null, name: 'Troubleshooting jaringan', programTier: 'basic', requiredScore: 2, reason: 'Sering dibutuhkan.' },
      { kind: 'change', competencyId: 'c-2', name: null, programTier: 'basic', requiredScore: null, reason: 'Dipakai sejak hari pertama.' },
      { kind: 'retire', competencyId: 'c-1', name: null, programTier: null, requiredScore: null, reason: 'Diganti alat otomatis.' },
    ]);
  });

  test('tier employee tidak punya usulan', () => {
    const p = P.dnaSummaryPrompt({ tier: 'employee', turns: turnsFor('employee', []), competencies: comps });
    const out = P.parseDnaSummary('{"themes":[{"theme":"basic","summary":"Sudah biasa membaca log."}],"proposals":[{"kind":"add","name":"X"}]}',
      { tier: 'employee', turns: turnsFor('employee', []), codes: p.codes });
    expect(out.proposals).toBeUndefined();
    expect(out.themes[0].answer).toBe('Sudah biasa membaca log.');
  });

  test('ringkasan kosong ditolak', () => {
    const p = leaderPrompt();
    expect(() => P.parseDnaSummary('{"themes":[]}', { tier: 'leader', turns: [], codes: p.codes })).toThrow();
  });
});

describe('DN-1 penyedia tiruan dan batas token', () => {
  const stub = createStubProvider();

  test('dnaQuestion stub memakai pertanyaan bawaan', async () => {
    const r = await stub.dnaQuestion({ tier: 'employee', theme: 'basic', position: 1, jobRole: { name: 'Service Desk L1' }, competencies: comps, turns: [] });
    expect(r.question.text).toBe(P.dnaDefaultQuestion('employee', 'basic', { name: 'Service Desk L1' }).text);
    expect(r.usage[0].operation).toBe('dna_question');
  });

  test('summarizeDna stub tier leader: change untuk kompetensi yang disebut dan add dari "tambah"', async () => {
    const turns = turnsFor('leader', ['Analisis log perlu target lebih tinggi. Tambah Troubleshooting jaringan.', 'b', 'c', 'd']);
    const r = await stub.summarizeDna({ tier: 'leader', turns, competencies: comps });
    expect(r.usage[0].operation).toBe('summarize_dna');
    expect(r.themes).toHaveLength(4);
    expect(r.proposals).toEqual([
      expect.objectContaining({ kind: 'change', competencyId: 'c-1', requiredScore: 3 }),
      expect.objectContaining({ kind: 'add', competencyId: null, name: 'Troubleshooting jaringan' }),
    ]);
  });

  test('summarizeDna stub tier employee tanpa usulan', async () => {
    const r = await stub.summarizeDna({ tier: 'employee', turns: turnsFor('employee', []), competencies: comps });
    expect(r.proposals).toBeUndefined();
  });

  test('MAX_TOKENS punya entri untuk operasi baru', () => {
    expect(MAX_TOKENS.dna_question).toBe(1500);
    expect(MAX_TOKENS.summarize_dna).toBe(3000);
  });
});
