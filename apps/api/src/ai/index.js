'use strict';
// Port komponen AI ELGOS (T3 ★A: dibangun ramping di ELGOS; PK-06: penyedia sungguhan Bedrock).
// Modul DNA/TNA hanya bergantung pada kontrak di bawah. Penyedia dipilih lewat AI_PROVIDER.
//
// Kontrak penyedia (semua metode async):
//   name, model: string
//   verify() -> true | throw AiError                     (cek kredensial saat boot, tanpa memanggil model)
//   nextQuestion({ submodule, transcript, askedCount, context, maxQuestions })
//     -> { question: string | null, usage: UsageRecord[] }                 (null = wawancara selesai)
//   assessCompetencies({ transcript, competencies })
//     -> { results: [{ competencyId, score 0-4, confidence 0-1, evidence }], usage }
//   analyzeTna({ transcript, triggers, competencies, focus? })  (focus: { kind, label, competencyId?, impact? }, topik sesi gap; RV-1.5)
//     -> { findings: [{ category training|non_training, title, detail, competencyId?, performanceRecordId?, confidence? }], usage,
//          meta: { model, promptVersion, temperature|null, extraFields|null } }   (catatan per analisis, RV-1.5)
//   assistantReply({ view, roleLabel, facts, pages: [{ key, label }], question })                     (B17)
//     -> { answer: string | null, page: string | null, refused: boolean, usage }      (answer null = tidak tahu)
//   ccaQuestion({ tier, theme, position, sources, requirements: [{ name }], turns })                                       (B10 tahap 2)
//     -> { question: { text, options[<=3] }, usage }                    (operasi next_question)
//   summarizeCca({ tier, turns, requirements: [{ id, name, sourceTitle }] })
//     -> { themes: [{ theme, question, answer }], stances: [{ requirementId, stance }], usage }   (operasi summarize_cca)
//   limQuestion({ competency|null, competencies, kind scenario|verify|apply, position, total, turns })                  (B15 tahap 3)
//     -> { question: { text, options[<=3] }, usage }                    (operasi lim_question)
//   summarizeLim({ competencies: [{ id, name, definition, indicators }], turns })
//     -> { scores: [{ competencyId, score 0-100, reason<=200 }], usage }   (operasi summarize_lim)
//   convertDacum({ sheetsText, jobRole })                                                                              (PK-U3)
//     -> { package: Paket DACUM tanpa row, usage }   (operasi convert_dacum; max_tokens -> 413 DACUM_TOO_LARGE + err.usage)
//   suggestImprovement({ title, competencyName })                                                        (PK-U5, opsional)
//     -> { category sop|alat|sistem|budaya|lainnya, subLabel|null, action, reason, usage }  (operasi suggest_improvement)
//     Penyedia tanpa metode ini (stub) -> saran aturan di modules/ina/suggestion-ai.js
//   dnaQuestion({ tier, theme, position, jobRole: { name }, competencies: [{ code, name, programTier, requiredScore }], turns })   (DN-1)
//     -> { question: { text, options[<=3] }, usage }                    (operasi dna_question)
//   tier 'pareto' (Kompetensi Pareto): + total, competency: { name, definition, indicators }; options selalu []
//   summarizeDna tier 'pareto': + themes: [{ theme: 'p1'.., label }]
//   summarizeDna({ tier, turns, competencies: [{ id, code, name, programTier, requiredScore }] })
//     -> { themes: [{ theme, question, answer }], proposals?: [{ kind, competencyId, name, programTier, requiredScore, reason }], usage }
//        (operasi summarize_dna; proposals hanya tier leader)
//   suggestCertificationCompetencies({ title, issuer, competencies: [{ id, name, definition }] })                        (sertifikat 8.2)
//     -> { suggestions: [{ competencyId, reason<=200, confidence 0-1 }]<=10, usage }   (operasi suggest_certification; wajib di
//        stub dan Bedrock; masukan hanya judul + penyelenggara, tanpa nama karyawan, tanggal, atau berkas)
//   UsageRecord = { operation, provider, model, inputTokens, outputTokens, latencyMs }   (satu per panggilan model, R3-6)
//
// context = { competencies, triggers } sudah diminimalkan oleh pemanggil (lihat aiContext di modul interviews):
// hanya kompetensi jabatan dan target milik karyawan yang diwawancarai (PM-10 ★A).
const { createStubProvider } = require('./stub-provider');
const { createBedrockProvider } = require('./bedrock-provider');

const PROVIDERS = {
  stub: () => createStubProvider(),
  bedrock: (cfg, deps) => createBedrockProvider(cfg, deps),
};

/** cfg: config.ai dari loadConfig, atau string nama penyedia (kompatibel lama). */
function createAiProvider(cfg = 'stub', deps = {}) {
  const config = typeof cfg === 'string' ? { provider: cfg } : cfg;
  const factory = PROVIDERS[config.provider];
  if (!factory) throw new Error(`AI_PROVIDER tidak dikenal: ${config.provider} (pilihan: ${Object.keys(PROVIDERS).join(', ')})`);
  return factory(config, deps);
}

/** Estimasi biaya (USD) dari harga per sejuta token di config; null bila harga tidak diisi. */
function estimateCost(usage, cfg = {}) {
  if (usage.provider === 'stub') return 0;
  const pin = cfg.priceInputPerMTok; const pout = cfg.priceOutputPerMTok;
  if (pin === null || pin === undefined || pout === null || pout === undefined) return null;
  return Number(((usage.inputTokens * pin + usage.outputTokens * pout) / 1e6).toFixed(6));
}

module.exports = { createAiProvider, estimateCost, PROVIDERS };
