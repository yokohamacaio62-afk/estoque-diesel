/*
 * Cotacoes.jsx
 * ============
 * COTAÇÕES (orçamentos).
 * - Lista com totais, taxa de conversão e motivos de perda. As cotações EM ABERTO aparecem
 *   sempre; as fechadas, só as do período escolhido.
 * - CotacaoForm: peças do estoque ou itens sem cadastro (para encomendar), cliente ou só
 *   nome/telefone, desconto e validade (padrão 7 dias — mude em "Date.now() + 7 * 864e5").
 * - DetalheCotacao: imprimir, WhatsApp, editar, "Virou venda" (abre o Balcão) e
 *   "Não virou venda" (pede o motivo).
 * - MOTIVOS_PERDA: a lista de motivos — edite à vontade.
 * - textoCotacao() / imprimirCotacao(): textos do WhatsApp e do orçamento impresso.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase, buscarTudo, mensagemErro } from '../supabase.js'
import Modal from '../components/Modal.jsx'
import BuscaPeca from '../components/BuscaPeca.jsx'
import SeletorCliente from '../components/SeletorCliente.jsx'
import ConsultaPlaca, { termoBuscaModelo } from '../components/ConsultaPlaca.jsx'
import { linkWhatsApp } from './Fornecedores.jsx'
import { LOJA } from '../config.js'
import { comCache, useConexao, orcamentosPendentes, estaOnline, enfileirar, novoId, ehProvisorio, numeroProvisorio } from '../lib/offline.js'
import {
  moeda, qtd, quando, lerNumero, normalizar, plural, escHTML, imprimirHTML,
  hojeISO, diasAtrasISO, periodoISO, gerarCSV, baixarArquivo, enderecoCliente,
} from '../util.js'

export const SELECT_COTACAO =
  '*, clientes(id, nome, documento, telefone, cep, logradouro, numero, complemento, bairro, cidade, uf), ' +
  'veiculos(id, placa, marca, modelo, versao, ano, chassi, serie_motor), ' +
  'vendedor:perfis(nome), cotacao_itens(*)'

export const MOTIVOS_PERDA = [
  'Preço alto', 'Não tinha a peça', 'Prazo de entrega', 'Comprou em outro lugar', 'Cliente desistiu', 'Sem retorno do cliente', 'Outro',
]

const dataBR = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('pt-BR') : '')
// Orçamento não tem mais data de validade (a coluna valido_ate continua no banco, sem uso).
const nomeCliente = (c) => c.clientes?.nome || c.contato_nome || 'Sem nome'

function Situacao({ c }) {
  if (c.status === 'vendida') return <span className="tag entrada">virou venda</span>
  if (c.status === 'perdida') return <span className="tag saida">não virou</span>
  return <span className="tag ajuste">em aberto</span>
}

const pct = (v) => (v * 100).toFixed(1).replace('.', ',') + '%'

// Margem de lucro da peça com o preço do orçamento (custo atual da peça). Só o administrador vê.
function Margem({ preco, custo }) {
  if (custo === null || !(preco > 0)) return <span className="txt-sub">—</span>
  const m = (preco - custo) / preco
  return <span className={'margem ' + (m < 0 ? 'negativa' : m < 0.15 ? 'baixa' : 'boa')} title={`custo ${moeda(custo)}`}>{pct(m)}</span>
}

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

// ---------------------------------------------------------------------
function CotacaoForm({ cotacao, produtos, admin, perfil, toasts, aoFechar, aoSalvar }) {
  const [itens, setItens] = useState(() => (cotacao?.cotacao_itens || []).map((i) => ({
    chave: 'i' + i.id, produto_id: i.produto_id, codigo: i.codigo || '', descricao: i.descricao,
    quantidade: String(i.quantidade).replace('.', ','), preco: Number(i.preco_unitario).toFixed(2).replace('.', ','),
  })))
  const [cli, setCli] = useState({ cliente: cotacao?.clientes || null, veiculo: cotacao?.veiculos || null })
  const [contato, setContato] = useState({ nome: cotacao?.contato_nome || '', telefone: cotacao?.contato_telefone || '' })
  const [descontoTxt, setDescontoTxt] = useState(cotacao && Number(cotacao.desconto) ? Number(cotacao.desconto).toFixed(2).replace('.', ',') : '')
  const [obs, setObs] = useState(cotacao?.observacao || '')
  const [consulta, setConsulta] = useState(null)
  const [pedidoBusca, setPedidoBusca] = useState(null)
  const [salvando, setSalvando] = useState(false)

  const porId = useMemo(() => Object.fromEntries(produtos.map((p) => [p.id, p])), [produtos])

  const adicionar = (p) => setItens((l) => {
    const i = l.findIndex((x) => x.produto_id === p.id)
    if (i >= 0) { const n = [...l]; n[i] = { ...n[i], quantidade: String(lerNumero(n[i].quantidade) + 1) }; return n }
    return [...l, { chave: 'p' + p.id, produto_id: p.id, codigo: p.codigo, descricao: p.descricao, quantidade: '1', preco: Number(p.preco_venda).toFixed(2).replace('.', ',') }]
  })
  const adicionarLivre = () => setItens((l) => [...l, { chave: 'l' + Date.now(), produto_id: null, codigo: '', descricao: '', quantidade: '1', preco: '' }])
  const alterar = (chave, campo, v) => setItens((l) => l.map((x) => (x.chave === chave ? { ...x, [campo]: v } : x)))

  const linhas = itens.map((x) => ({ ...x, q: lerNumero(x.quantidade), pr: lerNumero(x.preco) }))
  const subtotal = linhas.reduce((s, l) => s + (Number.isFinite(l.q * l.pr) ? l.q * l.pr : 0), 0)
  const desconto = Math.min(subtotal, Math.max(0, lerNumero(descontoTxt) || 0))
  const total = Math.round((subtotal - desconto) * 100) / 100
  // Margem do orçamento (só peças cadastradas; o desconto é tirado proporcionalmente)
  const comCusto = linhas.filter((l) => l.produto_id && porId[l.produto_id] && Number.isFinite(l.q * l.pr))
  const vendaCad = comCusto.reduce((s, l) => s + l.q * l.pr, 0)
  const custoCad = comCusto.reduce((s, l) => s + l.q * Number(porId[l.produto_id].custo || 0), 0)
  const vendaCadLiq = subtotal > 0 ? vendaCad * (total / subtotal) : 0
  const margemTotal = vendaCadLiq > 0 ? (vendaCadLiq - custoCad) / vendaCadLiq : null

  async function salvar() {
    if (!linhas.length) return toasts.erro('Adicione ao menos uma peça.')
    if (linhas.some((l) => !l.descricao.trim() || !(l.q > 0) || !(l.pr >= 0))) return toasts.erro('Confira descrição, quantidade e preço dos itens.')
    if (!cli.cliente && !contato.nome.trim()) return toasts.erro('Escolha o cliente ou escreva o nome de quem pediu.')
    setSalvando(true)
    const dados = {
      cliente_id: cli.cliente?.id ?? null, veiculo_id: cli.veiculo?.id ?? null,
      contato_nome: contato.nome.trim() || null, contato_telefone: contato.telefone.trim() || null,
      subtotal: Math.round(subtotal * 100) / 100, desconto: Math.round(desconto * 100) / 100, total,
      valido_ate: null, observacao: obs.trim() || null,
    }
    const itensDb = linhas.map((l) => ({
      produto_id: l.produto_id, codigo: l.codigo.trim() || null, descricao: l.descricao.trim(),
      quantidade: l.q, preco_unitario: Math.round(l.pr * 100) / 100,
    }))
    const precisaFila = !estaOnline() || ehProvisorio(dados.cliente_id) || ehProvisorio(dados.veiculo_id)
    if (precisaFila) {
      if (cotacao) { setSalvando(false); return toasts.erro('Sem internet: para alterar um orçamento é preciso internet. Orçamento NOVO pode ser feito.') }
      // SEM INTERNET: guarda o orçamento neste computador; sobe quando a internet voltar
      const idOff = novoId()
      const exibir = { clientes: cli.cliente, veiculos: cli.veiculo, vendedor: { nome: perfil?.nome } }
      await enfileirar('orcamento', { id_offline: idOff, id_local: 'off:' + idOff, dados, itens: itensDb, exibir, feito_em: new Date().toISOString() },
        { titulo: `Orçamento ${numeroProvisorio('off:' + idOff)}`, sub: cli.cliente?.nome || contato.nome, valor: total })
      toasts.ok(`Sem internet: orçamento ${numeroProvisorio('off:' + idOff)} guardado neste computador. Ele sobe quando a internet voltar.`)
      return aoSalvar('off:' + idOff)
    }
    try {
      let id = cotacao?.id
      if (id) {
        const r = await supabase.from('cotacoes').update(dados).eq('id', id)
        if (r.error) throw r.error
        const d = await supabase.from('cotacao_itens').delete().eq('cotacao_id', id)
        if (d.error) throw d.error
      } else {
        const r = await supabase.from('cotacoes').insert(dados).select('id').single()
        if (r.error) throw r.error
        id = r.data.id
      }
      const ins = await supabase.from('cotacao_itens').insert(itensDb.map((i) => ({ ...i, cotacao_id: id })))
      if (ins.error) throw ins.error
      toasts.ok(`Orçamento #${id} salvo.`)
      aoSalvar(id)
    } catch (e) { toasts.erro(mensagemErro(e)); setSalvando(false) }
  }

  return (
    <Modal titulo={cotacao ? `Editar orçamento #${cotacao.id}` : 'Novo orçamento'} aoFechar={aoFechar} largo>
      <div className="form">
        <div className="linha-form">
          <div>
            <small className="rotulo">Cliente / veículo</small>
            <SeletorCliente valor={cli} aoMudar={setCli} toasts={toasts} aoConsultarPlaca={(p) => setConsulta(p)} />
          </div>
          <div className="linha-form">
            <label>Nome de quem pediu<input value={contato.nome} onChange={(e) => setContato({ ...contato, nome: e.target.value })} placeholder={cli.cliente ? cli.cliente.nome : 'ex.: Seu Zé (oficina)'} /></label>
            <label>Telefone / WhatsApp<input value={contato.telefone} onChange={(e) => setContato({ ...contato, telefone: e.target.value })} placeholder={cli.cliente?.telefone || '(11) 9…'} /></label>
          </div>
        </div>

        <div className="linha-busca">
          <BuscaPeca produtos={produtos} aoEscolher={adicionar} autoFocus pedido={pedidoBusca} />
          <button type="button" className="btn" onClick={adicionarLivre} title="Peça que você não tem cadastrada (para encomendar)">+ Item sem cadastro</button>
          <button type="button" className="btn btn-placa" onClick={() => setConsulta('')}><span className="placa mini">ABC·1D23</span> Placa</button>
        </div>
        {cli.veiculo && (cli.veiculo.modelo || cli.veiculo.marca) && (
          <div className="veiculo-venda">
            <span className="placa">{cli.veiculo.placa}</span>
            <strong>{[cli.veiculo.marca, cli.veiculo.modelo].filter(Boolean).join(' ')}</strong>
            <span className="txt-sub">{[cli.veiculo.versao, cli.veiculo.ano].filter(Boolean).join(' · ')}</span>
            <button type="button" className="btn mini" onClick={() => setPedidoBusca({ texto: termoBuscaModelo(cli.veiculo), id: Date.now() })}>Ver peças para este modelo</button>
          </div>
        )}

        {linhas.length > 0 && (
          <div className="tabela-rolagem">
            <table className="tabela compacta">
              <thead><tr><th>Peça</th><th className="num">Estoque</th><th className="num">Qtd</th><th className="num">Preço un.</th>{admin && <th className="num" title="Lucro sobre o preço de venda: (preço − custo) ÷ preço">Margem</th>}<th className="num">Total</th><th></th></tr></thead>
              <tbody>
                {linhas.map((l) => {
                  const p = l.produto_id ? porId[l.produto_id] : null
                  return (
                    <tr key={l.chave}>
                      <td className="col-desc">
                        {l.produto_id ? (
                          <><span className="codigo">{l.codigo}</span> {l.descricao}</>
                        ) : (
                          <div className="item-livre">
                            <input className="inline" placeholder="Código (opcional)" value={l.codigo} onChange={(e) => alterar(l.chave, 'codigo', e.target.value)} />
                            <input className="inline" placeholder="Descrição da peça *" value={l.descricao} onChange={(e) => alterar(l.chave, 'descricao', e.target.value)} />
                            <span className="tag pedido-aberto">sem cadastro</span>
                          </div>
                        )}
                      </td>
                      <td className="num">{p ? <span className={'saldo' + (Number(p.estoque) < l.q ? ' zerado' : '')}>{qtd(p.estoque)}</span> : '—'}</td>
                      <td className="num"><input className="inline num-input" inputMode="decimal" value={l.quantidade} onChange={(e) => alterar(l.chave, 'quantidade', e.target.value)} /></td>
                      <td className="num"><input className="inline num-input" inputMode="decimal" value={l.preco} placeholder="0,00" onChange={(e) => alterar(l.chave, 'preco', e.target.value)} /></td>
                      {admin && <td className="num"><Margem preco={l.pr} custo={p ? Number(p.custo || 0) : null} /></td>}
                      <td className="num">{Number.isFinite(l.q * l.pr) ? moeda(l.q * l.pr) : '—'}</td>
                      <td className="acoes"><button type="button" className="btn mini perigo" onClick={() => setItens((x) => x.filter((y) => y.chave !== l.chave))}>✕</button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="linha-form quatro">
          <label>Desconto (R$)<input inputMode="decimal" value={descontoTxt} onChange={(e) => setDescontoTxt(e.target.value)} placeholder="0,00" /></label>
          <label className="span3">Observação<input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="prazo de entrega, condição de pagamento…" /></label>
        </div>

        <div className="acoes-form">
          <span className="total-cotacao">Total <b>{moeda(total)}</b>{desconto > 0 && <small className="txt-sub"> (desconto {moeda(desconto)})</small>}
            {admin && margemTotal !== null && <small className={'txt-sub' + (margemTotal < 0 ? ' txt-erro' : '')}> · margem do orçamento {pct(margemTotal)} (lucro {moeda(vendaCadLiq - custoCad)})</small>}</span>
          <span className="espaco" />
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button type="button" className="btn primario" disabled={salvando} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar orçamento'}</button>
        </div>
      </div>
      {consulta !== null && (
        <ConsultaPlaca placaInicial={consulta} toasts={toasts} aoFechar={() => setConsulta(null)}
          aoUsar={(veiculo, cliente) => { setCli({ cliente: cliente || cli.cliente, veiculo }); setConsulta(null) }}
          aoBuscarPecas={(t) => { setConsulta(null); setPedidoBusca({ texto: t, id: Date.now() }) }} />
      )}
    </Modal>
  )
}

// ---------------------------------------------------------------------
// orçamento feito sem internet: imprime/manda com o número provisório (OFF-…)
const paraMostrar = (c) => (c.offline ? { ...c, id: numeroProvisorio(c.id) } : c)

function DetalheCotacao({ cotacao: c, admin, produtos, toasts, aoFechar, aoEditar, aoVender, aoMudar }) {
  const [perdendo, setPerdendo] = useState(false)
  const porId = useMemo(() => Object.fromEntries(produtos.map((p) => [p.id, p])), [produtos])
  const semCadastro = c.cotacao_itens.filter((i) => !i.produto_id)
  const faltaEstoque = c.cotacao_itens.filter((i) => i.produto_id && Number(porId[i.produto_id]?.estoque ?? 0) < Number(i.quantidade))
  const telefone = c.contato_telefone || c.clientes?.telefone

  async function mudar(dados, msg) {
    const { error } = await supabase.from('cotacoes').update(dados).eq('id', c.id)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(msg)
    aoMudar()
  }

  async function excluir() {
    if (!confirm(`Excluir o orçamento #${c.id}?`)) return
    const { error } = await supabase.from('cotacoes').delete().eq('id', c.id)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Orçamento excluído.'); aoFechar(); aoMudar()
  }

  return (
    <Modal titulo={c.offline ? `Orçamento ${numeroProvisorio(c.id)} (sem internet)` : `Orçamento #${c.id}`} aoFechar={aoFechar} largo>
      {c.offline && <p className="faixa-offline pequena">Feito sem internet: guardado neste computador e sobe quando a internet voltar. Até lá dá para imprimir, mandar por WhatsApp e vender.</p>}
      <div className="detalhe-cab">
        <div><small>Situação</small><b><Situacao c={c} /></b></div>
        <div><small>Cliente</small><b>{nomeCliente(c)}</b></div>
        {telefone && <div><small>Telefone</small><b>{telefone}</b></div>}
        {c.veiculos && <div><small>Veículo</small><b>{c.veiculos.placa} {[c.veiculos.marca, c.veiculos.modelo].filter(Boolean).join(' ')}</b></div>}
        <div><small>Criado</small><b>{quando(c.criado_em)}</b></div>
        <div><small>Atendente</small><b>{c.vendedor?.nome || '—'}</b></div>
      </div>
      {c.status === 'perdida' && <p className="caixa-erro">Não virou venda{c.motivo_perda ? `: ${c.motivo_perda}` : ''}{c.fechada_em ? ` — ${quando(c.fechada_em)}` : ''}</p>}
      {c.status === 'vendida' && <p className="caixa-ok">Virou a venda #{c.venda_id ?? '—'}{c.fechada_em ? ` em ${quando(c.fechada_em)}` : ''}</p>}

      <div className="tabela-rolagem">
        <table className="tabela compacta">
          <thead><tr><th>Peça</th><th className="num">Qtd</th><th className="num">Preço</th>{admin && <th className="num">Margem</th>}<th className="num">Total</th><th className="num">Estoque hoje</th></tr></thead>
          <tbody>
            {c.cotacao_itens.map((i) => {
              const p = i.produto_id ? porId[i.produto_id] : null
              return (
                <tr key={i.id}>
                  <td>{i.codigo && <span className="codigo">{i.codigo}</span>} {i.descricao} {!i.produto_id && <span className="tag pedido-aberto">sem cadastro</span>}</td>
                  <td className="num">{qtd(i.quantidade)}</td>
                  <td className="num">{moeda(i.preco_unitario)}</td>
                  {admin && <td className="num"><Margem preco={Number(i.preco_unitario)} custo={p ? Number(p.custo || 0) : null} /></td>}
                  <td className="num">{moeda(Number(i.quantidade) * Number(i.preco_unitario))}</td>
                  <td className="num">{p ? <span className={'saldo' + (Number(p.estoque) < Number(i.quantidade) ? ' zerado' : '')}>{qtd(p.estoque)}</span> : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="totais-venda">
        <span>Subtotal {moeda(c.subtotal)}</span>
        {Number(c.desconto) > 0 && <span>Desconto − {moeda(c.desconto)}</span>}
        <b>Total {moeda(c.total)}</b>
      </div>
      {c.observacao && <p className="dica">Obs.: {c.observacao}</p>}

      {c.status === 'aberta' && (semCadastro.length > 0 || faltaEstoque.length > 0) && (
        <p className="dica aviso-cotacao">
          {semCadastro.length > 0 && <>⚠ {plural(semCadastro.length, 'item sem cadastro', 'itens sem cadastro')}: cadastre a peça e dê entrada no estoque antes de vender. </>}
          {faltaEstoque.length > 0 && <>⚠ Sem estoque suficiente hoje: {faltaEstoque.map((i) => i.codigo || i.descricao).join(', ')}.</>}
        </p>
      )}

      <div className="acoes-form quebra">
        {admin && !c.offline && <button className="btn perigo" onClick={excluir}>Excluir</button>}
        <span className="espaco" />
        <button className="btn" onClick={() => imprimirCotacao(paraMostrar(c))}>Imprimir</button>
        {telefone && <a className="btn" href={linkWhatsApp(telefone, textoCotacao(paraMostrar(c)))} target="_blank" rel="noreferrer">Enviar por WhatsApp</a>}
        {c.status === 'aberta' ? (
          <>
            {!c.offline && <button className="btn" onClick={aoEditar}>Editar</button>}
            {!c.offline && <button className="btn perigo" onClick={() => setPerdendo(true)}>Não virou venda</button>}
            <button className="btn primario entrada" onClick={() => {
              aoVender(c)
            }}>Virou venda →</button>
          </>
        ) : (
          <button className="btn" onClick={() => mudar({ status: 'aberta', motivo_perda: null, fechada_em: null, venda_id: null }, 'Orçamento reaberto.')}
            disabled={c.status === 'vendida' && !!c.venda_id}
            title={c.status === 'vendida' && c.venda_id ? 'Já gerou uma venda; para desfazer, cancele a venda.' : ''}>
            Reabrir
          </button>
        )}
      </div>
      {c.status === 'aberta' && (
        <p className="dica direita">“Virou venda” abre o Balcão com as peças deste orçamento — é só conferir e finalizar.</p>
      )}

      {perdendo && (
        <MotivoPerda aoFechar={() => setPerdendo(false)}
          aoConfirmar={(motivo) => { setPerdendo(false); mudar({ status: 'perdida', motivo_perda: motivo, fechada_em: new Date().toISOString() }, `Orçamento #${c.id} marcado como não vendido.`) }} />
      )}
    </Modal>
  )
}

function MotivoPerda({ aoFechar, aoConfirmar }) {
  const [motivo, setMotivo] = useState('')
  const [outro, setOutro] = useState('')
  const final = motivo === 'Outro' ? outro.trim() || 'Outro' : motivo
  return (
    <Modal titulo="Por que não virou venda?" aoFechar={aoFechar}>
      <div className="form">
        <div className="motivos-escolha">
          {MOTIVOS_PERDA.map((m) => (
            <button key={m} type="button" className={'forma' + (motivo === m ? ' ativa' : '')} onClick={() => setMotivo(m)}>{m}</button>
          ))}
        </div>
        {motivo === 'Outro' && <label>Qual?<input value={outro} onChange={(e) => setOutro(e.target.value)} autoFocus /></label>}
        <p className="dica">Saber o motivo ajuda a ver onde a loja está perdendo vendas (preço, falta de peça, prazo…).</p>
        <div className="acoes-form">
          <button className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario" disabled={!motivo} onClick={() => aoConfirmar(final)}>Confirmar</button>
        </div>
      </div>
    </Modal>
  )
}

function textoCotacao(c) {
  const itens = c.cotacao_itens.map((i) => `• ${qtd(i.quantidade)}× ${i.descricao} — ${moeda(Number(i.quantidade) * Number(i.preco_unitario))}`)
  const veic = c.veiculos ? `\nVeículo: ${[c.veiculos.placa, c.veiculos.marca, c.veiculos.modelo].filter(Boolean).join(' ')}` : ''
  return `Olá${c.contato_nome || c.clientes?.nome ? ', ' + (c.contato_nome || c.clientes?.nome) : ''}! Segue o orçamento #${c.id} da ${LOJA.nome}:${veic}\n\n${itens.join('\n')}` +
    (Number(c.desconto) > 0 ? `\nDesconto: − ${moeda(c.desconto)}` : '') +
    `\n*Total: ${moeda(c.total)}*` +
    (c.observacao ? `\nObs.: ${c.observacao}` : '') + `\n\n${LOJA.nome} · ${LOJA.telefone}`
}

export function imprimirCotacao(c) {
  const linhas = c.cotacao_itens.map((i) => `<tr><td>${escHTML(i.codigo || '')}</td><td>${escHTML(i.descricao)}</td><td class="num">${qtd(i.quantidade)}</td>
    <td class="num">${moeda(i.preco_unitario)}</td><td class="num">${moeda(Number(i.quantidade) * Number(i.preco_unitario))}</td></tr>`).join('')
  imprimirHTML(`
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #000;padding-bottom:8px;margin-bottom:10px">
      <div><h2>${escHTML(LOJA.nome)}</h2><div class="muted">${escHTML([LOJA.razaoSocial, LOJA.documento].filter(Boolean).join(' · '))}</div>
        <div class="muted">${escHTML(LOJA.endereco)}</div><div class="muted">${escHTML(LOJA.telefone)}</div></div>
      <div style="text-align:right"><h2>ORÇAMENTO #${c.id}</h2><div>${escHTML(quando(c.criado_em))}</div>
</div>
    </div>
    <p><b>Cliente:</b> ${escHTML(nomeCliente(c))}${c.contato_telefone || c.clientes?.telefone ? ' · ' + escHTML(c.contato_telefone || c.clientes?.telefone) : ''}
      ${enderecoCliente(c.clientes) ? `<br><b>Endereço:</b> ${escHTML(enderecoCliente(c.clientes))}` : ''}
      ${c.veiculos ? `<br><b>Veículo:</b> ${escHTML([c.veiculos.placa, c.veiculos.marca, c.veiculos.modelo, c.veiculos.ano, c.veiculos.chassi && 'Chassi ' + c.veiculos.chassi, c.veiculos.serie_motor && 'Motor ' + c.veiculos.serie_motor].filter(Boolean).join(' · '))}` : ''}</p>
    <table><thead><tr><th>Código</th><th>Descrição</th><th class="num">Qtd</th><th class="num">Preço un.</th><th class="num">Total</th></tr></thead><tbody>${linhas}</tbody></table>
    <table style="width:auto;margin-left:auto;margin-top:8px">
      <tr><td>Subtotal</td><td class="num">${moeda(c.subtotal)}</td></tr>
      ${Number(c.desconto) > 0 ? `<tr><td>Desconto</td><td class="num">− ${moeda(c.desconto)}</td></tr>` : ''}
      <tr><td><b>TOTAL</b></td><td class="num"><b>${moeda(c.total)}</b></td></tr>
    </table>
    ${c.observacao ? `<p><b>Obs.:</b> ${escHTML(c.observacao)}</p>` : ''}
    <p class="muted" style="margin-top:24px">Orçamento sujeito à disponibilidade de estoque. Atendente: ${escHTML(c.vendedor?.nome || '')}</p>`,
  { titulo: `Orçamento ${c.id}` })
}
