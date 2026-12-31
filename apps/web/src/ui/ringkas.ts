import { computed, inject, type ComputedRef, type InjectionKey } from 'vue'

/** Tampilan ringkas aktif. Disediakan AppShell, jadi komponen dasar tidak membaca sesi (spek ui-alur-modul bagian 5). */
export const RINGKAS: InjectionKey<ComputedRef<boolean>> = Symbol('ringkas')
export const injectRingkas = () => inject(RINGKAS, computed(() => false))
