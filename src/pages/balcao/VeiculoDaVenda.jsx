/*
 * VeiculoDaVenda.jsx
 * ==================
 * Faixa com o veículo escolhido na venda (placa, modelo, versão) e o botão "Ver peças para este modelo".
 * Só aparece quando o veículo tem marca ou modelo.
 */
export default function VeiculoDaVenda({ veiculo, aoVerPecas }) {
  if (!veiculo || !(veiculo.modelo || veiculo.marca)) return null
  return (
    <div className="veiculo-venda">
      <span className="placa">{veiculo.placa}</span>
      <strong>{[veiculo.marca, veiculo.modelo].filter(Boolean).join(' ')}</strong>
      <span className="txt-sub">{[veiculo.versao, veiculo.ano, veiculo.combustivel].filter(Boolean).join(' · ')}</span>
      <button type="button" className="btn mini" onClick={aoVerPecas}>
        Ver peças para este modelo
      </button>
    </div>
  )
}
