'use strict';
// PK-U3 Paket DACUM (docs/designs/pk-u3-paket-dacum.md bagian 6.2): pengenal form DACUM buatan ETA (layout v2.x).
// Fungsi murni, tanpa AI. Hasilnya Paket yang tetap divalidasi ulang lewat readPackage (convert.js).

const text = (x) => (x === null || x === undefined ? '' : String(x).replace(/\s+/g, ' ').trim());
const key = (x) => text(x).toLowerCase();
const CODE_RE = /^([A-Z]{1,4})-([BIA])(\d+)$/;
const TIER = { B: 'basic', I: 'intermediate', A: 'advanced' };
const LEVELS = [{ name: 'Junior', programTier: 'basic' }, { name: 'Senior', programTier: 'intermediate' }, { name: 'Lead', programTier: 'advanced' }];
const KSA_HEADERS = ['level', 'course', 'ksa', 'context', 'coding', 'learning topic', 'learning objective'];

const findSheet = (sheets, name) => sheets.find((s) => key(s.name) === name);

/**
 * Job function dari Tool 1: sel angka pertama di baris (1 atau "1.0") yang diikuti teks di sel kanannya. Baris judul
 * tahap (1, 2, 3, ... berjajar) dilewati karena sel kanannya angka. Kolom JOB ROLE di kiri boleh berisi (sel gabungan).
 */
function jobFunctionsOf(sheet) {
  const out = new Map();
  for (const { vals } of sheet.grid) {
    const i = vals.findIndex((x) => /^\d{1,2}(\.0)?$/.test(text(x)));
    if (i < 0) continue;
    const name = text(vals[i + 1]);
    const order = Number(text(vals[i]).split('.')[0]);
    if (name.length >= 3 && !/^\d+(\.\d+)?$/.test(name) && order >= 1 && !out.has(order)) out.set(order, name);
  }
  return [...out].sort((a, b) => a[0] - b[0]).map(([order, name]) => ({ order, name }));
}

/** Nama kompetensi dari Tool 3 ("ST-B1 · Nama"). */
function roadMapNames(sheet) {
  const names = new Map();
  if (!sheet) return names;
  for (const { vals } of sheet.grid) {
    for (const cell of vals) {
      const m = text(cell).match(/^([A-Z]{1,4}-[BIA]\d+)\s*[·•\-–:]\s*(.+)$/);
      if (m && !names.has(m[1])) names.set(m[1], m[2].trim());
    }
  }
  return names;
}

/**
 * sheets: hasil readSheets. jobRole: nama jabatan pilihan pengguna (jabatan di form tidak dipakai).
 * Return Paket ({ jobRole, levels, jobFunctions, competencies, modules }) atau null bila bukan form DACUM ETA.
 */
function recognizeEta(sheets, { jobRole }) {
  const jcm = findSheet(sheets, 'tool 1 - jcm');
  const ksa = findSheet(sheets, 'tool 2 - lc ksa consolidation');
  if (!jcm || !ksa) return null;
  const headerAt = ksa.grid.findIndex((r) => KSA_HEADERS.every((h) => r.vals.some((x) => key(x) === h)));
  if (headerAt < 0) return null;
  const col = Object.fromEntries(ksa.grid[headerAt].vals.map((x, i) => [key(x), i]));
  const at = (vals, h) => (col[h] === undefined ? '' : text(vals[col[h]]));

  const jobFunctions = jobFunctionsOf(jcm);
  const known = new Set(jobFunctions.map((f) => f.order));
  const names = roadMapNames(findSheet(sheets, 'tool 3 - learning road map'));
  const byCode = new Map();
  for (const { vals } of ksa.grid.slice(headerAt + 1)) {
    const code = at(vals, 'course').toUpperCase();
    const m = code.match(CODE_RE);
    if (!m) continue;
    let c = byCode.get(code);
    if (!c) {
      c = { code, tier: TIER[m[2]], topic: '', objective: '', stream: '', contexts: new Map(), items: new Map(), fns: new Set() };
      byCode.set(code, c);
    }
    c.topic = c.topic || at(vals, 'learning topic');
    c.objective = c.objective || at(vals, 'learning objective');
    c.stream = c.stream || at(vals, 'sub streaming');
    const context = at(vals, 'context');
    const kind = at(vals, 'ksa').toUpperCase();
    if (context && !c.contexts.has(context.toLowerCase())) c.contexts.set(context.toLowerCase(), context);
    if (context && ['K', 'S', 'A'].includes(kind) && !c.items.has(`${kind}:${context.toLowerCase()}`)) c.items.set(`${kind}:${context.toLowerCase()}`, { kind, text: context });
    for (const part of at(vals, 'coding').split(/\/\/|[;,\s]+/)) {
      const n = Number((part.match(/^(\d+)\./) || [])[1]);
      if (known.has(n)) c.fns.add(n);
    }
  }
  if (!byCode.size) return null;

  const competencies = []; const modules = [];
  for (const c of byCode.values()) {
    const name = c.topic || names.get(c.code) || c.code;
    const stream = c.stream || null;
    const definition = c.objective || null;
    competencies.push({
      code: c.code, name, kind: 'job', stream, programTier: c.tier, careerLevel: null, definition,
      indicators: [...c.contexts.values()], requiredScore: null, importance: null, stage: null,
      jobFunctions: c.fns.size ? [...c.fns].sort((a, b) => a - b) : null,
    });
    if (c.items.size) modules.push({ code: c.code, name, level: c.tier, stream, objective: definition, items: [...c.items.values()] });
  }
  return { jobRole: { name: text(jobRole), division: null, description: null }, levels: LEVELS.map((l) => ({ ...l })), jobFunctions, competencies, modules };
}

module.exports = { recognizeEta, LEVELS };
