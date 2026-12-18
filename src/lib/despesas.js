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
import { hojeISO } from './datas.js'

/** Quanto a despesa custou de verdade: valor + juros/multa. */
export const totalDespesa = (despesa) => Number(despesa.valor || 0) + Number(despesa.juros || 0)

// banco padrão (ou o primeiro ativo); null se não tiver banco
export async function bancoPadrao() {
  const { data } = await supabase
    .from('contas_bancarias')
    .select('id, nome')
    .eq('ativo', true)
    .order('padrao', { ascending: false })
    .order('nome')
    .limit(1)
  return data?.[0] || null
}

/**
 * Marca a despesa como paga: banco (null = dinheiro, sem banco), data e juros. Também serve para corrigir um pagamento.
 * Lança erro com mensagem clara se o banco ainda não tiver a atualização v22.
 */
export async function pagarDespesa(despesa, { bancoId = null, data = hojeISO(), juros = 0 } = {}) {
  const { error } = await supabase.rpc('pagar_despesa', {
    p_despesa_id: despesa.id,
    p_conta_bancaria_id: bancoId,
    p_data: data,
    p_juros: juros,
  })
  if (error && /pagar_despesa|schema cache/i.test(error.message || '')) {
    throw new Error(
      'O banco ainda não tem o pagamento de despesas pelo banco: falta aplicar a atualização v22 (npx supabase db push).',
    )
  }
  if (error) throw error
}

// "Paguei hoje": devolve o nome do banco usado (ou null = dinheiro)
export async function pagarDespesaHoje(despesa) {
  const banco = await bancoPadrao()
  await pagarDespesa(despesa, { bancoId: banco?.id ?? null })
  return banco?.nome || null
}

/** Desfaz o pagamento: a despesa volta para "a pagar" e o valor volta para o saldo do banco. */
export async function desfazerPagamentoDespesa(despesa) {
  const { error } = await supabase.rpc('desfazer_pagamento_despesa', { p_despesa_id: despesa.id })
  if (error) throw error
}
