// Código de barras das etiquetas (lib/code128.js, Code 128 padrão B).
// Se algo aqui quebrar, a etiqueta sai impressa mas o leitor USB não consegue ler.
import { describe, it, expect } from 'vitest'
import { limparCodigo, svgCode128 } from '../lib/code128.js'

// Lê o SVG de volta: a largura de cada barra e de cada espaço, em "módulos" (1 módulo = `modulo` px)
function lerLarguras(svg, { modulo = 2, margem = 10 } = {}) {
  const barras = [...svg.matchAll(/<rect x="(\d+)" y="0" width="(\d+)"/g)].map((m) => [Number(m[1]), Number(m[2])])
  const larguras = []
  let x = margem
  for (const [inicio, largura] of barras) {
    if (inicio > x) larguras.push((inicio - x) / modulo) // espaço antes da barra
    larguras.push(largura / modulo)
    x = inicio + largura
  }
  return larguras.join('')
}
// Divide em símbolos de 6 larguras (o último, de parada, tem 7)
const simbolos = (larguras) => {
  const lista = []
  for (let i = 0; i + 7 < larguras.length; i += 6) lista.push(larguras.slice(i, i + 6))
  lista.push(larguras.slice(-7))
  return lista
}

describe('código de barras das etiquetas (Code 128 B)', () => {
  it('tira acento e caractere que o leitor não entende', () => {
    expect(limparCodigo('Peça-Ção 1')).toBe('Peca-Cao 1')
    expect(limparCodigo('FO-950\n')).toBe('FO-950')
    expect(limparCodigo(null)).toBe('')
  })

  it('começa com o início B, termina com a parada e cada símbolo tem 11 módulos', () => {
    const s = simbolos(lerLarguras(svgCode128('FO-950')))
    expect(s[0]).toBe('211214') // início do padrão B
    expect(s.at(-1)).toBe('2331112') // parada
    expect(s).toHaveLength(1 + 6 + 1 + 1) // início + 6 letras + conferência + parada
    for (const simbolo of s.slice(0, -1)) expect([...simbolo].reduce((a, b) => a + Number(b), 0)).toBe(11)
  })

  it('usa a tabela oficial: espaço = 212222, "A" = 111323', () => {
    expect(simbolos(lerLarguras(svgCode128(' ')))[1]).toBe('212222')
    expect(simbolos(lerLarguras(svgCode128('A')))[1]).toBe('111323')
  })

  it('o dígito de conferência é (104 + soma de valor × posição) mod 103', () => {
    const texto = 'TC-311'
    const valores = [...texto].map((c) => c.charCodeAt(0) - 32)
    const conferencia = (104 + valores.reduce((soma, v, i) => soma + v * (i + 1), 0)) % 103
    // o símbolo de um valor é o mesmo que aparece para a letra de código (valor + 32)
    const esperado = simbolos(lerLarguras(svgCode128(String.fromCharCode(conferencia + 32))))[1]
    expect(simbolos(lerLarguras(svgCode128(texto))).at(-2)).toBe(esperado)
  })

  it('a largura do desenho bate com a quantidade de módulos', () => {
    const svg = svgCode128('VE-500', { modulo: 2, margem: 10 })
    const modulos = 11 * (1 + 6 + 1) + 13 // início + letras + conferência + parada (13)
    expect(svg).toContain(`width="${modulos * 2 + 20}"`)
  })
})
