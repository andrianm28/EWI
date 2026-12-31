// Isi ringkas berlaku di tampilan yang memakai menu alur modul (flag ui.alur_modul, spek ui-alur-modul bagian 5).
import { computed } from 'vue'
import { useSessionStore } from '@/stores/session'
import { menuContext, usesFlowMenu } from './menu'

/** Untuk halaman, yang membungkus AppShell dan karena itu berada di luar provide-nya. */
export function useRingkas() {
  const session = useSessionStore()
  return computed(() => usesFlowMenu(menuContext(session)))
}
