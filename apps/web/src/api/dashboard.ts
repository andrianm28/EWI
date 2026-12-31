// GET /api/dashboard (B3). Bentuk respons: docs/designs/b3-dashboard.md bagian 3.2.
import { api } from './client'

export interface Agreement { percent: number | null; approved: number; reviewed: number; targetPercent: number }
export interface AnalysisDays { median: number; sessions: number; targetDays: number }
export interface DashboardModule { no: number; key: 'lna' | 'li' | 'ld' | 'lim' | 'cp'; active: boolean; parts?: { key: string; active: boolean }[] }
export interface ParetoRow { key: string; label: string; competencyId: string | null; people: number; score: number; share: number; cumulativeShare: number; hot: boolean }
export type ActionKey = 'review_pending' | 'interviews_open' | 'plan_needs_module' | 'non_training_findings' | 'competencies_unapproved'
  | 'ina_assigned' | 'ina_completed' | 'ina_verifications'

/** Angka yang dimulai dari karyawan; null = modul sumbernya tertutup. Spek: docs/designs/ui-alur-modul.md bagian 6. */
export interface Workforce {
  total: number
  competency: { gap: number; above: number; met: number; incomplete: number } | null
  interviews: { assigned: number; completed: number } | null
}

export interface DashboardSummary {
  scope: 'all' | 'team'
  people: number
  kpis: {
    employeesAnalyzed: number | null
    competencyGaps: number | null
    okrGaps: number | null
    aiHrAgreement: Agreement | null
    analysisDays: AnalysisDays | null
  }
  modules: DashboardModule[]
  pareto: { rows: ParetoRow[]; total: number; hotCount: number } | null
  actions: { key: ActionKey; count: number }[]
  /** Hanya dikirim bila flag dashboard.people_first menyala. */
  workforce?: Workforce
}

export async function fetchDashboard(token: string | null): Promise<DashboardSummary> {
  return (await api<{ data: DashboardSummary }>('/dashboard', {}, token)).data
}
