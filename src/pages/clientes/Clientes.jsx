/*
 * Clientes.jsx
 * ============
 * CLIENTES e VEÍCULOS: cadastro de frotas, placas e o histórico de peças compradas
 * por cliente e por veículo (clique em "Histórico" no veículo para filtrar).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { mensagemErro } from '../../lib/supabase.js'
import { comCache, useConexao, clientesPendentes } from '../../lib/offline.js'
import Modal from '../../components/ui/Modal.jsx'
import ClienteForm from '../../components/ClienteForm.jsx'
import VeiculoForm from '../../components/VeiculoForm.jsx'
import { DetalheVenda } from '../../components/DetalheVenda.jsx'

import { normalizar, soAlfanum } from '../../lib/busca.js'
import { FORMAS_PAGAMENTO } from '../../lib/regras.js'

import { listarClientes, listarVeiculos } from '../../lib/api/clientes.js'

import { listarEquipe } from '../../lib/api/equipe.js'
import DetalheCliente from './DetalheCliente.jsx'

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
      const [clientesLista, veiculosLista, equipeLista] = await Promise.all([
        comCache('clientes-todos', () => listarClientes()),
        comCache('veiculos-todos', () => listarVeiculos()),
        comCache('equipe', async () => {
          const resposta = await listarEquipe()
          if (resposta.error) throw resposta.error
          return resposta.data
        }),
      ])
      setClientes(clientesLista)
      setVeiculos(veiculosLista)
      setEquipe(equipeLista || [])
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
