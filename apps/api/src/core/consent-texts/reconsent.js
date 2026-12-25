'use strict';
// RV-1.4 PR 3: setuju ulang, dipakai keempat modul wawancara. Spek: docs/designs/rv-1-4-pr3-setuju-ulang.md bagian 3.3, 3.4,
// dan 3.6.
const { HttpError } = require('../errors');

/** Kode galat pekerjaan AI yang tidak dijalankan karena lokasi AI server bukan yang disetujui karyawan. Diperiksa lagi tiap jam. */
const LOCATION_CHANGED = 'CONSENT_LOCATION_CHANGED';
const RECHECK_SECONDS = 3600;
/** Untuk HR yang mengulang analisis atau penilaian yang tertahan. */
const resultHeldError = () => new HttpError(409, LOCATION_CHANGED, 'Hasil wawancara ini menunggu persetujuan karyawannya, karena lokasi AI server sudah berganti. Minta karyawan membuka wawancaranya dan menyetujui teks yang baru. Analisisnya lalu berjalan sendiri.');

/**
 * Karyawan harus menyetujui teks yang berlaku sekarang sebelum jawabannya diproses lagi. Berlaku untuk wawancara yang sedang
 * berjalan, dan untuk yang sudah selesai bila `held()`: hasilnya tertahan. `session` null = belum ada wawancaranya.
 */
async function needsReconsent(consentTexts, session, held = async () => false) {
  return session?.status === 'in_progress' ? !(await consentTexts.stillAgreed(session.consentVersion)) : held();
}

/**
 * Langkah sesi dan teks persetujuannya, untuk respons sesi ke karyawan. `reconsent`: jawabannya baru diproses lagi setelah ia
 * menyetujui teks yang berlaku. Wawancara yang sudah selesai tetap di langkah terakhirnya.
 */
async function sessionConsent(consentTexts, { kind, step, reconsent }) {
  if (step !== 'consent' && !reconsent) return { step };
  return { step: step === 'done' ? step : 'consent', consentText: await consentTexts.current(kind), ...(reconsent && { reconsent }) };
}

/**
 * Menyimpan persetujuan atas teks yang berlaku untuk wawancara yang sudah berjalan atau selesai, dan mencatatnya di log audit
 * organisasi. Kode sebelumnya ditimpa, jadi riwayatnya hanya ada di log itu. Return kode teks yang baru.
 * store: punya renewConsent. session: { id, status, consentVersion } seperti yang dibaca. sent: kode yang dikirim karyawan.
 * andThen(transaction): pekerjaan lain yang harus tersimpan bersama persetujuannya.
 */
async function reconsent(req, { consentTexts, audit, store, kind, session, sent, resource, meta, andThen }) {
  const { code: consentVersion, textHash } = await consentTexts.agree(kind, sent);
  const renewed = await store.renewConsent(req.tenantId, session.id, { from: session.consentVersion, to: consentVersion, status: session.status }, {
    beforeCommit: async (transaction) => {
      await audit.record(req, 'create', resource, { ...meta, consentVersion, textHash, replaces: session.consentVersion ?? null }, { transaction });
      if (andThen) await andThen(transaction);
    },
  });
  if (!renewed) throw new HttpError(409, 'INVALID_STATE', 'Wawancara ini berubah di tempat lain. Muat ulang halaman.');
  return consentVersion;
}

module.exports = { needsReconsent, sessionConsent, reconsent, resultHeldError, LOCATION_CHANGED, RECHECK_SECONDS };
