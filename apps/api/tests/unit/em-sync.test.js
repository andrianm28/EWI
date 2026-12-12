// Spek docs/designs/em-api-moodle-lti.md §5.2–5.3: sinkron tarik API EliteMentor (katalog + progres).
const { pullItemToEvent, createEmSync } = require('../../src/modules/ld/em-sync');

const ORG = '8e63189a-88a2-4155-9d0f-52d9dfed2305';
const item = (o = {}) => ({ courseRef: '23', email: 'Abdan@Elitery.com', lmsUserId: '57', progressPct: 50, modulesDone: 1, modulesTotal: 2,
  status: 'in_progress', score: null, passed: null, lastActivityAt: '2026-12-12T03:00:00.000Z', ...o });

describe('pullItemToEvent', () => {
  it('item tarik menjadi event learning.progress: id hash tanpa email, judul dari katalog, organisasi tenant', () => {
    const { event } = pullItemToEvent(item(), { organizationId: ORG, title: 'Service Delivery - Basic' });
    expect(event).toMatchObject({ type: 'learning.progress', organizationId: ORG, course: { ref: '23', title: 'Service Delivery - Basic' },
      user: { email: 'abdan@elitery.com', elitementorUserId: null }, progressPct: 50, status: 'in_progress', score: null, occurredAt: '2026-12-12T03:00:00.000Z' });
    expect(event.id).toMatch(/^em-pull:[0-9a-f]{64}$/);
    expect(event.id).not.toMatch(/abdan/i);
    expect(pullItemToEvent(item(), { organizationId: ORG }).event.id).toBe(event.id);
    expect(pullItemToEvent(item({ progressPct: 100 }), { organizationId: ORG }).event.id).not.toBe(event.id);
  });
  it('status: selesai lulus = completed, selesai tidak lulus = failed', () => {
    expect(pullItemToEvent(item({ status: 'completed', passed: true, score: 80, progressPct: 100 }), { organizationId: ORG }).event).toMatchObject({ status: 'completed', score: 80 });
    expect(pullItemToEvent(item({ status: 'completed', passed: false, score: 60, progressPct: 100 }), { organizationId: ORG }).event).toMatchObject({ status: 'failed', score: 60 });
  });
  it('dilewati: belum mulai, tanpa aktivitas, tanpa email', () => {
    expect(pullItemToEvent(item({ status: 'not_started' }), { organizationId: ORG }).skip).toBe('not_started');
    expect(pullItemToEvent(item({ lastActivityAt: null }), { organizationId: ORG }).skip).toBe('no_activity');
    expect(pullItemToEvent(item({ email: null }), { organizationId: ORG }).skip).toBe('no_email');
  });
});

function fakeDeps({ pages = [], courses = [], mapping = { organizationId: ORG, tenants: 1 }, flagsOn = ['em.api_sync', 'module.ld', 'module.tna'], lease = true, coursesError = null } = {}) {
  const saved = []; const applied = []; const results = []; const audits = []; const okSeen = {};
  let page = 0;
  const api = {
    calls: [],
    async listCourses(org) { api.calls.push(['courses', org]); if (coursesError) throw coursesError; return courses; },
    async progressChanges(org, q) {
      api.calls.push(['changes', org, q.since || null]);
      const p = pages[page]; page += 1;
      if (p instanceof Error) throw p;
      return p || { items: [], nextCursor: null };
    },
  };
  const stores = {
    emSync: {
      async mapping() { return mapping; },
      async claim() { return lease ? { progressCursor: 'c0' } : null; },
      async release(tenantId, out) { results.push(out); okSeen.v = out.progressOk; },
      async saveCursor(tenantId, cursor) { saved.push(cursor); },
      async upsertCatalog(tenantId, list) { return { upserted: list.length, missing: list.length ? 1 : 0 }; },
      async catalogTitles() { return new Map([['23', 'Service Delivery - Basic']]); },
      async mappedTenants() { return ['t-1']; },
      notes: [],
      async noteSkip(tenantId, reason) { stores.emSync.notes.push([tenantId, reason]); },
    },
  };
  const flags = { isEnabled: async (_t, k) => flagsOn.includes(k) };
  const entitlements = { has: async () => true };
  const progress = { apply: async (tenantId, ev) => { applied.push(ev); return { ld: { applied: true }, plan: { applied: true, userFound: ev.user.email !== 'x@y.z' } }; } };
  const audit = { record: async (...a) => audits.push(a) };
  return { api, stores, flags, entitlements, progress, audit, saved, applied, results, audits, get okSeen() { return okSeen.v; } };
}

describe('createEmSync.syncTenant', () => {
  it('katalog lalu progres; kursor disimpan per halaman, null tidak pernah ditulis', async () => {
    const d = fakeDeps({
      courses: [{ ref: '23', title: 'SD Basic', lmsUrl: 'https://m/23', visibleModules: 10 }],
      pages: [{ items: [item()], nextCursor: 'c1' }, { items: [item({ email: 'x@y.z' }), item({ status: 'not_started' })], nextCursor: null }],
    });
    const out = await createEmSync(d).syncTenant('t-1');
    expect(d.api.calls).toEqual([['courses', ORG], ['changes', ORG, 'c0'], ['changes', ORG, 'c1']]);
    expect(d.saved).toEqual(['c1', 'c1']);
    expect(d.applied).toHaveLength(2);
    expect(d.applied[0].course.title).toBe('Service Delivery - Basic');
    expect(out).toMatchObject({ catalog: { upserted: 1, missing: 1 }, progress: { applied: 2, skipped: 1, userNotFound: 1 } });
    expect(d.results).toHaveLength(1);
  });
  it('berhenti setelah maxPages halaman', async () => {
    const d = fakeDeps({ pages: [{ items: [], nextCursor: 'a' }, { items: [], nextCursor: 'b' }, { items: [], nextCursor: 'c' }] });
    await createEmSync({ ...d, maxPages: 2 }).syncTenant('t-1');
    expect(d.saved).toEqual(['a', 'b']);
  });
  it('galat katalog tidak menghentikan progres; 429 menghentikan progres tanpa galat', async () => {
    const e429 = Object.assign(new Error('EliteMentor GET gagal: 429'), { status: 429 });
    const d = fakeDeps({ coursesError: new Error('NO_LMS_ADAPTER'), pages: [{ items: [item()], nextCursor: 'c1' }, e429] });
    const out = await createEmSync(d).syncTenant('t-1');
    expect(d.applied).toHaveLength(1);
    expect(out.errors.join(' ')).toMatch(/NO_LMS_ADAPTER/);
    expect(out.progress.rateLimited).toBe(true);
  });
  it('dilewati: flag mati, organisasi bukan UUID, organisasi ambigu, sedang berjalan', async () => {
    expect(await createEmSync(fakeDeps({ flagsOn: [] })).syncTenant('t-1')).toEqual({ skipped: 'disabled' });
    expect(await createEmSync(fakeDeps({ mapping: { organizationId: '77', tenants: 1 } })).syncTenant('t-1')).toEqual({ skipped: 'org_not_uuid' });
    expect(await createEmSync(fakeDeps({ mapping: { organizationId: ORG, tenants: 2 } })).syncTenant('t-1')).toEqual({ skipped: 'tenant_ambiguous' });
    expect(await createEmSync(fakeDeps({ mapping: null })).syncTenant('t-1')).toEqual({ skipped: 'not_mapped' });
    expect(await createEmSync(fakeDeps({ lease: false })).syncTenant('t-1')).toEqual({ skipped: 'running' });
  });
  it('satu item yang gagal tidak menahan kursor: dihitung galat, item lain tetap diterapkan', async () => {
    const d = fakeDeps({ pages: [{ items: [item({ email: 'rusak@x.y' }), item()], nextCursor: 'c1' }, { items: [], nextCursor: null }] });
    const base = d.progress.apply;
    d.progress.apply = async (t, ev) => { if (ev.user.email === 'rusak@x.y') throw new Error('db rusak'); return base(t, ev); };
    const out = await createEmSync(d).syncTenant('t-1');
    expect(d.saved).toEqual(['c1', 'c1']);
    expect(out.progress).toMatchObject({ applied: 1, failed: 1 });
    expect(out.errors.join(' ')).toMatch(/db rusak/);
  });
  it('progress_synced_at tidak diperbarui bila 429 atau ada item gagal', async () => {
    const e429 = Object.assign(new Error('429'), { status: 429 });
    const d = fakeDeps({ pages: [e429] });
    await createEmSync(d).syncTenant('t-1');
    const d2 = fakeDeps({ pages: [{ items: [item({ email: 'rusak@x.y' })], nextCursor: null }] });
    d2.progress.apply = async () => { throw new Error('db'); };
    await createEmSync(d2).syncTenant('t-1');
    expect([d.okSeen, d2.okSeen]).toEqual([false, false]);
  });
  it('lewati karena ambigu/bukan UUID dicatat di em_sync_state (last_error)', async () => {
    const d = fakeDeps({ mapping: { organizationId: ORG, tenants: 2 } });
    await createEmSync(d).syncTenant('t-1');
    expect(d.stores.emSync.notes).toEqual([['t-1', 'tenant_ambiguous']]);
  });
  it('syncAll: galat satu tenant tidak menghentikan tenant lain', async () => {
    const d = fakeDeps();
    d.stores.emSync.mappedTenants = async () => ['t-1', 't-2'];
    const baseMap = d.stores.emSync.mapping;
    d.stores.emSync.mapping = async (t) => { if (t === 't-1') throw new Error('putus'); return baseMap(t); };
    const res = await createEmSync(d).syncAll();
    expect(res['t-1']).toEqual({ errors: ['putus'] });
    expect(res['t-2'].progress).toBeDefined();
  });
  it('tanpa tna aktif katalog tidak disinkron', async () => {
    const d = fakeDeps({ flagsOn: ['em.api_sync', 'module.ld'] });
    await createEmSync(d).syncTenant('t-1');
    expect(d.api.calls.find((c) => c[0] === 'courses')).toBeUndefined();
  });
});

describe('job em-sync', () => {
  const { getJob } = require('../../src/jobs');
  it('terdaftar dan dilewati tanpa konfigurasi klien EliteMentor', async () => {
    expect(await getJob('em-sync')({ stores: {}, config: { elitementor: { baseUrl: '' } } })).toEqual({ skipped: 'not_configured' });
  });
});
