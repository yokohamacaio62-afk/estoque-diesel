/*
 * FaixaOrcamento.jsx
 * ==================
 * Faixa no alto do Balcão quando um orçamento "virou venda": mostra o nº do orçamento e o botão
 * Desistir (volta o carrinho ao começo). Ao finalizar, o orçamento é marcado como vendido.
 */
import { ehProvisorio, numeroProvisorio } from '../../lib/offline.js'

export default function FaixaOrcamento({ cotacao, aoDesistir }) {
  return (
    <div className="faixa-cotacao">
      <span>
        Vendendo o <b>orçamento #{ehProvisorio(cotacao.id) ? numeroProvisorio(cotacao.id) : cotacao.id}</b> — confira as
        peças e finalize. O orçamento será marcado como “virou venda”.
      </span>
      <button type="button" className="btn mini" onClick={aoDesistir}>
        Desistir
      </button>
    </div>
  )
}
