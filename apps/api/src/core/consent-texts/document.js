'use strict';
// RV-1.4: dokumen teks persetujuan. Fungsi murni: memeriksa dokumen, menghitung hash, dan menurunkan teks yang dibaca karyawan.
// Spek: docs/designs/rv-1-4-persetujuan.md (3.2 Dokumen versi, 3.6 Modul).
const crypto = require('crypto');
const { badRequest } = require('../errors');

// Jenis persetujuan dan saluran AI yang memprosesnya. practice = tempat mencoba cara memasang teks, tidak dipakai layar mana pun:
// versi yang terbit tidak bisa ditarik, jadi latihan butuh jenis sendiri.
const KINDS = Object.freeze({
  tna: { channel: 'text' },
  'tna-dampak': { channel: 'text' },
  'tna-suara': { channel: 'voice' },
  'cca-pimpinan': { channel: 'text' },
  'cca-karyawan': { channel: 'text' },
  'dna-validasi': { channel: 'text' },
  'dna-posisi': { channel: 'text' },
  'dna-pareto': { channel: 'text' },
  lim: { channel: 'text' },
  uji: { channel: 'text', practice: true },
  'uji-suara': { channel: 'voice', practice: true },
});

// Bentuk cakupan per saluran: text = nilai config.ai.processing, voice = isi VOICE_LOCATION (utama, lalu cadangan).
const SCOPES = Object.freeze({
  text: { pattern: /^(in-region|cross-region):[a-z0-9-]{2,32}$/, problem: 'harus berbentuk in-region:<region> atau cross-region:<profil>' },
  voice: { pattern: /^[a-z0-9-]{2,32}(,[a-z0-9-]{2,32})?$/, problem: 'harus berbentuk isi VOICE_LOCATION, misalnya asia-south1,us-central1' },
});
/** Jenis blok dan kunci isinya. Blok ai_location kosong: server yang mengisi kalimat lokasinya. */
const BLOCKS = Object.freeze({ heading: 'text', subheading: 'text', paragraph: 'text', list: 'items', ai_location: null });

const MAX_SEQUENCE = 999999;
const MAX_LOCATIONS = 8;
const MAX_BYTES = 32768;
/** Karakter kontrol, format, surrogate lepas, dan spasi selain spasi biasa: sering terbawa dari Word, tak terlihat, mengubah hash. */
const HIDDEN = /[\p{C}\p{Zl}\p{Zp}]|(?! )\p{Zs}/u;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const oneOf = (table, name) => typeof name === 'string' && Object.hasOwn(table, name);

/** JSON kanonik (sama dengan `jq -cjS`): tanpa spasi, kunci objek diurutkan, urutan larik tetap. */
function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (!isObject(value)) return JSON.stringify(value);
  return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}
const sha256 = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');

/** Semua masalah dokumen sebagai `<letak>: <masalah>`; kosong = sah. */
function findProblems(input) {
  const problems = [];
  const report = (at, problem) => problems.push(`${at}: ${problem}`);

  /** true bila objek; kunci asingnya dilaporkan. */
  function object(at, value, keys) {
    if (!isObject(value)) { report(at, 'harus objek'); return false; }
    Object.keys(value).filter((k) => !keys.includes(k)).forEach((k) => report(at ? `${at}.${k}` : k, 'kunci tidak dikenal'));
    return true;
  }
  /** true bila jumlahnya sesuai; isinya hanya diperiksa pada keadaan itu. */
  function list(at, value, max, check) {
    const ok = Array.isArray(value) && value.length >= 1 && value.length <= max;
    if (ok) value.forEach((item, i) => check(`${at}[${i}]`, item));
    else report(at, `harus larik berisi 1 sampai ${max}`);
    return ok;
  }
  function string(at, value, max) {
    if (typeof value !== 'string' || !value.trim() || value.length > max) {
      report(at, `harus teks 1 sampai ${max} karakter dan tidak hanya spasi`);
      return false;
    }
    const hidden = value.match(HIDDEN);
    if (hidden) report(at, `ada karakter tak terlihat (U+${hidden[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0')})`);
    return true;
  }
  /** Teks yang dibaca karyawan: **tebal** berpasangan, tanpa isian. */
  function content(at, value, max = 2000) {
    if (!string(at, value, max)) return;
    const parts = value.split('**');
    if (parts.length % 2 === 0 || parts.some((p, i) => i % 2 === 1 && !p.trim())) report(at, 'tanda tebal ** tidak berpasangan atau isinya kosong');
    if (/[{}]/.test(value)) report(at, 'kurung kurawal tidak boleh dipakai');
  }
  function block(at, value) {
    if (!isObject(value)) return report(at, 'harus objek');
    if (!oneOf(BLOCKS, value.type)) return report(`${at}.type`, `harus salah satu dari ${Object.keys(BLOCKS).join(', ')}`);
    const field = BLOCKS[value.type];
    object(at, value, field ? ['type', field] : ['type']);
    if (field === 'items') list(`${at}.items`, value.items, 20, content);
    else if (field) content(`${at}.text`, value.text);
  }

  if (!isObject(input)) { report('dokumen', 'harus objek JSON'); return problems; }
  object('', input, ['kind', 'sequence', 'legalStatus', 'legalReference', 'text']);
  const scopeRule = oneOf(KINDS, input.kind) ? SCOPES[KINDS[input.kind].channel] : null;
  if (!scopeRule) report('kind', `harus salah satu dari ${Object.keys(KINDS).join(', ')}`);
  if (!Number.isInteger(input.sequence) || input.sequence < 1 || input.sequence > MAX_SEQUENCE) report('sequence', `harus bilangan bulat 1 sampai ${MAX_SEQUENCE}`);
  if (input.legalStatus === 'final') string('legalReference', input.legalReference, 200);
  else if (input.legalStatus !== 'draft') report('legalStatus', 'harus draft atau final');
  else if (Object.hasOwn(input, 'legalReference')) report('legalReference', 'hanya diisi bila legalStatus final');

  const { text } = input;
  if (!object('text', text, ['blocks', 'aiLocations', 'statement'])) return problems;
  if (list('text.blocks', text.blocks, 60, block) && text.blocks.filter((b) => b?.type === 'ai_location').length !== 1) {
    report('text.blocks', 'harus memuat tepat satu blok ai_location');
  }
  const scopes = [];
  list('text.aiLocations', text.aiLocations, MAX_LOCATIONS, (at, location) => {
    if (!object(at, location, ['scopes', 'text'])) return;
    list(`${at}.scopes`, location.scopes, 8, (scopeAt, scope) => {
      scopes.push(scope);
      if (scopeRule && !(typeof scope === 'string' && scopeRule.pattern.test(scope))) report(scopeAt, scopeRule.problem);
    });
    content(`${at}.text`, location.text);
  });
  new Set(scopes.filter((s, i) => scopes.indexOf(s) !== i)).forEach((s) => report('text.aiLocations', `cakupan ${s} ditulis lebih dari sekali`));
  content('text.statement', text.statement, 500);
  return problems;
}

/** Dokumen versi (3.2) → isian baris katalog. Menolak dengan 400 beserta semua masalahnya, tanpa merapikan apa pun. */
function prepare(input) {
  const details = findProblems(input);
  const { kind, sequence, legalStatus, legalReference = null, text } = input || {};
  const document = details.length ? '' : canonicalJson({ kind, text });
  if (Buffer.byteLength(document) > MAX_BYTES) details.push(`dokumen: lebih besar dari ${MAX_BYTES} byte`);
  if (details.length) throw Object.assign(badRequest(`Dokumen teks persetujuan belum sah (${details.length} masalah)`), { details });
  return { kind, sequence, legalStatus, legalReference, text, document, hash: sha256(document) };
}

/** Versi ditulis `uji-v2`; teks di dalamnya `uji-v2.1`, dengan nomor kalimat lokasi AI mulai dari 1. */
const versionOf = ({ kind, sequence }) => `${kind}-v${sequence}`;
const CODE = new RegExp(`^([a-z]+(?:-[a-z]+)*)-v([1-9]\\d{0,5})\\.([1-${MAX_LOCATIONS}])$`);
function parseCode(code) {
  const [, kind, sequence, n] = String(code).match(CODE) || [];
  return oneOf(KINDS, kind) ? { kind, sequence: Number(sequence), n: Number(n) } : null;
}

/** Semua teks satu versi, menurut urutan kalimat lokasinya: tiap kalimat lokasi AI menghasilkan satu teks utuh yang dibaca karyawan. */
function textsOf({ kind, sequence, document }) {
  const { blocks, aiLocations, statement } = JSON.parse(document).text;
  return aiLocations.map(({ scopes, text: aiLocation }, i) => {
    const read = { kind, blocks: blocks.map((b) => (b.type === 'ai_location' ? { ...b, text: aiLocation } : b)), statement };
    return { code: `${versionOf({ kind, sequence })}.${i + 1}`, scopes, aiLocation, ...read, textHash: sha256(canonicalJson(read)) };
  });
}

// Nama tempat yang dikenali di teks, untuk peringatan saja. Cakupan di luar daftar ini diperiksa orang.
const PLACES = Object.freeze([
  { name: 'Singapura', words: /\bsingapura\b/i, scope: /^(in-region:ap-southeast-1|asia-southeast1)$/ },
  { name: 'Jakarta', words: /\bjakarta\b/i, scope: /^(in-region:ap-southeast-3|asia-southeast2)$/ },
  { name: 'India', words: /\b(mumbai|india)\b/i, scope: /^(in-region:ap-south-1|asia-south1)$/ },
  { name: 'Amerika Serikat', words: /\bamerika\b/i, scope: /^(in-region:)?us-/ },
  { name: 'negara lain', words: /\b(negara lain|luar negeri)\b/i, scope: /^(cross-region:.+|global)$/, anywhere: true },
]);

/** Kalimat yang tidak cocok dengan cakupannya, atau lokasi yang ditulis di luar kalimat lokasi. Tidak memblokir: kata akhirnya dari legal. */
function locationWarnings({ blocks, aiLocations, statement }) {
  const warnings = [];
  const placesIn = (words) => PLACES.filter((p) => p.words.test(words.replaceAll('**', '')));
  aiLocations.forEach(({ scopes, text }, i) => scopes.forEach((scope) => {
    const warn = (problem) => warnings.push(`text.aiLocations[${i}]: ${problem}`);
    const mentioned = placesIn(text);
    const expected = scope.split(',').flatMap((part) => {
      const place = PLACES.find((p) => p.scope.test(part));
      if (!place) warn(`cakupan ${part} belum ada di daftar tempat; periksa sendiri`);
      return place || [];
    });
    expected.filter((p) => !mentioned.includes(p)).forEach((p) => warn(`tidak menyebut ${p.name} (cakupan ${scope})`));
    if (expected.some((p) => p.anywhere)) return;
    mentioned.filter((p) => !expected.includes(p)).forEach((p) => warn(`menyebut ${p.name}, di luar cakupan ${scope}`));
  }));
  const elsewhere = [...blocks.map((b, i) => [`text.blocks[${i}]`, [b.text, ...(b.items || [])].join(' ')]), ['text.statement', statement]];
  for (const [at, words] of elsewhere) {
    placesIn(words).forEach((p) => warnings.push(`${at}: menyebut ${p.name}; lokasi AI hanya ditulis di aiLocations`));
  }
  return warnings;
}

module.exports = { KINDS, prepare, textsOf, versionOf, parseCode, locationWarnings, canonicalJson, sha256 };
