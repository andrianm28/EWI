// RV-1.4: katalog teks persetujuan lewat API (Postgres). Spek: docs/designs/rv-1-4-persetujuan.md bagian 6.2.
// Semua versi di sini berjenis latihan (uji, uji-suara), yang tidak dipakai alur mana pun dan tidak dipakai suite lain.
const request = require('supertest');
const { createDb } = require('../../src/db');
const { createStores } = require('../../src/db/stores');
const { createApp } = require('../../src/app');
const { makeConfig, sessionSigner } = require('../helpers');
const UJI = require('../fixtures/consent-texts/uji-v1.json');

const run = process.env.DATABASE_URL ? describe : describe.skip;
const PLATFORM = '/api/platform/consent-texts';

run('RV-1.4 katalog teks persetujuan (Postgres)', () => {
  const stamp = Date.now();
  const tok = {}; const id = {}; const tenants = []; const awal = {};
  let db; let stores; let app;

  const sel = (sql, replacements = {}) => db.query(sql, { replacements, type: 'SELECT' });
  const cfg = (env = {}) => makeConfig({
    APP_BASE_URL: 'https://elgos.test', DATABASE_URL: process.env.DATABASE_URL, DB_SCHEMA: process.env.DB_SCHEMA || 'ewi', ...env,
  });
  const as = (who) => ({ Authorization: `Bearer ${tok[who]}` });

  const periksa = (doc, { server = app, who = 'super' } = {}) => request(server).post(PLATFORM).query({ dryRun: '1' }).set(as(who)).send(doc);
  const pasang = (doc, confirm, { server = app, who = 'super' } = {}) => request(server).post(PLATFORM).query({ confirm }).set(as(who)).send(doc);
  const baca = (code, { server = app, who = 'karyawan' } = {}) => request(server).get(`/api/consent-texts/${code}`).set(as(who));

  const nomorTerbesar = async (kind) => (await sel('SELECT coalesce(max(sequence), 0)::int AS n FROM consent_texts WHERE kind = :kind', { kind }))[0].n;
  /** Dokumen uji bernomor satu di atas versi terbaru. */
  const dokumen = async (over = {}) => ({ ...UJI, sequence: (await nomorTerbesar('uji')) + 1, ...over });

  async function orang(tenantKey, key, role) {
    if (!id[tenantKey]) {
      const [t] = await sel('INSERT INTO tenants (slug, name) VALUES (:s, :s) RETURNING id', { s: `rv14-${tenantKey}-${stamp}` });
      id[tenantKey] = t.id; tenants.push(t.id);
    }
    const email = `${key}-${stamp}@rv14.test`;
    const [u] = await sel('INSERT INTO users (tenant_id, email, name, role) VALUES (:t, :email, :key, :role) RETURNING id', { t: id[tenantKey], email, key, role });
    id[key] = u.id;
    tok[key] = await sessionSigner(cfg(), stores.authSessions).sign({ id: u.id, tenantId: id[tenantKey], role, email });
  }

  beforeAll(async () => {
    db = createDb({ databaseUrl: process.env.DATABASE_URL, dbSchema: process.env.DB_SCHEMA || 'ewi' });
    stores = createStores(db, { encryption: cfg().encryption });
    await orang('eta', 'super', 'eta_admin');
    await orang('klien', 'karyawan', 'learner');
    await sel(`INSERT INTO feature_flags (tenant_id, key, enabled) VALUES (:t, 'platform.console', true) RETURNING key`, { t: id.eta });
    awal.uji = await nomorTerbesar('uji');
    app = createApp({ config: cfg(), stores });
  });

  afterAll(async () => {
    await db.transaction(async (transaction) => {
      const hapus = (sql, replacements) => db.query(sql, { replacements, transaction });
      await hapus("SET LOCAL ewi.audit_maintenance = 'on'");
      await hapus('DELETE FROM consent_texts WHERE kind = :kind AND sequence > :awal', { kind: 'uji', awal: awal.uji });
      await hapus('DELETE FROM platform_audit_logs WHERE actor_user_id = :id', { id: id.super });
      await hapus('DELETE FROM tenants WHERE id IN (:tenants)', { tenants });
    });
    await db.close();
  });

  it('teks baru terpasang lewat API tanpa ubah kode, lalu dibaca karyawan organisasi lain lewat kodenya', async () => {
    const doc = await dokumen();
    const version = `uji-v${doc.sequence}`;

    const cek = await periksa(doc);
    expect([cek.status, cek.body.data]).toEqual([200, expect.objectContaining({ version, created: false, dryRun: true, publishedAt: null })]);
    expect((await baca(`${version}.1`)).status).toBe(404);

    const res = await pasang(doc, cek.body.data.confirm);
    expect([res.status, res.body.data]).toEqual([201, expect.objectContaining({ version, created: true, currentCode: `${version}.1` })]);

    const teks = await baca(`${version}.1`);
    expect([teks.status, teks.body.data]).toEqual([200, {
      code: `${version}.1`, kind: 'uji', statement: UJI.text.statement,
      blocks: [...UJI.text.blocks.slice(0, 4), { type: 'ai_location', text: UJI.text.aiLocations[0].text }],
      // jq -cjS '{kind, statement, blocks}' atas teks yang sama (spek 3.2), bukan hitungan kode ini
      textHash: 'e50de73b31a98f1f25348721b4359e19d4d784d1bb1a1d399ca12d5f424381f8',
    }]);
  });
});
