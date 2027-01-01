// B6 Wawancara akar masalah: langkah ringkasan (docs/designs/b6-wawancara-akar-masalah.md).
const {
  MAX_RESTARTS, stepOf, summaryStateOf, questionLimit, publicSummary, sessionView, listView, parseConfirmation,
} = require('../../src/modules/interviews/summary');
const { aiContext } = require('../../src/modules/interviews/ai-calls');
const P = require('../../src/ai/prompts');
const { createStubProvider } = require('../../src/ai/stub-provider');

const now = new Date('2026-11-20T00:00:00Z');
const future = '2026-11-25T00:00:00Z';
const past = '2026-11-19T00:00:00Z';

describe('langkah dan status ringkasan', () => {
  it('stepOf mengikuti status sesi, undangan, dan ringkasan', () => {
    expect(stepOf({ status: 'scheduled', inviteExpiresAt: future }, now)).toBe('consent');
    expect(stepOf({ status: 'scheduled', inviteExpiresAt: past }, now)).toBe('expired');
    expect(stepOf({ status: 'in_progress' }, now)).toBe('chat');
    expect(stepOf({ status: 'in_progress', summaryAt: past }, now)).toBe('summary');
    expect(stepOf({ status: 'completed', summaryAt: past }, now)).toBe('done');
    expect(stepOf({ status: 'abandoned' }, now)).toBe('closed');
  });

  it('summaryStateOf membedakan sesuai, tidak sesuai, tidak diperiksa, menunggu, dan tidak berlaku', () => {
    expect(summaryStateOf({ status: 'completed', summaryAt: past, summaryConfirmedAt: past, summaryDisputed: false })).toBe('confirmed');
    expect(summaryStateOf({ status: 'completed', summaryAt: past, summaryConfirmedAt: past, summaryDisputed: true })).toBe('disputed');
    expect(summaryStateOf({ status: 'completed', summaryAt: past })).toBe('unchecked'); // ditutup HR atau flag dimatikan
    expect(summaryStateOf({ status: 'completed' })).toBe('unchecked'); // alur tanpa langkah ringkasan
    expect(summaryStateOf({ status: 'in_progress', summaryAt: past })).toBe('pending');
    expect(summaryStateOf({ status: 'in_progress' })).toBe('not_applicable');
    expect(summaryStateOf(null)).toBe('not_applicable');
  });

  it('batas pertanyaan: 15 menit paling banyak 5, selain itu batas konfigurasi', () => {
    expect(questionLimit({ durationMinutes: 15 }, { maxQuestions: 8 })).toBe(5);
    expect(questionLimit({ durationMinutes: 15 }, { maxQuestions: 3 })).toBe(3);
    expect(questionLimit({ durationMinutes: 30 }, { maxQuestions: 8 })).toBe(8);
    expect(questionLimit({ durationMinutes: null }, {})).toBe(8);
  });

  it('ringkasan untuk karyawan memuat rincian tetapi tidak memuat ID kompetensi atau target', () => {
    const out = publicSummary([{ title: 'A', detail: 'bukti', category: 'training', confidence: 0.7, competencyId: 'c', performanceRecordId: 'r' },
      { title: 'B', category: 'non_training', confidence: 'tinggi' }]);
    expect(out).toEqual([{ title: 'A', detail: 'bukti', category: 'training', confidence: 0.7 }, { title: 'B', detail: null, category: 'non_training', confidence: null }]);
    expect(publicSummary(null)).toEqual([]);
  });

  it('sessionView: kolom ringkasan mentah tidak ikut; tambahan hanya untuk orang yang diwawancarai', () => {
    const s = { id: 'abcdef12-0000-4000-8000-000000000000', status: 'in_progress', summaryAt: past, summaryConfirmedAt: null, summaryDisputed: false, restartCount: 1, durationMinutes: 15, inviteExpiresAt: future };
    const other = sessionView(s, { now });
    expect(other).toMatchObject({ id: s.id, step: 'summary', durationMinutes: 15 });
    for (const k of ['summaryState', 'summaryAt', 'summaryConfirmedAt', 'summaryDisputed', 'restartCount', 'answerCount', 'sessionCode']) expect(other).not.toHaveProperty(k);
    expect(sessionView(s, { hr: true, now })).toMatchObject({ step: 'summary', summaryState: 'pending' });
    const mine = sessionView(s, { interviewee: true, answerCount: 3, aiConfig: { maxQuestions: 8 }, now });
    expect(mine).toMatchObject({ step: 'summary', answerCount: 3, questionLimit: 5, restartCount: 1, restartsLeft: MAX_RESTARTS - 1, summaryAt: past, aiLabel: 'ELGOS-AI', sessionCode: 'ABCDEF12' });
    expect(mine).not.toHaveProperty('summaryDisputed');
  });

  it('sessionView memakai daftar putih: kolom baru dari store tidak ikut terkirim (A11)', () => {
    const s = { id: 'abcdef12-0000-4000-8000-000000000000', status: 'in_progress', projectId: 'p1', focusLabel: 'Waktu respons', summaryFindings: 'rahasia', voiceBlob: 'x', restartCount: 0 };
    for (const view of [sessionView(s, { now }), sessionView(s, { interviewee: true, now })]) {
      expect(view).toMatchObject({ id: s.id, projectId: 'p1', focusLabel: 'Waktu respons' });
      expect(view).not.toHaveProperty('summaryFindings');
      expect(view).not.toHaveProperty('voiceBlob');
    }
  });

  it('sessionView: consentWithdrawnAt hanya untuk yang diwawancarai dan HR, tidak untuk atasan atau Super Admin (UU PDP: persetujuan bebas)', () => {
    const s = { id: 'abcdef12-0000-4000-8000-000000000000', status: 'abandoned', consentWithdrawnAt: past };
    expect(sessionView(s, { now })).not.toHaveProperty('consentWithdrawnAt');
    expect(sessionView(s, { interviewee: true, now })).toMatchObject({ consentWithdrawnAt: past });
    expect(sessionView(s, { hr: true, now })).toMatchObject({ consentWithdrawnAt: past });
  });

  it('listView menyembunyikan consentWithdrawnAt kecuali untuk HR dan yang diwawancarai', () => {
    const rows = [{ id: 'a', intervieweeId: 'u1', consentWithdrawnAt: past }, { id: 'b', intervieweeId: 'u2', consentWithdrawnAt: null }];
    expect(listView(rows, { userId: 'spv', hr: false }).map((r) => 'consentWithdrawnAt' in r)).toEqual([false, false]);
    expect(listView(rows, { userId: 'u1', hr: false })[0]).toMatchObject({ consentWithdrawnAt: past });
    expect(listView(rows, { userId: 'hr', hr: true })[0]).toMatchObject({ consentWithdrawnAt: past });
  });

  it('konfirmasi: tidak sesuai wajib bercatatan 10-1000 karakter', () => {
    expect(parseConfirmation(undefined)).toEqual({ disputed: false, note: null });
    expect(parseConfirmation({ accurate: true, note: 'diabaikan' })).toEqual({ disputed: false, note: null });
    expect(parseConfirmation({ accurate: false })).toBeNull();
    expect(parseConfirmation({ accurate: false, note: 'pendek' })).toBeNull();
    expect(parseConfirmation({ accurate: false, note: 'x'.repeat(1001) })).toBeNull();
    expect(parseConfirmation({ accurate: 'tidak', note: 'catatan yang cukup panjang' })).toBeNull();
    expect(parseConfirmation({ accurate: false, note: '  Temuan kedua tidak saya katakan.  ' })).toEqual({ disputed: true, note: 'Temuan kedua tidak saya katakan.' });
  });
});

describe('topik fokus kompetensi (A10)', () => {
  const session = { intervieweeId: 'u1', focusKind: 'competency', focusLabel: 'Analisis insiden' };
  const ctx = { competencies: [{ id: 'c1', name: 'Analisis insiden', requiredScore: 3 }], triggers: [], person: { name: 'Dimas Rahasia', email: 'dimas@x.test' } };

  it('konteks AI hanya membawa nama kompetensi fokus, bukan data orang', () => {
    const safe = aiContext(ctx, session);
    expect(safe.focus).toEqual({ kind: 'competency', label: 'Analisis insiden' });
    expect(JSON.stringify(safe)).not.toMatch(/Dimas|dimas@/);
    // sesi OKR mode semua karyawan tidak punya target meleset: AI tetap tahu target yang dibahas (review diff #5)
    expect(aiContext(ctx, { intervieweeId: 'u1', focusKind: 'okr', focusLabel: 'Waktu respons' }).focus).toEqual({ kind: 'okr', label: 'Waktu respons' });
    expect(aiContext(ctx, { intervieweeId: 'u1' }).focus).toBeNull();
  });

  it('prompt wawancara TNA menandai target yang makin kecil makin baik (direction tersimpan: lower)', () => {
    const triggers = [{ id: 't1', metricType: 'sla', name: 'Waktu respons', target: 15, actual: 22, period: '2026-11', direction: 'lower', unit: 'menit' }];
    const text = P.interviewSystemPrompt({ submodule: 'tna', context: { competencies: [], triggers, focus: null }, askedCount: 0, maxQuestions: 5 });
    expect(text).toMatch(/Waktu respons.*\(makin kecil makin baik\)/);
  });

  it('prompt wawancara TNA mengganti blok target dengan topik fokus bila tidak ada target meleset', () => {
    const context = aiContext(ctx, session);
    const withFocus = P.interviewSystemPrompt({ submodule: 'tna', context, askedCount: 0, maxQuestions: 5 });
    expect(withFocus).toMatch(/Topik wawancara: gap kompetensi "Analisis insiden"/);
    expect(withFocus).toMatch(/pengalaman kerja terakhir terkait topik/);
    expect(withFocus).not.toMatch(/Mulai dari target yang meleset/);
    expect(withFocus).not.toMatch(/Dimas/);
    // target meleset tetap diutamakan walau ada fokus
    const trig = { id: 't1', metricType: 'sla', name: 'Waktu respons', target: 15, actual: 30, period: '2026-11', direction: 'lower' };
    const both = P.interviewSystemPrompt({ submodule: 'tna', context: { ...context, triggers: [trig] }, askedCount: 0, maxQuestions: 5 });
    expect(both).toMatch(/Mulai dari target yang meleset/);
  });

  it('prompt wawancara TNA tanpa target meleset dan tanpa topik menggali pekerjaan dan kompetensi jabatan karyawan', () => {
    const context = { competencies: [{ name: 'Troubleshooting' }], triggers: [], focus: null };
    const text = P.interviewSystemPrompt({ submodule: 'tna', context, askedCount: 2, maxQuestions: 5 });
    expect(text).toMatch(/Tujuan: memahami kendala kerja dan kebutuhan belajar karyawan ini,/);
    expect(text).toMatch(/- K1: Troubleshooting\./);
    expect(text).toMatch(/gali kendala kerja sehari-hari dan kebutuhan belajar karyawan berdasarkan kompetensi jabatan di atas/);
    expect(text).toMatch(/Sisa kuota pertanyaan: 3\. Bila kendala dan kebutuhan belajar utama sudah jelas atau kuota habis/);
    expect(text).not.toMatch(/Topik wawancara|Mulai dari target yang meleset|penyebab setiap target/);
  });

  it('judul blok menyesuaikan fokus; label dipotong; fokus OKR menyebut targetnya', () => {
    const comp = P.interviewSystemPrompt({ submodule: 'tna', context: { competencies: [], triggers: [], focus: { kind: 'competency', label: 'A'.repeat(300) } }, askedCount: 0, maxQuestions: 5 });
    expect(comp).not.toMatch(/Target milik karyawan ini yang belum tercapai/);
    expect(comp).not.toMatch(/mengapa target kerja karyawan ini belum tercapai/);
    expect(comp).toMatch(new RegExp(`"${'A'.repeat(120)}"`));
    expect(comp).not.toMatch(new RegExp('A'.repeat(121)));
    const okr = P.interviewSystemPrompt({ submodule: 'tna', context: { competencies: [], triggers: [], focus: { kind: 'okr', label: 'Waktu respons' } }, askedCount: 0, maxQuestions: 5 });
    expect(okr).toMatch(/Topik wawancara: target kerja "Waktu respons"/);
    expect(okr).not.toMatch(/Tidak ada target yang meleset/);
  });

  it('sesi ukur dampak (label "(ukur dampak)"): konteks AI menandai impact dengan label dasar; prompt teks dan suara menyebut wawancara ulang', () => {
    const imp = aiContext(ctx, { intervieweeId: 'u1', focusKind: 'competency', focusLabel: 'Analisis insiden (ukur dampak)' });
    expect(imp.focus).toEqual({ kind: 'competency', label: 'Analisis insiden', impact: true });
    const text = P.interviewSystemPrompt({ submodule: 'tna', context: imp, askedCount: 0, maxQuestions: 5 });
    expect(text).toMatch(/wawancara ulang setelah tindakan perbaikan/);
    expect(text).toMatch(/apa yang berubah/);
    expect(text).not.toMatch(/\(ukur dampak\)/);
    expect(text).not.toMatch(/pengalaman kerja terakhir terkait topik/);
    const voice = P.voiceSystemPrompt({ context: imp, maxQuestions: 5, askedCount: 0 });
    expect(voice).toMatch(/wawancara ulang setelah tindakan perbaikan/);
    const okr = aiContext(ctx, { intervieweeId: 'u1', focusKind: 'okr', focusLabel: 'Waktu respons (ukur dampak)' });
    for (const prompt of [P.interviewSystemPrompt, P.voiceSystemPrompt]) {
      expect(prompt({ submodule: 'tna', context: okr, askedCount: 0, maxQuestions: 5 })).toMatch(/wawancara ulang setelah tindakan perbaikan untuk target kerja "Waktu respons" selesai/);
    }
    // sesi suara yang dilanjutkan tidak menyapa ulang: aturan pembuka ukur dampak tidak ikut
    const lanjut = P.voiceSystemPrompt({ context: imp, maxQuestions: 5, askedCount: 1, transcript: [{ speaker: 'ai', text: 'Apa yang berubah?' }, { speaker: 'human', text: 'Lebih cepat.' }] });
    expect(lanjut).not.toMatch(/Di pertanyaan pertama, sebut hal itu/);
    // sesi biasa tidak berubah
    expect(P.interviewSystemPrompt({ submodule: 'tna', context: aiContext(ctx, session), askedCount: 0, maxQuestions: 5 })).not.toMatch(/wawancara ulang/);
  });

  it('stub sesi ukur dampak membuka dengan menyebut wawancara ulang setelah tindakan perbaikan', async () => {
    const ai = createStubProvider();
    const context = { competencies: [], triggers: [], focus: { kind: 'okr', label: 'Waktu respons', impact: true } };
    const q = (await ai.nextQuestion({ submodule: 'tna', askedCount: 0, context })).question;
    expect(q).toMatch(/wawancara ulang setelah tindakan perbaikan/);
    expect(q).toMatch(/Waktu respons/);
  });

  it('sessionView menambah focusImpact dari label', () => {
    expect(sessionView({ id: 'x', status: 'scheduled', focusLabel: 'Waktu respons (ukur dampak)' }).focusImpact).toBe(true);
    expect(sessionView({ id: 'x', status: 'scheduled', focusLabel: 'Waktu respons' }).focusImpact).toBe(false);
  });

  it('stub membuka dengan topik fokus lalu satu pertanyaan penutup', async () => {
    const ai = createStubProvider();
    const context = { competencies: [], triggers: [], focus: { kind: 'competency', label: 'Analisis insiden' } };
    expect((await ai.nextQuestion({ submodule: 'tna', askedCount: 0, context })).question).toMatch(/Analisis insiden/);
    expect((await ai.nextQuestion({ submodule: 'tna', askedCount: 1, context })).question).toMatch(/kendala lain/);
    expect((await ai.nextQuestion({ submodule: 'tna', askedCount: 2, context })).question).toBeNull();
  });
});
