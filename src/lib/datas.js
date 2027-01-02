/*
 * datas.js
 * ========
 * DATAS no fuso do computador da loja. No banco, a data pura fica como texto "AAAA-MM-DD" (ISO).
 * - hojeISO() → "2026-12-18"           - somarDias("2026-12-18", 7) → "2026-12-25"
 * - dataCurta("2026-12-18") → "18/12/2026"   - diaMes(...) → "18/12"   - quando(data e hora) → "18/12/2026 14:30"
 * - diasAtrasISO / periodoISO / diasEntre: filtros de período e dias de atraso
 */
const formatoDataHora = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

// Converte a data/hora local para "AAAA-MM-DD" (sem pular de dia por causa do fuso)
function isoLocal(data) {
  data.setMinutes(data.getMinutes() - data.getTimezoneOffset())
  return data.toISOString().slice(0, 10)
}

/** Data e hora no padrão brasileiro: "18/12/2026 14:30" (vazio se não tiver data). */
export const quando = (dataHora) => (dataHora ? formatoDataHora.format(new Date(dataHora)) : '')

/** Hoje, como "AAAA-MM-DD". */
export const hojeISO = () => isoLocal(new Date())

/** Data de N dias atrás, como "AAAA-MM-DD". */
export const diasAtrasISO = (dias) => isoLocal(new Date(Date.now() - dias * 864e5))

/**
 * Período para filtrar data/hora no banco: [início, fim) em ISO completo, a partir de datas locais "AAAA-MM-DD".
 * O fim é o dia seguinte a `ate`, à meia-noite (assim o dia `ate` entra inteiro).
 */
export const periodoISO = (de, ate) => {
  const inicio = new Date(de + 'T00:00:00')
  const fim = new Date(ate + 'T00:00:00')
  fim.setDate(fim.getDate() + 1)
  return [inicio.toISOString(), fim.toISOString()]
}

/** Soma (ou subtrai, com número negativo) dias a uma data "AAAA-MM-DD". */
export const somarDias = (iso, dias) => {
  const [ano, mes, dia] = String(iso).split('-').map(Number)
  const resultado = new Date(Date.UTC(ano, mes - 1, dia + Number(dias || 0)))
  return resultado.toISOString().slice(0, 10)
}

/** "2026-12-18" → "18/12/2026" (vazio se não tiver data). */
export const dataCurta = (iso) => {
  if (!iso) return ''
  const texto = String(iso)
  // data com hora (timestamp do banco, que vem em UTC): usa o dia no horário do computador.
  // Sem isso, uma venda das 22h de 01/01 aparecia como 02/01.
  if (texto.length > 10) {
    const data = new Date(texto)
    if (!Number.isNaN(data.getTime()))
      return [data.getDate(), data.getMonth() + 1, data.getFullYear()].map((n) => String(n).padStart(2, '0')).join('/')
  }
  return texto.slice(0, 10).split('-').reverse().join('/')
}

/** "2026-12-18" → "18/12" (vazio se não tiver data). */
export const diaMes = (iso) => (iso ? String(iso).slice(5, 10).split('-').reverse().join('/') : '')

/** Quantos dias de uma data até outra ("AAAA-MM-DD"); negativo se `ateISO` vem antes. */
export const diasEntre = (deISO, ateISO) =>
  Math.round((Date.parse(ateISO + 'T00:00:00Z') - Date.parse(deISO + 'T00:00:00Z')) / 86400000)
