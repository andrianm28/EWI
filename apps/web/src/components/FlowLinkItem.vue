<script setup lang="ts">
// Satu tautan di menu alur modul. Modul terkunci tetap tautan (bisa difokus) menuju layar yang menjelaskan sebabnya.
import type { FlowLink } from '@/shell/menu'
import { UiIcon } from '@/ui'

defineProps<{ link: FlowLink; active: boolean; no?: number; child?: boolean }>()
const emit = defineEmits<{ go: [] }>()
</script>

<template>
  <RouterLink
    :to="link.locked ? { name: 'modul-terkunci', params: { key: link.key } } : { name: link.key }"
    :class="['el-nav', { 'el-nav--l1': child, 'is-active': active }]" :aria-current="active ? 'page' : undefined" @click="emit('go')"
  >
    <span v-if="no" class="el-nav__no" aria-hidden="true">{{ no }}</span><UiIcon v-else :name="link.icon" />
    <span>{{ link.label }}<span v-if="link.locked" class="el-sr-only"> (terkunci)</span></span>
    <UiIcon v-if="link.locked" name="lock" :size="18" />
  </RouterLink>
</template>
