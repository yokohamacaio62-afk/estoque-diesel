// Tradução da nota para a Focus NFe e da resposta dela (supabase/functions/nota-fiscal/paraFocus.js).
// A nota vem da própria pré-nota (montarNota), do jeito que a função do servidor faz.
import { describe, it, expect } from 'vitest'
import { montarNota, podeEmitirNota, problemaNaJustificativa } from '../lib/notaFiscal.js'
import {
  NOME_HOMOLOGACAO,
  horaDeBrasilia,
  lerRespostaCancelamento,
  lerRespostaFocus,
  mensagemDeErroFocus,
  notaParaFocus,
} from '../../supabase/functions/nota-fiscal/paraFocus.js'

const LOJA = {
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
  csosn_padrao: '102',
  pis_cofins_cst: '49',
  informacoes_complementares: 'DOCUMENTO EMITIDO POR ME OU EPP OPTANTE PELO SIMPLES NACIONAL.',
}
const CLIENTE_CPF = {
  nome: 'Maria Teste',
  documento: '529.982.247-25',
  indicador_ie: 9,
  email: 'maria@teste.com',
  logradouro: 'Rua B',
  numero: '5',
  bairro: 'Vila',
  cidade: 'Suzano',
  codigo_municipio: '3552502',
  uf: 'SP',
  cep: '08670000',
}
const peca = (extra = {}) => ({
  codigo: 'F1',
  descricao: 'Filtro',
  unidade: 'un',
  ncm: '84212300',
  origem: 0,
  ...extra,
})
const venda = (extra = {}) => ({
  id: 9,
  status: 'concluida',
  desconto: 10,
  total: 120,
  forma_pagamento: 'credito',
  clientes: CLIENTE_CPF,
  venda_itens: [
    { quantidade: 2, preco_unitario: 50, produtos: peca() },
    { quantidade: 1, preco_unitario: 30, produtos: peca({ codigo: 'B2', csosn: '500', cest: '0100100' }) },
  ],
  ...extra,
})
const notaDe = (v = venda(), loja = LOJA) => montarNota(v, loja, { modelo: '55' }).nota

describe('quem emite e o motivo do cancelamento', () => {
  it('só administrador ou Caixa, e ativo', () => {
    expect(podeEmitirNota({ ativo: true, papel: 'admin' })).toBe(true)
    expect(podeEmitirNota({ ativo: true, papel: 'funcionario', caixa: true })).toBe(true)
    expect(podeEmitirNota({ ativo: true, papel: 'funcionario', caixa: false })).toBe(false)
    expect(podeEmitirNota({ ativo: false, papel: 'admin' })).toBe(false)
    expect(podeEmitirNota(null)).toBe(false)
  })
  it('motivo de 15 a 255 letras', () => {
    expect(problemaNaJustificativa('errei')).toMatch(/15 letras/)
    expect(problemaNaJustificativa('   cliente desistiu da compra   ')).toBeNull()
    expect(problemaNaJustificativa('x'.repeat(256))).toMatch(/255/)
  })
})

describe('nota para a Focus (NF-e)', () => {
  it('hora de Brasília com o fuso -03:00', () => {
    expect(horaDeBrasilia('2027-01-02T01:30:00.000Z')).toBe('2027-01-01T22:30:00-03:00')
  })

  it('cabeçalho, destinatário com CPF e, em homologação, o nome que a SEFAZ exige', () => {
    const f = notaParaFocus(notaDe())
    expect(f).toMatchObject({
      natureza_operacao: 'Venda de mercadoria',
      tipo_documento: 1,
      finalidade_emissao: 1,
      local_destino: 1,
      consumidor_final: 1,
      presenca_comprador: 1,
      modalidade_frete: 9,
      cnpj_emitente: '11222333000181',
      inscricao_estadual_emitente: '123456789012',
      nome_destinatario: NOME_HOMOLOGACAO,
      cpf_destinatario: '52998224725',
      indicador_inscricao_estadual_destinatario: 9,
      codigo_municipio_destinatario: '3552502',
      uf_destinatario: 'SP',
      valor_produtos: 130,
      valor_desconto: 10,
      valor_total: 120,
    })
    expect(f.data_emissao).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d-03:00$/)
    expect(f).not.toHaveProperty('cnpj_destinatario')
    expect(f).not.toHaveProperty('inscricao_estadual_destinatario')
    // quem numera é a Focus; nome e endereço da loja vêm do cadastro dela
    expect(f).not.toHaveProperty('numero')
    expect(f).not.toHaveProperty('serie')
    expect(f).not.toHaveProperty('nome_emitente')
  })

  it('em produção vai o nome de verdade do cliente', () => {
    const f = notaParaFocus(notaDe(venda(), { ...LOJA, ambiente: 'producao' }))
    expect(f.nome_destinatario).toBe('Maria Teste')
  })

  it('cliente com CNPJ e IE, de outro estado', () => {
    const cliente = {
      ...CLIENTE_CPF,
      nome: 'Transportes Silva',
      documento: '11.444.777/0001-61',
      ie: '987654321098',
      indicador_ie: 1,
      uf: 'MG',
      cidade: 'Belo Horizonte',
      codigo_municipio: '3106200',
    }
    const f = notaParaFocus(notaDe(venda({ clientes: cliente })))
    expect(f).toMatchObject({
      cnpj_destinatario: '11444777000161',
      indicador_inscricao_estadual_destinatario: 1,
      inscricao_estadual_destinatario: '987654321098',
      local_destino: 2,
      consumidor_final: 0,
    })
    expect(f).not.toHaveProperty('cpf_destinatario')
    expect(f.items.map((i) => i.cfop)).toEqual(['6102', '6404'])
  })

  it('peças: NCM, CEST só com ST, CSOSN, PIS/COFINS e o desconto repartido', () => {
    const [filtro, bico] = notaParaFocus(notaDe()).items
    expect(filtro).toMatchObject({
      numero_item: 1,
      codigo_produto: 'F1',
      codigo_ncm: '84212300',
      cfop: '5102',
      unidade_comercial: 'UN',
      quantidade_comercial: 2,
      valor_unitario_comercial: 50,
      valor_bruto: 100,
      icms_origem: 0,
      icms_situacao_tributaria: '102',
      pis_situacao_tributaria: '49',
      cofins_situacao_tributaria: '49',
      inclui_no_total: 1,
    })
    expect(filtro).not.toHaveProperty('cest')
    expect(bico).toMatchObject({ cest: '0100100', cfop: '5405', icms_situacao_tributaria: '500' })
    expect(filtro.valor_desconto + bico.valor_desconto).toBeCloseTo(10, 10)
  })

  it('pagamento: cartão e PIX com "sem integração"; boleto e prazo como a prazo', () => {
    const pag = (forma) => notaParaFocus(notaDe(venda({ forma_pagamento: forma }))).formas_pagamento[0]
    expect(pag('credito')).toEqual({
      forma_pagamento: '03',
      valor_pagamento: 120,
      indicador_pagamento: 0,
      tipo_integracao: 2,
    })
    expect(pag('pix')).toMatchObject({ forma_pagamento: '17', tipo_integracao: 2 })
    expect(pag('dinheiro')).toEqual({ forma_pagamento: '01', valor_pagamento: 120, indicador_pagamento: 0 })
    expect(pag('boleto')).toMatchObject({ forma_pagamento: '15', indicador_pagamento: 1 })
    expect(pag('prazo')).toMatchObject({ forma_pagamento: '05', indicador_pagamento: 1 })
  })

  it('NFC-e ainda não vai', () => {
    expect(() => notaParaFocus({ ...notaDe(), modelo: 65 })).toThrow(/NF-e/)
  })
})

describe('resposta da Focus', () => {
  it('autorizada: número, série, chave (sem o "NFe" da frente) e onde baixar', () => {
    const r = lerRespostaFocus({
      status: 'autorizado',
      status_sefaz: '100',
      mensagem_sefaz: 'Autorizado o uso da NF-e',
      numero: '3201',
      serie: '1',
      chave_nfe: 'NFe35270111222333000181550010000032011234567890',
      caminho_xml_nota_fiscal: '/arquivos/x-nfe.xml',
      caminho_danfe: '/arquivos/x.pdf',
    })
    expect(r).toEqual({
      situacao: 'autorizada',
      status_sefaz: '100',
      motivo: 'Autorizado o uso da NF-e',
      numero: 3201,
      serie: 1,
      chave: '35270111222333000181550010000032011234567890',
      protocolo: null,
      caminho_xml: '/arquivos/x-nfe.xml',
      caminho_danfe: '/arquivos/x.pdf',
    })
  })

  it('processando, rejeitada e cancelada', () => {
    expect(lerRespostaFocus({ status: 'processando_autorizacao' }).situacao).toBe('processando')
    const rejeitada = lerRespostaFocus({
      status: 'erro_autorizacao',
      status_sefaz: '225',
      mensagem_sefaz: 'Rejeição: Falha no Schema',
    })
    expect(rejeitada).toMatchObject({ situacao: 'rejeitada', status_sefaz: '225', motivo: 'Rejeição: Falha no Schema' })
    expect(rejeitada).not.toHaveProperty('numero')
    expect(lerRespostaFocus({ status: 'cancelado', caminho_xml_cancelamento: '/c.xml' })).toMatchObject({
      situacao: 'cancelada',
      caminho_xml_cancelamento: '/c.xml',
    })
  })

  it('erro da própria Focus vira texto simples', () => {
    const r = lerRespostaFocus(
      {
        codigo: 'requisicao_invalida',
        mensagem: 'Dados inválidos',
        erros: [{ campo: 'codigo_ncm', mensagem: 'inválido' }],
      },
      422,
    )
    expect(r).toEqual({ situacao: 'erro', status_sefaz: null, motivo: 'Dados inválidos · codigo_ncm: inválido' })
    expect(mensagemDeErroFocus({}, 401)).toMatch(/token/)
    expect(mensagemDeErroFocus({}, 429)).toMatch(/1 minuto/)
    expect(mensagemDeErroFocus({}, 500)).toBe('A Focus respondeu com erro (500).')
  })

  it('cancelamento aceito ou recusado', () => {
    expect(
      lerRespostaCancelamento({ status: 'cancelado', status_sefaz: '135', caminho_xml_cancelamento: '/c.xml' }),
    ).toEqual({
      cancelada: true,
      status_sefaz: '135',
      caminho_xml_cancelamento: '/c.xml',
    })
    expect(
      lerRespostaCancelamento({
        status: 'erro_cancelamento',
        mensagem_sefaz: 'Rejeição: Prazo de Cancelamento Superior',
      }),
    ).toEqual({ cancelada: false, motivo: 'Rejeição: Prazo de Cancelamento Superior' })
  })
})
