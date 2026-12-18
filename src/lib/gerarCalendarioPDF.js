/*
 * gerarCalendarioPDF.js
 * =====================
 * CALENDÁRIO DE PAGAMENTOS E RECEBIMENTOS — POR DIA, em PDF (A4 em pé), para imprimir.
 * Recebe a agenda já carregada e montada (lib/contas.js: carregarAgenda + montarAgenda).
 * - partes = ['pagar'], ['receber'] ou os dois (cada parte começa numa página nova; no fim, o resumo).
 * - Cada dia: cabeçalho com a data, as contas (Origem, Categoria, Descrição, Número, Valor)
 *   e a linha "Total do dia" com o ACUMULADO do período — como o relatório do sistema antigo.
 * - Saídas em vermelho, entradas em azul.
 * Carregado só quando alguém clica no PDF (import dinâmico), para não pesar o sistema.
 */
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { LOJA } from './config.js'
import { tx, ESCURO, CINZA, VERDE, VERMELHO, FUNDO } from './pdfBase.js'
import { moeda, plural } from './formatos.js'
import { quando, dataCurta } from './datas.js'

const AZUL = [47, 93, 138]
const reais = (v) => tx(moeda(v))
const sinal = (v) => (v < 0 ? '- ' : '') + reais(Math.abs(v))
const diaSemana = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long' })

/** Monta o PDF do calendário e baixa. Devolve o nome do arquivo. */
export function gerarCalendarioPDF(agenda, montado, opcoes) {
  const { doc, nome } = montarCalendarioPDF(agenda, montado, opcoes)
  doc.save(nome)
  return nome
}

// Monta o PDF sem baixar (os testes usam esta)
export function montarCalendarioPDF(agenda, montado, { partes = ['pagar', 'receber'], vencidas = false } = {}) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const margemEsquerda = 12,
    margemDireita = 198
  const periodo = `${dataCurta(agenda.de)} a ${dataCurta(agenda.ate)}`
  const titulo =
    partes.length === 2
      ? 'Calendário de pagamentos e recebimentos'
      : partes[0] === 'pagar'
        ? 'Calendário de pagamentos'
        : 'Calendário de recebimentos'

  function cabecalho(subtitulo, cor) {
    let y = 14
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(15)
    doc.setTextColor(...ESCURO)
    doc.text(tx(LOJA.nome), margemEsquerda, y)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    doc.setTextColor(...CINZA)
    doc.text(tx(`Gerado em ${quando(new Date())}`), margemDireita, y, { align: 'right' })
    y += 5
    doc.text(tx(`${LOJA.razaoSocial} · ${LOJA.documento}`), margemEsquerda, y)
    y += 6
    const linha = tx(`FINANCEIRO - ${subtitulo} - POR DIA`)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...cor)
    let tamanhoFonte = 10.5
    doc.setFontSize(tamanhoFonte)
    while (doc.getTextWidth(linha) > margemDireita - margemEsquerda && tamanhoFonte > 7) {
      tamanhoFonte -= 0.5
      doc.setFontSize(tamanhoFonte)
    } // cabe numa linha
    doc.text(linha, margemEsquerda, y)
    y += 5
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9.5)
    doc.setTextColor(...ESCURO)
    doc.text(
      tx(
        `Período: ${diaSemana(agenda.de)}, ${dataCurta(agenda.de)} a ${diaSemana(agenda.ate)}, ${dataCurta(agenda.ate)}` +
          (vencidas ? ' · inclui contas vencidas antes do período' : ''),
      ),
      margemEsquerda,
      y,
    )
    y += 2.5
    doc.setDrawColor(...ESCURO)
    doc.setLineWidth(0.5)
    doc.line(margemEsquerda, y, margemDireita, y)
    return y + 3
  }

  const base = {
    margin: { left: margemEsquerda, right: 210 - margemDireita, top: 14, bottom: 16 },
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 1.4,
      textColor: ESCURO,
      lineColor: [220, 218, 212],
      lineWidth: 0,
    },
    headStyles: { fillColor: ESCURO, textColor: 255, fontStyle: 'bold' },
    theme: 'plain',
  }

  function parte(tipo) {
    const receber = tipo === 'receber'
    const grupos = receber ? montado.receber : montado.pagar
    const total = receber ? montado.totalReceber : montado.totalPagar
    const quantidadeContas = receber ? montado.nReceber : montado.nPagar
    const cor = receber ? AZUL : VERMELHO
    const y = cabecalho(
      receber
        ? 'CALENDÁRIO DE RECEBIMENTOS (CONTAS A RECEBER) - SOMENTE ENTRADA'
        : 'CALENDÁRIO DE PAGAMENTOS (CONTAS A PAGAR) - SOMENTE SAÍDA',
      receber ? AZUL : ESCURO,
    )

    const corpo = []
    for (const grupo of grupos) {
      corpo.push([
        {
          content: tx(
            grupo.vencidas ? 'Vencidas antes do período' : `${dataCurta(grupo.data)} · ${diaSemana(grupo.data)}`,
          ),
          colSpan: 7,
          styles: {
            fontStyle: 'bold',
            fillColor: FUNDO,
            textColor: grupo.vencidas ? VERMELHO : ESCURO,
            cellPadding: { top: 2.2, bottom: 1.4, left: 1.4 },
          },
        },
      ])
      for (const item of grupo.itens) {
        corpo.push([
          tx(item.origem),
          tx(item.categoria),
          tx(item.descricao + (grupo.vencidas ? ` (venceu ${dataCurta(item.data)})` : '')),
          tx(item.numero),
          { content: reais(item.valor), styles: { textColor: cor } },
          '',
          '',
        ])
      }
      corpo.push([
        { content: '', colSpan: 5, fimDoDia: true },
        { content: reais(grupo.total), styles: { fontStyle: 'bold', textColor: cor } },
        { content: reais(grupo.acumulado), styles: { fontStyle: 'bold' } },
      ])
    }
    if (!grupos.length)
      corpo.push([
        {
          content: receber ? 'Nada para receber nesse período.' : 'Nada para pagar nesse período.',
          colSpan: 7,
          styles: { fontStyle: 'italic', textColor: CINZA },
        },
      ])
    const estiloTotal = { fontStyle: 'bold', fillColor: FUNDO, fontSize: 9.5 }
    corpo.push([
      {
        content: tx(`Total do período (${plural(quantidadeContas, 'conta', 'contas')})`),
        colSpan: 5,
        styles: estiloTotal,
      },
      { content: reais(total), styles: { ...estiloTotal, textColor: cor } },
      { content: reais(total), styles: estiloTotal },
    ])

    autoTable(doc, {
      ...base,
      startY: y,
      head: [
        [
          tx('Origem'),
          receber ? 'Venda' : 'Categoria',
          receber ? 'Cliente' : tx('Descrição'),
          receber ? 'Obs.' : tx('Número'),
          { content: receber ? 'Entrada' : tx('Saída'), styles: { halign: 'right' } },
          { content: 'Total do dia', styles: { halign: 'right' } },
          { content: 'Acumulado', styles: { halign: 'right' } },
        ],
      ],
      columnStyles: {
        0: { cellWidth: 21 },
        1: { cellWidth: 22 },
        3: { cellWidth: 22 },
        4: { halign: 'right', cellWidth: 21 },
        5: { halign: 'right', cellWidth: 21 },
        6: { halign: 'right', cellWidth: 22 },
      },
      body: corpo,
      didDrawCell: (celula) => {
        // linha fina embaixo do total de cada dia
        if (celula.section === 'body' && celula.column.index === 6 && celula.row.raw[0]?.fimDoDia) {
          doc.setDrawColor(200)
          doc.setLineWidth(0.2)
          doc.line(
            margemEsquerda,
            celula.cell.y + celula.cell.height,
            margemDireita,
            celula.cell.y + celula.cell.height,
          )
        }
      },
    })
  }

  partes.forEach((t, i) => {
    if (i > 0) doc.addPage()
    parte(t)
  })

  // resumo (quando sai os dois)
  if (partes.length === 2) {
    let y = doc.lastAutoTable.finalY + 10
    if (y > 250) {
      doc.addPage()
      y = 20
    }
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(12)
    doc.setTextColor(...ESCURO)
    doc.text('Resumo do período', margemEsquerda, y)
    const diferenca = montado.diferenca
    autoTable(doc, {
      ...base,
      startY: y + 2.5,
      styles: { ...base.styles, fontSize: 10.5, cellPadding: 2.2 },
      columnStyles: { 0: { cellWidth: 120 }, 1: { halign: 'right' } },
      body: [
        [
          tx(`Contas a receber (${montado.nReceber})`),
          { content: reais(montado.totalReceber), styles: { textColor: AZUL } },
        ],
        [
          tx(`Contas a pagar (${montado.nPagar})`),
          { content: reais(montado.totalPagar), styles: { textColor: VERMELHO } },
        ],
        [
          {
            content: tx(`DIFERENÇA (receber - pagar)${diferenca < 0 ? ' · vai faltar dinheiro' : ''}`),
            styles: { fontStyle: 'bold', fillColor: FUNDO, textColor: diferenca >= 0 ? VERDE : VERMELHO, fontSize: 12 },
          },
          {
            content: sinal(diferenca),
            styles: { fontStyle: 'bold', fillColor: FUNDO, textColor: diferenca >= 0 ? VERDE : VERMELHO, fontSize: 12 },
          },
        ],
      ],
    })
  }

  // rodapé com "Página x de y"
  const total = doc.getNumberOfPages()
  for (let pagina = 1; pagina <= total; pagina++) {
    doc.setPage(pagina)
    doc.setDrawColor(200)
    doc.setLineWidth(0.2)
    doc.line(margemEsquerda, 286, margemDireita, 286)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...CINZA)
    doc.text(tx(`${LOJA.nome} · ${titulo.toLowerCase()} de ${periodo}`), margemEsquerda, 290)
    doc.text(`Página ${pagina} de ${total}`, margemDireita, 290, { align: 'right' })
  }

  const nome = `calendario-${partes.length === 2 ? 'contas' : partes[0] === 'pagar' ? 'a-pagar' : 'a-receber'}-${agenda.de}-a-${agenda.ate}.pdf`
  return { doc, nome }
}
