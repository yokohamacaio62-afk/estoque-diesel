/*
 * paraFocus.js
 * ============
 * TRADUTOR entre o Estoque Diesel e a API da Focus NFe:
 * - notaParaFocus(): a nota montada pela pré-nota (src/lib/notaFiscal.js → montarNota) no formato que
 *   a Focus recebe (NF-e, modelo 55);
 * - lerRespostaFocus(): a resposta da Focus (emitir / consultar) no formato da tabela notas_fiscais;
 * - lerRespostaCancelamento(): a resposta do cancelamento.
 *
 * Não usa nada do Deno nem do navegador: é testado com o npm test (src/testes/para-focus.test.js).
 * Nomes dos campos: https://campos.focusnfe.com.br/nfe/NotaFiscalXML.html
 *
 * O que NÃO vai para a Focus (ela preenche pelo cadastro da empresa no painel dela):
 * nome e endereço da loja, série e número da nota (quem numera é a Focus).
 */

/** Em homologação a SEFAZ exige este texto no nome do destinatário da NF-e. */
export const NOME_HOMOLOGACAO = 'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL'

// pagamento a prazo (indicador 1): crédito loja e boleto
const A_PRAZO = new Set(['05', '15'])
// cartão e PIX pedem o "tipo de integração": 2 = maquininha não ligada ao sistema
const SEM_INTEGRACAO = new Set(['03', '04', '17'])

const soNumeros = (texto) => String(texto ?? '').replace(/\D/g, '')
const inteiroOuNulo = (valor) => (/^\d+$/.test(String(valor ?? '')) ? Number(valor) : null)
const curto = (texto, maximo) => {
  const limpo = String(texto ?? '').trim()
  return limpo ? limpo.slice(0, maximo) : null
}

/** Data e hora no horário de Brasília com o fuso (-03:00), como a nota leva. */
export function horaDeBrasilia(iso) {
  const brasilia = new Date(new Date(iso).getTime() - 3 * 60 * 60 * 1000)
  return brasilia.toISOString().slice(0, 19) + '-03:00'
}

/** Tira do objeto os campos vazios (null, undefined ou texto vazio), para não mandar lixo para a Focus. */
function semVazios(objeto) {
  return Object.fromEntries(
    Object.entries(objeto).filter(([, valor]) => valor !== null && valor !== undefined && valor !== ''),
  )
}

/** Uma peça da nota no formato da Focus. */
function itemParaFocus(item) {
  return semVazios({
    numero_item: item.numero_item,
    codigo_produto: item.codigo,
    descricao: item.descricao,
    cfop: item.cfop,
    codigo_ncm: item.ncm,
    cest: item.cest,
    unidade_comercial: item.unidade,
    quantidade_comercial: item.quantidade,
    valor_unitario_comercial: item.valor_unitario,
    unidade_tributavel: item.unidade,
    quantidade_tributavel: item.quantidade,
    valor_unitario_tributavel: item.valor_unitario,
    valor_bruto: item.valor_bruto,
    valor_desconto: item.desconto > 0 ? item.desconto : null,
    inclui_no_total: 1,
    icms_origem: item.origem,
    icms_situacao_tributaria: item.csosn,
    pis_situacao_tributaria: item.pis_cst,
    cofins_situacao_tributaria: item.cofins_cst,
  })
}

/** Um pagamento da nota no formato da Focus. */
function pagamentoParaFocus(pagamento) {
  return semVazios({
    forma_pagamento: pagamento.codigo,
    valor_pagamento: pagamento.valor,
    indicador_pagamento: A_PRAZO.has(pagamento.codigo) ? 1 : 0,
    tipo_integracao: SEM_INTEGRACAO.has(pagamento.codigo) ? 2 : null,
    descricao_pagamento: pagamento.codigo === '99' ? pagamento.texto : null,
  })
}

/**
 * A nota da pré-nota (montarNota) no formato da Focus. Por enquanto só a NF-e (modelo 55):
 * a NFC-e (cupom) entra numa próxima etapa.
 */
export function notaParaFocus(nota) {
  if (nota.modelo !== 55) throw new Error('Por enquanto só a NF-e (modelo 55).')
  const homologacao = nota.ambiente !== 'producao'
  const loja = nota.emitente
  const cliente = nota.destinatario || {}
  return semVazios({
    natureza_operacao: nota.natureza_operacao,
    data_emissao: horaDeBrasilia(nota.data_emissao),
    tipo_documento: 1, // saída
    finalidade_emissao: 1, // normal
    local_destino: cliente.uf && loja.uf && cliente.uf !== loja.uf ? 2 : 1,
    consumidor_final: nota.consumidor_final,
    presenca_comprador: nota.presenca,
    modalidade_frete: 9, // sem frete
    cnpj_emitente: loja.cnpj,
    inscricao_estadual_emitente: loja.ie,

    nome_destinatario: homologacao ? NOME_HOMOLOGACAO : cliente.nome,
    cnpj_destinatario: cliente.cnpj,
    cpf_destinatario: cliente.cnpj ? null : cliente.cpf,
    indicador_inscricao_estadual_destinatario: cliente.indicador_ie,
    inscricao_estadual_destinatario: cliente.indicador_ie === 1 ? cliente.ie : null,
    email_destinatario: cliente.email,
    telefone_destinatario: cliente.telefone,
    logradouro_destinatario: cliente.logradouro,
    numero_destinatario: cliente.numero,
    complemento_destinatario: cliente.complemento,
    bairro_destinatario: cliente.bairro,
    municipio_destinatario: cliente.municipio,
    codigo_municipio_destinatario: cliente.codigo_municipio,
    uf_destinatario: cliente.uf,
    cep_destinatario: cliente.cep,

    valor_produtos: nota.totais.produtos,
    valor_desconto: nota.totais.desconto,
    valor_frete: 0,
    valor_total: nota.totais.total,
    informacoes_adicionais_contribuinte: nota.informacoes_complementares,
    items: nota.itens.map(itemParaFocus),
    formas_pagamento: nota.pagamentos.map(pagamentoParaFocus),
  })
}

/** Texto de erro da Focus (dados faltando, token errado, limite) em português simples. */
export function mensagemDeErroFocus(resposta, status) {
  if (status === 401 || status === 403 || resposta?.codigo === 'permissao_negada')
    return 'A Focus recusou o acesso: confira no Supabase o token da Focus do ambiente certo (homologação ou produção).'
  if (status === 429) return 'A Focus pediu para esperar um pouco (muitas notas seguidas). Tente de novo em 1 minuto.'
  const detalhes = Array.isArray(resposta?.erros)
    ? resposta.erros.map((e) => [e.campo, e.mensagem].filter(Boolean).join(': ')).filter(Boolean)
    : []
  const texto = [resposta?.mensagem || resposta?.mensagem_sefaz, ...detalhes].filter(Boolean).join(' · ')
  return curto(texto, 2000) || `A Focus respondeu com erro (${status}).`
}

/**
 * Resposta da Focus (emitir ou consultar) → campos da tabela notas_fiscais.
 * situacao: autorizada | processando | rejeitada | denegada | cancelada | erro.
 * caminho_xml / caminho_danfe / caminho_xml_cancelamento: onde baixar os arquivos na Focus.
 */
export function lerRespostaFocus(resposta, status = 200) {
  const r = resposta || {}
  const sefaz = { status_sefaz: curto(r.status_sefaz, 20), motivo: curto(r.mensagem_sefaz, 2000) }
  const numeracao = {
    numero: inteiroOuNulo(r.numero),
    serie: inteiroOuNulo(r.serie),
    chave: soNumeros(r.chave_nfe).length === 44 ? soNumeros(r.chave_nfe) : null,
  }
  switch (r.status) {
    case 'autorizado':
      return {
        situacao: 'autorizada',
        ...sefaz,
        ...numeracao,
        protocolo: curto(r.protocolo, 60),
        caminho_xml: r.caminho_xml_nota_fiscal || null,
        caminho_danfe: r.caminho_danfe || null,
      }
    case 'processando_autorizacao':
      return { situacao: 'processando', ...sefaz }
    case 'erro_autorizacao':
      return { situacao: 'rejeitada', ...sefaz, motivo: sefaz.motivo || 'A SEFAZ recusou a nota.' }
    case 'denegado':
      return { situacao: 'denegada', ...sefaz, ...numeracao, caminho_xml: r.caminho_xml_nota_fiscal || null }
    case 'cancelado':
      return { situacao: 'cancelada', ...sefaz, caminho_xml_cancelamento: r.caminho_xml_cancelamento || null }
    default:
      return { situacao: 'erro', status_sefaz: null, motivo: mensagemDeErroFocus(r, status) }
  }
}

/** Resposta do cancelamento → { cancelada: true, caminho_xml_cancelamento } ou { cancelada: false, motivo }. */
export function lerRespostaCancelamento(resposta, status = 200) {
  const r = resposta || {}
  if (r.status === 'cancelado')
    return {
      cancelada: true,
      status_sefaz: curto(r.status_sefaz, 20),
      caminho_xml_cancelamento: r.caminho_xml_cancelamento || null,
    }
  return {
    cancelada: false,
    motivo:
      r.status === 'erro_cancelamento'
        ? curto(r.mensagem_sefaz, 2000) || 'A SEFAZ recusou o cancelamento.'
        : mensagemDeErroFocus(r, status),
  }
}
