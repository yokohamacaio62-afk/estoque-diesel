/*
 * Login.jsx
 * =========
 * Tela de login (e-mail e senha do Supabase Auth). Não há cadastro público:
 * os usuários são criados pelo administrador na tela Equipe.
 */
import { useState } from 'react'
import { supabase, mensagemErro } from '../lib/supabase.js'
import { LOJA } from '../lib/config.js'

export default function Login({ toasts }) {
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function entrar(evento) {
    evento.preventDefault()
    setEnviando(true)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha })
    setEnviando(false)
    if (error) toasts.erro(mensagemErro(error))
  }

  return (
    <div className="login">
      <form className="login-caixa" onSubmit={entrar}>
        <div className="login-marca">
          <span className="marca-icone grande">⛽</span>
          <div>
            <strong>{LOJA.nome}</strong>
            <small>Estoque · linha diesel · micro-ônibus · vans</small>
          </div>
        </div>
        <label>
          E-mail
          <input
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoFocus
          />
        </label>
        <label>
          Senha
          <input
            type="password"
            autoComplete="current-password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            required
          />
        </label>
        <button className="btn primario grande" disabled={enviando}>
          {enviando ? 'Entrando…' : 'Entrar'}
        </button>
        <p className="dica">Não tem acesso? Peça ao administrador da loja para criar seu usuário.</p>
      </form>
    </div>
  )
}
