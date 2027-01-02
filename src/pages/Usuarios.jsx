/*
 * Usuarios.jsx
 * ============
 * EQUIPE (só admin): criar funcionários, trocar senha, ativar/desativar, mudar o papel e marcar quem é
 * CAIXA (V31: quem é Caixa emite e cancela nota fiscal; o administrador sempre pode).
 * Criar usuário e trocar senha usam a função do servidor "gerenciar-equipe"
 * (supabase/functions/gerenciar-equipe), porque precisam da chave secreta.
 */
import { useCallback, useEffect, useState } from 'react'
import { mensagemErro } from '../lib/supabase.js'
import Modal from '../components/ui/Modal.jsx'
import { quando } from '../lib/datas.js'
import { alterarPerfil, gerenciarEquipe, listarPerfis } from '../lib/api/equipe.js'
// a mesma regra de senha que a função do servidor confere (um lugar só)
import { problemaNaSenha } from '../../supabase/functions/_shared/regras.ts'
import Carregando from '../components/ui/Carregando.jsx'

export default function Usuarios({ perfil, toasts }) {
  const [lista, setLista] = useState(null)
  const [criando, setCriando] = useState(false)
  const [trocandoSenha, setTrocandoSenha] = useState(null)

  const carregar = useCallback(async () => {
    const { data, error } = await listarPerfis()
    if (error) toasts.erro(mensagemErro(error))
    setLista(data || [])
  }, [toasts])

  useEffect(() => {
    carregar()
  }, [carregar])

  async function alterar(usuario, mudanca) {
    const { error } = await alterarPerfil(usuario.id, mudanca)
    if (error) toasts.erro(mensagemErro(error))
    else toasts.ok('Usuário atualizado.')
    carregar()
  }

  return (
    <section>
      <header className="topo-pagina">
        <div>
          <h1>Equipe</h1>
        </div>
        <div className="botoes-topo">
          <button className="btn primario" onClick={() => setCriando(true)}>
            + Novo funcionário
          </button>
        </div>
      </header>

      <div className="caixa-info">
        <b>Funcionário</b> consulta peças e registra entradas e saídas. <b>Administrador</b> também cadastra e edita
        peças, vê custos, faz ajustes de inventário e gerencia a equipe. <b>Caixa</b> (marque na coluna) emite e cancela
        nota fiscal; o administrador sempre pode. Para tirar o acesso de alguém, clique em <b>Desativar</b>: o histórico
        dele continua guardado.
      </div>

      {!lista ? (
        <Carregando />
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead>
              <tr>
                <th>Nome</th>
                <th>E-mail</th>
                <th>Papel</th>
                <th>Caixa</th>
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
                  <td data-r="Caixa">
                    {item.papel === 'admin' ? (
                      <span className="txt-sub">sempre</span>
                    ) : (
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={!!item.caixa}
                          onChange={(e) => alterar(item, { caixa: e.target.checked })}
                          aria-label={`${item.nome || item.email} é Caixa (emite nota fiscal)`}
                        />{' '}
                        emite nota
                      </label>
                    )}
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
    const problema = problemaNaSenha(senha)
    if (problema) return toasts.erro(problema)
    setSalvando(true)
    try {
      await gerenciarEquipe({ acao: 'criar', nome: nome.trim(), email: email.trim(), senha, papel })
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
            Senha inicial (mín. 8, com letras e números)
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
    const problema = problemaNaSenha(senha)
    if (problema) return toasts.erro(problema)
    setSalvando(true)
    try {
      await gerenciarEquipe({ acao: 'senha', id: usuario.id, senha })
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
          Nova senha (mín. 8, com letras e números)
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
