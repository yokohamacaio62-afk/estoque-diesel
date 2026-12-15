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
import { hojeISO, somarDias } from './util.js'

// valor do pedido: antes de receber = pedido × custo; depois = o que chegou × custo com imposto (v18)
export const valorPedido = (p) => (p.pedido_itens || []).reduce((s, i) =>
  s + Number(p.status === 'recebido' ? (i.quantidade_recebida ?? i.quantidade) : i.quantidade)
    * Number(i.custo_unitario || 0) * (1 + Number(i.imposto_pct || 0) / 100), 0)

// quanto falta pagar do pedido: com boletos, a soma dos boletos em aberto; sem boletos, o valor do pedido
export const boletosAbertos = (p) => (p.pedido_parcelas || []).filter((b) => !b.pago_em)
export const valorAPagar = (p) => ((p.pedido_parcelas || []).length
  ? boletosAbertos(p).reduce((s, b) => s + Number(b.valor), 0)
  : valorPedido(p))

export async function carregarPosicao() {
  const hoje = hojeISO()
  const [rec, desp, ped] = await Promise.all([
    buscarTudo(() => supabase.from('contas_receber').select('id, venda_id, valor, valor_pago, vencimento, clientes(nome)')
      .eq('status', 'aberta').order('vencimento')),
    buscarTudo(() => supabase.from('despesas').select('id, descricao, categoria, valor, data')
      .eq('pago', false).order('data')),
    buscarTudo(() => supabase.from('pedidos_compra')
      .select('id, status, criado_em, recebido_em, numero_nota, fornecedores(nome), pedido_itens(quantidade, quantidade_recebida, custo_unitario, imposto_pct), ' +
        'pedido_parcelas(numero, vencimento, valor, pago_em)')
      .in('status', ['enviado', 'recebido']).is('pago_em', null).order('criado_em')),
  ])
  const receber = rec.map((c) => ({ ...c, falta: Number(c.valor) - Number(c.valor_pago), vencida: c.vencimento < hoje }))
  const despesas = desp.map((d) => ({ ...d, valor: Number(d.valor), vencida: d.data < hoje }))
  const pedidos = ped.map((p) => {
    const abertos = boletosAbertos(p).sort((a, b) => (a.vencimento < b.vencimento ? -1 : 1))
    return { ...p, valor: valorAPagar(p), proximoVencimento: abertos[0]?.vencimento || null,
      atrasado: abertos.filter((b) => b.vencimento < hoje).reduce((s, b) => s + Number(b.valor), 0) }
  }).filter((p) => p.valor > 0)
  const soma = (l, k) => l.reduce((s, x) => s + x[k], 0)
  const totalReceber = soma(receber, 'falta')
  const totalPagar = soma(despesas, 'valor') + soma(pedidos, 'valor')
  return {
    hoje,
    receber, totalReceber, receberVencido: soma(receber.filter((c) => c.vencida), 'falta'),
    despesas, pedidos, totalDespesas: soma(despesas, 'valor'), totalPedidos: soma(pedidos, 'valor'),
    totalPagar, pagarVencido: soma(despesas.filter((d) => d.vencida), 'valor') + soma(pedidos, 'atrasado'),
    diferenca: totalReceber - totalPagar,
  }
}

// Semana de segunda a domingo que contém a data (padrão: hoje). Devolve { de, ate } em "AAAA-MM-DD".
export function semanaDe(iso = hojeISO()) {
  const dia = new Date(iso + 'T12:00:00').getDay()       // 0 = domingo
  const de = somarDias(iso, -((dia + 6) % 7))
  return { de, ate: somarDias(de, 6) }
}
export const semanaQueVem = (iso = hojeISO()) => semanaDe(somarDias(iso, 7))

// ---------------------------------------------------------------------------------------------
// CALENDÁRIO DE CONTAS
// ---------------------------------------------------------------------------------------------

// Despesas fixas que ainda NÃO foram lançadas no mês e vencem dentro do período (aparecem como "prevista").
// fixas = despesas_fixas ativas; lancadas = [{ fixa_id, data, descricao }] das despesas já lançadas desses meses.
// Conta como lançada a despesa ligada à fixa (botão "Lançar fixas do mês") ou com a mesma descrição no mês.
// O dia que não existe no mês (ex.: 31 em fevereiro) vira o último dia do mês, igual ao "Lançar fixas do mês".
const mesmaDescricao = (a, b) => !!a && String(a).trim().toLowerCase() === String(b).trim().toLowerCase()

export function fixasPrevistas(fixas, lancadas, de, ate) {
  const meses = []
  for (let m = de.slice(0, 7); m <= ate.slice(0, 7);) {
    meses.push(m)
    const [a, mm] = m.split('-').map(Number)
    m = mm === 12 ? `${a + 1}-01` : `${a}-${String(mm + 1).padStart(2, '0')}`
  }
  const itens = []
  for (const mes of meses) {
    const [a, mm] = mes.split('-').map(Number)
    const ultimo = new Date(Date.UTC(a, mm, 0)).getUTCDate()
    for (const f of fixas) {
      if (!f.ativo) continue
      const data = `${mes}-${String(Math.min(Number(f.dia), ultimo)).padStart(2, '0')}`
      if (data < de || data > ate) continue
      if (lancadas.some((d) => String(d.data).slice(0, 7) === mes &&
        (d.fixa_id === f.id || mesmaDescricao(d.descricao, f.descricao)))) continue
      itens.push({ chave: `fixa-${f.id}-${mes}`, tipo: 'fixa', data, origem: 'Despesa fixa', categoria: f.categoria,
        descricao: `${f.descricao} (prevista)`, numero: '', valor: Number(f.valor) })
    }
  }
  return itens
}

// Junta os itens por dia (em ordem), com o total do dia e o acumulado do período.
// Itens antes de "de" (vencidos) ficam num grupo só, no começo, com a data em cada linha.
export function agruparPorDia(itens, de) {
  const ordenados = [...itens].sort((a, b) => (a.data === b.data ? a.descricao.localeCompare(b.descricao, 'pt-BR') : a.data < b.data ? -1 : 1))
  const grupos = []
  let acumulado = 0
  for (const it of ordenados) {
    const chave = de && it.data < de ? 'vencidas' : it.data
    let g = grupos[grupos.length - 1]
    if (!g || g.chave !== chave) { g = { chave, data: chave === 'vencidas' ? null : it.data, vencidas: chave === 'vencidas', itens: [], total: 0, acumulado: 0 }; grupos.push(g) }
    g.itens.push(it)
    g.total = Math.round((g.total + it.valor) * 100) / 100
    acumulado = Math.round((acumulado + it.valor) * 100) / 100
    g.acumulado = acumulado
  }
  return grupos
}

const somaValores = (l) => Math.round(l.reduce((s, x) => s + x.valor, 0) * 100) / 100

// Carrega tudo o que está EM ABERTO até "ate". Os vencidos antes de "de" vêm separados (vencidasPagar / vencidasReceber),
// para a tela perguntar se entram no relatório.
export async function carregarAgenda({ de, ate }) {
  const mesIni = de.slice(0, 7) + '-01'
  const [desp, boletos, fixas, lancadas, rec] = await Promise.all([
    buscarTudo(() => supabase.from('despesas').select('id, descricao, categoria, valor, data, observacao')
      .eq('pago', false).lte('data', ate).order('data')),
    // boletos (v21). Se a atualização ainda não foi aplicada, fica sem boletos.
    buscarTudo(() => supabase.from('pedido_parcelas')
      .select('id, numero, vencimento, valor, pedidos_compra(id, status, numero_nota, fornecedores(nome))')
      .is('pago_em', null).lte('vencimento', ate).order('vencimento')).catch(() => []),
    buscarTudo(() => supabase.from('despesas_fixas').select('id, descricao, categoria, valor, dia, ativo').eq('ativo', true)),
    buscarTudo(() => supabase.from('despesas').select('fixa_id, data, descricao').gte('data', mesIni).lte('data', somarDias(ate, 31))),
    buscarTudo(() => supabase.from('contas_receber').select('id, venda_id, valor, valor_pago, vencimento, clientes(nome)')
      .eq('status', 'aberta').lte('vencimento', ate).order('vencimento')),
  ])

  const pagar = [
    ...desp.map((d) => ({ chave: `d-${d.id}`, tipo: 'despesa', id: d.id, data: d.data, origem: 'Despesa', categoria: d.categoria,
      descricao: d.descricao + (d.observacao ? ` (${d.observacao})` : ''), numero: '', valor: Number(d.valor) })),
    ...boletos.filter((b) => b.pedidos_compra && b.pedidos_compra.status !== 'cancelado').map((b) => ({
      chave: `b-${b.id}`, tipo: 'boleto', id: b.id, pedidoId: b.pedidos_compra.id, data: b.vencimento, origem: 'Fornecedor',
      categoria: `Pedido #${b.pedidos_compra.id}`, descricao: b.pedidos_compra.fornecedores?.nome || '—',
      numero: b.pedidos_compra.numero_nota ? `${b.pedidos_compra.numero_nota}/${b.numero}` : `parcela ${b.numero}`, valor: Number(b.valor) })),
    ...fixasPrevistas(fixas, lancadas, de, ate),
  ]
  const receber = rec.map((c) => {
    const falta = Math.round((Number(c.valor) - Number(c.valor_pago)) * 100) / 100
    return { chave: `r-${c.id}`, tipo: 'receber', id: c.id, data: c.vencimento, origem: 'Venda a prazo', categoria: `Venda #${c.venda_id}`,
      descricao: c.clientes?.nome || 'Cliente', numero: Number(c.valor_pago) > 0 ? `já recebido ${Number(c.valor_pago).toFixed(2).replace('.', ',')}` : '', valor: falta }
  }).filter((c) => c.valor > 0)

  const vencidasPagar = pagar.filter((x) => x.data < de)
  const vencidasReceber = receber.filter((x) => x.data < de)
  return {
    de, ate, pagar, receber,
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
    pagar: agruparPorDia(pagar, agenda.de), receber: agruparPorDia(receber, agenda.de),
    totalPagar, totalReceber, diferenca: Math.round((totalReceber - totalPagar) * 100) / 100,
    nPagar: pagar.length, nReceber: receber.length,
  }
}
