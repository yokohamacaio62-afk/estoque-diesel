/*
 * SeletorCliente.jsx
 * ==================
 * Campo para escolher CLIENTE e/ou VEÍCULO (Balcão e Cotações).
 * Busca por nome, CNPJ, telefone, placa, modelo ou chassi. Permite cadastrar cliente
 * na hora e, se for uma placa nova, oferece consultar na base nacional.
 * Sem internet: usa a cópia guardada e mostra também os clientes cadastrados offline (ainda não enviados).
 */
import { useEffect, useMemo, useState } from 'react'
import { supabase, buscarTudo, mensagemErro } from '../lib/supabase.js'
import { normalizar, soAlfanum } from '../lib/busca.js'
import { comCache, useConexao, clientesPendentes } from '../lib/offline.js'
import ClienteForm from './ClienteForm.jsx'
import { placaValida, limparPlaca } from '../lib/documentos.js'

// Escolhe cliente e/ou veículo (busca por nome, CNPJ, placa ou chassi).
// valor = { cliente, veiculo }
export default function SeletorCliente({ valor, aoMudar, toasts, aoConsultarPlaca }) {
  const [clientes, setClientes] = useState([])
  const [veiculos, setVeiculos] = useState([])
  const [texto, setTexto] = useState('')
  const [aberto, setAberto] = useState(false)
  const [novo, setNovo] = useState(false)
  const { fila } = useConexao()
  const pendentes = useMemo(() => clientesPendentes(fila), [fila])

  async function carregar() {
    try {
      const [clientesLista, veiculosLista] = await Promise.all([
        comCache('clientes-ativos', () =>
          buscarTudo(() => supabase.from('clientes').select('*').eq('ativo', true).order('nome')),
        ),
        comCache('veiculos-ativos', () =>
          buscarTudo(() => supabase.from('veiculos').select('*').eq('ativo', true).order('placa')),
        ),
      ])
      setClientes(clientesLista)
      setVeiculos(veiculosLista)
    } catch (erro) {
      toasts.erro(mensagemErro(erro))
    }
  }
  useEffect(() => {
    carregar()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const opcoes = useMemo(() => {
    const termo = normalizar(texto).trim()
    const termoCodigo = soAlfanum(texto)
    if (!termo) return []
    const todosClientes = [...pendentes.clientes, ...clientes]
    const porId = Object.fromEntries(todosClientes.map((c) => [c.id, c]))
    const todosVeiculos = [...pendentes.veiculos, ...veiculos]
      .filter(
        (veiculo) =>
          (termoCodigo.length >= 2 && soAlfanum(veiculo.placa).includes(termoCodigo)) ||
          (termoCodigo.length >= 4 && soAlfanum(veiculo.chassi).includes(termoCodigo)) ||
          normalizar([veiculo.marca, veiculo.modelo, veiculo.serie_motor].join(' ')).includes(termo) ||
          normalizar(porId[veiculo.cliente_id]?.nome).includes(termo),
      )
      .slice(0, 6)
      .map((v) => ({ tipo: 'veiculo', veiculo: v, cliente: porId[v.cliente_id] || null }))
    const clientesEncontrados = todosClientes
      .filter(
        (cliente) =>
          normalizar([cliente.nome, cliente.documento, cliente.telefone].join(' ')).includes(termo) ||
          (termoCodigo.length >= 3 && soAlfanum(cliente.documento).includes(termoCodigo)),
      )
      .slice(0, 6)
      .map((c) => ({ tipo: 'cliente', cliente: c, veiculo: null }))
    return [...todosVeiculos, ...clientesEncontrados]
  }, [texto, clientes, veiculos, pendentes])

  const escolher = (o) => {
    aoMudar({ cliente: o.cliente, veiculo: o.veiculo })
    setTexto('')
    setAberto(false)
  }

  if (valor?.cliente || valor?.veiculo) {
    return (
      <div className="cliente-escolhido">
        <div>
          <strong>{valor.cliente?.nome || 'Sem cliente'}</strong>
          {valor.veiculo && (
            <small className="sub">
              <span className="placa">{valor.veiculo.placa || 's/ placa'}</span>{' '}
              {[valor.veiculo.marca, valor.veiculo.modelo].filter(Boolean).join(' ')}
              {valor.veiculo.chassi ? ` · chassi ${valor.veiculo.chassi}` : ''}
            </small>
          )}
        </div>
        <button type="button" className="btn mini" onClick={() => aoMudar({ cliente: null, veiculo: null })}>
          Trocar
        </button>
      </div>
    )
  }

  return (
    <div className="busca-peca">
      <input
        type="search"
        value={texto}
        placeholder="Cliente, CNPJ, placa ou chassi (opcional)"
        onChange={(e) => {
          setTexto(e.target.value)
          setAberto(true)
        }}
        onFocus={() => setAberto(true)}
        onBlur={() => setTimeout(() => setAberto(false), 150)}
      />
      {aberto && texto.trim() && (
        <ul className="sugestoes">
          {opcoes.map((opcao) => (
            <li
              key={opcao.tipo + (opcao.veiculo?.id || opcao.cliente?.id)}
              onMouseDown={(e) => {
                e.preventDefault()
                escolher(opcao)
              }}
            >
              <div className="sug-texto">
                {opcao.tipo === 'veiculo' ? (
                  <>
                    <span className="placa">{opcao.veiculo.placa || 's/ placa'}</span>{' '}
                    <strong>{[opcao.veiculo.marca, opcao.veiculo.modelo].filter(Boolean).join(' ')}</strong>
                    <small className="sub">
                      {opcao.cliente?.nome || 'sem cliente'}
                      {opcao.veiculo.chassi ? ` · chassi ${opcao.veiculo.chassi}` : ''}
                    </small>
                  </>
                ) : (
                  <>
                    <strong>{opcao.cliente.nome}</strong>
                    {opcao.cliente.offline && <span className="tag pedido-aberto">sem internet</span>}
                    <small className="sub">
                      {[opcao.cliente.documento, opcao.cliente.cidade].filter(Boolean).join(' · ') || 'cliente'}
                    </small>
                  </>
                )}
              </div>
            </li>
          ))}
          {aoConsultarPlaca &&
            placaValida(texto) &&
            !opcoes.some((o) => o.veiculo && limparPlaca(o.veiculo.placa) === limparPlaca(texto)) && (
              <li
                className="sug-novo"
                onMouseDown={(e) => {
                  e.preventDefault()
                  setAberto(false)
                  aoConsultarPlaca(limparPlaca(texto))
                  setTexto('')
                }}
              >
                Consultar a placa {limparPlaca(texto)} na base nacional (modelo, ano…)
              </li>
            )}
          <li
            className="sug-novo"
            onMouseDown={(e) => {
              e.preventDefault()
              setNovo(true)
              setAberto(false)
            }}
          >
            + Cadastrar novo cliente {texto.trim() && `“${texto.trim()}”`}
          </li>
        </ul>
      )}
      {novo && (
        <ClienteForm
          nomeInicial={texto.trim()}
          toasts={toasts}
          aoFechar={() => setNovo(false)}
          aoSalvar={async (cliente, veiculo) => {
            setNovo(false)
            setTexto('')
            await carregar()
            aoMudar({ cliente, veiculo })
          }}
        />
      )}
    </div>
  )
}
