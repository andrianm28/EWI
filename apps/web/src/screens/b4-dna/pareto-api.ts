// Kompetensi Pareto (spek docs/designs/pareto-wawancara-kompetensi.md §6.1, §6.4).
import { api } from '@/api/client'
import { useSessionStore } from '@/stores/session'

const call = <T>(path: string, init: RequestInit = {}) => api<{ data: T }>(path, init, useSessionStore().token).then((r) => r.data)
const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } })

export interface ParetoItem { competencyId: string; code: string | null; name: string; programTier: string | null; requiredScore: number; rank: number }
export interface JobCompetency { id: string; code: string | null; name: string; programTier: string | null; kind: string; jobRoleId: string | null }
export type ParetoStatus = 'met' | 'gap' | 'not_assessed'
export interface ParetoPlanRow {
  competencyId: string; code: string | null; name: string; rank: number; score: number | null; target: number; gapPercent: number | null; status: ParetoStatus
  course: { source: string; ref: string; title: string } | null
  module: { id: string; code: string; status: { key: string; via: string | null } } | null
  plan: { id: string; status: string; assignmentStatus: string | null; active: boolean } | null
}
export interface AssignOutcome { plan: { id: string }; assignment: { status: 'sent' | 'not_sent'; code?: string; message?: string } }

export const paretoApi = {
  list: (jobRoleId: string) => call<ParetoItem[]>(`/dna/job-roles/${jobRoleId}/pareto`),
  save: (jobRoleId: string, competencyIds: string[]) => call<ParetoItem[]>(`/dna/job-roles/${jobRoleId}/pareto`, json('PUT', { competencyIds })),
  competencies: (jobRoleId: string) => call<JobCompetency[]>(`/dna/competencies?jobRoleId=${encodeURIComponent(jobRoleId)}`),
  plan: (userId: string) => call<{ competencies: ParetoPlanRow[] }>(`/dna/employees/${userId}/pareto-plan`),
  assign: (userId: string, competencyId: string) => call<AssignOutcome>(`/dna/employees/${userId}/pareto-plan`, json('POST', { competencyId })),
  resend: (userId: string, planId: string) => call<AssignOutcome>(`/dna/employees/${userId}/pareto-plan/${planId}/send`, json('POST', {})),
}
