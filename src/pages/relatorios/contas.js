/*
 * contas.js
 * =========
 * AS CONTAS DOS RELATÓRIOS (sem tela, com testes em src/testes/relatorios.test.js):
 * - resumoDasVendas(): faturamento, custo, lucro, descontos, ticket médio e os totais por dia,
 *   por peça, por forma de pagamento e por vendedor.
 * - pecasParadas(): peças ativas com estoque e sem saída há X dias, da que tem mais dinheiro parado.
 */

// Dia da venda no horário do Brasil ("AAAA-MM-DD"), para juntar as vendas por dia
export const diaLocal = (iso) => {
  const data = new Date(iso)
  data.setMinutes(data.getMinutes() - data.getTimezoneOffset())
  return data.toISOString().slice(0, 10)
}

/** Resumo das vendas do período. porId = peças por id (para mostrar código e descrição). */
export function resumoDasVendas(vendas, porId) {
  let faturamento = 0,
    custo = 0,
    descontos = 0
  const porPeca = {},
    porDia = {},
    porForma = {},
    porVendedor = {}
  vendas.forEach((venda) => {
    faturamento += Number(venda.total)
    descontos += Number(venda.desconto)
    const dia = diaLocal(venda.criado_em)
    porDia[dia] ||= { fat: 0, custo: 0, n: 0 }
    porDia[dia].fat += Number(venda.total)
    porDia[dia].n++
    porForma[venda.forma_pagamento] = (porForma[venda.forma_pagamento] || 0) + Number(venda.total)
    const nomeVendedor = venda.vendedor?.nome || '—'
    porVendedor[nomeVendedor] ||= { n: 0, fat: 0 }
    porVendedor[nomeVendedor].n++
    porVendedor[nomeVendedor].fat += Number(venda.total)
    venda.venda_itens.forEach((i) => {
      const custoItem = Number(i.quantidade) * Number(i.custo_unitario)
      const faturadoItem = Number(i.quantidade) * Number(i.preco_unitario)
      custo += custoItem
      porDia[dia].custo += custoItem
      porPeca[i.produto_id] ||= { id: i.produto_id, qtd: 0, fat: 0, custo: 0, vendas: 0 }
      Object.assign(porPeca[i.produto_id], {
        qtd: porPeca[i.produto_id].qtd + Number(i.quantidade),
        fat: porPeca[i.produto_id].fat + faturadoItem,
        custo: porPeca[i.produto_id].custo + custoItem,
        vendas: porPeca[i.produto_id].vendas + 1,
      })
    })
  })
  const lucro = faturamento - custo
  const pecas = Object.values(porPeca).map((x) => ({ ...x, p: porId[x.id], lucro: x.fat - x.custo }))
  return {
    fat: faturamento,
    custo,
    desc: descontos,
    lucro,
    margem: faturamento ? lucro / faturamento : NaN,
    n: vendas.length,
    ticket: vendas.length ? faturamento / vendas.length : 0,
    pecas,
    porForma,
    porVendedor,
    dias: Object.entries(porDia)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([d, x]) => ({ dia: d, ...x, lucro: x.fat - x.custo })),
  }
}

/**
 * Peças paradas: ativas, com estoque e sem saída há mais de diasParado dias (ou que nunca saíram).
 * ultimasSaidas = { produto_id: data da última saída }. Valor parado = estoque × custo.
 */
export function pecasParadas(produtos, ultimasSaidas, diasParado, agora = Date.now()) {
  const limite = agora - diasParado * 864e5
  return produtos
    .filter((p) => p.ativo && Number(p.estoque) > 0)
    .map((p) => ({ p, ultima: ultimasSaidas[p.id] || null, valor: Number(p.estoque) * Number(p.custo) }))
    .filter((x) => !x.ultima || new Date(x.ultima).getTime() < limite)
    .sort((a, b) => b.valor - a.valor)
}
