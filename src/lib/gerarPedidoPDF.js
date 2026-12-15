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
import { qtd, quando, diaMes } from './util.js'

const limparNome = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 40)

export const nomeArquivoPedido = (p) => `pedido-${p.id}${p.fornecedores?.nome ? '-' + limparNome(p.fornecedores.nome) : ''}.pdf`

// Devolve o PDF como arquivo (File), pronto para compartilhar ou baixar.
export function gerarPedidoPDF(p) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const L = 14, R = 196
  let y = 18

  doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.setTextColor(...ESCURO)
  doc.text(tx(LOJA.nome), L, y)
  doc.setFontSize(13)
  doc.text(tx(`Pedido de compra #${p.id}`), R, y, { align: 'right' })
  y += 6
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...CINZA)
  doc.text(tx(`${LOJA.razaoSocial} · ${LOJA.documento}`), L, y)
  doc.text(tx(quando(p.enviado_em || p.criado_em)), R, y, { align: 'right' })
  y += 4.5
  doc.text(tx(`${LOJA.endereco} · ${LOJA.telefone}`), L, y)
  y += 4
  doc.setDrawColor(...ESCURO); doc.setLineWidth(0.6); doc.line(L, y, R, y)
  y += 8

  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...CINZA)
  doc.text('Fornecedor', L, y)
  y += 5.5
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5); doc.setTextColor(...ESCURO)
  doc.text(tx(p.fornecedores?.nome || '-'), L, y)
  if (p.fornecedores?.contato) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...CINZA)
    doc.text(tx(`A/C ${p.fornecedores.contato}`), R, y, { align: 'right' })
  }
  y += 4

  if (p.marcador === 'urgente') {
    y += 3
    doc.setFillColor(...VERMELHO); doc.roundedRect(L, y, R - L, 9, 1.5, 1.5, 'F')
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(255, 255, 255)
    doc.text(tx(`URGENTE${p.marcador_data ? ` — precisamos até ${diaMes(p.marcador_data)}` : ''}`), L + 4, y + 6)
    y += 12
  }

  autoTable(doc, {
    startY: y + 3,
    margin: { left: L, right: 210 - R, bottom: 16 },
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 10, cellPadding: 2.4, textColor: ESCURO, lineColor: [215, 213, 207], lineWidth: 0.1 },
    headStyles: { fillColor: ESCURO, textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 249, 246] },
    columnStyles: { 0: { cellWidth: 32, font: 'courier', fontStyle: 'bold' }, 2: { cellWidth: 20, halign: 'right' }, 3: { cellWidth: 14, halign: 'center' } },
    head: [['Código', 'Descrição', 'Qtd', 'Un']],
    body: p.pedido_itens.map((i) => [tx(i.produtos?.codigo || '-'), tx(i.produtos?.descricao || '-'), tx(qtd(i.quantidade)), tx(i.produtos?.unidade || 'UN')]),
  })
  y = doc.lastAutoTable.finalY + 8

  if (p.observacao) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...ESCURO)
    doc.text('Observação', L, y)
    doc.setFont('helvetica', 'normal')
    doc.text(doc.splitTextToSize(tx(p.observacao), R - L), L, y + 5)
    y += 5 + doc.splitTextToSize(tx(p.observacao), R - L).length * 5 + 3
  }
  doc.setFont('helvetica', 'italic'); doc.setFontSize(9.5); doc.setTextColor(...CINZA)
  doc.text(tx('Por favor, confirme preço e prazo de entrega. Obrigado!'), L, y + 2)

  const blob = doc.output('blob')
  return new File([blob], nomeArquivoPedido(p), { type: 'application/pdf' })
}
