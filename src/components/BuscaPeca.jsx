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
import { combinaBusca, soAlfanum } from '../lib/busca.js'
import { qtd, moeda } from '../lib/formatos.js'
import { urlFoto } from '../lib/api/pecas.js'

// Campo de busca de peça com sugestões. Funciona com leitor de código de barras:
// o leitor digita o código e aperta Enter → a peça com aquele código é escolhida.
export default function BuscaPeca({
  produtos,
  aoEscolher,
  placeholder,
  autoFocus,
  mostrarPreco = true,
  filtro,
  pedido,
}) {
  const [texto, setTexto] = useState('')
  const [aberto, setAberto] = useState(false)
  const [marcado, setMarcado] = useState(0)
  const ref = useRef(null)

  // pedido = { texto, id }: preenche a busca de fora (ex.: modelo vindo da consulta de placa)
  useEffect(() => {
    if (!pedido?.texto) return
    setTexto(pedido.texto)
    setAberto(true)
    setMarcado(0)
    ref.current?.focus()
  }, [pedido?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const ativos = useMemo(() => produtos.filter((p) => p.ativo && (!filtro || filtro(p))), [produtos, filtro])

  const resultados = useMemo(() => {
    if (!texto.trim()) return []
    return ativos.filter((p) => combinaBusca(p, texto)).slice(0, 12)
  }, [ativos, texto])

  function escolher(produto) {
    aoEscolher(produto)
    setTexto('')
    setAberto(false)
    setMarcado(0)
    ref.current?.focus()
  }

  function tecla(evento) {
    if (evento.key === 'ArrowDown') {
      evento.preventDefault()
      setMarcado((m) => Math.min(m + 1, resultados.length - 1))
    } else if (evento.key === 'ArrowUp') {
      evento.preventDefault()
      setMarcado((m) => Math.max(m - 1, 0))
    } else if (evento.key === 'Escape') setAberto(false)
    else if (evento.key === 'Enter') {
      evento.preventDefault()
      const alvo = soAlfanum(texto)
      const exato = ativos.find((peca) =>
        [peca.codigo, peca.codigo_original, peca.codigo_fabricante].some((c) => c && soAlfanum(c) === alvo),
      )
      const produto = exato || resultados[marcado]
      if (produto) escolher(produto)
    }
  }

  const equivalentesDe = (produto) =>
    produto.grupo_equivalencia
      ? produtos.filter((x) => x.id !== produto.id && x.ativo && x.grupo_equivalencia === produto.grupo_equivalencia)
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
        onChange={(e) => {
          setTexto(e.target.value)
          setAberto(true)
          setMarcado(0)
        }}
        onFocus={() => setAberto(true)}
        onBlur={() => setTimeout(() => setAberto(false), 150)}
        onKeyDown={tecla}
      />
      {aberto && resultados.length > 0 && (
        <ul className="sugestoes">
          {resultados.map((resultado, i) => {
            const equivalentesComEstoque =
              Number(resultado.estoque) <= 0 ? equivalentesDe(resultado).filter((x) => Number(x.estoque) > 0) : []
            return (
              <li
                key={resultado.id}
                className={i === marcado ? 'marcado' : ''}
                onMouseDown={(e) => {
                  e.preventDefault()
                  escolher(resultado)
                }}
                onMouseEnter={() => setMarcado(i)}
              >
                {resultado.foto_path ? (
                  <img className="mini-foto" src={urlFoto(resultado.foto_path)} alt="" />
                ) : (
                  <span className="mini-foto vazia" />
                )}
                <div className="sug-texto">
                  <span className="codigo">{resultado.codigo}</span> <strong>{resultado.descricao}</strong>
                  <small className="sub">
                    {[
                      resultado.marca,
                      resultado.aplicacao,
                      resultado.codigo_original && 'OEM ' + resultado.codigo_original,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                  {equivalentesComEstoque.length > 0 && (
                    <small className="sub equiv-aviso">
                      Sem estoque — equivalente com estoque:{' '}
                      {equivalentesComEstoque.map((x) => `${x.codigo} (${qtd(x.estoque)})`).join(', ')}
                    </small>
                  )}
                </div>
                <div className="sug-num">
                  <span className={'saldo' + (Number(resultado.estoque) <= 0 ? ' zerado' : '')}>
                    {qtd(resultado.estoque)}
                  </span>
                  {mostrarPreco && <small className="sub">{moeda(resultado.preco_venda)}</small>}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
