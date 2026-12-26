/*
 * contas.js
 * =========
 * POSIÇÃO DAS CONTAS (hoje): quanto a loja tem a receber, quanto tem a pagar e a diferença.
 * - A receber = contas a receber em aberto (vendas a prazo/boleto), descontando o que já foi pago.
 * - A pagar   = despesas não pagas (Financeiro) + pedidos de compra enviados/recebidos ainda não pagos.
 *   Pedido rascunho não conta (ainda não virou compra). Pedido recebido vale o que chegou × custo.
 *   Pedido com BOLETOS (v21) vale a soma dos boletos ainda não pagos.
 * - Usado nos cartões do Painel e do Financeiro e no relatório em PDF.
 *
 * CALENDÁRIO DE CONTAS (carregarAgenda): o que vence em cada dia de um período (ex.: semana que vem),
 * separado em A PAGAR (despesas, boletos de fornecedor e despesas fixas ainda não lançadas)
 * e A RECEBER (contas a receber). agruparPorDia() monta os dias com o total do dia e o acumulado.
 */
import { supabase, buscarTudo } from './supabase.js'
import { hojeISO, somarDias } from './datas.js'

// valor do pedido: antes de receber = pedido × custo + IPI do pedido (v26); depois = o que chegou × custo
// com o imposto informado no recebimento (v18)
export const valorPedido = (pedido) =>
  (pedido.pedido_itens || []).reduce((soma, i) => {
    const recebido = pedido.status === 'recebido'
    const impostoPct = recebido ? Number(i.imposto_pct || 0) : Number(i.imposto_pct || i.ipi_pct || 0)
    return (
      soma +
      Number(recebido ? (i.quantidade_recebida ?? i.quantidade) : i.quantidade) *
        Number(i.custo_unitario || 0) *
        (1 + impostoPct / 100)
    )
  }, 0)

// quanto falta pagar do pedido: com boletos, a soma dos boletos em aberto; sem boletos, o valor do pedido
export const boletosAbertos = (pedido) => (pedido.pedido_parcelas || []).filter((boleto) => !boleto.pago_em)
export const valorAPagar = (pedido) =>
  (pedido.pedido_parcelas || []).length
    ? boletosAbertos(pedido).reduce((s, b) => s + Number(b.valor), 0)
    : valorPedido(pedido)

// Carrega a posição de hoje: contas a receber em aberto, despesas não pagas e pedidos enviados/recebidos ainda não pagos,
// com os totais, o que está vencido e a diferença (receber − pagar). Usada no Painel, no Financeiro e no relatório.
export async function carregarPosicao() {
  const hoje = hojeISO()
  const [contasReceber, despesasAbertas, pedidosAbertos] = await Promise.all([
    buscarTudo(() =>
      supabase
        .from('contas_receber')
        .select('id, venda_id, valor, valor_pago, vencimento, clientes(nome)')
        .eq('status', 'aberta')
        .order('vencimento'),
    ),
    buscarTudo(() =>
      supabase.from('despesas').select('id, descricao, categoria, valor, data').eq('pago', false).order('data'),
    ),
    buscarTudo(() =>
      supabase
        .from('pedidos_compra')
        .select(
          'id, status, criado_em, recebido_em, numero_nota, fornecedores(nome), pedido_itens(quantidade, quantidade_recebida, custo_unitario, imposto_pct, ipi_pct), ' +
            'pedido_parcelas(numero, vencimento, valor, pago_em)',
        )
        .in('status', ['enviado', 'recebido'])
        .is('pago_em', null)
        .order('criado_em'),
    ),
  ])
  const receber = contasReceber.map((c) => ({
    ...c,
    falta: Number(c.valor) - Number(c.valor_pago),
    vencida: c.vencimento < hoje,
  }))
  const despesas = despesasAbertas.map((d) => ({ ...d, valor: Number(d.valor), vencida: d.data < hoje }))
  const pedidos = pedidosAbertos
    .map((pedido) => {
      const abertos = boletosAbertos(pedido).sort((a, b) => (a.vencimento < b.vencimento ? -1 : 1))
      return {
        ...pedido,
        valor: valorAPagar(pedido),
        proximoVencimento: abertos[0]?.vencimento || null,
        atrasado: abertos.filter((b) => b.vencimento < hoje).reduce((s, b) => s + Number(b.valor), 0),
      }
    })
    .filter((p) => p.valor > 0)
  const soma = (l, k) => l.reduce((s, x) => s + x[k], 0)
  const totalReceber = soma(receber, 'falta')
  const totalPagar = soma(despesas, 'valor') + soma(pedidos, 'valor')
  return {
    hoje,
    receber,
    totalReceber,
    receberVencido: soma(
      receber.filter((c) => c.vencida),
      'falta',
    ),
    despesas,
    pedidos,
    totalDespesas: soma(despesas, 'valor'),
    totalPedidos: soma(pedidos, 'valor'),
    totalPagar,
    pagarVencido:
      soma(
        despesas.filter((d) => d.vencida),
        'valor',
      ) + soma(pedidos, 'atrasado'),
    diferenca: totalReceber - totalPagar,
  }
}

// Semana de segunda a domingo que contém a data (padrão: hoje). Devolve { de, ate } em "AAAA-MM-DD".
export function semanaDe(iso = hojeISO()) {
  const dia = new Date(iso + 'T12:00:00').getDay() // 0 = domingo
  const de = somarDias(iso, -((dia + 6) % 7))
  return { de, ate: somarDias(de, 6) }
}
// Segunda a domingo da semana seguinte à data (padrão: hoje).
export const semanaQueVem = (iso = hojeISO()) => semanaDe(somarDias(iso, 7))

// ---------------------------------------------------------------------------------------------
// CALENDÁRIO DE CONTAS
// ---------------------------------------------------------------------------------------------

// mesmo texto, sem diferença de maiúsculas e espaços nas pontas
const mesmaDescricao = (texto, outroTexto) =>
  !!texto && String(texto).trim().toLowerCase() === String(outroTexto).trim().toLowerCase()

// Despesas fixas que ainda NÃO foram lançadas no mês e vencem dentro do período (aparecem como "prevista").
// fixas = despesas_fixas ativas; lancadas = [{ fixa_id, data, descricao }] das despesas já lançadas desses meses.
// Conta como lançada a despesa ligada à fixa (botão "Lançar fixas do mês") ou com a mesma descrição no mês.
// O dia que não existe no mês (ex.: 31 em fevereiro) vira o último dia do mês, igual ao "Lançar fixas do mês".
export function fixasPrevistas(fixas, lancadas, de, ate) {
  const meses = []
  for (let mesAtual = de.slice(0, 7); mesAtual <= ate.slice(0, 7);) {
    meses.push(mesAtual)
    const [ano, numeroMes] = mesAtual.split('-').map(Number)
    mesAtual = numeroMes === 12 ? `${ano + 1}-01` : `${ano}-${String(numeroMes + 1).padStart(2, '0')}`
  }
  const itens = []
  for (const mes of meses) {
    const [ano, numeroMes] = mes.split('-').map(Number)
    const ultimo = new Date(Date.UTC(ano, numeroMes, 0)).getUTCDate()
    for (const fixa of fixas) {
      if (!fixa.ativo) continue
      const data = `${mes}-${String(Math.min(Number(fixa.dia), ultimo)).padStart(2, '0')}`
      if (data < de || data > ate) continue
      if (
        lancadas.some(
          (lancada) =>
            String(lancada.data).slice(0, 7) === mes &&
            (lancada.fixa_id === fixa.id || mesmaDescricao(lancada.descricao, fixa.descricao)),
        )
      )
        continue
      itens.push({
        chave: `fixa-${fixa.id}-${mes}`,
        tipo: 'fixa',
        data,
        origem: 'Despesa fixa',
        categoria: fixa.categoria,
        descricao: `${fixa.descricao} (prevista)`,
        numero: '',
        valor: Number(fixa.valor),
      })
    }
  }
  return itens
}

// Junta os itens por dia (em ordem), com o total do dia e o acumulado do período.
// Itens antes de "de" (vencidos) ficam num grupo só, no começo, com a data em cada linha.
export function agruparPorDia(itens, de) {
  const ordenados = [...itens].sort((a, b) =>
    a.data === b.data ? a.descricao.localeCompare(b.descricao, 'pt-BR') : a.data < b.data ? -1 : 1,
  )
  const grupos = []
  let acumulado = 0
  for (const item of ordenados) {
    const chave = de && item.data < de ? 'vencidas' : item.data
    let grupo = grupos[grupos.length - 1]
    if (!grupo || grupo.chave !== chave) {
      grupo = {
        chave,
        data: chave === 'vencidas' ? null : item.data,
        vencidas: chave === 'vencidas',
        itens: [],
        total: 0,
        acumulado: 0,
      }
      grupos.push(grupo)
    }
    grupo.itens.push(item)
    grupo.total = Math.round((grupo.total + item.valor) * 100) / 100
    acumulado = Math.round((acumulado + item.valor) * 100) / 100
    grupo.acumulado = acumulado
  }
  return grupos
}

const somaValores = (l) => Math.round(l.reduce((s, x) => s + x.valor, 0) * 100) / 100

// Carrega tudo o que está EM ABERTO até "ate". Os vencidos antes de "de" vêm separados (vencidasPagar / vencidasReceber),
// para a tela perguntar se entram no relatório.
export async function carregarAgenda({ de, ate }) {
  const mesIni = de.slice(0, 7) + '-01'
  const [despesasAbertas, boletos, fixas, lancadas, contasReceber] = await Promise.all([
    buscarTudo(() =>
      supabase
        .from('despesas')
        .select('id, descricao, categoria, valor, data, observacao')
        .eq('pago', false)
        .lte('data', ate)
        .order('data'),
    ),
    // boletos (v21). Se a atualização ainda não foi aplicada, fica sem boletos.
    buscarTudo(() =>
      supabase
        .from('pedido_parcelas')
        .select('id, numero, vencimento, valor, pedidos_compra(id, status, numero_nota, fornecedores(nome))')
        .is('pago_em', null)
        .lte('vencimento', ate)
        .order('vencimento'),
    ).catch(() => []),
    buscarTudo(() =>
      supabase.from('despesas_fixas').select('id, descricao, categoria, valor, dia, ativo').eq('ativo', true),
    ),
    buscarTudo(() =>
      supabase.from('despesas').select('fixa_id, data, descricao').gte('data', mesIni).lte('data', somarDias(ate, 31)),
    ),
    buscarTudo(() =>
      supabase
        .from('contas_receber')
        .select('id, venda_id, valor, valor_pago, vencimento, clientes(nome)')
        .eq('status', 'aberta')
        .lte('vencimento', ate)
        .order('vencimento'),
    ),
  ])

  const pagar = [
    ...despesasAbertas.map((despesa) => ({
      chave: `d-${despesa.id}`,
      tipo: 'despesa',
      id: despesa.id,
      data: despesa.data,
      origem: 'Despesa',
      categoria: despesa.categoria,
      descricao: despesa.descricao + (despesa.observacao ? ` (${despesa.observacao})` : ''),
      numero: '',
      valor: Number(despesa.valor),
    })),
    ...boletos
      .filter((b) => b.pedidos_compra && b.pedidos_compra.status !== 'cancelado')
      .map((boleto) => ({
        chave: `b-${boleto.id}`,
        tipo: 'boleto',
        id: boleto.id,
        pedidoId: boleto.pedidos_compra.id,
        data: boleto.vencimento,
        origem: 'Fornecedor',
        categoria: `Pedido #${boleto.pedidos_compra.id}`,
        descricao: boleto.pedidos_compra.fornecedores?.nome || '—',
        numero: boleto.pedidos_compra.numero_nota
          ? `${boleto.pedidos_compra.numero_nota}/${boleto.numero}`
          : `parcela ${boleto.numero}`,
        valor: Number(boleto.valor),
      })),
    ...fixasPrevistas(fixas, lancadas, de, ate),
  ]
  const receber = contasReceber
    .map((conta) => {
      const falta = Math.round((Number(conta.valor) - Number(conta.valor_pago)) * 100) / 100
      return {
        chave: `r-${conta.id}`,
        tipo: 'receber',
        id: conta.id,
        data: conta.vencimento,
        origem: 'Venda a prazo',
        categoria: `Venda #${conta.venda_id}`,
        descricao: conta.clientes?.nome || 'Cliente',
        numero:
          Number(conta.valor_pago) > 0 ? `já recebido ${Number(conta.valor_pago).toFixed(2).replace('.', ',')}` : '',
        valor: falta,
      }
    })
    .filter((c) => c.valor > 0)

  const vencidasPagar = pagar.filter((x) => x.data < de)
  const vencidasReceber = receber.filter((x) => x.data < de)
  return {
    de,
    ate,
    pagar,
    receber,
    vencidasPagar: { n: vencidasPagar.length, total: somaValores(vencidasPagar) },
    vencidasReceber: { n: vencidasReceber.length, total: somaValores(vencidasReceber) },
  }
}

// Recorta a agenda: com ou sem os vencidos antes do período. Devolve os grupos por dia e os totais.
export function montarAgenda(agenda, incluirVencidas) {
  const filtro = (l) => (incluirVencidas ? l : l.filter((x) => x.data >= agenda.de))
  const pagar = filtro(agenda.pagar)
  const receber = filtro(agenda.receber)
  const totalPagar = somaValores(pagar)
  const totalReceber = somaValores(receber)
  return {
    pagar: agruparPorDia(pagar, agenda.de),
    receber: agruparPorDia(receber, agenda.de),
    totalPagar,
    totalReceber,
    diferenca: Math.round((totalReceber - totalPagar) * 100) / 100,
    nPagar: pagar.length,
    nReceber: receber.length,
  }
}
