// Testes da PRÉ-NOTA (lib/notaFiscal.js): modelo, CFOP, CSOSN, desconto repartido, pendências e a planilha fiscal.
// E o código do município (IBGE) que vem pelo CEP e pelo CNPJ (lib/documentos.js).
import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  cfopDaVenda,
  escolherModelo,
  indicadorPelaIE,
  lerPlanilhaFiscal,
  montarNota,
  repartirDesconto,
} from '../lib/notaFiscal.js'
import { buscarCEP, buscarCNPJ, contatoEEnderecoDaEmpresa, cpfValido } from '../lib/documentos.js'

afterEach(() => vi.unstubAllGlobals())

const LOJA = {
  razao_social: 'YOKOHAMA PECAS LTDA',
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
  serie_nfce: 1,
  proximo_numero_nfce: 15001,
  serie_nfe: 1,
  proximo_numero_nfe: 3201,
  ambiente: 'homologacao',
  csosn_padrao: '102',
  pis_cofins_cst: '49',
  informacoes_complementares: 'DOCUMENTO EMITIDO POR ME OU EPP OPTANTE PELO SIMPLES NACIONAL.',
}
const peca = (extra = {}) => ({
  codigo: 'F1',
  descricao: 'Filtro',
  unidade: 'un',
  ncm: '84212300',
  cest: null,
  origem: 0,
  csosn: null,
  cfop_venda: null,
  ...extra,
})
const venda = (extra = {}) => ({
  id: 7,
  status: 'concluida',
  subtotal: 130,
  desconto: 0,
  total: 130,
  forma_pagamento: 'pix',
  clientes: null,
  venda_itens: [
    { quantidade: 2, preco_unitario: 50, produtos: peca() },
    { quantidade: 1, preco_unitario: 30, produtos: peca({ codigo: 'B2', csosn: '500', cest: '0100100' }) },
  ],
  ...extra,
})
const CLIENTE_CNPJ = {
  nome: 'Transportes Silva',
  documento: '11.444.777/0001-61',
  ie: '987654321098',
  indicador_ie: 1,
  logradouro: 'Rua B',
  numero: '5',
  bairro: 'Vila',
  cidade: 'São Paulo',
  codigo_municipio: '3550308',
  uf: 'SP',
  cep: '02002000',
}

describe('pré-nota: modelo e CFOP', () => {
  it('balcão sem cliente = NFC-e; CNPJ ou outro estado = NF-e; dá para forçar', () => {
    expect(escolherModelo({ cliente: null, empresa: LOJA })).toBe(65)
    expect(escolherModelo({ cliente: { documento: '529.982.247-25', uf: 'SP' }, empresa: LOJA })).toBe(65)
    expect(escolherModelo({ cliente: CLIENTE_CNPJ, empresa: LOJA })).toBe(55)
    expect(escolherModelo({ cliente: { documento: '52998224725', uf: 'MG' }, empresa: LOJA })).toBe(55)
    expect(escolherModelo({ cliente: null, empresa: LOJA, forcar: '55' })).toBe(55)
  })
  it('CFOP: 5102 normal, 5405 com ST, 6102/6404 para outro estado; o da peça vale', () => {
    expect(cfopDaVenda({ csosn: '102' })).toBe('5102')
    expect(cfopDaVenda({ csosn: '500' })).toBe('5405')
    expect(cfopDaVenda({ csosn: '102', outroEstado: true })).toBe('6102')
    expect(cfopDaVenda({ csosn: '500', outroEstado: true })).toBe('6404')
    expect(cfopDaVenda({ csosn: '102', cfopDaPeca: '5.656' })).toBe('5656')
    // CFOP de dentro do estado não vale numa venda para fora
    expect(cfopDaVenda({ csosn: '102', cfopDaPeca: '5102', outroEstado: true })).toBe('6102')
  })
  it('IE digitada → situação: vazio 9, ISENTO 2, número 1', () => {
    expect(indicadorPelaIE('')).toBe(9)
    expect(indicadorPelaIE('isento')).toBe(2)
    expect(indicadorPelaIE('123.456.789.012')).toBe(1)
  })
})

describe('pré-nota: valores', () => {
  it('reparte o desconto proporcional, em centavos, e a soma bate', () => {
    const partes = repartirDesconto([100, 30], 13)
    expect(partes).toEqual([10, 3])
    const tres = repartirDesconto([10, 10, 10], 10)
    expect(tres.reduce((s, v) => s + v, 0)).toBeCloseTo(10, 10)
    expect(tres).toEqual([3.33, 3.33, 3.34])
    expect(repartirDesconto([50], 0)).toEqual([0])
  })
  it('monta a NFC-e do balcão sem pendências', () => {
    const { nota, pendencias, podeEmitir } = montarNota(venda({ desconto: 13, total: 117 }), LOJA)
    expect(pendencias).toEqual([])
    expect(podeEmitir).toBe(true)
    expect(nota.modelo).toBe(65)
    expect(nota.numero).toBe(15001)
    expect(nota.destinatario).toBeNull()
    expect(nota.itens.map((i) => [i.cfop, i.csosn, i.unidade])).toEqual([
      ['5102', '102', 'UN'],
      ['5405', '500', 'UN'],
    ])
    expect(nota.totais).toEqual({ produtos: 130, desconto: 13, total: 117 })
    expect(nota.pagamentos[0]).toMatchObject({ codigo: '17', valor: 117 })
    expect(nota.emitente.codigo_municipio).toBe('3550308')
  })
  it('NF-e para empresa leva o destinatário completo', () => {
    const { nota, pendencias } = montarNota(venda({ clientes: CLIENTE_CNPJ }), LOJA)
    expect(pendencias).toEqual([])
    expect(nota.modelo).toBe(55)
    expect(nota.numero).toBe(3201)
    expect(nota.destinatario).toMatchObject({ cnpj: '11444777000161', ie: '987654321098', indicador_ie: 1 })
    expect(nota.consumidor_final).toBe(0)
  })
})

describe('pré-nota: o que falta', () => {
  it('peça sem NCM, ST sem CEST, loja sem dados, total que não bate', () => {
    const ruim = venda({
      total: 999,
      venda_itens: [
        { quantidade: 1, preco_unitario: 50, produtos: peca({ ncm: null }) },
        { quantidade: 1, preco_unitario: 80, produtos: peca({ codigo: 'X9', csosn: '500' }) },
      ],
    })
    const { pendencias, podeEmitir } = montarNota(ruim, { ...LOJA, cnpj: '123', codigo_municipio: null })
    expect(podeEmitir).toBe(false)
    expect(pendencias.join('\n')).toMatch(/F1: falta o NCM/)
    expect(pendencias.join('\n')).toMatch(/X9: .*falta o CEST/)
    expect(pendencias.join('\n')).toMatch(/Loja: CNPJ/)
    expect(pendencias.join('\n')).toMatch(/Loja: endereço incompleto/)
    expect(pendencias.join('\n')).toMatch(/não bate com o total/)
  })
  it('sem dados da loja, venda cancelada, NF-e sem cliente, NFC-e para outro estado', () => {
    expect(montarNota(venda(), null).pendencias[0]).toMatch(/Dados fiscais da loja/)
    expect(montarNota(venda({ status: 'cancelada' }), LOJA).pendencias.join()).toMatch(/cancelada/)
    expect(montarNota(venda(), LOJA, { modelo: '55' }).pendencias.join()).toMatch(/NF-e precisa de um cliente/)
    const deFora = venda({ clientes: { ...CLIENTE_CNPJ, documento: '52998224725', uf: 'MG', indicador_ie: 9 } })
    expect(montarNota(deFora, LOJA, { modelo: '65' }).pendencias.join()).toMatch(/só para venda dentro do estado/)
    expect(montarNota(deFora, LOJA).avisos.join()).toMatch(/outro estado \(MG\)/)
  })
  it('cliente com CPF inválido e contribuinte sem IE', () => {
    const cliente = { ...CLIENTE_CNPJ, documento: '123.456.789-00' }
    expect(montarNota(venda({ clientes: cliente }), LOJA).pendencias.join()).toMatch(/CPF inválido/)
    const semIE = { ...CLIENTE_CNPJ, ie: '' }
    expect(montarNota(venda({ clientes: semIE }), LOJA).pendencias.join()).toMatch(/contribuinte, mas sem IE/)
  })
  it('homologação e PIS/COFINS sempre avisam', () => {
    const { avisos } = montarNota(venda(), LOJA)
    expect(avisos.join()).toMatch(/HOMOLOGAÇÃO/)
    expect(avisos.join()).toMatch(/PIS\/COFINS com CST 49/)
  })
})

describe('planilha do fiscal das peças', () => {
  it('lê os títulos da Trillenium ou do modelo e confere cada valor', () => {
    const { itens, erros } = lerPlanilhaFiscal([
      ['Código', 'NCM', 'CEST', 'CST/CSOSN', 'CFOP', 'Origem'],
      ['F1', '8421.23.00', '', '102', '', '0'],
      ['B2', '84099190', '01.001.00', '500', '5.405', '2'],
      ['X1', '123', '', '', '', ''],
      ['X2', '84099190', '', '999', '', ''],
      ['', '84099190', '', '', '', ''],
    ])
    expect(itens).toEqual([
      { codigo: 'F1', ncm: '84212300', cest: '', csosn: '102', cfop_venda: '', origem: '0' },
      { codigo: 'B2', ncm: '84099190', cest: '0100100', csosn: '500', cfop_venda: '5405', origem: '2' },
    ])
    expect(erros).toEqual([
      'Linha 4 (X1): NCM precisa de 8 números.',
      'Linha 5 (X2): CSOSN 999 não existe.',
      'Linha 6: sem código.',
    ])
  })
  it('sem a coluna de código ou sem nenhuma coluna fiscal', () => {
    expect(lerPlanilhaFiscal([['ncm'], ['84212300']]).erros[0]).toMatch(/codigo/)
    expect(
      lerPlanilhaFiscal([
        ['codigo', 'descricao'],
        ['F1', 'x'],
      ]).erros[0],
    ).toMatch(/coluna fiscal/)
  })
})

describe('código do município (IBGE) e CPF', () => {
  const resposta = (corpo) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(corpo) })
  it('o CEP traz o código do IBGE', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        resposta({ logradouro: 'Praça da Sé', bairro: 'Sé', localidade: 'São Paulo', uf: 'SP', ibge: '3550308' }),
      ),
    )
    expect((await buscarCEP('01001-000')).ibge).toBe('3550308')
  })
  it('o CNPJ traz o código do IBGE (pelo CEP, ou o da Receita se o CEP falhar)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url) =>
        url.includes('brasilapi')
          ? resposta({
              razao_social: 'X LTDA',
              cep: '01001000',
              municipio: 'SAO PAULO',
              uf: 'SP',
              codigo_municipio_ibge: 3550308,
            })
          : Promise.resolve({ ok: false, status: 500 }),
      ),
    )
    const empresa = await buscarCNPJ('11222333000181')
    expect(empresa.codigo_municipio).toBe('3550308')
    expect(contatoEEnderecoDaEmpresa({}, empresa).codigo_municipio).toBe('3550308')
  })
  it('confere o CPF', () => {
    expect(cpfValido('529.982.247-25')).toBe(true)
    expect(cpfValido('529.982.247-26')).toBe(false)
    expect(cpfValido('11111111111')).toBe(false)
  })
})
