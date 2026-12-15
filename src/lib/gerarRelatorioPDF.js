/*
 * gerarRelatorioPDF.js
 * ====================
 * RELATÓRIO FINANCEIRO EM PDF (só admin). Cada clique gera e baixa um PDF novo do período escolhido.
 * Conteúdo:
 *   1. Resumo: vendas, custo das peças, lucro bruto, despesas, lucro líquido, recebimentos e
 *      pagamentos a fornecedores.
 *   2. Vendas por forma de pagamento e despesas por categoria.
 *   3. Cada venda com as peças (código, descrição, quantidade, preço).
 *   4. Cada despesa (data, descrição, categoria, valor, pago ou não).
 *   5. Pagamentos a fornecedores (pedidos pagos inteiros e boletos pagos, com o banco) e recebimentos.
 *   6. Situação das contas HOJE: a receber, a pagar e a diferença.
 * Usa as bibliotecas jspdf + jspdf-autotable. Este arquivo só é baixado pelo navegador quando
 * alguém clica em "Relatório PDF" (import dinâmico), para não deixar o sistema mais pesado.
 */
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { supabase, buscarTudo } from './supabase.js'
import { LOJA } from './config.js'
import { tx, ESCURO, CINZA, VERDE, VERMELHO, FUNDO } from './pdfBase.js'
import { moeda, qtd, quando, dataCurta, periodoISO, nomePagamento, FORMAS_PAGAMENTO, plural, pct } from './util.js'
import { carregarPosicao } from './contas.js'
import { totalDespesa } from './despesas.js'

const m = (v) => tx(moeda(v))
const sinal = (v) => (v < 0 ? '- ' : '') + m(Math.abs(v))

export async function gerarRelatorioPDF({ de, ate }) {
  // ---------- dados
  const [ini, fim] = periodoISO(de, ate)
  const [vendas, despesas, pedidosInteiros, boletos, recebimentos, posicao, bancos] = await Promise.all([
    buscarTudo(() => supabase.from('vendas')
      .select('id, criado_em, subtotal, desconto, total, forma_pagamento, vencimento, clientes(nome), ' +
        'vendedor:perfis!vendas_usuario_id_fkey(nome), banco:contas_bancarias(nome), ' +
        'venda_itens(quantidade, preco_unitario, custo_unitario, produtos(codigo, descricao))')
      .eq('status', 'concluida').gte('criado_em', ini).lt('criado_em', fim).order('criado_em')),
    buscarTudo(() => supabase.from('despesas').select('*').gte('data', de).lte('data', ate).order('data')),
    // pedido pago de uma vez (com banco). Pedido pago em boletos entra boleto por boleto, logo abaixo.
    buscarTudo(() => supabase.from('pedidos_compra')
      .select('id, pago_em, valor_pago, fornecedores(nome), banco_pago:contas_bancarias(nome)')
      .not('pago_em', 'is', null).not('pago_conta_bancaria_id', 'is', null).gte('pago_em', de).lte('pago_em', ate).order('pago_em')),
    buscarTudo(() => supabase.from('pedido_parcelas')
      .select('numero, valor, pago_em, valor_pago, banco:contas_bancarias(nome), pedidos_compra(id, numero_nota, fornecedores(nome))')
      .not('pago_em', 'is', null).gte('pago_em', de).lte('pago_em', ate).order('pago_em')).catch(() => []), // sem a v21: sem boletos
    buscarTudo(() => supabase.from('recebimentos')
      .select('valor, forma, recebido_em, banco:contas_bancarias(nome), contas_receber(venda_id, clientes(nome))')
      .gte('recebido_em', de).lte('recebido_em', ate).order('recebido_em')),
    carregarPosicao(),
    buscarTudo(() => supabase.from('contas_bancarias').select('id, nome')),
  ])
  const nomeBanco = Object.fromEntries(bancos.map((b) => [b.id, b.nome]))

  // ---------- contas
  const pedidos = [
    ...pedidosInteiros.map((p) => ({ pago_em: p.pago_em, ref: `#${p.id}`, fornecedor: p.fornecedores?.nome, banco: p.banco_pago?.nome, valor_pago: p.valor_pago })),
    ...boletos.map((b) => ({ pago_em: b.pago_em, fornecedor: b.pedidos_compra?.fornecedores?.nome, banco: b.banco?.nome, valor_pago: b.valor_pago,
      ref: `#${b.pedidos_compra?.id} bol. ${b.pedidos_compra?.numero_nota ? `${b.pedidos_compra.numero_nota}/${b.numero}` : b.numero}`
        + (Number(b.valor_pago) > Number(b.valor) ? ` (juros ${moeda(Number(b.valor_pago) - Number(b.valor))})` : '') })),
  ].sort((a, b) => (a.pago_em < b.pago_em ? -1 : a.pago_em > b.pago_em ? 1 : 0))
  const fat = vendas.reduce((s, v) => s + Number(v.total), 0)
  const cmv = vendas.reduce((s, v) => s + v.venda_itens.reduce((x, i) => x + Number(i.quantidade) * Number(i.custo_unitario || 0), 0), 0)
  const bruto = fat - cmv
  const totDesp = despesas.reduce((s, d) => s + totalDespesa(d), 0)       // valor + juros (v22)
  const despPagas = despesas.filter((d) => d.pago).reduce((s, d) => s + totalDespesa(d), 0)
  const liquido = bruto - totDesp
  const totRec = recebimentos.reduce((s, r) => s + Number(r.valor), 0)
  const totForn = pedidos.reduce((s, p) => s + Number(p.valor_pago), 0)

  const porForma = {}
  vendas.forEach((v) => {
    const k = nomePagamento(v)
    porForma[k] = porForma[k] || { n: 0, total: 0 }
    porForma[k].n++; porForma[k].total += Number(v.total)
  })
  const porCategoria = {}
  despesas.forEach((d) => {
    porCategoria[d.categoria] = porCategoria[d.categoria] || { n: 0, total: 0 }
    porCategoria[d.categoria].n++; porCategoria[d.categoria].total += totalDespesa(d)
  })

  // ---------- documento
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const L = 14, R = 196, LARG = R - L
  let y = 16

  doc.setFont('helvetica', 'bold'); doc.setFontSize(17); doc.setTextColor(...ESCURO)
  doc.text(tx(LOJA.nome), L, y)
  doc.setFontSize(12); doc.text('Relatório financeiro', R, y, { align: 'right' })
  y += 6
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(...CINZA)
  doc.text(tx(`${LOJA.razaoSocial} · ${LOJA.documento}`), L, y)
  doc.text(tx(`Gerado em ${quando(new Date())}`), R, y, { align: 'right' })
  y += 4
  doc.setDrawColor(...ESCURO); doc.setLineWidth(0.6); doc.line(L, y, R, y)
  y += 8
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(...ESCURO)
  doc.text(tx(`Período: ${dataCurta(de)} a ${dataCurta(ate)}`), L, y)
  y += 4

  const base = {
    margin: { left: L, right: 210 - R, top: 14, bottom: 16 },
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 1.8, textColor: ESCURO, lineColor: [215, 213, 207], lineWidth: 0.1 },
    headStyles: { fillColor: ESCURO, textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 249, 246] },
    theme: 'grid',
  }
  const proxY = (gap = 8) => doc.lastAutoTable.finalY + gap
  function secao(titulo, sub) {
    if (y > 260) { doc.addPage(); y = 18 }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...ESCURO)
    doc.text(tx(titulo), L, y)
    if (sub) { doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...CINZA); doc.text(tx(sub), R, y, { align: 'right' }) }
    y += 2.5
  }
  function vazio(texto) {
    doc.setFont('helvetica', 'italic'); doc.setFontSize(9); doc.setTextColor(...CINZA)
    doc.text(tx(texto), L, y + 4)
    y += 12
  }

  // ---------- 1. resumo
  y += 4
  const destaque = (cor) => ({ fontStyle: 'bold', textColor: cor })
  autoTable(doc, {
    ...base, startY: y, theme: 'plain',
    styles: { ...base.styles, fontSize: 10.5, cellPadding: 2.2, lineWidth: 0 },
    columnStyles: { 0: { cellWidth: 120 }, 1: { halign: 'right' } },
    body: [
      [tx(`Vendas (${plural(vendas.length, 'venda', 'vendas')})`), m(fat)],
      ['(-) Custo das peças vendidas', m(cmv)],
      [{ content: tx(`(=) Lucro bruto · margem ${pct(fat ? bruto / fat : NaN, '-')}`), styles: { fontStyle: 'bold' } }, { content: sinal(bruto), styles: { fontStyle: 'bold' } }],
      [tx(`(-) Despesas da loja (${plural(despesas.length, 'despesa', 'despesas')}; pagas ${moeda(despPagas)})`), m(totDesp)],
      [{ content: tx(`(=) LUCRO LÍQUIDO · margem ${pct(fat ? liquido / fat : NaN, '-')}`), styles: { ...destaque(liquido >= 0 ? VERDE : VERMELHO), fillColor: FUNDO, fontSize: 12 } },
        { content: sinal(liquido), styles: { ...destaque(liquido >= 0 ? VERDE : VERMELHO), fillColor: FUNDO, fontSize: 12 } }],
      [{ content: 'Dinheiro que entrou e saiu no período', colSpan: 2, styles: { fontStyle: 'bold', fontSize: 9, textColor: CINZA, cellPadding: { top: 4, bottom: 1, left: 2.2 } } }],
      [tx(`Recebido de contas a receber (${recebimentos.length})`), m(totRec)],
      [tx(`Pago a fornecedores — pedidos e boletos (${pedidos.length})`), m(totForn)],
    ],
  })
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.8); doc.setTextColor(...CINZA)
  doc.text(tx('O custo das peças entra no lucro quando a peça é vendida; o pagamento ao fornecedor aparece só no movimento de dinheiro.'), L, proxY(3))
  y = proxY(11)

  // ---------- 2. por forma e por categoria (lado a lado)
  const meia = (LARG - 6) / 2
  if (y > 210) { doc.addPage(); y = 18 }   // as duas tabelas lado a lado começam na mesma página
  const yLado = y
  secao('Vendas por pagamento')
  autoTable(doc, {
    ...base, startY: y, tableWidth: meia,
    head: [['Pagamento', 'Vendas', 'Total']],
    columnStyles: { 1: { halign: 'right', cellWidth: 16 }, 2: { halign: 'right', cellWidth: 28 } },
    body: Object.entries(porForma).sort((a, b) => b[1].total - a[1].total).map(([k, x]) => [tx(k), x.n, m(x.total)])
      .concat([[{ content: 'Total', styles: { fontStyle: 'bold' } }, { content: vendas.length, styles: { fontStyle: 'bold' } }, { content: m(fat), styles: { fontStyle: 'bold' } }]]),
  })
  const fimEsq = doc.lastAutoTable.finalY
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...ESCURO)
  doc.text('Despesas por categoria', L + meia + 6, yLado)
  autoTable(doc, {
    ...base, startY: yLado + 2.5, tableWidth: meia, margin: { left: L + meia + 6, right: 210 - R, top: 14, bottom: 16 },
    head: [['Categoria', 'Qtd', 'Total', '%']],
    columnStyles: { 1: { halign: 'right', cellWidth: 11 }, 2: { halign: 'right', cellWidth: 26 }, 3: { halign: 'right', cellWidth: 13 } },
    body: Object.entries(porCategoria).sort((a, b) => b[1].total - a[1].total)
      .map(([k, x]) => [tx(k), x.n, m(x.total), pct(totDesp ? x.total / totDesp : NaN, '-')])
      .concat([[{ content: 'Total', styles: { fontStyle: 'bold' } }, { content: despesas.length, styles: { fontStyle: 'bold' } }, { content: m(totDesp), styles: { fontStyle: 'bold' } }, '']]),
  })
  y = Math.max(fimEsq, doc.lastAutoTable.finalY) + 10

  // ---------- 3. vendas com as peças
  secao('Vendas do período — peça por peça', plural(vendas.length, 'venda', 'vendas'))
  if (!vendas.length) vazio('Nenhuma venda no período.')
  else {
    const corpo = []
    vendas.forEach((v) => {
      const partes = [`Venda #${v.id}`, quando(v.criado_em), v.clientes?.nome || 'Consumidor', nomePagamento(v)]
      if (v.vencimento && (v.forma_pagamento === 'prazo' || v.forma_pagamento === 'boleto')) partes.push(`vence ${dataCurta(v.vencimento)}`)
      if (v.vendedor?.nome) partes.push(`vendedor ${v.vendedor.nome}`)
      corpo.push([
        { content: tx(partes.join('  ·  ')), colSpan: 4, styles: { fontStyle: 'bold', fillColor: FUNDO } },
        { content: m(v.total), styles: { fontStyle: 'bold', fillColor: FUNDO, halign: 'right' } },
      ])
      v.venda_itens.forEach((i) => corpo.push([
        tx(i.produtos?.codigo || ''), tx(i.produtos?.descricao || ''), qtd(i.quantidade), m(i.preco_unitario),
        m(Number(i.quantidade) * Number(i.preco_unitario)),
      ]))
      if (Number(v.desconto) > 0) corpo.push([{ content: 'Desconto', colSpan: 4, styles: { textColor: CINZA, halign: 'right' } }, { content: '- ' + m(v.desconto), styles: { textColor: CINZA } }])
    })
    corpo.push([{ content: 'Total vendido', colSpan: 4, styles: { fontStyle: 'bold', halign: 'right' } }, { content: m(fat), styles: { fontStyle: 'bold' } }])
    autoTable(doc, {
      ...base, startY: y, alternateRowStyles: {},
      head: [['Código', 'Peça', 'Qtd', 'Preço un.', 'Total']],
      columnStyles: { 0: { cellWidth: 26 }, 2: { halign: 'right', cellWidth: 14 }, 3: { halign: 'right', cellWidth: 26 }, 4: { halign: 'right', cellWidth: 28 } },
      body: corpo,
    })
    y = proxY(10)
  }

  // ---------- 4. despesas
  secao('Despesas do período — uma por uma', plural(despesas.length, 'despesa', 'despesas'))
  if (!despesas.length) vazio('Nenhuma despesa lançada no período.')
  else {
    autoTable(doc, {
      ...base, startY: y,
      head: [['Data', 'Descrição', 'Categoria', 'Valor', 'Situação']],
      columnStyles: { 0: { cellWidth: 20 }, 2: { cellWidth: 34 }, 3: { halign: 'right', cellWidth: 26 }, 4: { cellWidth: 40 } },
      body: despesas.map((d) => [
        dataCurta(d.data), tx(d.descricao + (d.observacao ? ` (${d.observacao})` : '')), tx(d.categoria),
        Number(d.juros) > 0 ? tx(`${moeda(totalDespesa(d))}\n(juros ${moeda(d.juros)})`) : m(d.valor),
        { content: tx(d.pago ? `pago ${dataCurta(d.pago_em)}${d.pago_conta_bancaria_id ? ' · ' + (nomeBanco[d.pago_conta_bancaria_id] || 'banco') : ''}` : 'a pagar'),
          styles: { textColor: d.pago ? VERDE : VERMELHO } },
      ]).concat([[{ content: 'Total', colSpan: 3, styles: { fontStyle: 'bold', halign: 'right' } }, { content: m(totDesp), styles: { fontStyle: 'bold' } }, '']]),
    })
    y = proxY(10)
  }

  // ---------- 5. fornecedores pagos
  secao('Pagamentos a fornecedores (pedidos e boletos)', plural(pedidos.length, 'pagamento', 'pagamentos'))
  if (!pedidos.length) vazio('Nenhum pedido de compra pago no período.')
  else {
    autoTable(doc, {
      ...base, startY: y,
      head: [['Data', 'Pedido', 'Fornecedor', 'Banco', 'Valor']],
      columnStyles: { 0: { cellWidth: 20 }, 1: { cellWidth: 34 }, 4: { halign: 'right', cellWidth: 28 } },
      body: pedidos.map((p) => [dataCurta(p.pago_em), tx(p.ref), tx(p.fornecedor || '-'), tx(p.banco || '-'), m(p.valor_pago)])
        .concat([[{ content: 'Total', colSpan: 4, styles: { fontStyle: 'bold', halign: 'right' } }, { content: m(totForn), styles: { fontStyle: 'bold' } }]]),
    })
    y = proxY(10)
  }

  // ---------- 6. recebimentos
  secao('Recebimentos de contas a receber', plural(recebimentos.length, 'recebimento', 'recebimentos'))
  if (!recebimentos.length) vazio('Nenhum recebimento no período.')
  else {
    autoTable(doc, {
      ...base, startY: y,
      head: [['Data', 'Venda', 'Cliente', 'Forma', 'Valor']],
      columnStyles: { 0: { cellWidth: 20 }, 1: { cellWidth: 18 }, 4: { halign: 'right', cellWidth: 28 } },
      body: recebimentos.map((r) => [
        dataCurta(r.recebido_em), r.contas_receber?.venda_id ? `#${r.contas_receber.venda_id}` : '-',
        tx(r.contas_receber?.clientes?.nome || '-'),
        tx((FORMAS_PAGAMENTO[r.forma] || r.forma) + (r.banco?.nome ? ' · ' + r.banco.nome : '')), m(r.valor),
      ]).concat([[{ content: 'Total', colSpan: 4, styles: { fontStyle: 'bold', halign: 'right' } }, { content: m(totRec), styles: { fontStyle: 'bold' } }]]),
    })
    y = proxY(10)
  }

  // ---------- 7. posição hoje
  secao(`Situação das contas hoje (${dataCurta(posicao.hoje)})`)
  const p = posicao
  autoTable(doc, {
    ...base, startY: y, theme: 'plain',
    styles: { ...base.styles, fontSize: 10.5, cellPadding: 2.2, lineWidth: 0 },
    columnStyles: { 0: { cellWidth: 120 }, 1: { halign: 'right' } },
    body: [
      [tx(`Contas a receber em aberto (${p.receber.length})${p.receberVencido > 0 ? ` · ${moeda(p.receberVencido)} vencido` : ''}`), m(p.totalReceber)],
      [tx(`Contas a pagar: despesas (${p.despesas.length})${p.pagarVencido > 0 ? ` · ${moeda(p.pagarVencido)} atrasado` : ''}`), m(p.totalDespesas)],
      [tx(`Contas a pagar: fornecedores (${p.pedidos.length} ${p.pedidos.length === 1 ? 'pedido' : 'pedidos'})`), m(p.totalPedidos)],
      [{ content: 'Total a pagar', styles: { fontStyle: 'bold' } }, { content: m(p.totalPagar), styles: { fontStyle: 'bold' } }],
      [{ content: tx(`DIFERENÇA (receber - pagar)${p.diferenca < 0 ? ' · falta dinheiro' : ''}`), styles: { ...destaque(p.diferenca >= 0 ? VERDE : VERMELHO), fillColor: FUNDO, fontSize: 12 } },
        { content: sinal(p.diferenca), styles: { ...destaque(p.diferenca >= 0 ? VERDE : VERMELHO), fillColor: FUNDO, fontSize: 12 } }],
    ],
  })

  // ---------- rodapé em todas as páginas
  const n = doc.getNumberOfPages()
  for (let i = 1; i <= n; i++) {
    doc.setPage(i)
    doc.setDrawColor(200); doc.setLineWidth(0.2); doc.line(L, 286, R, 286)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...CINZA)
    doc.text(tx(`${LOJA.nome} · relatório de ${dataCurta(de)} a ${dataCurta(ate)}`), L, 290)
    doc.text(`Página ${i} de ${n}`, R, 290, { align: 'right' })
  }

  const nome = `relatorio-financeiro-${de}-a-${ate}.pdf`
  doc.save(nome)
  return nome
}
