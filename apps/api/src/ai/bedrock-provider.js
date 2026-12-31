'use strict';
// Penyedia AI teks Amazon Bedrock (Claude) lewat Converse API (PK-06; PD-1 ★A; PD-2b: Jakarta, Singapura, atau profil apac./global.).
// Kredensial: BEDROCK_ACCESS_KEY_ID/BEDROCK_SECRET_ACCESS_KEY bila diisi (akun AI terpisah), selain itu rantai
// bawaan AWS SDK (kunci IAM yang sama dengan KMS dan SES di etavm2).
// Setiap panggilan model mengembalikan catatan pemakaian token (R3-6) untuk disimpan pemanggil.
const crypto = require('crypto');
const { BedrockRuntimeClient, ConverseCommand } = require('@aws-sdk/client-bedrock-runtime');
const { AiError, AI_ERRORS } = require('./errors');
const P = require('./prompts');

// Batas keluaran per operasi. Claude asli menulis pertanyaan berformat JSON yang lebih panjang dari stub;
// batas 400/500 memotong JSON di tengah (stopReason max_tokens) sehingga parser menolak (AI_BAD_OUTPUT).
// Biaya tetap mengikuti token yang benar-benar dipakai, bukan batas ini.
const MAX_TOKENS = Object.freeze({ next_question: 1500, assess_competencies: 2000, analyze_tna: 4500, assistant_reply: 500, summarize_cca: 3000, lim_question: 1500, summarize_lim: 2500, convert_dacum: 32000, dna_question: 1500, summarize_dna: 3000, suggest_certification: 1500 });
// Batas waktu per operasi (default config.timeoutMs). PK-U3: Ubah DACUM menulis paket panjang dan berjalan di latar.
const TIMEOUT_MS = Object.freeze({ convert_dacum: 300000 });
// RV-1.5 (C-13): temperatur analisis TNA ditetapkan eksplisit. null = tidak dikirim (bawaan model), karena Claude
// Sonnet 5.x (PD-2b) menolak temperatur selain bawaan dengan galat 400. Spek: docs/designs/rv-1-5-topik-versi-analisis.md.
const ANALYZE_TNA_TEMPERATURE = null;

/** Ubah galat SDK menjadi AiError dengan pesan yang jelas. */
function mapError(err, modelId, region) {
  if (err instanceof AiError) return err;
  const name = (err && (err.name || err.code)) || '';
  const msg = String((err && err.message) || '');
  if (name === 'CredentialsProviderError' || /could not load credentials|credential/i.test(msg)) return AI_ERRORS.credentials();
  if (name === 'AccessDeniedException' || name === 'UnrecognizedClientException') return AI_ERRORS.accessDenied(modelId, region);
  if (name === 'ResourceNotFoundException' || (name === 'ValidationException' && /model/i.test(msg))) return AI_ERRORS.modelInvalid(modelId);
  if (name === 'ThrottlingException' || name === 'ServiceQuotaExceededException' || name === 'ServiceUnavailableException') return AI_ERRORS.throttled();
  if (name === 'AbortError' || name === 'TimeoutError' || /timed? ?out/i.test(msg)) return AI_ERRORS.timeout();
  const out = AI_ERRORS.unavailable();
  out.cause = err;
  return out;
}

function textOf(response) {
  const blocks = (response && response.output && response.output.message && response.output.message.content) || [];
  // Hanya blok teks; blok penalaran (reasoningContent) diabaikan.
  return blocks.filter((b) => typeof b.text === 'string').map((b) => b.text).join('').trim();
}

/**
 * config: { region, modelId, extraFields, timeoutMs }
 * client: opsional, untuk test (objek dengan send(command)).
 */
/** Opsi BedrockRuntimeClient. Kredensial khusus hanya dipasang di klien ini, tidak mengubah KMS atau SES. */
function bedrockClientOptions(config) {
  const options = { region: config.region, maxAttempts: 3 };
  if (config.credentials) options.credentials = { accessKeyId: config.credentials.accessKeyId, secretAccessKey: config.credentials.secretAccessKey };
  return options;
}

function createBedrockProvider(config, { client } = {}) {
  const { modelId, region } = config;
  const bedrock = client || new BedrockRuntimeClient(bedrockClientOptions(config));
  // RV-1.5: catatan per analisis. BEDROCK_EXTRA_FIELDS ikut dicatat (sidik JSON) karena bisa membawa pengaturan model.
  const extra = config.extraFields && Object.keys(config.extraFields).length ? config.extraFields : null;
  const analysisMeta = Object.freeze({
    model: modelId,
    temperature: extra && typeof extra.temperature === 'number' ? extra.temperature : ANALYZE_TNA_TEMPERATURE,
    extraFields: extra ? crypto.createHash('sha256').update(JSON.stringify(extra)).digest('hex').slice(0, 12) : null,
  });

  async function converse(operation, { system, messages, temperature = null }) {
    const started = Date.now();
    const input = {
      modelId,
      system: [{ text: system }],
      messages: messages.map((m) => ({ role: m.role, content: [{ text: m.text }] })),
      inferenceConfig: { maxTokens: MAX_TOKENS[operation] },
    };
    if (temperature !== null && temperature !== undefined) input.inferenceConfig.temperature = temperature;
    if (config.extraFields) input.additionalModelRequestFields = config.extraFields;
    let response;
    try {
      response = await bedrock.send(new ConverseCommand(input), { abortSignal: AbortSignal.timeout(TIMEOUT_MS[operation] || config.timeoutMs || 30000) });
    } catch (e) {
      throw mapError(e, modelId, region);
    }
    const u = response.usage || {};
    return {
      text: textOf(response),
      stopReason: response.stopReason,
      usage: {
        operation,
        provider: 'bedrock',
        model: modelId,
        inputTokens: Number(u.inputTokens) || 0,
        outputTokens: Number(u.outputTokens) || 0,
        latencyMs: Number(response.metrics && response.metrics.latencyMs) || Date.now() - started,
      },
    };
  }

  /** Panggil model lalu parse; bila format salah, coba sekali lagi dengan teguran. Semua panggilan dicatat. */
  async function converseParsed(operation, prompt, parse, what) {
    const usage = [];
    const messages = [...prompt.messages];
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const r = await converse(operation, { system: prompt.system, messages, temperature: prompt.temperature });
      usage.push(r.usage);
      try {
        return { value: parse(r.text), usage };
      } catch {
        messages.push({ role: 'assistant', text: r.text || '(kosong)' });
        messages.push({ role: 'user', text: 'Format jawaban tidak sesuai. Ulangi dan ikuti format yang diminta persis, tanpa teks lain.' });
      }
    }
    const err = AI_ERRORS.badOutput(what);
    err.usage = usage;
    throw err;
  }

  return {
    name: 'bedrock',
    model: modelId,

    /** Pastikan kredensial tersedia saat boot (tanpa memanggil model). */
    async verify() {
      try {
        const creds = typeof bedrock.config?.credentials === 'function' ? await bedrock.config.credentials() : true;
        if (!creds) throw AI_ERRORS.credentials();
        return true;
      } catch (e) {
        throw mapError(e, modelId, region);
      }
    },

    async nextQuestion({ submodule, transcript, askedCount, context, maxQuestions }) {
      const system = P.interviewSystemPrompt({ submodule, context, askedCount, maxQuestions });
      const { value, usage } = await converseParsed('next_question', { system, messages: P.interviewMessages(transcript) }, P.parseQuestion, 'pertanyaan');
      return { question: value, usage };
    },

    async assessCompetencies({ transcript, competencies }) {
      if (!competencies.length) return { results: [], usage: [] };
      const p = P.assessCompetenciesPrompt({ transcript, competencies });
      const { value, usage } = await converseParsed('assess_competencies', { system: p.system, messages: [{ role: 'user', text: p.user }] },
        (raw) => P.parseAssessments(raw, p.codes), 'penilaian kompetensi');
      return { results: value, usage };
    },

    // UAT 11: basis = minta kesimpulan, rujukan, dan alasan keyakinan (flag tna.finding_basis)
    async analyzeTna({ transcript, triggers, competencies, focus = null, basis = false }) {
      const p = P.analyzeTnaPrompt({ transcript, triggers, competencies, focus, basis });
      const { value, usage } = await converseParsed('analyze_tna',
        { system: p.system, messages: [{ role: 'user', text: p.user }], temperature: ANALYZE_TNA_TEMPERATURE },
        (raw) => P.parseTnaFindings(raw, p.codes), 'analisis TNA');
      const promptVersion = basis ? P.ANALYZE_TNA_BASIS_PROMPT_VERSION : P.ANALYZE_TNA_PROMPT_VERSION;
      return { findings: value, usage, meta: { ...analysisMeta, promptVersion } };
    },

    // B10 tahap 2: pertanyaan wawancara Core Competencies { text, options }
    async ccaQuestion({ tier, theme, position, sources, requirements, turns }) {
      const p = P.ccaQuestionPrompt({ tier, theme, position, sources, requirements, turns });
      const { value, usage } = await converseParsed('next_question', p, P.parseCcaQuestion, 'pertanyaan');
      return { question: value, usage };
    },

    async summarizeCca({ tier, turns, requirements }) {
      const p = P.ccaSummaryPrompt({ tier, turns, requirements });
      const { value, usage } = await converseParsed('summarize_cca', { system: p.system, messages: [{ role: 'user', text: p.user }] },
        (raw) => P.parseCcaSummary(raw, { tier, turns, codes: p.codes }), 'ringkasan wawancara');
      return { ...value, usage };
    },

    // DN-1: pertanyaan dan ringkasan wawancara Developmental Needs
    async dnaQuestion({ tier, theme, position, total, jobRole, competencies, competency, turns }) {
      const p = P.dnaQuestionPrompt({ tier, theme, position, total, jobRole, competencies, competency, turns });
      const { value, usage } = await converseParsed('dna_question', p, P.parseDnaQuestion, 'pertanyaan');
      // wawancara Pareto: pertanyaan terbuka; pilihan dari model dibuang
      return { question: tier === 'pareto' ? { ...value, options: [] } : value, usage };
    },

    async summarizeDna({ tier, turns, competencies, themes }) {
      const p = P.dnaSummaryPrompt({ tier, turns, competencies, themes });
      const { value, usage } = await converseParsed('summarize_dna', { system: p.system, messages: [{ role: 'user', text: p.user }] },
        (raw) => P.parseDnaSummary(raw, { tier, turns, codes: p.codes, themes }), 'ringkasan wawancara');
      return { ...value, usage };
    },

    // B15 tahap 3: pertanyaan dan penilaian wawancara ulang
    async limQuestion({ competency, competencies, kind, position, total, turns }) {
      const p = P.limQuestionPrompt({ competency, competencies, kind, position, total, turns });
      const { value, usage } = await converseParsed('lim_question', p, P.parseLimQuestion, 'pertanyaan');
      return { question: value, usage };
    },

    async summarizeLim({ competencies, turns }) {
      const p = P.limScorePrompt({ competencies, turns });
      const { value, usage } = await converseParsed('summarize_lim', { system: p.system, messages: [{ role: 'user', text: p.user }] },
        (raw) => P.parseLimScores(raw, p.codes), 'penilaian wawancara ulang');
      return { scores: value, usage };
    },

    // PK-U3: DACUM mentah -> Paket DACUM. Terpotong max_tokens tidak dicoba ulang (hasilnya pasti terpotong lagi).
    async convertDacum({ sheetsText, jobRole }) {
      const p = P.convertDacumPrompt({ sheetsText, jobRole });
      const usage = [];
      const messages = [{ role: 'user', text: p.user }];
      for (let attempt = 0; attempt < 2; attempt += 1) {
        let r;
        try { r = await converse('convert_dacum', { system: p.system, messages }); } catch (e) { e.usage = usage; throw e; }
        usage.push(r.usage);
        if (r.stopReason === 'max_tokens') {
          const err = new AiError('DACUM_TOO_LARGE', 'DACUM terlalu besar untuk diubah AI. Pecah per jabatan atau pakai template Paket DACUM.', { status: 413 });
          err.usage = usage;
          throw err;
        }
        try { return { package: P.parseDacumPackage(r.text), usage }; } catch {
          messages.push({ role: 'assistant', text: r.text || '(kosong)' });
          messages.push({ role: 'user', text: 'Format jawaban tidak sesuai. Ulangi dan ikuti format yang diminta persis, tanpa teks lain.' });
        }
      }
      const err = AI_ERRORS.badOutput('Paket DACUM');
      err.usage = usage;
      throw err;
    },

    // PK-U5: saran kategori dan tindakan Improvement Needs (hanya judul temuan + nama kompetensi)
    async suggestImprovement({ title, competencyName }) {
      const p = P.improvementSuggestionPrompt({ title, competencyName });
      const { value, usage } = await converseParsed('suggest_improvement', { system: p.system, messages: [{ role: 'user', text: p.user }] },
        P.parseImprovementSuggestion, 'saran tindakan perbaikan');
      return { ...value, usage };
    },

    // Sertifikat (spek sertifikat-kompetensi 8.2): saran kompetensi dari judul + penyelenggara saja (K2)
    async suggestCertificationCompetencies({ title, issuer, competencies }) {
      const p = P.certificationSuggestionPrompt({ title, issuer, competencies });
      const ids = (competencies || []).slice(0, P.CERT_MAX_COMPETENCIES).map((c) => c.id);
      const { value, usage } = await converseParsed('suggest_certification', { system: p.system, messages: [{ role: 'user', text: p.user }] },
        (raw) => P.parseCertificationSuggestions(raw, ids), 'saran kompetensi sertifikat');
      return { suggestions: value, usage };
    },

    // B17: jawaban Asisten ELGOS dari fakta yang sudah disaring server
    async assistantReply({ roleLabel, facts, pages, question }) {
      const p = P.assistantPrompt({ roleLabel, facts, pages, question });
      const keys = (pages || []).map((x) => x.key);
      const { value, usage } = await converseParsed('assistant_reply', { system: p.system, messages: [{ role: 'user', text: p.user }] },
        (raw) => P.parseAssistantReply(raw, keys), 'Asisten ELGOS');
      return { ...value, usage };
    },
  };
}

module.exports = { createBedrockProvider, bedrockClientOptions, mapError, MAX_TOKENS, TIMEOUT_MS, ANALYZE_TNA_TEMPERATURE };
