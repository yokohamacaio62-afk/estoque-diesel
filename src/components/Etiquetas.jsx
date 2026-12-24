/*
 * Etiquetas.jsx
 * =============
 * Impressão de ETIQUETAS com código de barras.
 * - FORMATOS: tamanhos de etiqueta. Para outro rolo (ex.: 40×25 mm), copie o bloco
 *   "termica" e mude width/height e o @page size.
 * - O código de barras usa o CÓDIGO INTERNO da peça (lib/code128.js).
 */
import { useState } from 'react'
import Modal from './ui/Modal.jsx'
import BuscaPeca from './BuscaPeca.jsx'
import { svgCode128, limparCodigo } from '../lib/code128.js'
import { escHTML, imprimirHTML } from '../lib/arquivos.js'
import { moeda } from '../lib/formatos.js'

const FORMATOS = {
  a4: {
    nome: 'Folha A4 — 3 por linha (papel adesivo comum)',
    css: `
      .grade{display:grid;grid-template-columns:repeat(3,1fr);gap:3mm}
      .etq{height:30mm;padding:2mm 3mm} @page{size:A4;margin:8mm}`,
  },
  termica: {
    nome: 'Rolo térmico 50 × 30 mm (uma por etiqueta)',
    css: `
      .grade{display:block} .etq{width:50mm;height:30mm;padding:1.5mm 2mm;page-break-after:always;border:0}
      @page{size:50mm 30mm;margin:0} body{margin:0}`,
  },
}

// Imprime etiquetas com código de barras (Code 128) do código interno da peça.
export default function Etiquetas({ produtos, iniciais = [], aoFechar }) {
  const [itens, setItens] = useState(() => iniciais.map((p) => ({ produto: p, copias: 1 })))
  const [formato, setFormato] = useState('a4')
  const [comPreco, setComPreco] = useState(false)
  const [comLocal, setComLocal] = useState(true)

  const adicionar = (p) =>
    setItens((l) => (l.some((x) => x.produto.id === p.id) ? l : [...l, { produto: p, copias: 1 }]))
  const total = itens.reduce((s, i) => s + (Number(i.copias) || 0), 0)

  function imprimir() {
    const etiquetasHTML = []
    itens.forEach(({ produto: item, copias }) => {
      for (let copia = 0; copia < (Number(copias) || 0); copia++) {
        etiquetasHTML.push(`<div class="etq">
          <div class="desc">${escHTML(item.descricao)}</div>
          <div class="bar">${svgCode128(limparCodigo(item.codigo), { altura: 40, modulo: 2 })}</div>
          <div class="rodape"><b>${escHTML(item.codigo)}</b>
            ${comLocal && item.localizacao ? `<span>${escHTML(item.localizacao)}</span>` : ''}
            ${comPreco ? `<span>${moeda(item.preco_venda)}</span>` : ''}</div>
          ${item.aplicacao ? `<div class="apl">${escHTML(item.aplicacao)}</div>` : ''}
        </div>`)
      }
    })
    imprimirHTML(`<div class="grade">${etiquetasHTML.join('')}</div>`, {
      titulo: 'Etiquetas',
      css: `.etq{border:1px dashed #bbb;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;break-inside:avoid}
        .desc{font-size:9pt;font-weight:bold;line-height:1.1;max-height:2.2em;overflow:hidden}
        .bar svg{width:100%;height:12mm;display:block}
        .rodape{display:flex;justify-content:space-between;gap:4px;font-size:9pt;font-family:monospace}
        .apl{font-size:7pt;color:#333;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        ${FORMATOS[formato].css}`,
    })
  }

  return (
    <Modal titulo="Etiquetas com código de barras" aoFechar={aoFechar} largo>
      <div className="form">
        <p className="dica">
          A etiqueta usa o <b>código interno</b> da peça. Com um leitor de código de barras USB, é só passar a etiqueta
          no campo de busca (Peças ou Balcão) que a peça aparece.
        </p>
        <BuscaPeca produtos={produtos} aoEscolher={adicionar} mostrarPreco={false} placeholder="Adicionar peça…" />
        {itens.length > 0 && (
          <div className="tabela-rolagem">
            <table className="tabela compacta">
              <thead>
                <tr>
                  <th>Peça</th>
                  <th>Local</th>
                  <th className="num">Cópias</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {itens.map((i) => (
                  <tr key={i.produto.id}>
                    <td>
                      <span className="codigo">{i.produto.codigo}</span> {i.produto.descricao}
                    </td>
                    <td className="mono">{i.produto.localizacao}</td>
                    <td className="num">
                      <input
                        className="inline num-input"
                        inputMode="numeric"
                        value={i.copias}
                        onChange={(e) =>
                          setItens((l) =>
                            l.map((x) =>
                              x.produto.id === i.produto.id ? { ...x, copias: e.target.value.replace(/\D/g, '') } : x,
                            ),
                          )
                        }
                      />
                    </td>
                    <td className="acoes">
                      <button
                        className="btn mini perigo"
                        onClick={() => setItens((l) => l.filter((x) => x.produto.id !== i.produto.id))}
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="linha-form">
          <label>
            Formato
            <select value={formato} onChange={(e) => setFormato(e.target.value)}>
              {Object.entries(FORMATOS).map(([k, f]) => (
                <option key={k} value={k}>
                  {f.nome}
                </option>
              ))}
            </select>
          </label>
          <div className="checks-col">
            <label className="check">
              <input type="checkbox" checked={comLocal} onChange={(e) => setComLocal(e.target.checked)} /> Mostrar
              localização
            </label>
            <label className="check">
              <input type="checkbox" checked={comPreco} onChange={(e) => setComPreco(e.target.checked)} /> Mostrar preço
            </label>
          </div>
        </div>
        {itens[0] && (
          <div className="previa-etq">
            <small className="dica">Prévia:</small>
            <div className="etq-previa">
              <b>{itens[0].produto.descricao}</b>
              <div
                dangerouslySetInnerHTML={{ __html: svgCode128(limparCodigo(itens[0].produto.codigo), { altura: 40 }) }}
              />
              <span className="mono">{itens[0].produto.codigo}</span>
            </div>
          </div>
        )}
        <div className="acoes-form">
          <span className="dica">
            {total} etiqueta{total === 1 ? '' : 's'}
          </span>
          <span className="espaco" />
          <button className="btn" onClick={aoFechar}>
            Fechar
          </button>
          <button className="btn primario" disabled={!total} onClick={imprimir}>
            Imprimir etiquetas
          </button>
        </div>
      </div>
    </Modal>
  )
}
