// =====================================================================
//  Edge Function: consulta-placa
//  Recebe a placa e devolve marca, modelo, versão, ano, cor, combustível,
//  cidade/UF e FIPE, usando a API do consultadeplaca.net.
//  A chave da API fica só aqui no servidor (segredo CONSULTA_PLACA_API_KEY).
//  Placas já consultadas ficam guardadas no banco: consultar de novo é grátis.
//
//  Publicar: Supabase > Edge Functions > Deploy a new function > Via Editor
//  Nome: consulta-placa   (arquivo index.ts, cole este conteúdo)
//  Depois: desligue "Verify JWT with legacy secret" (o código confere o login).
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2.120.0'

const API = 'https://consultadeplaca.net/api/v1/lookups'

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
  } catch (_) { /* usa a antiga */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
}

// Placa antiga (ABC1234) ou Mercosul (ABC1D23)
const placaValida = (p: string) => /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(p)

// deno-lint-ignore no-explicit-any
function normalizar(v: any) {
  if (!v) return null
  return {
    placa: v.plate,
    marca: v.brand ?? null,
    modelo: v.model ?? null,
    versao: v.version ?? null,
    ano_fabricacao: v.manufacture_year ?? null,
    ano_modelo: v.model_year ?? null,
    cor: v.color ?? null,
    combustivel: v.fuel ?? null,
    tipo: v.type ?? null,
    cidade: v.city ?? null,
    uf: v.state ?? null,
    fipe_codigo: v.fipe?.code ?? null,
    fipe_valor: v.fipe?.amount ?? null,
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return responder(405, { erro: 'Método não permitido.' })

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

  // 2) Placa
  let corpo: Record<string, unknown>
  try { corpo = await req.json() } catch (_) { return responder(400, { erro: 'Dados inválidos.' }) }
  const placa = String(corpo.placa ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (!placaValida(placa)) return responder(400, { erro: 'Placa inválida. Use o formato ABC1234 ou ABC1D23.' })

  // 3) Já consultada antes? (não paga de novo)
  const { data: guardada } = await admin.from('consultas_placa').select('*').eq('placa', placa).maybeSingle()
  const recente = guardada && Date.now() - new Date(guardada.consultado_em).getTime() < 30 * 864e5
  if (guardada?.resultado === 'found' || (guardada?.resultado === 'not_found' && recente)) {
    return responder(200, {
      encontrado: guardada.resultado === 'found',
      cache: true,
      consultado_em: guardada.consultado_em,
      veiculo: guardada.dados,
    })
  }

  // 4) Consulta na API
  const chaveApi = Deno.env.get('CONSULTA_PLACA_API_KEY')
  if (!chaveApi) {
    return responder(500, { erro: 'A consulta de placa ainda não foi configurada: falta o segredo CONSULTA_PLACA_API_KEY no Supabase.' })
  }

  const ctrl = new AbortController()
  const tempo = setTimeout(() => ctrl.abort(), 30000)
  let r: Response
  try {
    r = await fetch(API, {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        Authorization: `Bearer ${chaveApi}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'Idempotency-Key': crypto.randomUUID(),
      },
      body: JSON.stringify({ plate: placa }),
    })
  } catch (_) {
    return responder(504, { erro: 'O serviço de consulta de placa não respondeu. Tente de novo em instantes.' })
  } finally {
    clearTimeout(tempo)
  }

  // deno-lint-ignore no-explicit-any
  let j: any = null
  try { j = await r.json() } catch (_) { /* sem corpo */ }

  if (r.status === 201 || r.status === 200) {
    const encontrado = j?.result === 'found'
    const veiculo = normalizar(j?.vehicle)
    await admin.from('consultas_placa').upsert({
      placa,
      resultado: encontrado ? 'found' : 'not_found',
      dados: veiculo,
      consultado_em: new Date().toISOString(),
      usuario_id: quem.user.id,
    })
    return responder(200, { encontrado, cache: false, consultado_em: new Date().toISOString(), veiculo })
  }

  const codigo = j?.code
  const mensagens: Record<string, string> = {
    insufficient_balance: 'Acabou o saldo de consultas de placa. Recarregue em consultadeplaca.net (Pix ou cartão).',
    validation_failed: 'Placa inválida.',
    service_unavailable: 'A consulta de placa está fora do ar agora. Tente de novo em alguns minutos.',
    rate_limited: 'Muitas consultas seguidas. Espere alguns segundos e tente de novo.',
    unauthorized: 'A chave da API de placa está errada ou foi desativada.',
  }
  const msg = mensagens[codigo] ?? (r.status === 401 ? mensagens.unauthorized : `Erro na consulta de placa (${r.status}${codigo ? ' · ' + codigo : ''}).`)
  return responder(r.status === 402 ? 402 : 502, { erro: msg })
})
