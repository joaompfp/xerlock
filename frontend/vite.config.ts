import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// Both builds parse in the browser, so both ship the Python runtime and parser in their
// public dir (scripts/prepare-standalone.mjs). Mode 'standalone' (npm run build:standalone)
// needs no backend at all; the default build is served by the backend, which converts .mpp.
export default defineConfig({
  plugins: [vue()],
  publicDir: '.standalone-public',
  worker: { format: 'es' },
  server: {
    proxy: {
      '/api': 'http://localhost:8000'
    }
  }
})
