// =====================================================================
//  Partes comuns das funções do servidor (assistente, consulta-placa,
//  gerenciar-equipe). Ficam num lugar só para que a conferência de
//  login e a chave do servidor sejam iguais nas três.
//
//  A pasta _shared não é uma função: o Supabase CLI junta este arquivo
//  em cada função no `functions deploy` (veja GUIA-DO-CODIGO).
// =====================================================================
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0'
import { SITE, origemPermitida } from './regras.ts'

export { problemaNaSenha } from './regras.ts'

// ---------------------------------------------------------------------
//  CORS: só o site da loja (e o computador de quem programa) pode chamar
//  as funções pelo navegador. Outros endereços extras podem ser liberados
//  no segredo ORIGENS_PERMITIDAS (separados por vírgula).
// ---------------------------------------------------------------------
function origensExtras(): string[] {
  return (Deno.env.get('ORIGENS_PERMITIDAS') ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean)
}

/** Cabeçalhos de CORS para quem chamou (endereço não permitido recebe o do site, e o navegador bloqueia). */
export function cabecalhosCors(origem: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origemPermitida(origem, origensExtras()) ? origem! : SITE,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

/** Resposta em JSON (os cabeçalhos de CORS são postos pelo servir()). */
export const responder = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } })

/**
 * Liga a função: responde ao "pré-voo" do navegador (OPTIONS), recusa o que não for POST,
 * põe os cabeçalhos de CORS em toda resposta e, se der um erro inesperado, responde
 * "Erro no servidor" (o detalhe técnico fica só no log do Supabase, não vai para a tela).
 */
export function servir(tratar: (req: Request) => Promise<Response>) {
  Deno.serve(async (req) => {
    const cors = cabecalhosCors(req.headers.get('Origin'))
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
    let resposta: Response
    if (req.method !== 'POST') resposta = responder(405, { erro: 'Método não permitido.' })
    else {
      try {
        resposta = await tratar(req)
      } catch (erro) {
        console.error('erro inesperado', erro)
        resposta = responder(500, { erro: 'Erro no servidor. Tente de novo em instantes.' })
      }
    }
    for (const [nome, valor] of Object.entries(cors)) resposta.headers.set(nome, valor)
    return resposta
  })
}

/** Chave secreta do servidor: a nova (sb_secret_...) ou, se não houver, a antiga service_role. */
export function chaveSecreta(): string {
  try {
    const chaves = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}')
    if (chaves.default) return chaves.default
  } catch (_) {
    /* segue para a chave antiga */
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
}

/** Cliente do Supabase com poder total (só existe aqui no servidor, nunca no site). */
export function clienteAdmin(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, chaveSecreta(), {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

/**
 * Confere quem está chamando: logado e ativo; com `soAdmin`, também administrador.
 * Devolve o id do usuário, ou a resposta de erro (401/403/500) para devolver direto.
 */
export async function conferirUsuario(
  req: Request,
  admin: SupabaseClient,
  { soAdmin = false } = {},
): Promise<{ id: string } | Response> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return responder(401, { erro: 'Você precisa estar logado.' })
  const { data: quem, error: erroQuem } = await admin.auth.getUser(token)
  if (erroQuem || !quem?.user) return responder(401, { erro: 'Sessão expirada. Saia e entre de novo no sistema.' })

  const { data: perfil, error: erroPerfil } = await admin
    .from('perfis')
    .select('papel, ativo')
    .eq('id', quem.user.id)
    .maybeSingle()
  if (soAdmin) {
    if (erroPerfil) {
      console.error('perfil', erroPerfil.message)
      return responder(500, { erro: 'Erro ao conferir permissão. Tente de novo.' })
    }
    if (!perfil || !perfil.ativo || perfil.papel !== 'admin')
      return responder(403, { erro: 'Só administradores podem fazer isso.' })
  } else if (!perfil?.ativo) {
    return responder(403, { erro: 'Usuário sem acesso.' })
  }
  return { id: quem.user.id }
}

/**
 * LIMITE DE USO das funções que custam dinheiro (consulta de placa, IA): cada usuário pode usar
 * no máximo `porHora` vezes por hora e `porDia` vezes por dia. Se uma senha vazar, quem a roubou
 * não consegue gastar os créditos da loja. A conta é feita no banco (public.consumir_cota, V24).
 * Devolve a resposta de recusa (429) ou null se pode seguir.
 */
export async function conferirLimite(
  admin: SupabaseClient,
  usuarioId: string,
  funcao: string,
  { porHora, porDia }: { porHora: number; porDia: number },
): Promise<Response | null> {
  const { data: liberado, error } = await admin.rpc('consumir_cota', {
    p_usuario: usuarioId,
    p_funcao: funcao,
    p_max_hora: porHora,
    p_max_dia: porDia,
  })
  if (error) {
    console.error('consumir_cota', error.message)
    return responder(500, { erro: 'Falta atualizar o banco (migração V24). Avise o administrador.' })
  }
  if (!liberado)
    return responder(429, {
      erro: `Limite de uso atingido (${porHora} por hora / ${porDia} por dia). Tente mais tarde ou fale com o administrador.`,
    })
  return null
}
