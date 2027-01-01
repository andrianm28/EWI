'use strict';
// RV-1.5 (AI-2, C-13, LK-15): penganalisis TNA menerima topik sesi gap, dan tiap analisis mencatat model,
// versi prompt, dan temperatur. Test kontrak pada penyusun prompt dan adapter Bedrock, bukan pada AI tiruan.
const P = require('../../src/ai/prompts');
const { createBedrockProvider } = require('../../src/ai/bedrock-provider');
const { createStubProvider } = require('../../src/ai/stub-provider');

const reply = (text) => ({ output: { message: { content: [{ text }] } }, usage: { inputTokens: 10, outputTokens: 5 }, metrics: { latencyMs: 1 } });
const cfg = { provider: 'bedrock', region: 'ap-southeast-1', modelId: 'global.anthropic.model-uji', timeoutMs: 5000 };
const competencies = [
  { id: 'c-1', name: 'Komunikasi pelanggan', definition: null, indicators: [] },
  { id: 'c-2', name: 'Analisis insiden', definition: null, indicators: [] },
];
const transcript = [{ speaker: 'ai', text: 'Apa yang sulit?' }, { speaker: 'human', text: 'Saya belum paham cara menganalisis insiden.' }];
const trigger = { id: 'r-1', metricType: 'sla', name: 'Respons tiket', target: 85, actual: 70, period: '2026-11', direction: 'higher' };
const NO_TARGET = 'Tidak ada target yang meleset';

describe('RV-1.5 analyzeTnaPrompt menerima topik sesi', () => {
  it('topik kompetensi tanpa target: topik dan kode K-nya disebut, kalimat "tidak ada target" tidak', () => {
    const { system } = P.analyzeTnaPrompt({ transcript, triggers: [], competencies, focus: { kind: 'competency', label: 'Analisis insiden', competencyId: 'c-2' } });
    expect(system).toContain('gap kompetensi "Analisis insiden"');
    expect(system).toMatch(/K2/);
    expect(system).toMatch(/Kode kompetensi topik ini: K2/);
    expect(system).not.toContain(NO_TARGET);
    expect(system.match(/Topik wawancara/g)).toHaveLength(1);
  });

  it('PR92-1: kalimat topik kompetensi tidak mengklaim skor karyawan di bawah target (pilihan "Semua karyawan di jabatan")', () => {
    const focus = { kind: 'competency', label: 'Analisis insiden', competencyId: 'c-2' };
    const { system } = P.analyzeTnaPrompt({ transcript, triggers: [], competencies, focus });
    expect(system).not.toMatch(/di bawah target jabatan/);
    expect(system).toContain('skor karyawan ini sendiri bisa saja sudah memenuhi target atau belum dinilai');
    const interviewer = P.interviewSystemPrompt({ submodule: 'tna', askedCount: 0, maxQuestions: 5, context: { competencies, triggers: [], focus } });
    expect(interviewer).not.toMatch(/di bawah target jabatan/);
  });

  it('kompetensi dicocokkan lewat ID walau namanya sudah berubah sejak penugasan', () => {
    const { system } = P.analyzeTnaPrompt({ transcript, triggers: [], competencies, focus: { kind: 'competency', label: 'Analisa insiden (lama)', competencyId: 'c-2' } });
    expect(system).toMatch(/Kode kompetensi topik ini: K2/);
  });

  it('tanpa ID, kompetensi dicocokkan lewat nama tanpa beda huruf besar kecil', () => {
    const { system } = P.analyzeTnaPrompt({ transcript, triggers: [], competencies, focus: { kind: 'competency', label: 'komunikasi PELANGGAN' } });
    expect(system).toMatch(/Kode kompetensi topik ini: K1/);
  });

  it('topik kompetensi yang tidak ada di kamus: topik tetap disebut, tanpa kode K', () => {
    const { system } = P.analyzeTnaPrompt({ transcript, triggers: [], competencies, focus: { kind: 'competency', label: 'Negosiasi' } });
    expect(system).toContain('gap kompetensi "Negosiasi"');
    expect(system).not.toMatch(/Kode kompetensi topik ini/);
    expect(system).not.toContain(NO_TARGET);
  });

  it('topik OKR tanpa target: kalimat target tim', () => {
    const { system } = P.analyzeTnaPrompt({ transcript, triggers: [], competencies, focus: { kind: 'okr', label: 'Respons tiket' } });
    expect(system).toContain('target kerja "Respons tiket" yang meleset di tim karyawan ini');
    expect(system).not.toContain(NO_TARGET);
  });

  it('ada target meleset: blok target tetap, topik diabaikan', () => {
    const withFocus = P.analyzeTnaPrompt({ transcript, triggers: [trigger], competencies, focus: { kind: 'competency', label: 'Analisis insiden', competencyId: 'c-2' } });
    const without = P.analyzeTnaPrompt({ transcript, triggers: [trigger], competencies });
    expect(withFocus.system).toBe(without.system);
    expect(without.system).toContain('Target karyawan yang belum tercapai:');
    expect(without.system).toContain('"Respons tiket" periode 2026-11: target 85, realisasi 70');
  });

  it('sesi ukur dampak di luar cakupan: kalimat lama tetap', () => {
    const { system } = P.analyzeTnaPrompt({ transcript, triggers: [], competencies, focus: { kind: 'competency', label: 'Analisis insiden', impact: true } });
    expect(system).toContain(NO_TARGET);
  });

  it('prompt pewawancara tidak berubah karena competencyId', () => {
    const base = { submodule: 'tna', askedCount: 0, maxQuestions: 5 };
    const a = P.interviewSystemPrompt({ ...base, context: { competencies, triggers: [], focus: { kind: 'competency', label: 'Analisis insiden' } } });
    const b = P.interviewSystemPrompt({ ...base, context: { competencies, triggers: [], focus: { kind: 'competency', label: 'Analisis insiden', competencyId: 'c-2' } } });
    expect(b).toBe(a);
    expect(b).not.toMatch(/Kode kompetensi topik ini/);
  });
});

describe('RV-1.5 versi prompt analisis', () => {
  it('format tna- + 12 heksadesimal dan stabil', () => {
    expect(P.ANALYZE_TNA_PROMPT_VERSION).toMatch(/^tna-[0-9a-f]{12}$/);
    expect(P.analyzeTnaPromptVersion()).toBe(P.ANALYZE_TNA_PROMPT_VERSION);
  });

  it.each([
    ['kamus kosong', '(Tidak ada kamus kompetensi untuk jabatan ini.)'],
    ['target arah makin besar tanpa satuan', 'target 80, realisasi 60.'],
  ])('PR92-4: kalimat untuk %s ikut dalam versi', (_name, text) => {
    const changed = P.analyzeTnaPromptVersion((args) => {
      const p = P.analyzeTnaPrompt(args);
      return { ...p, system: p.system.replace(text, `${text} (ubah)`) };
    });
    expect(changed).not.toBe(P.ANALYZE_TNA_PROMPT_VERSION);
  });

  it('berubah bila isi templat berubah', () => {
    const changed = P.analyzeTnaPromptVersion((args) => {
      const p = P.analyzeTnaPrompt(args);
      return { ...p, system: p.system.replace('Kode kompetensi topik ini', 'Kode kompetensi topik') };
    });
    expect(changed).not.toBe(P.ANALYZE_TNA_PROMPT_VERSION);
  });
});

describe('RV-1.5 adapter Bedrock analyzeTna', () => {
  const run = async (config = cfg) => {
    const sent = [];
    const client = { async send(cmd) { sent.push(cmd); return reply('{"findings":[{"category":"training","title":"Analisis insiden","detail":"Belum paham.","kompetensi":"K2","target":null,"confidence":0.7}]}'); } };
    const out = await createBedrockProvider(config, { client }).analyzeTna({
      transcript, triggers: [], competencies, focus: { kind: 'competency', label: 'Analisis insiden', competencyId: 'c-2' }, pass: 2,
    });
    return { out, sent };
  };

  it('topik diteruskan ke prompt yang dikirim, dan temuan terpetakan ke kompetensi topik', async () => {
    const { out, sent } = await run();
    const system = sent[0].input.system[0].text;
    expect(system).toContain('gap kompetensi "Analisis insiden"');
    expect(system).not.toContain(NO_TARGET);
    expect(out.findings[0].competencyId).toBe('c-2');
  });

  it('temperatur tidak dikirim, dan catatan model/versi/temperatur dikembalikan', async () => {
    const { out, sent } = await run();
    expect(sent[0].input.inferenceConfig).not.toHaveProperty('temperature');
    expect(out.meta).toEqual({ model: cfg.modelId, promptVersion: P.ANALYZE_TNA_PROMPT_VERSION, temperature: null, extraFields: null });
  });

  it('BEDROCK_EXTRA_FIELDS tercatat (sidik JSON) dan temperatur di dalamnya ikut dicatat', async () => {
    const { out, sent } = await run({ ...cfg, extraFields: { temperature: 0.3 } });
    expect(sent[0].input.additionalModelRequestFields).toEqual({ temperature: 0.3 });
    expect(out.meta.temperature).toBe(0.3);
    expect(out.meta.extraFields).toMatch(/^[0-9a-f]{12}$/);
  });
});

describe('RV-1.5 stub mengembalikan catatan dengan bentuk yang sama', () => {
  it('meta stub', async () => {
    const out = await createStubProvider().analyzeTna({ transcript, triggers: [], competencies, focus: null });
    expect(out.meta).toEqual({ model: 'stub', promptVersion: 'stub', temperature: null, extraFields: null });
  });
});
