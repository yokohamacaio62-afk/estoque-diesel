// DEMONSTRAÇÃO: abre o sistema com dados de exemplo, sem precisar de Supabase (npm run demo).
// Bom para mostrar o projeto a alguém ou testar uma tela sem mexer em nenhum banco.
// Entre com QUALQUER e-mail e senha. Os dados ficam só na memória: fechou, voltou ao começo.
import { spawn } from 'node:child_process'

const env = {
  ...process.env,
  VITE_SUPABASE_URL: 'http://localhost:54321',
  VITE_SUPABASE_KEY: 'sb_publishable_demo',
  VITE_LOJA_NOME: 'Loja Demonstração',
  VITE_SENTRY_DSN: '',
}
const rodar = (cmd) => spawn(cmd, { stdio: 'inherit', shell: true, env })
const filhos = [rodar('node e2e/supabase-falso.mjs'), rodar('npx vite --port 5180 --strictPort --open')]
console.log('\n  Demonstração: http://localhost:5180  (entre com qualquer e-mail e senha · Ctrl+C para parar)\n')
const parar = () => {
  for (const filho of filhos) filho.kill()
  process.exit(0)
}
process.on('SIGINT', parar)
process.on('SIGTERM', parar)
