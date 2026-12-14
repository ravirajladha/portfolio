// Builds one paper's presentation into standalone-dist/<slug>/ with a single JS and CSS file,
// which scripts/export-standalone.py then inlines into one HTML file.
//   PAPER=paper-clip npx vite build --config vite.standalone.config.ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

const slug = process.env.PAPER
if (!slug) throw new Error('set PAPER=<slug>')

export default defineConfig({
  root: fileURLToPath(new URL('./standalone', import.meta.url)),
  base: './',
  plugins: [react()],
  resolve: { alias: { '@paper': fileURLToPath(new URL(`./src/papers/${slug}.tsx`, import.meta.url)) } },
  build: {
    outDir: fileURLToPath(new URL(`./standalone-dist/${slug}`, import.meta.url)),
    emptyOutDir: true,
    cssCodeSplit: false,
    assetsInlineLimit: 100_000_000,
    rollupOptions: { output: { codeSplitting: false } },
  },
})
