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
import { moeda, qtd, plural, pct } from './formatos.js'
import { quando, dataCurta, periodoISO } from './datas.js'
import { nomePagamento, FORMAS_PAGAMENTO } from './regras.js'
import { carregarPosicao } from './contas.js'
import { totalDespesa } from './despesas.js'

const reais = (v) => tx(moeda(v))
const sinal = (v) => (v < 0 ? '- ' : '') + reais(Math.abs(v))

/** Busca os dados do período (de/até, "AAAA-MM-DD"), monta o relatório financeiro em PDF e baixa. */
export async function gerarRelatorioPDF({ de, ate }) {
  // ---------- dados
  const [inicio, fim] = periodoISO(de, ate)
  const [vendas, despesas, pedidosInteiros, boletos, recebimentos, posicao, bancos] = await Promise.all([
    buscarTudo(() =>
      supabase
        .from('vendas')
        .select(
          'id, criado_em, subtotal, desconto, total, forma_pagamento, vencimento, clientes(nome), ' +
            'vendedor:perfis!vendas_usuario_id_fkey(nome), banco:contas_bancarias(nome), ' +
            'venda_itens(quantidade, preco_unitario, custo_unitario, produtos(codigo, descricao))',
        )
        .eq('status', 'concluida')
        .gte('criado_em', inicio)
        .lt('criado_em', fim)
        .order('criado_em'),
    ),
    buscarTudo(() => supabase.from('despesas').select('*').gte('data', de).lte('data', ate).order('data')),
    // pedido pago de uma vez (com banco). Pedido pago em boletos entra boleto por boleto, logo abaixo.
    buscarTudo(() =>
      supabase
        .from('pedidos_compra')
        .select('id, pago_em, valor_pago, fornecedores(nome), banco_pago:contas_bancarias(nome)')
        .not('pago_em', 'is', null)
        .not('pago_conta_bancaria_id', 'is', null)
        .gte('pago_em', de)
        .lte('pago_em', ate)
        .order('pago_em'),
    ),
    buscarTudo(() =>
      supabase
        .from('pedido_parcelas')
        .select(
          'numero, valor, pago_em, valor_pago, banco:contas_bancarias(nome), pedidos_compra(id, numero_nota, fornecedores(nome))',
        )
        .not('pago_em', 'is', null)
        .gte('pago_em', de)
        .lte('pago_em', ate)
        .order('pago_em'),
    ).catch(() => []), // sem a v21: sem boletos
    buscarTudo(() =>
      supabase
        .from('recebimentos')
        .select('valor, forma, recebido_em, banco:contas_bancarias(nome), contas_receber(venda_id, clientes(nome))')
        .gte('recebido_em', de)
        .lte('recebido_em', ate)
        .order('recebido_em'),
    ),
    carregarPosicao(),
    buscarTudo(() => supabase.from('contas_bancarias').select('id, nome')),
  ])
  const nomeBanco = Object.fromEntries(bancos.map((b) => [b.id, b.nome]))

  // ---------- contas
  const pedidos = [
    ...pedidosInteiros.map((p) => ({
      pago_em: p.pago_em,
      ref: `#${p.id}`,
      fornecedor: p.fornecedores?.nome,
      banco: p.banco_pago?.nome,
      valor_pago: p.valor_pago,
    })),
    ...boletos.map((boleto) => ({
      pago_em: boleto.pago_em,
      fornecedor: boleto.pedidos_compra?.fornecedores?.nome,
      banco: boleto.banco?.nome,
      valor_pago: boleto.valor_pago,
      ref:
        `#${boleto.pedidos_compra?.id} bol. ${boleto.pedidos_compra?.numero_nota ? `${boleto.pedidos_compra.numero_nota}/${boleto.numero}` : boleto.numero}` +
        (Number(boleto.valor_pago) > Number(boleto.valor)
          ? ` (juros ${moeda(Number(boleto.valor_pago) - Number(boleto.valor))})`
          : ''),
    })),
  ].sort((a, b) => (a.pago_em < b.pago_em ? -1 : a.pago_em > b.pago_em ? 1 : 0))
  const faturamento = vendas.reduce((s, v) => s + Number(v.total), 0)
  const cmv = vendas.reduce(
    (s, v) => s + v.venda_itens.reduce((x, i) => x + Number(i.quantidade) * Number(i.custo_unitario || 0), 0),
    0,
  )
  const bruto = faturamento - cmv
  const totDesp = despesas.reduce((s, d) => s + totalDespesa(d), 0) // valor + juros (v22)
  const despPagas = despesas.filter((d) => d.pago).reduce((s, d) => s + totalDespesa(d), 0)
  const liquido = bruto - totDesp
  const totRec = recebimentos.reduce((s, r) => s + Number(r.valor), 0)
  const totForn = pedidos.reduce((s, p) => s + Number(p.valor_pago), 0)

  const porForma = {}
  vendas.forEach((venda) => {
    const forma = nomePagamento(venda)
    porForma[forma] = porForma[forma] || { n: 0, total: 0 }
    porForma[forma].n++
    porForma[forma].total += Number(venda.total)
  })
  const porCategoria = {}
  despesas.forEach((despesa) => {
    porCategoria[despesa.categoria] = porCategoria[despesa.categoria] || { n: 0, total: 0 }
    porCategoria[despesa.categoria].n++
    porCategoria[despesa.categoria].total += totalDespesa(despesa)
  })

  // ---------- documento
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const margemEsquerda = 14,
    margemDireita = 196,
    larguraUtil = margemDireita - margemEsquerda
  let y = 16

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(17)
  doc.setTextColor(...ESCURO)
  doc.text(tx(LOJA.nome), margemEsquerda, y)
  doc.setFontSize(12)
  doc.text('Relatório financeiro', margemDireita, y, { align: 'right' })
  y += 6
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  doc.setTextColor(...CINZA)
  doc.text(tx(`${LOJA.razaoSocial} · ${LOJA.documento}`), margemEsquerda, y)
  doc.text(tx(`Gerado em ${quando(new Date())}`), margemDireita, y, { align: 'right' })
  y += 4
  doc.setDrawColor(...ESCURO)
  doc.setLineWidth(0.6)
  doc.line(margemEsquerda, y, margemDireita, y)
  y += 8
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.setTextColor(...ESCURO)
  doc.text(tx(`Período: ${dataCurta(de)} a ${dataCurta(ate)}`), margemEsquerda, y)
  y += 4

  const base = {
    margin: { left: margemEsquerda, right: 210 - margemDireita, top: 14, bottom: 16 },
    styles: {
      font: 'helvetica',
      fontSize: 9,
      cellPadding: 1.8,
      textColor: ESCURO,
      lineColor: [215, 213, 207],
      lineWidth: 0.1,
    },
    headStyles: { fillColor: ESCURO, textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 249, 246] },
    theme: 'grid',
  }
  const proxY = (espaco = 8) => doc.lastAutoTable.finalY + espaco
  function secao(titulo, subtitulo) {
    if (y > 260) {
      doc.addPage()
      y = 18
    }
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(12)
    doc.setTextColor(...ESCURO)
    doc.text(tx(titulo), margemEsquerda, y)
    if (subtitulo) {
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8.5)
      doc.setTextColor(...CINZA)
      doc.text(tx(subtitulo), margemDireita, y, { align: 'right' })
    }
    y += 2.5
  }
  function vazio(texto) {
    doc.setFont('helvetica', 'italic')
    doc.setFontSize(9)
    doc.setTextColor(...CINZA)
    doc.text(tx(texto), margemEsquerda, y + 4)
    y += 12
  }

  // ---------- 1. resumo
  y += 4
  const destaque = (cor) => ({ fontStyle: 'bold', textColor: cor })
  autoTable(doc, {
    ...base,
    startY: y,
    theme: 'plain',
    styles: { ...base.styles, fontSize: 10.5, cellPadding: 2.2, lineWidth: 0 },
    columnStyles: { 0: { cellWidth: 120 }, 1: { halign: 'right' } },
    body: [
      [tx(`Vendas (${plural(vendas.length, 'venda', 'vendas')})`), reais(faturamento)],
      ['(-) Custo das peças vendidas', reais(cmv)],
      [
        {
          content: tx(`(=) Lucro bruto · margem ${pct(faturamento ? bruto / faturamento : NaN, '-')}`),
          styles: { fontStyle: 'bold' },
        },
        { content: sinal(bruto), styles: { fontStyle: 'bold' } },
      ],
      [
        tx(`(-) Despesas da loja (${plural(despesas.length, 'despesa', 'despesas')}; pagas ${moeda(despPagas)})`),
        reais(totDesp),
      ],
      [
        {
          content: tx(`(=) LUCRO LÍQUIDO · margem ${pct(faturamento ? liquido / faturamento : NaN, '-')}`),
          styles: { ...destaque(liquido >= 0 ? VERDE : VERMELHO), fillColor: FUNDO, fontSize: 12 },
        },
        {
          content: sinal(liquido),
          styles: { ...destaque(liquido >= 0 ? VERDE : VERMELHO), fillColor: FUNDO, fontSize: 12 },
        },
      ],
      [
        {
          content: 'Dinheiro que entrou e saiu no período',
          colSpan: 2,
          styles: { fontStyle: 'bold', fontSize: 9, textColor: CINZA, cellPadding: { top: 4, bottom: 1, left: 2.2 } },
        },
      ],
      [tx(`Recebido de contas a receber (${recebimentos.length})`), reais(totRec)],
      [tx(`Pago a fornecedores — pedidos e boletos (${pedidos.length})`), reais(totForn)],
    ],
  })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.8)
  doc.setTextColor(...CINZA)
  doc.text(
    tx(
      'O custo das peças entra no lucro quando a peça é vendida; o pagamento ao fornecedor aparece só no movimento de dinheiro.',
    ),
    margemEsquerda,
    proxY(3),
  )
  y = proxY(11)

  // ---------- 2. por forma e por categoria (lado a lado)
  const meia = (larguraUtil - 6) / 2
  if (y > 210) {
    doc.addPage()
    y = 18
  } // as duas tabelas lado a lado começam na mesma página
  const yLado = y
  secao('Vendas por pagamento')
  autoTable(doc, {
    ...base,
    startY: y,
    tableWidth: meia,
    head: [['Pagamento', 'Vendas', 'Total']],
    columnStyles: { 1: { halign: 'right', cellWidth: 16 }, 2: { halign: 'right', cellWidth: 28 } },
    body: Object.entries(porForma)
      .sort((a, b) => b[1].total - a[1].total)
      .map(([k, x]) => [tx(k), x.n, reais(x.total)])
      .concat([
        [
          { content: 'Total', styles: { fontStyle: 'bold' } },
          { content: vendas.length, styles: { fontStyle: 'bold' } },
          { content: reais(faturamento), styles: { fontStyle: 'bold' } },
        ],
      ]),
  })
  const fimEsq = doc.lastAutoTable.finalY
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.setTextColor(...ESCURO)
  doc.text('Despesas por categoria', margemEsquerda + meia + 6, yLado)
  autoTable(doc, {
    ...base,
    startY: yLado + 2.5,
    tableWidth: meia,
    margin: { left: margemEsquerda + meia + 6, right: 210 - margemDireita, top: 14, bottom: 16 },
    head: [['Categoria', 'Qtd', 'Total', '%']],
    columnStyles: {
      1: { halign: 'right', cellWidth: 11 },
      2: { halign: 'right', cellWidth: 26 },
      3: { halign: 'right', cellWidth: 13 },
    },
    body: Object.entries(porCategoria)
      .sort((a, b) => b[1].total - a[1].total)
      .map(([k, x]) => [tx(k), x.n, reais(x.total), pct(totDesp ? x.total / totDesp : NaN, '-')])
      .concat([
        [
          { content: 'Total', styles: { fontStyle: 'bold' } },
          { content: despesas.length, styles: { fontStyle: 'bold' } },
          { content: reais(totDesp), styles: { fontStyle: 'bold' } },
          '',
        ],
      ]),
  })
  y = Math.max(fimEsq, doc.lastAutoTable.finalY) + 10

  // ---------- 3. vendas com as peças
  secao('Vendas do período — peça por peça', plural(vendas.length, 'venda', 'vendas'))
  if (!vendas.length) vazio('Nenhuma venda no período.')
  else {
    const corpo = []
    vendas.forEach((venda) => {
      const partes = [
        `Venda #${venda.id}`,
        quando(venda.criado_em),
        venda.clientes?.nome || 'Consumidor',
        nomePagamento(venda),
      ]
      if (venda.vencimento && (venda.forma_pagamento === 'prazo' || venda.forma_pagamento === 'boleto'))
        partes.push(`vence ${dataCurta(venda.vencimento)}`)
      if (venda.vendedor?.nome) partes.push(`vendedor ${venda.vendedor.nome}`)
      corpo.push([
        { content: tx(partes.join('  ·  ')), colSpan: 4, styles: { fontStyle: 'bold', fillColor: FUNDO } },
        { content: reais(venda.total), styles: { fontStyle: 'bold', fillColor: FUNDO, halign: 'right' } },
      ])
      venda.venda_itens.forEach((i) =>
        corpo.push([
          tx(i.produtos?.codigo || ''),
          tx(i.produtos?.descricao || ''),
          qtd(i.quantidade),
          reais(i.preco_unitario),
          reais(Number(i.quantidade) * Number(i.preco_unitario)),
        ]),
      )
      if (Number(venda.desconto) > 0)
        corpo.push([
          { content: 'Desconto', colSpan: 4, styles: { textColor: CINZA, halign: 'right' } },
          { content: '- ' + reais(venda.desconto), styles: { textColor: CINZA } },
        ])
    })
    corpo.push([
      { content: 'Total vendido', colSpan: 4, styles: { fontStyle: 'bold', halign: 'right' } },
      { content: reais(faturamento), styles: { fontStyle: 'bold' } },
    ])
    autoTable(doc, {
      ...base,
      startY: y,
      alternateRowStyles: {},
      head: [['Código', 'Peça', 'Qtd', 'Preço un.', 'Total']],
      columnStyles: {
        0: { cellWidth: 26 },
        2: { halign: 'right', cellWidth: 14 },
        3: { halign: 'right', cellWidth: 26 },
        4: { halign: 'right', cellWidth: 28 },
      },
      body: corpo,
    })
    y = proxY(10)
  }

  // ---------- 4. despesas
  secao('Despesas do período — uma por uma', plural(despesas.length, 'despesa', 'despesas'))
  if (!despesas.length) vazio('Nenhuma despesa lançada no período.')
  else {
    autoTable(doc, {
      ...base,
      startY: y,
      head: [['Data', 'Descrição', 'Categoria', 'Valor', 'Situação']],
      columnStyles: {
        0: { cellWidth: 20 },
        2: { cellWidth: 34 },
        3: { halign: 'right', cellWidth: 26 },
        4: { cellWidth: 40 },
      },
      body: despesas
        .map((despesa) => [
          dataCurta(despesa.data),
          tx(despesa.descricao + (despesa.observacao ? ` (${despesa.observacao})` : '')),
          tx(despesa.categoria),
          Number(despesa.juros) > 0
            ? tx(`${moeda(totalDespesa(despesa))}\n(juros ${moeda(despesa.juros)})`)
            : reais(despesa.valor),
          {
            content: tx(
              despesa.pago
                ? `pago ${dataCurta(despesa.pago_em)}${despesa.pago_conta_bancaria_id ? ' · ' + (nomeBanco[despesa.pago_conta_bancaria_id] || 'banco') : ''}`
                : 'a pagar',
            ),
            styles: { textColor: despesa.pago ? VERDE : VERMELHO },
          },
        ])
        .concat([
          [
            { content: 'Total', colSpan: 3, styles: { fontStyle: 'bold', halign: 'right' } },
            { content: reais(totDesp), styles: { fontStyle: 'bold' } },
            '',
          ],
        ]),
    })
    y = proxY(10)
  }

  // ---------- 5. fornecedores pagos
  secao('Pagamentos a fornecedores (pedidos e boletos)', plural(pedidos.length, 'pagamento', 'pagamentos'))
  if (!pedidos.length) vazio('Nenhum pedido de compra pago no período.')
  else {
    autoTable(doc, {
      ...base,
      startY: y,
      head: [['Data', 'Pedido', 'Fornecedor', 'Banco', 'Valor']],
      columnStyles: { 0: { cellWidth: 20 }, 1: { cellWidth: 34 }, 4: { halign: 'right', cellWidth: 28 } },
      body: pedidos
        .map((p) => [dataCurta(p.pago_em), tx(p.ref), tx(p.fornecedor || '-'), tx(p.banco || '-'), reais(p.valor_pago)])
        .concat([
          [
            { content: 'Total', colSpan: 4, styles: { fontStyle: 'bold', halign: 'right' } },
            { content: reais(totForn), styles: { fontStyle: 'bold' } },
          ],
        ]),
    })
    y = proxY(10)
  }

  // ---------- 6. recebimentos
  secao('Recebimentos de contas a receber', plural(recebimentos.length, 'recebimento', 'recebimentos'))
  if (!recebimentos.length) vazio('Nenhum recebimento no período.')
  else {
    autoTable(doc, {
      ...base,
      startY: y,
      head: [['Data', 'Venda', 'Cliente', 'Forma', 'Valor']],
      columnStyles: { 0: { cellWidth: 20 }, 1: { cellWidth: 18 }, 4: { halign: 'right', cellWidth: 28 } },
      body: recebimentos
        .map((recebimento) => [
          dataCurta(recebimento.recebido_em),
          recebimento.contas_receber?.venda_id ? `#${recebimento.contas_receber.venda_id}` : '-',
          tx(recebimento.contas_receber?.clientes?.nome || '-'),
          tx(
            (FORMAS_PAGAMENTO[recebimento.forma] || recebimento.forma) +
              (recebimento.banco?.nome ? ' · ' + recebimento.banco.nome : ''),
          ),
          reais(recebimento.valor),
        ])
        .concat([
          [
            { content: 'Total', colSpan: 4, styles: { fontStyle: 'bold', halign: 'right' } },
            { content: reais(totRec), styles: { fontStyle: 'bold' } },
          ],
        ]),
    })
    y = proxY(10)
  }

  // ---------- 7. posição hoje
  secao(`Situação das contas hoje (${dataCurta(posicao.hoje)})`)
  const posicaoContas = posicao
  autoTable(doc, {
    ...base,
    startY: y,
    theme: 'plain',
    styles: { ...base.styles, fontSize: 10.5, cellPadding: 2.2, lineWidth: 0 },
    columnStyles: { 0: { cellWidth: 120 }, 1: { halign: 'right' } },
    body: [
      [
        tx(
          `Contas a receber em aberto (${posicaoContas.receber.length})${posicaoContas.receberVencido > 0 ? ` · ${moeda(posicaoContas.receberVencido)} vencido` : ''}`,
        ),
        reais(posicaoContas.totalReceber),
      ],
      [
        tx(
          `Contas a pagar: despesas (${posicaoContas.despesas.length})${posicaoContas.pagarVencido > 0 ? ` · ${moeda(posicaoContas.pagarVencido)} atrasado` : ''}`,
        ),
        reais(posicaoContas.totalDespesas),
      ],
      [
        tx(
          `Contas a pagar: fornecedores (${posicaoContas.pedidos.length} ${posicaoContas.pedidos.length === 1 ? 'pedido' : 'pedidos'})`,
        ),
        reais(posicaoContas.totalPedidos),
      ],
      [
        { content: 'Total a pagar', styles: { fontStyle: 'bold' } },
        { content: reais(posicaoContas.totalPagar), styles: { fontStyle: 'bold' } },
      ],
      [
        {
          content: tx(`DIFERENÇA (receber - pagar)${posicaoContas.diferenca < 0 ? ' · falta dinheiro' : ''}`),
          styles: { ...destaque(posicaoContas.diferenca >= 0 ? VERDE : VERMELHO), fillColor: FUNDO, fontSize: 12 },
        },
        {
          content: sinal(posicaoContas.diferenca),
          styles: { ...destaque(posicaoContas.diferenca >= 0 ? VERDE : VERMELHO), fillColor: FUNDO, fontSize: 12 },
        },
      ],
    ],
  })

  // ---------- rodapé em todas as páginas
  const totalPaginas = doc.getNumberOfPages()
  for (let pagina = 1; pagina <= totalPaginas; pagina++) {
    doc.setPage(pagina)
    doc.setDrawColor(200)
    doc.setLineWidth(0.2)
    doc.line(margemEsquerda, 286, margemDireita, 286)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...CINZA)
    doc.text(tx(`${LOJA.nome} · relatório de ${dataCurta(de)} a ${dataCurta(ate)}`), margemEsquerda, 290)
    doc.text(`Página ${pagina} de ${totalPaginas}`, margemDireita, 290, { align: 'right' })
  }

  const nome = `relatorio-financeiro-${de}-a-${ate}.pdf`
  doc.save(nome)
  return nome
}
