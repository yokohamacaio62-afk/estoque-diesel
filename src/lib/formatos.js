/*
 * formatos.js
 * ===========
 * Como MOSTRAR e LER valores no padrão brasileiro.
 * - moeda(1234.5) → "R$ 1.234,50"      - qtd(2.5) → "2,5"        - pct(0.253) → "25,3%"
 * - lerNumero("1.234,56") → 1234.56    - plural(2, 'peça', 'peças') → "2 peças"
 * - textoOuNulo("  ") → null (campo vazio do formulário vira "sem valor" no banco)
 */
const formatoReais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const formatoQuantidade = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })

/** Valor em reais: 1234.5 → "R$ 1.234,50" (vazio ou inválido vira R$ 0,00). */
export const moeda = (valor) => formatoReais.format(Number(valor || 0))

/** Quantidade com até 2 casas: 2.5 → "2,5". */
export const qtd = (valor) => formatoQuantidade.format(Number(valor || 0))

/**
 * Lê um número digitado: aceita "1.234,56", "1234,56", "1234.56" e "R$ 10,00".
 * Vazio vira 0; texto que não é número vira NaN (para a tela avisar).
 */
export function lerNumero(digitado) {
  if (digitado === null || digitado === undefined) return 0
  if (typeof digitado === 'number') return digitado // já é número (não passa pela leitura de texto)
  let texto = String(digitado)
    .trim()
    .replace(/[R$\s]/g, '')
  if (!texto) return 0
  if (texto.includes(',')) texto = texto.replace(/\./g, '').replace(',', '.')
  // "1.500" ou "12.345.678" sem vírgula: os pontos separam milhar (R$ 1.500 = mil e quinhentos)
  else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(texto)) texto = texto.replace(/\./g, '')
  const numero = Number(texto)
  return Number.isFinite(numero) ? numero : NaN
}

/** Número guardado → texto para o campo da tela: 3.25 → "3,25"; vazio/nulo → "". */
export const numeroNaTela = (valor) =>
  valor === null || valor === undefined || valor === '' ? '' : String(valor).replace('.', ',')

/**
 * Lê uma porcentagem digitada ("18", "3,25", "5%"). Vazio → null (não informado);
 * fora de 0 a 100 ou não é número → NaN (para a tela avisar).
 */
export function lerPorcentagem(digitado) {
  const texto = String(digitado ?? '')
    .replace('%', '')
    .trim()
  if (!texto) return null
  const valor = lerNumero(texto)
  return valor >= 0 && valor <= 100 ? valor : NaN
}

/** Lê um valor em R$ digitado (como lerNumero) e arredonda para centavos: "10,555" → 10.56. */
export const lerDinheiro = (digitado) => Math.round(lerNumero(digitado) * 100) / 100

/**
 * Porcentagem: 0,253 → "25,3%". Valor inválido (divisão por zero) mostra `vazio`.
 * No PDF use pct(valor, '-'): a fonte do PDF não tem o traço "—".
 */
export const pct = (fracao, vazio = '—') =>
  Number.isFinite(fracao) ? (fracao * 100).toFixed(1).replace('.', ',') + '%' : vazio

/** "1 peça" / "3 peças": escolhe a palavra certa pela quantidade. */
/** Alíquota guardada em % (18 → "18%", 3.25 → "3,25%"); vazio → "—". */
export const aliquota = (valor, vazio = '—') =>
  valor === null || valor === undefined || valor === '' ? vazio : `${String(Number(valor)).replace('.', ',')}%`

export const plural = (quantidade, umItem, variosItens) => `${quantidade} ${quantidade === 1 ? umItem : variosItens}`

/** Campo de formulário: texto vazio (ou só espaços) vira null, para gravar "sem valor" no banco. */
export const textoOuNulo = (valor) => (String(valor ?? '').trim() === '' ? null : String(valor).trim())
