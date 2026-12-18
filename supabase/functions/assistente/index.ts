// =====================================================================
//  Edge Function: assistente
//  ASSISTENTE COM IA: o funcionário pergunta em português ("tem filtro de óleo pra
//  Sprinter 311?") e a IA (Claude, da Anthropic) PROCURA NO ESTOQUE com a função
//  public.buscar_pecas antes de responder. Ela só fala de peças que a busca devolveu:
//  não inventa código, preço nem estoque.
//
//  - A chave da API fica só aqui no servidor (segredo ANTHROPIC_API_KEY).
//  - Só usuários logados e ativos podem usar. Não envia custo para a IA.
//  - Limites para não gastar à toa: pergunta até 600 letras, últimas 6 mensagens,
//    no máximo 3 buscas por pergunta e resposta curta.
//
//  Publicar (precisa do Supabase CLI, veja o LEIA-ME V16):
//    npx supabase secrets set ANTHROPIC_API_KEY=sk-ant-... --remote=SEU_PROJETO
//    npx supabase functions deploy assistente --no-verify-jwt --use-api --remote=SEU_PROJETO
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2.120.0'
import { conversar, prepararConversa, type ChamarIA, type Buscar, type Mensagem } from './logica.ts'

const MODELO = 'claude-haiku-5-5' // rápido e barato; troque aqui se quiser outro
const API = 'https://api.anthropic.com/v1/messages'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const responder = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

function chaveSecreta(): string {
  try {
    const chaves = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}')
    if (chaves.default) return chaves.default
  } catch (_) {
    /* usa a antiga */
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return responder(405, { erro: 'Método não permitido.' })

  const chaveIA = Deno.env.get('ANTHROPIC_API_KEY')
  if (!chaveIA)
    return responder(500, {
      erro: 'O assistente ainda não foi configurado (falta a chave ANTHROPIC_API_KEY no Supabase).',
    })

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, chaveSecreta(), {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // 1) Usuário logado e ativo?
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return responder(401, { erro: 'Você precisa estar logado.' })
  const { data: quem, error: erroQuem } = await admin.auth.getUser(token)
  if (erroQuem || !quem?.user) return responder(401, { erro: 'Sessão expirada. Saia e entre de novo no sistema.' })
  const { data: perfil } = await admin.from('perfis').select('ativo').eq('id', quem.user.id).maybeSingle()
  if (!perfil?.ativo) return responder(403, { erro: 'Usuário sem acesso.' })

  // 2) Pergunta
  let corpo: { mensagens?: Mensagem[] }
  try {
    corpo = await req.json()
  } catch (_) {
    return responder(400, { erro: 'Dados inválidos.' })
  }
  const conversa = prepararConversa(corpo.mensagens)
  if (!conversa) return responder(400, { erro: 'Escreva a pergunta.' })

  // 3) IA + busca no estoque
  const chamarIA: ChamarIA = async (req) => {
    const resposta = await fetch(API, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': chaveIA, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODELO, ...req }),
    })
    if (!resposta.ok) {
      const detalhe = await resposta.text()
      console.error('anthropic', resposta.status, detalhe.slice(0, 500))
      throw Object.assign(new Error(detalhe), { status: resposta.status })
    }
    return resposta.json()
  }
  const buscar: Buscar = async (termos) => {
    const { data, error } = await admin.rpc('buscar_pecas', { p_termos: termos, p_limite: 15 })
    if (error) {
      console.error('buscar_pecas', error.message)
      throw error
    }
    return (data ?? []).map((peca: Record<string, unknown>) => ({
      id: Number(peca.id),
      codigo: String(peca.codigo),
      codigo_original: peca.codigo_original as string,
      descricao: String(peca.descricao),
      marca: peca.marca as string,
      aplicacao: peca.aplicacao as string,
      localizacao: peca.localizacao as string,
      unidade: peca.unidade as string,
      estoque: Number(peca.estoque),
      preco_venda: Number(peca.preco_venda),
    }))
  }
  try {
    return responder(200, await conversar(conversa, chamarIA, buscar))
  } catch (erro) {
    const status = (erro as { status?: number }).status ?? 0
    const mensagem = String((erro as Error).message ?? '')
    if (status === 401) return responder(502, { erro: 'Chave da IA inválida. Confira o segredo ANTHROPIC_API_KEY.' })
    if (status === 429 || status === 529)
      return responder(503, { erro: 'A IA está ocupada agora. Tente de novo em alguns segundos.' })
    if (/credit|billing|balance/i.test(mensagem))
      return responder(402, { erro: 'Acabou o crédito da API da IA (console da Anthropic).' })
    return responder(502, { erro: 'A IA não respondeu. Tente de novo.' })
  }
})
