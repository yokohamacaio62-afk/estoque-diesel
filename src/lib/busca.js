/*
 * busca.js
 * ========
 * A BUSCA de peças: ignora acentos, maiúsculas, pontos, traços e espaços.
 * - normalizar("Óleo") → "oleo"
 * - soAlfanum("A 651.180-01") → "a65118001" (para comparar códigos)
 * - combinaBusca(produto, termo): a peça aparece se TODAS as palavras estão na descrição/códigos,
 *   ou se o termo (3+ letras/números) está dentro de um dos códigos.
 */

/** Tira acentos e deixa minúsculo, para a busca achar "oleo" em "Óleo". */
export const normalizar = (texto) =>
  String(texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

/** Só letras e números (minúsculos): "A 651 180 01 09" = "A6511800109". Usado para comparar códigos. */
export const soAlfanum = (texto) => normalizar(texto).replace(/[^a-z0-9]/g, '')

/** A peça combina com o que foi digitado na busca? (ver as regras no topo do arquivo) */
export function combinaBusca(produto, termo) {
  if (!termo) return true
  const termoNormalizado = normalizar(termo).trim()
  const termoSoCodigo = soAlfanum(termo)
  const textoDaPeca = normalizar(
    [
      produto.codigo,
      produto.codigo_original,
      produto.codigo_fabricante,
      produto.descricao,
      produto.marca,
      produto.categoria,
      produto.aplicacao,
      produto.localizacao,
    ].join(' '),
  )
  const palavras = termoNormalizado.split(/\s+/).filter(Boolean)
  if (palavras.every((palavra) => textoDaPeca.includes(palavra))) return true
  if (termoSoCodigo.length >= 3) {
    return [produto.codigo, produto.codigo_original, produto.codigo_fabricante, produto.ncm].some((codigo) =>
      soAlfanum(codigo).includes(termoSoCodigo),
    )
  }
  return false
}
