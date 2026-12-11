/*
 * ListaVendas.jsx
 * ===============
 * VENDAS REALIZADAS (aba do Balcão): filtros por período, forma de pagamento e texto;
 * abre o detalhe (components/DetalheVenda.jsx) para reimprimir ou cancelar.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase, buscarTudo, mensagemErro } from '../../lib/supabase.js'
import { moeda, qtd, quando, normalizar, FORMAS_PAGAMENTO, hojeISO, diasAtrasISO, periodoISO, gerarCSV, baixarArquivo, nomePagamento } from '../../lib/util.js'
import { useConexao, estaOnline } from '../../lib/offline.js'
import { SELECT_VENDA, DetalheVenda } from '../../components/DetalheVenda.jsx'

export function ListaVendas({ admin, toasts, carregarProdutos }) {
  const [de, setDe] = useState(() => diasAtrasISO(7))
  const [ate, setAte] = useState(hojeISO)
  const [status, setStatus] = useState('')
  const [busca, setBusca] = useState('')
  const [vendas, setVendas] = useState(null)
  const [detalhe, setDetalhe] = useState(null)
  const { online } = useConexao()

  const carregar = useCallback(async () => {
    if (!estaOnline()) { setVendas([]); return }   // sem internet: a lista vem do servidor
    setVendas(null)
    const [ini, fim] = periodoISO(de, ate)
    try {
      const d = await buscarTudo(() => {
        let q = supabase.from('vendas').select(SELECT_VENDA)
          .gte('criado_em', ini).lt('criado_em', fim).order('criado_em', { ascending: false })
        if (status) q = q.eq('status', status)
        return q
      })
      setVendas(d)
    } catch (e) { toasts.erro(mensagemErro(e)); setVendas([]) }
  }, [de, ate, status, toasts])
  useEffect(() => { carregar() }, [carregar, online])

  const filtradas = useMemo(() => {
    if (!vendas) return []
    const t = normalizar(busca).trim()
    if (!t) return vendas
    return vendas.filter((v) => normalizar([
      '#' + v.id, v.clientes?.nome, v.veiculos?.placa, v.veiculos?.modelo, v.vendedor?.nome,
      ...(v.venda_itens || []).map((i) => i.produtos?.codigo + ' ' + i.produtos?.descricao),
    ].join(' ')).includes(t))
  }, [vendas, busca])

  const concluidas = filtradas.filter((v) => v.status === 'concluida')
  const soma = concluidas.reduce((s, v) => s + Number(v.total), 0)
  // total por forma de pagamento; o Pix aparece separado por banco ("Pix · Bradesco")
  const porForma = concluidas.reduce((m, v) => ({ ...m, [nomePagamento(v)]: (m[nomePagamento(v)] || 0) + Number(v.total) }), {})

  function exportar() {
    const cols = [
      { titulo: 'venda', valor: (v) => v.id },
      { titulo: 'data', valor: (v) => quando(v.criado_em) },
      { titulo: 'status', valor: (v) => v.status },
      { titulo: 'cliente', valor: (v) => v.clientes?.nome },
      { titulo: 'placa', valor: (v) => v.veiculos?.placa },
      { titulo: 'pagamento', valor: (v) => FORMAS_PAGAMENTO[v.forma_pagamento] },
      { titulo: 'banco', valor: (v) => v.banco?.nome },
      { titulo: 'subtotal', valor: (v) => String(v.subtotal).replace('.', ',') },
      { titulo: 'desconto', valor: (v) => String(v.desconto).replace('.', ',') },
      { titulo: 'total', valor: (v) => String(v.total).replace('.', ',') },
      { titulo: 'vendedor', valor: (v) => v.vendedor?.nome },
    ]
    baixarArquivo(gerarCSV(filtradas, cols), `vendas-${de}-a-${ate}.csv`)
  }

  if (!online) {
    return <p className="vazio">Sem internet: a lista de vendas vem do servidor. As vendas feitas agora estão guardadas neste
      computador — veja em <b>Pendências</b> (no menu, embaixo) — e aparecem aqui quando a internet voltar.</p>
  }
  return (
    <>
      <div className="cards compactos">
        <div className="card"><small>Vendas</small><strong>{concluidas.length}</strong><span>{filtradas.length - concluidas.length} canceladas</span></div>
        <div className="card"><small>Total vendido</small><strong>{moeda(soma)}</strong>
          <span>{Object.entries(porForma).map(([k, v]) => `${k} ${moeda(v)}`).join(' · ') || '—'}</span></div>
        <div className="card"><small>Ticket médio</small><strong>{moeda(concluidas.length ? soma / concluidas.length : 0)}</strong><span>por venda</span></div>
      </div>

      <div className="filtros">
        <label className="campo-data">De <input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
        <label className="campo-data">Até <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Todas</option>
          <option value="concluida">Concluídas</option>
          <option value="cancelada">Canceladas</option>
        </select>
        <input className="busca" type="search" placeholder="Nº da venda, cliente, placa, peça, vendedor…"
          value={busca} onChange={(e) => setBusca(e.target.value)} />
        <button className="btn" onClick={exportar} disabled={!filtradas.length}>Exportar CSV</button>
      </div>

      {!vendas ? <p>Carregando…</p> : filtradas.length === 0 ? <div className="vazio">Nenhuma venda nesse período.</div> : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead>
              <tr><th>Nº</th><th>Data</th><th>Cliente / veículo</th><th>Itens</th><th>Pagamento</th><th className="num">Total</th><th>Vendedor</th><th></th></tr>
            </thead>
            <tbody>
              {filtradas.map((v) => (
                <tr key={v.id} className={v.status === 'cancelada' ? 'inativo' : ''}>
                  <td data-r="Nº" className="mono">#{v.id}</td>
                  <td data-r="Data">{quando(v.criado_em)}</td>
                  <td data-r="Cliente">
                    {v.clientes?.nome || <span className="txt-sub">balcão</span>}
                    {v.veiculos && <small className="sub"><span className="placa">{v.veiculos.placa}</span> {v.veiculos.modelo}</small>}
                  </td>
                  <td data-r="Itens">
                    {(v.venda_itens || []).slice(0, 2).map((i) => (
                      <small key={i.id} className="sub">{qtd(i.quantidade)}× {i.produtos?.descricao}</small>
                    ))}
                    {(v.venda_itens || []).length > 2 && <small className="sub">+ {v.venda_itens.length - 2}…</small>}
                  </td>
                  <td data-r="Pagamento">{nomePagamento(v)}</td>
                  <td data-r="Total" className="num">
                    <b>{moeda(v.total)}</b>
                    {v.status === 'cancelada' && <small className="sub txt-erro">CANCELADA</small>}
                  </td>
                  <td data-r="Vendedor">{v.vendedor?.nome || '—'}</td>
                  <td className="acoes"><button className="btn mini" onClick={() => setDetalhe(v)}>Ver</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {detalhe && (
        <DetalheVenda venda={detalhe} admin={admin} toasts={toasts}
          aoFechar={() => setDetalhe(null)}
          aoCancelar={async () => { setDetalhe(null); await carregar(); carregarProdutos() }} />
      )}
    </>
  )
}
