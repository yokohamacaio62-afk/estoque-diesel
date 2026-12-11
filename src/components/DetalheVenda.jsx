/*
 * DetalheVenda.jsx
 * ================
 * DETALHE DE UMA VENDA e o RECIBO (não fiscal). Usado no Balcão e na tela de Clientes.
 * - SELECT_VENDA: o que buscar de uma venda (cliente, veículo, vendedor, banco e itens).
 * - DetalheVenda: itens, totais, reimprimir e cancelar (só admin: as peças voltam ao estoque).
 * - imprimirRecibo(): textos da loja vêm de lib/config.js; largura do papel: max-width:78mm no css.
 */
import { useState } from 'react'
import { supabase, mensagemErro } from '../lib/supabase.js'
import Modal from './Modal.jsx'
import { LOJA } from '../lib/config.js'
import { moeda, qtd, quando, escHTML, imprimirHTML, enderecoCliente, dataCurta, nomePagamento } from '../lib/util.js'

export const SELECT_VENDA =
  '*, clientes(nome, documento, telefone, cep, logradouro, numero, complemento, bairro, cidade, uf), ' +
  'veiculos(placa, marca, modelo, chassi, serie_motor), ' +
  'vendedor:perfis!vendas_usuario_id_fkey(nome), banco:contas_bancarias(nome), ' +
  'venda_itens(id, quantidade, preco_unitario, custo_unitario, produtos(codigo, descricao, unidade))'

export function DetalheVenda({ venda, admin, toasts, aoFechar, aoCancelar }) {
  const [cancelando, setCancelando] = useState(false)
  const lucro = (venda.venda_itens || []).reduce((s, i) => s + Number(i.quantidade) * (Number(i.preco_unitario) - Number(i.custo_unitario)), 0) - Number(venda.desconto)

  async function cancelar() {
    const motivo = prompt('Motivo do cancelamento (as peças voltam para o estoque):')
    if (motivo === null) return
    setCancelando(true)
    const { error } = await supabase.rpc('cancelar_venda', { p_venda_id: venda.id, p_motivo: motivo })
    setCancelando(false)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(`Venda #${venda.id} cancelada. Peças devolvidas ao estoque.`)
    aoCancelar()
  }

  return (
    <Modal titulo={`Venda #${venda.id}`} aoFechar={aoFechar} largo>
      <div className="detalhe-cab">
        <div><small>Data</small><b>{quando(venda.criado_em)}</b></div>
        <div><small>Cliente</small><b>{venda.clientes?.nome || 'Balcão'}</b></div>
        <div><small>Veículo</small><b>{venda.veiculos ? `${venda.veiculos.placa || ''} ${venda.veiculos.modelo || ''}` : '—'}</b></div>
        <div><small>Pagamento</small><b>{nomePagamento(venda)}</b></div>
        <div><small>Vendedor</small><b>{venda.vendedor?.nome || '—'}</b></div>
      </div>
      {venda.status === 'cancelada' && (
        <p className="caixa-erro">
          Cancelada em {quando(venda.cancelada_em)}{venda.motivo_cancelamento ? ` — ${venda.motivo_cancelamento}` : ''}
        </p>
      )}
      <div className="tabela-rolagem">
        <table className="tabela compacta">
          <thead><tr><th>Peça</th><th className="num">Qtd</th><th className="num">Preço</th><th className="num">Total</th></tr></thead>
          <tbody>
            {(venda.venda_itens || []).map((i) => (
              <tr key={i.id}>
                <td><span className="codigo">{i.produtos?.codigo}</span> {i.produtos?.descricao}</td>
                <td className="num">{qtd(i.quantidade)}</td>
                <td className="num">{moeda(i.preco_unitario)}</td>
                <td className="num">{moeda(Number(i.quantidade) * Number(i.preco_unitario))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="totais-venda">
        <span>Subtotal {moeda(venda.subtotal)}</span>
        {Number(venda.desconto) > 0 && <span>Desconto − {moeda(venda.desconto)}</span>}
        <b>Total {moeda(venda.total)}</b>
        {admin && <span className="txt-sub">Lucro bruto ≈ {moeda(lucro)}</span>}
      </div>
      {venda.observacao && <p className="dica">Obs.: {venda.observacao}</p>}
      <div className="acoes-form">
        {admin && venda.status === 'concluida' && (
          <button className="btn perigo" disabled={cancelando} onClick={cancelar}>{cancelando ? 'Cancelando…' : 'Cancelar venda'}</button>
        )}
        <span className="espaco" />
        <button className="btn" onClick={() => imprimirRecibo(venda)}>Imprimir recibo</button>
        <button className="btn primario" onClick={aoFechar}>Fechar</button>
      </div>
    </Modal>
  )
}

export function imprimirRecibo(v) {
  const itens = (v.venda_itens || []).map((i) => `
    <tr><td colspan="3">${escHTML(i.produtos?.codigo)} ${escHTML(i.produtos?.descricao)}</td></tr>
    <tr><td class="muted">${qtd(i.quantidade)} ${escHTML(i.produtos?.unidade || '')} × ${moeda(i.preco_unitario)}</td><td></td>
        <td class="num">${moeda(Number(i.quantidade) * Number(i.preco_unitario))}</td></tr>`).join('')
  const corpo = `
  <div class="recibo">
    <h2>${escHTML(LOJA.nome)}</h2>
    ${LOJA.razaoSocial ? `<div>${escHTML(LOJA.razaoSocial)}</div>` : ''}
    ${LOJA.documento ? `<div>${escHTML(LOJA.documento)}</div>` : ''}
    ${LOJA.endereco ? `<div>${escHTML(LOJA.endereco)}</div>` : ''}
    ${LOJA.telefone ? `<div>${escHTML(LOJA.telefone)}</div>` : ''}
    <hr>
    <div><b>Venda ${v.offline ? escHTML(v.id) : '#' + v.id}</b> — ${escHTML(quando(v.criado_em))}</div>
    ${v.offline ? '<div>(feita sem internet — número provisório)</div>' : ''}
    ${v.status === 'cancelada' ? '<div><b>*** VENDA CANCELADA ***</b></div>' : ''}
    ${v.clientes?.nome ? `<div>Cliente: ${escHTML(v.clientes.nome)}${v.clientes.documento ? ' — ' + escHTML(v.clientes.documento) : ''}</div>` : ''}
    ${enderecoCliente(v.clientes) ? `<div>Endereço: ${escHTML(enderecoCliente(v.clientes))}</div>` : ''}
    ${v.veiculos ? `<div>Veículo: ${escHTML(v.veiculos.placa || '')} ${escHTML([v.veiculos.marca, v.veiculos.modelo].filter(Boolean).join(' '))}${v.veiculos.chassi ? ' · Chassi ' + escHTML(v.veiculos.chassi) : ''}${v.veiculos.serie_motor ? ' · Motor ' + escHTML(v.veiculos.serie_motor) : ''}</div>` : ''}
    <hr>
    <table>${itens}</table>
    <hr>
    <table>
      <tr><td>Subtotal</td><td class="num">${moeda(v.subtotal)}</td></tr>
      ${Number(v.desconto) > 0 ? `<tr><td>Desconto</td><td class="num">− ${moeda(v.desconto)}</td></tr>` : ''}
      <tr><td><b>TOTAL</b></td><td class="num"><b>${moeda(v.total)}</b></td></tr>
      <tr><td>Pagamento</td><td class="num">${escHTML(nomePagamento(v))}</td></tr>
      ${v.vencimento ? `<tr><td>Vencimento</td><td class="num">${dataCurta(v.vencimento)}</td></tr>` : ''}
    </table>
    ${v.observacao ? `<p>Obs.: ${escHTML(v.observacao)}</p>` : ''}
    <hr>
    <div>Atendente: ${escHTML(v.vendedor?.nome || '')}</div>
    <p class="centro">${escHTML(LOJA.rodapeRecibo)}</p>
    <p class="centro muted">Documento sem valor fiscal</p>
  </div>`
  imprimirHTML(corpo, {
    titulo: `Recibo venda #${v.id}`,
    css: `.recibo{max-width:78mm;font-size:12px} .recibo h2{font-size:16px} .recibo td{border:0;padding:1px 0;font-size:12px}
          hr{border:0;border-top:1px dashed #000;margin:6px 0} .centro{text-align:center}
          @page{margin:4mm}`,
  })
}
