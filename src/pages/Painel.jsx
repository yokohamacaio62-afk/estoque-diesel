/*
 * Painel.jsx
 * ==========
 * Tela inicial: resumo financeiro e contas a receber/pagar (admin), cartões do estoque, peças para repor
 * e últimas movimentações.
 */
import { useEffect, useMemo, useState } from 'react'
import { supabase, mensagemErro } from '../lib/supabase.js'
import ResumoFinanceiro from '../components/ResumoFinanceiro.jsx'
import PosicaoContas from '../components/PosicaoContas.jsx'
import { estoqueBaixo, NOME_TIPO } from '../lib/regras.js'
import { moeda, qtd, plural } from '../lib/formatos.js'
import { quando } from '../lib/datas.js'

export default function Painel({ admin, produtos, abrirMov, toasts, versaoMov, irPara }) {
  const [ultimas, setUltimas] = useState(null)
  const [hoje, setHoje] = useState({ entradas: 0, saidas: 0 })
  const [vendasHoje, setVendasHoje] = useState({ n: 0, total: 0 })

  useEffect(() => {
    supabase
      .from('movimentacoes')
      .select('*, produtos(codigo, descricao, unidade), perfis(nome)')
      .order('criado_em', { ascending: false })
      .limit(12)
      .then(({ data, error }) => {
        if (error) toasts.erro(mensagemErro(error))
        setUltimas(data || [])
      })
    const inicio = new Date()
    inicio.setHours(0, 0, 0, 0)
    supabase
      .from('movimentacoes')
      .select('tipo')
      .gte('criado_em', inicio.toISOString())
      .in('tipo', ['entrada', 'saida'])
      .then(({ data }) => {
        const movimentosHoje = data || []
        setHoje({
          entradas: movimentosHoje.filter((m) => m.tipo === 'entrada').length,
          saidas: movimentosHoje.filter((m) => m.tipo === 'saida').length,
        })
      })
    supabase
      .from('vendas')
      .select('total')
      .eq('status', 'concluida')
      .gte('criado_em', inicio.toISOString())
      .then(({ data }) => {
        const ultimos = data || []
        setVendasHoje({ n: ultimos.length, total: ultimos.reduce((s, v) => s + Number(v.total), 0) })
      })
  }, [toasts, versaoMov])

  const numeros = useMemo(() => {
    const ativos = produtos.filter((p) => p.ativo)
    const baixos = ativos.filter(estoqueBaixo).sort((a, b) => Number(a.estoque) - Number(b.estoque))
    return {
      pecas: ativos.length,
      zerados: ativos.filter((p) => Number(p.estoque) === 0).length,
      baixos,
      valorCusto: ativos.reduce((s, p) => s + Number(p.estoque) * Number(p.custo), 0),
      valorVenda: ativos.reduce((s, p) => s + Number(p.estoque) * Number(p.preco_venda), 0),
    }
  }, [produtos])

  return (
    <section>
      <header className="topo-pagina">
        <div>
          <h1>Painel</h1>
          <p className="sub-titulo">
            {new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
        </div>
      </header>

      {admin && <ResumoFinanceiro toasts={toasts} irPara={irPara} versaoMov={versaoMov} />}
      {admin && <PosicaoContas toasts={toasts} irPara={irPara} versao={versaoMov} />}

      <div className="cards">
        <div className="card">
          <small>Peças cadastradas</small>
          <strong>{qtd(numeros.pecas)}</strong>
          <span>{numeros.zerados} sem estoque</span>
        </div>
        <button className={'card clicavel' + (numeros.baixos.length ? ' alerta' : '')} onClick={() => irPara('pecas')}>
          <small>Abaixo do mínimo</small>
          <strong>{numeros.baixos.length}</strong>
          <span>precisam de reposição</span>
        </button>
        {admin && (
          <div className="card">
            <small>Valor em estoque (custo)</small>
            <strong>{moeda(numeros.valorCusto)}</strong>
            <span>venda: {moeda(numeros.valorVenda)}</span>
          </div>
        )}
        <button className="card clicavel destaque" onClick={() => irPara('balcao')}>
          <small>Vendas hoje</small>
          <strong>{moeda(vendasHoje.total)}</strong>
          <span>{plural(vendasHoje.n, 'venda', 'vendas')} · abrir balcão →</span>
        </button>
        <div className="card">
          <small>Movimentos hoje</small>
          <strong>{hoje.entradas + hoje.saidas}</strong>
          <span>
            {plural(hoje.entradas, 'entrada', 'entradas')} · {plural(hoje.saidas, 'saída', 'saídas')}
          </span>
        </div>
      </div>

      <div className="duas-colunas">
        <div className="bloco">
          <h2>Repor estoque</h2>
          {numeros.baixos.length === 0 ? (
            <p className="vazio">Tudo acima do mínimo. 👍</p>
          ) : (
            <ul className="lista">
              {numeros.baixos.slice(0, 15).map((produto) => (
                <li key={produto.id}>
                  <div>
                    <span className="codigo">{produto.codigo}</span> {produto.descricao}
                    <small className="sub">{produto.aplicacao}</small>
                  </div>
                  <span className={'saldo ' + (Number(produto.estoque) === 0 ? 'zerado' : 'baixo')}>
                    {qtd(produto.estoque)}/{qtd(produto.estoque_minimo)}
                  </span>
                  <button className="btn mini entrada" onClick={() => abrirMov(produto, 'entrada')}>
                    + Entrada
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bloco">
          <h2>Últimas movimentações</h2>
          {!ultimas ? (
            <p>Carregando…</p>
          ) : ultimas.length === 0 ? (
            <p className="vazio">Nenhuma movimentação ainda.</p>
          ) : (
            <ul className="lista">
              {ultimas.map((movimento) => (
                <li key={movimento.id}>
                  <span className={'tag ' + movimento.tipo}>{NOME_TIPO[movimento.tipo]}</span>
                  <div>
                    <span className="codigo">{movimento.produtos?.codigo}</span> {movimento.produtos?.descricao}
                    <small className="sub">
                      {quando(movimento.criado_em)} · {movimento.perfis?.nome || '—'}
                      {movimento.cliente_fornecedor ? ' · ' + movimento.cliente_fornecedor : ''}
                    </small>
                  </div>
                  <b className="mono">
                    {movimento.tipo === 'saida' ? '−' : movimento.tipo === 'entrada' ? '+' : '='}
                    {qtd(movimento.quantidade)}
                  </b>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
}
