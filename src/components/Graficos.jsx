/*
 * Graficos.jsx
 * ============
 * Gráficos feitos à mão em SVG (sem biblioteca), usados no Financeiro.
 * - COR: cores dos gráficos (testadas para daltonismo e contraste). Mude aqui se quiser.
 * - BarrasAgrupadas: barras lado a lado por mês (ex.: vendas × gastos), com dica ao passar o mouse.
 * - BarrasComSinal: barras para cima (lucro) e para baixo (prejuízo).
 * - BarrasHorizontais: ranking com valor e % (ex.: despesas por categoria).
 */
import { useState } from 'react'
import { moeda } from '../lib/formatos.js'

// Cores validadas (daltonismo / contraste) — ver skill de visualização
export const COR = {
  vendas: '#257de0', // azul
  gastos: '#f47230', // laranja
  positivo: '#257de0', // lucro (polo azul)
  negativo: '#ec4647', // prejuízo (polo vermelho)
  grade: '#ece8e1',
  eixo: '#8a867e',
  texto: '#1d1f23',
}

const curto = (valor) => {
  const absoluto = Math.abs(valor)
  const sinal = valor < 0 ? '−' : ''
  if (absoluto >= 1e6) return `${sinal}R$ ${(absoluto / 1e6).toFixed(1).replace('.', ',')} mi`
  if (absoluto >= 1e3) return `${sinal}R$ ${(absoluto / 1e3).toFixed(absoluto >= 1e4 ? 0 : 1).replace('.', ',')} mil`
  return `${sinal}R$ ${absoluto.toFixed(0)}`
}

function escalaBonita(max) {
  if (max <= 0) return { topo: 1000, passo: 250 } // tudo zerado: escala padrão (antes repetia R$ 0 / R$ 1)
  if (max < 100) return { topo: 100, passo: 25 } // valores pequenos: sem marcas quebradas tipo R$ 0,25
  const bruto = max / 4
  const ordemDeGrandeza = 10 ** Math.floor(Math.log10(bruto))
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * ordemDeGrandeza).find((p) => p >= bruto)
  return { topo: passo * Math.ceil(max / passo), passo }
}

// Barras agrupadas (até 2 séries) por mês, eixo único em R$, com dica ao passar o mouse.
export function BarrasAgrupadas({ dados, series, altura = 240 }) {
  const [foco, setFoco] = useState(null)
  const largura = 720,
    margemEsq = 62,
    margemDir = 8,
    margemTopo = 10,
    margemBase = 26
  const alturaUtil = altura - margemTopo - margemBase
  const max = Math.max(0, ...dados.flatMap((d) => series.map((s) => d[s.chave])))
  const { topo, passo } = escalaBonita(max)
  const posicaoY = (v) => margemTopo + alturaUtil - (v / topo) * alturaUtil
  const larguraGrupo = (largura - margemEsq - margemDir) / dados.length
  const barra = Math.min(22, (larguraGrupo - 10) / series.length - 2)
  const ticks = []
  for (let valor = 0; valor <= topo + 1e-6; valor += passo) ticks.push(valor)

  return (
    <div className="grafico">
      <div className="legenda-graf">
        {series.map((s) => (
          <span key={s.chave}>
            <i style={{ background: s.cor }} />
            {s.nome}
          </span>
        ))}
      </div>
      <svg
        viewBox={`0 0 ${largura} ${altura}`}
        role="img"
        aria-label={series.map((s) => s.nome).join(' e ') + ' por mês'}
      >
        {ticks.map((linhaGuia) => (
          <g key={linhaGuia}>
            <line
              x1={margemEsq}
              x2={largura - margemDir}
              y1={posicaoY(linhaGuia)}
              y2={posicaoY(linhaGuia)}
              stroke={COR.grade}
            />
            <text x={margemEsq - 8} y={posicaoY(linhaGuia) + 4} textAnchor="end" className="eixo-txt">
              {curto(linhaGuia)}
            </text>
          </g>
        ))}
        {dados.map((registro, i) => {
          const x0 = margemEsq + i * larguraGrupo + (larguraGrupo - (barra + 2) * series.length) / 2
          return (
            <g key={registro.chave} onMouseEnter={() => setFoco(i)} onMouseLeave={() => setFoco(null)}>
              <rect
                x={margemEsq + i * larguraGrupo}
                y={margemTopo}
                width={larguraGrupo}
                height={alturaUtil}
                fill={foco === i ? '#f6f3ee' : 'transparent'}
              />
              {series.map((serie, indiceSerie) => {
                const valor = registro[serie.chave]
                const alturaBarra = Math.max(0, margemTopo + alturaUtil - posicaoY(valor))
                return (
                  <path
                    key={serie.chave}
                    d={barraArredondada(x0 + indiceSerie * (barra + 2), posicaoY(valor), barra, alturaBarra)}
                    fill={serie.cor}
                  />
                )
              })}
              <text
                x={margemEsq + i * larguraGrupo + larguraGrupo / 2}
                y={altura - 8}
                textAnchor="middle"
                className={'eixo-txt' + (registro.atual ? ' atual' : '')}
              >
                {registro.rotulo}
              </text>
            </g>
          )
        })}
        <line
          x1={margemEsq}
          x2={largura - margemDir}
          y1={margemTopo + alturaUtil}
          y2={margemTopo + alturaUtil}
          stroke={COR.eixo}
        />
      </svg>
      {foco !== null && (
        <div className="dica-graf" style={{ left: `${((margemEsq + (foco + 0.5) * larguraGrupo) / largura) * 100}%` }}>
          <b>{dados[foco].rotuloLongo}</b>
          {series.map((s) => (
            <span key={s.chave}>
              <i style={{ background: s.cor }} />
              {s.nome}: {moeda(dados[foco][s.chave])}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

// Barras com sinal (lucro × prejuízo), linha do zero no meio.
export function BarrasComSinal({ dados, chave, nome, altura = 200 }) {
  const [foco, setFoco] = useState(null)
  const largura = 720,
    margemEsq = 62,
    margemDir = 8,
    margemTopo = 10,
    margemBase = 26
  const alturaUtil = altura - margemTopo - margemBase
  const maxAbs = Math.max(0, ...dados.map((d) => Math.abs(d[chave])))
  const temNeg = dados.some((d) => d[chave] < 0)
  const temPos = dados.some((d) => d[chave] > 0) || !temNeg
  const { topo } = escalaBonita(maxAbs)
  const minimo = temNeg ? -topo : 0
  const maximo = temPos ? topo : 0
  const posicaoY = (v) => margemTopo + ((maximo - v) / (maximo - minimo)) * alturaUtil
  const larguraGrupo = (largura - margemEsq - margemDir) / dados.length
  const barra = Math.min(28, larguraGrupo - 12)
  const ticks =
    temNeg && temPos
      ? [minimo, minimo / 2, 0, maximo / 2, maximo]
      : temNeg
        ? [minimo, minimo / 2, 0]
        : [0, maximo / 4, maximo / 2, (maximo * 3) / 4, maximo]

  return (
    <div className="grafico">
      <div className="legenda-graf">
        <span>
          <i style={{ background: COR.positivo }} />
          {nome} (lucro)
        </span>
        <span>
          <i style={{ background: COR.negativo }} />
          prejuízo
        </span>
      </div>
      <svg viewBox={`0 0 ${largura} ${altura}`} role="img" aria-label={nome + ' por mês'}>
        {ticks.map((linhaGuia) => (
          <g key={linhaGuia}>
            <line
              x1={margemEsq}
              x2={largura - margemDir}
              y1={posicaoY(linhaGuia)}
              y2={posicaoY(linhaGuia)}
              stroke={linhaGuia === 0 ? COR.eixo : COR.grade}
            />
            <text x={margemEsq - 8} y={posicaoY(linhaGuia) + 4} textAnchor="end" className="eixo-txt">
              {curto(linhaGuia)}
            </text>
          </g>
        ))}
        {dados.map((registro, i) => {
          const valor = registro[chave]
          const x = margemEsq + i * larguraGrupo + (larguraGrupo - barra) / 2
          const y0 = posicaoY(0),
            y1 = posicaoY(valor)
          return (
            <g key={registro.chave} onMouseEnter={() => setFoco(i)} onMouseLeave={() => setFoco(null)}>
              <rect
                x={margemEsq + i * larguraGrupo}
                y={margemTopo}
                width={larguraGrupo}
                height={alturaUtil}
                fill={foco === i ? '#f6f3ee' : 'transparent'}
              />
              {valor !== 0 && (
                <path
                  d={valor > 0 ? barraArredondada(x, y1, barra, y0 - y1) : barraArredondadaBaixo(x, y0, barra, y1 - y0)}
                  fill={valor >= 0 ? COR.positivo : COR.negativo}
                />
              )}
              <text
                x={margemEsq + i * larguraGrupo + larguraGrupo / 2}
                y={altura - 8}
                textAnchor="middle"
                className={'eixo-txt' + (registro.atual ? ' atual' : '')}
              >
                {registro.rotulo}
              </text>
            </g>
          )
        })}
      </svg>
      {foco !== null && (
        <div className="dica-graf" style={{ left: `${((margemEsq + (foco + 0.5) * larguraGrupo) / largura) * 100}%` }}>
          <b>{dados[foco].rotuloLongo}</b>
          <span>
            {dados[foco][chave] >= 0 ? 'Lucro' : 'Prejuízo'}: {moeda(Math.abs(dados[foco][chave]))}
          </span>
        </div>
      )}
    </div>
  )
}

// Barras horizontais com rótulo e valor (ex.: despesas por categoria)
export function BarrasHorizontais({ itens, cor = COR.gastos, total }) {
  const max = Math.max(1, ...itens.map((i) => i.valor))
  if (!itens.length) return <p className="vazio">Nenhuma despesa lançada neste mês.</p>
  return (
    <div className="barras-h">
      {itens.map((i) => (
        <div key={i.nome} className="barra-h" title={`${i.nome}: ${moeda(i.valor)}`}>
          <span className="barra-h-nome">{i.nome}</span>
          <div className="barra-h-trilho">
            <div style={{ width: `${(i.valor / max) * 100}%`, background: cor }} />
          </div>
          <span className="barra-h-valor">
            {moeda(i.valor)}
            {total ? <small> {((i.valor / total) * 100).toFixed(0)}%</small> : null}
          </span>
        </div>
      ))}
    </div>
  )
}

// barra com cantos de cima arredondados (4px), apoiada na base
function barraArredondada(x, y, largura, altura) {
  if (altura <= 0) return ''
  const raio = Math.min(4, largura / 2, altura)
  return `M${x},${y + altura} V${y + raio} Q${x},${y} ${x + raio},${y} H${x + largura - raio} Q${x + largura},${y} ${x + largura},${y + raio} V${y + altura} Z`
}
function barraArredondadaBaixo(x, y, largura, altura) {
  if (altura <= 0) return ''
  const raio = Math.min(4, largura / 2, altura)
  return `M${x},${y} V${y + altura - raio} Q${x},${y + altura} ${x + raio},${y + altura} H${x + largura - raio} Q${x + largura},${y + altura} ${x + largura},${y + altura - raio} V${y} Z`
}
