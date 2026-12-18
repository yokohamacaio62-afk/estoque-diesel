// Confere o .env ANTES de publicar (usado pelo .github/workflows/publicar.yml; dá para rodar à mão:
// node scripts/conferir-env.mjs .env). Para com erro se:
// - faltar VITE_SUPABASE_URL (https://…) ou VITE_SUPABASE_KEY;
// - alguma chave for SECRETA: "sb_secret_…" ou a chave antiga (JWT) com papel service_role.
// Linhas de comentário (#) são ignoradas: o aviso "nunca coloque a service_role" do .env.example não conta.
import { readFileSync } from 'node:fs'

const arquivo = process.argv[2] || '.env'
const erro = (msg) => {
  console.log(`::error::${msg}`)
  process.exitCode = 1
}

const valores = {}
for (const bruta of readFileSync(arquivo, 'utf8').split(/\r?\n/)) {
  const linha = bruta.trim()
  if (!linha || linha.startsWith('#') || !linha.includes('=')) continue
  const nome = linha.slice(0, linha.indexOf('=')).trim()
  const valor = linha
    .slice(linha.indexOf('=') + 1)
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2')
  valores[nome] = valor
  if (valor.startsWith('sb_secret_'))
    erro(`${nome} tem uma chave SECRETA (sb_secret_…). No .env vai só a chave publishable.`)
  const partes = valor.split('.')
  if (partes.length === 3 && partes[0].startsWith('eyJ')) {
    try {
      if (JSON.parse(Buffer.from(partes[1], 'base64url').toString()).role === 'service_role')
        erro(`${nome} é a chave service_role (SECRETA). No .env vai só a chave publishable/anon.`)
    } catch {
      /* não é JWT */
    }
  }
}
if (!/^https:\/\//.test(valores.VITE_SUPABASE_URL || '')) erro('Falta VITE_SUPABASE_URL=https://… no .env.')
if (!valores.VITE_SUPABASE_KEY) erro('Falta VITE_SUPABASE_KEY no .env.')
if (!process.exitCode) console.log(`.env conferido: ${Object.keys(valores).length} variáveis, nenhuma chave secreta.`)
