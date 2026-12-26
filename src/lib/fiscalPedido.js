/*
 * fiscalPedido.js
 * ===============
 * DADOS FISCAIS E TOTAIS do pedido de compra (v26), usados na tela, no PDF, no Excel e no texto
 * do WhatsApp. O fornecedor emite a nota com: preço, NCM, CST, CFOP, % ICMS e % IPI de cada peça.
 */

/**
 * Dados fiscais do item: os gravados no pedido; se vazios (pedido de antes da v26), os da peça.
 * ncm e cfop voltam só com os números (formate com formatarNCM / formatarCFOP).
 */
export const fiscalDoItem = (item) => ({
  ncm: item.ncm || item.produtos?.ncm || '',
  cst: item.cst || item.produtos?.cst || '',
  cfop: item.cfop || item.produtos?.cfop || '',
  icms_pct: item.icms_pct ?? item.produtos?.icms_pct ?? null,
  ipi_pct: item.ipi_pct ?? item.produtos?.ipi_pct ?? null,
})

const centavos = (valor) => Math.round(valor * 100) / 100

/** Valor da linha (qtd × preço) e o IPI dela; sem preço → null. */
export function valoresDoItem(item) {
  if (item.custo_unitario === null || item.custo_unitario === undefined || item.custo_unitario === '') return null
  const produtos = centavos(Number(item.quantidade || 0) * Number(item.custo_unitario))
  const ipi = centavos((produtos * Number(fiscalDoItem(item).ipi_pct || 0)) / 100)
  return { produtos, ipi }
}

/**
 * Totais do pedido: produtos (qtd × preço), IPI (que vem por fora, somado na nota) e total.
 * O ICMS já vem dentro do preço, por isso só aparece a alíquota (%) em cada peça.
 * semPreco = quantas peças ainda estão sem preço.
 */
export function totaisPedido(itens = []) {
  let produtos = 0,
    ipi = 0,
    semPreco = 0
  for (const item of itens) {
    const valores = valoresDoItem(item)
    if (!valores) semPreco++
    else {
      produtos += valores.produtos
      ipi += valores.ipi
    }
  }
  return { produtos: centavos(produtos), ipi: centavos(ipi), total: centavos(produtos + ipi), semPreco }
}
