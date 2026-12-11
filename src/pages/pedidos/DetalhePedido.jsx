/*
 * DetalhePedido.jsx
 * =================
 * DETALHE DO PEDIDO: enviar por WhatsApp, imprimir, copiar texto, cancelar e:
 * - ReceberPedido: função do banco receber_pedido() dá entrada no estoque e atualiza o custo.
 * - PagarPedido: função pagar_pedido() debita do banco escolhido (aparece no extrato).
 */
import { useEffect, useState } from 'react'
import { supabase, mensagemErro } from '../../lib/supabase.js'
import Modal from '../../components/Modal.jsx'
import { LOJA } from '../../lib/config.js'
import { moeda, qtd, quando, lerNumero, escHTML, imprimirHTML, hojeISO, dataCurta, linkWhatsApp } from '../../lib/util.js'
import { useBancos, carregarSaldos } from '../../lib/bancos.js'
import { STATUS, textoPedido } from './comum.js'

export function DetalhePedido({ pedido: p, toasts, aoFechar, aoEditar, aoMudar }) {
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
