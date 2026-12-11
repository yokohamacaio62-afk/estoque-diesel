/*
 * comum.jsx
 * =========
 * Partes dos ORÇAMENTOS usadas em mais de um arquivo.
 * - MOTIVOS_PERDA: a lista de motivos — edite à vontade.
 * - Situacao / Margem: etiquetas da lista e margem de lucro (só admin vê).
 * - textoCotacao() / imprimirCotacao(): textos do WhatsApp e do orçamento impresso.
 */
import { LOJA } from '../../lib/config.js'
import { numeroProvisorio } from '../../lib/offline.js'
import { moeda, qtd, quando, escHTML, imprimirHTML, enderecoCliente, pct } from '../../lib/util.js'

export const SELECT_COTACAO =
  '*, clientes(id, nome, documento, telefone, cep, logradouro, numero, complemento, bairro, cidade, uf), ' +
  'veiculos(id, placa, marca, modelo, versao, ano, chassi, serie_motor), ' +
  'vendedor:perfis(nome), cotacao_itens(*)'

export const MOTIVOS_PERDA = [
  'Preço alto', 'Não tinha a peça', 'Prazo de entrega', 'Comprou em outro lugar', 'Cliente desistiu', 'Sem retorno do cliente', 'Outro',
]

// Orçamento não tem mais data de validade (a coluna valido_ate continua no banco, sem uso).
export const nomeCliente = (c) => c.clientes?.nome || c.contato_nome || 'Sem nome'

export function Situacao({ c }) {
  if (c.status === 'vendida') return <span className="tag entrada">virou venda</span>
  if (c.status === 'perdida') return <span className="tag saida">não virou</span>
  return <span className="tag ajuste">em aberto</span>
}

// Margem de lucro da peça com o preço do orçamento (custo atual da peça). Só o administrador vê.
export function Margem({ preco, custo }) {
  if (custo === null || !(preco > 0)) return <span className="txt-sub">—</span>
  const m = (preco - custo) / preco
  return <span className={'margem ' + (m < 0 ? 'negativa' : m < 0.15 ? 'baixa' : 'boa')} title={`custo ${moeda(custo)}`}>{pct(m)}</span>
}

// orçamento feito sem internet: imprime/manda com o número provisório (OFF-…)
export const paraMostrar = (c) => (c.offline ? { ...c, id: numeroProvisorio(c.id) } : c)

export function textoCotacao(c) {
  const itens = c.cotacao_itens.map((i) => `• ${qtd(i.quantidade)}× ${i.descricao} — ${moeda(Number(i.quantidade) * Number(i.preco_unitario))}`)
  const veic = c.veiculos ? `\nVeículo: ${[c.veiculos.placa, c.veiculos.marca, c.veiculos.modelo].filter(Boolean).join(' ')}` : ''
  return `Olá${c.contato_nome || c.clientes?.nome ? ', ' + (c.contato_nome || c.clientes?.nome) : ''}! Segue o orçamento #${c.id} da ${LOJA.nome}:${veic}\n\n${itens.join('\n')}` +
    (Number(c.desconto) > 0 ? `\nDesconto: − ${moeda(c.desconto)}` : '') +
    `\n*Total: ${moeda(c.total)}*` +
    (c.observacao ? `\nObs.: ${c.observacao}` : '') + `\n\n${LOJA.nome} · ${LOJA.telefone}`
}

export function imprimirCotacao(c) {
  const linhas = c.cotacao_itens.map((i) => `<tr><td>${escHTML(i.codigo || '')}</td><td>${escHTML(i.descricao)}</td><td class="num">${qtd(i.quantidade)}</td>
    <td class="num">${moeda(i.preco_unitario)}</td><td class="num">${moeda(Number(i.quantidade) * Number(i.preco_unitario))}</td></tr>`).join('')
  imprimirHTML(`
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #000;padding-bottom:8px;margin-bottom:10px">
      <div><h2>${escHTML(LOJA.nome)}</h2><div class="muted">${escHTML([LOJA.razaoSocial, LOJA.documento].filter(Boolean).join(' · '))}</div>
        <div class="muted">${escHTML(LOJA.endereco)}</div><div class="muted">${escHTML(LOJA.telefone)}</div></div>
      <div style="text-align:right"><h2>ORÇAMENTO #${c.id}</h2><div>${escHTML(quando(c.criado_em))}</div>
</div>
    </div>
    <p><b>Cliente:</b> ${escHTML(nomeCliente(c))}${c.contato_telefone || c.clientes?.telefone ? ' · ' + escHTML(c.contato_telefone || c.clientes?.telefone) : ''}
      ${enderecoCliente(c.clientes) ? `<br><b>Endereço:</b> ${escHTML(enderecoCliente(c.clientes))}` : ''}
      ${c.veiculos ? `<br><b>Veículo:</b> ${escHTML([c.veiculos.placa, c.veiculos.marca, c.veiculos.modelo, c.veiculos.ano, c.veiculos.chassi && 'Chassi ' + c.veiculos.chassi, c.veiculos.serie_motor && 'Motor ' + c.veiculos.serie_motor].filter(Boolean).join(' · '))}` : ''}</p>
    <table><thead><tr><th>Código</th><th>Descrição</th><th class="num">Qtd</th><th class="num">Preço un.</th><th class="num">Total</th></tr></thead><tbody>${linhas}</tbody></table>
    <table style="width:auto;margin-left:auto;margin-top:8px">
      <tr><td>Subtotal</td><td class="num">${moeda(c.subtotal)}</td></tr>
      ${Number(c.desconto) > 0 ? `<tr><td>Desconto</td><td class="num">− ${moeda(c.desconto)}</td></tr>` : ''}
      <tr><td><b>TOTAL</b></td><td class="num"><b>${moeda(c.total)}</b></td></tr>
    </table>
    ${c.observacao ? `<p><b>Obs.:</b> ${escHTML(c.observacao)}</p>` : ''}
    <p class="muted" style="margin-top:24px">Orçamento sujeito à disponibilidade de estoque. Atendente: ${escHTML(c.vendedor?.nome || '')}</p>`,
  { titulo: `Orçamento ${c.id}` })
}
