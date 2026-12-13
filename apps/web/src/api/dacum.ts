// PK-U3 Paket DACUM: satu workbook mengisi jabatan, jenjang, job function, kamus, dan library modul.
// Layar Admin memakai /api/tenant-admin/dacum-package (docs/designs/pk-u3-paket-dacum.md bagian 7).
import { api } from '@/api/client'
import { downloadFile, raw } from '@/api/imports'
import { useSessionStore } from '@/stores/session'

const BASE = '/tenant-admin/dacum-package'

export interface SheetMessage { sheet: string; row: number | null; message: string }
export interface Count { created: number; updated: number; unchanged: number }
export interface PackageSummary {
  jobRole: 'baru' | 'ada'; levels: Count; jobFunctions: Count; competencies: Count; modules: Count; items: number; pendingApproval: number
}
export interface PackagePreview {
  jobRole: string | null; isNewJobRole: boolean | null; summary: PackageSummary | null
  errors: SheetMessage[]; warnings: SheetMessage[]
  sample: { code: string; name: string; programTier: string | null; status: string }[]; canCommit: boolean
}
export type PackageSource = 'paket' | 'eta' | 'ai'
export interface PackageBatch { id: string; filename: string; status: 'uploaded' | 'committed'; source: PackageSource; createdAt: string; committedAt: string | null }
export interface ConvertJob { status: 'running' | 'done' | 'failed'; method: 'eta' | 'ai' | null; batchId?: string; error?: string }

const call = <T>(path: string, init: RequestInit = {}) => api<T>(path, init, useSessionStore().token)
const sendFile = async <T>(path: string, file: File) => {
  const res = await raw(path, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file })
  return (await res.json()) as T
}

export const dacum = {
  upload: (file: File) => sendFile<{ data: { batch: PackageBatch; preview: PackagePreview } }>(`${BASE}?filename=${encodeURIComponent(file.name)}`, file),
  get: (id: string) => call<{ data: { batch: PackageBatch; preview: PackagePreview | null } }>(`${BASE}/${id}`),
  commit: (id: string) => call<{ data: { batch: PackageBatch; summary: PackageSummary } }>(`${BASE}/${id}/commit`, { method: 'POST', body: '{}' }),
  convert: (file: File, jobRole: string) => sendFile<{ data: { id: string } }>(`${BASE}/convert?jobRole=${encodeURIComponent(jobRole)}&filename=${encodeURIComponent(file.name)}`, file),
  job: (id: string) => call<{ data: ConvertJob }>(`${BASE}/convert/${id}`),
  template: () => downloadFile(`${BASE}/template.xlsx`, 'template-paket-dacum-elgos.xlsx'),
  workbook: (id: string) => downloadFile(`${BASE}/${id}/workbook.xlsx`, 'paket-dacum.xlsx'),
}
