/*
 * PedidoForm.jsx
 * ==============
 * FORMULÁRIO DO PEDIDO DE COMPRA: escolhe o fornecedor e as peças; mostra quanto cada peça
 * vendeu nos últimos 30/60/90 dias (useVendasRecentes) para ajudar na quantidade.
 */
import { useEffect, useMemo, useState } from 'react'
import { supabase, buscarTudo, mensagemErro } from '../../lib/supabase.js'
import Modal from '../../components/Modal.jsx'
import BuscaPeca from '../../components/BuscaPeca.jsx'
import { moeda, qtd, lerNumero, estoqueBaixo, plural } from '../../lib/util.js'
import { sugestaoQtd } from './comum.js'

// Quanto foi vendido de cada peça nos últimos 30, 60 e 90 dias (só vendas concluídas).
// Os períodos são acumulados: "60 dias" inclui os últimos 30.
function useVendasRecentes(toasts) {
  const [vendidas, setVendidas] = useState(null)
  useEffect(() => {
    let ativo = true
    const agora = Date.now()
    const desde = (d) => new Date(agora - d * 864e5).toISOString()
    buscarTudo(() => supabase.from('venda_itens')
      .select('produto_id, quantidade, vendas!inner(criado_em, status)')
      .eq('vendas.status', 'concluida')
      .gte('vendas.criado_em', desde(90)))
      .then((linhas) => {
        if (!ativo) return
        const lim30 = agora - 30 * 864e5, lim60 = agora - 60 * 864e5
        const m = {}
        for (const l of linhas) {
          const x = (m[l.produto_id] ||= { d30: 0, d60: 0, d90: 0 })
          const q = Number(l.quantidade) || 0
          const quando = Date.parse(l.vendas?.criado_em || '') || 0
          x.d90 += q
          if (quando >= lim60) x.d60 += q
          if (quando >= lim30) x.d30 += q
        }
        setVendidas(m)
      })
      .catch((e) => { if (ativo) { toasts.erro(mensagemErro(e)); setVendidas({}) } })
    return () => { ativo = false }
  }, [toasts])
  return vendidas
}

export function PedidoForm({ pedido, produtos, fornecedores, vinculos, jaPedidas, toasts, aoFechar, aoSalvar }) {
  const [fornecedorId, setFornecedorId] = useState(pedido?.fornecedor_id ? String(pedido.fornecedor_id) : '')
  const [obs, setObs] = useState(pedido?.observacao || '')
  const [itens, setItens] = useState(() => (pedido?.pedido_itens || []).map((i) => ({
    produto: produtos.find((p) => p.id === i.produto_id) || { id: i.produto_id, ...i.produtos },
    quantidade: String(i.quantidade).replace('.', ','), custo: i.custo_unitario != null ? String(i.custo_unitario).replace('.', ',') : '',
  })))
  const [salvando, setSalvando] = useState(false)
  const vendidas = useVendasRecentes(toasts) // { produto_id: { d30, d60, d90 } } — quanto saiu de cada peça

  const vincDoForn = useMemo(() => vinculos.filter((v) => String(v.fornecedor_id) === fornecedorId), [vinculos, fornecedorId])
  const custoPadrao = (p) => {
    const v = vincDoForn.find((x) => x.produto_id === p.id)
    return String(v?.custo ?? p.custo ?? '').replace('.', ',')
  }

  function adicionar(p, q) {
    setItens((l) => l.some((x) => x.produto.id === p.id) ? l
      : [...l, { produto: p, quantidade: String(q ?? sugestaoQtd(p)), custo: custoPadrao(p) }])
  }
  function sugerir() {
    const doForn = new Set(vincDoForn.map((v) => v.produto_id))
    const cand = produtos.filter((p) => p.ativo && estoqueBaixo(p) && !jaPedidas[p.id] && (!fornecedorId || !doForn.size || doForn.has(p.id)))
    if (!cand.length) return toasts.erro('Nenhuma peça com estoque baixo para sugerir' + (fornecedorId && doForn.size ? ' deste fornecedor.' : '.'))
    cand.forEach((p) => adicionar(p))
    toasts.ok(`${plural(cand.length, 'peça sugerida', 'peças sugeridas')}.`)
  }
  const alterar = (id, k, v) => setItens((l) => l.map((x) => (x.produto.id === id ? { ...x, [k]: v } : x)))
  const total = itens.reduce((s, i) => s + (lerNumero(i.quantidade) || 0) * (lerNumero(i.custo) || 0), 0)

  async function salvar() {
    if (!fornecedorId) return toasts.erro('Escolha o fornecedor.')
    if (!itens.length) return toasts.erro('Adicione ao menos uma peça.')
    const linhas = itens.map((i) => ({ produto_id: i.produto.id, quantidade: lerNumero(i.quantidade), custo_unitario: i.custo.trim() ? lerNumero(i.custo) : null }))
    if (linhas.some((l) => !(l.quantidade > 0) || (l.custo_unitario !== null && !(l.custo_unitario >= 0)))) return toasts.erro('Confira quantidades e custos.')
    setSalvando(true)
    try {
      let id = pedido?.id
      if (id) {
        const r = await supabase.from('pedidos_compra').update({ fornecedor_id: Number(fornecedorId), observacao: obs.trim() || null }).eq('id', id)
        if (r.error) throw r.error
        const d = await supabase.from('pedido_itens').delete().eq('pedido_id', id)
        if (d.error) throw d.error
      } else {
        const r = await supabase.from('pedidos_compra').insert({ fornecedor_id: Number(fornecedorId), observacao: obs.trim() || null }).select('id').single()
        if (r.error) throw r.error
        id = r.data.id
      }
      const ins = await supabase.from('pedido_itens').insert(linhas.map((l) => ({ ...l, pedido_id: id })))
      if (ins.error) throw ins.error
      toasts.ok(`Pedido #${id} salvo.`)
      aoSalvar()
    } catch (e) { toasts.erro(mensagemErro(e)); setSalvando(false) }
  }

  return (
    <Modal titulo={pedido ? `Editar pedido #${pedido.id}` : 'Novo pedido de compra'} aoFechar={aoFechar} largo>
      <div className="form">
        <div className="linha-form">
          <label>Fornecedor *
            <select value={fornecedorId} onChange={(e) => setFornecedorId(e.target.value)}>
              <option value="">Escolha…</option>
              {fornecedores.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
            </select>
          </label>
          <label>Observação<input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="condição de pagamento, frete…" /></label>
        </div>
        {!fornecedores.length && <p className="txt-erro pequeno">Cadastre um fornecedor primeiro (menu Fornecedores).</p>}
        <div className="linha-busca">
          <BuscaPeca produtos={produtos} aoEscolher={(p) => adicionar(p)} mostrarPreco={false} placeholder="Adicionar peça ao pedido…" />
          <button type="button" className="btn" onClick={sugerir}>Sugerir estoque baixo</button>
        </div>
        {itens.length > 0 && (
          <div className="tabela-rolagem">
            <table className="tabela compacta">
              <thead><tr><th>Peça</th><th className="num">Estoque / mín.</th><th className="num" title="Quantidade vendida (vendas concluídas)">Vendeu 30 dias</th><th className="num">60 dias</th><th className="num">90 dias</th><th className="num">Qtd</th><th className="num">Custo un.</th><th></th></tr></thead>
              <tbody>
                {itens.map((i) => (
                  <tr key={i.produto.id}>
                    <td><span className="codigo">{i.produto.codigo}</span> {i.produto.descricao}
                      {jaPedidas[i.produto.id] && jaPedidas[i.produto.id] !== pedido?.id && <small className="sub txt-erro">já está no pedido #{jaPedidas[i.produto.id]}</small>}
                    </td>
                    <td className="num">{qtd(i.produto.estoque)} / {qtd(i.produto.estoque_minimo)}</td>
                    {[30, 60, 90].map((d) => (
                      <td key={d} data-r={`Vendeu ${d} dias`} className="num vendas-periodo"
                        title={d === 90 && vendidas ? `média de ${qtd((vendidas[i.produto.id]?.d90 || 0) / 3)} por mês` : undefined}>
                        {vendidas ? <b>{qtd(vendidas[i.produto.id]?.['d' + d] || 0)}</b> : '…'}
                      </td>
                    ))}
                    <td className="num"><input className="inline num-input" inputMode="decimal" value={i.quantidade} onChange={(e) => alterar(i.produto.id, 'quantidade', e.target.value)} /></td>
                    <td className="num"><input className="inline num-input" inputMode="decimal" value={i.custo} placeholder="—" onChange={(e) => alterar(i.produto.id, 'custo', e.target.value)} /></td>
                    <td className="acoes"><button className="btn mini perigo" onClick={() => setItens((l) => l.filter((x) => x.produto.id !== i.produto.id))}>✕</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="acoes-form">
          <span className="dica">{plural(itens.length, 'peça', 'peças')} · total estimado <b>{moeda(total)}</b></span>
          <span className="espaco" />
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button type="button" className="btn primario" disabled={salvando} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar pedido'}</button>
        </div>
      </div>
    </Modal>
  )
}
