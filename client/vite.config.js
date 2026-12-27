import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const api = 'http://localhost:5000'

export default defineConfig({
  plugins: [react()],
  // The CSP blocks inlined data URLs
  build: { assetsInlineLimit: 0 },
  server: {
    fs: { allow: ['..'] },
    proxy: {
      '/api': api,
      '/ws': { target: api.replace('http', 'ws'), ws: true },
    },
  },
})
