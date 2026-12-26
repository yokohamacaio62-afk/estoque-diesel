/*
 * api/pedidos.js — PEDIDOS DE COMPRA, itens, recebimento, boletos (parcelas) e pagamento ao fornecedor.
 * Cada função faz uma consulta e devolve o que o Supabase devolve ({ data, error }), salvo onde indicado.
 */
import { supabase, buscarTudo } from '../supabase.js'

/** O que buscar de um pedido (fornecedor, banco, itens com a peça e boletos). */
export const SELECT_PEDIDO =
  '*, fornecedores(nome, whatsapp, email, contato), banco_pago:contas_bancarias(nome), ' +
  'pedido_itens(*, produtos(codigo, descricao, unidade, codigo_original, codigo_fabricante, ncm, cst, cfop, icms_pct, ipi_pct)), pedido_parcelas(*, banco:contas_bancarias(nome))'

/** Pasta PRIVADA dos PDFs e planilhas enviados ao fornecedor (link temporário). */
const PASTA_ARQUIVOS = 'pedidos-pdf'

/** Todos os pedidos, o mais novo primeiro. Devolve a lista (lança o erro). */
export const listarPedidos = () =>
  buscarTudo(() => supabase.from('pedidos_compra').select(SELECT_PEDIDO).order('criado_em', { ascending: false }))

/** Cria o pedido e devolve o id. */
export const criarPedido = (dados) => supabase.from('pedidos_compra').insert(dados).select('id').single()

/** Muda fornecedor, observação, situação ou marcador do pedido. */
export const alterarPedido = (id, dados) => supabase.from('pedidos_compra').update(dados).eq('id', id)

/** Tira todos os itens do pedido (para gravar a lista nova). */
export const apagarItensDoPedido = (pedidoId) => supabase.from('pedido_itens').delete().eq('pedido_id', pedidoId)

export const inserirItensDoPedido = (itens) => supabase.from('pedido_itens').insert(itens)

/** Recebe a mercadoria (função do banco: entrada no estoque, custo e NCM). */
export const receberPedido = (args) => supabase.rpc('receber_pedido', args)

/** Paga o pedido inteiro: o valor sai do banco. */
export const pagarPedido = (args) => supabase.rpc('pagar_pedido', args)

export const desfazerPagamentoPedido = (pedidoId) =>
  supabase.rpc('desfazer_pagamento_pedido', { p_pedido_id: pedidoId })

// ---------- boletos (parcelas) ----------
/** Grava a nota e os boletos do pedido (lista vazia = tira todos). */
export const salvarBoletos = (pedidoId, numeroNota, parcelas) =>
  supabase.rpc('salvar_parcelas', { p_pedido_id: pedidoId, p_numero_nota: numeroNota, p_parcelas: parcelas })

/** Paga um boleto: o valor (com juros) sai do banco. */
export const pagarBoleto = (args) => supabase.rpc('pagar_parcela', args)

export const desfazerPagamentoBoleto = (boletoId) =>
  supabase.rpc('desfazer_pagamento_parcela', { p_parcela_id: boletoId })

/** Boletos em aberto que vencem até a data (ou já venceram), com o pedido e o fornecedor. */
export const boletosAPagarAte = (dataISO) =>
  supabase
    .from('pedido_parcelas')
    .select('id, numero, vencimento, valor, pedidos_compra(id, status, numero_nota, fornecedores(nome))')
    .is('pago_em', null)
    .lte('vencimento', dataISO)
    .order('vencimento')

// ---------- PDF / Excel para o WhatsApp ----------
/**
 * Guarda o arquivo na pasta privada (troca se já existir) e devolve um link que vale `segundos`.
 * Devolve o link ou lança o erro.
 */
export async function enviarArquivoDoPedido(arquivo, segundos) {
  const pasta = supabase.storage.from(PASTA_ARQUIVOS)
  const envio = await pasta.upload(arquivo.name, arquivo, { upsert: true, contentType: arquivo.type })
  if (envio.error) throw envio.error
  const { data, error } = await pasta.createSignedUrl(arquivo.name, segundos)
  if (error) throw error
  return data.signedUrl
}
