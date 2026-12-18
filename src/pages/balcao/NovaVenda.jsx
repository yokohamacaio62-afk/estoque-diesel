/*
 * NovaVenda.jsx
 * =============
 * NOVA VENDA do Balcão: carrinho com peças (busca ou leitor de código de barras), cliente/veículo,
 * forma de pagamento, desconto (R$ ou %), troco e observação. F2 finaliza.
 * A venda é gravada de uma vez pela função do banco registrar_venda(): se faltar estoque de
 * QUALQUER item, nada é gravado. Sem internet, a venda entra na fila do modo offline (lib/offline.js).
 * Quando vem de um orçamento ("Virou venda"), o carrinho chega preenchido e, ao finalizar,
 * o orçamento é marcado como vendido.
 * A CONTA (total, desconto, troco, limite de crédito) fica em carrinho.js, com testes próprios.
 */
import { useCallback, useEffect, useState } from 'react'
import { supabase, mensagemErro } from '../../lib/supabase.js'
import BuscaPeca from '../../components/BuscaPeca.jsx'
import SeletorCliente from '../../components/SeletorCliente.jsx'
import Modal from '../../components/Modal.jsx'
import ConsultaPlaca, { termoBuscaModelo } from '../../components/ConsultaPlaca.jsx'
import Assistente from '../../components/Assistente.jsx'
import { moeda, qtd, plural } from '../../lib/formatos.js'
import { FORMAS_PAGAMENTO, nomePagamento } from '../../lib/regras.js'
import { hojeISO, somarDias, dataCurta } from '../../lib/datas.js'
import { useBancos } from '../../lib/bancos.js'
import {
  useConexao,
  estaOnline,
  ehErroDeRede,
  ehProvisorio,
  enfileirar,
  novoId,
  numeroProvisorio,
} from '../../lib/offline.js'
import { SELECT_VENDA, imprimirRecibo } from '../../components/DetalheVenda.jsx'
import {
  useCarrinho,
  calcularCarrinho,
  situacaoCredito,
  itensDaCotacao,
  argumentosVenda,
  formaExigeCliente,
} from './carrinho.js'

export function NovaVenda({
  produtos,
  carregarProdutos,
  toasts,
  perfil,
  cotacaoEmVenda,
  limparCotacaoEmVenda,
  baixarEstoqueLocal,
}) {
  const { itens, setItens, porId, adicionar, alterar, remover } = useCarrinho(produtos)
  const [clienteEscolhido, setClienteEscolhido] = useState({ cliente: null, veiculo: null })
  const [forma, setForma] = useState('dinheiro')
  const [descontoTxt, setDescontoTxt] = useState('')
  const [descontoPct, setDescontoPct] = useState(false)
  const [observacao, setObservacao] = useState('')
  const [recebido, setRecebido] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [vendaFeita, setVendaFeita] = useState(null)
  const [consultaPlaca, setConsultaPlaca] = useState(null) // texto inicial da placa
  const [assistente, setAssistente] = useState(false) // janela do assistente com IA
  const [pedidoBusca, setPedidoBusca] = useState(null)
  const [vencimento, setVencimento] = useState('')
  const bancos = useBancos()
  const [bancoId, setBancoId] = useState('') // banco que recebeu o Pix
  useEffect(() => {
    if (!bancoId && bancos.length) setBancoId(String(bancos[0].id))
  }, [bancos, bancoId]) // padrão primeiro
  const [credito, setCredito] = useState(null) // { liberado, prazoDias, limite, emAberto } do cliente escolhido
  const { online } = useConexao()

  // Venda a partir de uma cotação: carrega as peças, o cliente e o desconto.
  useEffect(() => {
    const cotacao = cotacaoEmVenda
    if (!cotacao) return
    const { itens: daCotacao, fora } = itensDaCotacao(cotacao, porId)
    setItens(daCotacao)
    setClienteEscolhido({ cliente: cotacao.clientes || null, veiculo: cotacao.veiculos || null })
    setDescontoPct(false)
    setDescontoTxt(Number(cotacao.desconto) > 0 ? Number(cotacao.desconto).toFixed(2).replace('.', ',') : '')
    setObservacao(
      `Orçamento #${ehProvisorio(cotacao.id) ? numeroProvisorio(cotacao.id) : cotacao.id}${!cotacao.clientes && cotacao.contato_nome ? ' · ' + cotacao.contato_nome : ''}`,
    )
    if (fora > 0)
      toasts.erro(
        `${fora} item(ns) do orçamento não têm cadastro no estoque e ficaram de fora. Cadastre a peça para vender.`,
      )
  }, [cotacaoEmVenda?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const { linhas, subtotal, desconto, total, troco, temProblema } = calcularCarrinho({
    itens,
    porId,
    descontoTxt,
    descontoPct,
    forma,
    recebido,
  })
  const podeFinalizar = linhas.length > 0 && !temProblema && !salvando
  const exigeCliente = formaExigeCliente(forma)
  const clienteId = clienteEscolhido.cliente?.id ?? null

  // Venda a prazo/boleto: busca no banco a liberação, o prazo e quanto o cliente já deve.
  useEffect(() => {
    setCredito(null)
    if (!exigeCliente || !clienteId) return
    let ativo = true
    // SEM INTERNET (ou cliente cadastrado offline): usa a liberação guardada; o "em aberto" não dá para conferir
    const semConferir = () => {
      const cliente = clienteEscolhido.cliente || {}
      setCredito({
        liberado: !!cliente.prazo_liberado,
        prazoDias: Number(cliente.prazo_dias ?? 30),
        limite: cliente.limite_credito == null ? null : Number(cliente.limite_credito),
        emAberto: null,
      })
      setVencimento(somarDias(hojeISO(), cliente.prazo_dias ?? 30))
    }
    if (!online || ehProvisorio(clienteId)) {
      semConferir()
      return
    }
    ;(async () => {
      const [clienteResp, contasResp] = await Promise.all([
        supabase.from('clientes').select('prazo_liberado, prazo_dias, limite_credito').eq('id', clienteId).single(),
        supabase.from('contas_receber').select('valor, valor_pago').eq('cliente_id', clienteId).eq('status', 'aberta'),
      ])
      if (!ativo) return
      if (clienteResp.error && ehErroDeRede(clienteResp.error)) return semConferir()
      if (clienteResp.error) return
      const emAberto = (contasResp.data || []).reduce((s, x) => s + Number(x.valor) - Number(x.valor_pago), 0)
      setCredito({
        liberado: clienteResp.data.prazo_liberado,
        prazoDias: Number(clienteResp.data.prazo_dias ?? 30),
        limite: clienteResp.data.limite_credito === null ? null : Number(clienteResp.data.limite_credito),
        emAberto,
      })
      setVencimento(somarDias(hojeISO(), clienteResp.data.prazo_dias ?? 30))
    })()
    return () => {
      ativo = false
    }
  }, [exigeCliente, clienteId, online]) // eslint-disable-line react-hooks/exhaustive-deps

  const { semLiberacao, estouraLimite, vencimentoInvalido, disponivel } = situacaoCredito({
    exigeCliente,
    credito,
    total,
    vencimento,
    hoje: hojeISO(),
  })

  const finalizar = useCallback(async () => {
    if (!podeFinalizar) return
    if (exigeCliente && !clienteEscolhido.cliente)
      return toasts.erro('Para venda a prazo ou boleto, escolha o cliente.')
    if (semLiberacao) return toasts.erro('Este cliente não está liberado para comprar a prazo.')
    if (estouraLimite) return toasts.erro('Esta venda passa do limite de crédito do cliente.')
    if (vencimentoInvalido) return toasts.erro('Informe um vencimento a partir de hoje.')
    if (forma === 'pix' && bancos.length && !bancoId) return toasts.erro('Escolha o banco que recebeu o Pix.')
    setSalvando(true)
    const args = argumentosVenda({
      linhas,
      forma,
      desconto,
      cliente: clienteEscolhido.cliente,
      veiculo: clienteEscolhido.veiculo,
      obs: observacao,
      vencimento,
      bancoId,
    })
    // id_offline: se a internet cair no meio, o reenvio não duplica a venda
    const idOff = novoId()
    const feitoEm = new Date().toISOString()
    const depende =
      ehProvisorio(args.p_cliente_id) || ehProvisorio(args.p_veiculo_id) || ehProvisorio(cotacaoEmVenda?.id)
    let id = null,
      error = null
    if (estaOnline() && !depende) {
      const resposta = await supabase.rpc('registrar_venda', { ...args, p_id_offline: idOff })
      id = resposta.data
      error = resposta.error
    }
    if (!estaOnline() || depende || (error && ehErroDeRede(error))) {
      // SEM INTERNET: guarda a venda neste computador e baixa o estoque na cópia local
      await enfileirar(
        'venda',
        { id_offline: idOff, args, feito_em: feitoEm, cotacao_id: cotacaoEmVenda?.id ?? null },
        {
          titulo: `Venda ${numeroProvisorio(idOff)}`,
          sub: [
            clienteEscolhido.cliente?.nome,
            nomePagamento({ forma_pagamento: forma }),
            plural(linhas.length, 'item', 'itens'),
          ]
            .filter(Boolean)
            .join(' · '),
          valor: total,
        },
      )
      baixarEstoqueLocal(args.p_itens)
      setSalvando(false)
      toasts.ok(
        `Sem internet: venda ${numeroProvisorio(idOff)} guardada neste computador · ${moeda(total)}. Ela sobe sozinha quando a internet voltar.`,
      )
      setVendaFeita({
        id: numeroProvisorio(idOff),
        offline: true,
        criado_em: feitoEm,
        status: 'concluida',
        subtotal,
        desconto: args.p_desconto,
        total,
        forma_pagamento: forma,
        vencimento: args.p_vencimento,
        observacao: args.p_observacao,
        banco: forma === 'pix' ? bancos.find((b) => String(b.id) === String(bancoId)) || null : null,
        clientes: clienteEscolhido.cliente,
        veiculos: clienteEscolhido.veiculo,
        vendedor: { nome: perfil.nome },
        venda_itens: linhas.map((linha) => ({
          quantidade: linha.q,
          preco_unitario: Math.round(linha.pr * 100) / 100,
          produtos: {
            codigo: linha.produto.codigo,
            descricao: linha.produto.descricao,
            unidade: linha.produto.unidade,
          },
        })),
      })
      if (cotacaoEmVenda) limparCotacaoEmVenda()
      setItens([])
      setClienteEscolhido({ cliente: null, veiculo: null })
      setDescontoTxt('')
      setObservacao('')
      setRecebido('')
      setForma('dinheiro')
      return
    }
    setSalvando(false)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(`Venda #${id} registrada · ${moeda(total)}`)
    if (cotacaoEmVenda) {
      const resposta = await supabase
        .from('cotacoes')
        .update({ status: 'vendida', venda_id: id, fechada_em: new Date().toISOString(), motivo_perda: null })
        .eq('id', cotacaoEmVenda.id)
      if (resposta.error)
        toasts.erro('A venda foi feita, mas o orçamento não foi marcado: ' + mensagemErro(resposta.error))
      else toasts.ok(`Orçamento #${cotacaoEmVenda.id} marcado como “virou venda”.`)
      limparCotacaoEmVenda()
    }
    const { data: venda } = await supabase.from('vendas').select(SELECT_VENDA).eq('id', id).single()
    setVendaFeita(venda ? { ...venda, vendedor: venda.vendedor || { nome: perfil.nome } } : null)
    setItens([])
    setClienteEscolhido({ cliente: null, veiculo: null })
    setDescontoTxt('')
    setObservacao('')
    setRecebido('')
    setForma('dinheiro')
    carregarProdutos()
  }, [
    podeFinalizar,
    exigeCliente,
    clienteEscolhido,
    linhas,
    forma,
    desconto,
    observacao,
    total,
    toasts,
    carregarProdutos,
    perfil,
    cotacaoEmVenda,
    limparCotacaoEmVenda,
    semLiberacao,
    estouraLimite,
    vencimentoInvalido,
    vencimento,
    bancos,
    bancoId,
    subtotal,
    baixarEstoqueLocal,
    setItens,
  ])

  useEffect(() => {
    const tecla = (e) => {
      if (e.key === 'F2') {
        e.preventDefault()
        finalizar()
      }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [finalizar])

  return (
    <div className="balcao">
      <div className="balcao-itens">
        {cotacaoEmVenda && (
          <div className="faixa-cotacao">
            <span>
              Vendendo o{' '}
              <b>
                orçamento #{ehProvisorio(cotacaoEmVenda.id) ? numeroProvisorio(cotacaoEmVenda.id) : cotacaoEmVenda.id}
              </b>{' '}
              — confira as peças e finalize. O orçamento será marcado como “virou venda”.
            </span>
            <button
              type="button"
              className="btn mini"
              onClick={() => {
                limparCotacaoEmVenda()
                setItens([])
                setClienteEscolhido({ cliente: null, veiculo: null })
                setDescontoTxt('')
                setObservacao('')
              }}
            >
              Desistir
            </button>
          </div>
        )}
        <div className="linha-busca">
          <BuscaPeca produtos={produtos} aoEscolher={adicionar} autoFocus pedido={pedidoBusca} />
          <button
            type="button"
            className="btn btn-placa"
            onClick={() => setConsultaPlaca('')}
            title="Descobrir o veículo pela placa"
          >
            <span className="placa mini">ABC·1D23</span> Consultar placa
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => setAssistente(true)}
            title="Perguntar ao assistente com IA (precisa de internet)"
          >
            Perguntar à IA
          </button>
        </div>
        {clienteEscolhido.veiculo && (clienteEscolhido.veiculo.modelo || clienteEscolhido.veiculo.marca) && (
          <div className="veiculo-venda">
            <span className="placa">{clienteEscolhido.veiculo.placa}</span>
            <strong>
              {[clienteEscolhido.veiculo.marca, clienteEscolhido.veiculo.modelo].filter(Boolean).join(' ')}
            </strong>
            <span className="txt-sub">
              {[clienteEscolhido.veiculo.versao, clienteEscolhido.veiculo.ano, clienteEscolhido.veiculo.combustivel]
                .filter(Boolean)
                .join(' · ')}
            </span>
            <button
              type="button"
              className="btn mini"
              onClick={() => setPedidoBusca({ texto: termoBuscaModelo(clienteEscolhido.veiculo), id: Date.now() })}
            >
              Ver peças para este modelo
            </button>
          </div>
        )}
        {linhas.length === 0 ? (
          <div className="vazio carrinho-vazio">
            Busque a peça acima (ou passe o leitor de código de barras) para adicionar à venda.
          </div>
        ) : (
          <div className="tabela-rolagem">
            <table className="tabela carrinho">
              <thead>
                <tr>
                  <th>Peça</th>
                  <th className="num">Qtd</th>
                  <th className="num">Preço un.</th>
                  <th className="num">Total</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((linha) => (
                  <tr key={linha.produto.id} className={linha.falta ? 'linha-erro' : ''}>
                    <td data-r="Peça" className="col-desc">
                      <span className="codigo">{linha.produto.codigo}</span> <strong>{linha.produto.descricao}</strong>
                      <small className="sub">
                        Estoque: {qtd(linha.estoque)} {linha.produto.unidade}
                        {linha.falta && <b className="txt-erro"> — não tem estoque suficiente</b>}
                      </small>
                    </td>
                    <td data-r="Qtd" className="num">
                      <input
                        className="inline num-input"
                        inputMode="decimal"
                        value={linha.quantidade}
                        onChange={(e) => alterar(linha.produto.id, 'quantidade', e.target.value)}
                        onFocus={(e) => e.target.select()}
                      />
                    </td>
                    <td data-r="Preço" className="num">
                      <input
                        className="inline num-input"
                        inputMode="decimal"
                        value={linha.preco}
                        onChange={(e) => alterar(linha.produto.id, 'preco', e.target.value)}
                        onFocus={(e) => e.target.select()}
                      />
                    </td>
                    <td data-r="Total" className="num">
                      <b>{Number.isFinite(linha.total) ? moeda(linha.total) : '—'}</b>
                    </td>
                    <td className="acoes">
                      <button className="btn mini perigo" onClick={() => remover(linha.produto.id)} title="Remover">
                        ✕
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <aside className="balcao-resumo">
        <div className="bloco">
          <h2>Cliente / veículo</h2>
          <SeletorCliente
            valor={clienteEscolhido}
            aoMudar={setClienteEscolhido}
            toasts={toasts}
            aoConsultarPlaca={(p) => setConsultaPlaca(p)}
          />
        </div>

        <div className="bloco">
          <h2>Pagamento</h2>
          <div className="formas">
            {Object.entries(FORMAS_PAGAMENTO).map(([chave, nome]) => (
              <button
                key={chave}
                type="button"
                className={'forma' + (forma === chave ? ' ativa' : '')}
                onClick={() => setForma(chave)}
              >
                {nome}
              </button>
            ))}
          </div>
          {forma === 'pix' && bancos.length > 0 && (
            <label className="banco-pix">
              Banco que recebeu o Pix
              <select value={bancoId} onChange={(e) => setBancoId(e.target.value)}>
                {bancos.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.nome}
                    {b.padrao ? ' (padrão)' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
          {exigeCliente && !clienteEscolhido.cliente && (
            <p className="txt-erro pequeno">Escolha o cliente para vender {FORMAS_PAGAMENTO[forma].toLowerCase()}.</p>
          )}
          {semLiberacao && (
            <p className="txt-erro pequeno">
              Este cliente não está liberado para comprar a prazo. Um administrador pode liberar no cadastro do cliente.
            </p>
          )}
          {exigeCliente && credito?.liberado && (
            <div className="credito-venda">
              <label>
                Vencimento
                <input type="date" value={vencimento} min={hojeISO()} onChange={(e) => setVencimento(e.target.value)} />
              </label>
              <small className="txt-sub">
                Prazo do cliente: {credito.prazoDias} dias · Em aberto:{' '}
                {credito.emAberto === null ? 'não conferido (sem internet)' : moeda(credito.emAberto)}
                {credito.limite !== null && <> · Limite: {moeda(credito.limite)}</>}
              </small>
              {estouraLimite && <p className="txt-erro pequeno">Passa do limite: disponível {moeda(disponivel)}.</p>}
            </div>
          )}

          <div className="linha-resumo">
            <span>Subtotal ({plural(linhas.length, 'item', 'itens')})</span>
            <b>{moeda(subtotal)}</b>
          </div>
          <div className="linha-resumo desconto">
            <span>Desconto</span>
            <div className="desc-campo">
              <input
                inputMode="decimal"
                placeholder="0"
                value={descontoTxt}
                onChange={(e) => setDescontoTxt(e.target.value)}
              />
              <button type="button" className="btn mini" onClick={() => setDescontoPct(!descontoPct)}>
                {descontoPct ? '%' : 'R$'}
              </button>
            </div>
          </div>
          {desconto > 0 && (
            <div className="linha-resumo">
              <span></span>
              <span className="txt-sub">− {moeda(desconto)}</span>
            </div>
          )}
          <div className="linha-resumo total">
            <span>Total</span>
            <b>{moeda(total)}</b>
          </div>

          {forma === 'dinheiro' && (
            <div className="linha-resumo">
              <span>Valor recebido</span>
              <input
                className="inline num-input"
                inputMode="decimal"
                placeholder="0,00"
                value={recebido}
                onChange={(e) => setRecebido(e.target.value)}
              />
            </div>
          )}
          {troco !== null && Number.isFinite(troco) && (
            <div className={'linha-resumo troco' + (troco < 0 ? ' txt-erro' : '')}>
              <span>{troco < 0 ? 'Falta' : 'Troco'}</span>
              <b>{moeda(Math.abs(troco))}</b>
            </div>
          )}

          <label className="obs-venda">
            Observação
            <input value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="opcional" />
          </label>

          <button
            className="btn primario grande saida-total"
            disabled={!podeFinalizar || semLiberacao || estouraLimite}
            onClick={finalizar}
          >
            {salvando ? 'Registrando…' : `Finalizar venda · ${moeda(total)}`}
          </button>
          <p className="dica centro">
            Atalho: <b>F2</b> finaliza a venda
          </p>
          {linhas.length > 0 && (
            <button className="btn-link centro" onClick={() => confirm('Limpar a venda atual?') && setItens([])}>
              Limpar venda
            </button>
          )}
        </div>
      </aside>

      {assistente && (
        <Assistente
          produtos={produtos}
          aoFechar={() => setAssistente(false)}
          aoAdicionar={(p) => {
            adicionar(p)
            toasts.ok(`${p.codigo} adicionado à venda.`)
          }}
        />
      )}
      {consultaPlaca !== null && (
        <ConsultaPlaca
          placaInicial={consultaPlaca}
          toasts={toasts}
          aoFechar={() => setConsultaPlaca(null)}
          aoUsar={(veiculo, cliente) => {
            setClienteEscolhido({ cliente, veiculo })
            setConsultaPlaca(null)
          }}
          aoBuscarPecas={(texto) => {
            setConsultaPlaca(null)
            setPedidoBusca({ texto, id: Date.now() })
          }}
        />
      )}

      {vendaFeita && (
        <Modal
          titulo={
            vendaFeita.offline ? `Venda ${vendaFeita.id} guardada (sem internet)` : `Venda #${vendaFeita.id} concluída`
          }
          aoFechar={() => setVendaFeita(null)}
        >
          <div className="venda-ok">
            {vendaFeita.offline && (
              <p className="faixa-offline pequena">
                Sem internet: a venda ficou guardada neste computador com o número provisório <b>{vendaFeita.id}</b> e
                sobe sozinha quando a internet voltar. O estoque já foi baixado aqui.
              </p>
            )}
            <div className="venda-ok-total">{moeda(vendaFeita.total)}</div>
            <p>
              {nomePagamento(vendaFeita)} · {plural(vendaFeita.venda_itens?.length || 0, 'item', 'itens')}
              {vendaFeita.vencimento && (
                <>
                  {' '}
                  · vence em <b>{dataCurta(vendaFeita.vencimento)}</b>
                </>
              )}
            </p>
            <div className="acoes-form">
              <button className="btn" onClick={() => imprimirRecibo(vendaFeita)}>
                Imprimir recibo
              </button>
              <button className="btn primario" autoFocus onClick={() => setVendaFeita(null)}>
                Nova venda
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
