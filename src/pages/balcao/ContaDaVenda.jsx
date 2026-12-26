/*
 * ContaDaVenda.jsx
 * ================
 * A CONTA no Balcão: subtotal, desconto (em R$ ou %, o botão troca), total e, no dinheiro,
 * o valor recebido e o troco (ou quanto falta). Os números vêm prontos de calcularCarrinho() (carrinho.js).
 */
import { moeda, plural } from '../../lib/formatos.js'

export default function ContaDaVenda({
  itens,
  subtotal,
  desconto,
  total,
  troco,
  forma,
  descontoTxt,
  setDescontoTxt,
  descontoPct,
  setDescontoPct,
  recebido,
  setRecebido,
}) {
  return (
    <>
      <div className="linha-resumo">
        <span>Subtotal ({plural(itens, 'item', 'itens')})</span>
        <b>{moeda(subtotal)}</b>
      </div>
      <div className="linha-resumo desconto">
        <span>Desconto</span>
        <div className="desc-campo">
          <input
            inputMode="decimal"
            placeholder="0"
            value={descontoTxt}
            onChange={(e) => setDescontoTxt(e.target.value)}
          />
          <button type="button" className="btn mini" onClick={() => setDescontoPct(!descontoPct)}>
            {descontoPct ? '%' : 'R$'}
          </button>
        </div>
      </div>
      {desconto > 0 && (
        <div className="linha-resumo">
          <span></span>
          <span className="txt-sub">− {moeda(desconto)}</span>
        </div>
      )}
      <div className="linha-resumo total">
        <span>Total</span>
        <b>{moeda(total)}</b>
      </div>

      {forma === 'dinheiro' && (
        <div className="linha-resumo">
          <span>Valor recebido</span>
          <input
            className="inline num-input"
            inputMode="decimal"
            placeholder="0,00"
            value={recebido}
            onChange={(e) => setRecebido(e.target.value)}
          />
        </div>
      )}
      {troco !== null && Number.isFinite(troco) && (
        <div className={'linha-resumo troco' + (troco < 0 ? ' txt-erro' : '')}>
          <span>{troco < 0 ? 'Falta' : 'Troco'}</span>
          <b>{moeda(Math.abs(troco))}</b>
        </div>
      )}
    </>
  )
}
