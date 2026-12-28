/*
 * api/pecas.js — PEÇAS (produtos): cadastro, foto, equivalentes e fornecedores de cada peça.
 * Cada função faz uma consulta e devolve o que o Supabase devolve ({ data, error }), salvo onde indicado.
 */
import { supabase, buscarTudo } from '../supabase.js'
import { COLUNAS, comCusto, juntarCusto, juntarCustoDosFornecedores } from './custos.js'

const BUCKET_FOTOS = 'fotos-pecas'

/** Todas as peças, por descrição (com o custo só para o administrador). Devolve a lista (lança o erro). */
export const listarPecas = async () =>
  juntarCusto(
    await buscarTudo(() => supabase.from('produtos').select(COLUNAS.produtos).order('descricao', { ascending: true })),
    'produtos',
  )

/** Cadastra uma peça e devolve o id dela. */
export const criarPeca = (dados) => supabase.from('produtos').insert(dados).select('id').single()

/** Várias peças de uma vez (importação por planilha); devolve id e código de cada uma. */
export const criarPecasEmLote = (lista) =>
  supabase.from('produtos').insert(lista, { defaultToNull: false }).select('id, codigo')

export const alterarPeca = (id, dados) => supabase.from('produtos').update(dados).eq('id', id)

export const excluirPeca = (id) => supabase.from('produtos').delete().eq('id', id)

// ---------- foto ----------
/** Endereço público da foto (sem consulta: só monta o link); null se a peça não tem foto. */
export const urlFoto = (caminho) =>
  caminho ? supabase.storage.from(BUCKET_FOTOS).getPublicUrl(caminho).data.publicUrl : null

export const enviarFoto = (caminho, arquivo) =>
  supabase.storage.from(BUCKET_FOTOS).upload(caminho, arquivo, { contentType: 'image/jpeg' })

export const apagarFoto = (caminho) => supabase.storage.from(BUCKET_FOTOS).remove([caminho])

/** Grava (ou tira, com null) a foto no cadastro da peça. */
export const gravarFotoDaPeca = (id, caminho) => supabase.from('produtos').update({ foto_path: caminho }).eq('id', id)

// ---------- equivalentes (peças do mesmo grupo) ----------
/** Passa todas as peças de um grupo antigo para o grupo novo. */
export const trocarGrupoEquivalencia = (grupoAntigo, grupoNovo) =>
  supabase.from('produtos').update({ grupo_equivalencia: grupoNovo }).eq('grupo_equivalencia', grupoAntigo)

/** Coloca estas peças num grupo (null = tira do grupo). */
export const definirGrupoEquivalencia = (ids, grupo) =>
  supabase.from('produtos').update({ grupo_equivalencia: grupo }).in('id', ids)

// ---------- fornecedores da peça ----------
export const listarFornecedoresDaPeca = (produtoId) =>
  comCusto(
    supabase
      .from('produto_fornecedores')
      .select(COLUNAS.produto_fornecedores + ', fornecedores(nome)')
      .eq('produto_id', produtoId),
    (lista) => juntarCustoDosFornecedores(lista, produtoId),
  )

/** Todos os vínculos peça × fornecedor. Devolve a lista (lança o erro). */
export const listarVinculosPecaFornecedor = async () =>
  juntarCustoDosFornecedores(
    await buscarTudo(() => supabase.from('produto_fornecedores').select(COLUNAS.produto_fornecedores)),
  )

/** Cria ou atualiza o vínculo (código e custo no fornecedor, preferencial): função do banco, só administrador. */
export const salvarFornecedorDaPeca = (vinculo) =>
  supabase.rpc('salvar_fornecedor_da_peca', {
    p_produto_id: vinculo.produto_id,
    p_fornecedor_id: vinculo.fornecedor_id,
    p_codigo_fornecedor: vinculo.codigo_fornecedor,
    p_custo: vinculo.custo,
    p_preferencial: vinculo.preferencial,
  })

export const removerFornecedorDaPeca = (produtoId, fornecedorId) =>
  supabase.from('produto_fornecedores').delete().eq('produto_id', produtoId).eq('fornecedor_id', fornecedorId)

/** Tira o "preferencial" de todos os fornecedores da peça. */
export const tirarPreferencial = (produtoId) =>
  supabase.from('produto_fornecedores').update({ preferencial: false }).eq('produto_id', produtoId)

export const marcarPreferencial = (produtoId, fornecedorId) =>
  supabase
    .from('produto_fornecedores')
    .update({ preferencial: true })
    .eq('produto_id', produtoId)
    .eq('fornecedor_id', fornecedorId)
