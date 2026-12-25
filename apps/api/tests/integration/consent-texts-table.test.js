// RV-1.4: tabel consent_texts hanya bisa ditambah dan menolak isi yang tidak konsisten.
// Spek: docs/designs/rv-1-4-persetujuan.md 3.5. Perilaku lewat API ada di consent-texts.test.js.
const { createDb } = require('../../src/db');

const run = process.env.DATABASE_URL ? describe : describe.skip;

run('RV-1.4 tabel teks persetujuan (Postgres)', () => {
  let db;
  const kind = `tabel-${Date.now()}`;
  const sel = (sql, replacements = {}) => db.query(sql, { replacements, type: 'SELECT' });
  const isi = (k, statement = 'uji') => JSON.stringify({ kind: k, text: { aiLocations: [], blocks: [], statement } });

  /** Baris sah secara bawaan. Hash dihitung basis data dari dokumennya, kecuali diberi. */
  const insert = (over = {}) => db.query(
    `INSERT INTO consent_texts (kind, sequence, document, hash, legal_status, legal_reference)
     VALUES (:kind, :sequence, :document, coalesce(:hash, encode(sha256(convert_to(:document, 'UTF8')), 'hex')), :legalStatus, :legalReference)`,
    { replacements: { kind, sequence: 1, document: isi(kind), hash: null, legalStatus: 'draft', legalReference: null, ...over } });

  beforeAll(async () => {
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    await insert();
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      await db.query("SET LOCAL ewi.audit_maintenance = 'on'", { transaction });
      await db.query('DELETE FROM consent_texts WHERE kind = :kind', { replacements: { kind }, transaction });
      await db.query(`DELETE FROM platform_audit_logs WHERE meta->>'uji' = :kind`, { replacements: { kind }, transaction });
    });
    await db.close();
  });

  it.each([
    ['UPDATE', `UPDATE consent_texts SET legal_status = 'final', legal_reference = 'x' WHERE kind = :kind`],
    ['DELETE', 'DELETE FROM consent_texts WHERE kind = :kind'],
    ['TRUNCATE', 'TRUNCATE consent_texts'],
  ])('%s ditolak dan isinya tetap', async (_nama, sql) => {
    await expect(db.query(sql, { replacements: { kind } })).rejects.toThrow(/consent_texts bersifat append-only/);
    expect(await sel('SELECT sequence, document, legal_status AS "legalStatus" FROM consent_texts WHERE kind = :kind', { kind }))
      .toEqual([{ sequence: 1, document: isi(kind), legalStatus: 'draft' }]);
  });

  it.each([
    ['hash yang bukan hash dokumennya', { sequence: 2, hash: 'a'.repeat(64) }, /consent_texts_hash_check/],
    ['jenis yang berbeda dari dokumennya', { sequence: 2, document: isi('lain') }, /consent_texts_kind_check/],
    ['dokumen tanpa jenis', { sequence: 2, document: '{}' }, /consent_texts_kind_check/],
    ['status final tanpa rujukan legal', { sequence: 2, legalStatus: 'final' }, /consent_texts_legal_check/],
    ['draf dengan rujukan legal', { sequence: 2, legalReference: 'LEGAL-1' }, /consent_texts_legal_check/],
    ['nomor urut nol', { sequence: 0 }, /consent_texts_sequence_check/],
    ['nomor urut yang sudah dipakai', { document: isi(kind, 'lain') }, /consent_texts_pkey|Validation error/],
  ])('menolak %s', async (_nama, over, pesan) => {
    await expect(insert(over)).rejects.toThrow(pesan);
  });

  it('log audit platform menerima pemasangan teks persetujuan, resource lain tetap ditolak', async () => {
    const log = (resource) => db.query(`INSERT INTO platform_audit_logs (action, resource, meta) VALUES ('create', :resource, :meta::jsonb)`,
      { replacements: { resource, meta: JSON.stringify({ uji: kind }) } });
    await log('consent.text');
    await log('platform.setting');
    await expect(log('consent')).rejects.toThrow(/platform_audit_logs_resource_check/);
  });
});
