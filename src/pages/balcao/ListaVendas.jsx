/*
 * ListaVendas.jsx
 * ===============
 * VENDAS REALIZADAS (aba do Balcão): filtros por período, forma de pagamento e texto;
 * abre o detalhe (components/DetalheVenda.jsx) para reimprimir ou cancelar.
 */
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { mensagemErro } from '../../lib/supabase.js'
import { moeda, plural, qtd } from '../../lib/formatos.js'
import { quando, hojeISO, diasAtrasISO, periodoISO } from '../../lib/datas.js'
import { normalizar } from '../../lib/busca.js'
import { FORMAS_PAGAMENTO, nomePagamento } from '../../lib/regras.js'
import { gerarCSV, baixarArquivo } from '../../lib/arquivos.js'
import { useConexao, estaOnline } from '../../lib/offline.js'
import { DetalheVenda } from '../../components/DetalheVenda.jsx'
import { listarVendas } from '../../lib/api/vendas.js'
import FiltroDatas from '../../components/ui/FiltroDatas.jsx'
import { linhaClicavel } from '../../lib/linhaClicavel.js'
import Carregando from '../../components/ui/Carregando.jsx'

export function ListaVendas({ admin, perfil, toasts, carregarProdutos }) {
  const [de, setDe] = useState(() => diasAtrasISO(7))
  const [ate, setAte] = useState(hojeISO)
  const [status, setStatus] = useState('')
  const [busca, setBusca] = useState('')
  const [vendas, setVendas] = useState(null)
  const [detalhe, setDetalhe] = useState(null)
  const { online } = useConexao()

  const carregar = useCallback(async () => {
    if (!estaOnline()) {
      setVendas([])
      return
    } // sem internet: a lista vem do servidor
    setVendas(null)
    const [inicio, fim] = periodoISO(de, ate)
    try {
      const lista = await listarVendas({ inicioISO: inicio, fimISO: fim, status })
      setVendas(lista)
    } catch (erro) {
      toasts.erro(mensagemErro(erro))
      setVendas([])
    }
  }, [de, ate, status, toasts])
  useEffect(() => {
    carregar()
  }, [carregar, online])

  const filtradas = useMemo(() => {
    if (!vendas) return []
    const termo = normalizar(busca).trim()
    if (!termo) return vendas
    return vendas.filter((venda) =>
      normalizar(
        [
          '#' + venda.id,
          venda.clientes?.nome,
          venda.veiculos?.placa,
          venda.veiculos?.modelo,
          venda.vendedor?.nome,
          ...(venda.venda_itens || []).map((i) => i.produtos?.codigo + ' ' + i.produtos?.descricao),
        ].join(' '),
      ).includes(termo),
    )
  }, [vendas, busca])

  const concluidas = filtradas.filter((v) => v.status === 'concluida')
  const soma = concluidas.reduce((s, v) => s + Number(v.total), 0)
  // total por forma de pagamento; o Pix aparece separado por banco ("Pix · Bradesco")
  const porForma = concluidas.reduce(
    (m, v) => ({ ...m, [nomePagamento(v)]: (m[nomePagamento(v)] || 0) + Number(v.total) }),
    {},
  )

  function exportar() {
    const colunas = [
      { titulo: 'venda', valor: (v) => v.id },
      { titulo: 'data', valor: (v) => quando(v.criado_em) },
      { titulo: 'status', valor: (v) => v.status },
      { titulo: 'cliente', valor: (v) => v.clientes?.nome },
      { titulo: 'placa', valor: (v) => v.veiculos?.placa },
      { titulo: 'pagamento', valor: (v) => FORMAS_PAGAMENTO[v.forma_pagamento] },
      { titulo: 'banco', valor: (v) => v.banco?.nome },
      { titulo: 'subtotal', valor: (v) => String(v.subtotal).replace('.', ',') },
      { titulo: 'desconto', valor: (v) => String(v.desconto).replace('.', ',') },
      { titulo: 'total', valor: (v) => String(v.total).replace('.', ',') },
      { titulo: 'vendedor', valor: (v) => v.vendedor?.nome },
    ]
    baixarArquivo(gerarCSV(filtradas, colunas), `vendas-${de}-a-${ate}.csv`)
  }

  if (!online) {
    return (
      <p className="vazio">
        Sem internet: a lista de vendas vem do servidor. As vendas feitas agora estão guardadas neste computador (veja
        em <b>Pendências</b>, no menu) e aparecem aqui quando a internet voltar.
      </p>
    )
  }
  return (
    <>
      <div className="cards compactos">
        <div className="card">
          <small>Vendas</small>
          <strong>{concluidas.length}</strong>
          <span>{plural(filtradas.length - concluidas.length, 'cancelada', 'canceladas')}</span>
        </div>
        <div className="card">
          <small>Total vendido</small>
          <strong>{moeda(soma)}</strong>
          {Object.keys(porForma).length ? (
            <div className="card-lista">
              {Object.entries(porForma)
                .sort((a, b) => b[1] - a[1])
                .map(([forma, valor]) => (
                  <Fragment key={forma}>
                    <span>{forma}</span>
                    <b>{moeda(valor)}</b>
                  </Fragment>
                ))}
            </div>
          ) : (
            <span>—</span>
          )}
        </div>
        <div className="card">
          <small>Ticket médio</small>
          <strong>{moeda(concluidas.length ? soma / concluidas.length : 0)}</strong>
          <span>por venda</span>
        </div>
      </div>

      <div className="filtros">
        <FiltroDatas de={de} ate={ate} aoMudarDe={setDe} aoMudarAte={setAte} />
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Todas</option>
          <option value="concluida">Concluídas</option>
          <option value="cancelada">Canceladas</option>
        </select>
        <input
          className="busca"
          type="search"
          placeholder="Nº da venda, cliente, placa, peça, vendedor…"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
        <button className="btn" onClick={exportar} disabled={!filtradas.length}>
          Exportar CSV
        </button>
      </div>

      {!vendas ? (
        <Carregando />
      ) : filtradas.length === 0 ? (
        <div className="vazio">Nenhuma venda nesse período.</div>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead>
              <tr>
                <th>Nº</th>
                <th>Data</th>
                <th>Cliente / veículo</th>
                <th>Itens</th>
                <th>Pagamento</th>
                <th className="num">Total</th>
                <th>Vendedor</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtradas.map((venda) => (
                <tr
                  key={venda.id}
                  {...linhaClicavel(() => setDetalhe(venda), venda.status === 'cancelada' ? 'inativo' : '')}
                >
                  <td data-r="Nº" className="mono">
                    #{venda.id}
                  </td>
                  <td data-r="Data">{quando(venda.criado_em)}</td>
                  <td data-r="Cliente">
                    {venda.clientes?.nome || <span className="txt-sub">balcão</span>}
                    {venda.veiculos && (
                      <small className="sub">
                        <span className="placa">{venda.veiculos.placa}</span> {venda.veiculos.modelo}
                      </small>
                    )}
                  </td>
                  <td data-r="Itens">
                    {(venda.venda_itens || []).slice(0, 2).map((i) => (
                      <small key={i.id} className="sub">
                        {qtd(i.quantidade)}× {i.produtos?.descricao}
                      </small>
                    ))}
                    {(venda.venda_itens || []).length > 2 && (
                      <small className="sub">+ {venda.venda_itens.length - 2}…</small>
                    )}
                  </td>
                  <td data-r="Pagamento">{nomePagamento(venda)}</td>
                  <td data-r="Total" className="num">
                    <b>{moeda(venda.total)}</b>
                    {venda.status === 'cancelada' && <small className="sub txt-erro">CANCELADA</small>}
                  </td>
                  <td data-r="Vendedor">{venda.vendedor?.nome || '—'}</td>
                  <td className="acoes">
                    <button className="btn mini" onClick={() => setDetalhe(venda)}>
                      Abrir
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {detalhe && (
        <DetalheVenda
          venda={detalhe}
          admin={admin}
          perfil={perfil}
          toasts={toasts}
          aoFechar={() => setDetalhe(null)}
          aoCancelar={async () => {
            setDetalhe(null)
            await carregar()
            carregarProdutos()
          }}
        />
      )}
    </>
  )
}
