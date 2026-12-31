'use strict';
// UAT 11 (MoM 23 Des): kesimpulan konkret, rujukan ke model kompetensi, alasan keyakinan, dan batas keyakinan.
// Spek: docs/designs/uat11-kesimpulan-rujukan-keyakinan.md
const P = require('../../src/ai/prompts');
const { createBedrockProvider, MAX_TOKENS } = require('../../src/ai/bedrock-provider');
const { createStubProvider } = require('../../src/ai/stub-provider');
const { normalize, merge, DEFAULTS } = require('../../src/core/settings');
const { withBasis } = require('../../src/modules/tna/finding-basis');

const competencies = [
  { id: 'c-1', name: 'Komunikasi pelanggan', definition: null, indicators: ['Menjelaskan status tiket'] },
  { id: 'c-2', name: 'Root Cause Analysis', definition: 'Menemukan akar masalah insiden', indicators: ['Memakai metode Five Whys', 'Menulis laporan pasca-insiden'] },
];
const transcript = [{ speaker: 'ai', text: 'Bagaimana Anda menganalisis insiden?' }, { speaker: 'human', text: 'Saya jarang pakai Five Whys.' }];
const focus = { kind: 'competency', label: 'Root Cause Analysis', competencyId: 'c-2' };

describe('UAT11 prompt analisis dengan dasar temuan', () => {
  it('tanpa opsi basis: prompt sama persis dengan RV-1.5', () => {
    const a = P.analyzeTnaPrompt({ transcript, triggers: [], competencies, focus });
    const b = P.analyzeTnaPrompt({ transcript, triggers: [], competencies, focus, basis: false });
    expect(b.system).toBe(a.system);
    expect(a.system).not.toMatch(/kesimpulan|alasan_keyakinan|K2\.1/);
  });

  it('dengan opsi basis: indikator bernomor dan tiga isian diminta', () => {
    const { system } = P.analyzeTnaPrompt({ transcript, triggers: [], competencies, focus, basis: true });
    expect(system).toContain('K2.1: Memakai metode Five Whys');
    expect(system).toContain('K2.2: Menulis laporan pasca-insiden');
    expect(system).toMatch(/"kesimpulan"/);
    expect(system).toMatch(/"rujukan"/);
    expect(system).toMatch(/"alasan_keyakinan"/);
    expect(system).toMatch(/Jangan menyebut SOP atau praktik terbaik yang tidak ada di daftar kompetensi/);
  });

  it('versi prompt basis berbeda dan stabil', () => {
    expect(P.ANALYZE_TNA_BASIS_PROMPT_VERSION).toMatch(/^tna-[0-9a-f]{12}$/);
    expect(P.ANALYZE_TNA_BASIS_PROMPT_VERSION).not.toBe(P.ANALYZE_TNA_PROMPT_VERSION);
    expect(P.analyzeTnaPromptVersion(P.analyzeTnaPrompt, { basis: true })).toBe(P.ANALYZE_TNA_BASIS_PROMPT_VERSION);
  });
});

describe('UAT11 pengurai: rujukan dipetakan ke salinan kamus', () => {
  const c = P.analyzeTnaPrompt({ transcript, triggers: [], competencies, focus, basis: true }).codes;
  const parse = (finding) => P.parseTnaFindings(JSON.stringify({ findings: [{ category: 'training', title: 'Belum memakai Five Whys', detail: 'd', kompetensi: 'K2', confidence: 0.6, ...finding }] }), c);

  it('kode sah menjadi salinan kamus; kode karangan dibuang; paling banyak tiga', () => {
    const [f] = parse({ rujukan: ['K2.1', 'k2', 'K9', 'K2.7', 'SOP-1', 'K1.1', 'K1'], kesimpulan: 'Perlu pelatihan metode Five Whys', alasan_keyakinan: 'Disebut sekali tanpa contoh.' });
    expect(f.references).toEqual([
      { competencyId: 'c-2', name: 'Root Cause Analysis', indicator: 'Memakai metode Five Whys' },
      { competencyId: 'c-2', name: 'Root Cause Analysis', indicator: null },
      { competencyId: 'c-1', name: 'Komunikasi pelanggan', indicator: 'Menjelaskan status tiket' },
    ]);
    expect(f.conclusion).toBe('Perlu pelatihan metode Five Whys');
    expect(f.confidenceReason).toBe('Disebut sekali tanpa contoh.');
  });

  it('isian dipotong dan rujukan duplikat dibuang', () => {
    const [f] = parse({ rujukan: ['K2.1', 'K2.1'], kesimpulan: 'x'.repeat(500), alasan_keyakinan: 'y'.repeat(500) });
    expect(f.references).toHaveLength(1);
    expect(f.conclusion).toHaveLength(200);
    expect(f.confidenceReason).toHaveLength(160);
  });

  it('tanpa isian basis: bentuk lama (tanpa kunci baru)', () => {
    const [f] = parse({});
    expect(f).not.toHaveProperty('references');
    expect(f).not.toHaveProperty('conclusion');
  });
});

describe('UAT11 adapter Bedrock dan stub', () => {
  const reply = (text) => ({ output: { message: { content: [{ text }] } }, usage: { inputTokens: 1, outputTokens: 1 }, metrics: { latencyMs: 1 } });
  const cfg = { provider: 'bedrock', region: 'ap-southeast-1', modelId: 'model-uji', timeoutMs: 5000 };

  it('basis diteruskan ke prompt dan versi prompt di catatan mengikuti opsi', async () => {
    const sent = [];
    const client = { async send(cmd) { sent.push(cmd); return reply('{"findings":[]}'); } };
    const ai = createBedrockProvider(cfg, { client });
    const on = await ai.analyzeTna({ transcript, triggers: [], competencies, focus, basis: true });
    const off = await ai.analyzeTna({ transcript, triggers: [], competencies, focus });
    expect(sent[0].input.system[0].text).toContain('K2.1');
    expect(sent[1].input.system[0].text).not.toContain('K2.1');
    expect(on.meta.promptVersion).toBe(P.ANALYZE_TNA_BASIS_PROMPT_VERSION);
    expect(off.meta.promptVersion).toBe(P.ANALYZE_TNA_PROMPT_VERSION);
  });

  it('batas keluaran analisis cukup untuk isian tambahan', () => {
    expect(MAX_TOKENS.analyze_tna).toBeGreaterThanOrEqual(4500);
  });

  it('stub mengisi dasar temuan hanya bila diminta', async () => {
    const stub = createStubProvider();
    const human = [{ speaker: 'human', text: 'Saya belum paham cara root cause analysis dan tools tiket lambat.' }];
    const on = await stub.analyzeTna({ transcript: human, triggers: [], competencies, focus, basis: true });
    const off = await stub.analyzeTna({ transcript: human, triggers: [], competencies, focus });
    const training = on.findings.find((f) => f.category === 'training');
    expect(training.conclusion).toMatch(/Root Cause Analysis/);
    expect(training.references).toEqual([{ competencyId: 'c-2', name: 'Root Cause Analysis', indicator: null }]);
    expect(off.findings.every((f) => !('conclusion' in f))).toBe(true);
  });
});

describe('UAT11 setting batas keyakinan', () => {
  const conf = (tna) => normalize(merge(DEFAULTS, { tna }));
  it('bawaan 0.8; 0 sampai 1 diterima; selain itu bawaan', () => {
    expect(conf({}).tna.confidenceMin).toBe(0.8);
    expect(conf({ confidenceMin: 0 }).tna.confidenceMin).toBe(0);
    expect(conf({ confidenceMin: 0.65 }).tna.confidenceMin).toBe(0.65);
    for (const bad of [1.5, -0.1, '0.8', null]) expect(conf({ confidenceMin: bad }).tna.confidenceMin).toBe(0.8);
  });
});

describe('UAT11 withBasis: bentuk dasar temuan untuk layar', () => {
  const row = { category: 'training', confidence: 0.3, scoringAgreement: false, conclusion: 'Perlu pelatihan Five Whys', confidenceReason: 'Disebut sekali.', references: [] };
  it('flag mati: isian dasar dibuang', () => {
    const out = withBasis({ ...row }, { enabled: false, confidenceMin: 0.8 });
    for (const k of ['conclusion', 'confidenceReason', 'references', 'basis', 'belowConfidenceMin']) expect(out).not.toHaveProperty(k);
  });
  it('flag menyala: dasar, kalimat gabungan, tanpa dasar (training), dan batas', () => {
    const out = withBasis({ ...row }, { enabled: true, confidenceMin: 0.8 });
    expect(out.basis).toEqual({
      conclusion: 'Perlu pelatihan Five Whys', references: [], noModelBasis: true,
      confidenceReason: 'Disebut sekali.', combinedNote: 'Dua penilaian AI berbeda, jadi keyakinan dibagi dua.',
    });
    expect(out.belowConfidenceMin).toBe(true);
    expect(out.confidenceMin).toBe(0.8);
    for (const k of ['conclusion', 'confidenceReason', 'references']) expect(out).not.toHaveProperty(k);
  });
  it('non-training tanpa rujukan tidak diberi tanda tanpa dasar; batas 0 mematikan tanda', () => {
    const out = withBasis({ ...row, category: 'non_training', scoringAgreement: true }, { enabled: true, confidenceMin: 0 });
    expect(out.basis.noModelBasis).toBe(false);
    expect(out.basis.combinedNote).toBeNull();
    expect(out.belowConfidenceMin).toBe(false);
  });
  it('tanpa alasan (layar per gap) dan tanpa angka keyakinan', () => {
    const out = withBasis({ ...row, confidence: null }, { enabled: true, confidenceMin: 0.8, withReason: false });
    expect(out.basis.confidenceReason).toBeNull();
    expect(out.belowConfidenceMin).toBe(true);
  });
});
