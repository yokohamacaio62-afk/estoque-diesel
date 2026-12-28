/*
 * comum.js
 * ========
 * Partes dos PEDIDOS DE COMPRA usadas em mais de um arquivo.
 * - MARCADORES: Urgente (vermelho), Aguardando complemento (azul), Produtos em falta (amarelo).
 *   Um por pedido, com a data que a pessoa escolhe; aparece embaixo do fornecedor.
 * - sugestaoQtd(): quantidade sugerida = 2 × mínimo − estoque (mínimo 1). Mude a regra aqui.
 * - custoComImposto(): custo da NF + imposto em % (é o custo que entra no estoque ao receber).
 * - textoPedido(): o texto enviado por WhatsApp / copiado (vai com o código interno da peça).
 * - Boletos (v21): nomeBoleto() ("46190/1") e dividirBoletos() (divide o total em N boletos).
 * - Dados fiscais e totais (v26): ficam em lib/fiscalPedido.js (o PDF e o Excel também usam).
 */
import { LOJA } from '../../lib/config.js'
import { centavos, moeda, qtd } from '../../lib/formatos.js'
import { diaMes, somarDias } from '../../lib/datas.js'
import { totaisPedido, valoresDoItem } from '../../lib/fiscalPedido.js'

export const STATUS = { aberto: 'Rascunho', enviado: 'Enviado', recebido: 'Recebido', cancelado: 'Cancelado' }

export const MARCADORES = {
  urgente: { rotulo: 'Urgente', classe: 'urgente' },
  aguardando_complemento: { rotulo: 'Aguardando complemento', classe: 'complemento' },
  em_falta: { rotulo: 'Produtos em falta', classe: 'falta' },
}
// "Urgente · 18/12"
export const textoMarcador = (pedido) =>
  pedido?.marcador && MARCADORES[pedido.marcador]
    ? MARCADORES[pedido.marcador].rotulo + (pedido.marcador_data ? ' · ' + diaMes(pedido.marcador_data) : '')
    : ''

// Boleto "46190/1" (nota/parcela); sem nº da nota: "parcela 1"
export const nomeBoleto = (numeroNota, numero) => (numeroNota ? `${numeroNota}/${numero}` : `parcela ${numero}`)

// Divide o total em N boletos: o 1º vence em primeiroVencimento e os outros a cada intervaloDias.
// Os centavos que sobram da divisão vão no último boleto (a soma fecha certinho com o total).
export function dividirBoletos(total, quantidade, primeiroVencimento, intervaloDias = 30) {
  const emCentavos = Math.round(centavos(Number(total || 0)) * 100)
  const qtdBoletos = Math.max(1, Math.min(60, Math.floor(Number(quantidade) || 1)))
  const parte = Math.floor(emCentavos / qtdBoletos)
  return Array.from({ length: qtdBoletos }, (_, numero) => ({
    vencimento: primeiroVencimento ? somarDias(primeiroVencimento, numero * Number(intervaloDias || 0)) : '',
    valor: (numero === qtdBoletos - 1 ? emCentavos - parte * (qtdBoletos - 1) : parte) / 100,
  }))
}

// Quantidade sugerida no pedido: completa até o dobro do estoque mínimo (pelo menos 1)
export const sugestaoQtd = (produto) =>
  Math.max(1, Math.ceil(Number(produto.estoque_minimo) * 2 - Number(produto.estoque)))

// Custo da peça + imposto da nota (%): é o custo que entra no estoque ao receber
export const custoComImposto = (custo, impostoPct) => centavos(Number(custo || 0) * (1 + Number(impostoPct || 0) / 100))

// Texto do pedido para WhatsApp / copiar: uma linha por peça, com o código interno
export function textoPedido(pedido) {
  const linhas = pedido.pedido_itens.map(
    (i) =>
      `• ${qtd(i.quantidade)} ${i.produtos?.unidade || 'UN'} — ${i.produtos?.codigo ? i.produtos.codigo + ' · ' : ''}${i.produtos?.descricao}` +
      (valoresDoItem(i) ? ` — ${moeda(i.custo_unitario)} un.` : ''),
  )
  const totais = totaisPedido(pedido.pedido_itens)
  const linhaTotal =
    totais.produtos > 0
      ? `\n\nTotal: ${moeda(totais.total)}${totais.ipi > 0 ? ` (produtos ${moeda(totais.produtos)} + IPI ${moeda(totais.ipi)})` : ''}`
      : ''
  const urgente =
    pedido.marcador === 'urgente'
      ? `\n*URGENTE*${pedido.marcador_data ? ` — precisamos até ${diaMes(pedido.marcador_data)}` : ''}\n`
      : ''
  return (
    `Olá${pedido.fornecedores?.contato ? ' ' + pedido.fornecedores.contato : ''}! Pedido de compra #${pedido.id} — ${LOJA.nome}\n${urgente}\n${linhas.join('\n')}` +
    linhaTotal +
    (pedido.observacao ? `\n\nObs.: ${pedido.observacao}` : '') +
    '\n\nPor favor, confirme preço e prazo. Obrigado!'
  )
}
