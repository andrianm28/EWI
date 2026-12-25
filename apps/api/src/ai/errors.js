'use strict';
// Kegagalan penyedia AI dikembalikan sebagai HttpError dengan kode yang jelas, tanpa membocorkan isi transkrip.
// RV-1.12: `message` sampai ke pengguna, jadi berbahasa Indonesia dan tanpa nama model, region, variabel, atau izin.
// Rincian untuk operator ada di `hint`: dicetak saat boot dan di baris log `ai_failure`, tidak pernah di respons.
const { HttpError } = require('../core/errors');

const PESAN_TIDAK_TERHUBUNG = 'Asisten AI sedang tidak bisa dihubungi. Coba lagi beberapa saat lagi.';

class AiError extends HttpError {
  constructor(code, message, { status = 503, cause, hint, sourceCode } = {}) {
    super(status, code, message);
    // Penanda untuk errorHandler (core/errors tidak bisa require modul ini: require melingkar).
    this.isAiError = true;
    if (cause) this.cause = cause;
    if (hint) this.hint = hint;
    if (sourceCode) this.sourceCode = sourceCode;
  }
}

const AI_ERRORS = {
  credentials: () => new AiError('AI_CREDENTIALS_MISSING', PESAN_TIDAK_TERHUBUNG, {
    hint: 'Kredensial AWS untuk Amazon Bedrock tidak ditemukan. Isi AWS_ACCESS_KEY_ID dan AWS_SECRET_ACCESS_KEY (atau AWS_PROFILE) di lingkungan API.' }),
  accessDenied: (modelId, region) => new AiError('AI_ACCESS_DENIED', PESAN_TIDAK_TERHUBUNG, {
    hint: `Akses ke model ${modelId} ditolak. Periksa izin IAM bedrock:InvokeModel dan aktivasi akses model di konsol Bedrock region ${region || 'yang dipakai'}.` }),
  modelInvalid: (modelId) => new AiError('AI_MODEL_INVALID', PESAN_TIDAK_TERHUBUNG, {
    hint: `Model ${modelId} tidak dikenali atau tidak tersedia di region ini. Periksa BEDROCK_MODEL_ID.` }),
  throttled: () => new AiError('AI_THROTTLED', 'Asisten AI sedang sibuk. Coba lagi beberapa saat lagi.'),
  timeout: () => new AiError('AI_TIMEOUT', 'Asisten AI tidak menjawab tepat waktu. Coba lagi.'),
  badOutput: (what) => new AiError('AI_BAD_OUTPUT', 'Asisten AI belum memberi jawaban yang bisa dipakai. Coba lagi.', {
    status: 502, hint: `Jawaban AI untuk ${what} tidak sesuai format.` }),
  unavailable: () => new AiError('AI_UNAVAILABLE', PESAN_TIDAK_TERHUBUNG),
};

module.exports = { AiError, AI_ERRORS, PESAN_TIDAK_TERHUBUNG };
