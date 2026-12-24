/*
 * api/fornecedores.js — FORNECEDORES.
 * Cada função faz uma consulta e devolve o que o Supabase devolve ({ data, error }), salvo onde indicado.
 */
import { supabase, buscarTudo } from '../supabase.js'

/** Todos os fornecedores (ou só os ativos), por nome. Devolve a lista (lança o erro). */
export const listarFornecedores = ({ soAtivos = false } = {}) =>
  buscarTudo(() => {
    const consulta = supabase.from('fornecedores').select('*')
    return (soAtivos ? consulta.eq('ativo', true) : consulta).order('nome')
  })

/** Só id e nome dos ativos (para escolher numa lista). */
export const nomesDosFornecedoresAtivos = () =>
  supabase.from('fornecedores').select('id, nome').eq('ativo', true).order('nome')

export const criarFornecedor = (dados) => supabase.from('fornecedores').insert(dados)

export const alterarFornecedor = (id, dados) => supabase.from('fornecedores').update(dados).eq('id', id)

export const excluirFornecedor = (id) => supabase.from('fornecedores').delete().eq('id', id)
