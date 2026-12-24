/*
 * TabelaCarrinho.jsx
 * ==================
 * As peças da venda no Balcão: quantidade e preço editáveis, total da linha e aviso de falta de estoque.
 * As contas ficam em carrinho.js; aqui é só a tabela.
 */
import { moeda, qtd } from '../../lib/formatos.js'

export default function TabelaCarrinho({ linhas, alterar, remover }) {
  return linhas.length === 0 ? (
    <div className="vazio carrinho-vazio">
      Busque a peça acima (ou passe o leitor de código de barras) para adicionar à venda.
    </div>
  ) : (
    <div className="tabela-rolagem">
      <table className="tabela carrinho">
        <thead>
          <tr>
            <th>Peça</th>
            <th className="num">Qtd</th>
            <th className="num">Preço un.</th>
            <th className="num">Total</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((linha) => (
            <tr key={linha.produto.id} className={linha.falta ? 'linha-erro' : ''}>
              <td data-r="Peça" className="col-desc">
                <span className="codigo">{linha.produto.codigo}</span> <strong>{linha.produto.descricao}</strong>
                <small className="sub">
                  Estoque: {qtd(linha.estoque)} {linha.produto.unidade}
                  {linha.falta && <b className="txt-erro"> — não tem estoque suficiente</b>}
                </small>
              </td>
              <td data-r="Qtd" className="num">
                <input
                  className="inline num-input"
                  inputMode="decimal"
                  value={linha.quantidade}
                  onChange={(e) => alterar(linha.produto.id, 'quantidade', e.target.value)}
                  onFocus={(e) => e.target.select()}
                />
              </td>
              <td data-r="Preço" className="num">
                <input
                  className="inline num-input"
                  inputMode="decimal"
                  value={linha.preco}
                  onChange={(e) => alterar(linha.produto.id, 'preco', e.target.value)}
                  onFocus={(e) => e.target.select()}
                />
              </td>
              <td data-r="Total" className="num">
                <b>{Number.isFinite(linha.total) ? moeda(linha.total) : '—'}</b>
              </td>
              <td className="acoes">
                <button className="btn mini perigo" onClick={() => remover(linha.produto.id)} title="Remover">
                  ✕
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
