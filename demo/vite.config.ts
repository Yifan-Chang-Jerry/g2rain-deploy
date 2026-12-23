import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// All demo content including document readers must also work on file://.
export default defineConfig({
  plugins: [
    react(),
    viteSingleFile(),
    {
      name: 'offline-only',
      apply: 'build',
      transformIndexHtml(html) {
        const policy =
          "default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; img-src data: blob:; worker-src blob:; font-src data:; connect-src blob:; base-uri 'none'; form-action 'none'"
        return html.replace(
          '<head>',
          '<head><meta http-equiv="Content-Security-Policy" content="' + policy + '">',
        )
      },
    },
  ],
  // Classic blob workers also run in the shell's opaque sandbox and local files.
  worker: { format: 'iife' },
  build: { license: { fileName: '.vite/licenses.json' }, target: 'es2022', reportCompressedSize: true },
})
