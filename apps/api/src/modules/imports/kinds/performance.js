'use strict';
// Kinerja OKR/KPI/SLA (RG-2, mis. ekspor HappyFive). Target merah = pemicu TNA.
// BT-26: tipe nilai angka, persen, rating, biner (ya/tidak), dan tenggat (tanggal; lebih awal lebih baik).
// PM-1 opsi B (★): kolom Arah + Toleransi per KPI. Nilai yang diisi menjadi aturan KPI tersimpan (lna_kpi_rules);
// kolom kosong memakai aturan tersimpan, lalu bawaan (lebih tinggi lebih baik, toleransi 0). Bila aturan
// berubah, status baris lama KPI itu dihitung ulang (C-8).
const v = require('../values');
const { projectProblem } = require('../../projects');
const { evaluate, effectiveRule, metricKey } = require('../../tna/performance');
const { EMPLOYEE_FIELDS, employeeFinder, employeeError, NOT_FOUND } = require('./common');

const METRIC_CHOICES = { okr: ['objective', 'key result', 'kr'], kpi: ['key performance indicator'], sla: ['service level', 'service level agreement'] };
const VALUE_TYPES = { angka: ['number', 'nilai', 'jumlah'], persen: ['persentase', 'percent', '%'], rating: ['skala', 'skor'], biner: ['ya/tidak', 'binary', 'boolean'], tenggat: ['deadline', 'tanggal', 'due date'] };
const DIRECTION_CHOICES = { higher: ['lebih tinggi lebih baik', 'naik', 'tinggi', 'max', 'maksimal'], lower: ['lebih rendah lebih baik', 'turun', 'rendah', 'min', 'minimal'] };
const DAY = 86400000;
// I-9: Target sebesar ini dengan Realisasi pecahan (0 < x < 1) dianggap persen yang tertulis sebagai pecahan
const FRACTION_TARGET_MIN = 50;
const idNum = (n) => n.toLocaleString('id-ID', { maximumFractionDigits: 4 });

/**
 * F4c: jenis untuk baris tanpa Jenis Metrik. Aturan tersimpan dan baris sebelumnya di berkas yang sama (fileRules)
 * dibaca bersama: okr bila ada aturan okr, atau bila tidak tepat satu jenis lain untuk nama itu.
 */
function typeForBlank(ruleMaps, key) {
  const has = (t) => ruleMaps.some((m) => m && m.has(`${t}|${key}`));
  if (has('okr')) return 'okr';
  const others = ['kpi', 'sla'].filter(has);
  return others.length === 1 ? others[0] : 'okr';
}

/** target/realisasi sesuai tipe nilai -> { target, actual, direction } atau { error }. */
function values(valueType, rawTarget, rawActual, direction, typeGiven = false) {
  if (valueType === 'biner') {
    const t = v.blank(rawTarget) ? 1 : v.binary(rawTarget);
    const a = v.binary(rawActual);
    if (t === null || a === null) return { error: 'Target/Realisasi biner harus ya atau tidak' };
    return { target: t, actual: a, direction: 'higher' };
  }
  if (valueType === 'tenggat') {
    const t = v.date(rawTarget); const a = v.date(rawActual);
    if (!t || !a) return { error: 'Target/Realisasi tenggat harus tanggal (2026-11-30 atau 30/11/2026)' };
    // disimpan sebagai nomor hari; lebih awal = lebih baik
    return { target: Math.round(t.getTime() / DAY), actual: Math.round(a.getTime() / DAY), direction: 'lower' };
  }
  const t = v.number(rawTarget); const a = v.number(rawActual);
  // UAT 23 Des (I-7): angka bersatuan ("72 tiket") ditolak dengan menyebut nilainya, bukan pesan umum
  for (const [label, raw, n] of [['Target', rawTarget, t], ['Realisasi', rawActual, a]]) {
    if (!Number.isFinite(n) && /^\s*-?\d[\d.,]*\s*[a-z]/i.test(v.text(raw))) return { error: `${label} "${v.text(raw)}" harus angka saja. Hapus satuannya (tulis di kolom Satuan bila perlu).` };
  }
  if (!Number.isFinite(t) || !Number.isFinite(a)) return { error: 'Target dan Realisasi harus angka' };
  // UAT 23 Des (I-9): Realisasi pecahan (0,72) terhadap Target besar hampir pasti persen yang tertulis sebagai pecahan
  // (CSV atau sel tanpa format %). Ditolak, bukan dinilai meleset jauh tanpa pesan. Kolom Tipe Nilai yang diisi = HR
  // sudah menyatakan jenis nilainya, jadi nilai kecil yang memang benar (mis. 0,5%) tetap bisa diimpor.
  if (!typeGiven && a > 0 && a < 1 && t >= FRACTION_TARGET_MIN) {
    return { error: `Realisasi ${idNum(a)} terlihat seperti pecahan dari Target ${idNum(t)}. Bila maksudnya persen, tulis ${idNum(Math.round(a * 1e6) / 1e4)}. Bila nilainya memang benar, isi kolom Tipe Nilai (mis. angka).` };
  }
  return { target: t, actual: a, direction };
}

module.exports = {
  key: 'tna_performance',
  label: 'Kinerja KPI/OKR/SLA',
  description: 'Target dan realisasi per karyawan (mis. ekspor HappyFive). Target yang tidak tercapai menjadi pemicu TNA.',
  submodules: ['tna'],
  // PK-U4: data karyawan, ditolak untuk Super Admin (fail closed)
  configData: false,
  VALUE_TYPES: Object.keys(VALUE_TYPES),
  // PK-U7 (D2): kolom wajib di depan (ID Karyawan/Email, Nama OKR, Target, Realisasi, Periode); sisanya opsional.
  // Urutan alias = prioritas pemetaan otomatis (mapping.js memakai alias pertama yang ada di berkas).
  fields: [
    ...EMPLOYEE_FIELDS,
    { key: 'name', header: 'Nama OKR', required: true, matchKey: false, aliases: ['nama metrik', 'key result', 'kr', 'goal', 'goal name', 'nama goal', 'nama okr', 'objective', 'okr', 'metrik', 'nama kpi', 'indikator'], example: 'Tiket P2 selesai tepat waktu', help: 'Satu baris per OKR/goal per karyawan (mis. ekspor HappyFive).' },
    { key: 'target', header: 'Target', required: true, aliases: ['target value', 'nilai target', 'target nilai'], example: 90 },
    { key: 'actual', header: 'Realisasi', required: true, aliases: ['aktual', 'actual', 'current value', 'current', 'actual value', 'achievement', 'pencapaian', 'capaian', 'nilai akhir', 'hasil akhir', 'progress'], example: 72, help: 'Bila ekspor hanya memberi persen capaian (progress), isi Target 100 dan Tipe Nilai persen.' },
    { key: 'period', header: 'Periode', aliases: ['period', 'quarter', 'kuartal', 'triwulan', 'cycle', 'siklus', 'bulan', 'q'], example: 'Q1 2026', help: 'Mis. Q1 2026 (disimpan 2026-Q1) atau 2026-11. Kuartal wajib bertahun. Kosong = memakai periode di layar impor.' },
    { key: 'metricType', header: 'Jenis Metrik', aliases: ['tipe metrik', 'metric type', 'jenis'], example: 'okr', help: 'Opsional: okr, kpi, atau sla. Kosong = okr (atau jenis aturan tersimpan untuk nama yang sama).' },
    { key: 'valueType', header: 'Tipe Nilai', aliases: ['tipe kpi', 'value type', 'satuan nilai'], example: 'angka', help: 'Opsional: angka (default), persen, rating, biner, atau tenggat.' },
    { key: 'direction', header: 'Arah', aliases: ['arah target', 'direction', 'polaritas'], example: 'lebih tinggi lebih baik', help: 'Opsional: lebih tinggi lebih baik atau lebih rendah lebih baik. Kosong = aturan tersimpan untuk metrik ini, lalu lebih tinggi lebih baik. Tenggat selalu lebih awal lebih baik.' },
    { key: 'tolerance', header: 'Toleransi', aliases: ['batas toleransi', 'tolerance', 'deviasi', 'toleransi meleset'], example: '', help: 'Opsional. Selisih dari target yang masih dianggap tercapai, dalam satuan target (persen-poin untuk persen, hari untuk tenggat). Contoh: target 90%, toleransi 5 -> 85% masih tercapai. Kosong = aturan tersimpan atau 0. Biner tidak memakai toleransi.' },
    { key: 'unit', header: 'Satuan', aliases: ['unit', 'satuan ukur'], example: '', help: 'Opsional.' },
  ],
  options: [
    // C5 demo 25 Nov: tidak wajib bila kolom Periode di berkas terisi; wajib bila ada baris tanpa periode (checkOptions)
    { key: 'period', label: 'Periode (bila kolom kosong)', type: 'text' },
    { key: 'projectId', label: 'Proyek', type: 'project' },
    // B11: asal data (mis. HRIS, HappyFive, Berkas); hanya tercatat di riwayat impor
    { key: 'source', label: 'Sumber data (mis. HRIS)', type: 'text' },
  ],
  checkOptions(o, rows = []) {
    // Satu baris saja yang punya periode sudah cukup untuk membaca berkas: baris lain tanpa periode ditolak per baris
    if (!v.text(o.period) && !rows.some((r) => r && v.text(r.period))) return 'Periode wajib diisi: isi kolom Periode di berkas atau isian Periode (mis. 2026-11)';
    const screenPeriod = v.period(o.period); // F5: isian layar yang salah dihentikan sekali, bukan per baris
    if (screenPeriod.error) return screenPeriod.error;
    if (v.text(o.source).length > 64) return 'Sumber data maksimal 64 karakter';
    return null;
  },
  async context({ stores, tenantId, rows, options }) {
    const problem = options.projectId && await projectProblem(stores.projectsExtra, tenantId, options.projectId);
    if (problem) return { fatal: problem.message };
    const rules = new Map((await stores.tna.listKpiRules(tenantId)).map((r) => [`${r.metricType}|${r.metricKey}`, r]));
    // C5: tanpa isian Periode, setiap baris wajib membawa periodenya sendiri (ditolak per baris di validate)
    return { find: await employeeFinder(stores, tenantId, rows), rules, fileRules: new Map(), rowPeriodRequired: !v.text(options.period) };
  },
  validate(row, ctx, options = {}) {
    const e = employeeError(row); if (e) return { error: e };
    const name = v.text(row.name);
    if (!name) return { error: 'Nama OKR wajib diisi' };
    const key = metricKey(name);
    // PK-U7 (D2): Jenis Metrik opsional. Kosong = okr, kecuali nama ini hanya punya satu aturan tersimpan
    // berjenis lain (F4c): metrik yang dulu diimpor sebagai KPI/SLA tidak boleh diam-diam dinilai ulang sebagai OKR.
    if (!ctx.fileRules) ctx.fileRules = new Map();
    let metricType;
    if (v.blank(row.metricType)) metricType = typeForBlank([ctx.rules, ctx.fileRules], key);
    else {
      metricType = v.choice(row.metricType, METRIC_CHOICES);
      if (!metricType) return { error: 'Jenis Metrik harus okr, kpi, atau sla (atau kosongkan untuk okr)' };
    }
    const valueType = v.blank(row.valueType) ? 'angka' : v.choice(row.valueType, VALUE_TYPES);
    if (!valueType) return { error: 'Tipe Nilai harus angka, persen, rating, biner, atau tenggat' };
    const dirGiven = !v.blank(row.direction);
    const parsedDir = dirGiven ? v.choice(row.direction, DIRECTION_CHOICES) : null;
    if (dirGiven && !parsedDir) return { error: 'Arah harus lebih tinggi lebih baik atau lebih rendah lebih baik' };
    const tolGiven = !v.blank(row.tolerance);
    const parsedTol = tolGiven ? v.number(row.tolerance) : null;
    if (tolGiven && !(Number.isFinite(parsedTol) && parsedTol >= 0)) return { error: 'Toleransi harus angka 0 atau lebih' };
    if (tolGiven && valueType === 'biner' && parsedTol !== 0) return { error: 'Metrik biner tidak memakai toleransi (kosongkan atau isi 0)' };
    const rk = `${metricType}|${key}`;
    const saved = ctx.rules ? ctx.rules.get(rk) : null; const inFile = ctx.fileRules.get(rk);
    const base = inFile || saved || { direction: valueType === 'tenggat' ? 'lower' : 'higher', tolerance: 0 };
    const rule = effectiveRule(valueType, { direction: parsedDir || base.direction, tolerance: tolGiven ? parsedTol : Number(base.tolerance) });
    if (inFile && (inFile.direction !== rule.direction || inFile.tolerance !== rule.tolerance)) {
      return { error: `Arah/Toleransi metrik "${name}" berbeda dengan baris sebelumnya di file` };
    }
    const val = values(valueType, row.target, row.actual, rule.direction, !v.blank(row.valueType));
    if (val.error) return { error: val.error };
    const u = ctx.find(row); if (!u) return { error: NOT_FOUND };
    // F5: periode kuartal dari kolom atau isian layar dinormalkan ke YYYY-Qn
    const periodResult = v.period(v.blank(row.period) ? options.period : row.period);
    if (periodResult.error) return { error: periodResult.error };
    if (ctx.rowPeriodRequired && !periodResult.value) return { error: 'Periode kosong: isi kolom Periode atau isian Periode di layar impor' };
    if (!inFile) ctx.fileRules.set(rk, { direction: rule.direction, tolerance: rule.tolerance });
    const ruleChanged = (dirGiven || tolGiven) && (!saved || saved.direction !== rule.direction || Number(saved.tolerance) !== rule.tolerance);
    const { isMet } = evaluate({ ...val, tolerance: rule.tolerance });
    return {
      value: {
        userId: u.id, metricType, name, metricKey: key, valueType, target: val.target, actual: val.actual, direction: val.direction,
        tolerance: rule.tolerance, isMet, ruleChanged,
        unit: v.text(row.unit) || (valueType === 'persen' ? '%' : null), period: periodResult.value,
      },
    };
  },
  async commit({ stores, tenantId, values: rows, options, batchId, user }) {
    // Aturan KPI yang baru/berubah disimpan dulu, lalu baris lama KPI itu dihitung ulang (C-8).
    const changed = new Map();
    for (const r of rows) {
      const k = `${r.metricType}|${r.metricKey}`;
      if (r.ruleChanged && !changed.has(k)) changed.set(k, { metricType: r.metricType, metricKey: r.metricKey, name: r.name, direction: r.direction, tolerance: r.tolerance });
    }
    if (changed.size) await stores.tna.upsertKpiRules(tenantId, [...changed.values()], user ? user.id : null);
    // dikelompokkan per periode karena store menyimpan periode per panggilan
    const byPeriod = new Map();
    for (const r of rows) { if (!byPeriod.has(r.period)) byPeriod.set(r.period, []); byPeriod.get(r.period).push(r); }
    for (const [period, list] of byPeriod) {
      await stores.tna.insertPerformance(tenantId, list, { projectId: options.projectId || null, period, batchId });
    }
    const recomputed = changed.size ? await stores.tna.recomputePerformance(tenantId, [...changed.values()]) : { changed: 0, toMet: 0, toMissed: 0 };
    return { records: rows.length, red: rows.filter((r) => r.isMet === false).length, rulesChanged: changed.size, recomputed };
  },
};
