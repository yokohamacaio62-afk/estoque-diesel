// Testes da CONTA DO BALCÃO (src/pages/balcao/carrinho.js): total, desconto, troco, estoque e crédito.
import { describe, it, expect } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import {
  adicionarItem,
  itensDaCotacao,
  calcularCarrinho,
  situacaoCredito,
  argumentosVenda,
  formaExigeCliente,
  useCarrinho,
  vendaProvisoria,
} from '../pages/balcao/carrinho.js'

const filtro = { id: 1, codigo: 'FO-950', descricao: 'Filtro de óleo', preco_venda: 69.9, estoque: 14 }
const pastilha = { id: 2, codigo: 'PF-2210', descricao: 'Pastilha', preco_venda: 219, estoque: 2 }
const item = (produto, quantidade, preco) => ({ produto, quantidade, preco })

describe('adicionar peça', () => {
  it('peça nova entra com quantidade 1 e o preço de venda', () => {
    expect(adicionarItem([], filtro)).toEqual([{ produto: filtro, quantidade: '1', preco: '69,90' }])
  })
  it('a mesma peça de novo soma 1 na quantidade (leitor de código de barras)', () => {
    const lista = adicionarItem(adicionarItem([], filtro), filtro)
    expect(lista).toHaveLength(1)
    expect(lista[0].quantidade).toBe('2')
  })
})

describe('conta do carrinho', () => {
  const porId = { 1: filtro, 2: pastilha }
  it('soma as linhas com quantidade e preço digitados no padrão brasileiro', () => {
    const carrinho = calcularCarrinho({ itens: [item(filtro, '2', '69,90'), item(pastilha, '1', '1.219,00')], porId })
    expect(carrinho.subtotal).toBeCloseTo(1358.8)
    expect(carrinho.total).toBe(1358.8)
    expect(carrinho.temProblema).toBe(false)
  })
  it('desconto em R$', () => {
    const carrinho = calcularCarrinho({ itens: [item(filtro, '1', '100')], porId, descontoTxt: '15,50' })
    expect(carrinho.desconto).toBe(15.5)
    expect(carrinho.total).toBe(84.5)
  })
  it('desconto em % e total arredondado nos centavos', () => {
    const carrinho = calcularCarrinho({
      itens: [item(filtro, '3', '69,90')],
      porId,
      descontoTxt: '7',
      descontoPct: true,
    })
    expect(carrinho.subtotal).toBeCloseTo(209.7)
    expect(carrinho.total).toBe(195.02) // 209,70 − 7% (14,679) = 195,021 → 195,02
  })
  it('o desconto em % fica em centavos antes do total (a tela bate com o que o banco grava)', () => {
    const carrinho = calcularCarrinho({
      itens: [item(filtro, '1', '10,05')],
      porId,
      descontoTxt: '50',
      descontoPct: true,
    })
    expect(carrinho.desconto).toBe(5.03) // 5,025 → 5,03 (meio centavo sobe)
    expect(carrinho.total).toBe(5.02) // banco: 10,05 − 5,03
  })
  it('desconto nunca passa do subtotal nem fica negativo', () => {
    expect(calcularCarrinho({ itens: [item(filtro, '1', '50')], porId, descontoTxt: '80' }).total).toBe(0)
    expect(calcularCarrinho({ itens: [item(filtro, '1', '50')], porId, descontoTxt: '-10' }).total).toBe(50)
  })
  it('troco só no dinheiro; valor menor que o total vira "falta" (troco negativo)', () => {
    const base = { itens: [item(filtro, '1', '69,90')], porId }
    expect(calcularCarrinho({ ...base, forma: 'dinheiro', recebido: '100' }).troco).toBeCloseTo(30.1)
    expect(calcularCarrinho({ ...base, forma: 'dinheiro', recebido: '50' }).troco).toBeCloseTo(-19.9)
    expect(calcularCarrinho({ ...base, forma: 'pix', recebido: '100' }).troco).toBeNull()
    expect(calcularCarrinho({ ...base, forma: 'dinheiro', recebido: '' }).troco).toBeNull()
  })
  it('acusa falta de estoque usando o estoque atualizado', () => {
    const carrinho = calcularCarrinho({ itens: [item(pastilha, '3', '219')], porId })
    expect(carrinho.linhas[0].falta).toBe(true)
    expect(carrinho.temProblema).toBe(true)
  })
  it('quantidade zero, vazia ou texto inválido bloqueia a venda', () => {
    for (const invalida of ['0', '', 'abc']) {
      expect(calcularCarrinho({ itens: [item(filtro, invalida, '69,90')], porId }).temProblema).toBe(true)
    }
  })
})

describe('venda a prazo: crédito do cliente', () => {
  const hoje = '2026-12-11'
  const credito = { liberado: true, prazoDias: 30, limite: 1000, emAberto: 800 }
  it('só prazo e boleto exigem cliente', () => {
    expect(formaExigeCliente('prazo')).toBe(true)
    expect(formaExigeCliente('boleto')).toBe(true)
    expect(formaExigeCliente('pix')).toBe(false)
  })
  it('dentro do limite passa; acima do limite bloqueia e mostra o disponível', () => {
    expect(
      situacaoCredito({ exigeCliente: true, credito, total: 200, vencimento: '2027-01-10', hoje }).estouraLimite,
    ).toBe(false)
    const situacao = situacaoCredito({ exigeCliente: true, credito, total: 200.01, vencimento: '2027-01-10', hoje })
    expect(situacao.estouraLimite).toBe(true)
    expect(situacao.disponivel).toBe(200)
  })
  it('cliente não liberado bloqueia', () => {
    expect(
      situacaoCredito({
        exigeCliente: true,
        credito: { ...credito, liberado: false },
        total: 10,
        vencimento: '2027-01-10',
        hoje,
      }).semLiberacao,
    ).toBe(true)
  })
  it('sem limite, ou sem internet para conferir o em aberto, não bloqueia pelo limite', () => {
    expect(
      situacaoCredito({
        exigeCliente: true,
        credito: { ...credito, limite: null },
        total: 99999,
        vencimento: '2027-01-10',
        hoje,
      }).estouraLimite,
    ).toBe(false)
    expect(
      situacaoCredito({
        exigeCliente: true,
        credito: { ...credito, emAberto: null },
        total: 99999,
        vencimento: '2027-01-10',
        hoje,
      }).estouraLimite,
    ).toBe(false)
  })
  it('vencimento vazio ou no passado é inválido; venda à vista não confere nada', () => {
    expect(situacaoCredito({ exigeCliente: true, credito, total: 10, vencimento: '', hoje }).vencimentoInvalido).toBe(
      true,
    )
    expect(
      situacaoCredito({ exigeCliente: true, credito, total: 10, vencimento: '2026-12-10', hoje }).vencimentoInvalido,
    ).toBe(true)
    expect(situacaoCredito({ exigeCliente: false, credito: null, total: 10, vencimento: '', hoje })).toEqual({
      semLiberacao: false,
      estouraLimite: false,
      vencimentoInvalido: false,
      disponivel: null,
    })
  })
})

describe('orçamento que virou venda', () => {
  it('traz só as peças com cadastro e conta as que ficaram de fora', () => {
    const orcamento = {
      cotacao_itens: [
        { produto_id: 1, quantidade: 2.5, preco_unitario: 65 },
        { produto_id: null, descricao: 'Peça sem cadastro', quantidade: 1, preco_unitario: 10 },
      ],
    }
    const itens = itensDaCotacao(orcamento, { 1: filtro })
    expect(itens.fora).toBe(1)
    expect(itens.itens).toEqual([{ produto: filtro, quantidade: '2,5', preco: '65,00' }])
  })
})

describe('o que vai para registrar_venda()', () => {
  it('arredonda nos centavos, manda vencimento só no prazo e banco só no Pix', () => {
    const { linhas } = calcularCarrinho({ itens: [item(filtro, '2', '69,899')], porId: { 1: filtro } })
    const prazo = argumentosVenda({
      linhas,
      forma: 'prazo',
      desconto: 10.004,
      cliente: { id: 7 },
      veiculo: null,
      obs: '  ',
      vencimento: '2027-01-10',
      bancoId: '3',
    })
    expect(prazo).toEqual({
      p_itens: [{ produto_id: 1, quantidade: 2, preco_unitario: 69.9 }],
      p_forma_pagamento: 'prazo',
      p_desconto: 10,
      p_cliente_id: 7,
      p_veiculo_id: null,
      p_observacao: null,
      p_vencimento: '2027-01-10',
      p_conta_bancaria_id: null,
    })
    const pix = argumentosVenda({
      linhas,
      forma: 'pix',
      desconto: 0,
      cliente: null,
      veiculo: null,
      obs: 'ok',
      vencimento: '2027-01-10',
      bancoId: '3',
    })
    expect(pix.p_vencimento).toBeNull()
    expect(pix.p_conta_bancaria_id).toBe(3)
    expect(pix.p_observacao).toBe('ok')
  })
})

describe('useCarrinho', () => {
  it('adiciona, altera, remove e limpa', () => {
    const { result } = renderHook(() => useCarrinho([filtro, pastilha]))
    act(() => {
      result.current.adicionar(filtro)
      result.current.adicionar(pastilha)
      result.current.adicionar(filtro)
    })
    expect(result.current.itens.map((i) => [i.produto.id, i.quantidade])).toEqual([
      [1, '2'],
      [2, '1'],
    ])
    act(() => result.current.alterar(2, 'preco', '199,00'))
    expect(result.current.itens[1].preco).toBe('199,00')
    act(() => result.current.remover(1))
    expect(result.current.itens).toHaveLength(1)
    expect(result.current.porId[2]).toBe(pastilha)
    act(() => result.current.limpar())
    expect(result.current.itens).toEqual([])
  })
})

describe('venda feita sem internet (vendaProvisoria)', () => {
  it('monta a venda no mesmo formato do banco, com número provisório e preço com 2 casas', () => {
    const linhas = [{ q: 2, pr: 10.555, produto: { codigo: 'FO-1', descricao: 'Filtro', unidade: 'UN' } }]
    const venda = vendaProvisoria({
      numero: 'OFF-3F2A',
      feitoEm: '2026-12-19T10:00:00.000Z',
      args: { p_desconto: 1, p_vencimento: null, p_observacao: 'balcão' },
      linhas,
      subtotal: 21.11,
      total: 20.11,
      forma: 'dinheiro',
      banco: null,
      cliente: null,
      veiculo: null,
      vendedor: 'Caio',
    })
    expect(venda).toMatchObject({
      id: 'OFF-3F2A',
      offline: true,
      status: 'concluida',
      desconto: 1,
      total: 20.11,
      forma_pagamento: 'dinheiro',
      observacao: 'balcão',
      vendedor: { nome: 'Caio' },
    })
    expect(venda.venda_itens).toEqual([
      { quantidade: 2, preco_unitario: 10.56, produtos: { codigo: 'FO-1', descricao: 'Filtro', unidade: 'UN' } },
    ])
  })
})
