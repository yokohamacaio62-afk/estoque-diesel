/*
 * api/cotacoes.js — ORÇAMENTOS (no banco: cotacoes) e os itens de cada um.
 * Cada função faz uma consulta e devolve o que o Supabase devolve ({ data, error }), salvo onde indicado.
 */
import { supabase, buscarTudo } from '../supabase.js'

/** O que buscar de um orçamento (cliente, veículo, vendedor, itens e o total da venda em que virou). */
const SELECT_COTACAO =
  '*, clientes(id, nome, documento, telefone, cep, logradouro, numero, complemento, bairro, cidade, uf), ' +
  'veiculos(id, placa, marca, modelo, versao, ano, chassi, serie_motor), ' +
  'vendedor:perfis(nome), cotacao_itens(*), venda:vendas!cotacoes_venda_id_fkey(total)'

/** Orçamentos em aberto + os criados no período (ISO, fim exclusivo). Devolve a lista (lança o erro). */
export const listarCotacoes = (inicioISO, fimISO) =>
  buscarTudo(() =>
    supabase
      .from('cotacoes')
      .select(SELECT_COTACAO)
      .or(`status.eq.aberta,and(criado_em.gte.${inicioISO},criado_em.lt.${fimISO})`)
      .order('criado_em', { ascending: false }),
  )

export const buscarCotacao = (id) => supabase.from('cotacoes').select(SELECT_COTACAO).eq('id', id).single()

/** Cria o orçamento e devolve o id. */
export const criarCotacao = (dados) => supabase.from('cotacoes').insert(dados).select('id').single()

export const alterarCotacao = (id, dados) => supabase.from('cotacoes').update(dados).eq('id', id)

export const excluirCotacao = (id) => supabase.from('cotacoes').delete().eq('id', id)

/** Tira todos os itens do orçamento (para gravar a lista nova). */
export const apagarItensDaCotacao = (cotacaoId) => supabase.from('cotacao_itens').delete().eq('cotacao_id', cotacaoId)

export const inserirItensDaCotacao = (itens) => supabase.from('cotacao_itens').insert(itens)

/** Total de cada orçamento em aberto (Painel). */
export const totaisDasCotacoesAbertas = () => supabase.from('cotacoes').select('total').eq('status', 'aberta')
