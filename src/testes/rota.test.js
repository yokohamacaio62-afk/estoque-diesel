// Testes do ENDEREÇO POR TELA (src/lib/rota.js): #/balcao abre o Balcão; endereço estranho cai no Painel.
import { describe, it, expect, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { paginaDoEndereco, enderecoDaPagina, usePaginaNaUrl } from '../lib/rota.js'

const IDS = ['painel', 'balcao', 'financeiro']

describe('endereço → tela', () => {
  it('lê o nome da tela depois do #/', () => {
    expect(paginaDoEndereco('#/balcao', IDS)).toBe('balcao')
    expect(paginaDoEndereco('#/Financeiro', IDS)).toBe('financeiro')
    expect(paginaDoEndereco('#balcao', IDS)).toBe('balcao')
    expect(paginaDoEndereco('#/balcao/123?x=1', IDS)).toBe('balcao')
  })
  it('vazio ou desconhecido abre o Painel', () => {
    for (const endereco of ['', '#', '#/', '#/nao-existe', undefined])
      expect(paginaDoEndereco(endereco, IDS)).toBe('painel')
  })
  it('tela → endereço', () => {
    expect(enderecoDaPagina('balcao')).toBe('#/balcao')
  })
})

describe('usePaginaNaUrl', () => {
  afterEach(() => {
    window.location.hash = ''
  })
  it('começa pela tela do endereço, muda o endereço ao trocar e acompanha o "voltar"', async () => {
    window.location.hash = '#/financeiro'
    const { result } = renderHook(() => usePaginaNaUrl(IDS))
    expect(result.current[0]).toBe('financeiro')
    act(() => result.current[1]('balcao'))
    expect(result.current[0]).toBe('balcao')
    expect(window.location.hash).toBe('#/balcao')
    await act(async () => {
      window.location.hash = '#/painel'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(result.current[0]).toBe('painel')
  })
})
