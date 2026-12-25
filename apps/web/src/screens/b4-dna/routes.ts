// B4 Developmental Needs (spek: docs/designs/b4-developmental-needs.md). Menggantikan screens/legacy-dna.
// Halaman POC lama (gap per karyawan, mulai wawancara) tetap di /m/dna (`dna-poc`) sampai B8 `my` menggantikannya.
// Impor sudah pindah ke B11 `cfg` (PK-U4, D4 UAT 11 Des); halaman ini hanya menautkan ke sana.
import type { RouteRecordRaw } from 'vue-router'
import { useSessionStore } from '@/stores/session'
import type { ViewKey } from '@/shell/views'

const B4_ROLES = ['hr_admin', 'supervisor', 'eta_admin']
const B4_VIEWS: ViewKey[] = ['hr', 'atasan', 'super']

/**
 * R1/R2/R4 review egm: menu `dna` terbuka untuk semua tampilan (aturan B0 6), tetapi layar B4 hanya untuk
 * HR, atasan, dan Super Admin dengan flag `dna.development` menyala. Selain itu diarahkan ke halaman POC.
 */
export function b4Open(session: { hasFlag: (k: string) => boolean; hasActiveRole: (list: readonly string[]) => boolean; activeView: ViewKey }): boolean {
  // Integrasi poc30 (drift P-A A1): peran aktif tampilan, bukan semua peran akun. HR + role_leader di tampilan Atasan
  // memakai token role_leader yang ditolak API B4.
  return session.hasFlag('dna.development') && session.hasActiveRole(B4_ROLES) && B4_VIEWS.includes(session.activeView)
}

export default [
  {
    path: '/dna', name: 'dna', component: () => import('./DevelopmentNeedsView.vue'),
    meta: { views: ['hr', 'atasan', 'karyawan', 'admin', 'super'], submodule: 'dna', menuKey: 'dna', title: 'Developmental Needs' },
    beforeEnter: () => (b4Open(useSessionStore()) ? true : { name: 'dna-poc' }),
  },
  // DN-1: wawancara AI khusus Developmental Needs (flag dna.development + dna.interview); tidak pernah ke /cc atau /aiv
  {
    path: '/dna/wawancara', name: 'dna-aiv', component: () => import('./DnaInterviewView.vue'),
    meta: { views: ['hr', 'atasan', 'karyawan'], submodule: 'dna', flags: ['dna.development', 'dna.interview'], menuKey: 'dna-aiv', title: 'Wawancara AI · Developmental Needs' },
  },
  {
    path: '/dna/wawancara/:id', name: 'dna-aiv-sesi', component: () => import('./DnaInterviewSessionView.vue'), props: true,
    meta: { views: ['atasan', 'karyawan'], submodule: 'dna', flags: ['dna.development', 'dna.interview'], menuKey: 'dna-aiv', title: 'Wawancara AI · Developmental Needs' },
  },
  // RV-3.17: koreksi dan hapus hasil asesmen, hanya HR
  {
    path: '/dna/hasil-asesmen', name: 'dna-asesmen', component: () => import('./AssessmentCorrectionView.vue'),
    meta: { views: ['hr'], submodule: 'dna', flags: ['dna.development', 'dna.assessment_correction'], menuKey: 'dna', title: 'Koreksi hasil asesmen' },
  },
  {
    path: '/m/dna', name: 'dna-poc', component: () => import('@/views/DnaView.vue'),
    meta: { submodule: 'dna', menuKey: 'dna', title: 'Developmental Needs · data dan asesmen' },
  },
] satisfies RouteRecordRaw[]
