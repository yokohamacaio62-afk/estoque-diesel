/*
 * comum.js
 * ========
 * Partes dos PEDIDOS DE COMPRA usadas em mais de um arquivo.
 * - MARCADORES: Urgente (vermelho), Aguardando complemento (azul), Produtos em falta (amarelo).
 *   Um por pedido, com a data que a pessoa escolhe; aparece embaixo do fornecedor.
 * - sugestaoQtd(): quantidade sugerida = 2 × mínimo − estoque (mínimo 1). Mude a regra aqui.
 * - custoComImposto(): custo da NF + imposto em % (é o custo que entra no estoque ao receber).
 * - textoPedido(): o texto enviado por WhatsApp / copiado (vai com o código interno da peça).
 */
import { LOJA } from '../../lib/config.js'
import { qtd, diaMes } from '../../lib/util.js'

export const STATUS = { aberto: 'Rascunho', enviado: 'Enviado', recebido: 'Recebido', cancelado: 'Cancelado' }

export const MARCADORES = {
  urgente: { rotulo: 'Urgente', classe: 'urgente' },
  aguardando_complemento: { rotulo: 'Aguardando complemento', classe: 'complemento' },
  em_falta: { rotulo: 'Produtos em falta', classe: 'falta' },
}
// "Urgente · 18/12"
export const textoMarcador = (p) => (p?.marcador && MARCADORES[p.marcador]
  ? MARCADORES[p.marcador].rotulo + (p.marcador_data ? ' · ' + diaMes(p.marcador_data) : '')
  : '')

export const SELECT_PEDIDO = '*, fornecedores(nome, whatsapp, email, contato), banco_pago:contas_bancarias(nome), pedido_itens(*, produtos(codigo, descricao, unidade, codigo_original, codigo_fabricante, ncm))'

export const sugestaoQtd = (p) => Math.max(1, Math.ceil(Number(p.estoque_minimo) * 2 - Number(p.estoque)))

export const custoComImposto = (custo, impostoPct) =>
  Math.round(Number(custo || 0) * (1 + Number(impostoPct || 0) / 100) * 100) / 100

export function textoPedido(p) {
  const linhas = p.pedido_itens.map((i) =>
    `• ${qtd(i.quantidade)} ${i.produtos?.unidade || 'UN'} — ${i.produtos?.codigo ? i.produtos.codigo + ' · ' : ''}${i.produtos?.descricao}`)
  const urgente = p.marcador === 'urgente' ? `\n*URGENTE*${p.marcador_data ? ` — precisamos até ${diaMes(p.marcador_data)}` : ''}\n` : ''
  return `Olá${p.fornecedores?.contato ? ' ' + p.fornecedores.contato : ''}! Pedido de compra #${p.id} — ${LOJA.nome}\n${urgente}\n${linhas.join('\n')}` +
    (p.observacao ? `\n\nObs.: ${p.observacao}` : '') + '\n\nPor favor, confirme preço e prazo. Obrigado!'
}
