// Testes de src/lib/contas.js: valor do pedido de compra e semana de segunda a domingo
import { describe, it, expect } from 'vitest'
import { valorPedido, semanaDe } from '../lib/contas.js'

describe('valor do pedido de compra', () => {
  const itens = [
    { quantidade: 10, quantidade_recebida: 8, custo_unitario: 50 },
    { quantidade: 2, quantidade_recebida: null, custo_unitario: 30 },
  ]
  it('antes de chegar: quantidade pedida × custo', () => {
    expect(valorPedido({ status: 'enviado', pedido_itens: itens })).toBe(10 * 50 + 2 * 30)
  })
  it('depois de recebido: o que chegou × custo (sem quantidade recebida, usa a pedida)', () => {
    expect(valorPedido({ status: 'recebido', pedido_itens: itens })).toBe(8 * 50 + 2 * 30)
  })
})

describe('semana do relatório', () => {
  it('terça 08/12/2026 → segunda 07/12 a domingo 13/12', () => {
    expect(semanaDe('2026-12-08')).toEqual({ de: '2026-12-07', ate: '2026-12-13' })
  })
  it('domingo pertence à semana que começou na segunda anterior', () => {
    expect(semanaDe('2026-12-13')).toEqual({ de: '2026-12-07', ate: '2026-12-13' })
  })
  it('atravessa o ano', () => {
    expect(semanaDe('2027-01-01')).toEqual({ de: '2026-12-28', ate: '2027-01-03' })
  })
})
