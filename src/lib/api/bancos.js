/*
 * api/bancos.js — cadastro dos BANCOS, extrato e lançamentos avulsos (tarifa, depósito…).
 * A lista de bancos para escolher e os saldos ficam em lib/bancos.js (useBancos, carregarSaldos).
 * Cada função faz uma consulta e devolve o que o Supabase devolve ({ data, error }), salvo onde indicado.
 */
import { supabase, buscarTudo } from '../supabase.js'

/** Todos os bancos: ativos primeiro, por nome. */
export const listarBancos = () =>
  supabase.from('contas_bancarias').select('*').order('ativo', { ascending: false }).order('nome')

/** Tira o "padrão" de todos os outros bancos (só um pode ser o padrão). */
export const tirarPadraoDosOutros = (idQueFica) =>
  supabase.from('contas_bancarias').update({ padrao: false }).eq('padrao', true).neq('id', idQueFica)

export const criarBanco = (dados) => supabase.from('contas_bancarias').insert(dados)

export const alterarBanco = (id, dados) => supabase.from('contas_bancarias').update(dados).eq('id', id)

export const excluirBanco = (id) => supabase.from('contas_bancarias').delete().eq('id', id)

/** Extrato do banco a partir de uma data (a do saldo inicial). Devolve a lista (lança o erro). */
export const extratoDoBanco = (bancoId, desde) =>
  buscarTudo(() =>
    supabase
      .from('extrato_bancario')
      .select('*')
      .eq('conta_bancaria_id', bancoId)
      .gte('data', desde)
      .order('data')
      .order('origem'),
  )

export const criarLancamento = (dados) => supabase.from('lancamentos_bancarios').insert(dados)

export const excluirLancamento = (id) => supabase.from('lancamentos_bancarios').delete().eq('id', id)
