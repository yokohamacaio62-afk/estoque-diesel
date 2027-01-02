/*
 * Pedidos.jsx
 * ===========
 * PEDIDOS DE COMPRA (só admin): lista (com o marcador embaixo do fornecedor: Urgente em vermelho,
 * Aguardando complemento em azul, Produtos em falta em amarelo), filtros e "Gerar do estoque baixo" (um pedido por
 * fornecedor PREFERENCIAL das peças abaixo do mínimo).
 * - PedidoForm.jsx: montar o pedido.  - DetalhePedido.jsx: enviar, imprimir, receber e pagar.
 * - comum.js: situações, consulta, sugestaoQtd() e o texto do pedido.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { mensagemErro } from '../../lib/supabase.js'
import { moeda, plural } from '../../lib/formatos.js'
import { quando, diaMes } from '../../lib/datas.js'
import { estoqueBaixo } from '../../lib/regras.js'
import { STATUS, MARCADORES, sugestaoQtd, textoMarcador } from './comum.js'
import { valorPedido, boletosAbertos } from '../../lib/contas.js'

// "a pagar" ou, com boletos, "2 boletos a pagar · próximo 04/01"
function textoAPagar(pedido) {
  const abertos = boletosAbertos(pedido).sort((a, b) => (a.vencimento < b.vencimento ? -1 : 1))
  if (!(pedido.pedido_parcelas || []).length) return 'a pagar'
  return `${abertos.length} ${abertos.length === 1 ? 'boleto' : 'boletos'} a pagar · próximo ${diaMes(abertos[0]?.vencimento)}`
}
import { PedidoForm } from './PedidoForm.jsx'
import { DetalhePedido } from './DetalhePedido.jsx'
import { listarFornecedores } from '../../lib/api/fornecedores.js'
import { listarVinculosPecaFornecedor } from '../../lib/api/pecas.js'
import { criarPedido, inserirItensDoPedido, listarPedidos } from '../../lib/api/pedidos.js'
import Carregando from '../../components/ui/Carregando.jsx'
import { linhaClicavel } from '../../lib/linhaClicavel.js'

export default function Pedidos({ produtos, carregarProdutos, toasts }) {
  const [pedidos, setPedidos] = useState(null)
  const [fornecedores, setFornecedores] = useState([])
  const [vinculos, setVinculos] = useState([])
  const [status, setStatus] = useState('pendentes')
  const [editando, setEditando] = useState(null) // pedido | 'novo'
  const [aberto, setAberto] = useState(null)
  const [gerando, setGerando] = useState(false)

  const carregar = useCallback(async () => {
    try {
      const [pedidosLista, fornecedoresLista, vinculosLista] = await Promise.all([
        listarPedidos(),
        listarFornecedores({ soAtivos: true }),
        listarVinculosPecaFornecedor(),
      ])
      setPedidos(pedidosLista)
      setFornecedores(fornecedoresLista)
      setVinculos(vinculosLista)
    } catch (erro) {
      toasts.erro(mensagemErro(erro))
      setPedidos([])
    }
  }, [toasts])
  useEffect(() => {
    carregar()
  }, [carregar])

  // peças que já estão em pedido aberto/enviado (para não pedir duas vezes)
  const jaPedidas = useMemo(() => {
    const porFornecedor = {}
    ;(pedidos || [])
      .filter((p) => p.status === 'aberto' || p.status === 'enviado')
      .forEach((p) =>
        p.pedido_itens.forEach((i) => {
          porFornecedor[i.produto_id] = p.id
        }),
      )
    return porFornecedor
  }, [pedidos])

  const baixos = produtos.filter((p) => p.ativo && estoqueBaixo(p))
  const baixosSemPedido = baixos.filter((p) => !jaPedidas[p.id])

  // Cria um pedido para cada fornecedor preferencial das peças com estoque baixo.
  async function gerarAutomatico() {
    const porForn = {}
    const semForn = []
    baixosSemPedido.forEach((produto) => {
      const vinculosDaPeca = vinculos.filter((v) => v.produto_id === produto.id)
      const vinculo = vinculosDaPeca.find((x) => x.preferencial) || vinculosDaPeca[0]
      if (!vinculo) return semForn.push(produto)
      ;(porForn[vinculo.fornecedor_id] ||= []).push({ produto, custo: vinculo.custo ?? produto.custo })
    })
    const ids = Object.keys(porForn)
    if (!ids.length) {
      return toasts.erro(
        semForn.length
          ? `As ${semForn.length} peças com estoque baixo não têm fornecedor ligado. Ligue em Peças › Editar › Fornecedores, ou faça o pedido manual.`
          : 'Nenhuma peça com estoque baixo fora de pedido.',
      )
    }
    if (
      !confirm(
        `Criar ${plural(ids.length, 'pedido', 'pedidos')} (rascunho) com ${plural(baixosSemPedido.length - semForn.length, 'peça', 'peças')}?` +
          (semForn.length ? `\n\n${semForn.length} peças ficam de fora por não terem fornecedor ligado.` : ''),
      )
    )
      return
    setGerando(true)
    try {
      for (const idFornecedor of ids) {
        const { data: pedidoCriado, error } = await criarPedido({ fornecedor_id: Number(idFornecedor) })
        if (error) throw error
        const resposta = await inserirItensDoPedido(
          porForn[idFornecedor].map(({ produto, custo }) => ({
            pedido_id: pedidoCriado.id,
            produto_id: produto.id,
            quantidade: sugestaoQtd(produto),
            custo_unitario: custo,
          })),
        )
        if (resposta.error) throw resposta.error
      }
      toasts.ok(`${plural(ids.length, 'pedido criado', 'pedidos criados')} como rascunho. Confira e envie.`)
    } catch (erro) {
      toasts.erro(mensagemErro(erro))
    }
    setGerando(false)
    carregar()
  }

  const lista = (pedidos || []).filter((pedido) =>
    status === 'todos'
      ? true
      : status === 'pendentes'
        ? pedido.status === 'aberto' || pedido.status === 'enviado'
        : pedido.status === status,
  )

  return (
    <section>
      <header className="topo-pagina">
        <div>
          <h1>Pedidos de compra</h1>
        </div>
        <div className="botoes-topo">
          <button
            className="btn"
            disabled={gerando || !baixosSemPedido.length}
            title={baixosSemPedido.length ? undefined : 'Nenhuma peça abaixo do mínimo sem pedido aberto'}
            onClick={gerarAutomatico}
          >
            {gerando ? 'Gerando…' : `Gerar do estoque baixo (${baixosSemPedido.length})`}
          </button>
          <button className="btn primario" onClick={() => setEditando('novo')}>
            + Novo pedido
          </button>
        </div>
      </header>

      <div className="filtros">
        <div className="abas">
          {[
            ['pendentes', 'Pendentes'],
            ['recebido', 'Recebidos'],
            ['cancelado', 'Cancelados'],
            ['todos', 'Todos'],
          ].map(([chave, nome]) => (
            <button key={chave} className={'aba' + (status === chave ? ' ativa' : '')} onClick={() => setStatus(chave)}>
              {nome}
            </button>
          ))}
        </div>
      </div>

      {!pedidos ? (
        <Carregando />
      ) : lista.length === 0 ? (
        <div className="vazio">
          Nenhum pedido aqui. Use <b>Gerar do estoque baixo</b> ou <b>+ Novo pedido</b>.
        </div>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead>
              <tr>
                <th>Nº</th>
                <th>Fornecedor</th>
                <th>Itens</th>
                <th className="num">Valor</th>
                <th>Situação</th>
                <th>Criado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {lista.map((item) => {
                const valor = valorPedido(item)
                return (
                  <tr
                    key={item.id}
                    {...linhaClicavel(() => setAberto(item), item.status === 'cancelado' ? 'inativo' : '')}
                  >
                    <td data-r="Nº" className="mono">
                      #{item.id}
                    </td>
                    <td data-r="Fornecedor">
                      <strong>{item.fornecedores?.nome || '—'}</strong>
                      {item.marcador && MARCADORES[item.marcador] && (
                        <span className={'marcador sub-linha ' + MARCADORES[item.marcador].classe}>
                          {textoMarcador(item)}
                        </span>
                      )}
                    </td>
                    <td data-r="Itens">{plural(item.pedido_itens.length, 'peça', 'peças')}</td>
                    <td data-r="Valor" className="num">
                      {moeda(valor)}
                    </td>
                    <td data-r="Situação">
                      <span className={'tag pedido-' + item.status}>{STATUS[item.status]}</span>
                      {item.status !== 'cancelado' &&
                        (item.pago_em ? (
                          <small className="sub">pago · {item.banco_pago?.nome || 'em boletos'}</small>
                        ) : (
                          <small className="sub txt-erro">{textoAPagar(item)}</small>
                        ))}
                    </td>
                    <td data-r="Criado">{quando(item.criado_em)}</td>
                    <td className="acoes">
                      <button className="btn mini" onClick={() => setAberto(item)}>
                        Abrir
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {editando && (
        <PedidoForm
          pedido={editando === 'novo' ? null : editando}
          produtos={produtos}
          fornecedores={fornecedores}
          vinculos={vinculos}
          jaPedidas={jaPedidas}
          toasts={toasts}
          aoFechar={() => setEditando(null)}
          aoSalvar={() => {
            setEditando(null)
            setAberto(null)
            carregar()
          }}
        />
      )}
      {aberto && !editando && (
        <DetalhePedido
          pedido={pedidos.find((p) => p.id === aberto.id) || aberto}
          toasts={toasts}
          aoFechar={() => setAberto(null)}
          aoEditar={() => setEditando(aberto)}
          aoMudar={async (recebeu) => {
            await carregar()
            if (recebeu) carregarProdutos()
          }}
        />
      )}
    </section>
  )
}
