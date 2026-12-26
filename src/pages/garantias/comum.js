/*
 * comum.js (garantias)
 * ====================
 * O que a lista, o formulário, o detalhe e o PDF da garantia dividem: nomes das situações,
 * do frete e do resultado, e as peças no formato da conta da nota (calcularNotaGarantia).
 */
import { calcularNotaGarantia } from '../../lib/notaGarantia.js'

// FRETE_POR_CONTA e simNao ficam em lib/notaGarantia.js (o PDF também usa)

export const SITUACOES = { aberta: 'Aberta', enviada: 'Enviada', resolvida: 'Resolvida', cancelada: 'Cancelada' }

export const RESULTADOS = {
  troca: 'Trocou a peça',
  credito: 'Deu crédito',
  reembolso: 'Devolveu o dinheiro',
  recusada: 'Recusou a garantia',
}

/** A conta da nota de uma garantia gravada (lista, detalhe e PDF). */
export const notaDaGarantia = (garantia) => calcularNotaGarantia(garantia.garantia_itens || [], garantia)
