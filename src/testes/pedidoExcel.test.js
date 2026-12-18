// Testes do PEDIDO EM EXCEL (src/lib/gerarPedidoExcel.js): é um .xlsx válido, com as peças e o código.
import { describe, it, expect } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import { gerarPedidoExcel, linhasPedidoExcel, nomeArquivoPedidoExcel } from '../lib/gerarPedidoExcel.js'

const pedido = {
  id: 7,
  criado_em: '2026-12-15T15:00:00Z',
  marcador: 'urgente',
  marcador_data: '2026-12-18',
  observacao: 'Entregar <manhã> & ligar',
  fornecedores: { nome: 'Freios & Cia Atacado', contato: 'Jorge' },
  pedido_itens: [
    { quantidade: 4, produtos: { codigo: 'DF-4471', descricao: 'Disco de freio dianteiro (par)', unidade: 'UN' } },
    { quantidade: 2.5, produtos: { codigo: 'OL-15W', descricao: 'Óleo 15W40', unidade: 'L' } },
  ],
}

describe('pedido em Excel', () => {
  it('nome do arquivo sem acento nem símbolo', () => {
    expect(nomeArquivoPedidoExcel(pedido)).toBe('pedido-7-freios-cia-atacado.xlsx')
  })
  it('linhas: título, fornecedor, URGENTE, cabeçalho e uma linha por peça com o código e a quantidade em número', () => {
    const linhas = linhasPedidoExcel(pedido)
    const textos = linhas.map((x) => x.map((c) => c[0]))
    expect(textos.some((t) => String(t[0]).includes('URGENTE — precisamos até 18/12'))).toBe(true)
    const linhaCabecalho = textos.findIndex((t) => t[0] === 'Código')
    expect(textos[linhaCabecalho]).toEqual(['Código', 'Descrição', 'Qtd', 'Un'])
    expect(textos[linhaCabecalho + 1]).toEqual(['DF-4471', 'Disco de freio dianteiro (par)', 4, 'UN'])
    expect(textos[linhaCabecalho + 2]).toEqual(['OL-15W', 'Óleo 15W40', 2.5, 'L'])
  })
  it('gera um .xlsx (zip) com as partes que o Excel exige e o texto protegido', async () => {
    const arquivo = gerarPedidoExcel(pedido)
    expect(arquivo.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    const partes = unzipSync(new Uint8Array(await arquivo.arrayBuffer()))
    expect(Object.keys(partes).sort()).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/workbook.xml',
      'xl/worksheets/sheet1.xml',
    ])
    const folha = strFromU8(partes['xl/worksheets/sheet1.xml'])
    expect(folha).toContain('DF-4471')
    expect(folha).toContain('<v>2.5</v>')
    expect(folha).toContain('Entregar &lt;manhã&gt; &amp; ligar')
    if (process.env.GRAVAR_XLSX)
      (await import('node:fs')).writeFileSync(process.env.GRAVAR_XLSX, new Uint8Array(await arquivo.arrayBuffer()))
  })
})
