/*
 * api/clientes.js — CLIENTES e VEÍCULOS.
 * Cada função faz uma consulta e devolve o que o Supabase devolve ({ data, error }), salvo onde indicado.
 */
import { supabase, buscarTudo } from '../supabase.js'

/** Todos os clientes (ou só os ativos), por nome. Devolve a lista (lança o erro). */
export const listarClientes = ({ soAtivos = false } = {}) =>
  buscarTudo(() => {
    const consulta = supabase.from('clientes').select('*')
    return (soAtivos ? consulta.eq('ativo', true) : consulta).order('nome')
  })

/** Todos os veículos (ou só os ativos), por placa. Devolve a lista (lança o erro). */
export const listarVeiculos = ({ soAtivos = false } = {}) =>
  buscarTudo(() => {
    const consulta = supabase.from('veiculos').select('*')
    return (soAtivos ? consulta.eq('ativo', true) : consulta).order('placa')
  })

/** Cria o cliente e devolve o registro salvo. */
export const criarCliente = (dados) => supabase.from('clientes').insert(dados).select().single()

/** Altera o cliente e devolve o registro salvo. */
export const alterarCliente = (id, dados) => supabase.from('clientes').update(dados).eq('id', id).select().single()

export const excluirCliente = (id) => supabase.from('clientes').delete().eq('id', id)

/** Liberação a prazo e limite de crédito do cliente. */
export const creditoDoCliente = (id) =>
  supabase.from('clientes').select('prazo_liberado, prazo_dias, limite_credito').eq('id', id).single()

/** Contas a receber em aberto de um cliente (`campos`: colunas a buscar). */
export const contasAbertasDoCliente = (clienteId, campos) =>
  supabase.from('contas_receber').select(campos).eq('cliente_id', clienteId).eq('status', 'aberta')

// ---------- veículos ----------
const COM_CLIENTE = '*, clientes(id, nome)'

/** Cria o veículo e devolve o registro salvo. */
export const criarVeiculo = (dados) => supabase.from('veiculos').insert(dados).select().single()

/** Altera o veículo e devolve o registro salvo. */
export const alterarVeiculo = (id, dados) => supabase.from('veiculos').update(dados).eq('id', id).select().single()

export const excluirVeiculo = (id) => supabase.from('veiculos').delete().eq('id', id)

/** Veículo já cadastrado com esta placa (com o cliente), ou null. */
export const buscarVeiculoPelaPlaca = (placa) =>
  supabase.from('veiculos').select(COM_CLIENTE).ilike('placa', placa).maybeSingle()

/** Cria o veículo (consulta de placa) e devolve com o cliente. */
export const criarVeiculoDaPlaca = (dados) => supabase.from('veiculos').insert(dados).select(COM_CLIENTE).single()

/** Completa o veículo (consulta de placa) e devolve com o cliente. */
export const completarVeiculo = (id, dados) =>
  supabase.from('veiculos').update(dados).eq('id', id).select(COM_CLIENTE).single()
