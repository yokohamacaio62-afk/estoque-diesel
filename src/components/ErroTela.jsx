/*
 * ErroTela.jsx
 * ============
 * Se uma tela "quebrar" por um defeito no código, em vez de ficar tudo branco aparece
 * esta mensagem com os botões Recarregar / Voltar ao início. O erro vai para o Sentry
 * (lib/monitoramento.js), se estiver ligado. Vendas guardadas no modo offline não se perdem.
 */
import { Component } from 'react'
import { registrarErro } from '../lib/monitoramento.js'

export default class ErroTela extends Component {
  constructor(props) {
    super(props)
    this.state = { erro: null }
  }
  static getDerivedStateFromError(erro) {
    return { erro }
  }
  componentDidCatch(erro, info) {
    registrarErro(erro, { onde: 'tela', componentes: info?.componentStack?.slice(0, 2000) })
  }
  render() {
    if (!this.state.erro) return this.props.children
    return (
      <div className="tela-cheia">
        <div className="caixa-aviso">
          <h2>Algo deu errado nesta tela</h2>
          <p>
            O problema já foi registrado. Vendas guardadas no modo offline <b>não se perdem</b>.
          </p>
          <p className="dica">Detalhe: {String(this.state.erro?.message || this.state.erro).slice(0, 200)}</p>
          <div className="acoes-form">
            <button className="btn primario" onClick={() => location.reload()}>
              Recarregar
            </button>
            <button className="btn" onClick={() => this.setState({ erro: null })}>
              Tentar de novo
            </button>
          </div>
        </div>
      </div>
    )
  }
}
