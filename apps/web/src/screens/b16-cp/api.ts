// Klien API B16 Career & Promotion. Bentuk data mengikuti apps/api/src/modules/dna/career-routes.js.
import { api } from '@/api/client'
import { useSessionStore } from '@/stores/session'

export type Tier = 'basic' | 'intermediate' | 'advanced'
export type CareerStatus = 'no_path' | 'below_current' | 'top_level' | 'next_no_requirement' | 'eligible' | 'program_passed_okr_low' | 'program_passed_no_okr' | 'on_track'
export type DecisionState = 'none' | 'supervisor_recommend' | 'supervisor_hold' | 'approved' | 'hold'
export type Action = 'recommend' | 'hold' | 'approve'
export type ReinterviewVerdict = 'confirmed' | 'retention_drop' | 'missing'
export interface Ref { id: string; name: string }
export interface NextLevel extends Ref { requiredProgramTier: Tier | null }
export interface MapRow {
  id: string; name: string | null; division: string | null; department?: string | null; jobRoleId: string | null; jobRoleName: string | null
  level: Ref | null; programs: { tier: Tier; passed: boolean }[]; okr: { achievement: number; period: string | null; count: number } | null
  status: CareerStatus; nextLevel: NextLevel | null; decisionState: DecisionState
  /** Kompetensi Pareto §6.6: hanya ada bila flag dna.pareto menyala; syarat program diganti "Pareto terpenuhi". */
  paretoMet?: boolean; pareto?: ParetoProgress | null
  /** Alasan status no_path (null bila ada jalur). */
  noPathReason?: NoPathReason | null
}
export type NoPathReason = 'no_job_role' | 'no_level' | 'no_dictionary' | 'no_pareto'
export interface ParetoProgress { met: number; total: number }
export interface CareerMap { okrMin: number; kpi: { employees: number; divisions: number; eligible: number; awaitingDecision: number; belowCurrent: number }; divisions: string[]; employees: MapRow[] }
export interface Evidence {
  person: { id: string; name: string | null; division: string | null; department?: string | null; jobRoleName: string | null; level: Ref | null }
  status: CareerStatus; nextLevel: NextLevel | null; programsPassed: Tier[]
  paretoMet?: boolean; pareto?: ParetoProgress | null; noPathReason?: NoPathReason | null
  okr: { achievement: number; min: number; met: boolean; period: string | null; count: number } | null
  /** CP-7: ringkasan wawancara ulang LIM terbaru; khusus HR (atasan selalu null). */
  reinterview: { verdict: ReinterviewVerdict; completedAt: string } | null; supervisorRecommendation: { decision: 'recommend' | 'hold'; byName: string | null; at: string } | null
}
export interface Paths { jobRole: Ref | null; okrMin: number; levels: { id: string; order: number; name: string; requiredProgramTier: Tier | null; moduleCount: number; employees: number; readyForNext: number }[] }
export interface Stage { decision: string; byName: string | null; at: string; note: string | null }
export interface DecisionRow {
  employee: { id: string; name: string | null; division: string | null; department?: string | null; jobRoleName: string | null }
  fromLevel: Ref | null; toLevel: Ref | null
  requirement: { programPassed?: boolean; paretoMet?: boolean; okr: { achievement: number; min: number; met: boolean } | null }
  eligible: boolean; supervisor: Stage | null; hr: Stage | null; actions: Action[]; blockedReason: string | null
}

const call = <T>(path: string, init: RequestInit = {}) => api<{ data: T }>(path, init, useSessionStore().token).then((r) => r.data)

export const cpApi = {
  map: () => call<CareerMap>('/dna/career/map'),
  evidence: (userId: string) => call<Evidence>(`/dna/career/employees/${userId}/evidence`),
  paths: () => call<Paths>('/dna/career/paths'),
  decisions: () => call<DecisionRow[]>('/dna/career/decisions'),
  decide: (userId: string, stage: 'supervisor' | 'hr', decision: Action, note?: string) =>
    call<DecisionRow>(`/dna/career/decisions/${userId}/${stage}`, { method: 'POST', body: JSON.stringify({ decision, note: note || undefined }) }),
}

export const TIER_LABEL: Record<Tier, string> = { basic: 'Basic', intermediate: 'Intermediate', advanced: 'Advanced' }
