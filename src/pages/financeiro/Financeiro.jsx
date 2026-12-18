/*
 * Financeiro.jsx
 * ==============
 * FINANCEIRO (só admin): lucro de verdade = vendas − custo das peças − despesas da loja.
 * - Escolha o mês pelas setas; os gráficos mostram os 12 meses terminando nele.
 * - Ponto de equilíbrio = despesas ÷ margem bruta.
 * - Cartões CONTAS A RECEBER / A PAGAR / DIFERENÇA (components/PosicaoContas.jsx).
 * - Botão RELATÓRIO PDF: semana, mês ou período livre (components/RelatorioPDF.jsx).
 * - Despesa: "Paguei hoje" (1 clique: hoje, banco padrão) ou "Pagar…" (escolhe banco, data e juros);
 *   paga: "Alterar" (muda data/banco/juros) e "Desfazer". O valor + juros sai do banco (v22, lib/despesas.js).
 * - Botão CALENDÁRIO DE CONTAS: a pagar e a receber por dia (padrão: semana que vem), com PDF
 *   (components/CalendarioContas.jsx).
 * - DespesaForm.jsx (lançar/editar despesa), DespesasFixas.jsx (lançadas todo mês pelo botão
 *   "Lançar fixas do mês" → função lancar_despesas_fixas() do banco) e Categorias.jsx.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase, buscarTudo, mensagemErro } from '../../lib/supabase.js'
import PosicaoContas from '../../components/PosicaoContas.jsx'
import RelatorioPDF from '../../components/RelatorioPDF.jsx'
import CalendarioContas from '../../components/CalendarioContas.jsx'
import PagarDespesa from '../../components/PagarDespesa.jsx'
import { totalDespesa, pagarDespesaHoje, desfazerPagamentoDespesa } from '../../lib/despesas.js'
import { useBancos } from '../../lib/bancos.js'
import { BarrasAgrupadas, BarrasComSinal, BarrasHorizontais, COR } from '../../components/Graficos.jsx'
import { moeda, plural, pct } from '../../lib/formatos.js'
import { gerarCSV, baixarArquivo } from '../../lib/arquivos.js'
import { dataCurta, hojeISO } from '../../lib/datas.js'
import { DespesaForm } from './DespesaForm.jsx'
import { DespesasFixas } from './DespesasFixas.jsx'
import { Categorias } from './Categorias.jsx'

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

const MESES_LONGOS = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

const chaveMes = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`

const somaMes = (chave, n) => {
  const [ano, mes] = chave.split('-').map(Number)
  return chaveMes(new Date(ano, mes - 1 + n, 1))
}

const nomeMes = (chave) => {
  const [ano, mes] = chave.split('-').map(Number)
  return `${MESES_LONGOS[mes - 1]} de ${ano}`
}

const rotuloMes = (chave) => {
  const [ano, mes] = chave.split('-').map(Number)
  return `${MESES[mes - 1]}/${String(ano).slice(2)}`
}

const dataLocal = (iso) => {
  const data = new Date(iso)
  return chaveMes(data)
}

const inteiro = (v) => (v < 0 ? '−' : '') + 'R$ ' + Math.round(Math.abs(v)).toLocaleString('pt-BR')

export default function Financeiro({ toasts, irPara }) {
  const [mes, setMes] = useState(() => chaveMes(new Date()))
  const [vendas, setVendas] = useState(null)
  const [despesas, setDespesas] = useState(null)
  const [categorias, setCategorias] = useState([])
  const [fixas, setFixas] = useState([])
  const [editando, setEditando] = useState(null) // despesa | 'nova'
  const [gerenciar, setGerenciar] = useState(null) // 'fixas' | 'categorias'
  const [relatorio, setRelatorio] = useState(false)
  const [calendario, setCalendario] = useState(false)
  const [pagando, setPagando] = useState(null) // despesa na janela de pagamento
  const bancos = useBancos()
  const nomeBanco = (id) => bancos.find((b) => b.id === id)?.nome || 'banco'

  const inicio12 = somaMes(mes, -11)
  const fimExcl = somaMes(mes, 1)

  const carregar = useCallback(async () => {
    try {
      const [vendasLista, despesasLista, cotacoesLista, fixasLista] = await Promise.all([
        buscarTudo(() =>
          supabase
            .from('vendas')
            .select('criado_em, total, venda_itens(quantidade, custo_unitario)')
            .eq('status', 'concluida')
            .gte('criado_em', new Date(inicio12 + '-01T00:00:00').toISOString())
            .lt('criado_em', new Date(fimExcl + '-01T00:00:00').toISOString()),
        ),
        buscarTudo(() =>
          supabase
            .from('despesas')
            .select('*')
            .gte('data', inicio12 + '-01')
            .lt('data', fimExcl + '-01')
            .order('data'),
        ),
        supabase.from('despesa_categorias').select('*').order('ordem').order('nome'),
        supabase.from('despesas_fixas').select('*').order('descricao'),
      ])
      if (cotacoesLista.error) throw cotacoesLista.error
      setVendas(vendasLista)
      setDespesas(despesasLista)
      setCategorias(cotacoesLista.data || [])
      setFixas(fixasLista.data || [])
    } catch (erro) {
      toasts.erro(mensagemErro(erro))
      setVendas([])
      setDespesas([])
    }
  }, [inicio12, fimExcl, toasts])
  useEffect(() => {
    carregar()
  }, [carregar])

  // ---- números por mês (12 meses terminando no mês escolhido)
  const meses = useMemo(() => {
    const porMes = {}
    for (let i = 0; i < 12; i++) {
      const chave = somaMes(inicio12, i)
      porMes[chave] = {
        chave,
        rotulo: rotuloMes(chave),
        rotuloLongo: nomeMes(chave),
        atual: chave === mes,
        vendas: 0,
        cmv: 0,
        despesas: 0,
        nVendas: 0,
      }
    }
    ;(vendas || []).forEach((venda) => {
      const chave = dataLocal(venda.criado_em)
      if (!porMes[chave]) return
      porMes[chave].vendas += Number(venda.total)
      porMes[chave].nVendas++
      venda.venda_itens.forEach((i) => {
        porMes[chave].cmv += Number(i.quantidade) * Number(i.custo_unitario)
      })
    })
    ;(despesas || []).forEach((d) => {
      const chave = d.data.slice(0, 7)
      if (porMes[chave]) porMes[chave].despesas += totalDespesa(d)
    })
    return Object.values(porMes).map((resumoMes) => ({
      ...resumoMes,
      lucroBruto: resumoMes.vendas - resumoMes.cmv,
      gastos: resumoMes.cmv + resumoMes.despesas,
      lucroLiquido: resumoMes.vendas - resumoMes.cmv - resumoMes.despesas,
    }))
  }, [vendas, despesas, inicio12, mes])

  const atual = meses[meses.length - 1]
  const anterior = meses[meses.length - 2]
  const despesasMes = (despesas || []).filter((d) => d.data.slice(0, 7) === mes)
  const aPagar = despesasMes.filter((d) => !d.pago).reduce((s, d) => s + Number(d.valor), 0)
  const jurosMes = despesasMes.reduce((s, d) => s + Number(d.juros || 0), 0)
  const margemBruta = atual && atual.vendas ? atual.lucroBruto / atual.vendas : NaN
  const pontoEquilibrio = atual && margemBruta > 0 ? atual.despesas / margemBruta : NaN
  const porCategoria = useMemo(() => {
    const totalPorCategoria = {}
    despesasMes.forEach((d) => {
      totalPorCategoria[d.categoria] = (totalPorCategoria[d.categoria] || 0) + totalDespesa(d)
    })
    return Object.entries(totalPorCategoria)
      .map(([nome, valor]) => ({ nome, valor }))
      .sort((a, b) => b.valor - a.valor)
  }, [despesasMes])
  const fixasFaltando = fixas.filter((f) => f.ativo && !despesasMes.some((d) => d.fixa_id === f.id))

  async function lancarFixas() {
    const { data, error } = await supabase.rpc('lancar_despesas_fixas', { p_mes: mes + '-01' })
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(
      data
        ? `${plural(data, 'despesa fixa lançada', 'despesas fixas lançadas')} em ${nomeMes(mes)}.`
        : 'As despesas fixas deste mês já estavam lançadas.',
    )
    carregar()
  }
  async function pagarHoje(despesa) {
    try {
      const banco = await pagarDespesaHoje(despesa)
      toasts.ok(
        `${despesa.descricao}: paga hoje${banco ? ` · saiu do ${banco}` : ' · em dinheiro (nenhum banco cadastrado)'}.`,
      )
      carregar()
    } catch (erro) {
      toasts.erro(mensagemErro(erro))
    }
  }
  async function desfazerPagamento(despesa) {
    if (
      !confirm(
        `Desfazer o pagamento de “${despesa.descricao}”? Volta para "a pagar"${despesa.pago_conta_bancaria_id ? ' e o valor volta para o saldo do banco' : ''}.`,
      )
    )
      return
    try {
      await desfazerPagamentoDespesa(despesa)
      toasts.ok('Pagamento desfeito.')
      carregar()
    } catch (erro) {
      toasts.erro(mensagemErro(erro))
    }
  }
  function exportar() {
    baixarArquivo(
      gerarCSV(meses, [
        { titulo: 'mes', valor: (x) => x.rotuloLongo },
        { titulo: 'vendas', valor: (x) => x.vendas.toFixed(2).replace('.', ',') },
        { titulo: 'custo das pecas', valor: (x) => x.cmv.toFixed(2).replace('.', ',') },
        { titulo: 'lucro bruto', valor: (x) => x.lucroBruto.toFixed(2).replace('.', ',') },
        { titulo: 'despesas', valor: (x) => x.despesas.toFixed(2).replace('.', ',') },
        { titulo: 'lucro liquido', valor: (x) => x.lucroLiquido.toFixed(2).replace('.', ',') },
      ]),
      `financeiro-${inicio12}-a-${mes}.csv`,
    )
  }

  const variacao = (valorAtual, valorAnterior) =>
    valorAnterior ? (valorAtual - valorAnterior) / Math.abs(valorAnterior) : null
  // Seta de variação em relação ao mês anterior (inverso: para despesas, cair é bom)
  const SetaVariacao = ({ valorAtual, valorAnterior, inverso }) => {
    const variacaoPct = variacao(valorAtual, valorAnterior)
    // não mostra % quando a comparação não faz sentido (lucro virou prejuízo, ou base muito pequena)
    if (
      variacaoPct === null ||
      !Number.isFinite(variacaoPct) ||
      Math.sign(valorAtual) !== Math.sign(valorAnterior) ||
      Math.abs(variacaoPct) > 5
    )
      return null
    const bom = inverso ? variacaoPct <= 0 : variacaoPct >= 0
    return (
      <small className={'variacao ' + (bom ? 'bom' : 'ruim')}>
        {variacaoPct >= 0 ? '▲' : '▼'} {Math.abs(variacaoPct * 100).toFixed(0)}% vs mês anterior
      </small>
    )
  }

  return (
    <section>
      <header className="topo-pagina">
        <div>
          <h1>Financeiro</h1>
          <p className="sub-titulo">Vendas, custos, despesas da loja e lucro de verdade</p>
        </div>
        <div className="botoes-topo seletor-mes">
          <button className="btn" onClick={() => setCalendario(true)}>
            Calendário de contas
          </button>
          <button className="btn primario" onClick={() => setRelatorio(true)}>
            Relatório PDF
          </button>
          <button className="btn" onClick={() => setMes(somaMes(mes, -1))} aria-label="Mês anterior">
            ‹
          </button>
          <strong>{nomeMes(mes)}</strong>
          <button className="btn" onClick={() => setMes(somaMes(mes, 1))} aria-label="Próximo mês">
            ›
          </button>
        </div>
      </header>

      <PosicaoContas toasts={toasts} irPara={irPara} versao={despesas} />

      {!vendas || !despesas ? (
        <p>Carregando…</p>
      ) : (
        <>
          <div className="cards">
            <div className="card">
              <small>Vendas</small>
              <strong>{moeda(atual.vendas)}</strong>
              <span>{plural(atual.nVendas, 'venda', 'vendas')}</span>
              <SetaVariacao valorAtual={atual.vendas} valorAnterior={anterior.vendas} />
            </div>
            <div className="card">
              <small>Lucro bruto</small>
              <strong>{moeda(atual.lucroBruto)}</strong>
              <span>
                vendas − custo das peças ({moeda(atual.cmv)}) · margem {pct(margemBruta)}
              </span>
            </div>
            <div className="card">
              <small>Despesas da loja</small>
              <strong>{moeda(atual.despesas)}</strong>
              <span>
                {aPagar > 0 ? `${moeda(aPagar)} ainda a pagar` : 'tudo pago'}
                {jurosMes > 0 && (
                  <>
                    {' '}
                    · <b className="txt-erro">{moeda(jurosMes)} de juros</b>
                  </>
                )}
              </span>
              <SetaVariacao valorAtual={atual.despesas} valorAnterior={anterior.despesas} inverso />
            </div>
            <div className={'card ' + (atual.lucroLiquido >= 0 ? 'alerta-ok' : 'alerta-ruim')}>
              <small>Lucro líquido</small>
              <strong>
                {atual.lucroLiquido < 0 ? '− ' : ''}
                {moeda(Math.abs(atual.lucroLiquido))}
              </strong>
              <span>
                {atual.lucroLiquido >= 0 ? 'sobrou' : 'prejuízo'} · margem{' '}
                {pct(atual.vendas ? atual.lucroLiquido / atual.vendas : NaN)}
              </span>
              <SetaVariacao valorAtual={atual.lucroLiquido} valorAnterior={anterior.lucroLiquido} />
            </div>
          </div>

          {Number.isFinite(pontoEquilibrio) && atual.despesas > 0 && (
            <p className="caixa-info">
              <b>Ponto de equilíbrio:</b> com a margem atual ({pct(margemBruta)}), a loja precisa vender
              <b> {moeda(pontoEquilibrio)}</b> no mês só para pagar as despesas.{' '}
              {atual.vendas >= pontoEquilibrio ? (
                <>
                  Neste mês já passou do ponto em <b>{moeda(atual.vendas - pontoEquilibrio)}</b>.
                </>
              ) : (
                <>
                  Faltam <b>{moeda(pontoEquilibrio - atual.vendas)}</b> em vendas.
                </>
              )}
            </p>
          )}

          <div className="duas-colunas">
            <div className="bloco">
              <h2>Vendas × gastos (12 meses)</h2>
              <p className="dica">Gastos = custo das peças vendidas + despesas da loja.</p>
              <BarrasAgrupadas
                dados={meses}
                series={[
                  { chave: 'vendas', nome: 'Vendas', cor: COR.vendas },
                  { chave: 'gastos', nome: 'Gastos', cor: COR.gastos },
                ]}
              />
            </div>
            <div className="bloco">
              <h2>Lucro líquido por mês</h2>
              <p className="dica">O que sobrou depois de pagar as peças e as despesas.</p>
              <BarrasComSinal dados={meses} chave="lucroLiquido" nome="Lucro líquido" />
            </div>
          </div>

          <div className="duas-colunas colunas-fin">
            <div className="bloco">
              <h2>Despesas de {MESES_LONGOS[Number(mes.slice(5)) - 1].toLowerCase()} por categoria</h2>
              <BarrasHorizontais itens={porCategoria} total={atual.despesas} />
            </div>
            <div className="bloco">
              <h2>Mês a mês</h2>
              <div className="tabela-rolagem">
                <table className="tabela compacta">
                  <thead>
                    <tr>
                      <th>Mês</th>
                      <th className="num">Vendas</th>
                      <th className="num">Custo peças</th>
                      <th className="num">Despesas</th>
                      <th className="num">Lucro</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...meses].reverse().map((resumoMes) => (
                      <tr key={resumoMes.chave} className={resumoMes.atual ? 'linha-atual' : ''}>
                        <td>{resumoMes.rotulo}</td>
                        <td className="num">{inteiro(resumoMes.vendas)}</td>
                        <td className="num">{inteiro(resumoMes.cmv)}</td>
                        <td className="num">{inteiro(resumoMes.despesas)}</td>
                        <td className={'num ' + (resumoMes.lucroLiquido < 0 ? 'txt-erro' : '')}>
                          <b>{inteiro(resumoMes.lucroLiquido)}</b>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button className="btn mini mt" onClick={exportar}>
                Exportar CSV
              </button>
            </div>
          </div>

          <div className="bloco">
            <div className="titulo-com-botoes">
              <h2>Despesas de {nomeMes(mes).toLowerCase()}</h2>
              <div className="botoes-topo">
                <button className="btn" onClick={() => setGerenciar('categorias')}>
                  Categorias
                </button>
                <button className="btn" onClick={() => setGerenciar('fixas')}>
                  Despesas fixas ({fixas.filter((f) => f.ativo).length})
                </button>
                {fixasFaltando.length > 0 && (
                  <button className="btn" onClick={lancarFixas}>
                    Lançar {plural(fixasFaltando.length, 'fixa', 'fixas')} do mês
                  </button>
                )}
                <button className="btn primario" onClick={() => setEditando('nova')}>
                  + Despesa
                </button>
              </div>
            </div>
            {despesasMes.length === 0 ? (
              <div className="vazio">
                Nenhuma despesa neste mês.{' '}
                {fixas.length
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
                    {despesasMes.map((despesa) => (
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
                          {Number(despesa.juros) > 0 && (
                            <small className="sub txt-erro">+ juros {moeda(despesa.juros)}</small>
                          )}
                        </td>
                        <td data-r="Pago" className="col-pagamento">
                          {despesa.pago ? (
                            <div className="pagamento-feito">
                              <span className="txt-ok-escuro">
                                pago{despesa.pago_em ? ' ' + dataCurta(despesa.pago_em) : ''}
                                <small className="sub">
                                  {despesa.pago_conta_bancaria_id
                                    ? nomeBanco(despesa.pago_conta_bancaria_id)
                                    : 'sem banco'}
                                </small>
                              </span>
                              <button className="btn mini" onClick={() => setPagando(despesa)}>
                                Alterar
                              </button>
                              <button
                                className="btn mini perigo"
                                onClick={() => desfazerPagamento(despesa)}
                                title="Desfazer pagamento"
                              >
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
                                onClick={() => pagarHoje(despesa)}
                                title={`Paga com a data de hoje, saindo do ${bancos[0]?.nome || 'banco padrão'}`}
                              >
                                Paguei hoje
                              </button>
                              <button
                                className="btn mini"
                                onClick={() => setPagando(despesa)}
                                title="Escolher banco, data e juros"
                              >
                                Pagar…
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="acoes">
                          <button className="btn mini" onClick={() => setEditando(despesa)}>
                            Editar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {editando && (
        <DespesaForm
          despesa={editando === 'nova' ? null : editando}
          mes={mes}
          categorias={categorias}
          toasts={toasts}
          aoFechar={() => setEditando(null)}
          aoSalvar={() => {
            setEditando(null)
            carregar()
          }}
        />
      )}
      {gerenciar === 'fixas' && (
        <DespesasFixas
          fixas={fixas}
          categorias={categorias}
          toasts={toasts}
          aoFechar={() => setGerenciar(null)}
          recarregar={carregar}
        />
      )}
      {relatorio && <RelatorioPDF toasts={toasts} mes={mes} aoFechar={() => setRelatorio(false)} />}
      {calendario && <CalendarioContas toasts={toasts} aoFechar={() => setCalendario(false)} />}
      {pagando && (
        <PagarDespesa
          despesa={pagando}
          toasts={toasts}
          aoFechar={() => setPagando(null)}
          aoSalvar={() => {
            setPagando(null)
            carregar()
          }}
        />
      )}
      {gerenciar === 'categorias' && (
        <Categorias categorias={categorias} toasts={toasts} aoFechar={() => setGerenciar(null)} recarregar={carregar} />
      )}
    </section>
  )
}
