// Testes da CONTA DA NOTA DE GARANTIA (src/lib/notaGarantia.js).
import { describe, it, expect } from 'vitest'
import { calcularNotaGarantia } from '../lib/notaGarantia.js'

const pecas = [
  { quantidade: 2, valor_unitario: 100, icms_pct: 18, ipi_pct: 5 },
  { quantidade: 1, valor_unitario: 200, icms_pct: 12, ipi_pct: 0 },
]

describe('nota de garantia', () => {
  it('sem destacar ICMS: base e ICMS zerados; total = produtos + IPI', () => {
    const nota = calcularNotaGarantia(pecas, { destacar_icms: false })
    expect(nota).toMatchObject({ produtos: 400, baseIcms: 0, icms: 0, ipi: 10, totalNota: 410 })
  })

  it('destacando ICMS: base = valor das peças; ICMS de cada peça pela sua %', () => {
    const nota = calcularNotaGarantia(pecas, { destacar_icms: true })
    expect(nota).toMatchObject({ baseIcms: 400, icms: 36 + 24 })
  })

  it('frete fora da base (Incluir despesas = Não): só soma no total da nota', () => {
    const nota = calcularNotaGarantia(pecas, { destacar_icms: true, frete: 40 })
    expect(nota).toMatchObject({ baseIcms: 400, icms: 60, ipi: 10, totalNota: 450 })
  })

  it('frete dentro da base (Incluir despesas = Sim): dividido pelo valor de cada peça', () => {
    const nota = calcularNotaGarantia(pecas, { destacar_icms: true, incluir_despesas: true, frete: 40 })
    // peça 1 (200 de 400) leva 20 de frete; peça 2 leva 20
    expect(nota.itens.map((i) => i.base)).toEqual([220, 220])
    expect(nota).toMatchObject({ baseIcms: 440, icms: 39.6 + 26.4, ipi: 11, totalNota: 451 })
  })

  it('desconto diminui a base e o total', () => {
    const nota = calcularNotaGarantia(pecas, { destacar_icms: true, descontos: 40 })
    expect(nota).toMatchObject({ baseIcms: 360, ipi: 9, totalNota: 369 })
  })

  it('os centavos do rateio fecham na última peça', () => {
    const tres = [1, 1, 1].map(() => ({ quantidade: 1, valor_unitario: 10, icms_pct: 10 }))
    const nota = calcularNotaGarantia(tres, { destacar_icms: true, incluir_despesas: true, frete: 10 })
    expect(nota.itens.map((i) => i.base)).toEqual([13.33, 13.33, 13.34])
    expect(nota.baseIcms).toBe(40)
  })

  it('sem peças: tudo zero', () => {
    expect(calcularNotaGarantia([], { frete: 0 })).toMatchObject({ produtos: 0, totalNota: 0, icms: 0 })
  })
})
