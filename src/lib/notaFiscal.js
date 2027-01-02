/*
 * notaFiscal.js
 * =============
 * PRÉ-NOTA: monta a nota fiscal de uma venda (sem enviar para lugar nenhum) e lista o que falta
 * para ela poder ser emitida. A emissão de verdade (V31) só vai pegar este objeto e mandar para o
 * serviço de emissão — por isso aqui fica toda a regra, testada em src/testes/nota-fiscal.test.js.
 *
 * Regras (empresa no Simples Nacional, CRT 1):
 * - MODELO: NFC-e (65) para o consumidor no balcão (sem cliente, ou CPF do mesmo estado);
 *   NF-e (55) quando o cliente tem CNPJ ou é de outro estado (NFC-e é só dentro do estado).
 *   Dá para forçar a NF-e para um CPF (o cliente pediu).
 * - CSOSN: o da peça; vazio = o padrão da loja (Dados fiscais da loja, normalmente 102).
 * - CFOP: o da peça (cfop_venda); vazio = 5102, ou 5405 se a peça é CSOSN 500 (ICMS já pago por ST).
 *   Para outro estado: 6102, ou 6404 com ST. Venda para outro estado sempre gera um aviso para conferir.
 * - CEST: obrigatório quando a peça tem substituição tributária (CSOSN 201, 202, 203 ou 500).
 * - DESCONTO da venda: repartido entre as peças, proporcional ao valor, em centavos (a soma bate certinho).
 * - PIS/COFINS: CST da loja (padrão 49) — confirmar com o financeiro.
 *
 * "pendencias" impedem a emissão; "avisos" só pedem atenção.
 *
 * V31: a função do servidor "nota-fiscal" usa ESTE MESMO arquivo para montar a nota antes de mandar
 * para a Focus NFe (ela importa daqui). Por isso aqui não entra nada do navegador.
 * Quem numera as notas é a Focus; o número de "Dados fiscais" é só o previsto.
 */
import { centavos } from './formatos.js'
import { cnpjValido, cpfValido } from './documentos.js'

/** Campos da venda que a nota usa (o site e a função do servidor buscam os mesmos). */
export const CAMPOS_VENDA_NOTA =
  'id, status, subtotal, desconto, total, forma_pagamento, criado_em, ' +
  'clientes(nome, documento, ie, indicador_ie, email, telefone, cep, logradouro, numero, complemento, ' +
  'bairro, cidade, uf, codigo_municipio), ' +
  'venda_itens(id, quantidade, preco_unitario, ' +
  'produtos(codigo, descricao, unidade, ncm, cest, origem, csosn, cfop_venda))'

/** Quem pode emitir e cancelar nota: administrador ou quem está marcado como Caixa (tela Equipe). */
export function podeEmitirNota(perfil) {
  return !!perfil?.ativo && (perfil.papel === 'admin' || perfil.caixa === true)
}

/** Justificativa do cancelamento da nota: a SEFAZ pede de 15 a 255 letras. Devolve o problema ou null. */
export function problemaNaJustificativa(texto) {
  const limpo = String(texto || '').trim()
  if (limpo.length < 15) return 'Escreva o motivo com pelo menos 15 letras (regra da SEFAZ).'
  if (limpo.length > 255) return 'O motivo pode ter no máximo 255 letras.'
  return null
}

/** Situação do cliente na inscrição estadual (vai na nota como indIEDest). */
export const INDICADORES_IE = [
  { valor: '9', texto: 'Não contribuinte (consumidor, CPF)' },
  { valor: '1', texto: 'Contribuinte (tem IE)' },
  { valor: '2', texto: 'Isento de IE' },
]

/** IE digitada → indicador: vazio = 9, "ISENTO" = 2, número = 1. */
export function indicadorPelaIE(ie) {
  const texto = String(ie || '')
    .trim()
    .toUpperCase()
  if (!texto) return 9
  if (texto.startsWith('ISENT')) return 2
  return texto.replace(/\D/g, '').length >= 2 ? 1 : 9
}

/** Origem da mercadoria (tabela da Receita). */
export const ORIGENS = [
  { valor: 0, texto: '0 — Nacional' },
  { valor: 1, texto: '1 — Estrangeira, importação direta' },
  { valor: 2, texto: '2 — Estrangeira, comprada no Brasil' },
  { valor: 3, texto: '3 — Nacional, com 40% a 70% importado' },
  { valor: 4, texto: '4 — Nacional, processo produtivo básico' },
  { valor: 5, texto: '5 — Nacional, até 40% importado' },
  { valor: 6, texto: '6 — Estrangeira direta, sem similar nacional' },
  { valor: 7, texto: '7 — Estrangeira comprada no Brasil, sem similar' },
  { valor: 8, texto: '8 — Nacional, mais de 70% importado' },
]

/** CSOSN: como o Simples Nacional tributa o ICMS da venda. */
export const CSOSNS = [
  { valor: '102', texto: '102 — Tributada no Simples, sem crédito' },
  { valor: '500', texto: '500 — ICMS já cobrado antes (substituição tributária)' },
  { valor: '101', texto: '101 — Tributada no Simples, com crédito' },
  { valor: '103', texto: '103 — Isenta (faixa de receita)' },
  { valor: '201', texto: '201 — Com crédito e com ST' },
  { valor: '202', texto: '202 — Sem crédito e com ST' },
  { valor: '203', texto: '203 — Isenta (faixa) e com ST' },
  { valor: '300', texto: '300 — Imune' },
  { valor: '400', texto: '400 — Não tributada' },
  { valor: '900', texto: '900 — Outros' },
]

const COM_ST = new Set(['201', '202', '203', '500'])

/** Forma de pagamento da venda → código da nota (tPag). */
export const PAGAMENTO_NA_NOTA = {
  dinheiro: { codigo: '01', texto: 'Dinheiro' },
  credito: { codigo: '03', texto: 'Cartão de crédito' },
  debito: { codigo: '04', texto: 'Cartão de débito' },
  prazo: { codigo: '05', texto: 'Crédito loja (a prazo)' },
  boleto: { codigo: '15', texto: 'Boleto bancário' },
  pix: { codigo: '17', texto: 'PIX' },
}

const so = (texto) => String(texto ?? '').replace(/\D/g, '')

/** CFOP da venda de uma peça. */
export function cfopDaVenda({ cfopDaPeca, csosn, outroEstado }) {
  const daPeca = so(cfopDaPeca)
  const temST = COM_ST.has(String(csosn))
  if (outroEstado) {
    if (daPeca.startsWith('6')) return daPeca
    return temST ? '6404' : '6102'
  }
  if (daPeca.startsWith('5')) return daPeca
  return temST ? '5405' : '5102'
}

/**
 * Reparte o desconto entre os itens, proporcional ao valor de cada um, em centavos.
 * O último item recebe o que sobrar do arredondamento: a soma é sempre igual ao desconto.
 */
export function repartirDesconto(valores, desconto) {
  const totalCent = valores.reduce((s, v) => s + Math.round(v * 100), 0)
  const descontoCent = Math.round(Number(desconto || 0) * 100)
  if (!descontoCent || !totalCent) return valores.map(() => 0)
  let usado = 0
  return valores.map((v, n) => {
    if (n === valores.length - 1) return (descontoCent - usado) / 100
    const parte = Math.floor((Math.round(v * 100) * descontoCent) / totalCent)
    usado += parte
    return parte / 100
  })
}

const enderecoCompleto = (cadastro) =>
  !!(
    cadastro?.logradouro &&
    cadastro?.numero &&
    cadastro?.bairro &&
    cadastro?.uf &&
    /^\d{7}$/.test(so(cadastro?.codigo_municipio))
  )

/** Qual modelo usar: 'auto' decide pelo cliente (veja as regras no topo). */
export function escolherModelo({ cliente, empresa, forcar = 'auto' }) {
  if (forcar === '55' || forcar === '65') return Number(forcar)
  const doc = so(cliente?.documento)
  if (doc.length === 14) return 55
  if (cliente?.uf && empresa?.uf && cliente.uf !== empresa.uf) return 55
  return 65
}

/**
 * Monta a pré-nota da venda.
 * venda: com clientes(...) e venda_itens(quantidade, preco_unitario, produtos(codigo, descricao, unidade,
 *        ncm, cest, origem, csosn, cfop_venda)); empresa: linha de empresa_fiscal.
 * Devolve { nota, pendencias, avisos, podeEmitir }.
 */
export function montarNota(venda, empresa, { modelo: forcar = 'auto' } = {}) {
  const pendencias = []
  const avisos = []
  const cliente = venda?.clientes || null
  const loja = empresa || {}

  if (!empresa) pendencias.push('Preencha os Dados fiscais da loja (menu Sistema).')
  if (venda?.status === 'cancelada') pendencias.push('Venda cancelada não pode ter nota.')
  if (venda?.offline) pendencias.push('Venda ainda não subiu (feita sem internet). Espere sincronizar.')

  // ---- loja (emitente)
  if (empresa) {
    if (!loja.razao_social) pendencias.push('Loja: falta a razão social.')
    if (!cnpjValido(loja.cnpj)) pendencias.push('Loja: CNPJ vazio ou inválido.')
    if (!loja.ie) pendencias.push('Loja: falta a inscrição estadual.')
    if (!enderecoCompleto({ ...loja, codigo_municipio: loja.codigo_municipio }))
      pendencias.push('Loja: endereço incompleto (rua, número, bairro, estado e código do município pelo CEP).')
    if (Number(loja.crt) !== 1)
      avisos.push('A loja não está como Simples Nacional (CRT 1): esta pré-nota usa as regras do Simples.')
    if (loja.ambiente !== 'producao') avisos.push('Ambiente de HOMOLOGAÇÃO: a nota sai só de teste, sem valor fiscal.')
  }

  const modelo = escolherModelo({ cliente, empresa: loja, forcar })
  const outroEstado = !!(cliente?.uf && loja.uf && cliente.uf !== loja.uf)
  if (modelo === 65 && outroEstado)
    pendencias.push('NFC-e é só para venda dentro do estado: este cliente é de outro estado, use NF-e.')
  if (outroEstado) avisos.push(`Venda para outro estado (${cliente.uf}): confira o CFOP e o ICMS com o financeiro.`)

  // ---- destinatário
  const doc = so(cliente?.documento)
  let destinatario = null
  if (cliente) {
    const indicador = Number(cliente.indicador_ie ?? indicadorPelaIE(cliente.ie))
    destinatario = {
      nome: cliente.nome,
      cnpj: doc.length === 14 ? doc : null,
      cpf: doc.length === 11 ? doc : null,
      indicador_ie: indicador,
      ie: indicador === 1 ? so(cliente.ie) : null,
      email: cliente.email || null,
      telefone: so(cliente.telefone) || null,
      logradouro: cliente.logradouro || null,
      numero: cliente.numero || null,
      complemento: cliente.complemento || null,
      bairro: cliente.bairro || null,
      municipio: cliente.cidade || null,
      codigo_municipio: so(cliente.codigo_municipio) || null,
      uf: cliente.uf || null,
      cep: so(cliente.cep) || null,
    }
    if (doc && !(doc.length === 14 ? cnpjValido(doc) : cpfValido(doc)))
      pendencias.push(`Cliente: ${doc.length === 14 ? 'CNPJ' : 'CPF'} inválido.`)
    if (modelo === 55) {
      if (!doc) pendencias.push('Cliente: NF-e precisa do CPF ou CNPJ.')
      if (!enderecoCompleto(cliente))
        pendencias.push('Cliente: endereço incompleto (rua, número, bairro, estado e código do município pelo CEP).')
      if (indicador === 1 && so(cliente.ie).length < 2)
        pendencias.push('Cliente marcado como contribuinte, mas sem IE.')
    }
    // na NFC-e só vai o documento (se tiver); nome sem CPF/CNPJ não identifica ninguém
    if (modelo === 65 && !doc) destinatario = null
  } else if (modelo === 55) {
    pendencias.push('NF-e precisa de um cliente com CPF ou CNPJ.')
  }

  // ---- itens
  const itensVenda = venda?.venda_itens || []
  if (!itensVenda.length) pendencias.push('Venda sem peças.')
  const brutos = itensVenda.map((i) => centavos(Number(i.quantidade) * Number(i.preco_unitario)))
  const descontos = repartirDesconto(brutos, venda?.desconto)
  const csosnPadrao = loja.csosn_padrao || '102'
  const pisCofins = loja.pis_cofins_cst || '49'

  const itens = itensVenda.map((i, n) => {
    const p = i.produtos || {}
    const nome = p.codigo || p.descricao || `item ${n + 1}`
    const csosn = p.csosn || csosnPadrao
    const ncm = so(p.ncm)
    const cest = so(p.cest)
    if (ncm.length !== 8) pendencias.push(`Peça ${nome}: falta o NCM (8 números).`)
    if (COM_ST.has(csosn) && cest.length !== 7)
      pendencias.push(`Peça ${nome}: tem substituição tributária (CSOSN ${csosn}) e falta o CEST (7 números).`)
    if (!(Number(i.preco_unitario) > 0)) pendencias.push(`Peça ${nome}: preço zerado.`)
    return {
      numero_item: n + 1,
      codigo: p.codigo || String(n + 1),
      descricao: p.descricao || '',
      ncm,
      cest: cest || null,
      cfop: cfopDaVenda({ cfopDaPeca: p.cfop_venda, csosn, outroEstado }),
      unidade: (p.unidade || 'UN').toUpperCase(),
      quantidade: Number(i.quantidade),
      valor_unitario: Number(i.preco_unitario),
      valor_bruto: brutos[n],
      desconto: descontos[n],
      origem: Number(p.origem ?? 0),
      csosn,
      pis_cst: pisCofins,
      cofins_cst: pisCofins,
    }
  })

  const totalProdutos = centavos(brutos.reduce((s, v) => s + v, 0))
  const totalDesconto = centavos(descontos.reduce((s, v) => s + v, 0))
  const totalNota = centavos(totalProdutos - totalDesconto)
  if (venda && itensVenda.length && Math.abs(totalNota - Number(venda.total)) >= 0.005)
    pendencias.push(
      `A soma das peças (${totalNota.toFixed(2)}) não bate com o total da venda (${Number(venda.total).toFixed(2)}).`,
    )

  const pagamento = PAGAMENTO_NA_NOTA[venda?.forma_pagamento] || { codigo: '99', texto: 'Outros' }
  if (!PAGAMENTO_NA_NOTA[venda?.forma_pagamento])
    avisos.push('Forma de pagamento não reconhecida: vai como "Outros" (99).')

  avisos.push(`PIS/COFINS com CST ${pisCofins}: confirme com o financeiro antes da primeira nota de verdade.`)

  const serie = modelo === 65 ? Number(loja.serie_nfce ?? 1) : Number(loja.serie_nfe ?? 1)
  const numero = modelo === 65 ? loja.proximo_numero_nfce : loja.proximo_numero_nfe
  if (empresa && !numero)
    avisos.push(
      `Anote em Dados fiscais e no painel da Focus o próximo número da ${modelo === 65 ? 'NFC-e' : 'NF-e'} (o seguinte ao último que a Trillenium emitiu, na série ${serie}).`,
    )

  const nota = {
    modelo,
    nome_modelo: modelo === 65 ? 'NFC-e' : 'NF-e',
    serie,
    numero: numero || null,
    ambiente: loja.ambiente || 'homologacao',
    natureza_operacao: 'Venda de mercadoria',
    venda_id: venda?.id ?? null,
    data_emissao: new Date().toISOString(),
    consumidor_final: destinatario?.indicador_ie === 1 ? 0 : 1,
    presenca: 1, // venda presencial no balcão
    emitente: {
      razao_social: loja.razao_social || '',
      nome_fantasia: loja.nome_fantasia || '',
      cnpj: so(loja.cnpj),
      ie: so(loja.ie),
      crt: Number(loja.crt ?? 1),
      logradouro: loja.logradouro || '',
      numero: loja.numero || '',
      complemento: loja.complemento || '',
      bairro: loja.bairro || '',
      municipio: loja.municipio || '',
      codigo_municipio: so(loja.codigo_municipio),
      uf: loja.uf || '',
      cep: so(loja.cep),
      telefone: so(loja.telefone),
    },
    destinatario,
    itens,
    pagamentos: [{ codigo: pagamento.codigo, texto: pagamento.texto, valor: totalNota }],
    totais: { produtos: totalProdutos, desconto: totalDesconto, total: totalNota },
    informacoes_complementares: loja.informacoes_complementares || '',
  }

  return { nota, pendencias, avisos, podeEmitir: pendencias.length === 0 }
}

// ------------------------------------------------------------ planilha do fiscal das peças

const normalizarTitulo = (texto) =>
  String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

// títulos de coluna aceitos (a planilha da Trillenium ou o modelo baixado aqui)
const COLUNAS_FISCAIS = {
  codigo: 'codigo',
  'cod produto': 'codigo',
  'codigo produto': 'codigo',
  referencia: 'codigo',
  ncm: 'ncm',
  'ncm sh': 'ncm',
  cest: 'cest',
  csosn: 'csosn',
  'cst csosn': 'csosn',
  cfop: 'cfop_venda',
  'cfop venda': 'cfop_venda',
  'cfop de venda': 'cfop_venda',
  origem: 'origem',
  'origem mercadoria': 'origem',
}

/**
 * Lê as linhas do CSV (lerCSV) da planilha fiscal: código + NCM/CEST/CSOSN/CFOP/origem.
 * Confere cada valor; devolve { itens, erros } (itens prontos para atualizar_fiscal_pecas).
 */
export function lerPlanilhaFiscal(linhas) {
  if (!linhas?.length || linhas.length < 2) return { itens: [], erros: ['A planilha está vazia ou sem cabeçalho.'] }
  const cabecalho = linhas[0].map((titulo) => COLUNAS_FISCAIS[normalizarTitulo(titulo)] || null)
  if (!cabecalho.includes('codigo')) return { itens: [], erros: ['Falta a coluna "codigo".'] }
  if (cabecalho.filter(Boolean).length < 2)
    return { itens: [], erros: ['Falta pelo menos uma coluna fiscal (ncm, cest, csosn, cfop ou origem).'] }

  const itens = []
  const erros = []
  linhas.slice(1).forEach((linha, n) => {
    const item = {}
    cabecalho.forEach((campo, j) => {
      if (campo) item[campo] = String(linha[j] ?? '').trim()
    })
    const onde = `Linha ${n + 2}${item.codigo ? ` (${item.codigo})` : ''}`
    if (!item.codigo) return erros.push(`Linha ${n + 2}: sem código.`)
    const ncm = so(item.ncm)
    const cest = so(item.cest)
    const cfop = so(item.cfop_venda)
    const csosn = so(item.csosn)
    const origem = so(item.origem)
    if (ncm && ncm.length !== 8) return erros.push(`${onde}: NCM precisa de 8 números.`)
    if (cest && cest.length !== 7) return erros.push(`${onde}: CEST precisa de 7 números.`)
    if (csosn && !CSOSNS.some((c) => c.valor === csosn)) return erros.push(`${onde}: CSOSN ${csosn} não existe.`)
    if (cfop && !/^[5-7]\d{3}$/.test(cfop)) return erros.push(`${onde}: CFOP de venda começa com 5, 6 ou 7.`)
    if (origem && !/^[0-8]$/.test(origem)) return erros.push(`${onde}: origem vai de 0 a 8.`)
    itens.push({ codigo: item.codigo, ncm, cest, csosn, cfop_venda: cfop, origem })
  })
  return { itens, erros }
}
