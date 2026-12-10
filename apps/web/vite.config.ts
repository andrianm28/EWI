import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

function previewProxy(): Record<string, string> {
  const p: Record<string, string> = {}
  if (process.env.ELGOS_PREVIEW_API) p['/api'] = process.env.ELGOS_PREVIEW_API
  if (process.env.ELGOS_PREVIEW_EMSIM) p['/em-sim'] = process.env.ELGOS_PREVIEW_EMSIM
  return p
}

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  // Dev: teruskan /api ke ewi-api lokal (npm run dev:api)
  server: { proxy: { '/api': 'http://localhost:4100' } },
  // Preview untuk e2e (API di-mock): tanpa proxy, supaya permintaan yang lupa di-mock tidak diam-diam dijawab API
  // lokal yang kebetulan menyala di :4100 (regresi 8 Des T-09). Suite regresi stack penuh (tests/regresi/jalankan.sh)
  // menyalakan proxy secara eksplisit lewat ELGOS_PREVIEW_API dan ELGOS_PREVIEW_EMSIM.
  preview: { proxy: previewProxy() },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
})
