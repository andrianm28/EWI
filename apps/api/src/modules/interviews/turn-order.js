'use strict';
// RV-1.29 (G1-4): jawaban menyebut giliran terakhir yang dilihat klien (`afterTurnId`), supaya kiriman ulang tidak
// tersimpan sebagai jawaban pertanyaan berikutnya. Spek docs/designs/rv-1-29-jawaban-ganda.md.
const { badRequest, HttpError } = require('../../core/errors');

const BIGINT_MAX = 9223372036854775807n;

/**
 * afterTurnId dari body: undefined bila tidak dikirim (perilaku lama), null bila sesi belum punya giliran, selain itu
 * string kanonik id giliran (bigserial). Angka JSON hanya diterima bila bilangan bulat aman.
 */
function parseAfterTurnId(body) {
  if (!Object.prototype.hasOwnProperty.call(body, 'afterTurnId')) return undefined;
  const v = body.afterTurnId;
  if (v === null) return null;
  const s = typeof v === 'number' && Number.isSafeInteger(v) ? String(v) : v;
  if (typeof s !== 'string' || !/^[1-9]\d{0,18}$/.test(s) || BigInt(s) > BIGINT_MAX) {
    throw badRequest('afterTurnId harus id giliran (bilangan bulat positif) atau null');
  }
  return s;
}

/** Id giliran terakhir sebagai string, null bila belum ada giliran. */
const lastTurnId = (turns) => (turns.length ? String(turns[turns.length - 1].id) : null);

/**
 * 409 untuk jawaban yang tidak menjawab giliran terakhir. TURN_DUPLICATE bila giliran sesudah afterTurnId adalah
 * jawaban karyawan dengan teks yang sama (kiriman ulang yang sudah tersimpan); selain itu TURN_STALE (pertanyaan
 * berganti, mis. sesudah pindah mode atau ulangi di tab lain) dan klien mengembalikan teks ke kotak jawaban.
 */
function staleTurn(turns, afterTurnId, answer) {
  const i = afterTurnId === null ? -1 : turns.findIndex((t) => String(t.id) === afterTurnId);
  const next = turns[i + 1];
  const duplicate = (afterTurnId === null || i >= 0) && next && next.speaker === 'human' && (next.text === answer || next.originalText === answer);
  return duplicate
    ? new HttpError(409, 'TURN_DUPLICATE', 'Jawaban ini sudah tersimpan.')
    : new HttpError(409, 'TURN_STALE', 'Pertanyaan sudah berganti sebelum jawaban ini terkirim.');
}

module.exports = { parseAfterTurnId, lastTurnId, staleTurn };
