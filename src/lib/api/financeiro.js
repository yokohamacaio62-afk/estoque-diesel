/*
 * api/financeiro.js — DESPESAS (variáveis e fixas), CATEGORIAS e CONTAS A RECEBER.
 * O pagamento de despesa (banco, data, juros) fica em lib/despesas.js; a agenda de contas em lib/contas.js.
 * Cada função faz uma consulta e devolve o que o Supabase devolve ({ data, error }), salvo onde indicado.
 */
import { supabase, buscarTudo } from '../supabase.js'

// ---------- despesas ----------
/** Despesas de um período (datas AAAA-MM-DD, fim exclusivo). Devolve a lista (lança o erro). */
export const despesasDoPeriodo = (inicio, fimExclusivo, { ordenar = false } = {}) =>
  buscarTudo(() => {
    const consulta = supabase.from('despesas').select('*').gte('data', inicio).lt('data', fimExclusivo)
    return ordenar ? consulta.order('data') : consulta
  })

/** Despesas não pagas que vencem até a data (ou já venceram). */
export const despesasAPagarAte = (data) =>
  supabase.from('despesas').select('id, descricao, valor, data').eq('pago', false).lte('data', data).order('data')

export const criarDespesa = (dados) => supabase.from('despesas').insert(dados)

export const alterarDespesa = (id, dados) => supabase.from('despesas').update(dados).eq('id', id)

export const excluirDespesa = (id) => supabase.from('despesas').delete().eq('id', id)

// ---------- categorias ----------
export const listarCategorias = () => supabase.from('despesa_categorias').select('*').order('ordem').order('nome')

export const criarCategoria = (nome) => supabase.from('despesa_categorias').insert({ nome })

export const ativarCategoria = (id, ativo) => supabase.from('despesa_categorias').update({ ativo }).eq('id', id)

// ---------- despesas fixas ----------
export const listarFixas = () => supabase.from('despesas_fixas').select('*').order('descricao')

export const criarFixa = (dados) => supabase.from('despesas_fixas').insert(dados)

export const alterarFixa = (id, mudanca) => supabase.from('despesas_fixas').update(mudanca).eq('id', id)

export const excluirFixa = (id) => supabase.from('despesas_fixas').delete().eq('id', id)

/** Lança as despesas fixas do mês que ainda não foram lançadas (mês = AAAA-MM-01). Devolve quantas lançou. */
export const lancarFixasDoMes = (mes) => supabase.rpc('lancar_despesas_fixas', { p_mes: mes })

// ---------- contas a receber ----------
/** Todas as contas a receber com cliente, venda e recebimentos. Devolve a lista (lança o erro). */
export const listarContasReceber = () =>
  buscarTudo(() =>
    supabase
      .from('contas_receber')
      .select(
        '*, clientes(id, nome, contato, telefone, documento, vendedor_id), vendas(id, criado_em, forma_pagamento), ' +
          'recebimentos(id, valor, forma, recebido_em, observacao, usuario:perfis(nome), banco:contas_bancarias(nome))',
      )
      .order('vencimento', { ascending: true }),
  )

/** Contas em aberto que vencem até a data (ou já venceram), com o cliente. */
export const contasAReceberAte = (data) =>
  supabase
    .from('contas_receber')
    .select('id, venda_id, valor, valor_pago, vencimento, clientes(nome)')
    .eq('status', 'aberta')
    .lte('vencimento', data)
    .order('vencimento')

/** Registra um recebimento (pode ser parcial; Pix entra no banco escolhido). */
export const registrarRecebimento = (args) => supabase.rpc('registrar_recebimento', args)

export const estornarRecebimento = (id) => supabase.rpc('estornar_recebimento', { p_recebimento_id: id })

export const alterarVencimento = (contaId, vencimento) =>
  supabase.rpc('alterar_vencimento', { p_conta_id: contaId, p_vencimento: vencimento })
