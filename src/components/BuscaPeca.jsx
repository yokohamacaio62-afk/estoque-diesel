/*
 * BuscaPeca.jsx
 * =============
 * Campo de busca de peça com lista de sugestões. Usado no Balcão, Cotações,
 * Pedidos, Etiquetas e Equivalentes.
 * - Funciona com LEITOR DE CÓDIGO DE BARRAS: o leitor "digita" o código e aperta Enter;
 *   se existir uma peça com exatamente esse código (interno, original ou fabricante), ela é escolhida.
 * - Setas ↑ ↓ escolhem na lista; Enter confirma.
 * - Se a peça estiver sem estoque, mostra as EQUIVALENTES que têm estoque.
 * - pedido={ texto, id }: permite preencher a busca "de fora" (ex.: modelo vindo da placa).
 * - Quantidade de sugestões: .slice(0, 12) abaixo.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { combinaBusca, soAlfanum, qtd, moeda } from '../lib/util.js'
import { urlFoto } from './FotoPeca.jsx'

// Campo de busca de peça com sugestões. Funciona com leitor de código de barras:
// o leitor digita o código e aperta Enter → a peça com aquele código é escolhida.
export default function BuscaPeca({ produtos, aoEscolher, placeholder, autoFocus, mostrarPreco = true, filtro, pedido }) {
  const [texto, setTexto] = useState('')
  const [aberto, setAberto] = useState(false)
  const [marcado, setMarcado] = useState(0)
  const ref = useRef(null)

  // pedido = { texto, id }: preenche a busca de fora (ex.: modelo vindo da consulta de placa)
  useEffect(() => {
    if (!pedido?.texto) return
    setTexto(pedido.texto); setAberto(true); setMarcado(0)
    ref.current?.focus()
  }, [pedido?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const ativos = useMemo(() => produtos.filter((p) => p.ativo && (!filtro || filtro(p))), [produtos, filtro])

  const resultados = useMemo(() => {
    if (!texto.trim()) return []
    return ativos.filter((p) => combinaBusca(p, texto)).slice(0, 12)
  }, [ativos, texto])

  function escolher(p) {
    aoEscolher(p)
    setTexto('')
    setAberto(false)
    setMarcado(0)
    ref.current?.focus()
  }

  function tecla(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setMarcado((m) => Math.min(m + 1, resultados.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setMarcado((m) => Math.max(m - 1, 0)) }
    else if (e.key === 'Escape') setAberto(false)
    else if (e.key === 'Enter') {
      e.preventDefault()
      const alvo = soAlfanum(texto)
      const exato = ativos.find((p) =>
        [p.codigo, p.codigo_original, p.codigo_fabricante].some((c) => c && soAlfanum(c) === alvo))
      const p = exato || resultados[marcado]
      if (p) escolher(p)
    }
  }

  const equivalentesDe = (p) =>
    p.grupo_equivalencia
      ? produtos.filter((x) => x.id !== p.id && x.ativo && x.grupo_equivalencia === p.grupo_equivalencia)
      : []

  return (
    <div className="busca-peca">
      <input
        ref={ref}
        className="busca"
        type="search"
        value={texto}
        autoFocus={autoFocus}
        placeholder={placeholder || 'Digite código, descrição ou veículo — ou use o leitor de código de barras'}
        onChange={(e) => { setTexto(e.target.value); setAberto(true); setMarcado(0) }}
        onFocus={() => setAberto(true)}
        onBlur={() => setTimeout(() => setAberto(false), 150)}
        onKeyDown={tecla}
      />
      {aberto && resultados.length > 0 && (
        <ul className="sugestoes">
          {resultados.map((p, i) => {
            const eq = Number(p.estoque) <= 0 ? equivalentesDe(p).filter((x) => Number(x.estoque) > 0) : []
            return (
              <li key={p.id} className={i === marcado ? 'marcado' : ''}
                onMouseDown={(e) => { e.preventDefault(); escolher(p) }}
                onMouseEnter={() => setMarcado(i)}>
                {p.foto_path ? <img className="mini-foto" src={urlFoto(p.foto_path)} alt="" /> : <span className="mini-foto vazia" />}
                <div className="sug-texto">
                  <span className="codigo">{p.codigo}</span> <strong>{p.descricao}</strong>
                  <small className="sub">
                    {[p.marca, p.aplicacao, p.codigo_original && 'OEM ' + p.codigo_original].filter(Boolean).join(' · ')}
                  </small>
                  {eq.length > 0 && (
                    <small className="sub equiv-aviso">
                      Sem estoque — equivalente com estoque: {eq.map((x) => `${x.codigo} (${qtd(x.estoque)})`).join(', ')}
                    </small>
                  )}
                </div>
                <div className="sug-num">
                  <span className={'saldo' + (Number(p.estoque) <= 0 ? ' zerado' : '')}>{qtd(p.estoque)}</span>
                  {mostrarPreco && <small className="sub">{moeda(p.preco_venda)}</small>}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
