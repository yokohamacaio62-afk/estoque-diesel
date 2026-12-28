// Testes dos PEDIDOS DE COMPRA (src/pages/pedidos/comum.js e valorPedido): código no texto,
// marcador, imposto no custo e no valor a pagar.
import { describe, it, expect } from 'vitest'
import { textoPedido, textoMarcador, custoComImposto, MARCADORES } from '../pages/pedidos/comum.js'
import { valorPedido } from '../lib/contas.js'
import { fiscalDoItem, totaisPedido } from '../lib/fiscalPedido.js'
import { formatarCFOP, limparCFOP, limparCST } from '../lib/documentos.js'

const pedido = {
  id: 12,
  observacao: 'Entregar pela manhã',
  fornecedores: { contato: 'Rita' },
  pedido_itens: [
    {
      quantidade: 10,
      quantidade_recebida: 8,
      custo_unitario: 50,
      imposto_pct: 10,
      produtos: { codigo: 'FO-950', descricao: 'Filtro de óleo', unidade: 'UN', codigo_original: 'A651' },
    },
    {
      quantidade: 2,
      quantidade_recebida: null,
      custo_unitario: 30,
      imposto_pct: 0,
      produtos: { codigo: 'PF-2210', descricao: 'Pastilha', unidade: 'JG' },
    },
  ],
}

describe('texto do pedido (WhatsApp / copiar)', () => {
  it('cada peça vai com o código interno da loja', () => {
    const texto = textoPedido(pedido)
    expect(texto).toContain('• 10 UN — FO-950 · Filtro de óleo')
    expect(texto).toContain('• 2 JG — PF-2210 · Pastilha')
    expect(texto).not.toContain('A651')
    expect(texto).toContain('Olá Rita! Pedido de compra #12')
    expect(texto).toContain('Obs.: Entregar pela manhã')
  })
  it('pedido urgente avisa o fornecedor com a data; os outros marcadores são só da loja', () => {
    expect(textoPedido({ ...pedido, marcador: 'urgente', marcador_data: '2026-12-18' })).toContain(
      '*URGENTE* — precisamos até 18/12',
    )
    expect(textoPedido({ ...pedido, marcador: 'em_falta', marcador_data: '2026-12-18' })).not.toMatch(/URGENTE|falta/i)
  })
})

describe('marcador', () => {
  it('mostra o nome e a data (dia/mês)', () => {
    expect(textoMarcador({ marcador: 'urgente', marcador_data: '2026-12-18' })).toBe('Urgente · 18/12')
    expect(textoMarcador({ marcador: 'aguardando_complemento', marcador_data: '2027-01-05' })).toBe(
      'Aguardando complemento · 05/01',
    )
    expect(textoMarcador({ marcador: 'em_falta' })).toBe('Produtos em falta')
    expect(textoMarcador({ marcador: null })).toBe('')
  })
  it('cada marcador tem a sua cor', () => {
    expect(Object.fromEntries(Object.entries(MARCADORES).map(([k, m]) => [k, m.classe]))).toEqual({
      urgente: 'urgente',
      aguardando_complemento: 'complemento',
      em_falta: 'falta',
    })
  })
})

describe('imposto', () => {
  it('custo final = custo da NF + imposto %, arredondado nos centavos', () => {
    expect(custoComImposto(50, 10)).toBe(55)
    expect(custoComImposto(38.5, 7.5)).toBe(41.39)
    expect(custoComImposto(10.1, 5)).toBe(10.61) // igual ao banco (10,605 → 10,61)
    expect(custoComImposto(20, 0)).toBe(20)
    expect(custoComImposto(20, null)).toBe(20)
  })
  it('valor a pagar do pedido recebido = o que chegou × custo com imposto', () => {
    expect(valorPedido({ ...pedido, status: 'enviado' })).toBeCloseTo(10 * 50 * 1.1 + 2 * 30)
    expect(valorPedido({ ...pedido, status: 'recebido' })).toBeCloseTo(8 * 55 + 2 * 30)
  })
})

describe('dados fiscais e totais do pedido (v26)', () => {
  const item = (extra) => ({ quantidade: 3, custo_unitario: 100, produtos: { codigo: 'X' }, ...extra })
  it('usa os dados gravados no item; pedido antigo (item vazio) usa os da peça', () => {
    expect(fiscalDoItem(item({ cfop: '6102', produtos: { cfop: '5102', ncm: '84133090' } }))).toEqual({
      ncm: '84133090',
      cst: '',
      cfop: '6102',
      icms_pct: null,
      ipi_pct: null,
    })
    expect(fiscalDoItem(item({ icms_pct: 0, produtos: { icms_pct: 18 } })).icms_pct).toBe(0)
  })
  it('total = produtos + IPI; ICMS já está no preço e não soma', () => {
    expect(
      totaisPedido([item({ ipi_pct: 3.25, icms_pct: 18 }), item({ custo_unitario: 10.5, quantidade: 2 })]),
    ).toEqual({
      produtos: 321,
      ipi: 9.75,
      total: 330.75,
      semPreco: 0,
    })
    expect(totaisPedido([item({ custo_unitario: null }), item({})]).semPreco).toBe(1)
  })
  it('texto do WhatsApp leva o preço e o total com IPI', () => {
    const texto = textoPedido({ id: 3, fornecedores: {}, pedido_itens: [item({ ipi_pct: 10 })] })
    expect(texto).toMatch(/— R\$\s100,00 un\./)
    expect(texto).toMatch(/Total: R\$\s330,00 \(produtos R\$\s300,00 \+ IPI R\$\s30,00\)/)
  })
  it('valor estimado do pedido já soma o IPI; depois de recebido vale o imposto do recebimento', () => {
    expect(valorPedido({ status: 'enviado', pedido_itens: [item({ ipi_pct: 10 })] })).toBeCloseTo(330)
    expect(
      valorPedido({
        status: 'recebido',
        pedido_itens: [item({ ipi_pct: 10, imposto_pct: 0, quantidade_recebida: 3 })],
      }),
    ).toBeCloseTo(300)
  })
})

describe('CFOP e CST', () => {
  it('CFOP mostra o ponto e guarda só os números; CST só números', () => {
    expect(formatarCFOP('5102')).toBe('5.102')
    expect(limparCFOP('6.102')).toBe('6102')
    expect(limparCST('0-6-0x')).toBe('060')
  })
})
