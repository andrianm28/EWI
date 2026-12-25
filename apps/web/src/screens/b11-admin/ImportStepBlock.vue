<script setup lang="ts">
// PK-U4: satu langkah impor di kartu Admin: judul bernomor, deskripsi jenis, prasyarat, berkas terakhir, lalu lipatan
// "Impor berkas" berisi ImportFlow. Lipatan tidak memuat heading di <summary> (modern-web-guidance: accordion).
import { computed } from 'vue'
import type { ImportChoices, ImportStep } from '@/api/tenantAdmin'
import { UiChip, UiIcon, UiNote } from '@/ui'
import ImportFlow from './ImportFlow.vue'

// missing: nama prasyarat yang belum siap (RV-1.19); impor tidak diblokir, hanya diperingatkan sebelum memilih berkas
const props = defineProps<{ step: ImportStep; prerequisite: string; missing?: string; options?: Record<string, string>; choices?: ImportChoices | null; disabledReason?: string }>()
defineEmits<{ imported: [] }>()
const when = (s: string) => new Date(s).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' })
const last = computed(() => props.step.lastImport)
const describedBy = computed(() => `prasyarat-${props.step.key}${props.missing ? ` peringatan-${props.step.key}` : ''}`)
</script>

<template>
  <section class="stp" :aria-labelledby="`judul-${step.key}`" :data-testid="`langkah-${step.key}`">
    <h3 :id="`judul-${step.key}`" class="stp__title" tabindex="-1">{{ step.no }} {{ step.label }}</h3>
    <p class="el-muted stp__text">{{ step.description }}</p>
    <p :id="`prasyarat-${step.key}`" class="stp__text"><b>Prasyarat:</b> {{ prerequisite }}</p>
    <div class="adm__file">
      <UiIcon name="upload_file" :size="20" />
      <span class="adm__file-text"><span class="el-muted">{{ last ? `${last.filename} · ${when(last.uploadedAt)}${last.uploadedByName ? ` · ${last.uploadedByName}` : ''}` : 'Belum ada berkas yang diimpor' }}</span></span>
      <UiChip :tone="last ? 'success' : 'neutral'">{{ last ? `Terimpor · ${last.imported ?? 0} baris` : 'Belum diimpor' }}</UiChip>
    </div>
    <details :id="`impor-${step.key}`" class="adm__fold">
      <summary>Impor berkas <span class="el-sr-only">{{ step.label }}</span></summary>
      <UiNote v-if="missing" :id="`peringatan-${step.key}`" tone="warning" class="stp__warn">Belum diimpor: {{ missing }}. Impor langkah itu dulu. Bila dilewati, baris bisa ditolak, atau diterima tetapi hasilnya tidak tampil.</UiNote>
      <slot />
      <ImportFlow :area="step.area" :kind="step.key" :label="step.label" :options="options" :choices="choices" :described-by="describedBy" :disabled-reason="disabledReason" @imported="$emit('imported')" />
    </details>
  </section>
</template>

<style scoped>
.stp { margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--el-outline-variant); }
.stp__title { margin: 0 0 4px; font-size: 16px; font-weight: 500; }
.stp__title:focus { outline: 2px solid var(--el-primary); outline-offset: 2px; }
.stp__text { margin: 0 0 8px; overflow-wrap: anywhere; }
.stp__warn { margin-top: 8px; }
.adm__file { display: flex; gap: 8px; align-items: center; padding: 12px 14px; margin-bottom: 8px; border: 1px solid var(--el-outline-variant); border-radius: 12px; background: var(--el-surface-card); }
.adm__file-text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.adm__fold { margin-top: 8px; }
.adm__fold summary { cursor: pointer; color: var(--el-primary); font-weight: 500; font-size: 14px; }
</style>
