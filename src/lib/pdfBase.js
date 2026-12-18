/*
 * pdfBase.js
 * ==========
 * O que os PDFs do sistema dividem (relatório financeiro e pedido de compra): cores e tx().
 * As fontes padrão do PDF só têm os caracteres latinos (acentos ok): tx() troca o resto
 * (ex.: o "−" do R$ negativo, espaços especiais, emojis) para o PDF não sair com símbolos estranhos.
 */
export const ESCURO = [31, 32, 35]
export const CINZA = [110, 110, 110]
export const VERDE = [22, 120, 60]
export const VERMELHO = [190, 40, 30]
export const FUNDO = [242, 241, 237]

const WIN =
  '\u20ac\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u017d\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u017e\u0178'
// tx = "texto para o PDF": troca caracteres que a fonte padrão do PDF não tem (sinal de menos e espaços especiais).
export const tx = (texto) =>
  String(texto ?? '')
    .replace(/[\u2212]/g, '-')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/[^\n\x20-\xff]/g, (c) => (WIN.includes(c) ? c : '?'))
