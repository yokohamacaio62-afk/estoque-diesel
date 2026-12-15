/*
 * contas.js
 * =========
 * POSIÇÃO DAS CONTAS (hoje): quanto a loja tem a receber, quanto tem a pagar e a diferença.
 * - A receber = contas a receber em aberto (vendas a prazo/boleto), descontando o que já foi pago.
 * - A pagar   = despesas não pagas (Financeiro) + pedidos de compra enviados/recebidos ainda não pagos.
 *   Pedido rascunho não conta (ainda não virou compra). Pedido recebido vale o que chegou × custo.
 * - Usado nos cartões do Painel e do Financeiro e no relatório em PDF.
 */
import { supabase, buscarTudo } from './supabase.js'
import { hojeISO, somarDias } from './util.js'

// valor de um pedido de compra: depois de recebido, o que chegou de verdade
// valor do pedido: antes de receber = pedido × custo; depois = o que chegou × custo com imposto (v18)
export const valorPedido = (p) => (p.pedido_itens || []).reduce((s, i) =>
  s + Number(p.status === 'recebido' ? (i.quantidade_recebida ?? i.quantidade) : i.quantidade)
    * Number(i.custo_unitario || 0) * (1 + Number(i.imposto_pct || 0) / 100), 0)

export async function carregarPosicao() {
  const hoje = hojeISO()
  const [rec, desp, ped] = await Promise.all([
    buscarTudo(() => supabase.from('contas_receber').select('id, venda_id, valor, valor_pago, vencimento, clientes(nome)')
      .eq('status', 'aberta').order('vencimento')),
    buscarTudo(() => supabase.from('despesas').select('id, descricao, categoria, valor, data')
      .eq('pago', false).order('data')),
    buscarTudo(() => supabase.from('pedidos_compra')
      .select('id, status, criado_em, recebido_em, fornecedores(nome), pedido_itens(quantidade, quantidade_recebida, custo_unitario, imposto_pct)')
      .in('status', ['enviado', 'recebido']).is('pago_em', null).order('criado_em')),
  ])
  const receber = rec.map((c) => ({ ...c, falta: Number(c.valor) - Number(c.valor_pago), vencida: c.vencimento < hoje }))
  const despesas = desp.map((d) => ({ ...d, valor: Number(d.valor), vencida: d.data < hoje }))
  const pedidos = ped.map((p) => ({ ...p, valor: valorPedido(p) })).filter((p) => p.valor > 0)
  const soma = (l, k) => l.reduce((s, x) => s + x[k], 0)
  const totalReceber = soma(receber, 'falta')
  const totalPagar = soma(despesas, 'valor') + soma(pedidos, 'valor')
  return {
    hoje,
    receber, totalReceber, receberVencido: soma(receber.filter((c) => c.vencida), 'falta'),
    despesas, pedidos, totalDespesas: soma(despesas, 'valor'), totalPedidos: soma(pedidos, 'valor'),
    totalPagar, pagarVencido: soma(despesas.filter((d) => d.vencida), 'valor'),
    diferenca: totalReceber - totalPagar,
  }
}

// Semana de segunda a domingo que contém a data (padrão: hoje). Devolve { de, ate } em "AAAA-MM-DD".
export function semanaDe(iso = hojeISO()) {
  const dia = new Date(iso + 'T12:00:00').getDay()       // 0 = domingo
  const de = somarDias(iso, -((dia + 6) % 7))
  return { de, ate: somarDias(de, 6) }
}
