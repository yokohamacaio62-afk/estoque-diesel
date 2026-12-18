/*
 * Relatorios.jsx
 * ==============
 * RELATÓRIOS (só admin): faturamento, custo das peças, lucro bruto, vendas por dia,
 * formas de pagamento, vendedores, mais vendidas e PEÇAS PARADAS (com estoque e sem saída há X dias).
 * Conta só as vendas feitas pelo Balcão (tabela vendas). Para despesas e lucro líquido, veja Financeiro.
 */
import { useEffect, useMemo, useState } from 'react'
import { supabase, buscarTudo, mensagemErro } from '../lib/supabase.js'
import { moeda, qtd, plural, pct } from '../lib/formatos.js'
import { quando, hojeISO, diasAtrasISO, periodoISO } from '../lib/datas.js'
import { gerarCSV, baixarArquivo } from '../lib/arquivos.js'
import { FORMAS_PAGAMENTO } from '../lib/regras.js'
import { baixarRelatorio } from '../components/RelatorioPDF.jsx'

const ATALHOS = [
  ['Hoje', 0],
  ['7 dias', 6],
  ['30 dias', 29],
  ['90 dias', 89],
  ['12 meses', 364],
]
const diaLocal = (iso) => {
  const data = new Date(iso)
  data.setMinutes(data.getMinutes() - data.getTimezoneOffset())
  return data.toISOString().slice(0, 10)
}

export default function Relatorios({ produtos, toasts }) {
  const [de, setDe] = useState(() => diasAtrasISO(29))
  const [ate, setAte] = useState(hojeISO)
  const [gerandoPDF, setGerandoPDF] = useState(false)
  const [aba, setAba] = useState('resumo')
  const [vendas, setVendas] = useState(null)
  const [diasParado, setDiasParado] = useState(90)
  const [ultimasSaidas, setUltimasSaidas] = useState(null)

  useEffect(() => {
    let ativo = true
    setVendas(null)
    const [inicio, fim] = periodoISO(de, ate)
    buscarTudo(() =>
      supabase
        .from('vendas')
        .select(
          'id, criado_em, subtotal, desconto, total, forma_pagamento, vendedor:perfis!vendas_usuario_id_fkey(nome), venda_itens(produto_id, quantidade, preco_unitario, custo_unitario)',
        )
        .eq('status', 'concluida')
        .gte('criado_em', inicio)
        .lt('criado_em', fim)
        .order('criado_em'),
    )
      .then((d) => ativo && setVendas(d))
      .catch((e) => {
        toasts.erro(mensagemErro(e))
        ativo && setVendas([])
      })
    return () => {
      ativo = false
    }
  }, [de, ate, toasts])

  // Para "peças paradas": última saída (venda ou baixa) de cada peça nos últimos 2 anos.
  useEffect(() => {
    if (aba !== 'paradas' || ultimasSaidas) return
    buscarTudo(() =>
      supabase
        .from('movimentacoes')
        .select('produto_id, criado_em')
        .eq('tipo', 'saida')
        .gte('criado_em', new Date(Date.now() - 730 * 864e5).toISOString())
        .order('criado_em', { ascending: false }),
    )
      .then((lista) => {
        const porDia = {}
        lista.forEach((x) => {
          if (!porDia[x.produto_id]) porDia[x.produto_id] = x.criado_em
        })
        setUltimasSaidas(porDia)
      })
      .catch((e) => toasts.erro(mensagemErro(e)))
  }, [aba, ultimasSaidas, toasts])

  const porId = useMemo(() => Object.fromEntries(produtos.map((p) => [p.id, p])), [produtos])

  const resumo = useMemo(() => {
    if (!vendas) return null
    let faturamento = 0,
      custo = 0,
      descontos = 0
    const porPeca = {},
      porDia = {},
      porForma = {},
      porVendedor = {}
    vendas.forEach((venda) => {
      faturamento += Number(venda.total)
      descontos += Number(venda.desconto)
      const dia = diaLocal(venda.criado_em)
      porDia[dia] ||= { fat: 0, custo: 0, n: 0 }
      porDia[dia].fat += Number(venda.total)
      porDia[dia].n++
      porForma[venda.forma_pagamento] = (porForma[venda.forma_pagamento] || 0) + Number(venda.total)
      const nomeVendedor = venda.vendedor?.nome || '—'
      porVendedor[nomeVendedor] ||= { n: 0, fat: 0 }
      porVendedor[nomeVendedor].n++
      porVendedor[nomeVendedor].fat += Number(venda.total)
      venda.venda_itens.forEach((i) => {
        const custoItem = Number(i.quantidade) * Number(i.custo_unitario)
        const faturadoItem = Number(i.quantidade) * Number(i.preco_unitario)
        custo += custoItem
        porDia[dia].custo += custoItem
        porPeca[i.produto_id] ||= { id: i.produto_id, qtd: 0, fat: 0, custo: 0, vendas: 0 }
        Object.assign(porPeca[i.produto_id], {
          qtd: porPeca[i.produto_id].qtd + Number(i.quantidade),
          fat: porPeca[i.produto_id].fat + faturadoItem,
          custo: porPeca[i.produto_id].custo + custoItem,
          vendas: porPeca[i.produto_id].vendas + 1,
        })
      })
    })
    const lucro = faturamento - custo
    const pecas = Object.values(porPeca).map((x) => ({ ...x, p: porId[x.id], lucro: x.fat - x.custo }))
    return {
      fat: faturamento,
      custo,
      desc: descontos,
      lucro,
      margem: faturamento ? lucro / faturamento : NaN,
      n: vendas.length,
      ticket: vendas.length ? faturamento / vendas.length : 0,
      pecas,
      porForma,
      porVendedor,
      dias: Object.entries(porDia)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([d, x]) => ({ dia: d, ...x, lucro: x.fat - x.custo })),
    }
  }, [vendas, porId])

  const paradas = useMemo(() => {
    if (!ultimasSaidas) return []
    const limite = Date.now() - diasParado * 864e5
    return produtos
      .filter((p) => p.ativo && Number(p.estoque) > 0)
      .map((p) => ({ p, ultima: ultimasSaidas[p.id] || null, valor: Number(p.estoque) * Number(p.custo) }))
      .filter((x) => !x.ultima || new Date(x.ultima).getTime() < limite)
      .sort((a, b) => b.valor - a.valor)
  }, [ultimasSaidas, produtos, diasParado])

  function atalho(dias) {
    setAte(hojeISO())
    setDe(diasAtrasISO(dias))
  }

  function exportar() {
    if (aba === 'paradas') {
      return baixarArquivo(
        gerarCSV(paradas, [
          { titulo: 'codigo', valor: (x) => x.p.codigo },
          { titulo: 'descricao', valor: (x) => x.p.descricao },
          { titulo: 'estoque', valor: (x) => String(x.p.estoque).replace('.', ',') },
          { titulo: 'valor parado (custo)', valor: (x) => x.valor.toFixed(2).replace('.', ',') },
          { titulo: 'ultima saida', valor: (x) => (x.ultima ? quando(x.ultima) : 'nunca') },
        ]),
        `pecas-paradas-${diasParado}dias.csv`,
      )
    }
    if (!resumo) return
    baixarArquivo(
      gerarCSV(
        [...resumo.pecas].sort((a, b) => b.qtd - a.qtd),
        [
          { titulo: 'codigo', valor: (x) => x.p?.codigo },
          { titulo: 'descricao', valor: (x) => x.p?.descricao },
          { titulo: 'quantidade', valor: (x) => String(x.qtd).replace('.', ',') },
          { titulo: 'faturamento', valor: (x) => x.fat.toFixed(2).replace('.', ',') },
          { titulo: 'custo', valor: (x) => x.custo.toFixed(2).replace('.', ',') },
          { titulo: 'lucro', valor: (x) => x.lucro.toFixed(2).replace('.', ',') },
        ],
      ),
      `vendas-por-peca-${de}-a-${ate}.csv`,
    )
  }

  const maxDia = resumo ? Math.max(1, ...resumo.dias.map((d) => d.fat)) : 1

  return (
    <section>
      <header className="topo-pagina">
        <div>
          <h1>Relatórios</h1>
          <p className="sub-titulo">Vendas, lucro e giro de estoque</p>
        </div>
        <div className="botoes-topo">
          <button className="btn" onClick={exportar}>
            Exportar CSV
          </button>
          <button
            className="btn primario"
            disabled={gerandoPDF}
            onClick={async () => {
              setGerandoPDF(true)
              await baixarRelatorio({ de, ate }, toasts)
              setGerandoPDF(false)
            }}
          >
            {gerandoPDF ? 'Gerando…' : 'Relatório PDF do período'}
          </button>
        </div>
      </header>

      <div className="filtros">
        <div className="abas">
          {[
            ['resumo', 'Resumo e lucro'],
            ['mais', 'Mais vendidas'],
            ['paradas', 'Peças paradas'],
          ].map(([chave, nomeAba]) => (
            <button key={chave} className={'aba' + (aba === chave ? ' ativa' : '')} onClick={() => setAba(chave)}>
              {nomeAba}
            </button>
          ))}
        </div>
        {aba !== 'paradas' ? (
          <>
            <label className="campo-data">
              De <input type="date" value={de} onChange={(e) => setDe(e.target.value)} />
            </label>
            <label className="campo-data">
              Até <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} />
            </label>
            <div className="atalhos">
              {ATALHOS.map(([n, d]) => (
                <button key={n} className="btn mini" onClick={() => atalho(d)}>
                  {n}
                </button>
              ))}
            </div>
          </>
        ) : (
          <label className="campo-data">
            Sem saída há mais de
            <select value={diasParado} onChange={(e) => setDiasParado(Number(e.target.value))}>
              {[30, 60, 90, 180, 365].map((d) => (
                <option key={d} value={d}>
                  {d} dias
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {aba === 'resumo' &&
        (!resumo ? (
          <p>Carregando…</p>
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
              <div className="card alerta-ok">
                <small>Lucro bruto</small>
                <strong>{moeda(resumo.lucro)}</strong>
                <span>margem {pct(resumo.margem)}</span>
              </div>
            </div>
            {resumo.n === 0 && (
              <p className="caixa-info">
                Os relatórios contam as vendas feitas pelo <b>Balcão</b>. Saídas lançadas direto em Peças (botão “−
                Saída”) mexem no estoque, mas não entram como venda — para aparecer aqui, faça a venda pelo Balcão.
              </p>
            )}
            <p className="dica">
              Lucro bruto = vendas − custo das peças vendidas (custo registrado no momento da venda). Não desconta
              despesas da loja, impostos nem taxas de cartão.
            </p>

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
                          <div
                            className="barra lucro"
                            style={{ width: `${(Math.max(0, dia.lucro) / maxDia) * 100}%` }}
                          />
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
        ))}

      {aba === 'mais' &&
        (!resumo ? (
          <p>Carregando…</p>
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
        ))}

      {aba === 'paradas' &&
        (!ultimasSaidas ? (
          <p>Carregando…</p>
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
              <div className="vazio">Nenhuma peça parada. 👍</div>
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
        ))}
    </section>
  )
}
