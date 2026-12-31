'use strict';
// B6 Wawancara akar masalah: langkah ringkasan temuan yang diperiksa karyawan (docs/designs/b6-wawancara-akar-masalah.md).
// Fungsi murni tanpa DB.
const { isExpired } = require('./invitation');
const { isImpactLabel } = require('./focus-impact');
const { basisOf } = require('../tna/finding-basis');

const MAX_RESTARTS = 2;
const SHORT_SESSION_QUESTIONS = 5; // durasi 15 menit (A10)
const NOTE_MIN = 10;
const NOTE_MAX = 1000;
const AI_LABEL = 'ELGOS-AI'; // ID model tidak dikirim ke karyawan (A11)

/** Langkah stepper yang sedang aktif untuk sesi ini. */
function stepOf(session, now = new Date()) {
  if (session.status === 'scheduled') return isExpired(session.inviteExpiresAt, now) ? 'expired' : 'consent';
  if (session.status === 'in_progress') return session.summaryAt ? 'summary' : 'chat';
  if (session.status === 'completed') return 'done';
  return 'closed';
}

/**
 * Apakah karyawan memeriksa ringkasan temuannya (A9):
 * confirmed = dikirim "sesuai"; disputed = dikirim dengan catatan tidak sesuai; unchecked = sesi selesai tanpa
 * konfirmasi karyawan (ditutup HR, atau alur tanpa langkah ringkasan); pending = ringkasan sudah dibuat, belum
 * diputuskan; not_applicable = belum ada ringkasan atau tidak ada sesi.
 */
function summaryStateOf(session) {
  if (!session) return 'not_applicable';
  if (session.summaryConfirmedAt) return session.summaryDisputed ? 'disputed' : 'confirmed';
  if (session.status === 'completed') return 'unchecked';
  return session.summaryAt ? 'pending' : 'not_applicable';
}

/** Batas atas jumlah pertanyaan AI: sesi 15 menit paling banyak 5, selain itu batas konfigurasi. */
function questionLimit(session, aiConfig = {}) {
  const max = aiConfig.maxQuestions || 8;
  return session && session.durationMinutes === 15 ? Math.min(SHORT_SESSION_QUESTIONS, max) : max;
}

/** Temuan untuk layar karyawan: judul, rincian, kategori, keyakinan. ID kompetensi/target tidak ikut (A3). */
function publicSummary(findings, { basis = false } = {}) {
  return (findings || []).map((f) => {
    const out = {
      title: f.title, detail: f.detail ?? null, category: f.category,
      confidence: typeof f.confidence === 'number' && Number.isFinite(f.confidence) ? f.confidence : null,
    };
    // UAT 11: karyawan melihat dasar temuan yang sama dengan HR; batas keyakinan hanya untuk HR
    return basis ? { ...out, basis: basisOf(f) } : out;
  });
}

// A11: daftar putih kolom sesi untuk semua peran yang boleh melihat sesi. Kolom baru di store tidak ikut otomatis.
const SHARED_FIELDS = [
  'id', 'projectId', 'submodule', 'intervieweeId', 'jobRoleId', 'status', 'mode', 'consentAt', 'consentVersion', 'triggerRecordIds',
  'startedAt', 'endedAt', 'inviteExpiresAt', 'inviteExtendedCount', 'durationMinutes', 'focusKind', 'focusLabel', 'focusMetricType', 'assignedBy', 'assignedByName',
];

/**
 * Sesi untuk respons GET (A11). Kolom ringkasan mentah dibuang; semua peran mendapat `step`.
 * Orang yang diwawancarai mendapat tambahan untuk stepper dan footer audit.
 */
function sessionView(session, { interviewee = false, hr = false, answerCount = 0, aiConfig = {}, now = new Date() } = {}) {
  const view = {};
  for (const k of SHARED_FIELDS) if (session[k] !== undefined) view[k] = session[k];
  view.focusImpact = isImpactLabel(session.focusLabel);
  view.step = stepOf(session, now);
  // B8, RV-1.4: penarikan persetujuan dan sikap karyawan atas ringkasannya hanya untuk yang diwawancarai dan HR. Atasan
  // melihat status wawancaranya saja, seperti yang tertulis di teks persetujuan (UU PDP: bebas dari tekanan atasan).
  if (interviewee || hr) {
    if (session.consentWithdrawnAt !== undefined) view.consentWithdrawnAt = session.consentWithdrawnAt;
    view.summaryState = summaryStateOf(session);
  }
  if (!interviewee) return view;
  const restartCount = session.restartCount || 0;
  return {
    ...view, answerCount, questionLimit: questionLimit(session, aiConfig), restartCount, restartsLeft: Math.max(0, MAX_RESTARTS - restartCount),
    summaryAt: session.summaryAt || null, summaryConfirmedAt: session.summaryConfirmedAt || null,
    aiLabel: AI_LABEL, sessionCode: String(session.id).slice(0, 8).toUpperCase(),
  };
}

/** Baris daftar sesi: consentWithdrawnAt dibuang kecuali untuk HR dan sesi milik pengguna sendiri (aturan sessionView). */
function listView(rows, { userId, hr }) {
  return rows.map((row) => {
    const r = { ...row, focusImpact: isImpactLabel(row.focusLabel) };
    if (hr || r.intervieweeId === userId) return r;
    const { consentWithdrawnAt, ...rest } = r; // eslint-disable-line no-unused-vars
    return rest;
  });
}

/** Body konfirmasi: { accurate?: boolean, note?: string }. Tidak sesuai wajib bercatatan (A5b). */
function parseConfirmation(body) {
  const b = body || {};
  if (b.accurate === undefined || b.accurate === true) return { disputed: false, note: null };
  if (b.accurate !== false) return null;
  const note = typeof b.note === 'string' ? b.note.trim() : '';
  if (note.length < NOTE_MIN || note.length > NOTE_MAX) return null;
  return { disputed: true, note };
}

module.exports = {
  MAX_RESTARTS, SHORT_SESSION_QUESTIONS, NOTE_MIN, NOTE_MAX, AI_LABEL, stepOf, summaryStateOf, questionLimit, publicSummary, sessionView, listView, parseConfirmation,
};
