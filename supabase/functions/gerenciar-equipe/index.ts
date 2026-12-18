// =====================================================================
//  Edge Function: gerenciar-equipe
//  Permite que o ADMIN crie funcionários e troque senhas direto pelo
//  sistema (tela "Equipe"). A chave secreta fica só aqui no servidor.
//
//  Publicar: Supabase > Edge Functions > Deploy a new function > Via Editor
//  Nome da função: gerenciar-equipe   (cole este arquivo inteiro)
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2.120.0'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const responder = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })

// Usa a chave secreta nova (sb_secret_...) ou, se não houver, a antiga service_role.
function chaveSecreta(): string {
  try {
    const chaves = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}')
    if (chaves.default) return chaves.default
  } catch (_) {
    /* segue para a chave antiga */
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
}

const emailValido = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return responder(405, { erro: 'Método não permitido.' })

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, chaveSecreta(), {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // 1) Quem está chamando? (confere o login no servidor de autenticação)
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return responder(401, { erro: 'Você precisa estar logado.' })
  const { data: quem, error: erroQuem } = await admin.auth.getUser(token)
  if (erroQuem || !quem?.user) return responder(401, { erro: 'Sessão expirada. Saia e entre de novo no sistema.' })

  // 2) É administrador ativo?
  const { data: perfil, error: erroPerfil } = await admin
    .from('perfis')
    .select('papel, ativo')
    .eq('id', quem.user.id)
    .maybeSingle()
  if (erroPerfil) return responder(500, { erro: 'Erro ao conferir permissão: ' + erroPerfil.message })
  if (!perfil || !perfil.ativo || perfil.papel !== 'admin')
    return responder(403, { erro: 'Só administradores podem fazer isso.' })

  let corpo: Record<string, unknown>
  try {
    corpo = await req.json()
  } catch (_) {
    return responder(400, { erro: 'Dados inválidos.' })
  }

  // 3) Criar funcionário
  if (corpo.acao === 'criar') {
    const email = String(corpo.email ?? '')
      .trim()
      .toLowerCase()
    const senha = String(corpo.senha ?? '')
    const nome = String(corpo.nome ?? '').trim()
    const papel = corpo.papel === 'admin' ? 'admin' : 'funcionario'

    if (!emailValido(email)) return responder(400, { erro: 'E-mail inválido.' })
    if (senha.length < 6) return responder(400, { erro: 'A senha precisa ter pelo menos 6 caracteres.' })

    const { data: novo, error } = await admin.auth.admin.createUser({
      email,
      password: senha,
      email_confirm: true,
      user_metadata: { nome },
    })
    if (error || !novo?.user) {
      const mensagem = error?.message ?? 'Erro desconhecido.'
      if (/already|registered|exists/i.test(mensagem))
        return responder(400, { erro: 'Já existe um usuário com esse e-mail.' })
      if (/password/i.test(mensagem)) return responder(400, { erro: 'Senha não aceita: ' + mensagem })
      return responder(400, { erro: mensagem })
    }

    // Quem foi criado pelo admin já entra ativo.
    const { error: erroAtivar } = await admin
      .from('perfis')
      .update({ ativo: true, papel, nome: nome || email.split('@')[0] })
      .eq('id', novo.user.id)
    if (erroAtivar)
      return responder(500, { erro: 'Usuário criado, mas não foi possível ativar: ' + erroAtivar.message })

    return responder(200, { ok: true, id: novo.user.id })
  }

  // 4) Trocar a senha de alguém da equipe
  if (corpo.acao === 'senha') {
    const id = String(corpo.id ?? '')
    const senha = String(corpo.senha ?? '')
    if (!id) return responder(400, { erro: 'Usuário não informado.' })
    if (senha.length < 6) return responder(400, { erro: 'A senha precisa ter pelo menos 6 caracteres.' })

    const { data: alvo } = await admin.from('perfis').select('id').eq('id', id).maybeSingle()
    if (!alvo) return responder(404, { erro: 'Usuário não encontrado.' })

    const { error } = await admin.auth.admin.updateUserById(id, { password: senha })
    if (error) return responder(400, { erro: 'Senha não aceita: ' + error.message })
    return responder(200, { ok: true })
  }

  return responder(400, { erro: 'Ação desconhecida.' })
})
