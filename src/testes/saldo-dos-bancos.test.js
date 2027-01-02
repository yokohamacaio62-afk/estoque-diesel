// Saldo dos bancos (lib/bancos.js): saldo inicial + o que entrou e saiu no extrato DEPOIS da data do saldo inicial.
import { describe, it, expect, vi, afterEach } from 'vitest'

const BANCOS = [
  { id: 1, saldo_inicial: 1000, saldo_inicial_em: '2026-12-01' },
  { id: 2, saldo_inicial: null, saldo_inicial_em: null },
  { id: 3, saldo_inicial: 50, saldo_inicial_em: '2026-12-10' },
]
const EXTRATO = [
  { conta_bancaria_id: 1, data: '2026-11-30', valor: -300 }, // antes do saldo inicial: não conta
  { conta_bancaria_id: 1, data: '2026-12-01', valor: 200 }, // no mesmo dia do saldo inicial: conta
  { conta_bancaria_id: 1, data: '2026-12-05', valor: -25.5 },
  { conta_bancaria_id: 2, data: '2026-12-02', valor: 10 }, // banco sem data de saldo inicial: tudo conta
]

vi.mock('../lib/supabase.js', () => ({
  supabase: {
    from: (tabela) => ({
      select: () =>
        tabela === 'contas_bancarias' ? Promise.resolve({ data: BANCOS, error: null }) : { range: () => null },
    }),
  },
  // busca o extrato inteiro (no sistema ele vem de 1000 em 1000)
  buscarTudo: async () => EXTRATO,
}))
vi.mock('../lib/offline.js', () => ({ comCache: async (_nome, buscar) => buscar() }))
const { carregarSaldos, aceitaSaldoNegativo } = await import('../lib/bancos.js')

afterEach(() => vi.unstubAllGlobals())

describe('saldo dos bancos', () => {
  it('soma o extrato a partir do dia do saldo inicial', async () => {
    const saldos = await carregarSaldos()
    expect(saldos[1]).toBeCloseTo(1174.5, 10) // 1000 + 200 − 25,50 (os −300 de antes ficam de fora)
    expect(saldos[2]).toBe(10) // sem saldo inicial: começa do zero
    expect(saldos[3]).toBe(50) // sem lançamentos: fica o saldo inicial
  })

  it('saldo negativo depois do pagamento pergunta antes; zero ou positivo segue direto', () => {
    const confirmar = vi.fn(() => false)
    vi.stubGlobal('confirm', confirmar)
    expect(aceitaSaldoNegativo(0)).toBe(true)
    expect(aceitaSaldoNegativo(null)).toBe(true) // sem saldo carregado: não trava
    expect(confirmar).not.toHaveBeenCalled()
    expect(aceitaSaldoNegativo(-10)).toBe(false)
    expect(confirmar.mock.calls[0][0]).toMatch(/negativo/)
  })
})
