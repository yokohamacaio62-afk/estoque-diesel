// Testes da tela do modo offline: selo do menu e faixa amarela
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'

let off, tela
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory()
  vi.resetModules()
  off = await import('../lib/offline.js')
  tela = await import('../components/StatusConexao.jsx')
})

describe('selo de conexão e faixa', () => {
  it('com internet e nada pendente: "Online" e sem faixa amarela', () => {
    render(
      <>
        <tela.SeloConexao />
        <tela.FaixaOffline />
      </>,
    )
    expect(screen.getByText('Online')).toBeTruthy()
    expect(screen.queryByText(/modo offline/i)).toBeNull()
  })

  it('sem internet: selo "Sem internet", faixa amarela e quantos estão esperando', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    off.registrarExecutores({ venda: async () => 1 })
    render(
      <>
        <tela.SeloConexao />
        <tela.FaixaOffline />
      </>,
    )
    await act(async () => {
      await off.fetchMonitorado('https://x').catch(() => {})
      await off.enfileirar('venda', { id_offline: 'v1', args: {} }, { titulo: 'Venda OFF-1', valor: 65 })
    })
    expect(screen.getByText('Sem internet')).toBeTruthy()
    expect(screen.getByText(/Sem internet — modo offline/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Ver pendências/i }).textContent).toContain('1')
    vi.unstubAllGlobals()
  })

  it('tela que precisa de internet oferece ir para o Balcão', () => {
    const irPara = vi.fn()
    render(<tela.PrecisaInternet irPara={irPara} />)
    act(() => screen.getByRole('button', { name: 'Ir para o Balcão' }).click())
    expect(irPara).toHaveBeenCalledWith('balcao')
  })
})
