// Klien API layar Admin Tenant (B11). Bentuk data mengikuti apps/api/src/modules/tenant-admin; spek docs/designs/b11-admin-tenant.md.
import { ApiError, api } from '@/api/client'
import { downloadFile, type ImportBatch, type ImportKind, type ImportPreview, type Mapping } from '@/api/imports'
import { useSessionStore } from '@/stores/session'

const BASE = import.meta.env.VITE_API_BASE_URL ?? '/api'
const ROOT = '/tenant-admin'

export type UserStatus = 'active' | 'invited' | 'disabled'
export interface AdminUser {
  id: string; name: string | null; email: string; employeeId: string | null; role: string; roleLabel: string
  jobRoleId: string | null; jobRoleName: string | null; careerLevelId: string | null; supervisorId: string | null
  status: UserStatus; lastLoginAt: string | null; pendingLogin: boolean
}
export interface RoleOption { key: string; label: string }
export interface UserInput { name?: string; email?: string; role?: string; employeeId?: string | null; jobRoleId?: string | null; supervisorId?: string | null; status?: 'active' | 'disabled' }
export interface JobRole {
  id: string; name: string; division: string | null; description: string | null; levels: { id: string; name: string }[]
  competencyCount: number; employeeCount: number; dictionary: 'tersedia' | 'belum_tersedia'; sources: string[]
  lastImport: { filename: string; at: string } | null
}
export interface Competency { id: string; name: string; kind: string; source: string | null; definition?: string | null }
export interface LastImport { batchId: string; filename: string; source: string | null; uploadedAt: string; uploadedByName: string | null }
export interface ImportSummary {
  /** PK-U3: panel Paket DACUM terbuka (flag dna.dacum_package + dna.development) */
  dacumPackage?: boolean
  competencyModel: { jobRoleId: string; jobRoleName: string; competencyCount: number; status: 'terimpor' | 'belum'; lastImport: (LastImport & { imported: number | null }) | null }[]
  performance: { period: string; records: number; missed: number; lastImport: LastImport | null }[]
  integrations: {
    // lti (RV-1.19): EliteMentor diluncurkan lewat tool LTI yang aktif; sso dan webhookSync hanya benar bila jalurnya memang siap
    elitementor: { status: 'terkonfigurasi' | 'belum_dikonfigurasi'; organizationMapped: boolean; lti: boolean; sso: boolean; webhookSync: boolean }
    lms: { targets: string[]; gapExport: boolean }
  }
  /** PK-U4: langkah impor berurutan (nomor statis, hanya langkah yang terbuka untuk tenant dan aktor). */
  steps: ImportStep[]
}
/** Submodul rute impor admin (PK-U4: semua jenis impor ada di layar Admin). */
export type ImportArea = 'dna' | 'tna' | 'li' | 'cca' | 'lim'
export interface ImportStep {
  no: string; key: string; area: ImportArea; label: string; description: string
  lastImport: { batchId: string; filename: string; uploadedAt: string; uploadedByName: string | null; imported: number | null } | null
  /** RV-1.19: data langkah ini sudah ada, lewat impor atau cara lain. Hanya di langkah yang menjadi prasyarat langkah lain. */
  dataReady?: boolean
}
export interface ImportChoices { projects: { id: string; name: string }[]; programs: { key: string; name: string }[]; plans: { id: string; name: string }[] }
export const SOURCE_LABEL: Record<string, string> = { berkas: 'Berkas', hris: 'HRIS', okr: 'Sistem OKR', dacum: 'DACUM', hr_rule: 'Aturan HR', cca: 'Core Competencies', both: 'DACUM dan Core Competencies', eta: 'Form DACUM ETA', ai: 'DACUM diubah AI' }

const token = () => useSessionStore().token
const kindCache = new Map<string, Promise<{ data: ImportKind[] }>>()
const call = <T>(path: string, init: RequestInit = {}) => api<T>(`${ROOT}${path}`, init, token())
const send = <T>(method: string, path: string, body?: unknown) => call<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) })

export const tenantAdmin = {
  roles: () => call<{ data: RoleOption[] }>('/roles'),
  users: () => call<{ data: AdminUser[]; meta: { total: number; sso: boolean } }>('/users'),
  inviteUser: (body: UserInput) => send<{ data: AdminUser; invited: boolean }>('POST', '/users', body),
  updateUser: (id: string, body: UserInput) => send<{ data: AdminUser }>('PATCH', `/users/${id}`, body),
  resendInvite: (id: string) => send<{ data: { sent: boolean } }>('POST', `/users/${id}/invite`, {}),
  jobRoles: () => call<{ data: JobRole[] }>('/job-roles'),
  createJobRole: (body: { name: string; division?: string | null }) => send<{ data: JobRole }>('POST', '/job-roles', body),
  updateJobRole: (id: string, body: { name?: string; division?: string | null }) => send<{ data: JobRole }>('PATCH', `/job-roles/${id}`, body),
  competencies: (id: string) => call<{ data: Competency[] }>(`/job-roles/${id}/competencies`),
  importSummary: () => call<{ data: ImportSummary }>('/imports/summary'),
  // alur impor yang sama dengan rute HR lama, lewat gerbang Admin Tenant. Jenis per area disimpan per token: masuk,
  // keluar, atau ganti tampilan memutar token, jadi daftar jenis milik peran/tenant lain tidak terbawa.
  importKinds(area: ImportArea) {
    const key = `${token() ?? ''}:${area}`
    let p = kindCache.get(key)
    if (!p) {
      if (kindCache.size > 20) kindCache.clear()
      p = call<{ data: ImportKind[] }>(`/imports/${area}/templates`)
      p.catch(() => kindCache.delete(key))
      kindCache.set(key, p)
    }
    return p
  },
  importChoices: () => call<{ data: ImportChoices }>('/imports/choices'),
  invitePending: () => send<{ data: { sent: number } }>('POST', '/invitations/pending', {}),
  downloadTemplate: (area: ImportArea, kind: string, format: 'xlsx' | 'csv') =>
    downloadFile(`${ROOT}/imports/${area}/templates/${kind}.${format}`, `template-elgos-${kind}.${format}`),
  async upload(area: ImportArea, kind: string, file: File) {
    const headers = new Headers({ 'Content-Type': 'application/octet-stream' })
    const t = token()
    if (t) headers.set('Authorization', `Bearer ${t}`)
    const res = await fetch(`${BASE}${ROOT}/imports/${area}/${kind}?filename=${encodeURIComponent(file.name)}`, { method: 'POST', headers, body: file })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) throw new ApiError(res.status, body?.error?.code ?? 'ERROR', body?.error?.message ?? 'Terjadi kesalahan')
    return body as { data: ImportBatch }
  },
  preview: (area: ImportArea, id: string, mapping: Mapping, options: Record<string, string>) =>
    send<{ data: ImportPreview }>('POST', `/imports/${area}/batches/${id}/preview`, { mapping, options }),
  commit: (area: ImportArea, id: string, mapping: Mapping, options: Record<string, string>) =>
    send<{ data: ImportBatch }>('POST', `/imports/${area}/batches/${id}/commit`, { mapping, options }),
}
