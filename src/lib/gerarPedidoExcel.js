/*
 * gerarPedidoExcel.js
 * ===================
 * PEDIDO DE COMPRA EM EXCEL (.xlsx de verdade), para o fornecedor importar no sistema dele ou
 * preencher preço e prazo. Mesmo conteúdo do PDF: loja, nº e data, fornecedor, "URGENTE" (se marcado)
 * e as peças com Código interno, Descrição, Qtd (número) e Un. Cabeçalho em negrito, colunas no tamanho
 * certo e a linha de títulos fica fixa ao rolar.
 * Um .xlsx é um .zip de arquivos XML: este arquivo monta esses XML e compacta com a biblioteca fflate
 * (pequena), baixada só quando alguém pede o Excel (import dinâmico).
 */
import { zipSync, strToU8 } from 'fflate'
import { LOJA } from './config.js'
import { quando, diaMes } from './datas.js'

const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

const limparNome = (texto) =>
  String(texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
    .slice(0, 40)
/** Nome do arquivo: pedido-12-freios-cia-atacado.xlsx */
export const nomeArquivoPedidoExcel = (p) =>
  `pedido-${p.id}${p.fornecedores?.nome ? '-' + limparNome(p.fornecedores.nome) : ''}.xlsx`

// caracteres de controle (invisíveis) que o Excel recusa dentro do XML
// eslint-disable-next-line no-control-regex -- é exatamente isso: achar caracteres de controle
const CARACTERES_DE_CONTROLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g

// texto seguro dentro do XML (sem caracteres de controle e com &, <, > e aspas protegidos)
const xml = (texto) =>
  String(texto ?? '')
    .replace(CARACTERES_DE_CONTROLE, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const COLUNAS = ['A', 'B', 'C', 'D']
// estilos (styles.xml): 0 normal · 1 título · 2 cabeçalho · 3 urgente · 4 cinza · 5 quantidade · 6 centro · 7 cabeçalho no centro
function celula(coluna, linha, valor, estilo = 0) {
  const referencia = `${coluna}${linha}`
  if (valor === null || valor === undefined || valor === '') return `<c r="${referencia}" s="${estilo}"/>`
  if (typeof valor === 'number') return `<c r="${referencia}" s="${estilo}"><v>${valor}</v></c>`
  return `<c r="${referencia}" s="${estilo}" t="inlineStr"><is><t xml:space="preserve">${xml(valor)}</t></is></c>`
}
const linhaXML = (n, celulas, altura) =>
  `<row r="${n}"${altura ? ` ht="${altura}" customHeight="1"` : ''}>${celulas.join('')}</row>`

// Devolve as linhas da planilha (também usado nos testes)
export function linhasPedidoExcel(pedido) {
  const linhas = []
  linhas.push([[`${LOJA.nome} — Pedido de compra #${pedido.id}`, 1]])
  linhas.push([[`${LOJA.razaoSocial} · ${LOJA.documento} · ${LOJA.telefone}`, 4]])
  linhas.push([
    [
      `Fornecedor: ${pedido.fornecedores?.nome || '-'}${pedido.fornecedores?.contato ? ` (A/C ${pedido.fornecedores.contato})` : ''} · ${quando(pedido.enviado_em || pedido.criado_em)}`,
      0,
    ],
  ])
  if (pedido.marcador === 'urgente')
    linhas.push([[`URGENTE${pedido.marcador_data ? ` — precisamos até ${diaMes(pedido.marcador_data)}` : ''}`, 3]])
  linhas.push([])
  linhas.push([
    ['Código', 2],
    ['Descrição', 2],
    ['Qtd', 2],
    ['Un', 7],
  ])
  for (const item of pedido.pedido_itens) {
    linhas.push([
      [item.produtos?.codigo || '', 0],
      [item.produtos?.descricao || '', 0],
      [Number(item.quantidade), 5],
      [item.produtos?.unidade || 'UN', 6],
    ])
  }
  if (pedido.observacao) {
    linhas.push([])
    linhas.push([[`Obs.: ${pedido.observacao}`, 0]])
  }
  linhas.push([])
  linhas.push([['Por favor, confirme preço e prazo de entrega. Obrigado!', 4]])
  return linhas
}

/** Monta a planilha (.xlsx) do pedido de compra e devolve como arquivo (File), pronto para baixar ou enviar. */
export function gerarPedidoExcel(pedido) {
  const linhas = linhasPedidoExcel(pedido)
  const cabecalho = linhas.findIndex((l) => l[0]?.[0] === 'Código') + 1 // nº da linha dos títulos
  const rows = linhas
    .map((l, k) =>
      linhaXML(
        k + 1,
        l.map(([v, s], c) => celula(COLUNAS[c], k + 1, v, s)),
        k === 0 ? 22 : null,
      ),
    )
    .join('')
  const ultima = linhas.length

  const planilha = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<dimension ref="A1:D${ultima}"/>
<sheetViews><sheetView workbookViewId="0"><pane ySplit="${cabecalho}" topLeftCell="A${cabecalho + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols><col min="1" max="1" width="18" customWidth="1"/><col min="2" max="2" width="52" customWidth="1"/><col min="3" max="3" width="10" customWidth="1"/><col min="4" max="4" width="8" customWidth="1"/></cols>
<sheetData>${rows}</sheetData>
<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>
</worksheet>`

  const estilos = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.##"/></numFmts>
<fonts count="5">
<font><sz val="11"/><name val="Calibri"/></font>
<font><b/><sz val="14"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
<font><b/><sz val="12"/><color rgb="FFC8361D"/><name val="Calibri"/></font>
<font><sz val="10"/><color rgb="FF6A6862"/><name val="Calibri"/></font>
</fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF1F2023"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="8">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`

  const arquivos = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="Pedido ${pedido.id}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
    'xl/styles.xml': estilos,
    'xl/worksheets/sheet1.xml': planilha,
  }
  const zip = zipSync(Object.fromEntries(Object.entries(arquivos).map(([k, v]) => [k, strToU8(v)])))
  return new File([zip], nomeArquivoPedidoExcel(pedido), { type: TIPO_XLSX })
}
