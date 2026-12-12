'use strict';
// API eksternal EliteMentor untuk ELGOS (/api/ext/v1, scope elgos.read). Kontrak: lti-dashboard-backend
// docs/designs/elgos-em-api.md §3; spek ELGOS docs/designs/em-api-moodle-lti.md §5.1. Hanya baca.

function unwrap(body, what) {
  if (!body || body.status !== 'success') {
    const code = body && body.error_code ? body.error_code : 'RESPON_TIDAK_DIKENAL';
    throw new Error(`EliteMentor ${what}: ${code}`);
  }
  return body.data;
}

function createExtApi(client, { timeoutMs = 15000 } = {}) {
  const get = (path, organizationId) => client.request('GET', path, { organizationId, signal: AbortSignal.timeout(timeoutMs) });
  return {
    /** Course LMS organisasi: [{ ref, title, shortName, lmsUrl, visibleModules }]. */
    async listCourses(organizationId) {
      const data = unwrap(await get('/api/ext/v1/courses', organizationId), 'courses');
      if (!data || !Array.isArray(data.courses)) throw new Error('EliteMentor courses: bentuk data tidak dikenal');
      return data.courses;
    },
    /** Satu halaman progres yang berubah: { items, nextCursor }. since kosong = dari awal. */
    async progressChanges(organizationId, { since, limit } = {}) {
      const q = new URLSearchParams();
      if (since) q.set('since', since);
      if (limit) q.set('limit', String(limit));
      const data = unwrap(await get(`/api/ext/v1/progress/changes?${q}`, organizationId), 'progress/changes');
      if (!data || !Array.isArray(data.items)) throw new Error('EliteMentor progress/changes: bentuk data tidak dikenal');
      return { items: data.items, nextCursor: data.nextCursor || null };
    },
  };
}

module.exports = { createExtApi };
