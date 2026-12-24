// =====================================================================
//  Regras simples das funções do servidor, sem nada do Deno: assim dá
//  para testar com o npm test (veja regras.test.ts).
// =====================================================================

export const SITE = 'https://yokohama-pecas.netlify.app'
const ORIGENS_FIXAS = [
  SITE,
  /^https:\/\/[a-z0-9-]+--yokohama-pecas\.netlify\.app$/, // versões de teste do Netlify
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/, // npm run dev
]

/** O endereço que está chamando pode usar as funções? */
export function origemPermitida(origem: string | null, extras: string[] = []): boolean {
  if (!origem) return false
  return [...ORIGENS_FIXAS, ...extras].some((o) => (typeof o === 'string' ? o === origem : o.test(origem)))
}

/** Regra de senha da equipe: 8 a 72 caracteres, com letra e número. Devolve o problema ou null. */
export function problemaNaSenha(senha: string): string | null {
  if (senha.length < 8) return 'A senha precisa ter pelo menos 8 caracteres.'
  if (senha.length > 72) return 'A senha pode ter no máximo 72 caracteres.'
  if (!/[a-zA-Z]/.test(senha) || !/[0-9]/.test(senha)) return 'A senha precisa ter letras e números.'
  return null
}
