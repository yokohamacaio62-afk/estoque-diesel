/*
 * api/fiscal.js — NOTA FISCAL: dados fiscais da loja, fiscal das peças por planilha e a venda com tudo
 * o que a pré-nota precisa (lib/notaFiscal.js).
 * Cada função faz uma consulta e devolve o que o Supabase devolve ({ data, error }).
 */
import { supabase } from '../supabase.js'

/** Dados fiscais da loja (uma linha só). Todos logados leem; só o administrador grava. */
export const lerEmpresaFiscal = () => supabase.from('empresa_fiscal').select('*').eq('id', 1).maybeSingle()

export const salvarEmpresaFiscal = (dados) =>
  supabase.from('empresa_fiscal').update(dados).eq('id', 1).select().single()

/** Atualiza NCM, CEST, CSOSN, CFOP de venda e origem pelo código da peça (só administrador). */
export const atualizarFiscalPecas = (itens) => supabase.rpc('atualizar_fiscal_pecas', { p_itens: itens })

/** A venda com o cadastro completo do cliente e o fiscal de cada peça (para montar a pré-nota). */
export const buscarVendaParaNota = (id) =>
  supabase
    .from('vendas')
    .select(
      'id, status, subtotal, desconto, total, forma_pagamento, criado_em, ' +
        'clientes(nome, documento, ie, indicador_ie, email, telefone, cep, logradouro, numero, complemento, ' +
        'bairro, cidade, uf, codigo_municipio), ' +
        'venda_itens(id, quantidade, preco_unitario, ' +
        'produtos(codigo, descricao, unidade, ncm, cest, origem, csosn, cfop_venda))',
    )
    .eq('id', id)
    .single()

/** Notas já emitidas de uma venda (a tabela é gravada só pelo servidor). */
export const listarNotasDaVenda = (vendaId) =>
  supabase.from('notas_fiscais').select('*').eq('venda_id', vendaId).order('criado_em', { ascending: false })
