// Cadence 30 Des: layar penjelasan untuk modul terkunci. Spek: docs/designs/ui-alur-modul.md bagian 4.
import type { RouteRecordRaw } from 'vue-router'

export default [
  { path: '/modul/:key', name: 'modul-terkunci', component: () => import('./ModulTerkunciView.vue'), meta: { views: ['hr', 'atasan', 'admin'], flag: 'ui.alur_modul' } },
] satisfies RouteRecordRaw[]
