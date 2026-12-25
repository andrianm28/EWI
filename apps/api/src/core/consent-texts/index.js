'use strict';
// RV-1.4: katalog teks persetujuan. Versi hanya bisa ditambah; yang berlaku adalah versi terbaru jenisnya, dengan kalimat
// lokasi AI yang cocok dengan pengaturan server ini. Spek: docs/designs/rv-1-4-persetujuan.md (3.3 Aturan bisnis, 3.6 Modul)
// dan docs/designs/rv-1-4-pr3-setuju-ulang.md (3.1: apakah persetujuan lama masih berlaku).
const { HttpError, badRequest } = require('../errors');
const { KINDS, prepare, textsOf, versionOf, parseCode, locationWarnings, canonicalJson, sha256 } = require('./document');

const refuse = (code, message) => new HttpError(409, code, message);

// Kode dari sebelum ada katalog, untuk wawancara yang jawabannya masih bisa dikirim ke AI setelah selesai, dan lokasi AI yang
// disebut teksnya. Daftarnya tidak akan bertambah: kode lama tidak bisa disetujui lagi (spek rv-1-4-pr3 3.1).
const OLD_LOCATIONS = Object.freeze({
  'tna-consent-id-v1.0': 'in-region:ap-southeast-1',
  'tna-consent-id-v1.1': 'in-region:ap-southeast-1',
  'dna-posisi-consent-id-v1.0': 'in-region:ap-southeast-1',
});

/** Di mana tiap saluran memproses AI di server ini; null = salurannya mati. Bentuknya sama dengan `scopes` di dokumen. */
const serverScopesOf = ({ ai, voice }) => ({ text: ai.processing, voice: voice.provider === 'none' ? null : voice.locations.join(',') });

function createConsentTextCatalog({ store, platformLog, serverScopes, server }) {
  const scopeFor = (kind) => serverScopes[KINDS[kind].channel];
  /** Teks satu versi yang cocok dengan server ini, atau null. */
  const matching = (row) => (row && textsOf(row).find((t) => t.scopes.includes(scopeFor(row.kind)))) || null;
  /** Bentuk yang sampai ke karyawan. */
  const readable = ({ code, kind, blocks, statement, textHash }) => ({ code, kind, blocks, statement, textHash });
  const describe = ({ kind, sequence, legalStatus, legalReference, hash, publishedAt = null, ...row }) => ({
    version: versionOf({ kind, sequence }), kind, sequence, legalStatus, legalReference, hash, publishedAt,
    texts: textsOf({ kind, sequence, ...row }).map(({ code, scopes, textHash }) => ({ code, scopes, textHash })),
  });

  /** Kode singkat untuk apa yang diperiksa: isi, nomor, keterangan legal, keadaan katalog, dan server tempat memeriksanya. */
  const confirmationFor = ({ hash, sequence, legalStatus, legalReference }, newest, serverScope) => sha256(canonicalJson({
    hash, sequence, legalStatus, legalReference, newest: newest && versionOf(newest), serverScope, server,
  })).slice(0, 12);

  /** Menilai dokumen terhadap isi katalog sekarang: jawaban untuk pemasang, dan kode konfirmasinya (null = versinya sudah terbit). */
  async function assess(doc, options) {
    const serverScope = scopeFor(doc.kind);
    const newest = await store.newest(doc.kind, options);
    const currentCode = matching(newest)?.code ?? null;
    const warnings = locationWarnings(doc.text);
    const answer = (row, effect) => ({
      ...describe(row), created: false, server, serverScope, aiLocation: matching(row)?.aiLocation ?? null, ...effect, warnings,
    });

    const published = await store.find(doc.kind, doc.sequence, options);
    if (published && ['hash', 'legalStatus', 'legalReference'].every((k) => published[k] === doc[k])) {
      return { confirmation: null, result: answer(published, { currentCode, replaces: null }) };
    }
    if (newest && doc.sequence <= newest.sequence) {
      throw refuse('CONSENT_TEXT_NOT_NEWER', `Nomor urut ${doc.sequence} sudah dipakai atau terlewati. Versi terbaru jenis ${doc.kind} adalah ${versionOf(newest)}; pakai nomor yang lebih besar.`);
    }
    const next = matching(doc);
    if (serverScope && !next) {
      throw refuse('CONSENT_TEXT_SCOPE_MISSING', `Dokumen ini tidak punya kalimat lokasi untuk pengaturan AI server ini (${serverScope}). Bila dipasang, tidak ada teks yang berlaku untuk jenis ${doc.kind}.`);
    }
    if (newest?.legalStatus === 'final' && doc.legalStatus === 'draft') warnings.push(`legalStatus: ${versionOf(newest)} sudah final, sedangkan dokumen ini masih draf`);
    const last = newest?.sequence ?? 0;
    if (doc.sequence > last + 1) warnings.push(`sequence: melompat dari ${last} ke ${doc.sequence}`);
    return { confirmation: confirmationFor(doc, newest, serverScope), result: answer(doc, { currentCode: next?.code ?? null, replaces: currentCode }) };
  }

  /** Teks yang berlaku untuk jenis ini di server ini; null bila tidak ada, dan langkah persetujuannya tertutup. */
  async function current(kind) {
    const text = KINDS[kind] ? matching(await store.newest(kind)) : null;
    return text && readable(text);
  }

  /** Teks yang dibaca karyawan, lewat kodenya; null bila kodenya tidak dikenal. */
  async function get(code) {
    const parsed = parseCode(code);
    const row = parsed && await store.find(parsed.kind, parsed.sequence);
    const found = row && textsOf(row)[parsed.n - 1];
    return found ? readable(found) : null;
  }

  /** Teks yang berlaku sekarang masih sama persis dengan yang disetujui karyawan lewat kode ini. */
  async function stillAgreed(code) {
    const agreed = await get(code);
    const now = agreed && await current(agreed.kind);
    return Boolean(now) && now.textHash === agreed.textHash;
  }

  return {
    current,
    get,
    stillAgreed,

    /** Dipanggil sebelum jawaban wawancara yang sedang berjalan dikirim ke AI atau ke HR. */
    async requireAgreed(code, message = 'Langkah tadi belum dijalankan, karena persetujuan Anda untuk wawancara ini perlu diperbarui.') {
      if (!(await stillAgreed(code))) throw refuse('CONSENT_VERSION_OUTDATED', message);
    },

    /**
     * Lokasi AI yang disetujui karyawan lewat kode ini masih lokasi AI server ini. Dipakai setelah wawancaranya selesai. Semua
     * versi dilihat, karena kalimat yang sama bisa belakangan mencakup lokasi lain.
     */
    async locationAgreed(code) {
      if (Object.hasOwn(OLD_LOCATIONS, code)) return OLD_LOCATIONS[code] === serverScopes.text;
      const agreed = await get(code);
      if (!agreed) return false;
      return (await store.list()).flatMap(textsOf).some((t) => t.textHash === agreed.textHash && t.scopes.includes(scopeFor(agreed.kind)));
    },

    /** Karyawan hanya bisa menyetujui teks yang berlaku. Mengembalikan bukti yang disimpan dan dicatat, atau menolak. */
    async agree(kind, sent) {
      const [name, field] = KINDS[kind]?.channel === 'voice' ? ['Teks persetujuan suara', 'voiceConsentVersion'] : ['Teks persetujuan', 'consentVersion'];
      const text = await current(kind);
      if (!text) throw refuse('CONSENT_TEXT_PENDING', `${name} untuk wawancara ini belum terbit`);
      const code = String(sent ?? '').trim();
      if (!code) throw badRequest(`${field} wajib diisi (kode teks yang berlaku: ${text.code})`);
      if (code !== text.code) throw refuse('CONSENT_VERSION_OUTDATED', `${name} sudah berubah. Baca dan setujui teks ${text.code}. Bila teksnya belum berganti, muat ulang halaman.`);
      return { code, textHash: text.textHash };
    },

    /** Dua langkah: `dryRun` hanya memeriksa dan memberi kode konfirmasi; tanpa kode yang masih cocok, tidak ada yang tersimpan. */
    async publish(actor, input, { dryRun = false, confirm } = {}) {
      const doc = prepare(input);
      if (dryRun) {
        const { result, confirmation } = await assess(doc);
        return { ...result, dryRun, ...(confirmation && { confirm: confirmation }) };
      }
      return store.transaction(async (transaction) => {
        // Pemasangan jenis yang sama berurutan, supaya yang dinilai di sini masih benar saat disimpan
        await store.lock(doc.kind, { transaction });
        const { result, confirmation } = await assess(doc, { transaction });
        if (!confirmation) return result;
        if (confirm !== confirmation) {
          throw refuse('CONSENT_TEXT_NOT_CHECKED', 'Periksa dokumen ini dulu dengan ?dryRun=1, lalu pasang dengan ?confirm= dari hasil periksa. Bila sudah diperiksa: dokumen, versi terbaru, atau pengaturan server berubah sejak itu, jadi periksa ulang.');
        }
        const { publishedAt } = await store.insert(doc, { transaction });
        const { version, hash, legalStatus, legalReference, currentCode, replaces, warnings } = result;
        // Gagal mencatat = teksnya batal terpasang (R2-2)
        await platformLog.record({ actor, action: 'create', resource: 'consent.text', targetTenantId: null,
          meta: { version, hash, legalStatus, legalReference, currentCode, replaces, warnings } }, { transaction });
        return { ...result, publishedAt, created: true };
      });
    },

    /** Isi katalog dan apa yang berlaku di server ini. */
    async overview() {
      const rows = await store.list();
      const kinds = Object.entries(KINDS).map(([kind, { channel }]) => {
        const newest = rows.find((r) => r.kind === kind);
        const currentCode = matching(newest)?.code ?? null;
        const status = !scopeFor(kind) ? 'channel_off' : !newest ? 'no_version' : currentCode ? 'active' : 'no_matching_location';
        return { kind, channel, status, currentCode };
      });
      return { server, serverScopes, kinds, versions: rows.map(describe) };
    },
  };
}

module.exports = { createConsentTextCatalog, serverScopesOf };
