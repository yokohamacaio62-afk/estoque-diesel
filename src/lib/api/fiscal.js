/*
 * api/fiscal.js — NOTA FISCAL: dados fiscais da loja, fiscal das peças por planilha, a venda com tudo
 * o que a pré-nota precisa (lib/notaFiscal.js) e, na V31, emitir / atualizar / cancelar pela função do
 * servidor "nota-fiscal" e abrir o XML e o DANFE guardados na pasta privada "notas-fiscais".
 * Cada função faz uma consulta e devolve o que o Supabase devolve ({ data, error }).
 */
import { supabase, chamarFuncao } from '../supabase.js'
import { CAMPOS_VENDA_NOTA } from '../notaFiscal.js'

/** Dados fiscais da loja (uma linha só). Todos logados leem; só o administrador grava. */
export const lerEmpresaFiscal = () => supabase.from('empresa_fiscal').select('*').eq('id', 1).maybeSingle()

export const salvarEmpresaFiscal = (dados) =>
  supabase.from('empresa_fiscal').update(dados).eq('id', 1).select().single()

/** Atualiza NCM, CEST, CSOSN, CFOP de venda e origem pelo código da peça (só administrador). */
export const atualizarFiscalPecas = (itens) => supabase.rpc('atualizar_fiscal_pecas', { p_itens: itens })

/** A venda com o cadastro completo do cliente e o fiscal de cada peça (para montar a pré-nota). */
export const buscarVendaParaNota = (id) => supabase.from('vendas').select(CAMPOS_VENDA_NOTA).eq('id', id).single()

/** Notas já emitidas de uma venda (a tabela é gravada só pelo servidor). */
export const listarNotasDaVenda = (vendaId) =>
  supabase.from('notas_fiscais').select('*').eq('venda_id', vendaId).order('criado_em', { ascending: false })

/** Notas de um período (tela Notas fiscais), com o número da venda. de/ate: 'AAAA-MM-DD' (ate exclusivo). */
export const listarNotas = (de, ate) =>
  supabase
    .from('notas_fiscais')
    .select('*')
    .gte('criado_em', de)
    .lt('criado_em', ate)
    .order('criado_em', { ascending: false })

/**
 * Emite a nota da venda pela Focus (função do servidor). modelo: '55' (NF-e) ou 'auto'.
 * Devolve { nota } (a linha de notas_fiscais) ou lança o erro já traduzido.
 */
export const emitirNota = (vendaId, modelo) =>
  chamarFuncao('nota-fiscal', { acao: 'emitir', venda_id: vendaId, modelo })

/** Pergunta de novo à Focus como está a nota (quando ficou "processando"). Devolve { nota }. */
export const atualizarNota = (notaId) => chamarFuncao('nota-fiscal', { acao: 'consultar', nota_id: notaId })

/** Cancela a nota na SEFAZ (pela Focus). justificativa: 15 a 255 letras. Devolve { nota }. */
export const cancelarNota = (notaId, justificativa) =>
  chamarFuncao('nota-fiscal', { acao: 'cancelar', nota_id: notaId, justificativa })

/**
 * Link temporário (5 minutos) para um arquivo da nota. baixar: true = o navegador baixa em vez de abrir (XML).
 * Devolve { data: { signedUrl }, error }.
 */
export const linkArquivoNota = (caminho, { baixar = false } = {}) =>
  supabase.storage.from('notas-fiscais').createSignedUrl(caminho, 300, baixar ? { download: true } : undefined)

/** Baixa um arquivo da nota (para juntar os XMLs do mês num .zip). Devolve { data: Blob, error }. */
export const baixarArquivoNota = (caminho) => supabase.storage.from('notas-fiscais').download(caminho)
