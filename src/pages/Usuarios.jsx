/*
 * Usuarios.jsx
 * ============
 * EQUIPE (só admin): criar funcionários, trocar senha, ativar/desativar e mudar o papel.
 * Criar usuário e trocar senha usam a função do servidor "gerenciar-equipe"
 * (supabase/functions/gerenciar-equipe), porque precisam da chave secreta.
 */
import { useCallback, useEffect, useState } from 'react'
import { supabase, mensagemErro } from '../lib/supabase.js'
import Modal from '../components/Modal.jsx'
import { quando } from '../lib/datas.js'

// Chama a função do servidor (Edge Function) que cria usuários e troca senhas.
async function chamarEquipe(corpo) {
  const { data, error } = await supabase.functions.invoke('gerenciar-equipe', { body: corpo })
  if (!error) return data
  let mensagem = error.message
  try {
    const detalhes = await error.context?.json?.()
    if (detalhes?.erro) mensagem = detalhes.erro
    else if (detalhes?.msg || detalhes?.message) mensagem = detalhes.msg || detalhes.message
  } catch (_) {
    /* mantém a mensagem original */
  }
  if (/Failed to send a request|Failed to fetch|not found|404/i.test(mensagem))
    mensagem =
      'A função "gerenciar-equipe" não foi encontrada no Supabase. Confira se ela foi publicada (veja o LEIA-ME).'
  if (/Invalid JWT|JWT/i.test(mensagem))
    mensagem =
      'O Supabase recusou o login na função. Desligue "Verify JWT" nas configurações da função gerenciar-equipe.'
  throw new Error(mensagem)
}

export default function Usuarios({ perfil, toasts }) {
  const [lista, setLista] = useState(null)
  const [criando, setCriando] = useState(false)
  const [trocandoSenha, setTrocandoSenha] = useState(null)

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from('perfis').select('*').order('nome')
    if (error) toasts.erro(mensagemErro(error))
    setLista(data || [])
  }, [toasts])

  useEffect(() => {
    carregar()
  }, [carregar])

  async function alterar(usuario, mudanca) {
    const { error } = await supabase.from('perfis').update(mudanca).eq('id', usuario.id)
    if (error) toasts.erro(mensagemErro(error))
    else toasts.ok('Usuário atualizado.')
    carregar()
  }

  return (
    <section>
      <header className="topo-pagina">
        <div>
          <h1>Equipe</h1>
          <p className="sub-titulo">Quem pode acessar o sistema</p>
        </div>
        <div className="botoes-topo">
          <button className="btn primario" onClick={() => setCriando(true)}>
            + Novo funcionário
          </button>
        </div>
      </header>

      <div className="caixa-info">
        <b>Funcionário</b> consulta peças e registra entradas e saídas. <b>Administrador</b> também cadastra e edita
        peças, vê custos, faz ajustes de inventário e gerencia a equipe. Para tirar o acesso de alguém, clique em{' '}
        <b>Desativar</b>: o histórico dele continua guardado.
      </div>

      {!lista ? (
        <p>Carregando…</p>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead>
              <tr>
                <th>Nome</th>
                <th>E-mail</th>
                <th>Papel</th>
                <th>Acesso</th>
                <th>Desde</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((item) => (
                <tr key={item.id} className={!item.ativo ? 'inativo' : ''}>
                  <td data-r="Nome">
                    <input
                      className="inline"
                      defaultValue={item.nome}
                      onBlur={(e) =>
                        e.target.value.trim() !== item.nome && alterar(item, { nome: e.target.value.trim() })
                      }
                    />
                  </td>
                  <td data-r="E-mail">
                    {item.email}
                    {item.id === perfil.id && <small className="sub">(você)</small>}
                  </td>
                  <td data-r="Papel">
                    <select value={item.papel} onChange={(e) => alterar(item, { papel: e.target.value })}>
                      <option value="funcionario">Funcionário</option>
                      <option value="admin">Administrador</option>
                    </select>
                  </td>
                  <td data-r="Acesso">
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        className={'btn mini ' + (item.ativo ? '' : 'entrada')}
                        disabled={item.id === perfil.id}
                        onClick={() => alterar(item, { ativo: !item.ativo })}
                      >
                        {item.ativo ? 'Desativar' : 'Ativar'}
                      </button>
                      <button className="btn mini" onClick={() => setTrocandoSenha(item)}>
                        Trocar senha
                      </button>
                    </div>
                  </td>
                  <td data-r="Desde">{quando(item.criado_em)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {criando && (
        <NovoFuncionario
          toasts={toasts}
          aoFechar={() => setCriando(false)}
          aoSalvar={() => {
            setCriando(false)
            carregar()
          }}
        />
      )}
      {trocandoSenha && <TrocarSenha usuario={trocandoSenha} toasts={toasts} aoFechar={() => setTrocandoSenha(null)} />}
    </section>
  )
}

function NovoFuncionario({ toasts, aoFechar, aoSalvar }) {
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [papel, setPapel] = useState('funcionario')
  const [salvando, setSalvando] = useState(false)

  async function salvar(evento) {
    evento.preventDefault()
    if (senha.length < 6) return toasts.erro('A senha precisa ter pelo menos 6 caracteres.')
    setSalvando(true)
    try {
      await chamarEquipe({ acao: 'criar', nome: nome.trim(), email: email.trim(), senha, papel })
      toasts.ok(`${nome.trim() || email} cadastrado. Já pode entrar no sistema.`)
      aoSalvar()
    } catch (erro) {
      toasts.erro(erro.message)
      setSalvando(false)
    }
  }

  return (
    <Modal titulo="Novo funcionário" aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar}>
        <label>
          Nome
          <input value={nome} onChange={(e) => setNome(e.target.value)} required autoFocus placeholder="ex.: João" />
        </label>
        <label>
          E-mail (vai ser o login)
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="off" />
        </label>
        <div className="linha-form">
          <label>
            Senha inicial (mín. 6 caracteres)
            <input
              type="text"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              required
              autoComplete="new-password"
            />
          </label>
          <label>
            Papel
            <select value={papel} onChange={(e) => setPapel(e.target.value)}>
              <option value="funcionario">Funcionário</option>
              <option value="admin">Administrador</option>
            </select>
          </label>
        </div>
        <p className="dica">Passe o e-mail e a senha para a pessoa. Ela já entra com acesso liberado.</p>
        <div className="acoes-form">
          <button type="button" className="btn" onClick={aoFechar}>
            Cancelar
          </button>
          <button className="btn primario" disabled={salvando}>
            {salvando ? 'Criando…' : 'Criar acesso'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function TrocarSenha({ usuario, toasts, aoFechar }) {
  const [senha, setSenha] = useState('')
  const [salvando, setSalvando] = useState(false)

  async function salvar(evento) {
    evento.preventDefault()
    if (senha.length < 6) return toasts.erro('A senha precisa ter pelo menos 6 caracteres.')
    setSalvando(true)
    try {
      await chamarEquipe({ acao: 'senha', id: usuario.id, senha })
      toasts.ok(`Senha de ${usuario.nome || usuario.email} alterada.`)
      aoFechar()
    } catch (erro) {
      toasts.erro(erro.message)
      setSalvando(false)
    }
  }

  return (
    <Modal titulo={`Trocar senha · ${usuario.nome || usuario.email}`} aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar}>
        <label>
          Nova senha (mín. 6 caracteres)
          <input
            type="text"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            required
            autoFocus
            autoComplete="new-password"
          />
        </label>
        <div className="acoes-form">
          <button type="button" className="btn" onClick={aoFechar}>
            Cancelar
          </button>
          <button className="btn primario" disabled={salvando}>
            {salvando ? 'Salvando…' : 'Salvar senha'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
