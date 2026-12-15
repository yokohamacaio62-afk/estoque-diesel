/*
 * Pedidos.jsx
 * ===========
 * PEDIDOS DE COMPRA (só admin): lista (com o marcador embaixo do fornecedor: Urgente em vermelho,
 * Aguardando complemento em azul, Produtos em falta em amarelo), filtros e "Gerar do estoque baixo" (um pedido por
 * fornecedor PREFERENCIAL das peças abaixo do mínimo).
 * - PedidoForm.jsx: montar o pedido.  - DetalhePedido.jsx: enviar, imprimir, receber e pagar.
 * - comum.js: situações, consulta, sugestaoQtd() e o texto do pedido.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase, buscarTudo, mensagemErro } from '../../lib/supabase.js'
import { moeda, quando, estoqueBaixo, plural, diaMes } from '../../lib/util.js'
import { STATUS, MARCADORES, SELECT_PEDIDO, sugestaoQtd, textoMarcador } from './comum.js'
import { valorPedido, boletosAbertos } from '../../lib/contas.js'

// "a pagar" ou, com boletos, "2 boletos a pagar · próximo 04/01"
function textoAPagar(p) {
  const abertos = boletosAbertos(p).sort((a, b) => (a.vencimento < b.vencimento ? -1 : 1))
  if (!(p.pedido_parcelas || []).length) return 'a pagar'
  return `${abertos.length} ${abertos.length === 1 ? 'boleto' : 'boletos'} a pagar · próximo ${diaMes(abertos[0]?.vencimento)}`
}
import { PedidoForm } from './PedidoForm.jsx'
import { DetalhePedido } from './DetalhePedido.jsx'

export default function Pedidos({ produtos, carregarProdutos, toasts }) {
  const [pedidos, setPedidos] = useState(null)
  const [fornecedores, setFornecedores] = useState([])
  const [vinculos, setVinculos] = useState([])
  const [status, setStatus] = useState('pendentes')
  const [editando, setEditando] = useState(null) // pedido | 'novo'
  const [aberto, setAberto] = useState(null)
  const [gerando, setGerando] = useState(false)

  const carregar = useCallback(async () => {
    try {
      const [p, f, v] = await Promise.all([
        buscarTudo(() => supabase.from('pedidos_compra').select(SELECT_PEDIDO).order('criado_em', { ascending: false })),
        buscarTudo(() => supabase.from('fornecedores').select('*').eq('ativo', true).order('nome')),
        buscarTudo(() => supabase.from('produto_fornecedores').select('*')),
      ])
      setPedidos(p); setFornecedores(f); setVinculos(v)
    } catch (e) { toasts.erro(mensagemErro(e)); setPedidos([]) }
  }, [toasts])
  useEffect(() => { carregar() }, [carregar])

  // peças que já estão em pedido aberto/enviado (para não pedir duas vezes)
  const jaPedidas = useMemo(() => {
    const m = {}
    ;(pedidos || []).filter((p) => p.status === 'aberto' || p.status === 'enviado')
      .forEach((p) => p.pedido_itens.forEach((i) => { m[i.produto_id] = p.id }))
    return m
  }, [pedidos])

  const baixos = produtos.filter((p) => p.ativo && estoqueBaixo(p))
  const baixosSemPedido = baixos.filter((p) => !jaPedidas[p.id])

  // Cria um pedido para cada fornecedor preferencial das peças com estoque baixo.
  async function gerarAutomatico() {
    const porForn = {}
    const semForn = []
    baixosSemPedido.forEach((p) => {
      const vs = vinculos.filter((v) => v.produto_id === p.id)
      const v = vs.find((x) => x.preferencial) || vs[0]
      if (!v) return semForn.push(p)
      ;(porForn[v.fornecedor_id] ||= []).push({ p, custo: v.custo ?? p.custo })
    })
    const ids = Object.keys(porForn)
    if (!ids.length) {
      return toasts.erro(semForn.length
        ? `As ${semForn.length} peças com estoque baixo não têm fornecedor ligado. Ligue em Peças › Editar › Fornecedores, ou faça o pedido manual.`
        : 'Nenhuma peça com estoque baixo fora de pedido.')
    }
    if (!confirm(`Criar ${plural(ids.length, 'pedido', 'pedidos')} (rascunho) com ${plural(baixosSemPedido.length - semForn.length, 'peça', 'peças')}?` +
      (semForn.length ? `\n\n${semForn.length} peças ficam de fora por não terem fornecedor ligado.` : ''))) return
    setGerando(true)
    try {
      for (const fid of ids) {
        const { data: ped, error } = await supabase.from('pedidos_compra').insert({ fornecedor_id: Number(fid) }).select('id').single()
        if (error) throw error
        const r = await supabase.from('pedido_itens').insert(porForn[fid].map(({ p, custo }) => ({
          pedido_id: ped.id, produto_id: p.id, quantidade: sugestaoQtd(p), custo_unitario: custo,
        })))
        if (r.error) throw r.error
      }
      toasts.ok(`${plural(ids.length, 'pedido criado', 'pedidos criados')} como rascunho. Confira e envie.`)
    } catch (e) { toasts.erro(mensagemErro(e)) }
    setGerando(false)
    carregar()
  }

  const lista = (pedidos || []).filter((p) =>
    status === 'todos' ? true : status === 'pendentes' ? (p.status === 'aberto' || p.status === 'enviado') : p.status === status)

  return (
    <section>
      <header className="topo-pagina">
        <div><h1>Pedidos de compra</h1><p className="sub-titulo">Reposição de estoque com os fornecedores</p></div>
        <div className="botoes-topo">
          <button className="btn" disabled={gerando || !baixosSemPedido.length} onClick={gerarAutomatico}>
            {gerando ? 'Gerando…' : `Gerar do estoque baixo (${baixosSemPedido.length})`}
          </button>
          <button className="btn primario" onClick={() => setEditando('novo')}>+ Novo pedido</button>
        </div>
      </header>

      <div className="filtros">
        <div className="abas">
          {[['pendentes', 'Pendentes'], ['recebido', 'Recebidos'], ['cancelado', 'Cancelados'], ['todos', 'Todos']].map(([k, n]) => (
            <button key={k} className={'aba' + (status === k ? ' ativa' : '')} onClick={() => setStatus(k)}>{n}</button>
          ))}
        </div>
      </div>

      {!pedidos ? <p>Carregando…</p> : lista.length === 0 ? (
        <div className="vazio">Nenhum pedido aqui. Use <b>Gerar do estoque baixo</b> ou <b>+ Novo pedido</b>.</div>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead><tr><th>Nº</th><th>Fornecedor</th><th>Itens</th><th className="num">Valor</th><th>Situação</th><th>Criado</th><th></th></tr></thead>
            <tbody>
              {lista.map((p) => {
                const valor = valorPedido(p)
                return (
                  <tr key={p.id} className={p.status === 'cancelado' ? 'inativo' : ''}>
                    <td data-r="Nº" className="mono">#{p.id}</td>
                    <td data-r="Fornecedor"><strong>{p.fornecedores?.nome || '—'}</strong>
                      {p.marcador && MARCADORES[p.marcador] && <span className={'marcador sub-linha ' + MARCADORES[p.marcador].classe}>{textoMarcador(p)}</span>}</td>
                    <td data-r="Itens">{plural(p.pedido_itens.length, 'peça', 'peças')}</td>
                    <td data-r="Valor" className="num">{moeda(valor)}</td>
                    <td data-r="Situação"><span className={'tag pedido-' + p.status}>{STATUS[p.status]}</span>
                      {p.status !== 'cancelado' && (p.pago_em
                        ? <small className="sub">pago · {p.banco_pago?.nome || 'em boletos'}</small>
                        : <small className="sub txt-erro">{textoAPagar(p)}</small>)}</td>
                    <td data-r="Criado">{quando(p.criado_em)}</td>
                    <td className="acoes"><button className="btn mini" onClick={() => setAberto(p)}>Abrir</button></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {editando && (
        <PedidoForm pedido={editando === 'novo' ? null : editando} produtos={produtos} fornecedores={fornecedores}
          vinculos={vinculos} jaPedidas={jaPedidas} toasts={toasts}
          aoFechar={() => setEditando(null)} aoSalvar={() => { setEditando(null); setAberto(null); carregar() }} />
      )}
      {aberto && !editando && (
        <DetalhePedido pedido={pedidos.find((p) => p.id === aberto.id) || aberto} toasts={toasts}
          aoFechar={() => setAberto(null)} aoEditar={() => setEditando(aberto)}
          aoMudar={async (recebeu) => { await carregar(); if (recebeu) carregarProdutos() }} />
      )}
    </section>
  )
}
