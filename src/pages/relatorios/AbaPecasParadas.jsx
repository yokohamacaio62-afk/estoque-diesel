/*
 * AbaPecasParadas.jsx
 * ===================
 * Aba "Peças paradas" dos Relatórios: peças com estoque e sem saída há X dias e o dinheiro
 * parado nelas (estoque × custo), candidatas a promoção ou devolução.
 */
import { moeda, qtd } from '../../lib/formatos.js'
import { quando } from '../../lib/datas.js'
import Carregando from '../../components/ui/Carregando.jsx'

export default function AbaPecasParadas({ ultimasSaidas, paradas, diasParado }) {
  return !ultimasSaidas ? (
    <Carregando />
  ) : (
    <>
      <div className="cards compactos">
        <div className="card">
          <small>Peças paradas</small>
          <strong>{paradas.length}</strong>
          <span>com estoque e sem saída há {diasParado}+ dias</span>
        </div>
        <div className="card alerta">
          <small>Dinheiro parado (custo)</small>
          <strong>{moeda(paradas.reduce((s, x) => s + x.valor, 0))}</strong>
          <span>candidatas a promoção ou devolução</span>
        </div>
      </div>
      {paradas.length === 0 ? (
        <div className="vazio">Nenhuma peça parada.</div>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead>
              <tr>
                <th>Peça</th>
                <th className="num">Estoque</th>
                <th className="num">Valor parado</th>
                <th>Última saída</th>
              </tr>
            </thead>
            <tbody>
              {paradas.map((peca) => (
                <tr key={peca.p.id}>
                  <td data-r="Peça" className="col-desc">
                    <span className="codigo">{peca.p.codigo}</span> {peca.p.descricao}
                    <small className="sub">{peca.p.aplicacao}</small>
                  </td>
                  <td data-r="Estoque" className="num">
                    {qtd(peca.p.estoque)}
                  </td>
                  <td data-r="Valor" className="num">
                    {moeda(peca.valor)}
                  </td>
                  <td data-r="Última saída">
                    {peca.ultima ? quando(peca.ultima) : <span className="txt-sub">nunca saiu</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
