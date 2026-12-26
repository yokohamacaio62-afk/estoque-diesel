/*
 * api/garantias.js — GARANTIAS: peça com defeito que volta para o fornecedor (v27).
 * Cada função faz uma consulta e devolve o que o Supabase devolve ({ data, error }), salvo onde indicado.
 * Registrar, alterar e cancelar passam por funções do banco (tudo ou nada, só admin).
 */
import { supabase, buscarTudo } from '../supabase.js'

const SELECT_GARANTIA =
  '*, fornecedores(nome, razao_social, cnpj, contato, telefone, logradouro, numero, bairro, cidade, uf, cep), ' +
  'garantia_itens(*, produtos(codigo, descricao, unidade))'

/** Todas as garantias, da mais nova para a mais velha. Devolve a lista (lança o erro). */
export const listarGarantias = () =>
  buscarTudo(() => supabase.from('garantias').select(SELECT_GARANTIA).order('criado_em', { ascending: false }))

/** Registra a garantia e as peças; com baixarEstoque, as peças saem do estoque. Devolve o nº. */
export const registrarGarantia = (cabecalho, itens, baixarEstoque) =>
  supabase.rpc('registrar_garantia', { p_garantia: cabecalho, p_itens: itens, p_baixar_estoque: baixarEstoque })

/** Altera uma garantia aberta. itens = null mantém as peças (obrigatório se ela já deu baixa). */
export const alterarGarantia = (id, cabecalho, itens) =>
  supabase.rpc('alterar_garantia', { p_id: id, p_garantia: cabecalho, p_itens: itens })

/** Cancela (se deu baixa, as peças voltam ao estoque). */
export const cancelarGarantia = (id) => supabase.rpc('cancelar_garantia', { p_id: id })

/** Nota de garantia emitida e peça mandada: guarda o nº da nota. */
export const marcarGarantiaEnviada = (id, numeroNota) =>
  supabase
    .from('garantias')
    .update({ status: 'enviada', numero_nota: numeroNota || null, enviada_em: new Date().toISOString() })
    .eq('id', id)

/** O fornecedor resolveu: troca, crédito, reembolso ou recusada. */
export const resolverGarantia = (id, resultado) =>
  supabase
    .from('garantias')
    .update({ status: 'resolvida', resultado, resolvida_em: new Date().toISOString() })
    .eq('id', id)
