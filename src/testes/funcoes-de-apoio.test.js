// Testes das funções de apoio de src/lib: formatos.js (dinheiro, %), busca.js, datas.js, documentos.js (CEP, NCM,
// placas, CNPJ) e arquivos.js (CSV, nomes de arquivo)
import { describe, it, expect } from 'vitest'
import { centavos, moeda, qtd, lerNumero, lerDinheiro, lerPorcentagem, numeroNaTela, plural } from '../lib/formatos.js'
import { combinaBusca } from '../lib/busca.js'
import { estoqueBaixo, nomePagamento } from '../lib/regras.js'
import { lerCSV, gerarCSV, paraNomeDeArquivo, nomeArquivoPedido } from '../lib/arquivos.js'
import { somarDias, dataCurta, diasEntre } from '../lib/datas.js'
import {
  contatoEEnderecoDaEmpresa,
  formatarCEP,
  limparCEP,
  enderecoCliente,
  limparChassi,
  formatarNCM,
  placaValida,
  formatarPlaca,
} from '../lib/documentos.js'

const normalizarEspacos = (s) => s.replace(/\s/g, ' ') // o Intl usa espaço especial entre "R$" e o número

describe('dinheiro e números', () => {
  it('formata em reais', () => {
    expect(normalizarEspacos(moeda(1234.5))).toBe('R$ 1.234,50')
    expect(normalizarEspacos(moeda(null))).toBe('R$ 0,00')
  })
  it('lê números escritos do jeito brasileiro ou americano', () => {
    expect(lerNumero('1.234,56')).toBe(1234.56)
    expect(lerNumero('1234,5')).toBe(1234.5)
    expect(lerDinheiro('10,555')).toBe(10.56)
    expect(lerDinheiro('')).toBe(0)
    expect(lerDinheiro('abc')).toBeNaN()
    expect(lerNumero('1234.56')).toBe(1234.56)
    expect(lerNumero('R$ 90,00')).toBe(90)
    expect(lerNumero('')).toBe(0)
    expect(lerNumero('abc')).toBeNaN()
  })
  it('lê o ponto de milhar sem vírgula ("1.500" = mil e quinhentos)', () => {
    expect(lerNumero('1.500')).toBe(1500)
    expect(lerNumero('R$ 3.200')).toBe(3200)
    expect(lerNumero('12.345.678')).toBe(12345678)
    expect(lerDinheiro('1.500')).toBe(1500)
    // com 1, 2 ou 4+ casas depois do ponto, o ponto é decimal
    expect(lerNumero('2.5')).toBe(2.5)
    expect(lerNumero('10.25')).toBe(10.25)
    expect(lerNumero('0.125')).toBe(0.125)
    // número de verdade passa direto (não vira texto)
    expect(lerNumero(1.125)).toBe(1.125)
  })
  it('sobra de conta perto de zero não aparece como "-R$ 0,00"', () => {
    expect(moeda(-0.0000001)).toBe(moeda(0))
    expect(moeda(0.1 + 0.2 - 0.3)).toBe(moeda(0))
    expect(qtd(-0.0001)).toBe('0')
  })
  it('planilha: texto que começa com = + @ não vira fórmula no Excel (e volta igual ao importar)', () => {
    const colunas = [
      { titulo: 'nome', valor: (l) => l.nome },
      { titulo: 'saldo', valor: (l) => l.saldo },
    ]
    const csv = gerarCSV(
      [
        { nome: '=HYPERLINK("http://golpe","clique")', saldo: '-12,50' },
        { nome: '@SOMA(A1)', saldo: '+5' },
      ],
      colunas,
    )
    expect(csv).toContain(`"'=HYPERLINK(""http://golpe"",""clique"")"`)
    expect(csv).toContain(';-12,50') // número negativo continua número
    expect(csv).toContain("'@SOMA(A1)")
    const lido = lerCSV(csv)
    expect(lido[1][0]).toBe('=HYPERLINK("http://golpe","clique")')
    expect(lido[2]).toEqual(['@SOMA(A1)', '+5'])
  })
  it('centavos: meio centavo sobe, igual ao banco e à nota (10,605 → 10,61)', () => {
    expect(centavos(10.1 * 1.05)).toBe(10.61) // Math.round(x * 100) / 100 dava 10,60
    expect(centavos(1.005)).toBe(1.01)
    expect(centavos(5.025)).toBe(5.03)
    expect(centavos(0.1 + 0.2)).toBe(0.3)
    expect(centavos(-1.005)).toBe(-1.01)
    expect(centavos(1234.5)).toBe(1234.5)
    expect(centavos(NaN)).toBeNaN()
  })
  it('plural', () => {
    expect(plural(1, 'venda', 'vendas')).toBe('1 venda')
    expect(plural(3, 'venda', 'vendas')).toBe('3 vendas')
  })
})

describe('busca de peças', () => {
  const filtro = {
    codigo: 'FO-4567',
    codigo_original: 'A 651 180 01 09',
    descricao: 'Filtro de Óleo MANN W 950',
    aplicacao: 'Scania 124\nVolvo NL10',
    ncm: '84212300',
  }
  it('ignora acentos e maiúsculas', () => expect(combinaBusca(filtro, 'oleo mann')).toBe(true))
  it('acha pela aplicação', () => expect(combinaBusca(filtro, 'scania')).toBe(true))
  it('acha código sem pontos, traços ou espaços', () => {
    expect(combinaBusca(filtro, 'fo4567')).toBe(true)
    expect(combinaBusca(filtro, 'A6511800109')).toBe(true)
  })
  it('acha pelo NCM', () => expect(combinaBusca(filtro, '8421')).toBe(true))
  it('não acha o que não tem', () => expect(combinaBusca(filtro, 'embreagem')).toBe(false))
})

describe('regras simples', () => {
  it('estoque baixo = estoque <= mínimo, e só se tiver mínimo', () => {
    expect(estoqueBaixo({ estoque: 2, estoque_minimo: 2 })).toBe(true)
    expect(estoqueBaixo({ estoque: 3, estoque_minimo: 2 })).toBe(false)
    expect(estoqueBaixo({ estoque: 0, estoque_minimo: 0 })).toBe(false)
  })
  it('nome do pagamento com o banco do Pix', () => {
    expect(nomePagamento({ forma_pagamento: 'pix', banco: { nome: 'Bradesco' } })).toBe('Pix · Bradesco')
    expect(nomePagamento({ forma_pagamento: 'prazo' })).toBe('A prazo')
  })
})

describe('datas', () => {
  it('soma dias atravessando mês e ano', () => {
    expect(somarDias('2026-12-30', 5)).toBe('2027-01-04')
    expect(somarDias('2026-03-01', -1)).toBe('2026-02-28')
  })
  it('mostra no formato brasileiro', () => expect(dataCurta('2026-12-08')).toBe('08/12/2026'))
  it('data com hora (UTC do banco) usa o dia do horário de Brasília', () => {
    const tz = process.env.TZ
    process.env.TZ = 'America/Sao_Paulo'
    try {
      // venda às 22h57 de 01/01 em Brasília = 01h57 de 02/01 em UTC
      expect(dataCurta('2027-01-02T01:57:00+00:00')).toBe('01/01/2027')
      expect(dataCurta('2027-01-02T15:00:00.123456+00:00')).toBe('02/01/2027')
    } finally {
      process.env.TZ = tz
    }
  })
  it('conta dias entre datas', () => expect(diasEntre('2026-12-01', '2026-12-31')).toBe(30))
})

describe('cadastro (CEP, endereço, chassi, NCM, placa)', () => {
  it('CEP', () => {
    expect(limparCEP('08140-000')).toBe('08140000')
    expect(formatarCEP('08140000')).toBe('08140-000')
  })
  it('endereço em uma linha', () => {
    expect(
      enderecoCliente({
        logradouro: 'Rua X',
        numero: '12',
        bairro: 'Centro',
        cidade: 'Suzano',
        uf: 'SP',
        cep: '08674000',
      }),
    ).toBe('Rua X, 12 — Centro, Suzano - SP, CEP 08674-000')
  })
  it('chassi em maiúsculas, sem espaços, até 17 letras', () =>
    expect(limparChassi('9bsr 4x200 03 520 1234')).toBe('9BSR4X20003520123'))
  it('NCM como 0000.00.00', () => expect(formatarNCM('84212300')).toBe('8421.23.00'))
  it('placa antiga e Mercosul', () => {
    expect(placaValida('abc-1234')).toBe(true)
    expect(placaValida('BRA2E19')).toBe(true)
    expect(placaValida('AB1234')).toBe(false)
    expect(formatarPlaca('abc1234')).toBe('ABC-1234')
  })
})

describe('planilhas (CSV)', () => {
  it('lê CSV do Excel brasileiro (;) com aspas e acentos', () => {
    const linhas = lerCSV('﻿codigo;descricao;preco\r\nFO-1;"Filtro ""top""; óleo";90,00\r\n')
    expect(linhas).toEqual([
      ['codigo', 'descricao', 'preco'],
      ['FO-1', 'Filtro "top"; óleo', '90,00'],
    ])
  })
  it('gera e lê de volta o mesmo conteúdo', () => {
    const csv = gerarCSV(
      [{ a: 'x;y', b: 2 }],
      [
        { titulo: 'A', valor: (l) => l.a },
        { titulo: 'B', valor: (l) => l.b },
      ],
    )
    const linhas = lerCSV(csv)
    expect(linhas[1][0]).toBe('x;y')
  })
})

describe('porcentagem e número na tela (Faxina 5)', () => {
  it('lerPorcentagem: vazio = não informado; fora de 0 a 100 = NaN', () => {
    expect(lerPorcentagem('18')).toBe(18)
    expect(lerPorcentagem('3,25')).toBe(3.25)
    expect(lerPorcentagem('5%')).toBe(5)
    expect(lerPorcentagem('')).toBe(null)
    expect(lerPorcentagem('  ')).toBe(null)
    expect(lerPorcentagem(null)).toBe(null)
    expect(lerPorcentagem('101')).toBeNaN()
    expect(lerPorcentagem('-1')).toBeNaN()
    expect(lerPorcentagem('abc')).toBeNaN()
  })
  it('numeroNaTela: 3.25 → "3,25"; vazio → ""', () => {
    expect(numeroNaTela(3.25)).toBe('3,25')
    expect(numeroNaTela(0)).toBe('0')
    expect(numeroNaTela(null)).toBe('')
    expect(numeroNaTela(undefined)).toBe('')
  })
})

describe('nomes de arquivo (Faxina 5)', () => {
  it('sem acento nem símbolo, até 40 letras', () => {
    expect(paraNomeDeArquivo('Freios & Cia Atacado')).toBe('freios-cia-atacado')
    expect(paraNomeDeArquivo('Peças São João')).toBe('pecas-sao-joao')
    expect(paraNomeDeArquivo('a'.repeat(60))).toHaveLength(40)
  })
  it('pedido: pedido-12-fornecedor.pdf (sem fornecedor: pedido-12.xlsx)', () => {
    expect(nomeArquivoPedido({ id: 12, fornecedores: { nome: 'Diesel Forte' } }, 'pdf')).toBe(
      'pedido-12-diesel-forte.pdf',
    )
    expect(nomeArquivoPedido({ id: 12 }, 'xlsx')).toBe('pedido-12.xlsx')
  })
})

describe('cadastro pela Receita (Faxina 5)', () => {
  it('telefone e e-mail só se estiverem vazios; endereço vem inteiro da Receita', () => {
    const atual = { telefone: '(11) 99999-0000', email: '', cep: '', cidade: 'Antiga' }
    const empresa = { telefone: '(11) 3333-4444', email: 'loja@x.com', cep: '08140-000', cidade: 'São Paulo', uf: 'SP' }
    expect(contatoEEnderecoDaEmpresa(atual, empresa)).toMatchObject({
      telefone: '(11) 99999-0000',
      email: 'loja@x.com',
      cep: '08140-000',
      cidade: 'São Paulo',
      uf: 'SP',
    })
  })
})
