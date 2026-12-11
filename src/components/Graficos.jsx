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
import { moeda } from '../lib/util.js'

// Cores validadas (daltonismo / contraste) — ver skill de visualização
export const COR = {
  vendas: '#257de0',     // azul
  gastos: '#f47230',     // laranja
  positivo: '#257de0',   // lucro (polo azul)
  negativo: '#ec4647',   // prejuízo (polo vermelho)
  grade: '#ece8e1',
  eixo: '#8a867e',
  texto: '#1d1f23',
}

const curto = (v) => {
  const a = Math.abs(v)
  const s = v < 0 ? '−' : ''
  if (a >= 1e6) return `${s}R$ ${(a / 1e6).toFixed(1).replace('.', ',')} mi`
  if (a >= 1e3) return `${s}R$ ${(a / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace('.', ',')} mil`
  return `${s}R$ ${a.toFixed(0)}`
}

function escalaBonita(max) {
  if (max <= 0) return { topo: 1000, passo: 250 } // tudo zerado: escala padrão (antes repetia R$ 0 / R$ 1)
  if (max < 100) return { topo: 100, passo: 25 }    // valores pequenos: sem marcas quebradas tipo R$ 0,25
  const bruto = max / 4
  const mag = 10 ** Math.floor(Math.log10(bruto))
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= bruto)
  return { topo: passo * Math.ceil(max / passo), passo }
}

// Barras agrupadas (até 2 séries) por mês, eixo único em R$, com dica ao passar o mouse.
export function BarrasAgrupadas({ dados, series, altura = 240 }) {
  const [foco, setFoco] = useState(null)
  const L = 720, ML = 62, MR = 8, MT = 10, MB = 26
  const H = altura - MT - MB
  const max = Math.max(0, ...dados.flatMap((d) => series.map((s) => d[s.chave])))
  const { topo, passo } = escalaBonita(max)
  const y = (v) => MT + H - (v / topo) * H
  const larguraGrupo = (L - ML - MR) / dados.length
  const barra = Math.min(22, (larguraGrupo - 10) / series.length - 2)
  const ticks = []
  for (let v = 0; v <= topo + 1e-6; v += passo) ticks.push(v)

  return (
    <div className="grafico">
      <div className="legenda-graf">
        {series.map((s) => <span key={s.chave}><i style={{ background: s.cor }} />{s.nome}</span>)}
      </div>
      <svg viewBox={`0 0 ${L} ${altura}`} role="img" aria-label={series.map((s) => s.nome).join(' e ') + ' por mês'}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={ML} x2={L - MR} y1={y(t)} y2={y(t)} stroke={COR.grade} />
            <text x={ML - 8} y={y(t) + 4} textAnchor="end" className="eixo-txt">{curto(t)}</text>
          </g>
        ))}
        {dados.map((d, i) => {
          const x0 = ML + i * larguraGrupo + (larguraGrupo - (barra + 2) * series.length) / 2
          return (
            <g key={d.chave} onMouseEnter={() => setFoco(i)} onMouseLeave={() => setFoco(null)}>
              <rect x={ML + i * larguraGrupo} y={MT} width={larguraGrupo} height={H} fill={foco === i ? '#f6f3ee' : 'transparent'} />
              {series.map((s, k) => {
                const v = d[s.chave]
                const h = Math.max(0, MT + H - y(v))
                return <path key={s.chave} d={barraArredondada(x0 + k * (barra + 2), y(v), barra, h)} fill={s.cor} />
              })}
              <text x={ML + i * larguraGrupo + larguraGrupo / 2} y={altura - 8} textAnchor="middle" className={'eixo-txt' + (d.atual ? ' atual' : '')}>{d.rotulo}</text>
            </g>
          )
        })}
        <line x1={ML} x2={L - MR} y1={MT + H} y2={MT + H} stroke={COR.eixo} />
      </svg>
      {foco !== null && (
        <div className="dica-graf" style={{ left: `${((ML + (foco + 0.5) * larguraGrupo) / L) * 100}%` }}>
          <b>{dados[foco].rotuloLongo}</b>
          {series.map((s) => <span key={s.chave}><i style={{ background: s.cor }} />{s.nome}: {moeda(dados[foco][s.chave])}</span>)}
        </div>
      )}
    </div>
  )
}

// Barras com sinal (lucro × prejuízo), linha do zero no meio.
export function BarrasComSinal({ dados, chave, nome, altura = 200 }) {
  const [foco, setFoco] = useState(null)
  const L = 720, ML = 62, MR = 8, MT = 10, MB = 26
  const H = altura - MT - MB
  const maxAbs = Math.max(0, ...dados.map((d) => Math.abs(d[chave])))
  const temNeg = dados.some((d) => d[chave] < 0)
  const temPos = dados.some((d) => d[chave] > 0) || !temNeg
  const { topo } = escalaBonita(maxAbs)
  const lo = temNeg ? -topo : 0
  const hi = temPos ? topo : 0
  const y = (v) => MT + ((hi - v) / (hi - lo)) * H
  const larguraGrupo = (L - ML - MR) / dados.length
  const barra = Math.min(28, larguraGrupo - 12)
  const ticks = temNeg && temPos ? [lo, lo / 2, 0, hi / 2, hi] : temNeg ? [lo, lo / 2, 0] : [0, hi / 4, hi / 2, (hi * 3) / 4, hi]

  return (
    <div className="grafico">
      <div className="legenda-graf">
        <span><i style={{ background: COR.positivo }} />{nome} (lucro)</span>
        <span><i style={{ background: COR.negativo }} />prejuízo</span>
      </div>
      <svg viewBox={`0 0 ${L} ${altura}`} role="img" aria-label={nome + ' por mês'}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={ML} x2={L - MR} y1={y(t)} y2={y(t)} stroke={t === 0 ? COR.eixo : COR.grade} />
            <text x={ML - 8} y={y(t) + 4} textAnchor="end" className="eixo-txt">{curto(t)}</text>
          </g>
        ))}
        {dados.map((d, i) => {
          const v = d[chave]
          const x = ML + i * larguraGrupo + (larguraGrupo - barra) / 2
          const y0 = y(0), y1 = y(v)
          return (
            <g key={d.chave} onMouseEnter={() => setFoco(i)} onMouseLeave={() => setFoco(null)}>
              <rect x={ML + i * larguraGrupo} y={MT} width={larguraGrupo} height={H} fill={foco === i ? '#f6f3ee' : 'transparent'} />
              {v !== 0 && (
                <path d={v > 0 ? barraArredondada(x, y1, barra, y0 - y1) : barraArredondadaBaixo(x, y0, barra, y1 - y0)}
                  fill={v >= 0 ? COR.positivo : COR.negativo} />
              )}
              <text x={ML + i * larguraGrupo + larguraGrupo / 2} y={altura - 8} textAnchor="middle" className={'eixo-txt' + (d.atual ? ' atual' : '')}>{d.rotulo}</text>
            </g>
          )
        })}
      </svg>
      {foco !== null && (
        <div className="dica-graf" style={{ left: `${((ML + (foco + 0.5) * larguraGrupo) / L) * 100}%` }}>
          <b>{dados[foco].rotuloLongo}</b>
          <span>{dados[foco][chave] >= 0 ? 'Lucro' : 'Prejuízo'}: {moeda(Math.abs(dados[foco][chave]))}</span>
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
          <div className="barra-h-trilho"><div style={{ width: `${(i.valor / max) * 100}%`, background: cor }} /></div>
          <span className="barra-h-valor">{moeda(i.valor)}{total ? <small> {((i.valor / total) * 100).toFixed(0)}%</small> : null}</span>
        </div>
      ))}
    </div>
  )
}

// barra com cantos de cima arredondados (4px), apoiada na base
function barraArredondada(x, y, w, h) {
  if (h <= 0) return ''
  const r = Math.min(4, w / 2, h)
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`
}
function barraArredondadaBaixo(x, y, w, h) {
  if (h <= 0) return ''
  const r = Math.min(4, w / 2, h)
  return `M${x},${y} V${y + h - r} Q${x},${y + h} ${x + r},${y + h} H${x + w - r} Q${x + w},${y + h} ${x + w},${y + h - r} V${y} Z`
}
