/*
 * Clientes.jsx
 * ============
 * CLIENTES e VEÍCULOS: cadastro de frotas, placas e o histórico de peças compradas
 * por cliente e por veículo (clique em "Histórico" no veículo para filtrar).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase, buscarTudo, mensagemErro } from '../supabase.js'
import Modal from '../components/Modal.jsx'
import ClienteForm, { VeiculoForm } from '../components/ClienteForm.jsx'
import { DetalheVenda } from './Balcao.jsx'
import { moeda, qtd, quando, normalizar, soAlfanum, plural, FORMAS_PAGAMENTO, enderecoCliente } from '../util.js'

export default function Clientes({ admin, toasts }) {
  const [clientes, setClientes] = useState(null)
  const [veiculos, setVeiculos] = useState([])
  const [busca, setBusca] = useState('')
  const [inativos, setInativos] = useState(false)
  const [novo, setNovo] = useState(false)
  const [aberto, setAberto] = useState(null)

  const carregar = useCallback(async () => {
    try {
      const [c, v] = await Promise.all([
        buscarTudo(() => supabase.from('clientes').select('*').order('nome')),
        buscarTudo(() => supabase.from('veiculos').select('*').order('placa')),
      ])
      setClientes(c); setVeiculos(v)
    } catch (e) { toasts.erro(mensagemErro(e)); setClientes([]) }
  }, [toasts])
  useEffect(() => { carregar() }, [carregar])

  const veicPorCliente = useMemo(() => {
    const m = {}
    veiculos.forEach((v) => { (m[v.cliente_id] ||= []).push(v) })
    return m
  }, [veiculos])

  const filtrados = useMemo(() => {
    if (!clientes) return []
    const t = normalizar(busca).trim()
    const tc = soAlfanum(busca)
    return clientes.filter((c) => {
      if (!inativos && !c.ativo) return false
      if (!t) return true
      const vs = veicPorCliente[c.id] || []
      return normalizar([c.nome, c.documento, c.telefone, c.cidade, c.bairro, ...vs.map((v) => `${v.marca} ${v.modelo} ${v.serie_motor}`)].join(' ')).includes(t) ||
        (tc.length >= 2 && vs.some((v) => soAlfanum(v.placa).includes(tc) || (tc.length >= 4 && soAlfanum(v.chassi).includes(tc))))
    })
  }, [clientes, busca, inativos, veicPorCliente])

  return (
    <section>
      <header className="topo-pagina">
        <div>
          <h1>Clientes</h1>
          <p className="sub-titulo">Empresas, frotas e veículos — com histórico de peças por veículo</p>
        </div>
        <div className="botoes-topo">
          <button className="btn primario" onClick={() => setNovo(true)}>+ Novo cliente</button>
        </div>
      </header>

      <div className="filtros">
        <input className="busca" type="search" placeholder="Buscar por nome, CNPJ, telefone, placa ou modelo…"
          value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus />
        <label className="check"><input type="checkbox" checked={inativos} onChange={(e) => setInativos(e.target.checked)} /> Mostrar inativos</label>
      </div>

      {!clientes ? <p>Carregando…</p> : filtrados.length === 0 ? (
        <div className="vazio">{clientes.length ? 'Nenhum cliente encontrado.' : 'Nenhum cliente cadastrado ainda. Clique em + Novo cliente.'}</div>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead><tr><th>Cliente</th><th>CNPJ / CPF</th><th>Contato</th><th>Veículos</th><th></th></tr></thead>
            <tbody>
              {filtrados.map((c) => {
                const vs = veicPorCliente[c.id] || []
                return (
                  <tr key={c.id} className={!c.ativo ? 'inativo' : ''}>
                    <td data-r="Cliente" className="col-desc"><strong>{c.nome}</strong>{c.cidade && <small className="sub">{c.cidade}</small>}</td>
                    <td data-r="CNPJ/CPF" className="mono">{c.documento}</td>
                    <td data-r="Contato">{c.telefone}{c.email && <small className="sub">{c.email}</small>}</td>
                    <td data-r="Veículos">
                      <div className="placas">
                        {vs.slice(0, 4).map((v) => <span key={v.id} className="placa" title={v.modelo}>{v.placa || v.modelo}</span>)}
                        {vs.length > 4 && <small className="txt-sub">+{vs.length - 4}</small>}
                      </div>
                    </td>
                    <td className="acoes"><button className="btn mini" onClick={() => setAberto(c)}>Abrir</button></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {novo && (
        <ClienteForm toasts={toasts} admin={admin} aoFechar={() => setNovo(false)}
          aoSalvar={(c) => { setNovo(false); carregar(); if (c) setAberto(c) }} />
      )}
      {aberto && (
        <DetalheCliente cliente={clientes.find((c) => c.id === aberto.id) || aberto}
          veiculos={veicPorCliente[aberto.id] || []} admin={admin} toasts={toasts}
          aoFechar={() => setAberto(null)} recarregar={carregar} />
      )}
    </section>
  )
}

function DetalheCliente({ cliente, veiculos, admin, toasts, aoFechar, recarregar }) {
  const [editando, setEditando] = useState(false)
  const [veicForm, setVeicForm] = useState(null) // veiculo | 'novo'
  const [filtroVeic, setFiltroVeic] = useState('')
  const [vendas, setVendas] = useState(null)
  const [vendaAberta, setVendaAberta] = useState(null)

  const carregarVendas = useCallback(async () => {
    const { data, error } = await supabase.from('vendas')
      .select('*, clientes(nome, documento), veiculos(placa, marca, modelo, chassi), vendedor:perfis!vendas_usuario_id_fkey(nome), ' +
        'venda_itens(id, quantidade, preco_unitario, custo_unitario, produtos(codigo, descricao, unidade))')
      .eq('cliente_id', cliente.id).order('criado_em', { ascending: false }).limit(300)
    if (error) toasts.erro(mensagemErro(error))
    setVendas(data || [])
  }, [cliente.id, toasts])
  useEffect(() => { carregarVendas() }, [carregarVendas])

  const lista = (vendas || []).filter((v) => !filtroVeic || String(v.veiculo_id) === filtroVeic)
  const concluidas = lista.filter((v) => v.status === 'concluida')
  const totalGasto = concluidas.reduce((s, v) => s + Number(v.total), 0)

  // peças por veículo (todas as vendas concluídas do filtro)
  const pecas = useMemo(() => {
    const m = {}
    concluidas.forEach((v) => (v.venda_itens || []).forEach((i) => {
      const k = i.produtos?.codigo
      m[k] ||= { codigo: k, descricao: i.produtos?.descricao, qtd: 0, ultima: v.criado_em, vezes: 0 }
      m[k].qtd += Number(i.quantidade); m[k].vezes++
      if (v.criado_em > m[k].ultima) m[k].ultima = v.criado_em
    }))
    return Object.values(m).sort((a, b) => b.ultima.localeCompare(a.ultima))
  }, [concluidas])

  return (
    <Modal titulo={cliente.nome} aoFechar={aoFechar} largo>
      <div className="detalhe-cab">
        <div><small>CNPJ / CPF</small><b>{cliente.documento || '—'}</b></div>
        <div><small>Telefone</small><b>{cliente.telefone || '—'}</b></div>
        <div><small>Cidade</small><b>{[cliente.cidade, cliente.uf].filter(Boolean).join(' - ') || '—'}</b></div>
        <div><small>Total comprado</small><b>{moeda(totalGasto)}</b></div>
        <div><button className="btn mini" onClick={() => setEditando(true)}>Editar dados</button></div>
      </div>
      {enderecoCliente(cliente) && <p className="dica">Endereço: {enderecoCliente(cliente)}</p>}
      {cliente.observacoes && <p className="dica">Obs.: {cliente.observacoes}</p>}

      <h3 className="titulo-secao">Veículos <button className="btn mini" onClick={() => setVeicForm('novo')}>+ Veículo</button></h3>
      {veiculos.length === 0 ? <p className="dica">Nenhum veículo cadastrado.</p> : (
        <div className="veiculos-lista">
          {veiculos.map((v) => (
            <div key={v.id} className={'veiculo-card' + (String(v.id) === filtroVeic ? ' ativo' : '') + (!v.ativo ? ' inativo' : '')}>
              <span className="placa">{v.placa || 's/ placa'}</span>
              <div><strong>{[v.marca, v.modelo].filter(Boolean).join(' ') || 'sem modelo'}</strong><small className="sub">{[v.versao, v.ano, v.cor, v.chassi && 'chassi ' + v.chassi, v.serie_motor && 'motor ' + v.serie_motor].filter(Boolean).join(' · ')}</small></div>
              <button className="btn mini" onClick={() => setFiltroVeic(String(v.id) === filtroVeic ? '' : String(v.id))}>
                {String(v.id) === filtroVeic ? 'Ver todos' : 'Histórico'}
              </button>
              <button className="btn mini" onClick={() => setVeicForm(v)}>Editar</button>
            </div>
          ))}
        </div>
      )}

      <h3 className="titulo-secao">
        Peças compradas {filtroVeic && <>— <span className="placa">{veiculos.find((v) => String(v.id) === filtroVeic)?.placa}</span></>}
      </h3>
      {!vendas ? <p>Carregando…</p> : pecas.length === 0 ? <p className="dica">Nenhuma compra registrada.</p> : (
        <div className="tabela-rolagem">
          <table className="tabela compacta">
            <thead><tr><th>Peça</th><th className="num">Qtd total</th><th className="num">Vezes</th><th>Última compra</th></tr></thead>
            <tbody>
              {pecas.map((p) => (
                <tr key={p.codigo}><td><span className="codigo">{p.codigo}</span> {p.descricao}</td>
                  <td className="num">{qtd(p.qtd)}</td><td className="num">{p.vezes}</td><td>{quando(p.ultima)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h3 className="titulo-secao">Vendas ({lista.length})</h3>
      {vendas && lista.length > 0 && (
        <div className="tabela-rolagem">
          <table className="tabela compacta">
            <thead><tr><th>Nº</th><th>Data</th><th>Veículo</th><th>Itens</th><th>Pagamento</th><th className="num">Total</th><th></th></tr></thead>
            <tbody>
              {lista.map((v) => (
                <tr key={v.id} className={v.status === 'cancelada' ? 'inativo' : ''}>
                  <td className="mono">#{v.id}</td><td>{quando(v.criado_em)}</td>
                  <td>{v.veiculos?.placa}</td>
                  <td>{plural(v.venda_itens?.length || 0, 'item', 'itens')}</td>
                  <td>{FORMAS_PAGAMENTO[v.forma_pagamento]}</td>
                  <td className="num">{moeda(v.total)}{v.status === 'cancelada' && <small className="sub txt-erro">cancelada</small>}</td>
                  <td className="acoes"><button className="btn mini" onClick={() => setVendaAberta(v)}>Ver</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editando && (
        <ClienteForm cliente={cliente} admin={admin} toasts={toasts} aoFechar={() => setEditando(false)}
          aoSalvar={(c) => { setEditando(false); recarregar(); if (!c) aoFechar() }} />
      )}
      {veicForm && (
        <VeiculoForm veiculo={veicForm === 'novo' ? null : veicForm} clienteId={cliente.id} admin={admin} toasts={toasts}
          aoFechar={() => setVeicForm(null)} aoSalvar={() => { setVeicForm(null); recarregar() }} />
      )}
      {vendaAberta && (
        <DetalheVenda venda={vendaAberta} admin={admin} toasts={toasts} aoFechar={() => setVendaAberta(null)}
          aoCancelar={() => { setVendaAberta(null); carregarVendas() }} />
      )}
    </Modal>
  )
}
