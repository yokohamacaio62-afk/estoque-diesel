/*
 * Clientes.jsx
 * ============
 * CLIENTES e VEÍCULOS: cadastro de frotas, placas e o histórico de peças compradas
 * por cliente e por veículo (clique em "Histórico" no veículo para filtrar).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase, buscarTudo, mensagemErro } from '../lib/supabase.js'
import { comCache, useConexao, clientesPendentes } from '../lib/offline.js'
import Modal from '../components/Modal.jsx'
import ClienteForm, { VeiculoForm } from '../components/ClienteForm.jsx'
import { DetalheVenda } from '../components/DetalheVenda.jsx'
import { moeda, qtd, plural } from '../lib/formatos.js'
import { quando, hojeISO } from '../lib/datas.js'
import { normalizar, soAlfanum } from '../lib/busca.js'
import { FORMAS_PAGAMENTO } from '../lib/regras.js'
import { enderecoCliente } from '../lib/documentos.js'

export default function Clientes({ admin, perfil, toasts, irPara }) {
  const [clientes, setClientes] = useState(null)
  const [veiculos, setVeiculos] = useState([])
  const [equipe, setEquipe] = useState([])
  const [vendedor, setVendedor] = useState('') // '' = todos · 'meus' · id do vendedor · 'sem'
  const [busca, setBusca] = useState('')
  const [inativos, setInativos] = useState(false)
  const [novo, setNovo] = useState(false)
  const [aberto, setAberto] = useState(null)
  const { fila } = useConexao()
  const pendentes = useMemo(() => clientesPendentes(fila), [fila]) // cadastrados sem internet, ainda não enviados

  const carregar = useCallback(async () => {
    try {
      const [clientesLista, veiculosLista, pendentesLista] = await Promise.all([
        comCache('clientes-todos', () => buscarTudo(() => supabase.from('clientes').select('*').order('nome'))),
        comCache('veiculos-todos', () => buscarTudo(() => supabase.from('veiculos').select('*').order('placa'))),
        comCache('equipe', async () => {
          const resposta = await supabase.from('perfis').select('id, nome, ativo').order('nome')
          if (resposta.error) throw resposta.error
          return resposta.data
        }),
      ])
      setClientes(clientesLista)
      setVeiculos(veiculosLista)
      setEquipe(pendentesLista || [])
    } catch (erro) {
      toasts.erro(mensagemErro(erro))
      setClientes([])
    }
  }, [toasts])
  useEffect(() => {
    carregar()
  }, [carregar])

  const veicPorCliente = useMemo(() => {
    const veiculosPorCliente = {}
    ;[...pendentes.veiculos, ...veiculos].forEach((v) => {
      ;(veiculosPorCliente[v.cliente_id] ||= []).push(v)
    })
    return veiculosPorCliente
  }, [veiculos, pendentes])

  const nomeVendedor = useMemo(() => Object.fromEntries(equipe.map((p) => [p.id, p.nome])), [equipe])

  const filtrados = useMemo(() => {
    if (!clientes) return []
    const termo = normalizar(busca).trim()
    const termoCodigo = soAlfanum(busca)
    return [...pendentes.clientes, ...clientes].filter((cliente) => {
      if (!inativos && !cliente.ativo) return false
      if (vendedor === 'meus' && cliente.vendedor_id !== perfil?.id) return false
      if (vendedor === 'sem' && cliente.vendedor_id) return false
      if (vendedor && !['meus', 'sem'].includes(vendedor) && cliente.vendedor_id !== vendedor) return false
      if (!termo) return true
      const veiculosDoCliente = veicPorCliente[cliente.id] || []
      return (
        normalizar(
          [
            cliente.nome,
            cliente.documento,
            cliente.telefone,
            cliente.cidade,
            cliente.bairro,
            cliente.contato,
            cliente.ie,
            ...veiculosDoCliente.map((v) => `${v.marca} ${v.modelo} ${v.serie_motor}`),
          ].join(' '),
        ).includes(termo) ||
        (termoCodigo.length >= 2 &&
          veiculosDoCliente.some(
            (v) =>
              soAlfanum(v.placa).includes(termoCodigo) ||
              (termoCodigo.length >= 4 && soAlfanum(v.chassi).includes(termoCodigo)),
          ))
      )
    })
  }, [clientes, busca, inativos, veicPorCliente, vendedor, perfil?.id, pendentes])

  return (
    <section>
      <header className="topo-pagina">
        <div>
          <h1>Clientes</h1>
          <p className="sub-titulo">Empresas, frotas e veículos — com histórico de peças por veículo</p>
        </div>
        <div className="botoes-topo">
          <button className="btn primario" onClick={() => setNovo(true)}>
            + Novo cliente
          </button>
        </div>
      </header>

      <div className="filtros">
        <input
          className="busca"
          type="search"
          placeholder="Buscar por nome, CNPJ, telefone, placa ou modelo…"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          autoFocus
        />
        <select value={vendedor} onChange={(e) => setVendedor(e.target.value)} title="Vendedor responsável">
          <option value="">Todos os vendedores</option>
          <option value="meus">Meus clientes</option>
          <option value="sem">Sem vendedor</option>
          {equipe
            .filter((p) => p.ativo)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome || 'sem nome'}
              </option>
            ))}
        </select>
        <label className="check">
          <input type="checkbox" checked={inativos} onChange={(e) => setInativos(e.target.checked)} /> Mostrar inativos
        </label>
      </div>

      {!clientes ? (
        <p>Carregando…</p>
      ) : filtrados.length === 0 ? (
        <div className="vazio">
          {clientes.length
            ? 'Nenhum cliente encontrado.'
            : 'Nenhum cliente cadastrado ainda. Clique em + Novo cliente.'}
        </div>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead>
              <tr>
                <th>Cliente</th>
                <th>CNPJ / CPF</th>
                <th>Contato</th>
                <th>Vendedor</th>
                <th>Veículos</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((cliente) => {
                const veiculosDoCliente = veicPorCliente[cliente.id] || []
                return (
                  <tr key={cliente.id} className={!cliente.ativo ? 'inativo' : ''}>
                    <td data-r="Cliente" className="col-desc">
                      <strong>{cliente.nome}</strong>
                      {cliente.offline && (
                        <span
                          className="tag pedido-aberto"
                          title="Cadastrado sem internet; sobe quando a internet voltar"
                        >
                          aguardando envio
                        </span>
                      )}
                      {cliente.prazo_liberado && (
                        <span className="tag entrada" title="Liberado para comprar a prazo">
                          a prazo
                        </span>
                      )}
                      {cliente.cidade && (
                        <small className="sub">{[cliente.cidade, cliente.uf].filter(Boolean).join(' - ')}</small>
                      )}
                    </td>
                    <td data-r="CNPJ/CPF" className="mono">
                      {cliente.documento}
                    </td>
                    <td data-r="Contato">
                      {cliente.contato && <strong>{cliente.contato}</strong>}
                      {cliente.contato && cliente.telefone ? (
                        <small className="sub">{cliente.telefone}</small>
                      ) : (
                        cliente.telefone
                      )}
                      {cliente.email && <small className="sub">{cliente.email}</small>}
                    </td>
                    <td data-r="Vendedor">{nomeVendedor[cliente.vendedor_id] || <span className="txt-sub">—</span>}</td>
                    <td data-r="Veículos">
                      <div className="placas">
                        {veiculosDoCliente.slice(0, 4).map((v) => (
                          <span key={v.id} className="placa" title={v.modelo}>
                            {v.placa || v.modelo}
                          </span>
                        ))}
                        {veiculosDoCliente.length > 4 && (
                          <small className="txt-sub">+{veiculosDoCliente.length - 4}</small>
                        )}
                      </div>
                    </td>
                    <td className="acoes">
                      {cliente.offline ? (
                        <small className="txt-sub">sem internet</small>
                      ) : (
                        <button className="btn mini" onClick={() => setAberto(cliente)}>
                          Abrir
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {novo && (
        <ClienteForm
          toasts={toasts}
          admin={admin}
          aoFechar={() => setNovo(false)}
          aoSalvar={(c) => {
            setNovo(false)
            carregar()
            if (c && !c.offline) setAberto(c)
          }}
        />
      )}
      {aberto && (
        <DetalheCliente
          cliente={clientes.find((c) => c.id === aberto.id) || aberto}
          veiculos={veicPorCliente[aberto.id] || []}
          admin={admin}
          toasts={toasts}
          nomeVendedor={nomeVendedor}
          irPara={irPara}
          aoFechar={() => setAberto(null)}
          recarregar={carregar}
        />
      )}
    </section>
  )
}

function DetalheCliente({ cliente, veiculos, admin, toasts, aoFechar, recarregar, nomeVendedor = {}, irPara }) {
  const [editando, setEditando] = useState(false)
  const [veicForm, setVeicForm] = useState(null) // veiculo | 'novo'
  const [filtroVeic, setFiltroVeic] = useState('')
  const [vendas, setVendas] = useState(null)
  const [vendaAberta, setVendaAberta] = useState(null)

  const carregarVendas = useCallback(async () => {
    const { data, error } = await supabase
      .from('vendas')
      .select(
        '*, clientes(nome, documento), veiculos(placa, marca, modelo, chassi), vendedor:perfis!vendas_usuario_id_fkey(nome), ' +
          'venda_itens(id, quantidade, preco_unitario, custo_unitario, produtos(codigo, descricao, unidade))',
      )
      .eq('cliente_id', cliente.id)
      .order('criado_em', { ascending: false })
      .limit(300)
    if (error) toasts.erro(mensagemErro(error))
    setVendas(data || [])
  }, [cliente.id, toasts])
  useEffect(() => {
    carregarVendas()
  }, [carregarVendas])

  // Contas a receber em aberto deste cliente
  const [aReceber, setAReceber] = useState(null)
  useEffect(() => {
    supabase
      .from('contas_receber')
      .select('valor, valor_pago, vencimento')
      .eq('cliente_id', cliente.id)
      .eq('status', 'aberta')
      .then(({ data }) => {
        const vendasDoCliente = data || []
        const hoje = hojeISO()
        setAReceber({
          total: vendasDoCliente.reduce((s, x) => s + Number(x.valor) - Number(x.valor_pago), 0),
          atrasado: vendasDoCliente
            .filter((x) => x.vencimento < hoje)
            .reduce((s, x) => s + Number(x.valor) - Number(x.valor_pago), 0),
          qtd: vendasDoCliente.length,
        })
      })
  }, [cliente.id, vendas])

  const lista = (vendas || []).filter((v) => !filtroVeic || String(v.veiculo_id) === filtroVeic)
  const concluidas = lista.filter((v) => v.status === 'concluida')
  const totalGasto = concluidas.reduce((s, v) => s + Number(v.total), 0)

  // peças por veículo (todas as vendas concluídas do filtro)
  const pecas = useMemo(() => {
    const porPeca = {}
    concluidas.forEach((venda) =>
      (venda.venda_itens || []).forEach((i) => {
        const codigo = i.produtos?.codigo
        porPeca[codigo] ||= { codigo, descricao: i.produtos?.descricao, qtd: 0, ultima: venda.criado_em, vezes: 0 }
        porPeca[codigo].qtd += Number(i.quantidade)
        porPeca[codigo].vezes++
        if (venda.criado_em > porPeca[codigo].ultima) porPeca[codigo].ultima = venda.criado_em
      }),
    )
    return Object.values(porPeca).sort((a, b) => b.ultima.localeCompare(a.ultima))
  }, [concluidas])

  return (
    <Modal titulo={cliente.nome} aoFechar={aoFechar} largo>
      <div className="detalhe-cab">
        <div>
          <small>CNPJ / CPF</small>
          <b>{cliente.documento || '—'}</b>
        </div>
        <div>
          <small>Telefone</small>
          <b>{cliente.telefone || '—'}</b>
        </div>
        <div>
          <small>Cidade</small>
          <b>{[cliente.cidade, cliente.uf].filter(Boolean).join(' - ') || '—'}</b>
        </div>
        <div>
          <small>Total comprado</small>
          <b>{moeda(totalGasto)}</b>
        </div>
        <div>
          <button className="btn mini" onClick={() => setEditando(true)}>
            Editar dados
          </button>
        </div>
      </div>
      <div className="detalhe-cab">
        <div>
          <small>Contato</small>
          <b>{cliente.contato || '—'}</b>
        </div>
        <div>
          <small>Inscrição estadual</small>
          <b>{cliente.ie || '—'}</b>
        </div>
        <div>
          <small>Vendedor</small>
          <b>{nomeVendedor[cliente.vendedor_id] || '—'}</b>
        </div>
        <div>
          <small>A prazo</small>
          <b>
            {cliente.prazo_liberado
              ? `${cliente.prazo_dias} dias${cliente.limite_credito != null ? ' · limite ' + moeda(cliente.limite_credito) : ''}`
              : 'não liberado'}
          </b>
        </div>
        {aReceber && aReceber.qtd > 0 && (
          <div>
            <small>Deve</small>
            <b className={aReceber.atrasado > 0 ? 'txt-erro' : ''}>
              {moeda(aReceber.total)}
              {aReceber.atrasado > 0 && ` (${moeda(aReceber.atrasado)} atrasado)`}
            </b>
          </div>
        )}
        {aReceber && aReceber.qtd > 0 && irPara && (
          <div>
            <button
              className="btn mini"
              onClick={() => {
                aoFechar()
                irPara('receber')
              }}
            >
              Ver contas a receber
            </button>
          </div>
        )}
      </div>
      {enderecoCliente(cliente) && (
        <p className="dica">
          Endereço: {enderecoCliente(cliente)}
          {cliente.pais && cliente.pais !== 'Brasil' ? ` — ${cliente.pais}` : ''}
        </p>
      )}
      {cliente.observacoes && <p className="dica">Obs.: {cliente.observacoes}</p>}

      <h3 className="titulo-secao">
        Veículos{' '}
        <button className="btn mini" onClick={() => setVeicForm('novo')}>
          + Veículo
        </button>
      </h3>
      {veiculos.length === 0 ? (
        <p className="dica">Nenhum veículo cadastrado.</p>
      ) : (
        <div className="veiculos-lista">
          {veiculos.map((veiculo) => (
            <div
              key={veiculo.id}
              className={
                'veiculo-card' +
                (String(veiculo.id) === filtroVeic ? ' ativo' : '') +
                (!veiculo.ativo ? ' inativo' : '')
              }
            >
              <span className="placa">{veiculo.placa || 's/ placa'}</span>
              <div>
                <strong>{[veiculo.marca, veiculo.modelo].filter(Boolean).join(' ') || 'sem modelo'}</strong>
                <small className="sub">
                  {[
                    veiculo.versao,
                    veiculo.ano,
                    veiculo.cor,
                    veiculo.chassi && 'chassi ' + veiculo.chassi,
                    veiculo.serie_motor && 'motor ' + veiculo.serie_motor,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </div>
              <button
                className="btn mini"
                onClick={() => setFiltroVeic(String(veiculo.id) === filtroVeic ? '' : String(veiculo.id))}
              >
                {String(veiculo.id) === filtroVeic ? 'Ver todos' : 'Histórico'}
              </button>
              <button className="btn mini" onClick={() => setVeicForm(veiculo)}>
                Editar
              </button>
            </div>
          ))}
        </div>
      )}

      <h3 className="titulo-secao">
        Peças compradas{' '}
        {filtroVeic && (
          <>
            — <span className="placa">{veiculos.find((v) => String(v.id) === filtroVeic)?.placa}</span>
          </>
        )}
      </h3>
      {!vendas ? (
        <p>Carregando…</p>
      ) : pecas.length === 0 ? (
        <p className="dica">Nenhuma compra registrada.</p>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela compacta">
            <thead>
              <tr>
                <th>Peça</th>
                <th className="num">Qtd total</th>
                <th className="num">Vezes</th>
                <th>Última compra</th>
              </tr>
            </thead>
            <tbody>
              {pecas.map((peca) => (
                <tr key={peca.codigo}>
                  <td>
                    <span className="codigo">{peca.codigo}</span> {peca.descricao}
                  </td>
                  <td className="num">{qtd(peca.qtd)}</td>
                  <td className="num">{peca.vezes}</td>
                  <td>{quando(peca.ultima)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h3 className="titulo-secao">Vendas ({lista.length})</h3>
      {vendas && lista.length > 0 && (
        <div className="tabela-rolagem">
          <table className="tabela compacta">
            <thead>
              <tr>
                <th>Nº</th>
                <th>Data</th>
                <th>Veículo</th>
                <th>Itens</th>
                <th>Pagamento</th>
                <th className="num">Total</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {lista.map((item) => (
                <tr key={item.id} className={item.status === 'cancelada' ? 'inativo' : ''}>
                  <td className="mono">#{item.id}</td>
                  <td>{quando(item.criado_em)}</td>
                  <td>{item.veiculos?.placa}</td>
                  <td>{plural(item.venda_itens?.length || 0, 'item', 'itens')}</td>
                  <td>{FORMAS_PAGAMENTO[item.forma_pagamento]}</td>
                  <td className="num">
                    {moeda(item.total)}
                    {item.status === 'cancelada' && <small className="sub txt-erro">cancelada</small>}
                  </td>
                  <td className="acoes">
                    <button className="btn mini" onClick={() => setVendaAberta(item)}>
                      Ver
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editando && (
        <ClienteForm
          cliente={cliente}
          admin={admin}
          toasts={toasts}
          aoFechar={() => setEditando(false)}
          aoSalvar={(c) => {
            setEditando(false)
            recarregar()
            if (!c) aoFechar()
          }}
        />
      )}
      {veicForm && (
        <VeiculoForm
          veiculo={veicForm === 'novo' ? null : veicForm}
          clienteId={cliente.id}
          admin={admin}
          toasts={toasts}
          aoFechar={() => setVeicForm(null)}
          aoSalvar={() => {
            setVeicForm(null)
            recarregar()
          }}
        />
      )}
      {vendaAberta && (
        <DetalheVenda
          venda={vendaAberta}
          admin={admin}
          toasts={toasts}
          aoFechar={() => setVendaAberta(null)}
          aoCancelar={() => {
            setVendaAberta(null)
            carregarVendas()
          }}
        />
      )}
    </Modal>
  )
}
