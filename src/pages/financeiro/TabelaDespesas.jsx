/*
 * TabelaDespesas.jsx
 * ==================
 * Financeiro › despesas do mês: data, descrição, categoria, valor (com juros) e a situação do pagamento,
 * com "Paguei hoje" / "Pagar…" (a pagar) ou "Alterar" / "Desfazer" (já paga) e "Editar".
 * As ações vêm da tela (Financeiro.jsx): aqui é só a tabela.
 */
import { moeda } from '../../lib/formatos.js'
import { dataCurta, hojeISO } from '../../lib/datas.js'

export default function TabelaDespesas({
  despesas,
  temFixas,
  nomeBanco,
  bancoPadrao,
  aoPagarHoje,
  aoPagar,
  aoDesfazer,
  aoEditar,
}) {
  return despesas.length === 0 ? (
    <div className="vazio">
      Nenhuma despesa neste mês.{' '}
      {temFixas
        ? 'Use “Lançar fixas do mês” ou '
        : 'Cadastre suas despesas fixas (salários, aluguel, luz…) em “Despesas fixas” ou '}
      clique em <b>+ Despesa</b>.
    </div>
  ) : (
    <div className="tabela-rolagem">
      <table className="tabela">
        <thead>
          <tr>
            <th>Data</th>
            <th>Descrição</th>
            <th>Categoria</th>
            <th className="num">Valor</th>
            <th>Pago</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {despesas.map((despesa) => (
            <tr key={despesa.id}>
              <td data-r="Data">{dataCurta(despesa.data)}</td>
              <td data-r="Descrição" className="col-desc">
                {despesa.descricao}
                {despesa.fixa_id && <span className="cat">fixa</span>}
                {despesa.observacao && <small className="sub">{despesa.observacao}</small>}
              </td>
              <td data-r="Categoria">{despesa.categoria}</td>
              <td data-r="Valor" className="num">
                <b>{moeda(despesa.valor)}</b>
                {Number(despesa.juros) > 0 && <small className="sub txt-erro">+ juros {moeda(despesa.juros)}</small>}
              </td>
              <td data-r="Pago" className="col-pagamento">
                {despesa.pago ? (
                  <div className="pagamento-feito">
                    <span className="txt-ok-escuro">
                      pago{despesa.pago_em ? ' ' + dataCurta(despesa.pago_em) : ''}
                      <small className="sub">
                        {despesa.pago_conta_bancaria_id ? nomeBanco(despesa.pago_conta_bancaria_id) : 'sem banco'}
                      </small>
                    </span>
                    <button className="btn mini" onClick={() => aoPagar(despesa)}>
                      Alterar
                    </button>
                    <button className="btn mini perigo" onClick={() => aoDesfazer(despesa)} title="Desfazer pagamento">
                      Desfazer
                    </button>
                  </div>
                ) : (
                  <div className="pagamento-feito">
                    <span className={despesa.data < hojeISO() ? 'txt-erro' : 'txt-sub'}>
                      {despesa.data < hojeISO() ? 'vencida' : 'a pagar'}
                    </span>
                    <button
                      className="btn mini primario"
                      onClick={() => aoPagarHoje(despesa)}
                      title={`Paga com a data de hoje, saindo do ${bancoPadrao || 'banco padrão'}`}
                    >
                      Paguei hoje
                    </button>
                    <button className="btn mini" onClick={() => aoPagar(despesa)} title="Escolher banco, data e juros">
                      Pagar…
                    </button>
                  </div>
                )}
              </td>
              <td className="acoes">
                <button className="btn mini" onClick={() => aoEditar(despesa)}>
                  Editar
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
