// Klien API sertifikat karyawan (spek docs/designs/sertifikat-kompetensi.md bagian 8). Bentuk data mengikuti
// apps/api/src/modules/dna/certifications.js. Isi berkas hanya lewat unggah/unduh bertoken, tidak pernah lewat JSON.
import { api } from '@/api/client'
import { raw, downloadFile } from '@/api/imports'
import { useSessionStore } from '@/stores/session'

export type ClaimStatus = 'suggested' | 'approved' | 'rejected'
export type Decision = 'approve' | 'reject'
export type ApprovalPolicy = 'supervisor_and_hr' | 'supervisor_or_hr'

export interface CertificationClaim {
  id: string; certificationId: string; userId: string; competencyId: string; competencyName: string
  reason: string | null; status: ClaimStatus
  supervisorDecision: Decision | null; supervisorAt: string | null; hrDecision: Decision | null; hrAt: string | null
  rejectNote: string | null; assessmentId: string | null
}
export interface Certification {
  id: string; userId: string; employeeName?: string; title: string; issuer: string; passedAt: string; expiresAt: string | null
  source: 'import' | 'upload'; fileName: string | null; hasFile: boolean; suggestedAt: string | null; claims: CertificationClaim[]
}
export interface QueueItem extends CertificationClaim {
  employeeName: string; certificationTitle: string; certificationIssuer: string; passedAt: string; expiresAt: string | null; hasFile: boolean; fileName: string | null
}
export interface CertificationInput { title: string; issuer: string; passedAt: string; expiresAt: string | null; userId?: string }

/** Batas berkas sama dengan API (413 di atasnya). */
export const MAX_FILE_BYTES = 10 * 1024 * 1024
export const FILE_ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp'

const call = <T>(path: string, init: RequestInit = {}) => api<{ data: T }>(`/dna/certifications${path}`, init, useSessionStore().token).then((r) => r.data)
const send = <T>(method: string, path: string, body: unknown = {}) => call<T>(path, { method, body: JSON.stringify(body) })

export const certificationsApi = {
  list: (userId?: string) => call<Certification[]>(userId ? `?userId=${encodeURIComponent(userId)}` : ''),
  create: (body: CertificationInput) => send<Certification>('POST', '', body),
  uploadFile: async (id: string, file: File) => (await (await raw(`/dna/certifications/${id}/file?filename=${encodeURIComponent(file.name)}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: file,
  })).json() as { data: Certification }).data,
  downloadFile: (id: string, filename: string) => downloadFile(`/dna/certifications/${id}/file`, filename),
  suggest: (id: string) => send<Certification>('POST', `/${id}/suggest`),
  remove: (id: string) => call<{ id: string; deleted: boolean }>(`/${id}`, { method: 'DELETE' }),
  queue: () => call<{ pending: QueueItem[]; recent: QueueItem[]; approval: ApprovalPolicy }>('/queue'),
  decide: (claimId: string, decision: Decision, note?: string) => send<CertificationClaim>('POST', `/claims/${claimId}/decision`, { decision, ...(note ? { note } : {}) }),
  reopen: (claimId: string) => send<CertificationClaim>('POST', `/claims/${claimId}/reopen`),
  suggestPending: () => send<{ processed: number; skipped: number; remaining: number }>('POST', '/suggest-pending'),
  settings: () => call<{ approval: ApprovalPolicy; options: ApprovalPolicy[] }>('/settings'),
  saveSettings: (approval: ApprovalPolicy) => send<{ approval: ApprovalPolicy; reevaluated: number }>('PUT', '/settings', { approval }),
}

/** Teks status saran untuk karyawan dan penyetuju (spek 8.4). */
export function claimStatusText(status: ClaimStatus): string {
  if (status === 'approved') return 'Terpenuhi lewat sertifikat'
  if (status === 'rejected') return 'Ditolak'
  return 'Menunggu persetujuan'
}

export const POLICY_TEXT: Record<ApprovalPolicy, { label: string; hint: string }> = {
  supervisor_and_hr: { label: 'Atasan dan HR', hint: 'Keduanya harus setuju. Karyawan tanpa atasan cukup disetujui HR.' },
  supervisor_or_hr: { label: 'Atasan atau HR', hint: 'Satu persetujuan dari atasan langsung atau HR sudah cukup.' },
}

/** Tanggal ISO (yyyy-mm-dd) dalam WIB. */
export const todayWib = (now = new Date()) => new Date(now.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10)
export const isExpired = (c: { expiresAt: string | null }, today = todayWib()) => Boolean(c.expiresAt) && (c.expiresAt as string) < today
