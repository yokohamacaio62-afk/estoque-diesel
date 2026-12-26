// Testes das contas dos RELATÓRIOS (src/pages/relatorios/contas.js): resumo das vendas e peças paradas.
import { describe, it, expect } from 'vitest'
import { resumoDasVendas, pecasParadas } from '../pages/relatorios/contas.js'

const pecas = { 1: { id: 1, codigo: 'FO-950' }, 2: { id: 2, codigo: 'PF-2210' } }
const venda = (id, criado_em, forma, vendedor, itens, desconto = 0) => ({
  id,
  criado_em,
  forma_pagamento: forma,
  vendedor: { nome: vendedor },
  desconto,
  total: itens.reduce((s, i) => s + i.quantidade * i.preco_unitario, 0) - desconto,
  venda_itens: itens,
})

describe('resumo das vendas', () => {
  const vendas = [
    venda(1, '2026-12-20T13:00:00Z', 'pix', 'Ana', [
      { produto_id: 1, quantidade: 2, preco_unitario: 50, custo_unitario: 30 },
    ]),
    venda(
      2,
      '2026-12-20T15:00:00Z',
      'dinheiro',
      'Bia',
      [
        { produto_id: 1, quantidade: 1, preco_unitario: 50, custo_unitario: 30 },
        { produto_id: 2, quantidade: 1, preco_unitario: 120, custo_unitario: 70 },
      ],
      10,
    ),
    venda(3, '2026-12-21T12:00:00Z', 'pix', 'Ana', [
      { produto_id: 2, quantidade: 1, preco_unitario: 120, custo_unitario: 70 },
    ]),
  ]
  const r = resumoDasVendas(vendas, pecas)
  it('faturamento, custo, lucro, descontos e ticket médio', () => {
    expect(r.fat).toBe(380)
    expect(r.custo).toBe(230)
    expect(r.lucro).toBe(150)
    expect(r.desc).toBe(10)
    expect(r.n).toBe(3)
    expect(r.ticket).toBeCloseTo(126.67, 2)
    expect(r.margem).toBeCloseTo(150 / 380)
  })
  it('junta por dia, por forma de pagamento e por vendedor', () => {
    expect(r.dias.map((d) => [d.dia, d.n, d.fat])).toEqual([
      ['2026-12-20', 2, 260],
      ['2026-12-21', 1, 120],
    ])
    expect(r.porForma).toEqual({ pix: 220, dinheiro: 160 })
    expect(r.porVendedor.Ana).toEqual({ n: 2, fat: 220 })
  })
  it('por peça: quantidade, em quantas vendas e lucro', () => {
    const filtro = r.pecas.find((x) => x.id === 1)
    expect(filtro).toMatchObject({ qtd: 3, vendas: 2, fat: 150, custo: 90, lucro: 60, p: pecas[1] })
  })
  it('sem vendas: tudo zero e margem indefinida', () => {
    const vazio = resumoDasVendas([], pecas)
    expect(vazio.fat).toBe(0)
    expect(vazio.ticket).toBe(0)
    expect(vazio.margem).toBeNaN()
  })
})

describe('peças paradas', () => {
  const agora = Date.parse('2026-12-26T12:00:00Z')
  const produtos = [
    { id: 1, ativo: true, estoque: 10, custo: 5 }, // última saída há 100 dias
    { id: 2, ativo: true, estoque: 2, custo: 100 }, // nunca saiu
    { id: 3, ativo: true, estoque: 4, custo: 10 }, // saiu ontem
    { id: 4, ativo: false, estoque: 9, custo: 9 }, // inativa
    { id: 5, ativo: true, estoque: 0, custo: 9 }, // sem estoque
  ]
  const ultimas = { 1: '2026-09-17T12:00:00Z', 3: '2026-12-25T12:00:00Z' }
  it('só ativas, com estoque e sem saída há X dias; da que tem mais dinheiro parado', () => {
    const lista = pecasParadas(produtos, ultimas, 90, agora)
    expect(lista.map((x) => [x.p.id, x.valor, x.ultima])).toEqual([
      [2, 200, null],
      [1, 50, '2026-09-17T12:00:00Z'],
    ])
    expect(pecasParadas(produtos, ultimas, 180, agora).map((x) => x.p.id)).toEqual([2])
  })
})
