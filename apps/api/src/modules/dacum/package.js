'use strict';
// PK-U3 Paket DACUM (docs/designs/pk-u3-paket-dacum.md bagian 4-6): fungsi murni tanpa DB.
// readPackage: lembar workbook -> paket terstruktur + galat format/nilai per baris.
// planPackage: paket + keadaan jabatan saat ini -> rencana tulis + ringkasan + galat + peringatan.
const v = require('../imports/values');
const { suggestMapping } = require('../imports/mapping');
const { TIER_CHOICES, retiredError, retiredCodeError } = require('../imports/kinds/common');
const COMP = require('../imports/kinds/competencies').CHOICES;
const LI = require('../imports/kinds/li-modules').CHOICES;

const lower = (s) => v.text(s).replace(/\s+/g, ' ').toLowerCase();
const upper = (s) => v.text(s).replace(/\s+/g, ' ').toUpperCase();
const TIER_LABEL = 'basic, intermediate, atau advanced';

/** Lembar paket: label (dipakai di galat), sinonim nama lembar, wajib atau tidak, dan kolomnya. */
const SHEETS = {
  jabatan: {
    label: 'Jabatan', names: ['jabatan', 'job role'], required: true,
    fields: [
      { key: 'name', header: 'Job Role', required: true, aliases: ['jabatan', 'posisi', 'nama jabatan'] },
      { key: 'division', header: 'Divisi', aliases: ['departemen', 'unit', 'division'] },
      { key: 'description', header: 'Deskripsi', aliases: ['description', 'keterangan', 'job intent'] },
    ],
  },
  jenjang: {
    label: 'Jenjang', names: ['jenjang', 'level', 'jenjang karier'], required: true,
    fields: [
      { key: 'name', header: 'Jenjang', required: true, aliases: ['level', 'grade', 'jenjang karier'] },
      { key: 'order', header: 'Urutan', aliases: ['no', 'urutan jenjang', 'order'] },
      { key: 'programTier', header: 'Program Wajib', aliases: ['program', 'learning program', 'level program'] },
    ],
  },
  jobFunction: {
    label: 'Job Function', names: ['job function', 'jf', 'fungsi kerja'], required: false,
    fields: [
      { key: 'order', header: 'No', required: true, aliases: ['nomor', 'no jf', 'urutan'] },
      { key: 'name', header: 'Job Function', required: true, aliases: ['fungsi kerja', 'nama job function', 'duty'] },
    ],
  },
  kamus: {
    label: 'Kamus', names: ['kamus', 'kamus kompetensi'], required: true,
    fields: [
      { key: 'code', header: 'Kode', required: true, aliases: ['kode modul', 'kode kompetensi', 'code'] },
      { key: 'name', header: 'Kompetensi', required: true, aliases: ['nama kompetensi', 'competency', 'learning topic'] },
      { key: 'kind', header: 'Jenis', aliases: ['jenis kompetensi', 'kind', 'tipe'] },
      { key: 'stream', header: 'Rumpun', aliases: ['stream', 'kelompok', 'rumpun kompetensi', 'sub streaming'] },
      { key: 'programTier', header: 'Level Program', aliases: ['level', 'tingkat', 'tingkat program', 'bia'] },
      { key: 'careerLevel', header: 'Jenjang', aliases: ['jenjang karier', 'grade'] },
      { key: 'definition', header: 'Definisi', aliases: ['deskripsi', 'definition', 'learning objective'] },
      { key: 'indicators', header: 'Indikator', aliases: ['indikator perilaku', 'indicators'] },
      { key: 'requiredScore', header: 'Skor Minimal', aliases: ['skor minimum', 'target skor', 'required score', 'standar'] },
      { key: 'importance', header: 'Kepentingan', aliases: ['bobot', 'importance', 'prioritas'] },
      { key: 'stage', header: 'Tahap', aliases: ['tahap kerja', 'tahapan', 'stage'], stageLag: true },
      { key: 'jobFunctions', header: 'Job Function', aliases: ['jf', 'no jf', 'nomor job function'] },
    ],
  },
  modul: {
    label: 'Modul', names: ['modul', 'library modul', 'modul ksa', 'ksa', 'library modul (ksa)'], required: false,
    fields: [
      { key: 'code', header: 'Kode Modul', required: true, aliases: ['kode', 'module code', 'code'] },
      { key: 'itemKind', header: 'Tipe Butir', required: true, aliases: ['tipe', 'ksa', 'jenis butir', 'type'] },
      { key: 'itemText', header: 'Butir', required: true, aliases: ['butir ksa', 'item', 'uraian', 'context'] },
      { key: 'name', header: 'Nama Modul', aliases: ['nama', 'judul modul', 'module name'] },
      { key: 'level', header: 'Level', aliases: ['level program', 'tier'] },
      { key: 'stream', header: 'Rumpun', aliases: ['stream', 'kelompok'] },
      { key: 'objective', header: 'Tujuan', aliases: ['tujuan pembelajaran', 'objective', 'learning objective'] },
    ],
  },
};
const ORDER = ['jabatan', 'jenjang', 'jobFunction', 'kamus', 'modul'];

/** Grid lembar -> { headers, rows } (baris pertama berisi = judul). Judul kembar -> galat. */
function tableOf(grid) {
  if (!grid.length) return { headers: [], rows: [] };
  const width = grid.reduce((w, r) => Math.max(w, r.vals.length), 0);
  const headers = Array.from({ length: width }, (_, i) => (v.blank(grid[0].vals[i]) ? `Kolom ${i + 1}` : v.text(grid[0].vals[i])));
  if (new Set(headers.map(lower)).size !== headers.length) return { error: 'Judul kolom tidak boleh kembar' };
  const rows = grid.slice(1).map(({ n, vals }) => {
    const o = { __row: n };
    headers.forEach((h, c) => { o[h] = vals[c] === undefined ? null : vals[c]; });
    return o;
  });
  return { headers, rows };
}

/** Baris lembar -> objek berkunci field, atau galat kolom wajib. */
function readTable(sheetDef, grid, opts) {
  const fields = sheetDef.fields.filter((f) => !f.stageLag || opts.stageLag);
  const t = tableOf(grid);
  if (t.error) return { error: t.error };
  const mapping = suggestMapping(t.headers, fields);
  const missing = fields.filter((f) => f.required && !mapping[f.key]).map((f) => f.header);
  if (missing.length) return { error: `Kolom wajib tidak ada: ${missing.join(', ')}` };
  const columns = new Set(Object.keys(mapping).filter((k) => mapping[k]));
  const rows = t.rows.map((r) => {
    const o = { row: r.__row };
    for (const [k, h] of Object.entries(mapping)) o[k] = h ? r[h] : null;
    return o;
  });
  return { rows, columns };
}

const list = (s) => v.text(s).split(/[;\n]/).map((x) => x.trim()).filter(Boolean);

/**
 * sheets: [{ name, grid: [{ n, vals }] }] dari workbook.
 * opts.stageLag: kolom Tahap dibaca (flag tna.stage_lag).
 * Return { pkg, errors: [{ sheet, row, message }] }.
 */
function readPackage(sheets, opts = {}) {
  const errors = [];
  const tables = {};
  for (const key of ORDER) {
    const def = SHEETS[key];
    const found = sheets.find((s) => def.names.includes(lower(s.name)));
    if (!found) {
      if (def.required) errors.push({ sheet: def.label, row: null, message: `Lembar ${def.label} tidak ada di berkas` });
      tables[key] = { rows: [], columns: new Set() };
      continue;
    }
    const t = readTable(def, found.grid, opts);
    if (t.error) { errors.push({ sheet: def.label, row: null, message: t.error }); tables[key] = null; continue; }
    tables[key] = t;
  }
  const err = (key, row, message) => errors.push({ sheet: SHEETS[key].label, row, message });
  const pkg = { jobRole: null, levels: [], jobFunctions: [], competencies: [], modules: [], kamusColumns: new Set() };

  // Jabatan: tepat satu baris
  if (tables.jabatan) {
    const rows = tables.jabatan.rows;
    if (rows.length !== 1) err('jabatan', null, 'Lembar Jabatan harus berisi tepat satu jabatan');
    else {
      const r = rows[0]; const name = v.text(r.name);
      if (!name) err('jabatan', r.row, 'Job Role wajib diisi');
      else if (name.length > 255) err('jabatan', r.row, 'Job Role maksimal 255 karakter');
      else pkg.jobRole = { name, division: v.text(r.division) || null, description: v.text(r.description) || null };
    }
  }

  // Jenjang: urut Urutan (kosong = urutan baris)
  if (tables.jenjang) {
    const seen = new Set(); const levels = [];
    tables.jenjang.rows.forEach((r, i) => {
      const name = v.text(r.name);
      if (!name) return err('jenjang', r.row, 'Jenjang wajib diisi');
      if (name.length > 64) return err('jenjang', r.row, 'Jenjang maksimal 64 karakter');
      if (seen.has(lower(name))) return err('jenjang', r.row, `Jenjang ${name} muncul lebih dari sekali`);
      seen.add(lower(name));
      const order = v.blank(r.order) ? null : v.integer(r.order);
      if (order !== null && !(order >= 1)) return err('jenjang', r.row, 'Urutan harus bilangan bulat mulai 1');
      const programTier = v.blank(r.programTier) ? null : v.choice(r.programTier, TIER_CHOICES);
      if (!v.blank(r.programTier) && !programTier) return err('jenjang', r.row, `Program Wajib harus ${TIER_LABEL}`);
      levels.push({ name, order, programTier, row: r.row, i });
    });
    if (!levels.length && !errors.some((e) => e.sheet === 'Jenjang')) err('jenjang', null, 'Lembar Jenjang belum berisi jenjang');
    pkg.levels = levels.sort((a, b) => (a.order ?? a.i + 1) - (b.order ?? b.i + 1) || a.i - b.i)
      .map(({ name, programTier, row }) => ({ name, programTier, row }));
  }

  // Job function
  if (tables.jobFunction) {
    const orders = new Set(); const names = new Set();
    for (const r of tables.jobFunction.rows) {
      const name = v.text(r.name); const order = v.integer(r.order);
      if (v.blank(r.order) || !name) { err('jobFunction', r.row, 'No dan Job Function wajib diisi'); continue; }
      if (!(order >= 1 && order <= 999)) { err('jobFunction', r.row, 'No harus bilangan bulat 1-999'); continue; }
      if (name.length > 255) { err('jobFunction', r.row, 'Job Function maksimal 255 karakter'); continue; }
      if (orders.has(order)) { err('jobFunction', r.row, `No ${order} muncul lebih dari sekali`); continue; }
      if (names.has(lower(name))) { err('jobFunction', r.row, 'Job Function muncul lebih dari sekali'); continue; }
      orders.add(order); names.add(lower(name));
      pkg.jobFunctions.push({ order, name, row: r.row });
    }
  }

  // Kamus: satu baris = satu kompetensi; aturan nilai sama dengan impor Kamus kompetensi
  if (tables.kamus) {
    pkg.kamusColumns = tables.kamus.columns;
    const codes = new Set(); const names = new Set();
    for (const r of tables.kamus.rows) {
      const code = v.text(r.code); const name = v.text(r.name);
      if (!code || !name) { err('kamus', r.row, 'Kode dan Kompetensi wajib diisi'); continue; }
      if (code.length > 32) { err('kamus', r.row, 'Kode maksimal 32 karakter'); continue; }
      if (codes.has(lower(code))) { err('kamus', r.row, `Kode ${code} muncul lebih dari sekali`); continue; }
      codes.add(lower(code));
      if (name.length > 255) { err('kamus', r.row, 'Kompetensi maksimal 255 karakter'); continue; }
      // T4: nama yang sama boleh dipakai satu kompetensi per jenjang
      const nameKey = `${lower(name)}|${lower(r.careerLevel)}`;
      if (names.has(nameKey)) { err('kamus', r.row, `Kompetensi "${name}" muncul lebih dari sekali${v.blank(r.careerLevel) ? '' : ' di jenjang yang sama'}`); continue; }
      names.add(nameKey);
      const kind = v.blank(r.kind) ? 'job' : v.choice(r.kind, COMP.KIND_CHOICES);
      if (!kind) { err('kamus', r.row, 'Jenis harus jabatan atau inti'); continue; }
      const programTier = v.blank(r.programTier) ? null : v.choice(r.programTier, TIER_CHOICES);
      if (!v.blank(r.programTier) && !programTier) { err('kamus', r.row, `Level Program harus ${TIER_LABEL}`); continue; }
      // sel kosong = tidak diisi (null): kompetensi baru memakai bawaan 3, kompetensi lama tidak ditimpa (code review)
      const requiredScore = v.blank(r.requiredScore) ? null : v.integer(r.requiredScore);
      if (requiredScore !== null && !(requiredScore >= 0 && requiredScore <= 4)) { err('kamus', r.row, 'Skor Minimal harus bilangan bulat 0-4'); continue; }
      const importance = v.blank(r.importance) ? null : v.integer(r.importance);
      if (importance !== null && !(importance >= 1 && importance <= 5)) { err('kamus', r.row, 'Kepentingan harus bilangan bulat 1-5'); continue; }
      const stream = v.text(r.stream) || null;
      if (stream && stream.length > 64) { err('kamus', r.row, 'Rumpun maksimal 64 karakter'); continue; }
      const stage = v.blank(r.stage) ? null : v.choice(r.stage, COMP.STAGE_CHOICES);
      if (!v.blank(r.stage) && !stage) { err('kamus', r.row, 'Tahap harus Plan, Organize, Implement, Monitor, atau Evaluate'); continue; }
      let jobFunctions = null;
      if (!v.blank(r.jobFunctions)) {
        const nums = list(String(r.jobFunctions).replace(/,/g, ';')).map((s) => v.integer(s.replace(/^jf\s*/i, '')));
        if (!nums.length || nums.some((n) => Number.isNaN(n))) { err('kamus', r.row, 'Job Function berisi nomor, pisahkan dengan titik koma'); continue; }
        jobFunctions = [...new Set(nums)];
      }
      pkg.competencies.push({
        code, name, kind, stream, programTier, careerLevel: v.text(r.careerLevel) || null, definition: v.text(r.definition) || null,
        indicators: list(r.indicators), requiredScore, importance, stage, jobFunctions, row: r.row,
      });
    }
  }

  // Modul: satu baris = satu butir; atomik per modul (pola impor Library modul)
  if (tables.modul) {
    const groups = new Map();
    for (const r of tables.modul.rows) {
      const code = upper(r.code);
      if (!code) { err('modul', r.row, 'Kode Modul wajib diisi'); continue; }
      groups.set(code, [...(groups.get(code) || []), r]);
    }
    for (const [code, rows] of groups) {
      const first = rows[0];
      if (code.length > 32) { err('modul', first.row, 'Kode Modul maksimal 32 karakter'); continue; }
      const level = v.blank(first.level) ? null : v.choice(first.level, LI.LEVEL_CHOICES);
      if (!v.blank(first.level) && !level) { err('modul', first.row, `Level modul ${code} harus ${TIER_LABEL} (baris pertama modul)`); continue; }
      const items = []; const seen = new Set(); let bad = false;
      for (const r of rows) {
        const kind = v.choice(r.itemKind, LI.KIND_CHOICES);
        const text = v.text(r.itemText);
        let msg = null;
        if (!kind) msg = 'Tipe Butir harus K, S, atau A (Knowledge, Skill, Attitude)';
        else if (!text) msg = 'Butir wajib diisi';
        else if (text.length > 1000) msg = 'Butir paling panjang 1000 karakter';
        else if (seen.has(`${kind}:${lower(text)}`)) msg = `Butir "${text.slice(0, 60)}" muncul lebih dari sekali di modul ${code}`;
        if (msg) { err('modul', r.row, msg); bad = true; continue; }
        seen.add(`${kind}:${lower(text)}`);
        items.push({ kind, text });
      }
      if (bad) continue;
      pkg.modules.push({ code, name: v.text(first.name) || null, level, stream: v.text(first.stream).replace(/\s+/g, ' ') || null, objective: v.text(first.objective) || null, items, row: first.row });
    }
  }
  return { pkg, errors };
}

/** Keadaan kosong (jabatan baru, tenant tanpa data). */
function emptySnapshot() {
  return { jobRole: null, jobFunctions: [], competencies: [], modules: new Map(), liEnabled: true };
}

const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const counter = () => ({ created: 0, updated: 0, unchanged: 0 });
// Kolom kamus yang dibandingkan dengan kompetensi yang ada (kosong di paket = tidak diubah)
const COMPARED = ['name', 'definition', 'indicators', 'requiredScore', 'importance', 'stream', 'programTier', 'stage'];

/**
 * RV-3.17: pisahkan baris kamus dan modul yang menunjuk kompetensi pensiun. Dilewati dengan peringatan, bukan galat: satu
 * galat membatalkan seluruh paket, sedangkan workbook klien tidak tahu keputusan pensiun di ELGOS.
 * known: kompetensi jabatan ini (retired = pensiun). levelByName: jenjang yang sudah ada.
 * Return { competencies, modules } yang diproses, skipped (baris kamus yang dilewati), dan warnings.
 */
function skipRetired(pkg, known, levelByName) {
  const out = { competencies: [], modules: [], skipped: [], warnings: [] };
  const retired = known.filter((c) => c.retired); const active = known.filter((c) => !c.retired);
  const withCode = (rows, code) => rows.find((x) => x.code && upper(x.code) === upper(code));
  const names = new Map(); // kode baris yang dilewati -> nama kompetensi pensiunnya
  for (const c of pkg.competencies) {
    // jenjang baru atau tidak dikenal tidak mungkin milik kompetensi yang sudah ada
    const level = c.careerLevel ? levelByName.get(lower(c.careerLevel)) : { id: null };
    const sameName = (rows) => level && rows.find((x) => lower(x.name) === lower(c.name) && (x.careerLevelId || null) === level.id);
    const owner = withCode(retired, c.code);
    const found = owner || (!withCode(active, c.code) && !sameName(active) && sameName(retired));
    if (!found) { out.competencies.push(c); continue; }
    names.set(upper(c.code), found.name);
    out.skipped.push(c);
    const codeOnly = owner && (lower(owner.name) !== lower(c.name) || sameName(active));
    out.warnings.push({ sheet: 'Kamus', row: c.row, message: codeOnly ? retiredCodeError(c.code, owner.name) : retiredError(found.name) });
  }
  for (const m of pkg.modules) {
    const name = names.get(m.code) || (withCode(retired, m.code) || {}).name;
    if (name) out.warnings.push({ sheet: 'Modul', row: m.row, message: `Modul ${m.code} dilewati. ${retiredError(name)}` });
    else out.modules.push(m);
  }
  return out;
}

/**
 * pkg: hasil readPackage tanpa galat. snap: keadaan jabatan (stores.dacum.snapshot).
 * Return { plan, summary, errors, warnings, sample }.
 */
function planPackage(input, snap) {
  let pkg = input;
  const errors = []; const warnings = [];
  const err = (sheet, row, message) => errors.push({ sheet, row, message });
  const warn = (sheet, row, message) => warnings.push({ sheet, row, message });
  const role = snap.jobRole;
  const summary = { jobRole: role ? 'ada' : 'baru', levels: counter(), jobFunctions: counter(), competencies: counter(), modules: counter(), items: 0, pendingApproval: 0 };
  const plan = {
    jobRole: role ? { id: role.id } : { create: pkg.jobRole },
    levels: { add: [], tier: [] }, jobFunctions: { create: [], rename: [] },
    competencies: { create: [], update: [] }, modules: [],
  };
  if (role && pkg.jobRole && (pkg.jobRole.division || null) !== (role.division || null) && pkg.jobRole.division) {
    warn('Jabatan', null, `Divisi di paket (${pkg.jobRole.division}) berbeda dengan jabatan yang ada (${role.division || 'kosong'}); divisi tidak diubah`);
  }
  if (role && pkg.jobRole && pkg.jobRole.description && pkg.jobRole.description !== (role.description || null)) {
    warn('Jabatan', null, 'Deskripsi di paket berbeda dengan jabatan yang ada; deskripsi tidak diubah');
  }

  // --- Jenjang: hanya tambah di atas jenjang tertinggi ---
  const existing = role ? [...role.levels].sort((a, b) => a.levelOrder - b.levelOrder) : [];
  const levelByName = new Map(existing.map((l) => [lower(l.name), l]));
  const top = existing[existing.length - 1];
  let nextOrder = top ? top.levelOrder + 1 : 0;
  // Review egm diff: jabatan berjenjang L1/L2 + paket Junior/Senior/Lead tidak boleh diam-diam menjadi 5 jenjang
  if (existing.length && pkg.levels.length && !pkg.levels.some((l) => levelByName.has(lower(l.name)))) {
    err('Jenjang', null, `Nama jenjang di paket (${pkg.levels.map((l) => l.name).join(', ')}) tidak cocok dengan jenjang jabatan (${existing.map((l) => l.name).join(', ')}); samakan namanya di lembar Jenjang`);
    pkg = { ...pkg, levels: [] };
  }
  let lastExistingOrder = -1;
  for (const l of pkg.levels) {
    const found = levelByName.get(lower(l.name));
    if (found) {
      if (found.levelOrder < lastExistingOrder) { err('Jenjang', l.row, `Urutan jenjang ${l.name} berbeda dengan jabatan yang ada (${existing.map((x) => x.name).join(', ')})`); continue; }
      lastExistingOrder = found.levelOrder;
      if (l.programTier && l.programTier !== found.requiredProgramTier) {
        plan.levels.tier.push({ id: found.id, programTier: l.programTier });
        warn('Jenjang', l.row, `Program Wajib jenjang ${found.name} berubah dari ${found.requiredProgramTier || 'kosong'} ke ${l.programTier}`);
        summary.levels.updated += 1;
      } else summary.levels.unchanged += 1;
    } else {
      // jenjang baru di bawah jenjang lama yang masih akan muncul -> sisip di tengah
      const later = pkg.levels.slice(pkg.levels.indexOf(l) + 1).some((x) => levelByName.has(lower(x.name)));
      if (existing.length && later) { err('Jenjang', l.row, `Jenjang baru "${l.name}" hanya bisa ditambah di atas jenjang tertinggi (${top.name}); ubah urutan lewat layar DNA`); continue; }
      plan.levels.add.push({ name: l.name, order: nextOrder, programTier: l.programTier });
      nextOrder += 1;
      summary.levels.created += 1;
    }
  }
  const levelKnown = (name) => levelByName.get(lower(name)) || (pkg.levels.some((l) => lower(l.name) === lower(name)) ? { id: null, name } : null);

  // --- Job function ---
  const fnByOrder = new Map(snap.jobFunctions.map((f) => [f.order, f]));
  const fnOrderByName = new Map(snap.jobFunctions.map((f) => [lower(f.name), f.order]));
  for (const f of pkg.jobFunctions) {
    const owner = fnOrderByName.get(lower(f.name));
    if (owner !== undefined && owner !== f.order) { err('Job Function', f.row, `Nama "${f.name}" sudah dipakai job function lain di jabatan ini`); continue; }
    const found = fnByOrder.get(f.order);
    if (!found) { plan.jobFunctions.create.push({ order: f.order, name: f.name }); summary.jobFunctions.created += 1; continue; }
    if (lower(found.name) === lower(f.name)) { summary.jobFunctions.unchanged += 1; continue; }
    plan.jobFunctions.rename.push({ id: found.id, name: f.name });
    warn('Job Function', f.row, `Nama job function ${f.order} berubah; pemetaan kompetensinya tetap`);
    summary.jobFunctions.updated += 1;
  }
  const fnKnown = (n) => fnByOrder.has(n) || pkg.jobFunctions.some((f) => f.order === n);

  // --- Kompetensi --- (RV-3.17: aturan di bawah hanya melihat kompetensi aktif)
  const { skipped, warnings: retiredWarnings, ...kept } = skipRetired(pkg, snap.competencies, levelByName);
  pkg = { ...pkg, ...kept };
  warnings.push(...retiredWarnings);
  const active = snap.competencies.filter((c) => !c.retired);
  const byCode = new Map(active.filter((c) => c.code).map((c) => [lower(c.code), c]));
  // nama + jenjang (T4: satu kompetensi bernama sama per jenjang)
  const nameKey = (name, levelId) => `${lower(name)}|${levelId || ''}`;
  const byName = new Map(active.map((c) => [nameKey(c.name, c.careerLevelId), c]));
  const levelName = (id) => (existing.find((l) => l.id === id) || {}).name;
  let assessedChanged = 0;
  const status = new Map(skipped.map((c) => [c, 'dilewati']));
  for (const c of pkg.competencies) {
    const before = errors.length;
    let levelId = null;
    if (c.careerLevel) {
      const lvl = levelKnown(c.careerLevel);
      if (!lvl) err('Kamus', c.row, `Jenjang "${c.careerLevel}" tidak ada di lembar Jenjang`);
      else levelId = lvl.id || `new:${lower(c.careerLevel)}`;
    }
    const badFn = (c.jobFunctions || []).find((n) => !fnKnown(n));
    if (badFn !== undefined) err('Kamus', c.row, `Job function nomor ${badFn} tidak ada`);
    if (c.kind === 'core' && c.jobFunctions) err('Kamus', c.row, 'Job Function hanya untuk kompetensi jabatan');
    let found = byCode.get(lower(c.code)); let byNameMatch = false;
    if (!found) {
      const n = byName.get(nameKey(c.name, levelId));
      if (n && n.code) err('Kamus', c.row, `Kompetensi "${c.name}" sudah ada dengan kode ${n.code}; ubah kodenya lewat layar kamus`);
      else if (n) { found = n; byNameMatch = true; }
    } else if (lower(found.name) !== lower(c.name) && byName.has(nameKey(c.name, levelId)) && byName.get(nameKey(c.name, levelId)).id !== found.id) {
      err('Kamus', c.row, `Kompetensi "${c.name}" sudah ada dengan kode lain; nama tidak bisa dipakai dua kompetensi`);
    }
    if (found) {
      if (pkg.kamusColumns.has('careerLevel') && (found.careerLevelId || null) !== levelId) {
        err('Kamus', c.row, `Kompetensi ${c.code} sudah ada ${found.careerLevelId ? `dengan jenjang ${levelName(found.careerLevelId)}` : 'tanpa jenjang'}; jenjang tidak diubah lewat paket`);
      }
      if (found.kind !== c.kind && pkg.kamusColumns.has('kind')) err('Kamus', c.row, `Kompetensi ${c.code} sudah ada sebagai kompetensi ${found.kind === 'core' ? 'inti' : 'jabatan'}; jenis tidak diubah lewat paket`);
    }
    if (errors.length > before) continue;
    if (!found) {
      plan.competencies.create.push({ ...c, requiredScore: c.requiredScore ?? 3, importance: c.importance ?? 3, careerLevelRef: c.careerLevel ? lower(c.careerLevel) : null, row: undefined });
      summary.competencies.created += 1; summary.pendingApproval += 1; status.set(c, 'baru');
      continue;
    }
    const patch = {};
    for (const k of COMPARED) {
      if (!pkg.kamusColumns.has(k)) continue;
      const val = c[k];
      if (val === null || (Array.isArray(val) && !val.length)) continue;
      const same = Array.isArray(val) ? sameList(val, found[k] || []) : val === found[k];
      if (!same) patch[k] = val;
    }
    if (byNameMatch) patch.code = c.code;
    let jobFunctions = null;
    if (c.jobFunctions) {
      const now = (found.jobFunctionIds || []).map((id) => (snap.jobFunctions.find((f) => f.id === id) || {}).order).filter(Boolean).sort((a, b) => a - b);
      const want = [...c.jobFunctions].sort((a, b) => a - b);
      if (!sameList(now, want)) jobFunctions = want;
    }
    if (!Object.keys(patch).length && !jobFunctions) { summary.competencies.unchanged += 1; status.set(c, 'sama'); continue; }
    plan.competencies.update.push({ id: found.id, patch, jobFunctions });
    summary.competencies.updated += 1; status.set(c, 'diubah');
    if (Object.keys(patch).length) { summary.pendingApproval += 1; if (found.assessed) assessedChanged += 1; }
  }
  if (assessedChanged) warn('Kamus', null, `${assessedChanged} kompetensi yang sudah punya hasil asesmen ikut berubah; skor lama dibaca dengan definisi baru`);
  // RV-3.19: form DACUM tidak memuat dua angka ini, jadi tanpa peringatan bawaannya dikira pilihan SME
  const unfilled = [['Skor Minimal', 'requiredScore'], ['Kepentingan', 'importance']]
    .map(([header, k]) => [header, pkg.competencies.filter((c) => c[k] === null).length]).filter(([, n]) => n);
  if (unfilled.length) {
    warn('Kamus', null, `Belum diisi: ${unfilled.map(([header, n]) => `${header} di ${n} kompetensi`).join(', ')}. Kompetensi baru sementara memakai 3, angka kompetensi yang sudah ada tidak berubah. Lengkapi di lembar Kamus, lalu unggah lagi.`);
  }

  // --- Modul ---
  if (pkg.modules.length && snap.liEnabled === false) {
    err('Modul', null, 'Library modul butuh modul Learning Intervention yang aktif untuk organisasi ini');
  } else {
    const compByCode = new Map([...active.filter((c) => c.code).map((c) => [upper(c.code), c]), ...pkg.competencies.map((c) => [upper(c.code), c])]);
    for (const m of pkg.modules) {
      const comp = compByCode.get(m.code);
      const name = m.name || (comp && comp.name) || null;
      const level = m.level || (comp && comp.programTier) || null;
      if (!name) { err('Modul', m.row, `Nama Modul wajib diisi di baris pertama modul ${m.code}`); continue; }
      if (name.length > 255) { err('Modul', m.row, 'Nama Modul paling panjang 255 karakter'); continue; }
      if (!level) { err('Modul', m.row, `Level modul ${m.code} harus ${TIER_LABEL} (baris pertama modul)`); continue; }
      const stream = m.stream || (comp && comp.stream) || null;
      if (stream && stream.length > 128) { err('Modul', m.row, 'Rumpun paling panjang 128 karakter'); continue; }
      plan.modules.push({ code: m.code, name, level, stream, objective: m.objective || (comp && comp.definition) || null, items: m.items, competencyCode: comp ? comp.code : null });
      summary.items += m.items.length;
      const known = snap.modules.get(m.code);
      if (!known) { summary.modules.created += 1; continue; }
      const sameItems = Array.isArray(known.items) && known.items.length === m.items.length
        && known.items.every((it, i) => it.kind === m.items[i].kind && it.text === m.items[i].text);
      if (sameItems && known.name === name && known.level === level && (known.stream || null) === stream && (known.objective || null) === (m.objective || (comp && comp.definition) || null)) {
        summary.modules.unchanged += 1;
        continue;
      }
      summary.modules.updated += 1;
      const others = known.jobRoles.filter((jr) => !role || jr.id !== role.id).map((jr) => jr.name);
      if (others.length) warn('Modul', m.row, `Modul ${m.code} juga dipakai jabatan ${others.join(', ')}; butirnya ikut berubah untuk jabatan itu`);
    }
  }

  const sample = input.competencies.slice(0, 10).map((c) => ({ code: c.code, name: c.name, programTier: c.programTier, status: status.get(c) || 'galat' }));
  return { plan, summary, errors, warnings, sample };
}

module.exports = { readPackage, planPackage, emptySnapshot, tableOf, SHEETS };
