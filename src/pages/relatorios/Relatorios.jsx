/*
 * Relatorios.jsx
 * ==============
 * RELATÓRIOS (só admin): faturamento, custo das peças, lucro bruto, vendas por dia,
 * formas de pagamento, vendedores, mais vendidas e PEÇAS PARADAS (com estoque e sem saída há X dias).
 * Conta só as vendas feitas pelo Balcão (tabela vendas). Para despesas e lucro líquido, veja Financeiro.
 * Partes: contas.js (as contas, com testes), AbaResumo, AbaMaisVendidas e AbaPecasParadas (uma por aba).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useCarregar } from '../../lib/carregar.js'
import { mensagemErro } from '../../lib/supabase.js'

import { quando, hojeISO, diasAtrasISO, periodoISO } from '../../lib/datas.js'
import { gerarCSV, baixarArquivo } from '../../lib/arquivos.js'

import { baixarRelatorio } from '../../components/RelatorioPDF.jsx'
import { saidasDesde } from '../../lib/api/movimentacoes.js'
import { vendasParaRelatorio } from '../../lib/api/vendas.js'
import FiltroDatas from '../../components/ui/FiltroDatas.jsx'
import { resumoDasVendas, pecasParadas } from './contas.js'
import AbaResumo from './AbaResumo.jsx'
import AbaMaisVendidas from './AbaMaisVendidas.jsx'
import AbaPecasParadas from './AbaPecasParadas.jsx'

const ATALHOS = [
  ['Hoje', 0],
  ['7 dias', 6],
  ['30 dias', 29],
  ['90 dias', 89],
  ['12 meses', 364],
]

export default function Relatorios({ produtos, toasts }) {
  const [de, setDe] = useState(() => diasAtrasISO(29))
  const [ate, setAte] = useState(hojeISO)
  const [gerandoPDF, setGerandoPDF] = useState(false)
  const [aba, setAba] = useState('resumo')
  const [diasParado, setDiasParado] = useState(90)
  const [ultimasSaidas, setUltimasSaidas] = useState(null)

  const carregarVendas = useCallback(() => vendasParaRelatorio(...periodoISO(de, ate)), [de, ate])
  const vendas = useCarregar(carregarVendas, toasts) // null enquanto carrega

  // Para "peças paradas": última saída (venda ou baixa) de cada peça nos últimos 2 anos.
  useEffect(() => {
    if (aba !== 'paradas' || ultimasSaidas) return
    saidasDesde(new Date(Date.now() - 730 * 864e5).toISOString())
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

  const resumo = useMemo(() => (vendas ? resumoDasVendas(vendas, porId) : null), [vendas, porId])

  const paradas = useMemo(
    () => (ultimasSaidas ? pecasParadas(produtos, ultimasSaidas, diasParado) : []),
    [ultimasSaidas, produtos, diasParado],
  )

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
            <FiltroDatas de={de} ate={ate} aoMudarDe={setDe} aoMudarAte={setAte} />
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

      {aba === 'resumo' && <AbaResumo resumo={resumo} />}

      {aba === 'mais' && <AbaMaisVendidas resumo={resumo} />}

      {aba === 'paradas' && <AbaPecasParadas ultimasSaidas={ultimasSaidas} paradas={paradas} diasParado={diasParado} />}
    </section>
  )
}
