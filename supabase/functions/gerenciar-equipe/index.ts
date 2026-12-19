// =====================================================================
//  Edge Function: gerenciar-equipe
//  Permite que o ADMIN crie funcionários e troque senhas direto pelo
//  sistema (tela "Equipe"). A chave secreta fica só aqui no servidor.
//
//  Publicar (Supabase CLI; ele junta também a pasta ../_shared):
//    npx supabase functions deploy gerenciar-equipe --no-verify-jwt --use-api --remote=SEU_PROJETO
// =====================================================================
import { clienteAdmin, conferirMetodo, conferirUsuario, responder } from '../_shared/servidor.ts'

const emailValido = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)

Deno.serve(async (req) => {
  const recusa = conferirMetodo(req)
  if (recusa) return recusa

  const admin = clienteAdmin()

  // 1) Quem está chamando? Tem que ser administrador ativo.
  const usuario = await conferirUsuario(req, admin, { soAdmin: true })
  if (usuario instanceof Response) return usuario

  let corpo: Record<string, unknown>
  try {
    corpo = await req.json()
  } catch (_) {
    return responder(400, { erro: 'Dados inválidos.' })
  }

  // 2) Criar funcionário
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

  // 3) Trocar a senha de alguém da equipe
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
