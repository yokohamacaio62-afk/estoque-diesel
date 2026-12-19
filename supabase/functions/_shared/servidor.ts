// =====================================================================
//  Partes comuns das funções do servidor (assistente, consulta-placa,
//  gerenciar-equipe). Ficam num lugar só para que a conferência de
//  login e a chave do servidor sejam iguais nas três.
//
//  A pasta _shared não é uma função: o Supabase CLI junta este arquivo
//  em cada função no `functions deploy` (veja GUIA-DO-CODIGO).
// =====================================================================
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0'

/** Cabeçalhos que deixam o site (outro endereço) chamar a função. */
export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

/** Resposta em JSON, com os cabeçalhos de CORS. */
export const responder = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

/**
 * Responde ao "pré-voo" do navegador (OPTIONS) e recusa o que não for POST.
 * Devolve a resposta pronta, ou null se a chamada pode seguir.
 */
export function conferirMetodo(req: Request): Response | null {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return responder(405, { erro: 'Método não permitido.' })
  return null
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
    if (erroPerfil) return responder(500, { erro: 'Erro ao conferir permissão: ' + erroPerfil.message })
    if (!perfil || !perfil.ativo || perfil.papel !== 'admin')
      return responder(403, { erro: 'Só administradores podem fazer isso.' })
  } else if (!perfil?.ativo) {
    return responder(403, { erro: 'Usuário sem acesso.' })
  }
  return { id: quem.user.id }
}
