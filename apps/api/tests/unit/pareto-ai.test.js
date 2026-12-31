// Kompetensi Pareto (spek docs/designs/pareto-wawancara-kompetensi.md §6.2): kontrak AI wawancara tier pareto.
// Satu pertanyaan terbuka per kompetensi, tanpa pilihan jawaban, tanpa target skor dan tanpa kompetensi lain.
const P = require('../../src/ai/prompts');
const { createStubProvider } = require('../../src/ai/stub-provider');

const competency = { name: 'Penanganan insiden', definition: 'Memulihkan layanan sesuai SLA.', indicators: ['Eskalasi tepat waktu'] };
const themes = [{ theme: 'p1', label: 'Fondasi layanan' }, { theme: 'p2', label: 'Penanganan insiden' }];
const turns = [
  { role: 'ai', theme: 'p1', text: 'Ceritakan Fondasi layanan.' },
  { role: 'participant', theme: 'p1', text: 'Saya membuka tiket dan mencatat keluhan.' },
  { role: 'ai', theme: 'p2', text: 'Ceritakan Penanganan insiden.' },
  { role: 'participant', theme: 'p2', text: 'Saya eskalasi ke L2 bila lewat 30 menit.' },
];

describe('wawancara Pareto: prompt pertanyaan', () => {
  const prompt = () => P.dnaQuestionPrompt({
    tier: 'pareto', theme: 'p2', position: 2, total: 2, jobRole: { name: 'Service Desk L1' }, competency, turns: turns.slice(0, 2),
  });

  test('memuat jabatan, kompetensi tema ini, definisi, indikator, dan urutan pertanyaan', () => {
    const { system } = prompt();
    expect(system).toContain('Service Desk L1');
    expect(system).toContain('Penanganan insiden');
    expect(system).toContain('Memulihkan layanan sesuai SLA.');
    expect(system).toContain('Eskalasi tepat waktu');
    expect(system).toContain('pertanyaan 2 dari 2');
  });

  test('meminta contoh nyata, tanpa pilihan jawaban dan tanpa target skor', () => {
    const { system } = prompt();
    expect(system).toMatch(/contoh nyata/i);
    expect(system).not.toMatch(/pilihan jawaban singkat/i);
    expect(system).not.toMatch(/target/i);
    expect(system).not.toContain('Fondasi layanan'); // kompetensi lain tidak ikut
  });
});

describe('wawancara Pareto: ringkasan', () => {
  test('tema diambil dari argumen, bukan DNA_THEMES', () => {
    const p = P.dnaSummaryPrompt({ tier: 'pareto', turns, competencies: [], themes });
    expect(p.system).toContain('p1 (Fondasi layanan)');
    const out = P.parseDnaSummary('{"themes":[{"theme":"p1","summary":"Mencatat keluhan di tiket."},{"theme":"p2","summary":"Eskalasi setelah 30 menit."}],"proposals":[{"kind":"add","name":"X"}]}',
      { tier: 'pareto', turns, codes: p.codes, themes });
    expect(out).toEqual({ themes: [
      { theme: 'p1', question: 'Ceritakan Fondasi layanan.', answer: 'Mencatat keluhan di tiket.' },
      { theme: 'p2', question: 'Ceritakan Penanganan insiden.', answer: 'Eskalasi setelah 30 menit.' },
    ] });
  });
});

describe('wawancara Pareto: penyedia tiruan', () => {
  const stub = createStubProvider();

  test('pertanyaan menyebut kompetensi tema, tanpa pilihan', async () => {
    const r = await stub.dnaQuestion({ tier: 'pareto', theme: 'p2', position: 2, total: 2, jobRole: { name: 'Service Desk L1' }, competency, turns: [] });
    expect(r.question.text).toContain('Penanganan insiden');
    expect(r.question.options).toEqual([]);
    expect(r.usage[0].operation).toBe('dna_question');
  });

  test('ringkasan per tema dari argumen', async () => {
    const r = await stub.summarizeDna({ tier: 'pareto', turns, competencies: [], themes });
    expect(r.themes.map((t) => [t.theme, t.answer])).toEqual([
      ['p1', 'Saya membuka tiket dan mencatat keluhan.'], ['p2', 'Saya eskalasi ke L2 bila lewat 30 menit.'],
    ]);
    expect(r.proposals).toBeUndefined();
  });
});
