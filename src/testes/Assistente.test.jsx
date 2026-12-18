// Janela do assistente com IA (a função do servidor é falsa aqui: não usa internet nem gasta)
import { it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('../lib/supabase.js', () => ({
  chamarFuncao: vi.fn(async () => ({
    resposta: 'Tem o FO-4567 (MANN), 3 em estoque, R$ 90,00.',
    pecas: [
      {
        id: 7,
        codigo: 'FO-4567',
        descricao: 'Filtro de óleo',
        marca: 'MANN',
        estoque: 3,
        preco_venda: 90,
        unidade: 'UN',
      },
    ],
  })),
}))
const { chamarFuncao } = await import('../lib/supabase.js')
const { default: Assistente } = await import('../components/Assistente.jsx')

it('pergunta, mostra a resposta e a peça vai para a venda com "+ Venda"', async () => {
  const aoAdicionar = vi.fn()
  const peca = { id: 7, codigo: 'FO-4567', descricao: 'Filtro de óleo', preco_venda: 90 }
  render(<Assistente produtos={[peca]} aoAdicionar={aoAdicionar} aoFechar={() => {}} />)
  fireEvent.change(screen.getByLabelText('Pergunta'), { target: { value: 'filtro de oleo sprinter' } })
  fireEvent.click(screen.getByRole('button', { name: 'Perguntar' }))
  await waitFor(() => expect(screen.getByText(/3 em estoque/)).toBeTruthy())
  expect(chamarFuncao).toHaveBeenCalledWith('assistente', {
    mensagens: [{ papel: 'usuario', texto: 'filtro de oleo sprinter' }],
  })
  fireEvent.click(screen.getByRole('button', { name: '+ Venda' }))
  expect(aoAdicionar).toHaveBeenCalledWith(peca)
})
