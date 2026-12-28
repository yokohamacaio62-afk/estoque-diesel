/*
 * api/custos.js — O CUSTO DAS PEÇAS SÓ CHEGA PARA O ADMINISTRADOR (v29).
 *
 * O banco não deixa ninguém logado ler as colunas de custo (produtos.custo, venda_itens.custo_unitario,
 * movimentacoes.custo_unitario, produto_fornecedores.custo): assim o funcionário não vê o custo nem
 * pedindo direto ao banco, fora da tela. As consultas pedem as colunas UMA A UMA (sem "*", que pediria
 * o custo e daria erro) e o custo vem por estas funções do banco, que só respondem para o administrador
 * (para o funcionário devolvem vazio, e o custo fica sem valor — as telas dele não mostram custo).
 *
 * Coluna nova numa dessas tabelas: coloque nas listas abaixo (e no "grant select" da migração).
 */
import { supabase } from '../supabase.js'

// Banco ainda sem a V29 (o site é publicado ANTES do db push): a função não existe ainda.
// Aí o site segue funcionando, só sem mostrar o custo até o banco ser atualizado.
const semFuncaoAinda = (erro) => erro?.code === 'PGRST202' || /could not find the function/i.test(erro?.message || '')

/** Colunas que todo mundo lê (tudo menos o custo). */
export const COLUNAS = {
  produtos:
    'id, codigo, codigo_original, codigo_fabricante, descricao, marca, categoria, aplicacao, localizacao, unidade, ' +
    'preco_venda, estoque, estoque_minimo, ativo, observacoes, criado_em, atualizado_em, grupo_equivalencia, foto_path, ' +
    'ncm, altura_cm, largura_cm, comprimento_cm, peso_kg, cst, cfop, icms_pct, ipi_pct, cest, origem, csosn, cfop_venda',
  movimentacoes:
    'id, produto_id, tipo, quantidade, documento, cliente_fornecedor, observacao, estoque_anterior, estoque_posterior, ' +
    'usuario_id, criado_em, venda_id, pedido_id, garantia_id',
  produto_fornecedores: 'produto_id, fornecedor_id, codigo_fornecedor, preferencial',
}

/** Custo por id ("produtos" sem ids = todas as peças). Devolve um Map id → custo (vazio para o funcionário). */
export async function custosPorId(tabela, ids = null) {
  const lista = ids === null ? null : [...new Set(ids.filter((id) => id !== null && id !== undefined))]
  if (lista !== null && lista.length === 0) return new Map()
  const { data, error } = await supabase.rpc('custos', { p_tabela: tabela, p_ids: lista })
  if (semFuncaoAinda(error)) return new Map()
  if (error) throw error
  return new Map((data || []).map((linha) => [Number(linha.id), linha.custo]))
}

/** Põe o custo em cada linha (campo "custo" nas peças, "custo_unitario" nos itens e movimentações). */
export async function juntarCusto(linhas, tabela) {
  const campo = tabela === 'produtos' ? 'custo' : 'custo_unitario'
  const mapa = await custosPorId(tabela, tabela === 'produtos' ? null : linhas.map((l) => l.id))
  for (const linha of linhas) linha[campo] = mapa.has(Number(linha.id)) ? mapa.get(Number(linha.id)) : null
  return linhas
}

/** Põe o custo nos itens de uma lista de vendas (venda.venda_itens[].custo_unitario). */
export async function juntarCustoDasVendas(vendas) {
  await juntarCusto(
    vendas.flatMap((venda) => venda.venda_itens || []),
    'venda_itens',
  )
  return vendas
}

/** Para funções que devolvem { data, error }: junta o custo em data (lista ou um item) sem mudar o formato. */
export async function comCusto(resposta, juntar) {
  const { data, error } = await resposta
  if (error || !data) return { data, error }
  try {
    await juntar(Array.isArray(data) ? data : [data])
    return { data, error: null }
  } catch (erro) {
    return { data: null, error: erro }
  }
}

/** Custo de cada fornecedor da peça (ou de todas): Map "produto-fornecedor" → custo. */
export async function custosDosFornecedores(produtoId = null) {
  const { data, error } = await supabase.rpc('custos_fornecedores', { p_produto_id: produtoId })
  if (semFuncaoAinda(error)) return new Map()
  if (error) throw error
  return new Map((data || []).map((c) => [`${c.produto_id}-${c.fornecedor_id}`, c.custo]))
}

/** Põe o custo do fornecedor em cada vínculo peça × fornecedor. */
export async function juntarCustoDosFornecedores(vinculos, produtoId = null) {
  const mapa = await custosDosFornecedores(produtoId)
  for (const v of vinculos) v.custo = mapa.get(`${v.produto_id}-${v.fornecedor_id}`) ?? null
  return vinculos
}
