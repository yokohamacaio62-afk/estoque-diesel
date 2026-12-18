/*
 * regras.js
 * =========
 * NOMES e REGRAS pequenas da loja, usados em várias telas.
 * - FORMAS_PAGAMENTO: o nome de cada forma de pagamento (mude aqui para mudar no sistema todo)
 * - nomePagamento(venda) → "Pix · Bradesco"
 * - NOME_TIPO: nome dos tipos de movimentação de estoque
 * - estoqueBaixo(peça): regra do alerta de reposição
 */

/** Tipos de movimentação de estoque. */
export const NOME_TIPO = { entrada: 'Entrada', saida: 'Saída', ajuste: 'Ajuste' }

/** Formas de pagamento: código gravado no banco → nome que aparece na tela. */
export const FORMAS_PAGAMENTO = {
  dinheiro: 'Dinheiro',
  pix: 'Pix',
  debito: 'Débito',
  credito: 'Crédito',
  boleto: 'Boleto',
  prazo: 'A prazo',
}

/** "Pix · Bradesco": forma de pagamento da venda + banco que recebeu (quando houver). */
export const nomePagamento = (venda) =>
  (FORMAS_PAGAMENTO[venda?.forma_pagamento] || venda?.forma_pagamento || '') +
  (venda?.banco?.nome ? ' · ' + venda.banco.nome : '')

/** Alerta de reposição: estoque igual ou abaixo do mínimo (só para peças com mínimo cadastrado). */
export const estoqueBaixo = (produto) =>
  Number(produto.estoque) <= Number(produto.estoque_minimo) && Number(produto.estoque_minimo) > 0
