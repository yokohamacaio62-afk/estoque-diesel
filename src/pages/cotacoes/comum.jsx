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
import { moeda, qtd, pct } from '../../lib/formatos.js'
import { quando } from '../../lib/datas.js'
import { escHTML, imprimirHTML } from '../../lib/arquivos.js'
import { enderecoCliente } from '../../lib/documentos.js'

export const SELECT_COTACAO =
  '*, clientes(id, nome, documento, telefone, cep, logradouro, numero, complemento, bairro, cidade, uf), ' +
  'veiculos(id, placa, marca, modelo, versao, ano, chassi, serie_motor), ' +
  'vendedor:perfis(nome), cotacao_itens(*)'

export const MOTIVOS_PERDA = [
  'Preço alto',
  'Não tinha a peça',
  'Prazo de entrega',
  'Comprou em outro lugar',
  'Cliente desistiu',
  'Sem retorno do cliente',
  'Outro',
]

// Orçamento não tem mais data de validade (a coluna valido_ate continua no banco, sem uso).
export const nomeCliente = (c) => c.clientes?.nome || c.contato_nome || 'Sem nome'

// Etiqueta colorida da situação do orçamento (em aberto / virou venda / não virou)
export function Situacao({ cotacao }) {
  if (cotacao.status === 'vendida') return <span className="tag entrada">virou venda</span>
  if (cotacao.status === 'perdida') return <span className="tag saida">não virou</span>
  return <span className="tag ajuste">em aberto</span>
}

// Margem de lucro da peça com o preço do orçamento (custo atual da peça). Só o administrador vê.
export function Margem({ preco, custo }) {
  if (custo === null || !(preco > 0)) return <span className="txt-sub">—</span>
  const margem = (preco - custo) / preco
  return (
    <span
      className={'margem ' + (margem < 0 ? 'negativa' : margem < 0.15 ? 'baixa' : 'boa')}
      title={`custo ${moeda(custo)}`}
    >
      {pct(margem)}
    </span>
  )
}

// orçamento feito sem internet: imprime/manda com o número provisório (OFF-…)
export const paraMostrar = (c) => (c.offline ? { ...c, id: numeroProvisorio(c.id) } : c)

// Texto do orçamento para WhatsApp / copiar
export function textoCotacao(cotacao) {
  const itens = cotacao.cotacao_itens.map(
    (i) => `• ${qtd(i.quantidade)}× ${i.descricao} — ${moeda(Number(i.quantidade) * Number(i.preco_unitario))}`,
  )
  const linhaVeiculo = cotacao.veiculos
    ? `\nVeículo: ${[cotacao.veiculos.placa, cotacao.veiculos.marca, cotacao.veiculos.modelo].filter(Boolean).join(' ')}`
    : ''
  return (
    `Olá${cotacao.contato_nome || cotacao.clientes?.nome ? ', ' + (cotacao.contato_nome || cotacao.clientes?.nome) : ''}! Segue o orçamento #${cotacao.id} da ${LOJA.nome}:${linhaVeiculo}\n\n${itens.join('\n')}` +
    (Number(cotacao.desconto) > 0 ? `\nDesconto: − ${moeda(cotacao.desconto)}` : '') +
    `\n*Total: ${moeda(cotacao.total)}*` +
    (cotacao.observacao ? `\nObs.: ${cotacao.observacao}` : '') +
    `\n\n${LOJA.nome} · ${LOJA.telefone}`
  )
}

// Abre a impressão do orçamento (com o cabeçalho da loja)
export function imprimirCotacao(cotacao) {
  const linhas = cotacao.cotacao_itens
    .map(
      (
        i,
      ) => `<tr><td>${escHTML(i.codigo || '')}</td><td>${escHTML(i.descricao)}</td><td class="num">${qtd(i.quantidade)}</td>
    <td class="num">${moeda(i.preco_unitario)}</td><td class="num">${moeda(Number(i.quantidade) * Number(i.preco_unitario))}</td></tr>`,
    )
    .join('')
  imprimirHTML(
    `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #000;padding-bottom:8px;margin-bottom:10px">
      <div><h2>${escHTML(LOJA.nome)}</h2><div class="muted">${escHTML([LOJA.razaoSocial, LOJA.documento].filter(Boolean).join(' · '))}</div>
        <div class="muted">${escHTML(LOJA.endereco)}</div><div class="muted">${escHTML(LOJA.telefone)}</div></div>
      <div style="text-align:right"><h2>ORÇAMENTO #${cotacao.id}</h2><div>${escHTML(quando(cotacao.criado_em))}</div>
</div>
    </div>
    <p><b>Cliente:</b> ${escHTML(nomeCliente(cotacao))}${cotacao.contato_telefone || cotacao.clientes?.telefone ? ' · ' + escHTML(cotacao.contato_telefone || cotacao.clientes?.telefone) : ''}
      ${enderecoCliente(cotacao.clientes) ? `<br><b>Endereço:</b> ${escHTML(enderecoCliente(cotacao.clientes))}` : ''}
      ${cotacao.veiculos ? `<br><b>Veículo:</b> ${escHTML([cotacao.veiculos.placa, cotacao.veiculos.marca, cotacao.veiculos.modelo, cotacao.veiculos.ano, cotacao.veiculos.chassi && 'Chassi ' + cotacao.veiculos.chassi, cotacao.veiculos.serie_motor && 'Motor ' + cotacao.veiculos.serie_motor].filter(Boolean).join(' · '))}` : ''}</p>
    <table><thead><tr><th>Código</th><th>Descrição</th><th class="num">Qtd</th><th class="num">Preço un.</th><th class="num">Total</th></tr></thead><tbody>${linhas}</tbody></table>
    <table style="width:auto;margin-left:auto;margin-top:8px">
      <tr><td>Subtotal</td><td class="num">${moeda(cotacao.subtotal)}</td></tr>
      ${Number(cotacao.desconto) > 0 ? `<tr><td>Desconto</td><td class="num">− ${moeda(cotacao.desconto)}</td></tr>` : ''}
      <tr><td><b>TOTAL</b></td><td class="num"><b>${moeda(cotacao.total)}</b></td></tr>
    </table>
    ${cotacao.observacao ? `<p><b>Obs.:</b> ${escHTML(cotacao.observacao)}</p>` : ''}
    <p class="muted" style="margin-top:24px">Orçamento sujeito à disponibilidade de estoque. Atendente: ${escHTML(cotacao.vendedor?.nome || '')}</p>`,
    { titulo: `Orçamento ${cotacao.id}` },
  )
}
