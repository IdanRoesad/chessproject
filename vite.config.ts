import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    // The AI server (server/index.ts) holds the API key.
    proxy: { '/api': 'http://127.0.0.1:8787' },
  },
})
