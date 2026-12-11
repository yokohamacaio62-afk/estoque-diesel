/*
 * Cotacoes.jsx
 * ============
 * ORÇAMENTOS (cotações): lista com totais, taxa de conversão e motivos de perda.
 * As cotações EM ABERTO aparecem sempre; as fechadas, só as do período escolhido.
 * - CotacaoForm.jsx: criar e editar.  - DetalheCotacao.jsx: imprimir, WhatsApp, virou / não virou venda.
 * - comum.jsx: o que as três usam (consulta, motivos de perda, textos e impressão).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase, buscarTudo, mensagemErro } from '../../lib/supabase.js'
import { comCache, useConexao, orcamentosPendentes, ehProvisorio, numeroProvisorio } from '../../lib/offline.js'
import { moeda, qtd, quando, normalizar, hojeISO, diasAtrasISO, periodoISO, gerarCSV, baixarArquivo } from '../../lib/util.js'
import { SELECT_COTACAO, nomeCliente, Situacao } from './comum.jsx'
import { CotacaoForm } from './CotacaoForm.jsx'
import { DetalheCotacao } from './DetalheCotacao.jsx'

export default function Cotacoes({ admin, perfil, produtos, toasts, venderCotacao }) {
  const [de, setDe] = useState(() => diasAtrasISO(30))
  const [ate, setAte] = useState(hojeISO)
  const [filtro, setFiltro] = useState('aberta')
  const [busca, setBusca] = useState('')
  const [listaServidor, setLista] = useState(null)
  // + orçamentos feitos sem internet que ainda não subiram
  const { fila } = useConexao()
  const lista = useMemo(() => (listaServidor ? [...orcamentosPendentes(fila), ...listaServidor] : null), [listaServidor, fila])
  const [editando, setEditando] = useState(null) // cotação | 'nova'
  const [aberta, setAberta] = useState(null)

  const carregar = useCallback(async () => {
    setLista(null)
    const [ini, fim] = periodoISO(de, ate)
    try {
      // As cotações EM ABERTO aparecem sempre, de qualquer data; as fechadas, só as do período.
      // sem internet: mostra a última lista guardada neste computador
      setLista(await comCache('cotacoes', () => buscarTudo(() => supabase.from('cotacoes').select(SELECT_COTACAO)
        .or(`status.eq.aberta,and(criado_em.gte.${ini},criado_em.lt.${fim})`)
        .order('criado_em', { ascending: false }))))
    } catch (e) { toasts.erro(mensagemErro(e)); setLista([]) }
  }, [de, ate, toasts])
  useEffect(() => { carregar() }, [carregar])

  const n = useMemo(() => {
    const l = lista || []
    const vendidas = l.filter((c) => c.status === 'vendida')
    const perdidas = l.filter((c) => c.status === 'perdida')
    const abertas = l.filter((c) => c.status === 'aberta')
    const fechadas = vendidas.length + perdidas.length
    const motivos = {}
    perdidas.forEach((c) => { const m = c.motivo_perda || 'Sem motivo'; motivos[m] = (motivos[m] || 0) + 1 })
    return {
      abertas, vendidas, perdidas,
      valorAberto: abertas.reduce((s, c) => s + Number(c.total), 0),
      valorVendido: vendidas.reduce((s, c) => s + Number(c.total), 0),
      valorPerdido: perdidas.reduce((s, c) => s + Number(c.total), 0),
      conversao: fechadas ? vendidas.length / fechadas : null,
      motivos: Object.entries(motivos).sort((a, b) => b[1] - a[1]),
    }
  }, [lista])

  const filtradas = useMemo(() => {
    const t = normalizar(busca).trim()
    return (lista || []).filter((c) =>
      (filtro === 'todas' || c.status === filtro) &&
      (!t || normalizar(['#' + c.id, nomeCliente(c), c.contato_telefone, c.veiculos?.placa, c.veiculos?.modelo,
        c.vendedor?.nome, ...c.cotacao_itens.map((i) => i.codigo + ' ' + i.descricao)].join(' ')).includes(t)))
  }, [lista, filtro, busca])

  function exportar() {
    baixarArquivo(gerarCSV(filtradas, [
      { titulo: 'orcamento', valor: (c) => c.id },
      { titulo: 'data', valor: (c) => quando(c.criado_em) },
      { titulo: 'cliente', valor: nomeCliente },
      { titulo: 'telefone', valor: (c) => c.contato_telefone || c.clientes?.telefone },
      { titulo: 'placa', valor: (c) => c.veiculos?.placa },
      { titulo: 'total', valor: (c) => String(c.total).replace('.', ',') },
      { titulo: 'situacao', valor: (c) => (c.status === 'vendida' ? 'virou venda' : c.status === 'perdida' ? 'nao virou' : 'em aberto') },
      { titulo: 'motivo', valor: (c) => c.motivo_perda },
      { titulo: 'venda', valor: (c) => c.venda_id },
      { titulo: 'vendedor', valor: (c) => c.vendedor?.nome },
    ]), `orcamentos-${de}-a-${ate}.csv`)
  }

  return (
    <section>
      <header className="topo-pagina">
        <div><h1>Orçamentos</h1><p className="sub-titulo">Orçamentos para o cliente — e se viraram venda ou não</p></div>
        <div className="botoes-topo">
          <button className="btn" onClick={exportar} disabled={!filtradas.length}>Exportar CSV</button>
          <button className="btn primario" onClick={() => setEditando('nova')}>+ Novo orçamento</button>
        </div>
      </header>

      <div className="cards">
        <div className="card"><small>Em aberto</small><strong>{n.abertas.length}</strong><span>{moeda(n.valorAberto)} esperando resposta</span></div>
        <div className="card alerta-ok"><small>Viraram venda</small><strong>{n.vendidas.length}</strong><span>{moeda(n.valorVendido)}</span></div>
        <div className="card"><small>Não viraram</small><strong>{n.perdidas.length}</strong><span>{moeda(n.valorPerdido)} perdidos</span></div>
        <div className="card destaque"><small>Taxa de conversão</small>
          <strong>{n.conversao === null ? '—' : (n.conversao * 100).toFixed(0) + '%'}</strong>
          <span>{n.motivos.length ? 'principal motivo: ' + n.motivos[0][0].toLowerCase() : 'dos orçamentos fechados'}</span></div>
      </div>

      <div className="filtros">
        <div className="abas">
          {[['aberta', `Em aberto (${n.abertas.length})`], ['vendida', 'Viraram venda'], ['perdida', 'Não viraram'], ['todas', 'Todas']].map(([k, t]) => (
            <button key={k} className={'aba' + (filtro === k ? ' ativa' : '')} onClick={() => setFiltro(k)}>{t}</button>
          ))}
        </div>
        <label className="campo-data">De <input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
        <label className="campo-data">Até <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
        <input className="busca" type="search" placeholder="Nº, cliente, telefone, placa, peça…" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>

      {filtro === 'perdida' && n.motivos.length > 0 && (
        <div className="motivos">
          {n.motivos.map(([m, q]) => <span key={m} className="equiv-chip"><b>{q}</b> {m}</span>)}
        </div>
      )}

      {!lista ? <p>Carregando…</p> : filtradas.length === 0 ? (
        <div className="vazio">Nenhum orçamento aqui. Clique em <b>+ Novo orçamento</b>.</div>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead><tr><th>Nº</th><th>Data</th><th>Cliente / veículo</th><th>Itens</th><th className="num">Total</th><th>Situação</th><th>Atendente</th><th></th></tr></thead>
            <tbody>
              {filtradas.map((c) => (
                <tr key={c.id} className={c.status !== 'aberta' ? 'fechada' : ''}>
                  <td data-r="Nº" className="mono">{c.offline ? <>{numeroProvisorio(c.id)}<small className="sub txt-erro">sem internet</small></> : '#' + c.id}</td>
                  <td data-r="Data">{quando(c.criado_em)}</td>
                  <td data-r="Cliente">
                    {nomeCliente(c)}
                    <small className="sub">{[c.veiculos?.placa, c.veiculos && [c.veiculos.marca, c.veiculos.modelo].filter(Boolean).join(' '), c.contato_telefone].filter(Boolean).join(' · ')}</small>
                  </td>
                  <td data-r="Itens">
                    {c.cotacao_itens.slice(0, 2).map((i) => <small key={i.id} className="sub">{qtd(i.quantidade)}× {i.descricao}</small>)}
                    {c.cotacao_itens.length > 2 && <small className="sub">+ {c.cotacao_itens.length - 2}…</small>}
                  </td>
                  <td data-r="Total" className="num"><b>{moeda(c.total)}</b></td>
                  <td data-r="Situação"><Situacao c={c} />{c.motivo_perda && <small className="sub">{c.motivo_perda}</small>}{c.venda_id && <small className="sub">venda #{c.venda_id}</small>}</td>
                  <td data-r="Atendente">{c.vendedor?.nome || '—'}</td>
                  <td className="acoes"><button className="btn mini" onClick={() => setAberta(c)}>Abrir</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editando && (
        <CotacaoForm cotacao={editando === 'nova' ? null : editando} produtos={produtos} admin={admin} perfil={perfil} toasts={toasts}
          aoFechar={() => setEditando(null)}
          aoSalvar={async (id) => {
            setEditando(null)
            if (ehProvisorio(id)) { setAberta({ id }); return }        // feito sem internet: abre da fila
            await carregar()
            const { data } = await supabase.from('cotacoes').select(SELECT_COTACAO).eq('id', id).single()
            if (data) setAberta(data)
          }} />
      )}
      {aberta && !editando && ((lista || []).find((c) => c.id === aberta.id) || aberta.cotacao_itens) && (
        <DetalheCotacao cotacao={(lista || []).find((c) => c.id === aberta.id) || aberta} admin={admin} produtos={produtos} toasts={toasts}
          aoFechar={() => setAberta(null)} aoEditar={() => setEditando(aberta)}
          aoVender={(c) => { setAberta(null); venderCotacao(c) }}
          aoMudar={carregar} />
      )}
    </section>
  )
}
