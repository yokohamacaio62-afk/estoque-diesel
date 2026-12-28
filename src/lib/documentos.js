/*
 * documentos.js
 * =============
 * DOCUMENTOS, ENDEREÇO e CONTATO: limpar o que foi digitado, mostrar formatado, conferir e buscar.
 * - Placa (antiga ABC1234 ou Mercosul ABC1D23), chassi e NCM (classificação fiscal)
 * - CEP: busca rua, bairro, cidade e estado (ViaCEP, grátis e sem chave)
 * - CNPJ: confere os dígitos e busca o cadastro na Receita (BrasilAPI, grátis e sem chave)
 * - enderecoCliente: endereço em uma linha · linkWhatsApp: link wa.me com a mensagem pronta
 */

// ---------------------------------------------------------------- placa, chassi e NCM

/** Placa só com letras e números, em maiúsculas: "abc-1d23" → "ABC1D23". */
export const limparPlaca = (placa) =>
  String(placa || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')

/** A placa está completa? Aceita a antiga (ABC1234) e a Mercosul (ABC1D23). */
export const placaValida = (placa) => /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(limparPlaca(placa))

/** Placa antiga ganha o traço (ABC-1234); a Mercosul fica como está (ABC1D23). */
export const formatarPlaca = (placa) => {
  const placaLimpa = limparPlaca(placa)
  return /^[A-Z]{3}[0-9]{4}$/.test(placaLimpa) ? `${placaLimpa.slice(0, 3)}-${placaLimpa.slice(3)}` : placaLimpa
}

/** Chassi em maiúsculas, sem espaços, até 17 caracteres. */
export const limparChassi = (chassi) =>
  String(chassi || '')
    .toUpperCase()
    .replace(/\s/g, '')
    .slice(0, 17)

/** NCM: guarda só os 8 números. */
export const limparNCM = (ncm) =>
  String(ncm || '')
    .replace(/\D/g, '')
    .slice(0, 8)

/** NCM formatado enquanto digita: "87083090" → "8708.30.90". */
export const formatarNCM = (ncm) => {
  const digitos = limparNCM(ncm)
  if (digitos.length <= 4) return digitos
  if (digitos.length <= 6) return `${digitos.slice(0, 4)}.${digitos.slice(4)}`
  return `${digitos.slice(0, 4)}.${digitos.slice(4, 6)}.${digitos.slice(6)}`
}

/** CFOP: guarda só os 4 números. */
export const limparCFOP = (cfop) =>
  String(cfop || '')
    .replace(/\D/g, '')
    .slice(0, 4)

/** CFOP formatado: "5102" → "5.102". */
export const formatarCFOP = (cfop) => {
  const digitos = limparCFOP(cfop)
  return digitos.length > 1 ? `${digitos[0]}.${digitos.slice(1)}` : digitos
}

/** CST / CSOSN: só números, até 3 (ex.: 000, 060, 102). */
export const limparCST = (cst) =>
  String(cst || '')
    .replace(/\D/g, '')
    .slice(0, 3)

// ---------------------------------------------------------------- CEP e endereço

/** CEP: guarda só os 8 números. */
export const limparCEP = (cep) =>
  String(cep || '')
    .replace(/\D/g, '')
    .slice(0, 8)

/** CEP formatado enquanto digita: "08140000" → "08140-000". */
export const formatarCEP = (cep) => {
  const digitos = limparCEP(cep)
  return digitos.length > 5 ? `${digitos.slice(0, 5)}-${digitos.slice(5)}` : digitos
}

/**
 * Busca rua, bairro, cidade, estado e o código do município no IBGE (7 números, usado na nota fiscal)
 * pelo CEP (ViaCEP).
 * Devolve null se o CEP não existir ou se não houver internet.
 */
export async function buscarCEP(cep) {
  const digitos = limparCEP(cep)
  if (digitos.length !== 8) return null
  try {
    const resposta = await fetch(`https://viacep.com.br/ws/${digitos}/json/`)
    if (!resposta.ok) return null
    const endereco = await resposta.json()
    if (endereco.erro) return null
    return {
      logradouro: endereco.logradouro || '',
      bairro: endereco.bairro || '',
      cidade: endereco.localidade || '',
      uf: endereco.uf || '',
      ibge: /^\d{7}$/.test(String(endereco.ibge || '')) ? String(endereco.ibge) : '',
    }
  } catch {
    return null
  }
}

/** Endereço em uma linha: "Rua X, 123 — Sala 2 — Bairro, Cidade - UF, CEP 00000-000" (cliente ou fornecedor). */
export function enderecoCliente(cadastro) {
  if (!cadastro) return ''
  const rua = [cadastro.logradouro, cadastro.numero].filter(Boolean).join(', ')
  const cidadeUF = [cadastro.cidade, cadastro.uf].filter(Boolean).join(' - ')
  const partes = [rua, cadastro.complemento, [cadastro.bairro, cidadeUF].filter(Boolean).join(', ')].filter(Boolean)
  const cep = cadastro.cep ? `CEP ${formatarCEP(cadastro.cep)}` : ''
  return [partes.join(' — '), cep].filter(Boolean).join(', ')
}

// ---------------------------------------------------------------- CNPJ

/** CNPJ: guarda só os 14 números. */
export const limparCNPJ = (cnpj) =>
  String(cnpj || '')
    .replace(/\D/g, '')
    .slice(0, 14)

/** CNPJ formatado enquanto digita: "11222333000181" → "11.222.333/0001-81". */
export const formatarCNPJ = (cnpj) => {
  const digitos = limparCNPJ(cnpj)
  if (digitos.length <= 2) return digitos
  if (digitos.length <= 5) return `${digitos.slice(0, 2)}.${digitos.slice(2)}`
  if (digitos.length <= 8) return `${digitos.slice(0, 2)}.${digitos.slice(2, 5)}.${digitos.slice(5)}`
  if (digitos.length <= 12)
    return `${digitos.slice(0, 2)}.${digitos.slice(2, 5)}.${digitos.slice(5, 8)}/${digitos.slice(8)}`
  return `${digitos.slice(0, 2)}.${digitos.slice(2, 5)}.${digitos.slice(5, 8)}/${digitos.slice(8, 12)}-${digitos.slice(12)}`
}

/** Confere os 2 dígitos verificadores do CNPJ (e recusa números repetidos, como 11111111111111). */
export function cnpjValido(cnpj) {
  const digitos = limparCNPJ(cnpj)
  if (digitos.length !== 14 || /^(\d)\1+$/.test(digitos)) return false
  const digitoVerificador = (quantosDigitos) => {
    const pesos = quantosDigitos === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    const resto = pesos.reduce((soma, peso, posicao) => soma + Number(digitos[posicao]) * peso, 0) % 11
    return resto < 2 ? 0 : 11 - resto
  }
  return digitoVerificador(12) === Number(digitos[12]) && digitoVerificador(13) === Number(digitos[13])
}

/** Confere os 2 dígitos verificadores do CPF (e recusa números repetidos, como 11111111111). */
export function cpfValido(cpf) {
  const digitos = String(cpf || '').replace(/\D/g, '')
  if (digitos.length !== 11 || /^(\d)\1+$/.test(digitos)) return false
  const digitoVerificador = (quantosDigitos) => {
    const soma = [...digitos.slice(0, quantosDigitos)].reduce(
      (total, digito, posicao) => total + Number(digito) * (quantosDigitos + 1 - posicao),
      0,
    )
    const resto = (soma * 10) % 11
    return resto === 10 ? 0 : resto
  }
  return digitoVerificador(9) === Number(digitos[9]) && digitoVerificador(10) === Number(digitos[10])
}

// "1130000000" → "(11) 3000-0000"
const formatarTelefone = (telefone) => {
  const digitos = String(telefone || '').replace(/\D/g, '')
  if (digitos.length < 10) return digitos
  return `(${digitos.slice(0, 2)}) ${digitos.slice(2, digitos.length - 4)}-${digitos.slice(-4)}`
}

// "SAO PAULO" → "Sao Paulo" (quando não dá para pegar o nome certo, com acento, pelo CEP)
const capitalizar = (texto) =>
  String(texto || '')
    .toLowerCase()
    .replace(/(^|[\s-])(\p{L})/gu, (_trecho, antes, letra) => antes + letra.toUpperCase())
    .replace(/\b(Da|De|Do|Das|Dos|E)\b/g, (palavra) => palavra.toLowerCase())

/**
 * Junta o cadastro da Receita (resultado de buscarCNPJ) com o formulário (cliente ou fornecedor):
 * telefone e e-mail só se estiverem vazios; o endereço vem inteiro da Receita.
 */
export const contatoEEnderecoDaEmpresa = (atual, empresa) => ({
  telefone: atual.telefone?.trim() ? atual.telefone : empresa.telefone,
  email: atual.email?.trim() ? atual.email : empresa.email,
  cep: empresa.cep || atual.cep,
  logradouro: empresa.logradouro || atual.logradouro,
  numero: empresa.numero || atual.numero,
  complemento: empresa.complemento || atual.complemento,
  bairro: empresa.bairro || atual.bairro,
  cidade: empresa.cidade || atual.cidade,
  uf: empresa.uf || atual.uf,
  codigo_municipio: empresa.codigo_municipio || (empresa.cidade ? '' : atual.codigo_municipio || ''),
})

/**
 * Busca o cadastro da empresa pelo CNPJ (BrasilAPI: dados públicos da Receita Federal).
 * Rua, bairro e cidade vêm do CEP (ViaCEP), que tem acentos; se o CEP falhar, usa o da Receita.
 * Devolve null se o CNPJ for inválido ou não existir; lança erro se o serviço não responder.
 */
export async function buscarCNPJ(cnpj) {
  const digitos = limparCNPJ(cnpj)
  if (!cnpjValido(digitos)) return null
  const resposta = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${digitos}`)
  if (resposta.status === 404 || resposta.status === 400) return null
  if (!resposta.ok) throw new Error('O serviço de consulta de CNPJ não respondeu. Tente de novo em instantes.')
  const receita = await resposta.json()

  const cep = limparCEP(receita.cep)
  const enderecoPeloCEP = cep.length === 8 ? await buscarCEP(cep) : null
  // a Receita manda o tipo ("RUA") separado do nome da rua; junta se o nome ainda não começa com ele
  const tipoDaRua = String(receita.descricao_tipo_de_logradouro || '')
  const ruaJaTemTipo = String(receita.logradouro || '')
    .toUpperCase()
    .startsWith(tipoDaRua.toUpperCase())
  const prefixoDaRua = tipoDaRua && !ruaJaTemTipo ? tipoDaRua + ' ' : ''

  return {
    razao_social: receita.razao_social || '',
    nome_fantasia: receita.nome_fantasia || '',
    telefone: formatarTelefone(receita.ddd_telefone_1),
    email: String(receita.email || '').toLowerCase(),
    cep: cep ? formatarCEP(cep) : '',
    logradouro: enderecoPeloCEP?.logradouro || capitalizar(prefixoDaRua + (receita.logradouro || '')),
    numero: receita.numero || '',
    complemento: capitalizar(receita.complemento || ''),
    bairro: enderecoPeloCEP?.bairro || capitalizar(receita.bairro || ''),
    cidade: enderecoPeloCEP?.cidade || capitalizar(receita.municipio || ''),
    uf: enderecoPeloCEP?.uf || receita.uf || '',
    codigo_municipio:
      enderecoPeloCEP?.ibge ||
      (/^\d{7}$/.test(String(receita.codigo_municipio_ibge || '')) ? String(receita.codigo_municipio_ibge) : ''),
    situacao: receita.descricao_situacao_cadastral || '',
  }
}

// ---------------------------------------------------------------- contato

/**
 * Link do WhatsApp com o número (DDD + número; põe o 55 do Brasil se faltar) e a mensagem pronta.
 * Devolve null se não houver número.
 */
export const linkWhatsApp = (numero, mensagem = '') => {
  let digitos = String(numero || '').replace(/\D/g, '')
  if (!digitos) return null
  if (digitos.length <= 11) digitos = '55' + digitos
  return `https://wa.me/${digitos}${mensagem ? '?text=' + encodeURIComponent(mensagem) : ''}`
}
