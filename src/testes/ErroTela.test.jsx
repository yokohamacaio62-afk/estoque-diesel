// Tela de erro: se uma tela quebrar, aparece a mensagem com "Recarregar" em vez de tudo branco
import { it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import ErroTela from '../components/ErroTela.jsx'

function TelaQuebrada() {
  throw new Error('defeito de teste')
}

it('mostra a mensagem amigável quando uma tela quebra', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {}) // o React avisa no console; aqui é esperado
  render(
    <ErroTela>
      <TelaQuebrada />
    </ErroTela>,
  )
  expect(screen.getByText('Algo deu errado nesta tela')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Recarregar' })).toBeTruthy()
  expect(screen.getByText(/defeito de teste/)).toBeTruthy()
})
