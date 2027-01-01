<script setup lang="ts">
// Navigation drawer accordion (Material 3). Isi menu dari src/shell/menu.ts sesuai tampilan aktif.
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useSessionStore } from '@/stores/session'
import { buildFlowMenu, buildMenu, menuContext, openGroups, usesFlowMenu } from '@/shell/menu'
import { theme, toggleTheme } from '@/shell/theme'
import { UiIcon } from '@/ui'
import FlowLinkItem from './FlowLinkItem.vue'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()

const session = useSessionStore()
const route = useRoute()

const ctx = computed(() => menuContext(session))
const flow = computed(() => (usesFlowMenu(ctx.value) ? buildFlowMenu(ctx.value) : null))
const menu = computed(() => (flow.value ? [] : buildMenu(ctx.value)))

// Rute sesi wawancara lama (/m/:key/sessions/:id) menyalakan butir submodulnya
const activeKey = computed(() => (route.name === 'modul-terkunci' ? String(route.params.key) : route.meta.menuKey) ?? (route.name === 'interview' ? String(route.params.key) : String(route.name ?? '')))

// Layar sempit: saat drawer dibuka, fokus pindah ke butir pertama
const root = ref<HTMLElement | null>(null)
watch(() => props.open, async (isOpen) => {
  if (!isOpen) return
  await nextTick()
  root.value?.querySelector<HTMLElement>('a, button')?.focus()
})
</script>

<template>
  <nav id="navigasi-utama" ref="root" :class="['el-drawer', { 'is-open': open }]" aria-label="Navigasi utama">
    <div class="el-drawer__brand">
      <div class="el-drawer__logo" aria-hidden="true">EG</div>
      <div>
        <div class="el-drawer__name">ELGOS</div>
        <div class="el-drawer__sub">Elite Learning &amp; Growth OS</div>
      </div>
    </div>
    <template v-if="flow">
      <ul class="el-drawer__list"><li v-for="l in flow.top" :key="l.key"><FlowLinkItem :link="l" :active="l.key === activeKey" @go="emit('close')" /></li></ul>
      <template v-if="flow.steps.length">
        <div id="nav-alur" class="el-drawer__judul">Alur modul</div>
        <ol class="el-drawer__list" aria-labelledby="nav-alur">
          <li v-for="s in flow.steps" :key="s.label">
            <template v-if="s.group">
              <button type="button" class="el-nav" :aria-expanded="openGroups.li" aria-controls="nav-alur-grup" @click="openGroups.li = !openGroups.li">
                <span class="el-nav__no" aria-hidden="true">{{ s.no }}</span><span>{{ s.label }}</span><UiIcon :name="openGroups.li ? 'expand_less' : 'expand_more'" :size="20" />
              </button>
              <ul v-show="openGroups.li" id="nav-alur-grup" class="el-drawer__list">
                <li v-for="l in s.links" :key="l.key"><FlowLinkItem :link="l" child :active="l.key === activeKey" @go="emit('close')" /></li>
              </ul>
            </template>
            <FlowLinkItem v-for="l in s.links" v-else :key="l.key" :link="{ ...l, label: s.label }" :no="s.no" :active="l.key === activeKey" @go="emit('close')" />
          </li>
        </ol>
      </template>
      <template v-if="flow.rest.length">
        <div id="nav-lain" class="el-drawer__judul">Lainnya</div>
        <ul class="el-drawer__list" aria-labelledby="nav-lain"><li v-for="l in flow.rest" :key="l.key"><FlowLinkItem :link="l" :active="l.key === activeKey" @go="emit('close')" /></li></ul>
      </template>
    </template>
    <ul v-else class="el-drawer__list">
      <template v-for="e in menu" :key="`${e.type}-${e.key}`">
        <li v-if="e.type === 'item'">
          <RouterLink :to="e.locked ? { name: 'modul-terkunci', params: { key: e.key } } : { name: e.key }" :class="['el-nav', { 'is-active': e.key === activeKey }]" :aria-current="e.key === activeKey ? 'page' : undefined" @click="emit('close')">
            <UiIcon :name="e.icon" /><span>{{ e.label }}<span v-if="e.locked" class="el-sr-only"> (terkunci)</span></span><UiIcon v-if="e.locked" name="lock" :size="18" />
          </RouterLink>
        </li>
        <li v-else>
          <button type="button" class="el-nav" :aria-expanded="openGroups[e.key]" :aria-controls="`nav-grup-${e.key}`" @click="openGroups[e.key] = !openGroups[e.key]">
            <UiIcon :name="e.icon" /><span>{{ e.label }}</span><UiIcon :name="openGroups[e.key] ? 'expand_less' : 'expand_more'" :size="20" />
          </button>
          <ul v-show="openGroups[e.key]" :id="`nav-grup-${e.key}`" class="el-drawer__list">
            <li v-for="c in e.children" :key="c.key">
              <RouterLink :to="{ name: c.key }" :class="['el-nav el-nav--l1', { 'is-active': c.key === activeKey }]" :aria-current="c.key === activeKey ? 'page' : undefined" @click="emit('close')">
                <UiIcon :name="c.icon" /><span>{{ c.label }}</span>
              </RouterLink>
            </li>
          </ul>
        </li>
      </template>
    </ul>
    <div class="el-drawer__foot">
      <!-- Mode gelap bukan bagian mockup (spek B0 bagian 3); diletakkan di kaki drawer agar top bar tetap seperti mockup -->
      <button type="button" class="el-nav" :aria-pressed="theme === 'dark'" @click="toggleTheme">
        <UiIcon :name="theme === 'dark' ? 'light_mode' : 'dark_mode'" /><span>Mode gelap</span>
      </button>
    </div>
  </nav>
</template>

<style>
.el-drawer {
  flex: 0 0 280px; width: 280px; background: var(--el-surface-1); border-right: 1px solid var(--el-outline-variant);
  padding: 16px 12px; display: flex; flex-direction: column; gap: 2px; overflow-y: auto;
}
.el-drawer__brand { display: flex; align-items: center; gap: 12px; padding: 8px 12px 16px; }
.el-drawer__logo {
  width: 40px; height: 40px; border-radius: 12px; background: var(--el-primary); color: var(--el-on-primary);
  display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 15px; letter-spacing: 0.5px;
}
.el-drawer__name { font-weight: 500; font-size: 16px; }
.el-drawer__sub { font-size: 12px; color: var(--el-on-surface-variant); }
.el-drawer__list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.el-nav {
  display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 0 16px; border-radius: 28px; border: 0;
  background: transparent; color: var(--el-on-surface-variant); text-align: left; width: 100%; font: inherit;
  text-decoration: none; cursor: pointer;
}
.el-nav > span { flex: 1; }
.el-nav:hover { background: var(--el-surface-3); }
.el-nav.is-active { background: var(--el-secondary-container); color: var(--el-on-secondary-container); font-weight: 500; }
.el-drawer__foot { margin-top: auto; padding-top: 12px; }
.el-nav--l1 { margin-left: 12px; width: calc(100% - 12px); min-height: 44px; }
.el-drawer__judul { padding: 16px 16px 4px; font-size: 12px; font-weight: 500; color: var(--el-on-surface-variant); }
.el-nav__no {
  flex: 0 0 24px !important; height: 24px; border-radius: 12px; display: inline-flex; align-items: center; justify-content: center;
  border: 1px solid var(--el-outline); font-size: 13px; font-weight: 500;
}
.el-nav.is-active .el-nav__no { background: var(--el-primary); border-color: var(--el-primary); color: var(--el-on-primary); }
.el-nav:focus-visible { outline-offset: -2px; }

@media (max-width: 900px) {
  .el-drawer { display: none; position: fixed; inset: 0 auto 0 0; z-index: 40; max-width: 86vw; box-shadow: var(--el-shadow); }
  .el-drawer.is-open { display: flex; }
}
</style>
