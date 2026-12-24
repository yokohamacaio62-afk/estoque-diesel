/*
 * TabelaMesAMes.jsx
 * =================
 * Financeiro › "Mês a mês": vendas, custo das peças, despesas e lucro de cada um dos 12 meses
 * (o mais novo em cima; o mês escolhido fica destacado). Valores inteiros, sem centavos.
 */

// R$ sem centavos, com sinal de menos de verdade (−) no prejuízo
const inteiro = (v) => (v < 0 ? '−' : '') + 'R$ ' + Math.round(Math.abs(v)).toLocaleString('pt-BR')

export default function TabelaMesAMes({ meses }) {
  return (
    <div className="tabela-rolagem">
      <table className="tabela compacta">
        <thead>
          <tr>
            <th>Mês</th>
            <th className="num">Vendas</th>
            <th className="num">Custo peças</th>
            <th className="num">Despesas</th>
            <th className="num">Lucro</th>
          </tr>
        </thead>
        <tbody>
          {[...meses].reverse().map((resumoMes) => (
            <tr key={resumoMes.chave} className={resumoMes.atual ? 'linha-atual' : ''}>
              <td>{resumoMes.rotulo}</td>
              <td className="num">{inteiro(resumoMes.vendas)}</td>
              <td className="num">{inteiro(resumoMes.cmv)}</td>
              <td className="num">{inteiro(resumoMes.despesas)}</td>
              <td className={'num ' + (resumoMes.lucroLiquido < 0 ? 'txt-erro' : '')}>
                <b>{inteiro(resumoMes.lucroLiquido)}</b>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
