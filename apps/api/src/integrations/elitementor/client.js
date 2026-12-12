'use strict';
// Klien API EliteMentor (ADR 0001, ADR 0005): OAuth2 client credentials, token di-cache sampai mendekati kedaluwarsa.
// API eksternal EliteMentor untuk ELGOS: token di /api/ext/oauth/token, scope elgos.read (spek em-api-moodle-lti §5.1).

/** Galat HTTP dari EliteMentor; status dipakai pemanggil (mis. 429 = berhenti dan lanjut nanti). */
class ElitementorError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function createElitementorClient({ baseUrl, tokenUrl, clientId, clientSecret, scope = 'elgos.read' }, fetchImpl = fetch, clock = Date.now) {
  let cached = null; // { token, expiresAt }

  async function accessToken(signal) {
    if (cached && cached.expiresAt - 30_000 > clock()) return cached.token;
    const res = await fetchImpl(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret, scope }),
      signal,
    });
    if (!res.ok) throw new ElitementorError(`OAuth2 EliteMentor gagal: ${res.status}`, res.status);
    const body = await res.json();
    cached = { token: body.access_token, expiresAt: clock() + (body.expires_in || 300) * 1000 };
    return cached.token;
  }

  async function send(method, path, { organizationId, body, headers: extra, signal }) {
    const headers = { ...(extra || {}), Authorization: `Bearer ${await accessToken(signal)}`, 'Content-Type': 'application/json' };
    if (organizationId) headers['X-Organization-Id'] = String(organizationId);
    return fetchImpl(`${baseUrl}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined, signal });
  }

  /** headers: header tambahan (mis. Idempotency-Key); signal: AbortSignal untuk batas waktu. */
  async function request(method, path, opts = {}) {
    let res = await send(method, path, opts);
    // kunci token EliteMentor dirotasi: buang cache dan ulang sekali
    if (res.status === 401) { cached = null; res = await send(method, path, opts); }
    if (!res.ok) {
      // kode galat EliteMentor (ORG_NOT_ALLOWED, NO_LMS_PLATFORM, INSUFFICIENT_SCOPE…) dibutuhkan operator di last_error
      let code = '';
      try { const b = await res.json(); code = (b && (b.error_code || b.error)) ? ` ${b.error_code || b.error}` : ''; } catch { /* badan bukan JSON */ }
      throw new ElitementorError(`EliteMentor ${method} ${path} gagal: ${res.status}${code}`, res.status);
    }
    return res.status === 204 ? null : res.json();
  }

  return { accessToken, request };
}

/** Klien dibuat hanya bila konfigurasi lengkap (lepas dari ELITEMENTOR_ASSIGNMENTS_ENABLED). */
function elitementorConfigured(em) {
  return Boolean(em && em.baseUrl && em.tokenUrl && em.clientId && em.clientSecret);
}

module.exports = { createElitementorClient, elitementorConfigured, ElitementorError };
