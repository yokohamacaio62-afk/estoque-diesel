/*
 * api/movimentacoes.js — ENTRADAS, SAÍDAS e AJUSTES de estoque.
 * Cada função faz uma consulta e devolve o que o Supabase devolve ({ data, error }), salvo onde indicado.
 */
import { supabase, buscarTudo } from '../supabase.js'
import { COLUNAS, comCusto, juntarCusto } from './custos.js'

/** Registra uma movimentação ou uma lista delas (o banco atualiza o estoque). */
export const registrarMovimentacao = (dados) => supabase.from('movimentacoes').insert(dados)

/** Histórico de uma peça (últimas 200; custo só para o administrador). */
export const historicoDaPeca = (produtoId) =>
  comCusto(
    supabase
      .from('movimentacoes')
      .select(COLUNAS.movimentacoes + ', perfis(nome)')
      .eq('produto_id', produtoId)
      .order('criado_em', { ascending: false })
      .limit(200),
    (lista) => juntarCusto(lista, 'movimentacoes'),
  )

/** Últimas movimentações (Painel). */
export const ultimasMovimentacoes = (quantas) =>
  supabase
    .from('movimentacoes')
    .select(COLUNAS.movimentacoes + ', produtos(codigo, descricao, unidade), perfis(nome)')
    .order('criado_em', { ascending: false })
    .limit(quantas)

/** Tipo das entradas e saídas desde uma hora (ISO). */
export const entradasESaidasDesde = (inicioISO) =>
  supabase.from('movimentacoes').select('tipo').gte('criado_em', inicioISO).in('tipo', ['entrada', 'saida'])

/** Movimentações de um período (ISO, fim exclusivo), opcionalmente de um tipo (custo só para o administrador).
 *  Devolve a lista (lança o erro). */
export const listarMovimentacoes = async ({ inicioISO, fimISO, tipo }) =>
  juntarCusto(
    await buscarTudo(() => {
      let consulta = supabase
        .from('movimentacoes')
        .select(COLUNAS.movimentacoes + ', produtos(codigo, descricao, unidade, preco_venda), perfis(nome)')
        .gte('criado_em', inicioISO)
        .lt('criado_em', fimISO)
        .order('criado_em', { ascending: false })
      if (tipo) consulta = consulta.eq('tipo', tipo)
      return consulta
    }),
    'movimentacoes',
  )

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
