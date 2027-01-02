// Janela da NOTA FISCAL da venda (PreNota + NotasDaVenda): quem pode emitir, emitir, cancelar.
// O servidor é falso aqui (lib/api/fiscal.js simulado): não fala com a Focus.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const EMPRESA = {
  razao_social: 'LOJA TESTE LTDA',
  cnpj: '11222333000181',
  ie: '123456789012',
  crt: 1,
  logradouro: 'Rua A',
  numero: '10',
  bairro: 'Centro',
  municipio: 'São Paulo',
  codigo_municipio: '3550308',
  uf: 'SP',
  cep: '01001000',
  serie_nfe: 1,
  proximo_numero_nfe: 3201,
  ambiente: 'homologacao',
}
const VENDA = {
  id: 9,
  status: 'concluida',
  desconto: 0,
  total: 90,
  forma_pagamento: 'pix',
  clientes: {
    nome: 'Maria Teste',
    documento: '52998224725',
    indicador_ie: 9,
    logradouro: 'Rua B',
    numero: '5',
    bairro: 'Vila',
    cidade: 'Suzano',
    codigo_municipio: '3552502',
    uf: 'SP',
    cep: '08670000',
  },
  venda_itens: [
    { quantidade: 2, preco_unitario: 45, produtos: { codigo: 'F1', descricao: 'Filtro', ncm: '84212300' } },
  ],
}
const AUTORIZADA = {
  id: 1,
  venda_id: 9,
  modelo: 55,
  serie: 1,
  numero: 3201,
  ambiente: 'homologacao',
  situacao: 'autorizada',
  chave: '35270111222333000181550010000032011000224079',
  valor_total: 90,
  xml_path: 'homologacao/2027-01/x-nfe.xml',
  danfe_path: 'homologacao/2027-01/x-danfe.pdf',
  criado_em: '2027-01-02T18:00:00Z',
  autorizada_em: '2027-01-02T18:00:02Z',
}

vi.mock('../lib/api/fiscal.js', () => ({
  buscarVendaParaNota: vi.fn(async () => ({ data: VENDA, error: null })),
  lerEmpresaFiscal: vi.fn(async () => ({ data: EMPRESA, error: null })),
  listarNotasDaVenda: vi.fn(async () => ({ data: [], error: null })),
  emitirNota: vi.fn(async () => ({ nota: AUTORIZADA })),
  atualizarNota: vi.fn(),
  cancelarNota: vi.fn(async () => ({
    nota: { ...AUTORIZADA, situacao: 'cancelada', motivo_cancelamento: 'cliente desistiu da compra' },
  })),
  linkArquivoNota: vi.fn(async () => ({ data: { signedUrl: 'http://x/danfe.pdf' }, error: null })),
}))
const api = await import('../lib/api/fiscal.js')
const { default: PreNota } = await import('../components/PreNota.jsx')

const toasts = { ok: vi.fn(), erro: vi.fn() }
const CAIXA = { id: 'c', ativo: true, papel: 'funcionario', caixa: true }
const abrir = (perfil, extra = {}) =>
  render(<PreNota vendaId={9} perfil={perfil} toasts={toasts} aoFechar={() => {}} modeloInicial="55" {...extra} />)

beforeEach(() => vi.clearAllMocks())

describe('nota fiscal da venda', () => {
  it('funcionário que não é Caixa vê a nota, mas não emite', async () => {
    abrir({ id: 'f', ativo: true, papel: 'funcionario', caixa: false })
    const botao = await screen.findByRole('button', { name: 'Emitir NF-e' })
    expect(botao.disabled).toBe(true)
    expect(screen.getByText(/Só quem é Caixa ou administrador/)).toBeTruthy()
  })

  it('Caixa emite: a nota autorizada aparece com DANFE e XML', async () => {
    abrir(CAIXA)
    const botao = await screen.findByRole('button', { name: 'Emitir NF-e' })
    expect(botao.disabled).toBe(false)
    fireEvent.click(botao)
    await waitFor(() => expect(screen.getByText('NF-e nº 3201')).toBeTruthy())
    expect(api.emitirNota).toHaveBeenCalledWith(9, '55')
    expect(screen.getByText('Autorizada')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Abrir DANFE' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Baixar XML' })).toBeTruthy()
    // com a nota autorizada, não dá para emitir outra
    expect(screen.getByRole('button', { name: 'Emitir NF-e' }).disabled).toBe(true)
    expect(toasts.ok).toHaveBeenCalledWith(expect.stringMatching(/autorizada/))
  })

  it('NFC-e (cupom) ainda não emite', async () => {
    abrir(CAIXA, { modeloInicial: '65' })
    const botao = await screen.findByRole('button', { name: 'Emitir NFC-e' })
    expect(botao.disabled).toBe(true)
    expect(screen.getByText(/NFC-e \(cupom do balcão\) ainda não está ligada/)).toBeTruthy()
  })

  it('cancelar pede o motivo de 15 letras ou mais', async () => {
    api.listarNotasDaVenda.mockResolvedValueOnce({ data: [AUTORIZADA], error: null })
    abrir({ id: 'a', ativo: true, papel: 'admin' })
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar nota' }))
    const confirmar = screen.getByRole('button', { name: 'Cancelar a nota' })
    fireEvent.change(screen.getByLabelText(/Motivo do cancelamento/), { target: { value: 'errei' } })
    expect(confirmar.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText(/Motivo do cancelamento/), {
      target: { value: 'cliente desistiu da compra' },
    })
    expect(confirmar.disabled).toBe(false)
    fireEvent.click(confirmar)
    await waitFor(() => expect(screen.getByText('Cancelada')).toBeTruthy())
    expect(api.cancelarNota).toHaveBeenCalledWith(1, 'cliente desistiu da compra')
    expect(screen.getByText(/Motivo do cancelamento: cliente desistiu da compra/)).toBeTruthy()
  })
})
