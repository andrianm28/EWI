'use strict';
// PK-U3 (docs/designs/pk-u3-paket-dacum.md bagian 6): tugas Ubah DACUM di memori proses API.
// Diterima: restart API menghapus tugas yang berjalan; satu instance API (etavm2).
const crypto = require('crypto');
const { HttpError } = require('../../core/errors');

const TTL_MS = 30 * 60 * 1000;
const busy = () => new HttpError(409, 'CONVERT_BUSY', 'Masih ada DACUM yang sedang diubah. Tunggu sampai selesai lalu coba lagi.');

/** now: jam yang bisa disuntik test. Batas: 1 tugas berjalan per tenant, 2 di seluruh proses. */
function createJobs({ now = Date.now, perTenant = 1, global = 2 } = {}) {
  const jobs = new Map();
  // tugas yang masih berjalan tidak dibuang (slotnya tetap terhitung batas)
  const sweep = () => { for (const [id, j] of jobs) if (j.status !== 'running' && now() - j.createdAt > TTL_MS) jobs.delete(id); };
  const running = () => [...jobs.values()].filter((j) => j.status === 'running');

  return {
    /** owner: { tenantId, userId }. fn() -> { batchId, method }. Return id tugas. */
    start(owner, fn) {
      sweep();
      const active = running();
      if (active.length >= global || active.filter((j) => j.tenantId === owner.tenantId).length >= perTenant) throw busy();
      const id = crypto.randomUUID();
      const job = { tenantId: owner.tenantId, userId: owner.userId, createdAt: now(), status: 'running', method: null, batchId: null, error: null };
      job.done = Promise.resolve().then(fn).then(
        (out) => Object.assign(job, { status: 'done', method: out.method, batchId: out.batchId }),
        (e) => {
          // HttpError membawa pesan untuk pengguna (termasuk 503 AI tidak tersedia) dan ditampilkan apa adanya;
          // hanya galat < 500 yang dianggap wajar. Galat lain dicatat dan diganti pesan umum.
          const expected = e instanceof HttpError && e.status < 500;
          if (!expected) console.error(`dacum convert ${id} tenant ${owner.tenantId} gagal:`, e);
          return Object.assign(job, { status: 'failed', method: e.method || null, error: e instanceof HttpError ? e.message : 'Gagal mengubah DACUM. Coba lagi atau hubungi ETA.' });
        },
      );
      jobs.set(id, job);
      return id;
    },
    /** Hanya pemilik (tenant + pengguna) yang bisa membaca; kedaluwarsa = null. */
    get(owner, id) {
      sweep();
      const j = jobs.get(id);
      if (!j || j.tenantId !== owner.tenantId || j.userId !== owner.userId) return null;
      if (j.status === 'done') return { status: 'done', method: j.method, batchId: j.batchId };
      if (j.status === 'failed') return { status: 'failed', method: j.method, error: j.error };
      return { status: 'running', method: null };
    },
    /** Untuk test dan drain: tunggu tugas selesai (berhasil atau gagal). */
    async settled(id) { const j = jobs.get(id); if (j) await j.done; },
  };
}

module.exports = { createJobs, TTL_MS };
