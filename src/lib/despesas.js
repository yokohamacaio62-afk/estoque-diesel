/*
 * despesas.js
 * ===========
 * PAGAMENTO DE DESPESA (v22), usado no Financeiro, no Painel e na lista de contas a pagar.
 * - totalDespesa(): valor + juros/multa pagos (é o que conta no lucro e o que sai do banco).
 * - pagarDespesaHoje(): o "Paguei hoje" de um clique: data de hoje, sai do banco padrão
 *   (sem banco cadastrado: fica como pago em dinheiro).
 * - Para escolher outro banco, outra data ou pôr juros: components/PagarDespesa.jsx.
 * As contas ficam no banco: funções pagar_despesa() e desfazer_pagamento_despesa().
 */
import { supabase } from './supabase.js'
import { hojeISO } from './util.js'

export const totalDespesa = (d) => Number(d.valor || 0) + Number(d.juros || 0)

// banco padrão (ou o primeiro ativo); null se não tiver banco
export async function bancoPadrao() {
  const { data } = await supabase.from('contas_bancarias').select('id, nome').eq('ativo', true)
    .order('padrao', { ascending: false }).order('nome').limit(1)
  return data?.[0] || null
}

export async function pagarDespesa(d, { bancoId = null, data = hojeISO(), juros = 0 } = {}) {
  const { error } = await supabase.rpc('pagar_despesa', { p_despesa_id: d.id, p_conta_bancaria_id: bancoId, p_data: data, p_juros: juros })
  if (error && /pagar_despesa|schema cache/i.test(error.message || '')) {
    throw new Error('O banco ainda não tem o pagamento de despesas pelo banco: falta aplicar a atualização v22 (npx supabase db push).')
  }
  if (error) throw error
}

// "Paguei hoje": devolve o nome do banco usado (ou null = dinheiro)
export async function pagarDespesaHoje(d) {
  const banco = await bancoPadrao()
  await pagarDespesa(d, { bancoId: banco?.id ?? null })
  return banco?.nome || null
}

export async function desfazerPagamentoDespesa(d) {
  const { error } = await supabase.rpc('desfazer_pagamento_despesa', { p_despesa_id: d.id })
  if (error) throw error
}
