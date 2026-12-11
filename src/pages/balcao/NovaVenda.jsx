/*
 * NovaVenda.jsx
 * =============
 * NOVA VENDA do Balcão: carrinho com peças (busca ou leitor de código de barras), cliente/veículo,
 * forma de pagamento, desconto (R$ ou %), troco e observação. F2 finaliza.
 * A venda é gravada de uma vez pela função do banco registrar_venda(): se faltar estoque de
 * QUALQUER item, nada é gravado. Sem internet, a venda entra na fila do modo offline (lib/offline.js).
 * Quando vem de um orçamento ("Virou venda"), o carrinho chega preenchido e, ao finalizar,
 * o orçamento é marcado como vendido.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase, mensagemErro } from '../../lib/supabase.js'
import BuscaPeca from '../../components/BuscaPeca.jsx'
import SeletorCliente from '../../components/SeletorCliente.jsx'
import Modal from '../../components/Modal.jsx'
import ConsultaPlaca, { termoBuscaModelo } from '../../components/ConsultaPlaca.jsx'
import Assistente from '../../components/Assistente.jsx'
import { moeda, qtd, lerNumero, plural, FORMAS_PAGAMENTO, hojeISO, somarDias, dataCurta, nomePagamento } from '../../lib/util.js'
import { useBancos } from '../../lib/bancos.js'
import { useConexao, estaOnline, ehErroDeRede, ehProvisorio, enfileirar, novoId, numeroProvisorio } from '../../lib/offline.js'
import { SELECT_VENDA, imprimirRecibo } from '../../components/DetalheVenda.jsx'

export function NovaVenda({ produtos, carregarProdutos, toasts, perfil, cotacaoEmVenda, limparCotacaoEmVenda, baixarEstoqueLocal }) {
  const [itens, setItens] = useState([]) // { produto, quantidade, preco }
  const [cli, setCli] = useState({ cliente: null, veiculo: null })
  const [forma, setForma] = useState('dinheiro')
  const [descontoTxt, setDescontoTxt] = useState('')
  const [descontoPct, setDescontoPct] = useState(false)
  const [obs, setObs] = useState('')
  const [recebido, setRecebido] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [vendaFeita, setVendaFeita] = useState(null)
  const [consultaPlaca, setConsultaPlaca] = useState(null) // texto inicial da placa
  const [assistente, setAssistente] = useState(false)       // janela do assistente com IA
  const [pedidoBusca, setPedidoBusca] = useState(null)
  const [vencimento, setVencimento] = useState('')
  const bancos = useBancos()
  const [bancoId, setBancoId] = useState('') // banco que recebeu o Pix
  useEffect(() => { if (!bancoId && bancos.length) setBancoId(String(bancos[0].id)) }, [bancos, bancoId]) // padrão primeiro
  const [credito, setCredito] = useState(null) // { liberado, prazoDias, limite, emAberto } do cliente escolhido
  const { online } = useConexao()

  // estoque sempre atualizado (a lista de produtos recarrega após cada venda)
  const porId = useMemo(() => Object.fromEntries(produtos.map((p) => [p.id, p])), [produtos])

  // Venda a partir de uma cotação: carrega as peças, o cliente e o desconto.
  useEffect(() => {
    const c = cotacaoEmVenda
    if (!c) return
    const comCadastro = c.cotacao_itens.filter((i) => i.produto_id && porId[i.produto_id])
    setItens(comCadastro.map((i) => ({
      produto: porId[i.produto_id],
      quantidade: String(i.quantidade).replace('.', ','),
      preco: Number(i.preco_unitario).toFixed(2).replace('.', ','),
    })))
    setCli({ cliente: c.clientes || null, veiculo: c.veiculos || null })
    setDescontoPct(false)
    setDescontoTxt(Number(c.desconto) > 0 ? Number(c.desconto).toFixed(2).replace('.', ',') : '')
    setObs(`Orçamento #${ehProvisorio(c.id) ? numeroProvisorio(c.id) : c.id}${!c.clientes && c.contato_nome ? ' · ' + c.contato_nome : ''}`)
    const fora = c.cotacao_itens.length - comCadastro.length
    if (fora > 0) toasts.erro(`${fora} item(ns) do orçamento não têm cadastro no estoque e ficaram de fora. Cadastre a peça para vender.`)
  }, [cotacaoEmVenda?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  function adicionar(p) {
    setItens((l) => {
      const i = l.findIndex((x) => x.produto.id === p.id)
      if (i >= 0) {
        const n = [...l]; n[i] = { ...n[i], quantidade: String(lerNumero(n[i].quantidade) + 1) }; return n
      }
      return [...l, { produto: p, quantidade: '1', preco: Number(p.preco_venda).toFixed(2).replace('.', ',') }]
    })
  }
  const alterar = (id, campo, valor) =>
    setItens((l) => l.map((x) => (x.produto.id === id ? { ...x, [campo]: valor } : x)))
  const remover = (id) => setItens((l) => l.filter((x) => x.produto.id !== id))

  const linhas = itens.map((x) => {
    const q = lerNumero(x.quantidade)
    const pr = lerNumero(x.preco)
    const estoque = Number(porId[x.produto.id]?.estoque ?? x.produto.estoque)
    return { ...x, q, pr, total: q * pr, estoque, falta: q > estoque, invalido: !(q > 0) || !(pr >= 0) }
  })
  const subtotal = linhas.reduce((s, l) => s + (Number.isFinite(l.total) ? l.total : 0), 0)
  const descNum = lerNumero(descontoTxt) || 0
  const desconto = Math.min(subtotal, Math.max(0, descontoPct ? (subtotal * descNum) / 100 : descNum))
  const total = Math.round((subtotal - desconto) * 100) / 100
  const troco = forma === 'dinheiro' && recebido ? lerNumero(recebido) - total : null
  const temProblema = linhas.some((l) => l.falta || l.invalido)
  const podeFinalizar = linhas.length > 0 && !temProblema && !salvando
  const exigeCliente = forma === 'prazo' || forma === 'boleto'
  const clienteId = cli.cliente?.id ?? null

  // Venda a prazo/boleto: busca no banco a liberação, o prazo e quanto o cliente já deve.
  useEffect(() => {
    setCredito(null)
    if (!exigeCliente || !clienteId) return
    let ativo = true
    // SEM INTERNET (ou cliente cadastrado offline): usa a liberação guardada; o "em aberto" não dá para conferir
    const semConferir = () => {
      const k = cli.cliente || {}
      setCredito({ liberado: !!k.prazo_liberado, prazoDias: Number(k.prazo_dias ?? 30),
        limite: k.limite_credito == null ? null : Number(k.limite_credito), emAberto: null })
      setVencimento(somarDias(hojeISO(), k.prazo_dias ?? 30))
    }
    if (!online || ehProvisorio(clienteId)) { semConferir(); return }
    ;(async () => {
      const [c, r] = await Promise.all([
        supabase.from('clientes').select('prazo_liberado, prazo_dias, limite_credito').eq('id', clienteId).single(),
        supabase.from('contas_receber').select('valor, valor_pago').eq('cliente_id', clienteId).eq('status', 'aberta'),
      ])
      if (!ativo) return
      if (c.error && ehErroDeRede(c.error)) return semConferir()
      if (c.error) return
      const emAberto = (r.data || []).reduce((s, x) => s + Number(x.valor) - Number(x.valor_pago), 0)
      setCredito({
        liberado: c.data.prazo_liberado, prazoDias: Number(c.data.prazo_dias ?? 30),
        limite: c.data.limite_credito === null ? null : Number(c.data.limite_credito), emAberto,
      })
      setVencimento(somarDias(hojeISO(), c.data.prazo_dias ?? 30))
    })()
    return () => { ativo = false }
  }, [exigeCliente, clienteId, online]) // eslint-disable-line react-hooks/exhaustive-deps

  const semLiberacao = exigeCliente && credito && !credito.liberado
  const estouraLimite = exigeCliente && credito?.liberado && credito.limite !== null && credito.emAberto !== null && credito.emAberto + total > credito.limite + 0.005
  const vencimentoInvalido = exigeCliente && (!vencimento || vencimento < hojeISO())

  const finalizar = useCallback(async () => {
    if (!podeFinalizar) return
    if (exigeCliente && !cli.cliente) return toasts.erro('Para venda a prazo ou boleto, escolha o cliente.')
    if (semLiberacao) return toasts.erro('Este cliente não está liberado para comprar a prazo.')
    if (estouraLimite) return toasts.erro('Esta venda passa do limite de crédito do cliente.')
    if (vencimentoInvalido) return toasts.erro('Informe um vencimento a partir de hoje.')
    if (forma === 'pix' && bancos.length && !bancoId) return toasts.erro('Escolha o banco que recebeu o Pix.')
    setSalvando(true)
    const args = {
      p_itens: linhas.map((l) => ({ produto_id: l.produto.id, quantidade: l.q, preco_unitario: Math.round(l.pr * 100) / 100 })),
      p_forma_pagamento: forma,
      p_desconto: Math.round(desconto * 100) / 100,
      p_cliente_id: cli.cliente?.id ?? null,
      p_veiculo_id: cli.veiculo?.id ?? null,
      p_observacao: obs.trim() || null,
      p_vencimento: exigeCliente ? vencimento : null,
      p_conta_bancaria_id: forma === 'pix' && bancoId ? Number(bancoId) : null,
    }
    // id_offline: se a internet cair no meio, o reenvio não duplica a venda
    const idOff = novoId()
    const feitoEm = new Date().toISOString()
    const depende = ehProvisorio(args.p_cliente_id) || ehProvisorio(args.p_veiculo_id) || ehProvisorio(cotacaoEmVenda?.id)
    let id = null, error = null
    if (estaOnline() && !depende) {
      const r = await supabase.rpc('registrar_venda', { ...args, p_id_offline: idOff })
      id = r.data; error = r.error
    }
    if (!estaOnline() || depende || (error && ehErroDeRede(error))) {
      // SEM INTERNET: guarda a venda neste computador e baixa o estoque na cópia local
      await enfileirar('venda', { id_offline: idOff, args, feito_em: feitoEm, cotacao_id: cotacaoEmVenda?.id ?? null }, {
        titulo: `Venda ${numeroProvisorio(idOff)}`,
        sub: [cli.cliente?.nome, nomePagamento({ forma_pagamento: forma }), plural(linhas.length, 'item', 'itens')].filter(Boolean).join(' · '),
        valor: total,
      })
      baixarEstoqueLocal(args.p_itens)
      setSalvando(false)
      toasts.ok(`Sem internet: venda ${numeroProvisorio(idOff)} guardada neste computador · ${moeda(total)}. Ela sobe sozinha quando a internet voltar.`)
      setVendaFeita({
        id: numeroProvisorio(idOff), offline: true, criado_em: feitoEm, status: 'concluida',
        subtotal, desconto: args.p_desconto, total, forma_pagamento: forma, vencimento: args.p_vencimento, observacao: args.p_observacao,
        banco: forma === 'pix' ? bancos.find((b) => String(b.id) === String(bancoId)) || null : null,
        clientes: cli.cliente, veiculos: cli.veiculo, vendedor: { nome: perfil.nome },
        venda_itens: linhas.map((l) => ({ quantidade: l.q, preco_unitario: Math.round(l.pr * 100) / 100,
          produtos: { codigo: l.produto.codigo, descricao: l.produto.descricao, unidade: l.produto.unidade } })),
      })
      if (cotacaoEmVenda) limparCotacaoEmVenda()
      setItens([]); setCli({ cliente: null, veiculo: null }); setDescontoTxt(''); setObs(''); setRecebido(''); setForma('dinheiro')
      return
    }
    setSalvando(false)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(`Venda #${id} registrada · ${moeda(total)}`)
    if (cotacaoEmVenda) {
      const r = await supabase.from('cotacoes')
        .update({ status: 'vendida', venda_id: id, fechada_em: new Date().toISOString(), motivo_perda: null })
        .eq('id', cotacaoEmVenda.id)
      if (r.error) toasts.erro('A venda foi feita, mas o orçamento não foi marcado: ' + mensagemErro(r.error))
      else toasts.ok(`Orçamento #${cotacaoEmVenda.id} marcado como “virou venda”.`)
      limparCotacaoEmVenda()
    }
    const { data: venda } = await supabase.from('vendas').select(SELECT_VENDA).eq('id', id).single()
    setVendaFeita(venda ? { ...venda, vendedor: venda.vendedor || { nome: perfil.nome } } : null)
    setItens([]); setCli({ cliente: null, veiculo: null }); setDescontoTxt(''); setObs(''); setRecebido(''); setForma('dinheiro')
    carregarProdutos()
  }, [podeFinalizar, exigeCliente, cli, linhas, forma, desconto, obs, total, toasts, carregarProdutos, perfil, cotacaoEmVenda, limparCotacaoEmVenda,
    semLiberacao, estouraLimite, vencimentoInvalido, vencimento, bancos, bancoId, subtotal, baixarEstoqueLocal])

  useEffect(() => {
    const tecla = (e) => { if (e.key === 'F2') { e.preventDefault(); finalizar() } }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [finalizar])

  return (
    <div className="balcao">
      <div className="balcao-itens">
        {cotacaoEmVenda && (
          <div className="faixa-cotacao">
            <span>Vendendo o <b>orçamento #{ehProvisorio(cotacaoEmVenda.id) ? numeroProvisorio(cotacaoEmVenda.id) : cotacaoEmVenda.id}</b> — confira as peças e finalize. O orçamento será marcado como “virou venda”.</span>
            <button type="button" className="btn mini" onClick={() => {
              limparCotacaoEmVenda(); setItens([]); setCli({ cliente: null, veiculo: null }); setDescontoTxt(''); setObs('')
            }}>Desistir</button>
          </div>
        )}
        <div className="linha-busca">
          <BuscaPeca produtos={produtos} aoEscolher={adicionar} autoFocus pedido={pedidoBusca} />
          <button type="button" className="btn btn-placa" onClick={() => setConsultaPlaca('')} title="Descobrir o veículo pela placa">
            <span className="placa mini">ABC·1D23</span> Consultar placa
          </button>
          <button type="button" className="btn" onClick={() => setAssistente(true)} title="Perguntar ao assistente com IA (precisa de internet)">
            Perguntar à IA
          </button>
        </div>
        {cli.veiculo && (cli.veiculo.modelo || cli.veiculo.marca) && (
          <div className="veiculo-venda">
            <span className="placa">{cli.veiculo.placa}</span>
            <strong>{[cli.veiculo.marca, cli.veiculo.modelo].filter(Boolean).join(' ')}</strong>
            <span className="txt-sub">{[cli.veiculo.versao, cli.veiculo.ano, cli.veiculo.combustivel].filter(Boolean).join(' · ')}</span>
            <button type="button" className="btn mini" onClick={() => setPedidoBusca({ texto: termoBuscaModelo(cli.veiculo), id: Date.now() })}>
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
                <tr><th>Peça</th><th className="num">Qtd</th><th className="num">Preço un.</th><th className="num">Total</th><th></th></tr>
              </thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.produto.id} className={l.falta ? 'linha-erro' : ''}>
                    <td data-r="Peça" className="col-desc">
                      <span className="codigo">{l.produto.codigo}</span> <strong>{l.produto.descricao}</strong>
                      <small className="sub">
                        Estoque: {qtd(l.estoque)} {l.produto.unidade}
                        {l.falta && <b className="txt-erro"> — não tem estoque suficiente</b>}
                      </small>
                    </td>
                    <td data-r="Qtd" className="num">
                      <input className="inline num-input" inputMode="decimal" value={l.quantidade}
                        onChange={(e) => alterar(l.produto.id, 'quantidade', e.target.value)} onFocus={(e) => e.target.select()} />
                    </td>
                    <td data-r="Preço" className="num">
                      <input className="inline num-input" inputMode="decimal" value={l.preco}
                        onChange={(e) => alterar(l.produto.id, 'preco', e.target.value)} onFocus={(e) => e.target.select()} />
                    </td>
                    <td data-r="Total" className="num"><b>{Number.isFinite(l.total) ? moeda(l.total) : '—'}</b></td>
                    <td className="acoes">
                      <button className="btn mini perigo" onClick={() => remover(l.produto.id)} title="Remover">✕</button>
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
          <SeletorCliente valor={cli} aoMudar={setCli} toasts={toasts} aoConsultarPlaca={(p) => setConsultaPlaca(p)} />
        </div>

        <div className="bloco">
          <h2>Pagamento</h2>
          <div className="formas">
            {Object.entries(FORMAS_PAGAMENTO).map(([k, nome]) => (
              <button key={k} type="button" className={'forma' + (forma === k ? ' ativa' : '')} onClick={() => setForma(k)}>
                {nome}
              </button>
            ))}
          </div>
          {forma === 'pix' && bancos.length > 0 && (
            <label className="banco-pix">Banco que recebeu o Pix
              <select value={bancoId} onChange={(e) => setBancoId(e.target.value)}>
                {bancos.map((b) => <option key={b.id} value={b.id}>{b.nome}{b.padrao ? ' (padrão)' : ''}</option>)}
              </select>
            </label>
          )}
          {exigeCliente && !cli.cliente && <p className="txt-erro pequeno">Escolha o cliente para vender {FORMAS_PAGAMENTO[forma].toLowerCase()}.</p>}
          {semLiberacao && <p className="txt-erro pequeno">Este cliente não está liberado para comprar a prazo. Um administrador pode liberar no cadastro do cliente.</p>}
          {exigeCliente && credito?.liberado && (
            <div className="credito-venda">
              <label>Vencimento
                <input type="date" value={vencimento} min={hojeISO()} onChange={(e) => setVencimento(e.target.value)} />
              </label>
              <small className="txt-sub">
                Prazo do cliente: {credito.prazoDias} dias · Em aberto: {credito.emAberto === null ? 'não conferido (sem internet)' : moeda(credito.emAberto)}
                {credito.limite !== null && <> · Limite: {moeda(credito.limite)}</>}
              </small>
              {estouraLimite && <p className="txt-erro pequeno">Passa do limite: disponível {moeda(Math.max(0, credito.limite - credito.emAberto))}.</p>}
            </div>
          )}

          <div className="linha-resumo"><span>Subtotal ({plural(linhas.length, 'item', 'itens')})</span><b>{moeda(subtotal)}</b></div>
          <div className="linha-resumo desconto">
            <span>Desconto</span>
            <div className="desc-campo">
              <input inputMode="decimal" placeholder="0" value={descontoTxt} onChange={(e) => setDescontoTxt(e.target.value)} />
              <button type="button" className="btn mini" onClick={() => setDescontoPct(!descontoPct)}>{descontoPct ? '%' : 'R$'}</button>
            </div>
          </div>
          {desconto > 0 && <div className="linha-resumo"><span></span><span className="txt-sub">− {moeda(desconto)}</span></div>}
          <div className="linha-resumo total"><span>Total</span><b>{moeda(total)}</b></div>

          {forma === 'dinheiro' && (
            <div className="linha-resumo">
              <span>Valor recebido</span>
              <input className="inline num-input" inputMode="decimal" placeholder="0,00" value={recebido}
                onChange={(e) => setRecebido(e.target.value)} />
            </div>
          )}
          {troco !== null && Number.isFinite(troco) && (
            <div className={'linha-resumo troco' + (troco < 0 ? ' txt-erro' : '')}>
              <span>{troco < 0 ? 'Falta' : 'Troco'}</span><b>{moeda(Math.abs(troco))}</b>
            </div>
          )}

          <label className="obs-venda">Observação
            <input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="opcional" />
          </label>

          <button className="btn primario grande saida-total" disabled={!podeFinalizar || semLiberacao || estouraLimite} onClick={finalizar}>
            {salvando ? 'Registrando…' : `Finalizar venda · ${moeda(total)}`}
          </button>
          <p className="dica centro">Atalho: <b>F2</b> finaliza a venda</p>
          {linhas.length > 0 && (
            <button className="btn-link centro" onClick={() => confirm('Limpar a venda atual?') && setItens([])}>Limpar venda</button>
          )}
        </div>
      </aside>

      {assistente && <Assistente produtos={produtos} aoFechar={() => setAssistente(false)}
        aoAdicionar={(p) => { adicionar(p); toasts.ok(`${p.codigo} adicionado à venda.`) }} />}
      {consultaPlaca !== null && (
        <ConsultaPlaca placaInicial={consultaPlaca} toasts={toasts} aoFechar={() => setConsultaPlaca(null)}
          aoUsar={(veiculo, cliente) => { setCli({ cliente, veiculo }); setConsultaPlaca(null) }}
          aoBuscarPecas={(texto) => { setConsultaPlaca(null); setPedidoBusca({ texto, id: Date.now() }) }} />
      )}

      {vendaFeita && (
        <Modal titulo={vendaFeita.offline ? `Venda ${vendaFeita.id} guardada (sem internet)` : `Venda #${vendaFeita.id} concluída`} aoFechar={() => setVendaFeita(null)}>
          <div className="venda-ok">
            {vendaFeita.offline && <p className="faixa-offline pequena">Sem internet: a venda ficou guardada neste computador com o número provisório <b>{vendaFeita.id}</b> e sobe sozinha quando a internet voltar. O estoque já foi baixado aqui.</p>}
            <div className="venda-ok-total">{moeda(vendaFeita.total)}</div>
            <p>{nomePagamento(vendaFeita)} · {plural(vendaFeita.venda_itens?.length || 0, 'item', 'itens')}
              {vendaFeita.vencimento && <> · vence em <b>{dataCurta(vendaFeita.vencimento)}</b></>}</p>
            <div className="acoes-form">
              <button className="btn" onClick={() => imprimirRecibo(vendaFeita)}>Imprimir recibo</button>
              <button className="btn primario" autoFocus onClick={() => setVendaFeita(null)}>Nova venda</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
