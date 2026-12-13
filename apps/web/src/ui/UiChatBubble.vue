<script setup lang="ts">
// Gelembung percakapan mockup `.msg.ai` / `.msg.me` (POC30 B4, T3): tanpa bingkai, radius 16 dengan sudut 4 di sisi
// pengirim. Gaya disalin dari screens/b6-iv/iv.css tanpa beda tampilan. Wadah (`role="log"`, grid) milik layar.
//   <UiChatBubble from="ai" who="ELGOS-AI">Pertanyaan…</UiChatBubble>
defineProps<{ from: 'ai' | 'me'; who?: string }>()
</script>

<template>
  <div :class="['el-msg', `el-msg--${from}`]"><small v-if="who">{{ who }}</small><slot /></div>
</template>

<style>
.el-msg { border-radius: 16px; padding: 12px 16px; font-size: 14px; max-width: 78%; }
.el-msg small { display: block; font-size: 11px; opacity: 0.75; margin-bottom: 2px; letter-spacing: 0.4px; }
.el-msg--ai { justify-self: start; align-self: flex-start; background: var(--el-surface-2); color: var(--el-on-surface); border-bottom-left-radius: 4px; }
.el-msg--me { justify-self: end; align-self: flex-end; background: var(--el-primary); color: var(--el-on-primary); border-bottom-right-radius: 4px; }
</style>
