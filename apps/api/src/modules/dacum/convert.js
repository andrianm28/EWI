'use strict';
// PK-U3 Paket DACUM (docs/designs/pk-u3-paket-dacum.md bagian 6 dan 6.5): DACUM mentah -> Paket.
// Form DACUM ETA dikenali tanpa AI; format lain lewat agen AI bila flag dna.dacum_agent menyala.
// Hasil keduanya selalu lewat writePackage -> readSheets -> readPackage, satu jalur validasi dengan unggahan biasa.
const { HttpError } = require('../../core/errors');
const { AI_ERRORS } = require('../../ai/errors');
const { parseDacumPackage } = require('../../ai/prompts');
const { readSheets, writePackage } = require('./workbook');
const { recognizeEta, LEVELS } = require('./eta-format');
const { readPackage } = require('./package');

const MAX_TEXT = 150000;
const UNRECOGNIZED = 'Format DACUM tidak dikenali. Pakai template Paket DACUM atau minta ETA mengaktifkan pengubah AI.';

const cellText = (x) => {
  if (x === null || x === undefined) return '';
  if (x instanceof Date) return x.toISOString().slice(0, 10);
  return String(x).replace(/\s+/g, ' ').trim();
};

/** Lembar -> teks untuk AI: "## nama" lalu satu baris per baris berisi, sel dipisah tab; lembar kosong dibuang. */
function sheetsText(sheets) {
  return sheets.filter((s) => s.grid.length)
    .map((s) => [`## ${s.name}`, ...s.grid.map((r) => r.vals.map(cellText).filter(Boolean).join('\t')).filter(Boolean)].join('\n'))
    .join('\n\n');
}

/**
 * buffer: XLSX DACUM mentah. jobRole: nama jabatan pilihan pengguna (menimpa jabatan apa pun di DACUM/keluaran AI).
 * ai: penyedia AI (convertDacum). agentOn: flag dna.dacum_agent.
 * Return { method: 'eta'|'ai', pkg, sheets (workbook paket terurai), usage }.
 */
async function convertDacum({ buffer, jobRole, ai, agentOn, onUsage }) {
  const raw = await readSheets(buffer);
  let method = 'eta'; let pkg = recognizeEta(raw, { jobRole }); let usage = [];
  if (!pkg) {
    if (!agentOn) throw Object.assign(new HttpError(422, 'DACUM_UNRECOGNIZED', UNRECOGNIZED), { method: null });
    const text = sheetsText(raw);
    if (text.length > MAX_TEXT) throw Object.assign(new HttpError(413, 'DACUM_TOO_LARGE', `Isi DACUM terlalu panjang untuk diubah AI (lebih dari ${MAX_TEXT.toLocaleString('id-ID')} karakter). Pecah per jabatan atau pakai template Paket DACUM.`), { method: 'ai' });
    method = 'ai';
    // pencatatan biaya tidak boleh menggagalkan atau menyamarkan hasil AI (review egm diff)
    const record = async (u) => {
      if (!onUsage || !u || !u.length) return;
      try { await onUsage(u); } catch (err) { console.error('dacum convert: gagal mencatat pemakaian AI', err); }
    };
    let out;
    try { out = await ai.convertDacum({ sheetsText: text, jobRole }); } catch (e) {
      await record(e.usage);
      if (e instanceof HttpError) throw Object.assign(e, { method });
      throw Object.assign(AI_ERRORS.unavailable(), { method, cause: e });
    }
    usage = out.usage || [];
    await record(usage);
    try { pkg = parseDacumPackage(out.package); } catch {
      throw Object.assign(AI_ERRORS.badOutput('Paket DACUM'), { method });
    }
  }
  pkg.jobRole = { ...(pkg.jobRole || {}), name: jobRole };
  // spek 4: Ubah DACUM tanpa jenjang memakai Junior/Senior/Lead (bawaan di server, bukan hanya di prompt)
  if (!pkg.levels || !pkg.levels.length) pkg.levels = LEVELS.map((l) => ({ ...l }));
  const sheets = await readSheets(await writePackage(pkg));
  return { method, pkg: readPackage(sheets).pkg, sheets, usage };
}

module.exports = { convertDacum, sheetsText, MAX_TEXT };
