// Testes do CUSTO SÓ PARA O ADMINISTRADOR (src/lib/api/custos.js): junta o custo que o banco devolve
// e não quebra o site se o banco ainda não tem a função (site publicado antes do db push).
import { describe, it, expect, vi, beforeEach } from 'vitest'

const rpc = vi.fn()
vi.mock('../lib/supabase.js', () => ({ supabase: { rpc: (...args) => rpc(...args) } }))
const { juntarCusto, juntarCustoDasVendas, juntarCustoDosFornecedores, COLUNAS } = await import('../lib/api/custos.js')

beforeEach(() => rpc.mockReset())

describe('custo pela porta do administrador', () => {
  it('as consultas não pedem a coluna de custo', () => {
    for (const colunas of Object.values(COLUNAS)) expect(colunas).not.toMatch(/\bcusto/)
  })
  it('põe o custo em cada peça (administrador)', async () => {
    rpc.mockResolvedValue({ data: [{ id: 1, custo: 80 }], error: null })
    const pecas = await juntarCusto([{ id: 1 }, { id: 2 }], 'produtos')
    expect(rpc).toHaveBeenCalledWith('custos', { p_tabela: 'produtos', p_ids: null })
    expect(pecas.map((p) => p.custo)).toEqual([80, null])
  })
  it('itens das vendas: manda só os ids e põe custo_unitario', async () => {
    rpc.mockResolvedValue({ data: [{ id: 11, custo: 5 }], error: null })
    const vendas = await juntarCustoDasVendas([{ venda_itens: [{ id: 11 }, { id: 11 }] }, { venda_itens: [] }])
    expect(rpc).toHaveBeenCalledWith('custos', { p_tabela: 'venda_itens', p_ids: [11] })
    expect(vendas[0].venda_itens[1].custo_unitario).toBe(5)
  })
  it('lista vazia nem pergunta ao banco', async () => {
    await juntarCustoDasVendas([])
    expect(rpc).not.toHaveBeenCalled()
  })
  it('funcionário: o banco devolve vazio e o custo fica sem valor', async () => {
    rpc.mockResolvedValue({ data: [], error: null })
    expect((await juntarCusto([{ id: 1 }], 'produtos'))[0].custo).toBeNull()
  })
  it('banco ainda sem a V29: o site continua (sem custo), não quebra', async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: 'PGRST202', message: 'Could not find the function public.custos' },
    })
    expect((await juntarCusto([{ id: 1 }], 'produtos'))[0].custo).toBeNull()
    expect((await juntarCustoDosFornecedores([{ produto_id: 1, fornecedor_id: 2 }]))[0].custo).toBeNull()
  })
  it('outro erro do banco aparece (não esconde problema)', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'permission denied' } })
    await expect(juntarCusto([{ id: 1 }], 'produtos')).rejects.toBeTruthy()
  })
})
