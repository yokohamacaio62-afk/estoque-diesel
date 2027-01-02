/*
 * AbaResumo.jsx
 * =============
 * Aba "Resumo e lucro" dos Relatórios: faturamento, custo, lucro bruto, gráfico por dia,
 * formas de pagamento e vendedores.
 */
import { moeda, plural, pct } from '../../lib/formatos.js'
import { FORMAS_PAGAMENTO } from '../../lib/regras.js'
import Carregando from '../../components/ui/Carregando.jsx'

export default function AbaResumo({ resumo }) {
  // a barra mais comprida é o dia que mais vendeu
  const maxDia = resumo ? Math.max(1, ...resumo.dias.map((d) => d.fat)) : 1
  return !resumo ? (
    <Carregando />
  ) : (
    <>
      <div className="cards">
        <div className="card">
          <small>Faturamento</small>
          <strong>{moeda(resumo.fat)}</strong>
          <span>
            {plural(resumo.n, 'venda', 'vendas')} · ticket {moeda(resumo.ticket)}
          </span>
        </div>
        <div className="card">
          <small>Custo das peças</small>
          <strong>{moeda(resumo.custo)}</strong>
          <span>descontos dados: {moeda(resumo.desc)}</span>
        </div>
        <div
          className="card alerta-ok"
          title="Vendas menos o custo das peças vendidas (custo do dia da venda). Não desconta despesas, impostos nem taxas de cartão."
        >
          <small>Lucro bruto</small>
          <strong>{moeda(resumo.lucro)}</strong>
          <span>margem {pct(resumo.margem)}</span>
        </div>
      </div>
      {resumo.n === 0 && (
        <p className="caixa-info">
          Os relatórios contam as vendas feitas pelo <b>Balcão</b>. Saídas lançadas direto em Peças (botão “− Saída”)
          mexem no estoque, mas não entram como venda. Para aparecer aqui, faça a venda pelo Balcão.
        </p>
      )}
      <p className="dica explica-card">Lucro bruto não desconta despesas, impostos nem taxas de cartão.</p>

      <div className="duas-colunas">
        <div className="bloco">
          <h2>Por dia</h2>
          {resumo.dias.length === 0 ? (
            <p className="vazio">Sem vendas no período.</p>
          ) : (
            <div className="grafico-barras">
              {resumo.dias.map((dia) => (
                <div
                  key={dia.dia}
                  className="barra-linha"
                  title={`${dia.dia}: ${moeda(dia.fat)} · lucro ${moeda(dia.lucro)}`}
                >
                  <span className="barra-rot">
                    {dia.dia.slice(8, 10)}/{dia.dia.slice(5, 7)}
                  </span>
                  <div className="barra-trilho">
                    <div className="barra fat" style={{ width: `${(dia.fat / maxDia) * 100}%` }} />
                    <div className="barra lucro" style={{ width: `${(Math.max(0, dia.lucro) / maxDia) * 100}%` }} />
                  </div>
                  <span className="barra-val">{moeda(dia.fat)}</span>
                </div>
              ))}
              <p className="legenda">
                <span className="sw fat" /> vendas <span className="sw lucro" /> lucro
              </p>
            </div>
          )}
        </div>
        <div className="bloco">
          <h2>Formas de pagamento</h2>
          {resumo.n === 0 && <p className="vazio">Sem vendas no período.</p>}
          <ul className="lista">
            {Object.entries(resumo.porForma)
              .sort((a, b) => b[1] - a[1])
              .map(([forma, valor]) => (
                <li key={forma}>
                  <div>{FORMAS_PAGAMENTO[forma]}</div>
                  <b>{moeda(valor)}</b>
                  <span className="txt-sub">{pct(valor / resumo.fat)}</span>
                </li>
              ))}
          </ul>
          <h2 className="mt">Por vendedor</h2>
          {resumo.n === 0 && <p className="vazio">Sem vendas no período.</p>}
          <ul className="lista">
            {Object.entries(resumo.porVendedor)
              .sort((a, b) => b[1].fat - a[1].fat)
              .map(([vendedor, valores]) => (
                <li key={vendedor}>
                  <div>
                    {vendedor}
                    <small className="sub">{plural(valores.n, 'venda', 'vendas')}</small>
                  </div>
                  <b>{moeda(valores.fat)}</b>
                </li>
              ))}
          </ul>
        </div>
      </div>
    </>
  )
}
