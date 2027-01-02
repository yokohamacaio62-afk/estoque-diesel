/*
 * AbaMaisVendidas.jsx
 * ===================
 * Aba "Mais vendidas" dos Relatórios: as peças do período, da mais vendida para a menos,
 * com faturamento, lucro, margem e estoque.
 */
import { moeda, qtd, pct } from '../../lib/formatos.js'
import Carregando from '../../components/ui/Carregando.jsx'

export default function AbaMaisVendidas({ resumo }) {
  return !resumo ? (
    <Carregando />
  ) : resumo.pecas.length === 0 ? (
    <div className="vazio">Sem vendas no período.</div>
  ) : (
    <div className="tabela-rolagem">
      <table className="tabela">
        <thead>
          <tr>
            <th>#</th>
            <th>Peça</th>
            <th className="num">Qtd vendida</th>
            <th className="num">Vendas</th>
            <th className="num">Faturamento</th>
            <th className="num">Lucro</th>
            <th className="num">Margem</th>
            <th className="num">Estoque</th>
          </tr>
        </thead>
        <tbody>
          {[...resumo.pecas]
            .sort((a, b) => b.qtd - a.qtd)
            .map((peca, i) => (
              <tr key={peca.id}>
                <td data-r="#">{i + 1}</td>
                <td data-r="Peça" className="col-desc">
                  <span className="codigo">{peca.p?.codigo}</span> {peca.p?.descricao}
                </td>
                <td data-r="Qtd" className="num">
                  <b>{qtd(peca.qtd)}</b>
                </td>
                <td data-r="Vendas" className="num">
                  {peca.vendas}
                </td>
                <td data-r="Faturamento" className="num">
                  {moeda(peca.fat)}
                </td>
                <td data-r="Lucro" className="num">
                  {moeda(peca.lucro)}
                </td>
                <td data-r="Margem" className="num">
                  {pct(peca.fat ? peca.lucro / peca.fat : NaN)}
                </td>
                <td data-r="Estoque" className="num">
                  {peca.p ? qtd(peca.p.estoque) : '—'}
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  )
}
