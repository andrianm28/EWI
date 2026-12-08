import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  // Dev: teruskan /api ke ewi-api lokal (npm run dev:api)
  server: { proxy: { '/api': 'http://localhost:4100' } },
  // Preview hanya dipakai e2e (API di-mock). Tanpa proxy, permintaan yang lupa di-mock tidak diam-diam dijawab API
  // lokal yang kebetulan menyala di :4100 (regresi 8 Des T-09).
  preview: { proxy: {} },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
})
