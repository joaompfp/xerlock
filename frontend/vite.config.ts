import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'
import vue from '@vitejs/plugin-vue'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

// Both builds parse in the browser, so both ship the Python runtime and parser in their
// public dir (scripts/prepare-standalone.mjs). Mode 'standalone' (npm run build:standalone)
// needs no backend at all; the default build is served by the backend, which converts .mpp.
export default defineConfig({
  plugins: [vue()],
  publicDir: '.standalone-public',
  // Stamped into exports and the review document, so a report says which build made it.
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  worker: { format: 'es' },
  build: {
    // The one chunk over the default 500 kB is ExcelJS (906 kB), fetched only when a workbook is
    // exported, so the warning limit sits just above it. The limit is per chunk: the app's own bundle
    // (460 kB) now warns only past 950 kB, so check `npm run build`'s sizes when it grows.
    chunkSizeWarningLimit: 950,
  },
  server: {
    proxy: {
      '/api': 'http://localhost:8000'
    }
  }
})
