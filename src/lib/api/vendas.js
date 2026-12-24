/*
 * api/vendas.js — VENDAS do Balcão (registrar, cancelar, listar) e os números de venda do Painel e relatórios.
 * Cada função faz uma consulta e devolve o que o Supabase devolve ({ data, error }), salvo onde indicado.
 */
import { supabase, buscarTudo } from '../supabase.js'

/** O que buscar de uma venda para mostrar e imprimir (cliente, veículo, vendedor, banco e itens). */
export const SELECT_VENDA =
  '*, clientes(nome, documento, telefone, cep, logradouro, numero, complemento, bairro, cidade, uf), ' +
  'veiculos(placa, marca, modelo, chassi, serie_motor), ' +
  'vendedor:perfis!vendas_usuario_id_fkey(nome), banco:contas_bancarias(nome), ' +
  'venda_itens(id, quantidade, preco_unitario, custo_unitario, produtos(codigo, descricao, unidade))'

/** Registra a venda (função do banco: baixa o estoque e cria a conta a receber). Devolve o número da venda. */
export const registrarVenda = (args) => supabase.rpc('registrar_venda', args)

export const cancelarVenda = (id, motivo) => supabase.rpc('cancelar_venda', { p_venda_id: id, p_motivo: motivo })

/** Uma venda completa (SELECT_VENDA). */
export const buscarVenda = (id) => supabase.from('vendas').select(SELECT_VENDA).eq('id', id).single()

/** Vendas de um período (ISO, fim exclusivo), opcionalmente de uma situação. Devolve a lista (lança o erro). */
export const listarVendas = ({ inicioISO, fimISO, status }) =>
  buscarTudo(() => {
    let consulta = supabase
      .from('vendas')
      .select(SELECT_VENDA)
      .gte('criado_em', inicioISO)
      .lt('criado_em', fimISO)
      .order('criado_em', { ascending: false })
    if (status) consulta = consulta.eq('status', status)
    return consulta
  })

/** Últimas 300 vendas de um cliente. */
export const vendasDoCliente = (clienteId) =>
  supabase
    .from('vendas')
    .select(
      '*, clientes(nome, documento), veiculos(placa, marca, modelo, chassi), vendedor:perfis!vendas_usuario_id_fkey(nome), ' +
        'venda_itens(id, quantidade, preco_unitario, custo_unitario, produtos(codigo, descricao, unidade))',
    )
    .eq('cliente_id', clienteId)
    .order('criado_em', { ascending: false })
    .limit(300)

/** Total das vendas concluídas desde uma hora (ISO). */
export const vendasConcluidasDesde = (inicioISO) =>
  supabase.from('vendas').select('total').eq('status', 'concluida').gte('criado_em', inicioISO)

/** Vendas concluídas com o custo das peças, num período (ISO, fim opcional e exclusivo). Devolve a lista (lança o erro). */
export const vendasComCusto = ({ inicioISO, fimISO, comData = false }) =>
  buscarTudo(() => {
    const consulta = supabase
      .from('vendas')
      .select((comData ? 'criado_em, ' : '') + 'total, venda_itens(quantidade, custo_unitario)')
      .eq('status', 'concluida')
      .gte('criado_em', inicioISO)
    return fimISO ? consulta.lt('criado_em', fimISO) : consulta
  })

/** Vendas do período para os Relatórios (itens, forma de pagamento e vendedor). Devolve a lista (lança o erro). */
export const vendasParaRelatorio = (inicioISO, fimISO) =>
  buscarTudo(() =>
    supabase
      .from('vendas')
      .select(
        'id, criado_em, subtotal, desconto, total, forma_pagamento, vendedor:perfis!vendas_usuario_id_fkey(nome), venda_itens(produto_id, quantidade, preco_unitario, custo_unitario)',
      )
      .eq('status', 'concluida')
      .gte('criado_em', inicioISO)
      .lt('criado_em', fimISO)
      .order('criado_em'),
  )

/** Quantidade vendida de cada peça desde uma data (pedido de compra: 30/60/90 dias). Devolve a lista (lança o erro). */
export const itensVendidosDesde = (inicioISO) =>
  buscarTudo(() =>
    supabase
      .from('venda_itens')
      .select('produto_id, quantidade, vendas!inner(criado_em, status)')
      .eq('vendas.status', 'concluida')
      .gte('vendas.criado_em', inicioISO),
  )
