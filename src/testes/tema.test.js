// Testes do TEMA claro/escuro (src/lib/tema.js): escolha salva, padrão e o atributo no <html>.
import { describe, it, expect, beforeEach } from 'vitest'
import { temaAtual, temaSalvo, salvarTema } from '../lib/tema.js'

beforeEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.tema
})

describe('tema claro / escuro', () => {
  it('sem escolha salva, segue o sistema (aqui o sistema está no claro)', () => {
    expect(temaSalvo()).toBe(null)
    expect(temaAtual()).toBe('claro')
  })
  it('o botão salva a escolha neste computador e já aplica no <html>', () => {
    salvarTema('escuro')
    expect(localStorage.getItem('tema')).toBe('escuro')
    expect(document.documentElement.dataset.tema).toBe('escuro')
    expect(temaAtual()).toBe('escuro')
  })
  it('valor estranho salvo é ignorado', () => {
    localStorage.setItem('tema', 'roxo')
    expect(temaSalvo()).toBe(null)
    expect(temaAtual()).toBe('claro')
  })
})
