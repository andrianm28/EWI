// B8 Karyawan: "Hasil saya" (beranda tampilan karyawan) dan "Rencana belajar". Kontrak rute: docs/designs/b0-fondasi-ui.md
// bagian 5.3; spek: docs/designs/b8-karyawan.md "Layar web". Gerbang sama dengan API: /api/my di balik flag learner.home,
// /api/my/learning-plan butuh TNA aktif. Begitu `my` terbuka, homeFor('karyawan') mengarah ke sini dan "Karyawan (saya)"
// mulai ditawarkan ke akun multi-tampilan (K2). RV-1.14 bagian 14: Rencana belajar dan contohnya ikut flag module.li
// (flag saja, tanpa entitlement LI), sama dengan /api/my/learning-plan.
import type { RouteRecordRaw } from 'vue-router'

export default [
  { path: '/my', name: 'my', component: () => import('./MyResultsView.vue'), meta: { views: ['karyawan'], flag: 'learner.home', title: 'Hasil saya' } },
  // P-C C5 (R16 dibalik 30 Nov): halaman contoh statis, gerbang sama dengan `my`
  { path: '/my/contoh-rekomendasi', name: 'my-contoh', component: () => import('./ContohRekomendasiView.vue'), meta: { views: ['karyawan'], flags: ['learner.home', 'module.li'], menuKey: 'my', title: 'Contoh rekomendasi' } },
  { path: '/li', name: 'li', component: () => import('./LearningPlanView.vue'), meta: { views: ['karyawan'], flags: ['learner.home', 'module.li'], submodule: 'tna', title: 'Rencana belajar' } },
  // Antrean HR untuk permintaan data karyawan (keputusan user 23 Nov). Peran sama dengan requireRole(HR_ADMIN) di API (Admin ETA ikut lolos).
  { path: '/permintaan-data', name: 'dsr', component: () => import('./DataRequestsHrView.vue'), meta: { views: ['hr'], roles: ['hr_admin', 'eta_admin'], title: 'Permintaan data karyawan' } },
] satisfies RouteRecordRaw[]
