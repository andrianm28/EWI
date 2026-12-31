'use strict';
// Penyedia AI tiruan yang deterministik (tanpa LLM). Bawaan untuk test dan di luar produksi (PK-06).
// Skor yang dihasilkan selalu ber-confidence rendah dan wajib dinilai ulang.
const { CCA_STANCES, ccaDefaultQuestion, limDefaultQuestion, DNA_THEMES, dnaDefaultQuestion, paretoDefaultQuestion } = require('./prompts');
const { AI_ERRORS } = require('./errors');

const STUB_NOTE = 'Skor sementara dari penyedia AI tiruan (stub); perlu dinilai ulang.';
const NON_TRAINING_HINTS = ['sop', 'tools', 'tool', 'aplikasi', 'sistem', 'akses', 'jaringan', 'prosedur'];

// C4 demo 25 Nov: tanda jawaban yang menyangkut pengetahuan/keterampilan (bukan SOP/tools) untuk wawancara gap kompetensi
const TRAINING_HINTS = ['dilatih', 'pelatihan', 'training', 'belum paham', 'kurang paham', 'belum menguasai', 'belum tahu', 'tidak tahu', 'teknik', 'pengetahuan', 'belum pernah belajar'];

const words = (s) => String(s || '').toLowerCase().split(/[^a-z0-9]+/i).filter((w) => w.length > 3);
const humanText = (transcript) => transcript.filter((t) => t.speaker === 'human').map((t) => t.text).join(' ').toLowerCase();

function overlap(text, name) {
  return words(name).filter((w) => text.includes(w)).length;
}
const mentions = (text, name) => overlap(text, name) > 0;

/** Kompetensi dengan kata yang paling banyak disebut, atau null. */
function bestMatch(text, competencies) {
  let best = null; let bestScore = 0;
  for (const c of competencies) {
    const s = overlap(text, c.name);
    if (s > bestScore) { best = c; bestScore = s; }
  }
  return best;
}

// kata umum di judul sertifikat yang tidak menunjuk kompetensi tertentu
const CERT_GENERIC = ['certified', 'certificate', 'certification', 'sertifikat', 'sertifikasi', 'professional', 'associate', 'foundation', 'fundamentals', 'practitioner', 'expert', 'specialist', 'level'];
const usage = (operation) => [{ operation, provider: 'stub', model: 'stub', inputTokens: 0, outputTokens: 0, latencyMs: 0 }];

function question(submodule, askedCount, context) {
  if (submodule === 'dna') {
    const comps = context.competencies || [];
    if (askedCount < comps.length) {
      const c = comps[askedCount];
      return `Ceritakan pengalaman terakhir Anda yang menunjukkan kompetensi "${c.name}". Apa yang Anda lakukan dan hasilnya?`;
    }
    return askedCount === comps.length ? 'Kompetensi mana yang menurut Anda paling perlu dikembangkan untuk naik ke jenjang berikutnya?' : null;
  }
  const triggers = context.triggers || [];
  // B6 (A10): sesi untuk gap kompetensi atau OKR tanpa target meleset dibuka dengan topiknya
  if (!triggers.length && context.focus && context.focus.label) {
    if (askedCount === 0 && context.focus.impact) return `Ini wawancara ulang setelah tindakan perbaikan untuk ${context.focus.kind === 'okr' ? 'target kerja' : 'kompetensi'} "${context.focus.label}" selesai. Apa yang berubah dalam pekerjaan Anda sejak itu?`;
    if (askedCount === 0) return `Kita membahas ${context.focus.kind === 'okr' ? 'target kerja' : 'kompetensi'} "${context.focus.label}". Ceritakan pekerjaan terakhir Anda yang terkait: bagian mana yang paling sulit?`;
    return askedCount === 1 ? 'Selain hal di atas, adakah kendala lain (SOP, tools, atau pengetahuan) yang menghambat pekerjaan Anda?' : null;
  }
  if (askedCount < triggers.length) {
    const t = triggers[askedCount];
    return `Target "${t.name}" periode ${t.period || 'ini'} belum tercapai (target ${t.target}, realisasi ${t.actual}). Menurut Anda apa penyebab utamanya?`;
  }
  if (askedCount === triggers.length) {
    return triggers.length
      ? 'Selain hal di atas, adakah kendala lain (SOP, tools, atau pengetahuan) yang menghambat pekerjaan Anda?'
      : 'Bagian pekerjaan mana yang paling sulit Anda kuasai saat ini, dan mengapa?';
  }
  return null;
}

// B17: tiruan Asisten ELGOS. Kata kunci pertanyaan -> kunci fakta (mengikuti RULES mockup), kalimat dari angka fakta.
// Aturan dengan kata kunci cocok terbanyak menang; seri -> urutan di daftar (pelatihan sebelum tinjauan:
// "pelatihan mana yang perlu perhatian"; rencanaTim sebelum wawancaraTim: "status rencana tim").
const ASSISTANT_RULES = [
  [['rencana', 'belajar', 'modul', 'course', 'kursus'], 'rencanaSaya', 'li', (f) => `Rencana belajar Anda ada ${f.total}: ${f.items.map((i) => i.title).join(', ')}.`],
  [['undangan', 'wawancara'], 'undanganSaya', 'iv', (f) => `Anda punya ${f.open} wawancara akar masalah terbuka, ${f.canStart} bisa dimulai sekarang.`],
  [['hasil', 'skor', 'kompetensi'], 'kompetensiSaya', 'my', (f) => `Dari ${f.summary.total} kompetensi, ${f.summary.met} sudah dikuasai dan ${f.summary.gaps} masih belum.`],
  [['rencana', 'modul'], 'rencanaTim', 'tna', (f) => `Rencana tim per status: ${Object.entries(f.byStatus).map(([k, n]) => `${k} ${n}`).join(', ') || 'belum ada'}.`],
  [['wawancara', 'status'], 'wawancaraTim', 'tna', (f) => `Tim Anda ${f.members} orang. Belum selesai wawancara: ${f.notCompleted.join(', ') || 'tidak ada'}.`],
  [['gap', 'kompetensi', 'pareto'], 'gapTim', 'tna', (f) => `Gap terbesar tim: ${f.top.map((g) => `${g.competency} (${g.employees} orang)`).join(', ') || 'belum ada'}.`],
  [['pelatihan', 'delivery'], 'pelatihan', 'ld', (f) => `Ada ${f.running} pelatihan berjalan (${f.online} online, ${f.offline} offline) dengan rata-rata progres ${f.avgProgress}%, dan ${f.upcoming} akan datang. ${f.attention} perlu perhatian${f.late.length ? `: ${f.late.join(', ')}` : ''}.`],
  [['hari ini', 'perlu', 'tinjauan', 'menunggu'], 'tinjauan', 'review', (f, all) => [
    `Ada ${f.draft} temuan AI menunggu tinjauan, ${f.overdue} lewat target ${f.targetDays} hari kerja, ${f.held} ditahan.`,
    all.perbaikan ? `${all.perbaikan.decided - all.perbaikan.handedOff} temuan perbaikan belum diteruskan ke Improvement Needs.` : '',
    all.permintaanData ? `${Object.values(all.permintaanData.open).reduce((a, n) => a + n, 0)} permintaan data karyawan terbuka.` : '',
  ].filter(Boolean).join(' ')],
  [['rencana', 'modul'], 'rencana', 'tna', (f) => `Rencana per status: ${Object.entries(f.byStatus).map(([k, n]) => `${k} ${n}`).join(', ') || 'belum ada'}; ${f.needsModule} perlu modul.`],
  [['wawancara', 'sesi'], 'wawancara', 'tna', (f) => `Sesi wawancara per status: ${Object.entries(f.byStatus).map(([k, n]) => `${k} ${n}`).join(', ') || 'belum ada'}.`],
  [['jabatan', 'posisi', 'jenjang'], 'saya', null, (f) => `Jabatan Anda ${f.jabatan || 'belum tercatat'}, jenjang ${f.jenjang || 'belum tercatat'}.`],
  [['gap', 'kompetensi', 'pareto'], 'gap', 'tna', (f) => `Gap terbesar: ${f.top.map((g) => `${g.competency} (${g.employees} orang)`).join(', ') || 'belum ada'}.`],
];

function stubAssistantReply({ facts, pages, question }) {
  const q = String(question || '').toLowerCase();
  const keys = (pages || []).map((p) => p.key);
  let hit = null; let best = 0;
  for (const rule of ASSISTANT_RULES) {
    const [words, key] = rule;
    if (!facts[key]) continue;
    const score = words.filter((w) => q.includes(w)).length;
    if (score > best) { best = score; hit = rule; }
  }
  if (!hit) return { answer: null, page: null, refused: false };
  const [, key, page, say] = hit;
  return { answer: say(facts[key], facts), page: page && keys.includes(page) ? page : null, refused: false };
}

function stubBasis(finding, competencies) {
  const comp = finding.competencyId ? competencies.find((c) => c.id === finding.competencyId) : null;
  return {
    conclusion: finding.category === 'training'
      ? (comp ? `Perlu pelatihan ${comp.name}` : 'Perlu pelatihan untuk pekerjaan ini')
      : 'Perlu perbaikan SOP, tools, atau sistem di luar pelatihan',
    references: comp ? [{ competencyId: comp.id, name: comp.name, indicator: null }] : [],
    confidenceReason: STUB_NOTE,
  };
}

function createStubProvider() {
  return {
    name: 'stub',
    model: 'stub',
    async verify() { return true; },

    async nextQuestion({ submodule, askedCount, context }) {
      return { question: question(submodule, askedCount, context), usage: usage('next_question') };
    },

    async assessCompetencies({ transcript, competencies }) {
      const text = humanText(transcript);
      const results = competencies.map((c) => ({
        competencyId: c.id,
        score: mentions(text, c.name) ? 3 : 2,
        confidence: 0.2,
        evidence: STUB_NOTE,
      }));
      return { results, usage: usage('assess_competencies') };
    },

    async analyzeTna({ transcript, triggers, competencies, focus = null, basis = false }) {
      const text = humanText(transcript);
      const findings = triggers.map((t) => {
        const comp = bestMatch(text, competencies);
        return {
          category: 'training',
          title: `Kesulitan mencapai target ${t.name}`,
          detail: STUB_NOTE,
          competencyId: comp ? comp.id : null,
          performanceRecordId: t.id,
          confidence: 0.2,
        };
      });
      // C4 demo 25 Nov: sesi gap kompetensi tidak punya pemicu target, jadi temuan training ditebak dari jawaban:
      // kompetensi fokus (bila namanya ada di daftar), selain itu kompetensi yang paling banyak disebut.
      if (!triggers.length && TRAINING_HINTS.some((h) => text.includes(h))) {
        const byFocus = focus && focus.kind === 'competency' && focus.label
          ? competencies.find((c) => c.name.toLowerCase() === String(focus.label).toLowerCase()) : null;
        const comp = byFocus || bestMatch(text, competencies);
        findings.push({
          category: 'training',
          title: comp ? `Perlu pelatihan ${comp.name}` : 'Perlu pelatihan untuk pekerjaan ini',
          detail: STUB_NOTE,
          competencyId: comp ? comp.id : null,
          confidence: 0.2,
        });
      }
      if (NON_TRAINING_HINTS.some((h) => text.includes(h))) {
        // BT-23: temuan non-training direkam sebagai item tertaut
        findings.push({ category: 'non_training', title: 'Kendala non-training disebut (SOP/tools/sistem)', detail: STUB_NOTE, confidence: 0.2 });
      }
      // UAT 11: dasar temuan tiruan, hanya bila diminta (flag tna.finding_basis)
      if (basis) for (const f of findings) Object.assign(f, stubBasis(f, competencies));
      return { findings, usage: usage('analyze_tna'), meta: { model: 'stub', promptVersion: 'stub', temperature: null, extraFields: null } };
    },

    // B10 tahap 2: pertanyaan bawaan per tema; konteks tidak memuat data orang
    async ccaQuestion({ tier, theme, sources }) {
      return { question: ccaDefaultQuestion(tier, theme, sources), usage: usage('next_question') };
    },

    // Ringkasan = jawaban per tema dipotong; sikap penuh bila nama persyaratan disebut, partial bila nama sumbernya disebut
    async summarizeCca({ tier, turns, requirements }) {
      const answers = turns.filter((t) => t.role === 'participant');
      const themes = turns.filter((t) => t.role === 'ai').map((q) => {
        const a = answers.find((x) => x.theme === q.theme);
        return { theme: q.theme, question: q.text, answer: a ? a.text.slice(0, 200) : null };
      });
      const text = answers.map((a) => a.text).join(' ').toLowerCase();
      const [full, partial] = CCA_STANCES[tier];
      const stances = requirements.map((r) => {
        if (mentions(text, r.name)) return { requirementId: r.id, stance: full };
        if (r.sourceTitle && mentions(text, r.sourceTitle)) return { requirementId: r.id, stance: partial };
        return { requirementId: r.id, stance: 'not_covered' };
      });
      return { themes, stances, usage: usage('summarize_cca') };
    },

    // DN-1: pertanyaan bawaan per tema dengan nama jabatan; konteks tanpa data orang
    async dnaQuestion({ tier, theme, jobRole, competency }) {
      if (tier === 'pareto') return { question: paretoDefaultQuestion(competency, jobRole), usage: usage('dna_question') };
      return { question: dnaDefaultQuestion(tier, theme, jobRole), usage: usage('dna_question') };
    },

    // Ringkasan = potongan jawaban per tema. Tier leader: satu "change" (target +1) untuk kompetensi pertama yang
    // disebut, dan satu "add" bila jawaban memuat "tambah <nama>". Deterministik untuk test.
    async summarizeDna({ tier, turns, competencies, themes: paretoList }) {
      const answers = turns.filter((t) => t.role === 'participant');
      const order = tier === 'pareto' ? (paretoList || []).map((t) => t.theme) : DNA_THEMES[tier];
      const themes = order.map((theme) => {
        const q = turns.find((t) => t.role === 'ai' && t.theme === theme);
        const a = answers.find((x) => x.theme === theme);
        return { theme, question: q ? q.text : null, answer: a ? a.text.slice(0, 200) : null };
      });
      if (tier !== 'leader') return { themes, usage: usage('summarize_dna') };
      const raw = answers.map((a) => a.text).join(' ');
      const text = raw.toLowerCase();
      const proposals = [];
      const hit = competencies.find((c) => mentions(text, c.name));
      if (hit) {
        const target = Math.min(4, (hit.requiredScore ?? 3) + 1);
        if (target !== hit.requiredScore) {
          proposals.push({ kind: 'change', competencyId: hit.id, name: null, programTier: null, requiredScore: target, reason: 'Atasan menilai target modul ini perlu dinaikkan.' });
        }
      }
      const add = raw.match(/tambah\s+([^.,;\n]+)/i);
      const name = add ? add[1].trim().slice(0, 255) : '';
      if (name && !competencies.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
        proposals.push({ kind: 'add', competencyId: null, name, programTier: null, requiredScore: null, reason: 'Atasan menyebut kompetensi ini belum ada di kamus.' });
      }
      return { themes, proposals, usage: usage('summarize_dna') };
    },

    // B15 tahap 3: pertanyaan bawaan per jenis; skor tetap 60 (perlu dinilai ulang)
    async limQuestion({ competency, kind }) {
      return { question: limDefaultQuestion(kind, competency), usage: usage('lim_question') };
    },
    async summarizeLim({ competencies }) {
      return { scores: competencies.map((c) => ({ competencyId: c.id, score: 60, reason: STUB_NOTE })), usage: usage('summarize_lim') };
    },

    // PK-U3: stub tidak mengubah DACUM; jalur ETA (tanpa AI) tetap berjalan
    async convertDacum() { throw AI_ERRORS.unavailable(); },
    // Sertifikat: kata judul (lebih dari 3 huruf, tanpa kata umum sertifikat) yang muncul di nama atau definisi kompetensi
    async suggestCertificationCompetencies({ title, competencies }) {
      const keys = words(title).filter((w) => !CERT_GENERIC.includes(w));
      const suggestions = (competencies || []).filter((c) => {
        const text = `${c.name} ${c.definition || ''}`.toLowerCase();
        return keys.some((w) => text.includes(w));
      }).slice(0, 10).map((c) => ({ competencyId: c.id, reason: 'Saran sementara dari penyedia AI tiruan (stub): kata judul sertifikat cocok dengan kompetensi ini.', confidence: 0.5 }));
      return { suggestions, usage: usage('suggest_certification') };
    },

    async assistantReply(args) {
      return { ...stubAssistantReply(args), usage: usage('assistant_reply') };
    },
  };
}

module.exports = { createStubProvider, STUB_NOTE };
