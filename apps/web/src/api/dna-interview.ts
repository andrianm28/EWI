// Klien API wawancara AI Developmental Needs (DN-1). Bentuk respons: docs/designs/dn1-wawancara-ai-dna.md bagian 6.
import { api } from '@/api/client'
import type { SessionConsent } from '@/api/consent-texts'
import { useSessionStore } from '@/stores/session'
import type { Tier } from '@/screens/b4-dna/api'

export type DnaTier = 'leader' | 'employee' | 'pareto'
export type DnaStatus = 'assigned' | 'in_progress' | 'completed' | 'cancelled'
export type DnaTheme = 'competencies' | 'levels' | 'targets' | 'priorities' | 'basic' | 'intermediate' | 'advanced' | 'support'
export type BlockedBy = null | 'LEADER_INTERVIEW_REQUIRED' | 'DICTIONARY_REVIEW_PENDING'

export interface DnaAssignment {
  id: string; tier: DnaTier; jobRoleId: string; jobRoleName: string | null; status: DnaStatus; dueDate: string; durationMinutes: number; completedAt: string | null
}
export interface LeaderRow {
  userId: string; name: string | null; teamTotal: number; assignment: { id: string; status: DnaStatus; dueDate: string } | null; teamAssigned: number; teamDone: number
}
export interface TeamMember { userId: string; name: string | null; assignment: { id: string; status: DnaStatus } | null }
/** Kompetensi Pareto: anggota dan penugasan wawancara Pareto terbarunya. */
export interface ParetoMember { userId: string; name: string | null; assignment: { id: string; status: DnaStatus; dueDate: string } | null }
export type ParetoBlockedBy = 'PARETO_EMPTY' | 'DICTIONARY_NOT_APPROVED' | 'LEADER_INTERVIEW_REQUIRED' | 'DICTIONARY_REVIEW_PENDING' | null
export interface ParetoHr {
  enabled: boolean; assignBy: 'hr_or_leader' | 'leader_after_validation'; dictionaryApproved: boolean
  list: { competencyId: string; name: string; rank: number }[]; employees: ParetoMember[]
  kpis: { employees: number; assigned: number; completed: number; scoreProposalsPending: number }
}
/** Bagian DN-1 (leaderAssignment, team, ...) hanya ada bila dna.interview menyala; pareto hanya bila dna.pareto menyala. */
export interface LeaderJob {
  jobRoleId: string; jobRoleName: string; leaderAssignment?: DnaAssignment | null; canAssign?: boolean; blockedBy?: BlockedBy; team?: TeamMember[]
  pareto?: { canAssign: boolean; blockedBy: ParetoBlockedBy; team: ParetoMember[] }
}
export type DnaAssignments =
  | { role: 'hr'; mine: DnaAssignment[]; jobRole: { id: string; name: string }; leaders?: LeaderRow[]
      kpis?: { leadersEligible: number; leadersAssigned: number; leadersCompleted: number; employeesCompleted: number; dictionaryProposalsPending: number; scoreProposalsPending: number; unscored: number }
      pareto?: ParetoHr }
  | { role: 'leader'; mine: DnaAssignment[]; jobs: LeaderJob[] }
  | { role: 'employee'; mine: DnaAssignment[] }
export interface AssignResult { tier: DnaTier; assigned: (DnaAssignment & { assigneeId: string })[]; skipped: { userId: string; reason: string }[]; rejected: string[] }

export interface DnaQuestion { position: number; theme: DnaTheme; text: string; options: string[] }
export interface DnaTurn { role: 'ai' | 'participant'; theme: DnaTheme; text: string; options: string[] | null }
export interface SummaryProposal {
  kind: 'add' | 'change' | 'retire'; competencyName: string | null
  current: { programTier: Tier | null; requiredScore: number | null } | null
  proposed: { name?: string; programTier?: Tier; requiredScore?: number }; reason: string | null
}
export interface DnaSummary { themes: { theme: DnaTheme; question: string | null; answer: string | null }[]; proposals?: SummaryProposal[]; createdAt: string }
export interface DnaSession extends SessionConsent {
  assignment: DnaAssignment & { restartsLeft: number }
  step: 'consent' | 'chat' | 'summary' | 'done' | 'cancelled'
  turns: DnaTurn[]; answerCount: number; questionCount: number
  /** Kompetensi Pareto: tema p1..pN dengan label nama kompetensi (hanya tier pareto) */
  themes?: { theme: string; label: string | null }[]
  competencies: { covered: number; total: number }
  summary: DnaSummary | null
}

export interface DictionaryProposal {
  id: string; kind: 'add' | 'change' | 'retire'; status: string; competencyId: string | null; competencyName: string
  current: { name: string; programTier: Tier | null; requiredScore: number | null } | null
  proposed: { name: string | null; programTier: Tier | null; requiredScore: number | null }
  reason: string | null; proposer: { userId: string; name: string | null }; createdAt: string
}
export interface ScoreProposal {
  id: string; user: { id: string; name: string | null }; competency: { id: string; code: string | null; name: string; programTier: Tier | null }
  score: number; scoreSecond: number | null; agreement: boolean; confidence: number | null; evidence: string | null
  current: { score: number; source: string; assessedAt: string } | null; completedAt: string
  /** Kompetensi Pareto §6.3: hanya ada bila flag dna.pareto menyala; gap dari skor usulan (perkiraan). */
  gapPercent?: number | null; paretoRank?: number | null
}
export interface Unscored { id: string; user: { id: string; name: string | null }; completedAt: string; scoringError: string | null }

const call = <T>(path: string, init: RequestInit = {}) => api<{ data: T }>(`/dna/interview${path}`, init, useSessionStore().token).then((r) => r.data)
const send = <T>(method: string, path: string, body: unknown) => call<T>(path, { method, body: JSON.stringify(body) })
const enc = encodeURIComponent

export const dnaInterview = {
  assignments: (jobRoleId?: string | null) => call<DnaAssignments>(`/assignments${jobRoleId ? `?jobRoleId=${enc(jobRoleId)}` : ''}`),
  assign: (tier: DnaTier, jobRoleId: string, assigneeIds: string[], dueDate: string) => send<AssignResult>('POST', '/assignments', { tier, jobRoleId, assigneeIds, dueDate }),
  cancel: (id: string) => send<DnaAssignment>('PATCH', `/assignments/${id}`, { status: 'cancelled' }),
  session: (id: string) => call<DnaSession>(`/assignments/${id}/session`),
  consent: (id: string, consentVersion: string) => send<{ question: DnaQuestion | null }>('POST', `/assignments/${id}/consent`, { consentVersion }),
  /** Tanpa text: minta (ulang) pertanyaan berikutnya. */
  turn: (id: string, text?: string) => send<{ question: DnaQuestion | null; done: boolean }>('POST', `/assignments/${id}/turns`, text === undefined ? {} : { text }),
  summarize: (id: string) => send<DnaSummary>('POST', `/assignments/${id}/summary`, {}),
  confirm: (id: string) => send<{ status: 'completed'; proposals?: number }>('POST', `/assignments/${id}/summary/confirm`, {}),
  restart: (id: string) => send<{ restartsLeft: number }>('POST', `/assignments/${id}/restart`, {}),
  dictionaryProposals: (jobRoleId: string) => call<DictionaryProposal[]>(`/dictionary-proposals?jobRoleId=${enc(jobRoleId)}`),
  decideDictionary: (id: string, decision: 'accept' | 'reject') => send<{ status: string; competencyId: string | null }>('POST', `/dictionary-proposals/${id}/decision`, { decision }),
  scoreProposals: (jobRoleId: string) => call<ScoreProposal[]>(`/score-proposals?jobRoleId=${enc(jobRoleId)}`),
  decideScores: (ids: string[], decision: 'approve' | 'reject') =>
    send<{ approved?: string[]; rejected?: string[]; skipped: { id: string; reason: string }[] }>('POST', '/score-proposals/decision', { ids, decision }),
  unscored: (jobRoleId: string) => call<Unscored[]>(`/assignments/unscored?jobRoleId=${enc(jobRoleId)}`),
  rescore: (id: string) => send<{ queued: true }>('POST', `/assignments/${id}/score`, {}),
}

export const DNA_THEME_LABEL: Record<DnaTheme, string> = {
  competencies: 'Kompetensi yang kurang atau tidak relevan',
  levels: 'Tingkat Basic, Intermediate, Advanced',
  targets: 'Target tiap modul',
  priorities: 'Modul paling kritis',
  basic: 'Modul Basic',
  intermediate: 'Modul Intermediate',
  advanced: 'Modul Advanced',
  support: 'Dukungan yang dibutuhkan',
}
export const DNA_STATUS_LABEL: Record<DnaStatus | 'none', string> = {
  none: 'Belum ditugaskan', assigned: 'Ditugaskan', in_progress: 'Sedang berjalan', completed: 'Selesai', cancelled: 'Dibatalkan',
}
export const PROPOSAL_KIND_LABEL: Record<'add' | 'change' | 'retire', string> = { add: 'Tambah', change: 'Ubah', retire: 'Pensiunkan' }
