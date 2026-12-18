// Testes das TELAS (npm run test:e2e): abre o sistema num navegador de verdade, ligado ao
// "Supabase de mentira" (e2e/supabase-falso.mjs), e confere telas, venda, orçamento e endereços.
import { defineConfig } from '@playwright/test'

const SUPABASE_FALSO = 'http://localhost:54321'

export default defineConfig({
  testDir: 'e2e',
  workers: 1, // um teste por vez: o Supabase falso é um só
  retries: process.env.CI ? 1 : 0,
  timeout: 30_000,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:5180',
    viewport: { width: 1366, height: 900 },
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    // no computador de quem tem o Chromium em outro lugar: PW_CHROMIUM=/caminho/do/chrome
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  webServer: [
    { command: 'node e2e/supabase-falso.mjs', url: SUPABASE_FALSO + '/test/log', reuseExistingServer: !process.env.CI },
    {
      command: 'npx vite --port 5180 --strictPort',
      url: 'http://localhost:5180',
      reuseExistingServer: !process.env.CI,
      // estas variáveis ganham do .env: os testes NUNCA usam o banco da loja
      env: {
        VITE_SUPABASE_URL: SUPABASE_FALSO,
        VITE_SUPABASE_KEY: 'sb_publishable_teste',
        VITE_LOJA_NOME: 'Loja de Teste',
        VITE_SENTRY_DSN: '',
      },
    },
  ],
})
