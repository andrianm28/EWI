'use strict';
// Satu modul dalam satu waktu (MoM UAT 23 Des 4.7; spek docs/designs/pareto-wawancara-kompetensi.md §6.4.3).
// Titik serah ke thread EliteMentor: Rencana belajar karyawan menampilkan dan meluncurkan rencana aktif ini.

const ACTIVE_STATUSES = Object.freeze(['new', 'in_progress']);
const time = (v) => (v ? new Date(v).getTime() : null);

/** Urutan rencana: temuan TNA dulu, in_progress dulu, assignedAt naik (null terakhir), createdAt, id. */
function comparePlans(a, b) {
  const tna = Number(!b.findingId) - Number(!a.findingId);
  if (tna) return -tna;
  const prog = Number(b.status === 'in_progress') - Number(a.status === 'in_progress');
  if (prog) return prog;
  const ta = time(a.assignedAt); const tb = time(b.assignedAt);
  if (ta !== tb) return ta === null ? 1 : tb === null ? -1 : ta - tb;
  const ca = time(a.createdAt) || 0; const cb = time(b.createdAt) || 0;
  if (ca !== cb) return ca - cb;
  return String(a.id).localeCompare(String(b.id));
}

/** Rencana aktif karyawan: terkirim ke EliteMentor dan belum selesai; null bila tidak ada. */
function activePlanItem(items) {
  const candidates = (items || []).filter((p) => ACTIVE_STATUSES.includes(p.status) && p.assignmentStatus === 'sent');
  return candidates.sort(comparePlans)[0] || null;
}

module.exports = { activePlanItem, comparePlans };
