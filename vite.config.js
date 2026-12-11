import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        // bibliotecas em arquivos separados: mudam pouco, então o navegador reaproveita a cópia
        // guardada quando sai versão nova do sistema (só o código da loja é baixado de novo)
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ },
          ],
        },
      },
    },
  },
  // testes automáticos (npm test): rodam num navegador "de mentira" (jsdom)
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/testes/preparar.js'],
    include: ['src/**/*.test.{js,jsx}', 'supabase/functions/**/*.test.ts'],
  },
})
