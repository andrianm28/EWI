// Menu per tampilan, terjemahan fungsi `N` di mockup Pak Eji. Aturan tampil: docs/designs/b0-fondasi-ui.md bagian 5.2.
// `key` adalah nama rute. Butir baru muncul begitu sebuah paket mendaftarkan rute dengan nama itu.
import { reactive } from 'vue'
import { routeGate, routeOpen, type RouteGate } from '@/router'
import type { useSessionStore } from '@/stores/session'
import type { IconName } from '@/ui/icons'
import type { SubmoduleKey } from '@/modules'
import type { ViewKey } from './views'

export interface MenuItem {
  key: string
  label: string | Partial<Record<ViewKey, string>>
  icon: IconName
  views: ViewKey[]
  group?: 'lna' | 'li'
  flag?: string
  /** Kompetensi Pareto: tampil bila minimal satu flag ini menyala */
  anyFlags?: string[]
  submodule?: SubmoduleKey
  /** Butir peralihan: hilang untuk tampilan aktif begitu layar berandanya bisa dibuka (terdaftar dan gerbang lolos). */
  transitional?: boolean
}

export interface MenuGroup { key: 'lna' | 'li'; label: string; icon: IconName }

export const GROUPS: MenuGroup[] = [
  { key: 'lna', label: 'Learning Needs Analysis', icon: 'query_stats' },
  { key: 'li', label: 'Learning Intervention', icon: 'extension' },
]

const ALL: ViewKey[] = ['hr', 'atasan', 'karyawan', 'admin', 'super']

export const MENU: MenuItem[] = [
  { key: 'home', label: 'Beranda', icon: 'home', views: ALL, transitional: true },
  { key: 'dash', label: { hr: 'Dashboard utama', atasan: 'Dashboard tim' }, icon: 'dashboard', views: ['hr', 'atasan'] },
  { key: 'cc', label: 'Core Competencies', icon: 'flag', views: ['hr'], group: 'lna', submodule: 'cca' },
  { key: 'aiv', label: 'Wawancara AI', icon: 'record_voice_over', views: ['atasan'], group: 'lna', submodule: 'cca' },
  { key: 'dna', label: 'Developmental Needs', icon: 'account_tree', views: ['hr', 'atasan'], group: 'lna', submodule: 'dna' },
  // Sertifikat -> pemenuhan kompetensi (MoM UAT 23 Des butir 10)
  { key: 'dna-cert', label: 'Persetujuan sertifikat', icon: 'verified_user', views: ['hr', 'atasan'], group: 'lna', submodule: 'dna', flag: 'dna.certifications' },
  { key: 'tna', label: 'Training Needs', icon: 'fact_check', views: ['hr', 'atasan'], group: 'lna', submodule: 'tna' },
  { key: 'ina', label: 'Improvement Needs', icon: 'build_circle', views: ['hr', 'atasan'], group: 'lna', submodule: 'ina' },
  { key: 'req', label: 'Permintaan & pengembangan', icon: 'inventory_2', views: ['hr'], group: 'li', flag: 'module.li' },
  { key: 'ld', label: 'Learning Delivery', icon: 'school', views: ['hr'], flag: 'module.ld' },
  { key: 'lim', label: 'Learning Impact Measurement', icon: 'monitoring', views: ['hr', 'atasan'], flag: 'module.lim' },
  { key: 'cp', label: 'Career & Promotion', icon: 'workspace_premium', views: ['hr', 'atasan'], flag: 'promotion.recommendation' },
  // B8: hak subjek data karyawan, tanpa flag (sama dengan API-nya)
  { key: 'dsr', label: 'Permintaan data karyawan', icon: 'policy', views: ['hr'] },
  { key: 'my', label: 'Hasil saya', icon: 'person', views: ['karyawan'] },
  { key: 'aiv', label: 'Wawancara visi & nilai', icon: 'record_voice_over', views: ['karyawan'], submodule: 'cca' },
  { key: 'iv', label: 'Wawancara akar masalah', icon: 'forum', views: ['karyawan'], submodule: 'tna' },
  { key: 'li', label: 'Rencana belajar', icon: 'school', views: ['karyawan'] },
  // DN-1: wawancara AI Developmental Needs (atasan: validasi kamus, karyawan: posisi BIA); jalan masuk karyawan satu-satunya
  { key: 'dna-aiv', label: 'Wawancara pengembangan', icon: 'record_voice_over', views: ['karyawan', 'atasan'], submodule: 'dna', anyFlags: ['dna.interview', 'dna.pareto'] },
  // B15 tahap 3: wawancara ulang AI setelah belajar (atasan juga peserta pelatihan)
  { key: 'wu', label: 'Wawancara ulang', icon: 'forum', views: ['karyawan', 'atasan'], flag: 'lim.reinterview' },
  // Peralihan: karyawan masih membuka halaman DNA/TNA lama sampai "Hasil saya" (B8) terpasang, Admin Tenant
  // (juga HR, K2) sampai layar Pengguna (B11), dan Admin ETA (di halaman lama setara HR) sampai layar Tenant (B12)
  { key: 'dna', label: 'Developmental Needs', icon: 'account_tree', views: ['karyawan', 'admin', 'super'], submodule: 'dna', transitional: true },
  { key: 'tna', label: 'Training Needs', icon: 'fact_check', views: ['karyawan', 'admin', 'super'], submodule: 'tna', transitional: true },
  { key: 'users', label: 'Pengguna & peran', icon: 'group', views: ['admin'] },
  { key: 'jobs', label: 'Jabatan & kamus kompetensi', icon: 'badge', views: ['admin'] },
  // MoM UAT final (b): menu HR hanya dashboard dan aksi; pengelolaan Library dan Program & Course di Admin Organisasi
  { key: 'lib', label: 'Library', icon: 'local_library', views: ['admin'], flag: 'module.li' },
  { key: 'prog', label: 'Program & Course', icon: 'collections_bookmark', views: ['admin'], flag: 'module.li' },
  { key: 'cfg', label: 'Impor data & integrasi', icon: 'upload_file', views: ['admin'] },
  { key: 'tenants', label: 'Organisasi', icon: 'apartment', views: ['super'] },
  { key: 'platform', label: 'Konfigurasi platform', icon: 'tune', views: ['super'] },
]

// Buka-tutup grup accordion. Di tingkat modul karena tiap halaman memasang AppShell sendiri,
// jadi state komponen akan hilang setiap pindah halaman.
export const openGroups = reactive<Record<MenuGroup['key'], boolean>>({ lna: true, li: true })

export interface MenuContext {
  view: ViewKey
  /** Rute terdaftar dan gerbang meta-nya (views, flag, submodul, peran, entitlement) lolos. */
  routeOpen: (name: string) => boolean
  /** Status gerbang rute, untuk butir terkunci di menu alur modul. */
  routeGate: (name: string) => RouteGate
  /** Layar beranda tampilan aktif sudah bisa dibuka. */
  homeReady: boolean
  flags: Record<string, boolean>
  canOpen: (key: SubmoduleKey) => boolean
}

type Session = ReturnType<typeof useSessionStore>

/** Konteks menu tampilan aktif sesi; dipakai drawer dan breadcrumb supaya aturan tampil satu sumber. */
export function menuContext(session: Session): MenuContext {
  const view = session.activeView
  return {
    view,
    routeOpen: (name) => routeOpen(name, view, session),
    routeGate: (name) => routeGate(name, view, session),
    homeReady: session.homeReady(view),
    flags: session.access?.flags ?? {},
    canOpen: session.canOpen,
  }
}

/** Butir menu `key` tampil untuk konteks ini (salah satu entri MENU dengan kunci itu, termasuk butir peralihan). */
export function menuShows(key: string, ctx: MenuContext): boolean {
  return MENU.some((item) => item.key === key && isVisible(item, ctx))
}

export type MenuEntry =
  | { type: 'item'; key: string; label: string; icon: IconName; level: 0 | 1; locked?: boolean }
  | { type: 'group'; key: 'lna' | 'li'; label: string; icon: IconName; children: { key: string; label: string; icon: IconName }[] }

export function labelOf(item: MenuItem, view: ViewKey): string {
  return typeof item.label === 'string' ? item.label : item.label[view] ?? Object.values(item.label)[0] ?? item.key
}

export function isVisible(item: MenuItem, ctx: MenuContext): boolean {
  if (!item.views.includes(ctx.view)) return false
  if (!ctx.routeOpen(item.key)) return false
  if (item.flag && ctx.flags[item.flag] !== true) return false
  if (item.anyFlags && !item.anyFlags.some((f) => ctx.flags[f] === true)) return false
  if (item.submodule && !ctx.canOpen(item.submodule)) return false
  if (item.transitional && ctx.homeReady) return false
  return true
}

/** Menu untuk satu tampilan: butir tingkat atas dan grup accordion, urutan sesuai MENU. */
export function buildMenu(ctx: MenuContext): MenuEntry[] {
  const out: MenuEntry[] = []
  for (const item of MENU) {
    // RV-1.31: butir tanpa grup yang dikunci untuk uji tetap tampil dengan gembok (menu lama, mis. Admin Organisasi)
    if (!item.group && item.views.includes(ctx.view) && ctx.routeGate(item.key) === 'uji') {
      out.push({ type: 'item', level: 0, key: item.key, label: labelOf(item, ctx.view), icon: item.icon, locked: true })
      continue
    }
    if (!isVisible(item, ctx)) continue
    const entry = { key: item.key, label: labelOf(item, ctx.view), icon: item.icon }
    if (!item.group) { out.push({ type: 'item', level: 0, ...entry }); continue }
    let group = out.find((e) => e.type === 'group' && e.key === item.group)
    if (!group) {
      const g = GROUPS.find((x) => x.key === item.group)!
      group = { type: 'group', key: g.key, label: g.label, icon: g.icon, children: [] }
      out.push(group)
    }
    if (group.type === 'group') group.children.push(entry)
  }
  return out
}

/** Label butir menu untuk judul top bar. */
export function menuLabel(key: string, view: ViewKey): string | null {
  const item = MENU.find((m) => m.key === key && m.views.includes(view)) ?? MENU.find((m) => m.key === key)
  return item ? labelOf(item, view) : null
}

// --- Menu alur modul (flag ui.alur_modul, spek docs/designs/ui-alur-modul.md bagian 3 dan 4) ---

const FLOW_FLAG = 'ui.alur_modul'
const FLOW_VIEWS: ViewKey[] = ['hr', 'atasan']
/** Urutan dari Pak Eji (cadence 30 Des): hasil tiap langkah dipakai langkah berikutnya. */
const FLOW: { label: string; keys: string[] }[] = [
  { label: 'DNA · Developmental Needs', keys: ['dna'] },
  { label: 'TNA · Training Needs', keys: ['tna'] },
  { label: 'Intervention', keys: ['req', 'ld'] },
  { label: 'Impact Measurement', keys: ['lim'] },
  { label: 'Promotion', keys: ['cp'] },
]
/** Modul di luar alur yang juga tetap tampil saat terkunci. */
const LOCKABLE_EXTRA = ['cc', 'ina']
/** RV-1.31: layar Admin Organisasi yang bisa terkunci selama uji (lihat UJI_TERKUNCI di router). */
const LOCKABLE_UJI = ['lib', 'prog']

export interface FlowLink { key: string; label: string; icon: IconName; locked: boolean }
export interface FlowStep { no: number; label: string; group: boolean; links: FlowLink[] }
export interface FlowMenu { top: FlowLink[]; steps: FlowStep[]; rest: FlowLink[] }

export const usesFlowMenu = (ctx: MenuContext) => ctx.flags[FLOW_FLAG] === true && FLOW_VIEWS.includes(ctx.view)

/** Nama modul di layar terkunci; null bila kuncinya bukan modul yang bisa terkunci. */
export function lockableName(key: string): string | null {
  const step = FLOW.find((s) => s.keys.includes(key))
  if (step && step.keys.length === 1) return step.label
  if (LOCKABLE_UJI.includes(key)) return menuLabel(key, 'admin')
  return step || LOCKABLE_EXTRA.includes(key) ? menuLabel(key, 'hr') : null
}

/** Beranda, langkah alur modul bernomor, lalu sisanya. Modul tertutup tetap ada dengan `locked`. */
export function buildFlowMenu(ctx: MenuContext): FlowMenu {
  const links = MENU.flatMap((item): FlowLink[] => {
    const link = { key: item.key, label: labelOf(item, ctx.view), icon: item.icon }
    if (isVisible(item, ctx)) return [{ ...link, locked: false }]
    if (!item.views.includes(ctx.view) || lockableName(item.key) === null) return []
    return ['plan', 'plan_off', 'off', 'uji'].includes(ctx.routeGate(item.key)) ? [{ ...link, locked: true }] : []
  })
  const steps = FLOW.map((s) => ({ ...s, group: s.keys.length > 1, links: links.filter((l) => s.keys.includes(l.key)) }))
    .filter((s) => s.links.length)
    .map(({ label, group, links: own }, i) => ({ no: i + 1, label, group, links: own }))
  const inFlow = new Set(FLOW.flatMap((s) => s.keys))
  const isHome = (l: FlowLink) => l.key === 'home' || l.key === 'dash'
  const others = links.filter((l) => !isHome(l) && !inFlow.has(l.key))
  const isModule = (l: FlowLink) => LOCKABLE_EXTRA.includes(l.key)
  return { top: links.filter(isHome), steps, rest: [...others.filter(isModule), ...others.filter((l) => !isModule(l))] }
}
