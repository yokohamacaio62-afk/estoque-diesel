/*
 * Pedidos.jsx
 * ===========
 * PEDIDOS DE COMPRA (só admin).
 * - "Gerar do estoque baixo": cria um pedido por fornecedor PREFERENCIAL das peças abaixo do mínimo.
 * - sugestaoQtd(): quantidade sugerida = 2 × mínimo − estoque (mínimo 1). Mude a regra aqui.
 * - Enviar por WhatsApp / imprimir / copiar texto (textoPedido()).
 * - Receber mercadoria: função do banco receber_pedido() dá entrada no estoque e atualiza o custo.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase, buscarTudo, mensagemErro } from '../supabase.js'
import Modal from '../components/Modal.jsx'
import BuscaPeca from '../components/BuscaPeca.jsx'
import { linkWhatsApp } from './Fornecedores.jsx'
import { LOJA } from '../config.js'
import { moeda, qtd, quando, lerNumero, estoqueBaixo, escHTML, imprimirHTML, plural, hojeISO, dataCurta } from '../util.js'
import { useBancos, carregarSaldos } from './Bancos.jsx'

const STATUS = { aberto: 'Rascunho', enviado: 'Enviado', recebido: 'Recebido', cancelado: 'Cancelado' }
const SELECT_PEDIDO = '*, fornecedores(nome, whatsapp, email, contato), banco_pago:contas_bancarias(nome), pedido_itens(*, produtos(codigo, descricao, unidade, codigo_original, codigo_fabricante))'

const sugestaoQtd = (p) => Math.max(1, Math.ceil(Number(p.estoque_minimo) * 2 - Number(p.estoque)))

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
                const valor = p.pedido_itens.reduce((s, i) => s + Number(i.quantidade) * Number(i.custo_unitario || 0), 0)
                return (
                  <tr key={p.id} className={p.status === 'cancelado' ? 'inativo' : ''}>
                    <td data-r="Nº" className="mono">#{p.id}</td>
                    <td data-r="Fornecedor"><strong>{p.fornecedores?.nome || '—'}</strong></td>
                    <td data-r="Itens">{plural(p.pedido_itens.length, 'peça', 'peças')}</td>
                    <td data-r="Valor" className="num">{moeda(valor)}</td>
                    <td data-r="Situação"><span className={'tag pedido-' + p.status}>{STATUS[p.status]}</span>
                      {p.status !== 'cancelado' && (p.pago_em
                        ? <small className="sub">pago · {p.banco_pago?.nome}</small>
                        : <small className="sub txt-erro">a pagar</small>)}</td>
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

function PedidoForm({ pedido, produtos, fornecedores, vinculos, jaPedidas, toasts, aoFechar, aoSalvar }) {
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

function textoPedido(p) {
  const linhas = p.pedido_itens.map((i) => {
    const cods = [i.produtos?.codigo_original && `OEM ${i.produtos.codigo_original}`,
      i.produtos?.codigo_fabricante && `Fab. ${i.produtos.codigo_fabricante}`].filter(Boolean).join(' / ')
    return `• ${qtd(i.quantidade)} ${i.produtos?.unidade || 'UN'} — ${i.produtos?.descricao}${cods ? ` (${cods})` : ''}`
  })
  return `Olá${p.fornecedores?.contato ? ' ' + p.fornecedores.contato : ''}! Pedido de compra #${p.id} — ${LOJA.nome}\n\n${linhas.join('\n')}` +
    (p.observacao ? `\n\nObs.: ${p.observacao}` : '') + '\n\nPor favor, confirme preço e prazo. Obrigado!'
}

function DetalhePedido({ pedido: p, toasts, aoFechar, aoEditar, aoMudar }) {
  const [recebendo, setRecebendo] = useState(false)
  const [pagando, setPagando] = useState(false)
  const valor = p.pedido_itens.reduce((s, i) => s + Number(i.quantidade) * Number(i.custo_unitario || 0), 0)
  // depois de recebido, o valor a pagar é o que chegou de verdade
  const valorRecebido = p.pedido_itens.reduce((s, i) => s + Number(i.quantidade_recebida ?? i.quantidade) * Number(i.custo_unitario || 0), 0)

  async function desfazerPagamento() {
    if (!confirm(`Desfazer o pagamento de ${moeda(p.valor_pago)}? O valor volta para o saldo do ${p.banco_pago?.nome || 'banco'}.`)) return
    const { error } = await supabase.rpc('desfazer_pagamento_pedido', { p_pedido_id: p.id })
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Pagamento desfeito.')
    aoMudar(true)
  }

  async function mudarStatus(status) {
    const extra = status === 'enviado' ? { enviado_em: new Date().toISOString() } : {}
    const { error } = await supabase.from('pedidos_compra').update({ status, ...extra }).eq('id', p.id)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(`Pedido #${p.id}: ${STATUS[status].toLowerCase()}.`)
    aoMudar()
  }

  function imprimir() {
    const corpo = `<h2>${escHTML(LOJA.nome)} — Pedido de compra #${p.id}</h2>
      <p>Fornecedor: <b>${escHTML(p.fornecedores?.nome || '')}</b> · ${escHTML(quando(p.criado_em))}</p>
      <table><thead><tr><th>Qtd</th><th>Un</th><th>Descrição</th><th>Cód. original</th><th>Cód. fabricante</th><th class="num">Custo un.</th><th class="num">Total</th></tr></thead><tbody>
      ${p.pedido_itens.map((i) => `<tr><td>${qtd(i.quantidade)}</td><td>${escHTML(i.produtos?.unidade)}</td><td>${escHTML(i.produtos?.descricao)}</td>
        <td>${escHTML(i.produtos?.codigo_original || '')}</td><td>${escHTML(i.produtos?.codigo_fabricante || '')}</td>
        <td class="num">${i.custo_unitario != null ? moeda(i.custo_unitario) : ''}</td><td class="num">${i.custo_unitario != null ? moeda(i.quantidade * i.custo_unitario) : ''}</td></tr>`).join('')}
      </tbody></table><p class="num"><b>Total estimado: ${moeda(valor)}</b></p>${p.observacao ? `<p>Obs.: ${escHTML(p.observacao)}</p>` : ''}`
    imprimirHTML(corpo, { titulo: `Pedido ${p.id}` })
  }

  const wa = linkWhatsApp(p.fornecedores?.whatsapp, textoPedido(p))

  return (
    <Modal titulo={`Pedido #${p.id} · ${p.fornecedores?.nome || ''}`} aoFechar={aoFechar} largo>
      <div className="detalhe-cab">
        <div><small>Situação</small><b><span className={'tag pedido-' + p.status}>{STATUS[p.status]}</span></b></div>
        <div><small>Criado</small><b>{quando(p.criado_em)}</b></div>
        {p.enviado_em && <div><small>Enviado</small><b>{quando(p.enviado_em)}</b></div>}
        {p.recebido_em && <div><small>Recebido</small><b>{quando(p.recebido_em)}</b></div>}
        <div><small>Valor estimado</small><b>{moeda(valor)}</b></div>
        <div><small>Pagamento</small><b>{p.pago_em
          ? <>{moeda(p.valor_pago)} · {p.banco_pago?.nome} · {dataCurta(p.pago_em)}</>
          : p.status === 'cancelado' ? '—' : <span className="txt-erro">a pagar</span>}</b></div>
      </div>
      <div className="tabela-rolagem">
        <table className="tabela compacta">
          <thead><tr><th>Peça</th><th className="num">Pedido</th>{p.status === 'recebido' && <th className="num">Recebido</th>}<th className="num">Custo un.</th></tr></thead>
          <tbody>
            {p.pedido_itens.map((i) => (
              <tr key={i.id}>
                <td><span className="codigo">{i.produtos?.codigo}</span> {i.produtos?.descricao}</td>
                <td className="num">{qtd(i.quantidade)}</td>
                {p.status === 'recebido' && <td className="num">{qtd(i.quantidade_recebida)}</td>}
                <td className="num">{i.custo_unitario != null ? moeda(i.custo_unitario) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {p.observacao && <p className="dica">Obs.: {p.observacao}</p>}
      <div className="acoes-form quebra">
        {(p.status === 'aberto' || p.status === 'enviado') && (
          <button className="btn perigo" onClick={() => confirm('Cancelar este pedido?') && mudarStatus('cancelado')}>Cancelar pedido</button>
        )}
        {p.pago_em && <button className="btn perigo" onClick={desfazerPagamento}>Desfazer pagamento</button>}
        <span className="espaco" />
        <button className="btn" onClick={imprimir}>Imprimir</button>
        {wa && <a className="btn" href={wa} target="_blank" rel="noreferrer">Enviar por WhatsApp</a>}
        <button className="btn" onClick={() => { navigator.clipboard?.writeText(textoPedido(p)); toasts.ok('Texto do pedido copiado.') }}>Copiar texto</button>
        {p.status === 'aberto' && <button className="btn" onClick={aoEditar}>Editar</button>}
        {p.status === 'aberto' && <button className="btn" onClick={() => mudarStatus('enviado')}>Marcar enviado</button>}
        {(p.status === 'aberto' || p.status === 'enviado') && <button className="btn primario entrada" onClick={() => setRecebendo(true)}>Receber mercadoria</button>}
        {!p.pago_em && p.status !== 'cancelado' && <button className="btn primario" onClick={() => setPagando(true)}>Pagar pedido</button>}
      </div>
      {pagando && <PagarPedido pedido={p} valorSugerido={p.status === 'recebido' ? valorRecebido : valor} toasts={toasts}
        aoFechar={() => setPagando(false)} aoSalvar={() => { setPagando(false); aoMudar(true) }} />}
      {recebendo && <ReceberPedido pedido={p} toasts={toasts} aoFechar={() => setRecebendo(false)} aoSalvar={() => { setRecebendo(false); aoMudar(true) }} />}
    </Modal>
  )
}

function ReceberPedido({ pedido, toasts, aoFechar, aoSalvar }) {
  const [nota, setNota] = useState('')
  const [linhas, setLinhas] = useState(() => pedido.pedido_itens.map((i) => ({
    item: i, recebido: String(i.quantidade).replace('.', ','), custo: i.custo_unitario != null ? String(i.custo_unitario).replace('.', ',') : '',
  })))
  const [salvando, setSalvando] = useState(false)
  const alterar = (id, k, v) => setLinhas((l) => l.map((x) => (x.item.id === id ? { ...x, [k]: v } : x)))

  async function confirmar() {
    const itens = linhas.map((l) => ({ item_id: l.item.id, quantidade_recebida: lerNumero(l.recebido) || 0, custo_unitario: l.custo.trim() ? lerNumero(l.custo) : null }))
    if (itens.some((i) => !(i.quantidade_recebida >= 0) || (i.custo_unitario !== null && !(i.custo_unitario >= 0)))) return toasts.erro('Confira os valores.')
    setSalvando(true)
    const { error } = await supabase.rpc('receber_pedido', { p_pedido_id: pedido.id, p_itens: itens, p_nota: nota.trim() || null })
    setSalvando(false)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(`Mercadoria do pedido #${pedido.id} lançada no estoque.`)
    aoSalvar()
  }

  return (
    <Modal titulo={`Receber pedido #${pedido.id}`} aoFechar={aoFechar} largo>
      <div className="form">
        <p className="dica">Confira o que chegou. A quantidade recebida entra no estoque e o custo informado vira o custo atual da peça.</p>
        <label className="estreito">Nº da nota fiscal<input value={nota} onChange={(e) => setNota(e.target.value)} autoFocus /></label>
        <div className="tabela-rolagem">
          <table className="tabela compacta">
            <thead><tr><th>Peça</th><th className="num">Pedido</th><th className="num">Chegou</th><th className="num">Custo un. (NF)</th></tr></thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.item.id}>
                  <td><span className="codigo">{l.item.produtos?.codigo}</span> {l.item.produtos?.descricao}</td>
                  <td className="num">{qtd(l.item.quantidade)}</td>
                  <td className="num"><input className="inline num-input" inputMode="decimal" value={l.recebido} onChange={(e) => alterar(l.item.id, 'recebido', e.target.value)} /></td>
                  <td className="num"><input className="inline num-input" inputMode="decimal" value={l.custo} onChange={(e) => alterar(l.item.id, 'custo', e.target.value)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="acoes-form">
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button type="button" className="btn primario entrada" disabled={salvando} onClick={confirmar}>{salvando ? 'Lançando…' : 'Dar entrada no estoque'}</button>
        </div>
      </div>
    </Modal>
  )
}

// Paga o pedido: escolhe o banco e o valor sai do saldo dele.
function PagarPedido({ pedido, valorSugerido, toasts, aoFechar, aoSalvar }) {
  const bancos = useBancos()
  const [bancoId, setBancoId] = useState('')
  const [valor, setValor] = useState(valorSugerido > 0 ? valorSugerido.toFixed(2).replace('.', ',') : '')
  const [data, setData] = useState(hojeISO())
  const [saldos, setSaldos] = useState({})
  const [salvando, setSalvando] = useState(false)
  useEffect(() => { if (!bancoId && bancos.length) setBancoId(String(bancos[0].id)) }, [bancos, bancoId])
  useEffect(() => { carregarSaldos().then(setSaldos).catch(() => {}) }, [])

  const v = Math.round(lerNumero(valor) * 100) / 100
  const saldo = saldos[bancoId] ?? null
  const fica = saldo !== null && v > 0 ? saldo - v : null

  async function salvar(e) {
    e.preventDefault()
    if (!bancoId) return toasts.erro(bancos.length ? 'Escolha o banco.' : 'Cadastre um banco primeiro (menu Bancos).')
    if (!(v > 0)) return toasts.erro('Informe o valor pago.')
    if (fica !== null && fica < 0 && !confirm(`O saldo do banco vai ficar negativo (${moeda(fica)}). Continuar?`)) return
    setSalvando(true)
    const { error } = await supabase.rpc('pagar_pedido', {
      p_pedido_id: pedido.id, p_conta_bancaria_id: Number(bancoId), p_valor: v, p_data: data,
    })
    setSalvando(false)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(`Pedido #${pedido.id} pago: ${moeda(v)} saiu do banco.`)
    aoSalvar()
  }

  return (
    <Modal titulo={`Pagar pedido #${pedido.id} · ${pedido.fornecedores?.nome || ''}`} aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar}>
        {!bancos.length && <p className="txt-erro pequeno">Nenhum banco cadastrado. Cadastre no menu Bancos.</p>}
        <div className="linha-form tres">
          <label>Banco (de onde sai o dinheiro)
            <select value={bancoId} onChange={(e) => setBancoId(e.target.value)}>
              {bancos.map((b) => <option key={b.id} value={b.id}>{b.nome}{b.padrao ? ' (padrão)' : ''}</option>)}
            </select>
          </label>
          <label>Valor pago (R$)<input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} autoFocus /></label>
          <label>Data<input type="date" value={data} onChange={(e) => setData(e.target.value)} /></label>
        </div>
        {saldo !== null && (
          <p className="dica">Saldo do banco: <b>{moeda(saldo)}</b>{fica !== null && <> · depois do pagamento: <b className={fica < 0 ? 'txt-erro' : ''}>{moeda(fica)}</b></>}</p>
        )}
        <p className="dica">{pedido.status === 'recebido' ? 'Valor sugerido = o que chegou × custo.' : 'Valor sugerido = valor estimado do pedido.'} Ajuste se a nota vier diferente.</p>
        <div className="acoes-form">
          <span className="espaco" />
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Confirmar pagamento'}</button>
        </div>
      </form>
    </Modal>
  )
}
