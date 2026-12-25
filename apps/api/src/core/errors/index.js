'use strict';
const crypto = require('crypto');

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const unauthorized = (msg = 'Perlu login') => new HttpError(401, 'UNAUTHORIZED', msg);
const forbidden = (code = 'FORBIDDEN', msg = 'Akses ditolak') => new HttpError(403, code, msg);
const notFound = (msg = 'Tidak ditemukan') => new HttpError(404, 'NOT_FOUND', msg);
const badRequest = (msg) => new HttpError(400, 'BAD_REQUEST', msg);
const tooManyRequests = (msg = 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.') => new HttpError(429, 'RATE_LIMITED', msg);
const conflict = (msg = 'Data bentrok dengan yang sudah ada') => new HttpError(409, 'CONFLICT', msg);

// RV-1.12: request-id per permintaan. Nilai dari proxy hanya dipakai bila proxy dipercaya (TRUST_PROXY) dan formatnya
// aman (tidak bisa menyisipkan baris log); selain itu dibuat baru, jadi klien tidak bisa memilih id-nya sendiri.
const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;
function requestId({ trustIncoming = false } = {}) {
  return (req, res, next) => {
    const incoming = trustIncoming ? req.get('X-Request-Id') : null;
    req.id = incoming && SAFE_REQUEST_ID.test(incoming) ? incoming : crypto.randomUUID();
    res.set('X-Request-Id', req.id);
    next();
  };
}

// Pola rute tanpa query dan tanpa id (UUID atau angka), supaya log tidak memuat pengenal orang atau sesi.
// Batas: segmen lain yang mirip id (token, kode) tidak diganti; rute AI saat ini hanya memakai UUID.
const ID_SEGMENT = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+)$/i;
const routePattern = (url) => String(url || '').split('?')[0].split('/').map((s) => (ID_SEGMENT.test(s) ? ':id' : s)).join('/');

/**
 * Satu baris JSON untuk kegagalan AI. Hanya kode, status, rincian operator, dan nama galat asal.
 * Tidak pernah memuat pesan galat SDK (bisa menggemakan prompt), isi jawaban, pemakaian token, atau parameter SQL.
 */
function aiFailureLine(err, ctx = {}) {
  const line = {
    level: 'error', event: 'ai_failure', time: new Date().toISOString(), ...ctx,
    code: err.code, status: err.status,
  };
  if (err.sourceCode) line.sourceCode = err.sourceCode;
  if (err.hint) line.hint = err.hint;
  if (err.cause && err.cause.name) line.cause = String(err.cause.name).slice(0, 64);
  return JSON.stringify(line);
}

/** Catat kegagalan AI pada sebuah permintaan. Dipakai errorHandler dan rute yang sengaja menelan galat AI. */
function logAiFailure(logger, req, err) {
  logger.error(aiFailureLine(err, { requestId: req.id, method: req.method, route: routePattern(req.originalUrl) }));
}

function createErrorHandler({ logger = console } = {}) {
  return function errorHandler(err, req, res, _next) {
    const status = err.status || 500;
    // HttpError adalah respons yang disengaja (mis. 501 DECISION_PENDING); selain itu sembunyikan detail 5xx.
    const expected = err instanceof HttpError;
    if (err.isAiError) logAiFailure(logger, req, err);
    else if (status >= 500 && !expected) logger.error(err);
    const message = status >= 500 && !expected ? 'Terjadi kesalahan' : err.message;
    if (err.retryAfter) res.set('Retry-After', String(err.retryAfter));
    // details: rincian galat yang disengaja (mis. galat per lembar Paket DACUM, PK-U3); tidak pernah untuk 5xx tak terduga
    const details = expected && err.details ? { details: err.details } : {};
    res.status(status).json({ error: { code: err.code || 'INTERNAL', message, ...details } });
  };
}

const errorHandler = createErrorHandler();

module.exports = {
  HttpError, unauthorized, forbidden, notFound, badRequest, conflict, tooManyRequests,
  errorHandler, createErrorHandler, requestId, aiFailureLine, logAiFailure,
};
