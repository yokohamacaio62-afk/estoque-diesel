/*
 * notaGarantia.js
 * ===============
 * A CONTA DA NOTA DE GARANTIA (os quadros do rodapé: base e valor do ICMS, total dos produtos,
 * total do IPI, frete, seguro, outras despesas, descontos e total da nota).
 *
 * Serve para conferir antes de emitir: quem calcula o valor oficial é o emissor da NF-e.
 *
 * Como conta:
 * - Cada peça: valor = quantidade × valor unitário. Total dos produtos = soma.
 * - Frete, seguro, outras despesas e descontos são divididos entre as peças pelo valor de cada uma
 *   (a última peça fica com a sobra dos centavos, para a soma bater).
 * - "Incluir despesas no ICMS/IPI" = Sim: frete + seguro + outras despesas entram na base do ICMS e do IPI.
 *   O desconto sempre diminui a base.
 * - "Destacar ICMS" = Não: base e valor do ICMS ficam zerados (a nota sai sem o ICMS destacado).
 * - IPI de cada peça = base × % IPI. ICMS de cada peça = base × % ICMS.
 * - Total da nota = produtos + IPI + frete + seguro + outras despesas − descontos.
 */

/** Quem paga o frete (campo "Frete por conta" da nota). */
export const FRETE_POR_CONTA = {
  emitente: 'Emitente (nós)',
  destinatario: 'Destinatário (fornecedor)',
  terceiros: 'Terceiros',
  sem_frete: 'Sem frete',
}

/** true → "Sim", false → "Não" (Destacar ICMS, Incluir despesas). */
export const simNao = (valor) => (valor ? 'Sim' : 'Não')

const centavos = (valor) => Math.round(valor * 100) / 100
const numero = (valor) => Number(valor) || 0

// divide um valor entre as peças, pelo peso (valor) de cada uma
function ratear(total, pesos) {
  const soma = pesos.reduce((s, p) => s + p, 0)
  if (!total || !soma) return pesos.map(() => 0)
  let usado = 0
  return pesos.map((peso, k) => {
    if (k === pesos.length - 1) return centavos(total - usado)
    const parte = centavos((total * peso) / soma)
    usado += parte
    return parte
  })
}

/**
 * itens: [{ quantidade, valor_unitario, icms_pct, ipi_pct }]
 * cabecalho: { destacar_icms, incluir_despesas, frete, seguro, outras_despesas, descontos }
 * Devolve { itens: [{ valor, base, ipi, icms }], produtos, baseIcms, icms, ipi, frete, seguro,
 *           outrasDespesas, descontos, totalNota }
 */
export function calcularNotaGarantia(itens = [], cabecalho = {}) {
  const frete = numero(cabecalho.frete)
  const seguro = numero(cabecalho.seguro)
  const outrasDespesas = numero(cabecalho.outras_despesas)
  const descontos = numero(cabecalho.descontos)

  const valores = itens.map((i) => centavos(numero(i.quantidade) * numero(i.valor_unitario)))
  const despesasPorPeca = ratear(centavos(frete + seguro + outrasDespesas), valores)
  const descontoPorPeca = ratear(descontos, valores)

  const contas = itens.map((item, k) => {
    const base = Math.max(
      0,
      centavos(valores[k] - descontoPorPeca[k] + (cabecalho.incluir_despesas ? despesasPorPeca[k] : 0)),
    )
    return {
      valor: valores[k],
      base,
      ipi: centavos((base * numero(item.ipi_pct)) / 100),
      icms: cabecalho.destacar_icms ? centavos((base * numero(item.icms_pct)) / 100) : 0,
    }
  })

  const somar = (campo) => centavos(contas.reduce((s, c) => s + c[campo], 0))
  const produtos = somar('valor')
  const ipi = somar('ipi')
  return {
    itens: contas,
    produtos,
    baseIcms: cabecalho.destacar_icms ? somar('base') : 0,
    icms: somar('icms'),
    ipi,
    frete,
    seguro,
    outrasDespesas,
    descontos,
    totalNota: centavos(produtos + ipi + frete + seguro + outrasDespesas - descontos),
  }
}
