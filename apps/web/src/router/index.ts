import { createRouter, createWebHistory, loadRouteLocation, type RouteLocationNormalized, type RouteRecordRaw } from 'vue-router'
import { bindRoutes, useSessionStore, type Gates } from '@/stores/session'
import type { SubmoduleKey } from '@/modules'
import { VIEW_HOME, type ViewKey } from '@/shell/views'
import { testRoutes } from '@/screens/ui-kit/test-routes'

// Kontrak rute (docs/designs/b0-fondasi-ui.md bagian 5.3):
// tiap paket layar menambah src/screens/<paket>/routes.ts (export default RouteRecordRaw[]).
// Nama rute layar utama = kunci menu di src/shell/menu.ts, sehingga butir menunya muncul sendiri.
// Berkas ini tidak perlu diedit paket lain.
declare module 'vue-router' {
  interface RouteMeta {
    /** Tanpa login. */
    public?: boolean
    /** Judul di top bar dan judul tab. Default: label butir menu. */
    title?: string
    /** Tampilan yang boleh membuka rute ini. */
    views?: ViewKey[]
    /** Flag yang harus menyala. */
    flag?: string
    /** Flag tambahan yang semuanya harus menyala (mis. modul + fitur di dalamnya). */
    flags?: string[]
    /** Kompetensi Pareto: minimal satu flag ini menyala (mis. dna.interview atau dna.pareto) */
    anyFlags?: string[]
    /** Submodul yang harus dimiliki dan menyala. */
    submodule?: SubmoduleKey
    /** Modul 2–5: produk entitlement yang harus dimiliki tenant (mis. 'full_suite'), sama dengan pemeriksaan API-nya. */
    entitlement?: string
    /** Butir menu yang menyala saat rute ini terbuka (untuk layar anak). */
    menuKey?: string
    /** Peran asli (dari API) yang boleh membuka rute ini, mis. ['hr_admin', 'eta_admin']. Tanpa ini: semua peran. */
    roles?: string[]
    /** Rute lama `/m/:key`: param `key` adalah submodul yang harus terbuka. Paket baru memakai `submodule`. */
    submoduleParam?: boolean
  }
}

const screenModules = import.meta.glob<{ default: RouteRecordRaw[] }>('@/screens/*/routes.ts', { eager: true })

// Build uji (VITE_UI_KIT=1): rute uji menggantikan rute asli bernama sama, supaya test shell tetap menguji
// aturan menu dan tampilan tanpa bergantung pada layar paket (mis. `dash` asli dari B3).
const tests = import.meta.env.VITE_UI_KIT === '1' ? testRoutes() : []
const replaced = (r: RouteRecordRaw) => tests.some((t) => t.name === r.name || t.path === r.path)

const routes: RouteRecordRaw[] = [
  { path: '/login', name: 'login', component: () => import('@/views/LoginView.vue'), meta: { public: true, title: 'Masuk' } },
  { path: '/masuk', name: 'email-link', component: () => import('@/views/EmailLinkView.vue'), meta: { public: true, title: 'Masuk' } },
  { path: '/', name: 'home', component: () => import('@/views/HomeView.vue'), meta: { title: 'Beranda' } },
  ...Object.keys(screenModules).sort().flatMap((k) => screenModules[k]!.default).filter((r) => !replaced(r)),
  ...tests,
  // Gap C9: penangkap semua rute, harus paling akhir. Tidak publik: pengguna belum masuk diarahkan ke login.
  { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('@/views/NotFoundView.vue'), meta: { title: 'Halaman tidak ditemukan' } },
]

// vue-router menimpa nama rute ganda tanpa peringatan. Dengan banyak paket paralel, lebih baik gagal keras:
// aplikasi tidak terpasang dan e2e PR yang membawa nama atau path ganda langsung merah.
function assertUnique(list: RouteRecordRaw[]) {
  const names = new Set<string>()
  const paths = new Set<string>()
  for (const r of list) {
    const name = String(r.name ?? '')
    if (!name) throw new Error(`Rute ${r.path} tidak punya nama`)
    if (names.has(name)) throw new Error(`Nama rute ganda: ${name}`)
    if (paths.has(r.path)) throw new Error(`Path rute ganda: ${r.path}`)
    // Kontrak 5.3: rute paket datar. Anak dan alias tidak ikut diperiksa, jadi ditolak supaya tidak lolos diam-diam.
    if (r.children?.length || r.alias) throw new Error(`Rute ${name} memakai children/alias; daftarkan sebagai rute datar`)
    names.add(name)
    paths.add(r.path)
  }
}
assertUnique(routes)

const router = createRouter({ history: createWebHistory(), routes })

type Session = Gates

/** Status gerbang rute: `plan` = di luar plan organisasi, `plan_off` = sama dan flagnya juga mati, `off` = hanya flag yang mati. */
export type RouteGate = 'open' | 'plan' | 'plan_off' | 'off' | 'uji' | 'hidden'

/**
 * RV-1.31 (MoM UAT 23 Des butir 1, pengguna 31 Des): dengan flag uji.menu_terkunci, layar di luar skrip uji tampil terkunci
 * walau modulnya menyala (module.li dan module.ld dibutuhkan jalur lain di skrip). Hanya di layar; API tidak berubah.
 */
export const UJI_TERKUNCI = ['req', 'ld', 'lib', 'prog']
const ujiLocked = (name: unknown, session: Session) =>
  session.access?.flags['uji.menu_terkunci'] === true && session.access.flags['ui.alur_modul'] === true && typeof name === 'string' && UJI_TERKUNCI.includes(name)

/** Satu sumber aturan gerbang (spek ui-alur-modul 4.1): dipakai penjaga rute, menu, dan layar modul terkunci. */
function gateOf(meta: RouteLocationNormalized['meta'], params: RouteLocationNormalized['params'], session: Session, view?: ViewKey): RouteGate {
  const key = (meta.submodule ?? (meta.submoduleParam ? params.key : undefined)) as SubmoduleKey | undefined
  // poc30-pa A1: peran yang aktif di tampilan itu (mis. pimpinan aktif tidak membuka layar khusus supervisor)
  const roles = view && session.rolesFor ? session.rolesFor(view) : session.roles
  if (meta.roles && !roles.some((r) => meta.roles!.includes(r))) return 'hidden'
  // Gagal-tertutup: API lama tanpa `products` berarti produk tidak diketahui, jadi modulnya disembunyikan
  const owned = (!key || !!session.access?.submodules.includes(key)) && (!meta.entitlement || !!session.access?.products?.includes(meta.entitlement))
  const needed = [meta.flag, ...(meta.flags ?? []), key && `module.${key}`].filter((f): f is string => !!f)
  const menyala = (f: string) => session.access?.flags[f] === true
  const on = needed.every(menyala) && (!meta.anyFlags || meta.anyFlags.some(menyala))
  if (owned) return on ? 'open' : 'off'
  return on ? 'plan' : 'plan_off'
}

const passesGates = (...args: Parameters<typeof gateOf>) => gateOf(...args) === 'open'

/** Status gerbang rute bernama `name` untuk tampilan `view`. Rute ber-param wajib tidak bisa diperiksa: `hidden`. */
export function routeGate(name: string, view: ViewKey, session: Session = useSessionStore()): RouteGate {
  if (!router.hasRoute(name)) return 'hidden'
  let target: ReturnType<typeof router.resolve>
  try { target = router.resolve({ name }) } catch { return 'hidden' }
  if (target.meta.views && !target.meta.views.includes(view)) return 'hidden'
  const gate = gateOf(target.meta, target.params, session, view)
  return gate === 'open' && ujiLocked(name, session) ? 'uji' : gate
}

/**
 * Rute terdaftar, boleh dibuka tampilan `view`, dan gerbangnya (flag, submodul, peran, entitlement) lolos. Dipakai menu dan
 * layar supaya tautan tidak memantul ke beranda saat diklik. Rute ber-param wajib tidak bisa diperiksa: false.
 */
export function routeOpen(name: string, view: ViewKey, session: Session = useSessionStore()): boolean {
  return routeGate(name, view, session) === 'open'
}

/**
 * Nama rute beranda sebuah tampilan: layar khususnya (dash, my, users, tenants) bila sudah terpasang dan
 * gerbangnya lolos, selain itu Beranda.
 */
export function homeFor(view: ViewKey, session: Session = useSessionStore()): string {
  const name = VIEW_HOME[view]
  return routeOpen(name, view, session) ? name : 'home'
}

// Satu sumber untuk "layar beranda tampilan ini sudah bisa dibuka": dipakai penjaga rute, daftar tampilan
// di store, dan butir peralihan di menu. Rute bersifat statis (tidak ada addRoute saat runtime).
bindRoutes((view, session) => homeFor(view, session) !== 'home')

/**
 * poc30-pa A6 (NFR-02): mulai unduh chunk layar tujuan bersamaan dengan GET /me/access, bukan sesudahnya (vue-router baru
 * memuat komponen async setelah semua penjaga selesai). Hanya `import()` yang di-cache browser; gerbang rute tetap berlaku.
 * Galat unduh ditelan di sini; vue-router memuat ulang dan melaporkan galatnya sendiri saat navigasi diselesaikan.
 */
function prefetchComponents(to: RouteLocationNormalized) {
  loadRouteLocation(to).catch(() => {})
}

router.beforeEach(async (to) => {
  const session = useSessionStore()
  if (to.meta.public) return true
  if (!session.isAuthenticated) return { name: 'login' }
  if (!session.access) {
    prefetchComponents(to)
    try { await session.loadAccess() } catch { session.clear(); return { name: 'login', query: { alasan: 'sesi-habis', ke: to.fullPath } } }
  }

  // Tautan langsung ke layar tampilan lain memindahkan tampilan bila akun memilikinya
  const allowed = to.meta.views
  if (allowed && !allowed.includes(session.activeView)) {
    const other = session.views.find((v) => allowed.includes(v))
    if (!other) return { name: homeFor(session.activeView, session) }
    // Tampilan baru pindah hanya bila gerbang rutenya lolos; navigasi yang ditolak tidak mengubah tampilan
    if (!passesGates(to.meta, to.params, session, other)) return { name: homeFor(session.activeView, session) }
    // B2: ganti tampilan bisa memanggil API (ganti peran aktif); bila ditolak, tetap di tampilan sekarang
    try { await session.setView(other) } catch { return { name: homeFor(session.activeView, session) } }
  }

  const home = homeFor(session.activeView, session)
  if (to.name === 'home') return home === 'home' ? true : { name: home }
  if (!passesGates(to.meta, to.params, session, session.activeView)) return { name: home }
  if (ujiLocked(to.name, session)) return { name: 'modul-terkunci', params: { key: String(to.name) } }
  return true
})

// Judul tab dipasang shell/title.ts dari main.ts (router tidak mengimpor shell/menu.ts, P9 IR-3)

export default router
