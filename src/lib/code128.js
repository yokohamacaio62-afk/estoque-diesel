/*
 * code128.js
 * ==========
 * Gerador de código de barras Code 128 (padrão B) em SVG, sem bibliotecas.
 * Usado nas etiquetas das peças. Conferido contra uma biblioteca de referência.
 * Não precisa mexer aqui — para mudar o visual da etiqueta, veja components/Etiquetas.jsx.
 */
// Gerador de código de barras Code 128 (conjunto B) em SVG — sem dependências.
// Leitores de código de barras comuns (USB) leem Code 128 e "digitam" o código + Enter.
const PADROES = (
  '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 ' +
  '221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 ' +
  '221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 ' +
  '212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 ' +
  '231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 ' +
  '231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 ' +
  '314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 ' +
  '112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 ' +
  '111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 ' +
  '214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 ' +
  '114131 311141 411131 211412 211214 211232'
).split(' ')
const PARADA = '2331112'
const INICIO_B = 104

// Deixa só caracteres que o Code 128-B aceita (ASCII 32–126), sem acentos.
export function limparCodigo(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\x20-\x7e]/g, '')
}

// Larguras das barras e espaços do código de barras (Code 128 B), já com início, conferência e fim.
export function larguras(texto) {
  const codigoLimpo = limparCodigo(texto)
  const valores = [...codigoLimpo].map((c) => c.charCodeAt(0) - 32)
  let soma = INICIO_B
  valores.forEach((v, i) => {
    soma += v * (i + 1)
  })
  const sequencia = [INICIO_B, ...valores, soma % 103]
  return sequencia.map((v) => PADROES[v]).join('') + PARADA
}

// Retorna o SVG (texto) do código de barras.
export function svgCode128(texto, { altura = 50, modulo = 2, margem = 10 } = {}) {
  const largurasBarras = larguras(texto)
  let x = margem
  let barras = ''
  for (let i = 0; i < largurasBarras.length; i++) {
    const largura = Number(largurasBarras[i]) * modulo
    if (i % 2 === 0) barras += `<rect x="${x}" y="0" width="${largura}" height="${altura}"/>`
    x += largura
  }
  const total = x + margem
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${altura}" width="${total}" height="${altura}" preserveAspectRatio="none" shape-rendering="crispEdges"><rect width="${total}" height="${altura}" fill="#fff"/><g fill="#000">${barras}</g></svg>`
}
