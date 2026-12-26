/*
 * gerarPedidoPDF.js
 * =================
 * PEDIDO DE COMPRA EM PDF, para mandar ao fornecedor (WhatsApp, e-mail) ou guardar.
 * Leva: dados da loja, nº e data do pedido, fornecedor, "URGENTE" (se marcado) e as peças com o
 * CÓDIGO INTERNO, descrição, NCM, CST, CFOP, quantidade, unidade, preço, % ICMS, % IPI e total
 * (v26: o fornecedor já emite a nota com esses dados). No fim: produtos + IPI = total do pedido.
 * Folha A4 DEITADA, para caberem as colunas fiscais.
 * Usa jspdf + jspdf-autotable, baixados só quando alguém pede o PDF (import dinâmico).
 */
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { LOJA } from './config.js'
import { tx, ESCURO, CINZA, VERMELHO } from './pdfBase.js'
import { aliquota, moeda, qtd } from './formatos.js'
import { formatarCFOP, formatarNCM } from './documentos.js'
import { fiscalDoItem, totaisPedido, valoresDoItem } from './fiscalPedido.js'
import { quando, diaMes } from './datas.js'

const limparNome = (texto) =>
  String(texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
    .slice(0, 40)

/** Nome do arquivo: pedido-12-freios-cia-atacado.pdf */
export const nomeArquivoPedido = (p) =>
  `pedido-${p.id}${p.fornecedores?.nome ? '-' + limparNome(p.fornecedores.nome) : ''}.pdf`

// largura e alinhamento de cada coluna da tabela (folha deitada: 273 mm úteis)
const COLUNAS = {
  0: { cellWidth: 28, font: 'courier', fontStyle: 'bold' },
  2: { cellWidth: 22, halign: 'center' },
  3: { cellWidth: 12, halign: 'center' },
  4: { cellWidth: 14, halign: 'center' },
  5: { cellWidth: 14, halign: 'right' },
  6: { cellWidth: 11, halign: 'center' },
  7: { cellWidth: 25, halign: 'right' },
  8: { cellWidth: 14, halign: 'right' },
  9: { cellWidth: 14, halign: 'right' },
  10: { cellWidth: 26, halign: 'right', fontStyle: 'bold' },
}

// Devolve o PDF como arquivo (File), pronto para compartilhar ou baixar.
export function gerarPedidoPDF(pedido) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' })
  const larguraFolha = 297
  const margemEsquerda = 12,
    margemDireita = larguraFolha - 12
  let y = 18

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.setTextColor(...ESCURO)
  doc.text(tx(LOJA.nome), margemEsquerda, y)
  doc.setFontSize(13)
  doc.text(tx(`Pedido de compra #${pedido.id}`), margemDireita, y, { align: 'right' })
  y += 6
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(...CINZA)
  doc.text(tx(`${LOJA.razaoSocial} · ${LOJA.documento}`), margemEsquerda, y)
  doc.text(tx(quando(pedido.enviado_em || pedido.criado_em)), margemDireita, y, { align: 'right' })
  y += 4.5
  doc.text(tx(`${LOJA.endereco} · ${LOJA.telefone}`), margemEsquerda, y)
  y += 4
  doc.setDrawColor(...ESCURO)
  doc.setLineWidth(0.6)
  doc.line(margemEsquerda, y, margemDireita, y)
  y += 8

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(...CINZA)
  doc.text('Fornecedor', margemEsquerda, y)
  y += 5.5
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12.5)
  doc.setTextColor(...ESCURO)
  doc.text(tx(pedido.fornecedores?.nome || '-'), margemEsquerda, y)
  if (pedido.fornecedores?.contato) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(10)
    doc.setTextColor(...CINZA)
    doc.text(tx(`A/C ${pedido.fornecedores.contato}`), margemDireita, y, { align: 'right' })
  }
  y += 4

  if (pedido.marcador === 'urgente') {
    y += 3
    doc.setFillColor(...VERMELHO)
    doc.roundedRect(margemEsquerda, y, margemDireita - margemEsquerda, 9, 1.5, 1.5, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11)
    doc.setTextColor(255, 255, 255)
    doc.text(
      tx(`URGENTE${pedido.marcador_data ? ` — precisamos até ${diaMes(pedido.marcador_data)}` : ''}`),
      margemEsquerda + 4,
      y + 6,
    )
    y += 12
  }

  autoTable(doc, {
    startY: y + 3,
    margin: { left: margemEsquerda, right: larguraFolha - margemDireita, bottom: 16 },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 9,
      cellPadding: 2,
      textColor: ESCURO,
      lineColor: [215, 213, 207],
      lineWidth: 0.1,
    },
    headStyles: { fillColor: ESCURO, textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 249, 246] },
    columnStyles: COLUNAS,
    head: [['Código', 'Descrição', 'NCM', 'CST', 'CFOP', 'Qtd', 'Un', 'Preço un.', 'ICMS', 'IPI', 'Total']],
    // os títulos das colunas de número ficam alinhados como os valores
    didParseCell: (dados) => {
      if (dados.section === 'head') dados.cell.styles.halign = COLUNAS[dados.column.index]?.halign || 'left'
    },
    body: pedido.pedido_itens.map((i) => {
      const fiscal = fiscalDoItem(i)
      const valores = valoresDoItem(i)
      return [
        tx(i.produtos?.codigo || '-'),
        tx(i.produtos?.descricao || '-'),
        formatarNCM(fiscal.ncm) || '-',
        fiscal.cst || '-',
        formatarCFOP(fiscal.cfop) || '-',
        tx(qtd(i.quantidade)),
        tx(i.produtos?.unidade || 'UN'),
        valores ? tx(moeda(i.custo_unitario)) : '-',
        tx(aliquota(fiscal.icms_pct, '-')),
        tx(aliquota(fiscal.ipi_pct, '-')),
        valores ? tx(moeda(valores.produtos)) : '-',
      ]
    }),
  })
  y = doc.lastAutoTable.finalY + 6

  // totais (à direita): produtos + IPI = total do pedido
  const totais = totaisPedido(pedido.pedido_itens)
  if (totais.produtos > 0) {
    const linhasTotal = [
      ['Produtos', moeda(totais.produtos)],
      ...(totais.ipi > 0 ? [['IPI', moeda(totais.ipi)]] : []),
      ['Total do pedido', moeda(totais.total)],
    ]
    doc.setFontSize(10)
    linhasTotal.forEach(([rotulo, valor], k) => {
      const ultima = k === linhasTotal.length - 1
      doc.setFont('helvetica', ultima ? 'bold' : 'normal')
      doc.setTextColor(...(ultima ? ESCURO : CINZA))
      if (ultima) {
        doc.setFontSize(12)
        doc.setDrawColor(...ESCURO)
        doc.setLineWidth(0.3)
        doc.line(margemDireita - 75, y - 4.2, margemDireita, y - 4.2)
      }
      doc.text(tx(rotulo), margemDireita - 40, y, { align: 'right' })
      doc.text(tx(valor), margemDireita, y, { align: 'right' })
      y += ultima ? 7 : 5.5
    })
  }
  if (totais.semPreco > 0) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9.5)
    doc.setTextColor(...CINZA)
    doc.text(
      tx(
        `${totais.semPreco === 1 ? '1 peça sem preço' : `${totais.semPreco} peças sem preço`}: por favor, informe o valor.`,
      ),
      margemEsquerda,
      y,
    )
    y += 6
  }
  y += 2

  if (pedido.observacao) {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10)
    doc.setTextColor(...ESCURO)
    doc.text('Observação', margemEsquerda, y)
    doc.setFont('helvetica', 'normal')
    doc.text(doc.splitTextToSize(tx(pedido.observacao), margemDireita - margemEsquerda), margemEsquerda, y + 5)
    y += 5 + doc.splitTextToSize(tx(pedido.observacao), margemDireita - margemEsquerda).length * 5 + 3
  }
  doc.setFont('helvetica', 'italic')
  doc.setFontSize(9.5)
  doc.setTextColor(...CINZA)
  doc.text(
    tx(
      totais.semPreco === 0
        ? 'Por favor, confirme o prazo de entrega e emita a nota com os dados acima. Obrigado!'
        : 'Por favor, confirme preço e prazo de entrega. Obrigado!',
    ),
    margemEsquerda,
    y + 2,
  )

  const blob = doc.output('blob')
  return new File([blob], nomeArquivoPedido(pedido), { type: 'application/pdf' })
}
