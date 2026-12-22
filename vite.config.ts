/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  envDir: process.env.AUTH_RELEASE_NO_ENV ? false : undefined,
  // Preview enforces the same policy as the hosting artifact.
  preview: { headers: Object.fromEntries(JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8')).headers[0].headers.map((h: {key:string;value:string}) => [h.key,h.value])) },
  plugins: [react()],
  build: {
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          // React's runtime gets its own chunk first: otherwise the bundler hoists it (and
          // scheduler) into whichever vendor group claims it, and the entry ends up statically
          // importing vendor-three / vendor-charts just to get React.
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) {
            return 'vendor-react'
          }
          if (/[\\/]node_modules[\\/](three|@react-three|three-stdlib)/.test(id)) {
            return 'vendor-three'
          }
          if (/[\\/]node_modules[\\/](recharts|d3-)/.test(id)) {
            return 'vendor-charts'
          }
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/setupTests.ts'],
  },
})

