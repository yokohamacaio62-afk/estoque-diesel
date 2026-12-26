/*
 * QuadroNota.jsx
 * ==============
 * Os quadros do rodapé da nota de garantia (como no emissor): base e valor do ICMS, total dos
 * produtos, IPI, frete, seguro, outras despesas, descontos e TOTAL DA NOTA.
 * Recebe o resultado de calcularNotaGarantia() (lib/notaGarantia.js).
 */
import { moeda } from '../../lib/formatos.js'

export default function QuadroNota({ nota }) {
  const quadros = [
    ['Base ICMS', nota.baseIcms],
    ['Valor ICMS', nota.icms],
    ['Total produtos', nota.produtos],
    ['Total IPI', nota.ipi],
    ['Frete', nota.frete],
    ['Seguro', nota.seguro],
    ['Outras despesas', nota.outrasDespesas],
    ['Descontos', nota.descontos],
  ]
  return (
    <div className="quadro-nota">
      {quadros.map(([rotulo, valor]) => (
        <div key={rotulo}>
          <small>{rotulo}</small>
          <b>{moeda(valor)}</b>
        </div>
      ))}
      <div className="total">
        <small>Total da nota</small>
        <b>{moeda(nota.totalNota)}</b>
      </div>
    </div>
  )
}
