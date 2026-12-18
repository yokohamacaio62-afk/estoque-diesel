/*
 * gerarPedidoPDF.js
 * =================
 * PEDIDO DE COMPRA EM PDF, para mandar ao fornecedor (WhatsApp, e-mail) ou guardar.
 * Leva: dados da loja, nº e data do pedido, fornecedor, "URGENTE" (se marcado) e as peças com o
 * CÓDIGO INTERNO, descrição, quantidade e unidade. Sem preço: o fornecedor confirma preço e prazo.
 * Usa jspdf + jspdf-autotable, baixados só quando alguém pede o PDF (import dinâmico).
 */
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { LOJA } from './config.js'
import { tx, ESCURO, CINZA, VERMELHO } from './pdfBase.js'
import { qtd } from './formatos.js'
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

// Devolve o PDF como arquivo (File), pronto para compartilhar ou baixar.
export function gerarPedidoPDF(pedido) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const margemEsquerda = 14,
    margemDireita = 196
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
    margin: { left: margemEsquerda, right: 210 - margemDireita, bottom: 16 },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 10,
      cellPadding: 2.4,
      textColor: ESCURO,
      lineColor: [215, 213, 207],
      lineWidth: 0.1,
    },
    headStyles: { fillColor: ESCURO, textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 249, 246] },
    columnStyles: {
      0: { cellWidth: 32, font: 'courier', fontStyle: 'bold' },
      2: { cellWidth: 20, halign: 'right' },
      3: { cellWidth: 14, halign: 'center' },
    },
    head: [['Código', 'Descrição', 'Qtd', 'Un']],
    body: pedido.pedido_itens.map((i) => [
      tx(i.produtos?.codigo || '-'),
      tx(i.produtos?.descricao || '-'),
      tx(qtd(i.quantidade)),
      tx(i.produtos?.unidade || 'UN'),
    ]),
  })
  y = doc.lastAutoTable.finalY + 8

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
  doc.text(tx('Por favor, confirme preço e prazo de entrega. Obrigado!'), margemEsquerda, y + 2)

  const blob = doc.output('blob')
  return new File([blob], nomeArquivoPedido(pedido), { type: 'application/pdf' })
}
