/*
 * api/movimentacoes.js — ENTRADAS, SAÍDAS e AJUSTES de estoque.
 * Cada função faz uma consulta e devolve o que o Supabase devolve ({ data, error }), salvo onde indicado.
 */
import { supabase, buscarTudo } from '../supabase.js'

/** Registra uma movimentação ou uma lista delas (o banco atualiza o estoque). */
export const registrarMovimentacao = (dados) => supabase.from('movimentacoes').insert(dados)

/** Histórico de uma peça (últimas 200). */
export const historicoDaPeca = (produtoId) =>
  supabase
    .from('movimentacoes')
    .select('*, perfis(nome)')
    .eq('produto_id', produtoId)
    .order('criado_em', { ascending: false })
    .limit(200)

/** Últimas movimentações (Painel). */
export const ultimasMovimentacoes = (quantas) =>
  supabase
    .from('movimentacoes')
    .select('*, produtos(codigo, descricao, unidade), perfis(nome)')
    .order('criado_em', { ascending: false })
    .limit(quantas)

/** Tipo das entradas e saídas desde uma hora (ISO). */
export const entradasESaidasDesde = (inicioISO) =>
  supabase.from('movimentacoes').select('tipo').gte('criado_em', inicioISO).in('tipo', ['entrada', 'saida'])

/** Movimentações de um período (ISO, fim exclusivo), opcionalmente de um tipo. Devolve a lista (lança o erro). */
export const listarMovimentacoes = ({ inicioISO, fimISO, tipo }) =>
  buscarTudo(() => {
    let consulta = supabase
      .from('movimentacoes')
      .select('*, produtos(codigo, descricao, unidade, preco_venda), perfis(nome)')
      .gte('criado_em', inicioISO)
      .lt('criado_em', fimISO)
      .order('criado_em', { ascending: false })
    if (tipo) consulta = consulta.eq('tipo', tipo)
    return consulta
  })

/** Saídas desde uma data (ISO), a mais recente primeiro. Devolve a lista (lança o erro). */
export const saidasDesde = (inicioISO) =>
  buscarTudo(() =>
    supabase
      .from('movimentacoes')
      .select('produto_id, criado_em')
      .eq('tipo', 'saida')
      .gte('criado_em', inicioISO)
      .order('criado_em', { ascending: false }),
  )
