/*
 * comum.js
 * ========
 * Partes dos PEDIDOS DE COMPRA usadas em mais de um arquivo.
 * - sugestaoQtd(): quantidade sugerida = 2 × mínimo − estoque (mínimo 1). Mude a regra aqui.
 * - textoPedido(): o texto enviado por WhatsApp / copiado / impresso.
 */
import { LOJA } from '../../lib/config.js'
import { qtd } from '../../lib/util.js'

export const STATUS = { aberto: 'Rascunho', enviado: 'Enviado', recebido: 'Recebido', cancelado: 'Cancelado' }

export const SELECT_PEDIDO = '*, fornecedores(nome, whatsapp, email, contato), banco_pago:contas_bancarias(nome), pedido_itens(*, produtos(codigo, descricao, unidade, codigo_original, codigo_fabricante))'

export const sugestaoQtd = (p) => Math.max(1, Math.ceil(Number(p.estoque_minimo) * 2 - Number(p.estoque)))

export function textoPedido(p) {
  const linhas = p.pedido_itens.map((i) => {
    const cods = [i.produtos?.codigo_original && `OEM ${i.produtos.codigo_original}`,
      i.produtos?.codigo_fabricante && `Fab. ${i.produtos.codigo_fabricante}`].filter(Boolean).join(' / ')
    return `• ${qtd(i.quantidade)} ${i.produtos?.unidade || 'UN'} — ${i.produtos?.descricao}${cods ? ` (${cods})` : ''}`
  })
  return `Olá${p.fornecedores?.contato ? ' ' + p.fornecedores.contato : ''}! Pedido de compra #${p.id} — ${LOJA.nome}\n\n${linhas.join('\n')}` +
    (p.observacao ? `\n\nObs.: ${p.observacao}` : '') + '\n\nPor favor, confirme preço e prazo. Obrigado!'
}
