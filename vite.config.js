import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const localBackend = 'http://127.0.0.1:5000'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': localBackend,
      '/uploads': localBackend,
    },
  },
})
