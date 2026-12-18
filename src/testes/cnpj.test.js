// Testes da busca pelo CNPJ (lib/documentos.js): formatar, conferir os dígitos e preencher pelo cadastro da Receita.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { formatarCNPJ, cnpjValido, buscarCNPJ } from '../lib/documentos.js'

afterEach(() => vi.unstubAllGlobals())

const RECEITA = {
  cnpj: '11222333000181',
  razao_social: 'DISTRIBUIDORA DIESEL FORTE LTDA',
  nome_fantasia: 'DIESEL FORTE',
  ddd_telefone_1: '1140001000',
  email: 'VENDAS@DIESELFORTE.COM.BR',
  descricao_tipo_de_logradouro: 'RUA',
  logradouro: 'TIBURCIO DE SOUSA',
  numero: '120',
  complemento: 'GALPAO 2',
  bairro: 'ITAIM PAULISTA',
  municipio: 'SAO PAULO',
  uf: 'SP',
  cep: '08140000',
  descricao_situacao_cadastral: 'ATIVA',
}
const resposta = (corpo, status = 200) =>
  Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(corpo) })

describe('CNPJ', () => {
  it('formata enquanto digita', () => {
    expect(formatarCNPJ('11222333000181')).toBe('11.222.333/0001-81')
    expect(formatarCNPJ('11222')).toBe('11.222')
  })
  it('confere os dígitos verificadores', () => {
    expect(cnpjValido('11.222.333/0001-81')).toBe(true)
    expect(cnpjValido('11.222.333/0001-82')).toBe(false)
    expect(cnpjValido('11111111111111')).toBe(false)
  })
  it('preenche pelo cadastro da Receita; rua, bairro e cidade com acento vêm do CEP', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url) =>
        url.includes('brasilapi')
          ? resposta(RECEITA)
          : resposta({
              logradouro: 'Rua Tibúrcio de Sousa',
              bairro: 'Itaim Paulista',
              localidade: 'São Paulo',
              uf: 'SP',
            }),
      ),
    )
    const empresa = await buscarCNPJ('11.222.333/0001-81')
    expect(empresa).toMatchObject({
      razao_social: 'DISTRIBUIDORA DIESEL FORTE LTDA',
      nome_fantasia: 'DIESEL FORTE',
      telefone: '(11) 4000-1000',
      email: 'vendas@dieselforte.com.br',
      cep: '08140-000',
      logradouro: 'Rua Tibúrcio de Sousa',
      numero: '120',
      complemento: 'Galpao 2',
      bairro: 'Itaim Paulista',
      cidade: 'São Paulo',
      uf: 'SP',
      situacao: 'ATIVA',
    })
    expect(fetch.mock.calls[0][0]).toBe('https://brasilapi.com.br/api/cnpj/v1/11222333000181')
  })
  it('sem o CEP, usa o endereço da Receita arrumado', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url) => (url.includes('brasilapi') ? resposta(RECEITA) : resposta({ erro: true }))),
    )
    const empresa = await buscarCNPJ('11222333000181')
    expect([empresa.logradouro, empresa.bairro, empresa.cidade]).toEqual([
      'Rua Tiburcio de Sousa',
      'Itaim Paulista',
      'Sao Paulo',
    ])
  })
  it('CNPJ que não existe devolve null; CNPJ com dígito errado nem consulta', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => resposta({ message: 'CNPJ não encontrado' }, 404)),
    )
    expect(await buscarCNPJ('11222333000181')).toBeNull()
    expect(await buscarCNPJ('11222333000182')).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
