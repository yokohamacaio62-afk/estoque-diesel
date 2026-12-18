// Testes do CALENDÁRIO DE CONTAS e dos BOLETOS (lib/contas.js, pages/pedidos/comum.js, lib/gerarCalendarioPDF.js)
import { describe, it, expect } from 'vitest'
import { fixasPrevistas, agruparPorDia, montarAgenda, semanaQueVem, valorAPagar } from '../lib/contas.js'
import { dividirBoletos, nomeBoleto } from '../pages/pedidos/comum.js'
import { totalDespesa } from '../lib/despesas.js'

const it_ = (data, valor, descricao = 'x', extra = {}) => ({
  chave: data + descricao,
  data,
  valor,
  descricao,
  origem: 'Despesa',
  categoria: 'C',
  numero: '',
  ...extra,
})

describe('boletos do pedido', () => {
  it('divide o total e põe os centavos que sobram no último', () => {
    expect(dividirBoletos(100, 3, '2027-01-04', 30)).toEqual([
      { vencimento: '2027-01-04', valor: 33.33 },
      { vencimento: '2027-02-03', valor: 33.33 },
      { vencimento: '2027-03-05', valor: 33.34 },
    ])
  })
  it('um boleto só = o total', () => {
    expect(dividirBoletos(283.95, 1, '2027-01-02')).toEqual([{ vencimento: '2027-01-02', valor: 283.95 }])
  })
  it('nome do boleto: nota/parcela', () => {
    expect(nomeBoleto('46190', 1)).toBe('46190/1')
    expect(nomeBoleto(null, 2)).toBe('parcela 2')
  })
  it('valor a pagar: com boletos, só os que faltam', () => {
    const pedido = {
      status: 'recebido',
      pedido_itens: [{ quantidade: 10, quantidade_recebida: 10, custo_unitario: 40 }],
      pedido_parcelas: [
        { valor: 200, pago_em: '2027-01-04' },
        { valor: 210.5, pago_em: null },
      ],
    }
    expect(valorAPagar(pedido)).toBe(210.5)
    expect(valorAPagar({ ...pedido, pedido_parcelas: [] })).toBe(400)
  })
})

describe('despesa paga com juros (v22)', () => {
  it('total = valor + juros (é o que sai do banco e conta no lucro)', () => {
    expect(totalDespesa({ valor: '630.36', juros: '12.60' })).toBeCloseTo(642.96)
    expect(totalDespesa({ valor: 100 })).toBe(100)
  })
})

describe('calendário de contas', () => {
  it('semana que vem = segunda a domingo da próxima semana', () => {
    expect(semanaQueVem('2026-12-15')).toEqual({ de: '2026-12-21', ate: '2026-12-27' }) // terça → semana seguinte
    expect(semanaQueVem('2026-12-20')).toEqual({ de: '2026-12-21', ate: '2026-12-27' }) // domingo
  })
  it('fixas previstas: só as que ainda não foram lançadas no mês (pela fixa ou pela mesma descrição) e caem no período (dia 31 vira o último do mês)', () => {
    const fixas = [
      { id: 1, descricao: 'Aluguel', categoria: 'Aluguel', valor: 3200, dia: 5, ativo: true },
      { id: 2, descricao: 'Luz', categoria: 'Contas', valor: 630.36, dia: 31, ativo: true },
      { id: 3, descricao: 'Internet', categoria: 'Contas', valor: 120, dia: 5, ativo: true },
    ]
    const lancadas = [
      { fixa_id: 3, data: '2027-01-05' },
      { fixa_id: null, data: '2027-02-03', descricao: 'aluguel ' },
    ]
    const resultado = fixasPrevistas(fixas, lancadas, '2027-01-01', '2027-02-28')
    expect(resultado.map((x) => `${x.data} ${x.descricao}`)).toEqual([
      '2027-01-05 Aluguel (prevista)',
      '2027-01-31 Luz (prevista)',
      '2027-02-28 Luz (prevista)',
      '2027-02-05 Internet (prevista)',
    ])
  })
  it('agrupa por dia com total do dia e acumulado; vencidas num grupo no começo', () => {
    const grupos = agruparPorDia(
      [
        it_('2027-01-04', 577.56, 'b'),
        it_('2027-01-02', 283.95),
        it_('2027-01-04', 649.62, 'a'),
        it_('2026-12-20', 10, 'velha'),
      ],
      '2027-01-01',
    )
    expect(grupos.map((x) => [x.chave, x.itens.length, x.total, x.acumulado])).toEqual([
      ['vencidas', 1, 10, 10],
      ['2027-01-02', 1, 283.95, 293.95],
      ['2027-01-04', 2, 1227.18, 1521.13],
    ])
    expect(grupos[2].itens.map((x) => x.descricao)).toEqual(['a', 'b'])
  })
  it('monta a agenda sem as vencidas (padrão) ou com elas', () => {
    const agenda = {
      de: '2027-01-01',
      ate: '2027-01-07',
      pagar: [it_('2026-12-20', 10), it_('2027-01-02', 100)],
      receber: [it_('2027-01-03', 250)],
      vencidasPagar: { n: 1, total: 10 },
      vencidasReceber: { n: 0, total: 0 },
    }
    const sem = montarAgenda(agenda, false)
    expect([sem.totalPagar, sem.totalReceber, sem.diferenca, sem.nPagar]).toEqual([100, 250, 150, 1])
    const com = montarAgenda(agenda, true)
    expect([com.totalPagar, com.diferenca, com.pagar[0].chave]).toEqual([110, 140, 'vencidas'])
  })
  it('monta o PDF (a pagar, a receber e os dois)', async () => {
    const { montarCalendarioPDF } = await import('../lib/gerarCalendarioPDF.js')
    const agenda = {
      de: '2027-01-04',
      ate: '2027-01-10',
      pagar: [
        it_('2027-01-04', 577.56, 'CIA BRASILEIRA DIST AUTO S.A', {
          origem: 'Fornecedor',
          categoria: 'Pedido #12',
          numero: '295905/7',
        }),
        it_('2027-01-04', 649.62, 'MORELATE SUDESTE DISTRIBUIDO', {
          origem: 'Fornecedor',
          categoria: 'Pedido #13',
          numero: '627308/1',
        }),
        it_('2027-01-05', 2149, 'Condomínio (prevista)', { origem: 'Despesa fixa', categoria: 'Aluguel' }),
      ],
      receber: [it_('2027-01-06', 1840, 'Transportes Rota Sul', { origem: 'Venda a prazo', categoria: 'Venda #88' })],
      vencidasPagar: { n: 0, total: 0 },
      vencidasReceber: { n: 0, total: 0 },
    }
    const montada = montarAgenda(agenda, false)
    const resultados = [['pagar'], ['receber'], ['pagar', 'receber']].map((partes) =>
      montarCalendarioPDF(agenda, montada, { partes }),
    )
    expect(resultados.map((x) => x.nome)).toEqual([
      'calendario-a-pagar-2027-01-04-a-2027-01-10.pdf',
      'calendario-a-receber-2027-01-04-a-2027-01-10.pdf',
      'calendario-contas-2027-01-04-a-2027-01-10.pdf',
    ])
    expect(resultados.map((x) => x.doc.getNumberOfPages())).toEqual([1, 1, 2])
    if (process.env.GRAVAR_PDF)
      (await import('node:fs')).writeFileSync(
        process.env.GRAVAR_PDF,
        new Uint8Array(resultados[2].doc.output('arraybuffer')),
      )
  })
})
