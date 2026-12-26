/*
 * gerarGarantiaPDF.js
 * ===================
 * PDF DA GARANTIA (para emitir a nota de garantia ou mandar ao fornecedor), na folha A4 deitada:
 * - loja, nº e data; fornecedor (nome, CNPJ, endereço);
 * - cabeçalho da nota: CFOP, Destacar ICMS, Incluir despesas no ICMS/IPI, transporte, frete por conta,
 *   NF-e referenciada e o nº da nota de garantia (quando já emitida);
 * - as peças com código, descrição (e o defeito), NCM, CST, quantidade, valor, % ICMS, % IPI e total;
 * - os quadros da conta (base e valor do ICMS, produtos, IPI, frete, seguro, outras despesas,
 *   descontos e total da nota) e as observações.
 * Usa as bibliotecas jspdf + jspdf-autotable. Devolve o PDF como arquivo (File).
 */
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { LOJA } from './config.js'
import { quando } from './datas.js'
import { aliquota, moeda, qtd } from './formatos.js'
import { formatarCFOP, formatarNCM } from './documentos.js'
import { paraNomeDeArquivo } from './arquivos.js'
import { calcularNotaGarantia, FRETE_POR_CONTA, simNao } from './notaGarantia.js'
import { tx, ESCURO, CINZA, FUNDO } from './pdfBase.js'

const LARGURA = 297
const ESQUERDA = 12
const DIREITA = LARGURA - 12

// largura e alinhamento das colunas das peças (273 mm úteis)
const COLUNAS = {
  0: { cellWidth: 28, font: 'courier', fontStyle: 'bold' },
  2: { cellWidth: 22, halign: 'center' },
  3: { cellWidth: 12, halign: 'center' },
  4: { cellWidth: 14, halign: 'right' },
  5: { cellWidth: 11, halign: 'center' },
  6: { cellWidth: 25, halign: 'right' },
  7: { cellWidth: 14, halign: 'right' },
  8: { cellWidth: 14, halign: 'right' },
  9: { cellWidth: 26, halign: 'right', fontStyle: 'bold' },
}

/** Nome do arquivo: garantia-12-vannucci.pdf */
export const nomeArquivoGarantia = (garantia) =>
  `garantia-${garantia.id}${garantia.fornecedores?.nome ? '-' + paraNomeDeArquivo(garantia.fornecedores.nome) : ''}.pdf`

export function gerarGarantiaPDF(garantia) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' })
  let y = desenharCabecalho(doc, garantia)
  y = desenharFornecedor(doc, garantia, y)
  y = desenharDadosDaNota(doc, garantia, y)
  const nota = calcularNotaGarantia(garantia.garantia_itens || [], garantia)
  y = desenharPecas(doc, garantia, nota, y)
  y = desenharQuadros(doc, nota, y)
  if (garantia.observacao) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9.5)
    doc.setTextColor(...CINZA)
    doc.text(doc.splitTextToSize(tx(`Observações: ${garantia.observacao}`), DIREITA - ESQUERDA), ESQUERDA, y + 2)
  }
  return new File([doc.output('blob')], nomeArquivoGarantia(garantia), { type: 'application/pdf' })
}

// loja à esquerda, "Garantia #N" e a data à direita
function desenharCabecalho(doc, garantia) {
  let y = 16
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.setTextColor(...ESCURO)
  doc.text(tx(LOJA.nome), ESQUERDA, y)
  doc.setFontSize(13)
  doc.text(tx(`Garantia #${garantia.id}`), DIREITA, y, { align: 'right' })
  y += 6
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(...CINZA)
  doc.text(tx(`${LOJA.razaoSocial} · ${LOJA.documento}`), ESQUERDA, y)
  doc.text(tx(quando(garantia.criado_em)), DIREITA, y, { align: 'right' })
  y += 4.5
  doc.text(tx(`${LOJA.endereco} · ${LOJA.telefone}`), ESQUERDA, y)
  y += 4
  doc.setDrawColor(...ESCURO)
  doc.setLineWidth(0.6)
  doc.line(ESQUERDA, y, DIREITA, y)
  return y + 7
}

// fornecedor: nome, CNPJ e endereço
function desenharFornecedor(doc, garantia, y) {
  const f = garantia.fornecedores || {}
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  doc.setTextColor(...CINZA)
  doc.text('Fornecedor', ESQUERDA, y)
  y += 5
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.setTextColor(...ESCURO)
  doc.text(tx(f.razao_social || f.nome || '-'), ESQUERDA, y)
  const endereco = [
    f.cnpj && `CNPJ ${f.cnpj}`,
    [f.logradouro, f.numero].filter(Boolean).join(', '),
    f.bairro,
    [f.cidade, f.uf].filter(Boolean).join(' - '),
    f.cep && `CEP ${f.cep}`,
  ]
    .filter(Boolean)
    .join(' · ')
  if (endereco) {
    y += 5
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9.5)
    doc.setTextColor(...CINZA)
    doc.text(tx(endereco), ESQUERDA, y)
  }
  return y + 7
}

// os dados que o emissor pede, numa faixa cinza
function desenharDadosDaNota(doc, garantia, y) {
  const campos = [
    ['CFOP', formatarCFOP(garantia.cfop)],
    ['Destacar ICMS', simNao(garantia.destacar_icms)],
    ['Incluir despesas no ICMS/IPI', simNao(garantia.incluir_despesas)],
    ['Transporte', garantia.transporte || '-'],
    ['Frete por conta', FRETE_POR_CONTA[garantia.frete_por_conta] || '-'],
    ['Nota de garantia', garantia.numero_nota || '-'],
  ]
  const largura = (DIREITA - ESQUERDA) / campos.length
  doc.setFillColor(...FUNDO)
  doc.rect(ESQUERDA, y - 4, DIREITA - ESQUERDA, garantia.nfe_referenciada ? 17 : 12, 'F')
  campos.forEach(([rotulo, valor], k) => {
    const x = ESQUERDA + 3 + k * largura
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...CINZA)
    doc.text(tx(rotulo), x, y)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10)
    doc.setTextColor(...ESCURO)
    doc.text(tx(valor), x, y + 5)
  })
  if (garantia.nfe_referenciada) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(...CINZA)
    doc.text(tx(`NF-e referenciada: ${garantia.nfe_referenciada}`), ESQUERDA + 3, y + 10.5)
  }
  return y + (garantia.nfe_referenciada ? 19 : 14)
}

// tabela das peças (o defeito vai embaixo da descrição)
function desenharPecas(doc, garantia, nota, y) {
  autoTable(doc, {
    startY: y,
    margin: { left: ESQUERDA, right: LARGURA - DIREITA, bottom: 16 },
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 2, textColor: ESCURO, lineColor: [220, 220, 220] },
    headStyles: { fillColor: ESCURO, textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: COLUNAS,
    head: [['Código', 'Descrição', 'NCM', 'CST', 'Qtd', 'Un', 'Valor un.', 'ICMS', 'IPI', 'Total']],
    didParseCell: (dados) => {
      if (dados.section === 'head') dados.cell.styles.halign = COLUNAS[dados.column.index]?.halign || 'left'
    },
    body: (garantia.garantia_itens || []).map((i, k) => [
      tx(i.produtos?.codigo || '-'),
      tx((i.produtos?.descricao || '-') + (i.defeito ? `\nDefeito: ${i.defeito}` : '')),
      formatarNCM(i.ncm) || '-',
      i.cst || '-',
      tx(qtd(i.quantidade)),
      tx(i.produtos?.unidade || 'UN'),
      tx(moeda(i.valor_unitario)),
      tx(aliquota(i.icms_pct, '-')),
      tx(aliquota(i.ipi_pct, '-')),
      tx(moeda(nota.itens[k]?.valor || 0)),
    ]),
  })
  return doc.lastAutoTable.finalY + 6
}

// os quadros da conta, como no rodapé do emissor (o último é o total da nota)
function desenharQuadros(doc, nota, y) {
  const quadros = [
    ['Base ICMS', nota.baseIcms],
    ['Valor ICMS', nota.icms],
    ['Total produtos', nota.produtos],
    ['Total IPI', nota.ipi],
    ['Frete', nota.frete],
    ['Seguro', nota.seguro],
    ['Outras despesas', nota.outrasDespesas],
    ['Descontos', nota.descontos],
    ['Total da nota', nota.totalNota],
  ]
  if (y > 175) {
    doc.addPage()
    y = 16
  }
  const largura = (DIREITA - ESQUERDA) / quadros.length
  quadros.forEach(([rotulo, valor], k) => {
    const x = ESQUERDA + k * largura
    const ultimo = k === quadros.length - 1
    doc.setDrawColor(200, 200, 200)
    doc.setLineWidth(0.2)
    if (ultimo) doc.setFillColor(...FUNDO)
    doc.rect(x, y, largura - 1.5, 13, ultimo ? 'FD' : 'S')
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(...CINZA)
    doc.text(tx(rotulo.toUpperCase()), x + 2, y + 4)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(ultimo ? 11 : 10)
    doc.setTextColor(...ESCURO)
    doc.text(tx(moeda(valor)), x + largura - 3.5, y + 10.5, { align: 'right' })
  })
  return y + 19
}
