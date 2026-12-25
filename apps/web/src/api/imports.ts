// R3-3: tipe impor file XLSX/CSV (unggah -> petakan kolom -> pratinjau -> simpan) dan unduhan berkas bertoken.
// PK-U4: klien impor HR dihapus; semua impor lewat layar Admin (api/tenantAdmin.ts).
import { ApiError } from '@/api/client'
import { useSessionStore } from '@/stores/session'

const BASE = import.meta.env.VITE_API_BASE_URL ?? '/api'

export interface ImportField { key: string; header: string; required: boolean; oneOf: string | null; help: string | null; example: string | number | null }
export interface ImportOption { key: string; label: string; type: 'text' | 'date' | 'project' | 'lim_plan' | 'jobRole'; required?: boolean }
export interface ImportKind { key: string; label: string; description: string; fields: ImportField[]; options: ImportOption[] }
export type Mapping = Record<string, string | null>
/** older (hasil DNA, RV-3.17): nomor baris yang tersimpan tetapi belum dipakai karena sudah ada hasil yang lebih baru. */
export interface ImportResult { imported: number; rejectedCount: number; rejected: { row: number; reason: string }[]; older?: number[]; [k: string]: unknown }
export interface ImportBatch {
  id: string; kind: string; filename: string; status: 'uploaded' | 'committed'; rowCount: number; headers: string[]
  mapping: Mapping; options: Record<string, string>; result: ImportResult | null; createdAt: string; committedAt: string | null
  createdByName: string | null; sample?: Record<string, unknown>[]
}
export interface ImportPreview {
  valid: number; rejectedCount: number; rejected: { row: number; reason: string }[]
  sample: { row: number; values: Record<string, unknown> }[]
}

const token = () => useSessionStore().token

/** fetch dengan token untuk respons non-JSON (unduhan file). Dipakai juga oleh lna.ts. */
export async function raw(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers)
  const t = token()
  if (t) headers.set('Authorization', `Bearer ${t}`)
  const res = await fetch(`${BASE}${path}`, { ...init, headers })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new ApiError(res.status, body?.error?.code ?? 'ERROR', body?.error?.message ?? 'Terjadi kesalahan')
  }
  return res
}

/** Mengunduh `path` (dengan token) sebagai berkas `filename`. */
export async function downloadFile(path: string, filename: string) {
  const res = await raw(path)
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
