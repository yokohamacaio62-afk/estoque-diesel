/*
 * CreditoDaVenda.jsx
 * ==================
 * Venda A PRAZO / BOLETO para cliente liberado: vencimento, prazo do cliente, quanto já deve e o limite.
 * As contas (limite, disponível) ficam em carrinho.js (situacaoCredito).
 */
import { moeda } from '../../lib/formatos.js'
import { hojeISO } from '../../lib/datas.js'

export default function CreditoDaVenda({ credito, vencimento, setVencimento, estouraLimite, disponivel }) {
  return (
    <div className="credito-venda">
      <label>
        Vencimento
        <input type="date" value={vencimento} min={hojeISO()} onChange={(e) => setVencimento(e.target.value)} />
      </label>
      <small className="txt-sub">
        Prazo do cliente: {credito.prazoDias} dias · Em aberto:{' '}
        {credito.emAberto === null ? 'não conferido (sem internet)' : moeda(credito.emAberto)}
        {credito.limite !== null && <> · Limite: {moeda(credito.limite)}</>}
      </small>
      {estouraLimite && <p className="txt-erro pequeno">Passa do limite: disponível {moeda(disponivel)}.</p>}
    </div>
  )
}
