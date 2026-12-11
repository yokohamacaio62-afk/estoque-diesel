import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // testes automáticos (npm test): rodam num navegador "de mentira" (jsdom)
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/testes/preparar.js'],
    include: ['src/**/*.test.{js,jsx}'],
  },
})
