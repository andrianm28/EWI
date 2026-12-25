<script setup lang="ts">
// RV-1.4: satu teks persetujuan dari katalog (datang bersama jawaban sesi) beserta kotak centangnya. Layar tidak menulis kalimat
// persetujuan sendiri. Atribut lain (data-testid, aria-describedby) menempel di kotak centang.
// Spek: docs/designs/rv-1-4-pr2-layar-persetujuan.md 3.8; setuju ulang: rv-1-4-pr3-setuju-ulang.md 3.3.
import { h, type FunctionalComponent } from 'vue'
import type { ConsentText } from '@/api/consent-texts'
import { UiNote } from '@/ui'
import '@/screens/b6-iv/iv.css'

defineOptions({ inheritAttrs: false })
defineProps<{ text?: ConsentText | null; id: string; titleClass?: string; reconsent?: boolean }>()
/** Kode teks yang dicentang, '' bila tidak ada. Setelah teksnya berganti isinya masih kode lama, jadi layar membandingkannya dengan kode yang tampil. */
const agreed = defineModel<string>({ required: true })

/** Potongan di antara dua `**` menjadi tebal; selebihnya teks biasa, tanpa v-html. */
const Kalimat: FunctionalComponent<{ isi: string }> = ({ isi }) => isi.split('**').map((part, i) => (i % 2 ? h('strong', part) : part))
Kalimat.props = ['isi']
</script>

<template>
  <UiNote v-if="!text" tone="warning">
    <template v-if="reconsent">Teks persetujuan yang baru untuk wawancara ini belum terbit. Jawaban Anda tetap tersimpan. Hubungi HR.</template>
    <template v-else>Teks persetujuan untuk wawancara ini belum terbit. Hubungi HR.</template>
  </UiNote>
  <template v-else>
    <UiNote v-if="reconsent" tone="warning">Teks persetujuan wawancara ini sudah berubah. Jawaban Anda tetap tersimpan, dan baru diproses lagi setelah Anda menyetujui teks yang baru.</UiNote>
    <div :id="`${id}-text`" class="iv-consent__text">
      <template v-for="(b, i) in text.blocks" :key="i">
        <ul v-if="b.type === 'list'" class="iv-bullets">
          <li v-for="(item, j) in b.items" :key="j"><Kalimat :isi="item" /></li>
        </ul>
        <h2 v-else-if="b.type === 'heading'" :class="titleClass"><Kalimat :isi="b.text" /></h2>
        <h3 v-else-if="b.type === 'subheading'" class="iv-h3"><Kalimat :isi="b.text" /></h3>
        <p v-else><Kalimat :isi="b.text" /></p>
      </template>
    </div>
    <label class="el-check" :for="id">
      <input
        :id="id" v-bind="$attrs" type="checkbox" :checked="agreed === text.code"
        @change="agreed = ($event.target as HTMLInputElement).checked ? text.code : ''"
      >
      <span><Kalimat :isi="text.statement" /></span>
    </label>
    <slot />
    <p class="el-muted iv-small">{{ text.code }}</p>
  </template>
</template>
