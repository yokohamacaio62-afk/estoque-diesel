// Tela de Alterações: os valores guardados aparecem do jeito que a pessoa entende
import { it, expect } from 'vitest'
import { mostrarValor } from '../pages/Alteracoes.jsx'

const normalizarEspacos = (s) => s.replace(/\s/g, ' ')

it('dinheiro, sim/não, vendedor, papel e data', () => {
  expect(normalizarEspacos(mostrarValor('preco_venda', '55'))).toBe('R$ 55,00')
  expect(mostrarValor('prazo_liberado', 'true')).toBe('Sim')
  expect(mostrarValor('ativo', 'false')).toBe('Não')
  expect(mostrarValor('vendedor_id', 'abc', { abc: 'João' })).toBe('João')
  expect(mostrarValor('papel', 'admin')).toBe('Administrador')
  expect(mostrarValor('saldo_inicial_em', '2026-12-01')).toBe('01/12/2026')
  expect(mostrarValor('limite_credito', null)).toBe('—')
})
