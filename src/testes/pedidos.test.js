// Testes dos PEDIDOS DE COMPRA (src/pages/pedidos/comum.js e valorPedido): código no texto,
// marcador, imposto no custo e no valor a pagar.
import { describe, it, expect } from 'vitest'
import { textoPedido, textoMarcador, custoComImposto, MARCADORES } from '../pages/pedidos/comum.js'
import { valorPedido } from '../lib/contas.js'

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
    expect(custoComImposto(20, 0)).toBe(20)
    expect(custoComImposto(20, null)).toBe(20)
  })
  it('valor a pagar do pedido recebido = o que chegou × custo com imposto', () => {
    expect(valorPedido({ ...pedido, status: 'enviado' })).toBeCloseTo(10 * 50 * 1.1 + 2 * 30)
    expect(valorPedido({ ...pedido, status: 'recebido' })).toBeCloseTo(8 * 55 + 2 * 30)
  })
})
