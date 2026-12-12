// PK-U5: aturan murni alur Improvement Needs baru (saran, persetujuan, tindak lanjut pemilik).
// Spek: docs/designs/pk-u5-alur-improvement-needs.md
const { canOwnerTransition, isEvidenceUrl, todayWib, ruleSuggestion } = require('../../src/modules/ina/domain');
const { createSuggestionAi } = require('../../src/modules/ina/suggestion-ai');
const { parseImprovementSuggestion } = require('../../src/ai/prompts');

describe('PK-U5 transisi pemilik', () => {
  it('pemilik hanya maju: Baru -> Berjalan, Baru/Berjalan -> Selesai', () => {
    expect(canOwnerTransition('new', 'in_progress')).toBe(true);
    expect(canOwnerTransition('new', 'done')).toBe(true);
    expect(canOwnerTransition('in_progress', 'done')).toBe(true);
    expect(canOwnerTransition('in_progress', 'new')).toBe(false);
    expect(canOwnerTransition('new', 'rejected')).toBe(false);
    expect(canOwnerTransition('done', 'in_progress')).toBe(false);
    expect(canOwnerTransition('rejected', 'done')).toBe(false);
  });
});

describe('PK-U5 tautan bukti', () => {
  it.each([
    ['https://drive.google.com/file/d/abc/view', true],
    ['http://intranet.contoh.id/sop-baru', true],
    ['javascript:alert(1)', false],
    ['ftp://contoh.id/x', false],
    ['https://user:sandi@contoh.id/x', false],
    ['https://user@contoh.id/x', false],
    ['bukan url', false],
    ['', false],
    [null, false],
    [`https://contoh.id/${'a'.repeat(2000)}`, false],
  ])('%s -> %s', (url, ok) => expect(isEvidenceUrl(url)).toBe(ok));
});

describe('PK-U5 tanggal WIB', () => {
  it('pukul 18.00 UTC sudah tanggal berikutnya di WIB', () => {
    expect(todayWib(new Date('2026-12-11T18:00:00Z'))).toBe('2026-12-12');
    expect(todayWib(new Date('2026-12-11T16:59:59Z'))).toBe('2026-12-11');
  });
});

describe('PK-U5 saran aturan', () => {
  it('kategori dari kata kunci + teks tindakan bawaan', () => {
    const s = ruleSuggestion('SOP eskalasi insiden belum diperbarui');
    expect(s).toMatchObject({ category: 'sop', subLabel: null, source: 'aturan' });
    expect(s.action).toMatch(/SOP/);
    expect(s.reason).toBeTruthy();
  });
  it('tanpa kata kunci -> lainnya dengan sub-label, tidak pernah kosong (U-15)', () => {
    const s = ruleSuggestion('Beban kerja shift malam terlalu tinggi');
    expect(s.category).toBe('lainnya');
    expect(s.subLabel).toBe('Belum dikelompokkan');
    expect(s.action.length).toBeGreaterThan(10);
  });
});

describe('PK-U5 port saran AI', () => {
  const usage = [{ operation: 'suggest_improvement', provider: 'x', model: 'm', inputTokens: 1, outputTokens: 1, latencyMs: 1 }];
  it('tanpa penyedia -> aturan', async () => {
    const s = await createSuggestionAi(null).suggest({ title: 'Akses sistem tiket lambat', competencyName: null });
    expect(s).toMatchObject({ category: 'sistem', source: 'aturan' });
  });
  it('penyedia sukses -> sumber ai, teks dipotong', async () => {
    const ai = { name: 'bedrock', suggestImprovement: async () => ({ category: 'alat', subLabel: null, action: 'x'.repeat(500), reason: 'Alasan', usage }) };
    const s = await createSuggestionAi(ai).suggest({ title: 'Laptop sering mati', competencyName: 'Eskalasi' });
    expect(s).toMatchObject({ category: 'alat', subLabel: null, source: 'ai', usage });
    expect(s.action).toHaveLength(300);
  });
  it('penyedia gagal atau kategori asing -> aturan, usage tetap dibawa bila ada', async () => {
    const err = Object.assign(new Error('x'), { usage });
    const fail = { suggestImprovement: async () => { throw err; } };
    expect(await createSuggestionAi(fail).suggest({ title: 'SOP lama' })).toMatchObject({ category: 'sop', source: 'aturan', usage });
    const odd = { suggestImprovement: async () => ({ category: 'gaji', action: 'a', reason: 'b', usage }) };
    expect(await createSuggestionAi(odd).suggest({ title: 'SOP lama' })).toMatchObject({ category: 'sop', source: 'aturan' });
    const noSub = { suggestImprovement: async () => ({ category: 'lainnya', subLabel: '', action: 'Tindakan', reason: 'b', usage }) };
    expect(await createSuggestionAi(noSub).suggest({ title: 'SOP lama' })).toMatchObject({ source: 'aturan' });
  });
});

describe('PK-U5 parser saran', () => {
  it('JSON sah', () => {
    expect(parseImprovementSuggestion('{"category":"budaya","subLabel":null,"action":"Adakan sesi tim.","reason":"Masalah kerja sama."}'))
      .toEqual({ category: 'budaya', subLabel: null, action: 'Adakan sesi tim.', reason: 'Masalah kerja sama.' });
  });
  it('kategori asing, lainnya tanpa sub-label, tindakan kosong -> galat', () => {
    expect(() => parseImprovementSuggestion('{"category":"gaji","action":"a","reason":"b"}')).toThrow();
    expect(() => parseImprovementSuggestion('{"category":"lainnya","action":"a","reason":"b"}')).toThrow();
    expect(() => parseImprovementSuggestion('{"category":"sop","action":"","reason":"b"}')).toThrow();
  });
});
