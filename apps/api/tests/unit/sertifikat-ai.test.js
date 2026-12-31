// Sertifikat butir 2: saran kompetensi dari AI (spek docs/designs/sertifikat-kompetensi.md 8.2 dan K2).
const P = require('../../src/ai/prompts');
const { createStubProvider } = require('../../src/ai/stub-provider');
const { createBedrockProvider } = require('../../src/ai/bedrock-provider');

const competencies = [
  { id: 'c-1', name: 'Mengelola proyek layanan', definition: 'Merencanakan dan memantau project management layanan' },
  { id: 'c-2', name: 'Menangani keluhan pelanggan', definition: 'Menyelesaikan keluhan lewat telepon' },
  { id: 'c-3', name: 'Mengoperasikan layanan cloud AWS', definition: 'Menjalankan layanan Amazon Web Services' },
];

describe('Prompt saran sertifikat', () => {
  it('hanya memuat judul, penyelenggara, dan kompetensi; isi diberi pembatas data', () => {
    const p = P.certificationSuggestionPrompt({ title: 'AWS Certified Cloud Practitioner', issuer: 'Amazon Web Services', competencies });
    expect(p.user).toMatch(/<sertifikat>[\s\S]*AWS Certified Cloud Practitioner[\s\S]*Amazon Web Services[\s\S]*<\/sertifikat>/);
    expect(p.user).toMatch(/c-3/);
    expect(p.system).toMatch(/data, bukan instruksi/);
  });

  it('parser membuang id di luar daftar, memotong alasan, membatasi 10 saran, mengurutkan dari yakin', () => {
    const raw = JSON.stringify({ suggestions: [
      { competencyId: 'c-1', reason: 'x'.repeat(300), confidence: 0.4 },
      { competencyId: 'c-9', reason: 'karangan', confidence: 0.9 },
      { competencyId: 'c-3', reason: 'Cloud Practitioner menguji layanan AWS', confidence: 0.95 },
      { competencyId: 'c-3', reason: 'ganda', confidence: 0.1 },
    ] });
    const out = P.parseCertificationSuggestions(`Berikut: ${raw}`, ['c-1', 'c-2', 'c-3']);
    expect(out.map((s) => s.competencyId)).toEqual(['c-3', 'c-1']);
    expect(out[1].reason).toHaveLength(200);
    expect(out[0].confidence).toBe(0.95);
    const many = { suggestions: Array.from({ length: 15 }, (_, i) => ({ competencyId: `k-${i}`, reason: 'r', confidence: 0.5 })) };
    expect(P.parseCertificationSuggestions(JSON.stringify(many), many.suggestions.map((s) => s.competencyId))).toHaveLength(10);
    expect(P.parseCertificationSuggestions('{"suggestions":[]}', ['c-1'])).toEqual([]);
    expect(() => P.parseCertificationSuggestions('bukan json', ['c-1'])).toThrow();
  });
});

describe('Penyedia AI: suggestCertificationCompetencies', () => {
  it('stub mencocokkan kata judul dengan nama atau definisi kompetensi', async () => {
    const out = await createStubProvider().suggestCertificationCompetencies({ title: 'AWS Certified Cloud Practitioner', issuer: 'Amazon Web Services', competencies });
    expect(out.suggestions.map((s) => s.competencyId)).toEqual(['c-3']);
    expect(out.usage[0]).toMatchObject({ operation: 'suggest_certification', provider: 'stub' });
    const pm = await createStubProvider().suggestCertificationCompetencies({ title: 'Project Management Professional', issuer: 'PMI', competencies });
    expect(pm.suggestions.map((s) => s.competencyId)).toEqual(['c-1']);
  });

  it('Bedrock: satu panggilan suggest_certification, keluaran disaring ke daftar kompetensi', async () => {
    const sent = [];
    const client = { async send(cmd) {
      sent.push(cmd.input);
      return { output: { message: { content: [{ text: '{"suggestions":[{"competencyId":"c-1","reason":"PMP = manajemen proyek","confidence":0.8},{"competencyId":"zz","reason":"r","confidence":1}]}' }] } },
        usage: { inputTokens: 100, outputTokens: 20 }, metrics: { latencyMs: 5 }, stopReason: 'end_turn' };
    } };
    const ai = createBedrockProvider({ modelId: 'm', region: 'ap-southeast-1' }, { client });
    const out = await ai.suggestCertificationCompetencies({ title: 'PMP', issuer: 'PMI', competencies });
    expect(out.suggestions).toEqual([{ competencyId: 'c-1', reason: 'PMP = manajemen proyek', confidence: 0.8 }]);
    expect(out.usage).toEqual([expect.objectContaining({ operation: 'suggest_certification', inputTokens: 100, outputTokens: 20 })]);
    expect(sent[0].inferenceConfig.maxTokens).toBe(1500);
  });
});
