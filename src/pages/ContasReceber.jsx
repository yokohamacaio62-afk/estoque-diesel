/*
 * ContasReceber.jsx
 * =================
 * CONTAS A RECEBER: tudo que foi vendido a prazo ou no boleto.
 * - A conta é criada sozinha pelo banco quando a venda é registrada (migração v8).
 * - "Receber": registra um pagamento, total ou parcial (função registrar_recebimento).
 * - Administrador pode desfazer um recebimento lançado errado e mudar o vencimento.
 * - "Cobrar": abre o WhatsApp do cliente com a mensagem pronta.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase, buscarTudo, mensagemErro } from '../lib/supabase.js'
import Modal from '../components/Modal.jsx'
import { LOJA } from '../lib/config.js'
import { useBancos } from '../lib/bancos.js'
import { moeda, lerNumero, plural } from '../lib/formatos.js'
import { normalizar } from '../lib/busca.js'
import { hojeISO, somarDias, dataCurta, diasEntre } from '../lib/datas.js'
import { gerarCSV, baixarArquivo } from '../lib/arquivos.js'
import { linkWhatsApp } from '../lib/documentos.js'

export const FORMAS_RECEBIMENTO = {
  dinheiro: 'Dinheiro',
  pix: 'Pix',
  debito: 'Débito',
  credito: 'Crédito',
  boleto: 'Boleto',
  transferencia: 'Transferência',
  cheque: 'Cheque',
}

const saldo = (c) => Math.round((Number(c.valor) - Number(c.valor_pago)) * 100) / 100

// Situação da conta para mostrar na tela
function situacao(conta, hoje) {
  if (conta.status === 'paga') return { texto: 'Paga', classe: 'entrada' }
  if (conta.status === 'cancelada') return { texto: 'Cancelada', classe: 'ajuste' }
  const dias = diasEntre(hoje, conta.vencimento)
  if (dias < 0) return { texto: `Atrasada ${-dias} ${-dias === 1 ? 'dia' : 'dias'}`, classe: 'saida', atrasada: true }
  if (dias === 0) return { texto: 'Vence hoje', classe: 'pedido-enviado' }
  return { texto: `Vence em ${dias} ${dias === 1 ? 'dia' : 'dias'}`, classe: 'pedido-aberto' }
}

export default function ContasReceber({ admin, perfil, toasts }) {
  const [contas, setContas] = useState(null)
  const [equipe, setEquipe] = useState([])
  const [filtro, setFiltro] = useState('aberta') // aberta | atrasada | paga | cancelada | todas
  const [vendedor, setVendedor] = useState('')
  const [busca, setBusca] = useState('')
  const [recebendo, setRecebendo] = useState(null)
  const [detalhe, setDetalhe] = useState(null)
  const hoje = hojeISO()

  const carregar = useCallback(async () => {
    try {
      const [contasLista, recebimentosLista] = await Promise.all([
        buscarTudo(() =>
          supabase
            .from('contas_receber')
            .select(
              '*, clientes(id, nome, contato, telefone, documento, vendedor_id), vendas(id, criado_em, forma_pagamento), ' +
                'recebimentos(id, valor, forma, recebido_em, observacao, usuario:perfis(nome), banco:contas_bancarias(nome))',
            )
            .order('vencimento', { ascending: true }),
        ),
        supabase.from('perfis').select('id, nome, ativo').order('nome'),
      ])
      setContas(contasLista)
      setEquipe(recebimentosLista.data || [])
    } catch (erro) {
      toasts.erro(mensagemErro(erro))
      setContas([])
    }
  }, [toasts])
  useEffect(() => {
    carregar()
  }, [carregar])

  const lista = useMemo(() => {
    if (!contas) return []
    const termo = normalizar(busca).trim()
    return contas.filter((conta) => {
      if (filtro === 'aberta' && conta.status !== 'aberta') return false
      if (filtro === 'atrasada' && !(conta.status === 'aberta' && conta.vencimento < hoje)) return false
      if (filtro === 'paga' && conta.status !== 'paga') return false
      if (filtro === 'cancelada' && conta.status !== 'cancelada') return false
      const vid = conta.clientes?.vendedor_id
      if (vendedor === 'meus' && vid !== perfil?.id) return false
      if (vendedor && vendedor !== 'meus' && vid !== vendedor) return false
      if (
        termo &&
        !normalizar(
          [conta.clientes?.nome, conta.clientes?.contato, conta.clientes?.documento, '#' + conta.venda_id].join(' '),
        ).includes(termo)
      )
        return false
      return true
    })
  }, [contas, filtro, vendedor, busca, hoje, perfil?.id])

  const resumo = useMemo(() => {
    const abertas = (contas || []).filter((c) => c.status === 'aberta')
    const mes = hoje.slice(0, 8) + '01'
    const recebidoMes = (contas || [])
      .flatMap((c) => c.recebimentos || [])
      .filter((r) => r.recebido_em >= mes)
      .reduce((s, r) => s + Number(r.valor), 0)
    const soma = (l) => l.reduce((s, c) => s + saldo(c), 0)
    return {
      aberto: soma(abertas),
      nAberto: abertas.length,
      atrasado: soma(abertas.filter((c) => c.vencimento < hoje)),
      nAtrasado: abertas.filter((c) => c.vencimento < hoje).length,
      semana: soma(abertas.filter((c) => c.vencimento >= hoje && c.vencimento <= somarDias(hoje, 7))),
      recebidoMes,
    }
  }, [contas, hoje])

  function exportar() {
    baixarArquivo(
      gerarCSV(lista, [
        { titulo: 'venda', valor: (c) => c.venda_id },
        { titulo: 'cliente', valor: (c) => c.clientes?.nome },
        { titulo: 'data da venda', valor: (c) => dataCurta(c.vendas?.criado_em) },
        { titulo: 'vencimento', valor: (c) => dataCurta(c.vencimento) },
        { titulo: 'valor', valor: (c) => String(c.valor).replace('.', ',') },
        { titulo: 'pago', valor: (c) => String(c.valor_pago).replace('.', ',') },
        { titulo: 'saldo', valor: (c) => String(saldo(c)).replace('.', ',') },
        { titulo: 'situacao', valor: (c) => situacao(c, hoje).texto },
      ]),
      `contas-a-receber-${hoje}.csv`,
    )
  }

  function cobrar(conta) {
    const texto =
      `Olá${conta.clientes?.contato ? ', ' + conta.clientes.contato : ''}! Aqui é da ${LOJA.nome}. ` +
      `Consta em aberto ${moeda(saldo(conta))} referente à compra #${conta.venda_id} de ${dataCurta(conta.vendas?.criado_em)}, ` +
      `com vencimento em ${dataCurta(conta.vencimento)}. Qualquer dúvida, estamos à disposição. Obrigado!`
    const link = linkWhatsApp(conta.clientes?.telefone, texto)
    if (!link) return toasts.erro('Este cliente não tem telefone cadastrado.')
    window.open(link, '_blank', 'noopener')
  }

  return (
    <section>
      <header className="topo-pagina">
        <div>
          <h1>Contas a receber</h1>
          <p className="sub-titulo">Vendas a prazo e no boleto — o que os clientes ainda devem</p>
        </div>
        <div className="botoes-topo">
          <button className="btn" onClick={exportar} disabled={!lista.length}>
            Exportar planilha
          </button>
        </div>
      </header>

      {!contas ? (
        <p>Carregando…</p>
      ) : (
        <>
          <div className="cards">
            <div className="card">
              <small>Em aberto</small>
              <strong>{moeda(resumo.aberto)}</strong>
              <span>{plural(resumo.nAberto, 'conta', 'contas')}</span>
            </div>
            <div className={'card ' + (resumo.atrasado > 0 ? 'alerta-ruim' : 'alerta-ok')}>
              <small>Atrasado</small>
              <strong>{moeda(resumo.atrasado)}</strong>
              <span>{resumo.nAtrasado ? plural(resumo.nAtrasado, 'conta', 'contas') : 'nada atrasado'}</span>
            </div>
            <div className="card">
              <small>Vence em 7 dias</small>
              <strong>{moeda(resumo.semana)}</strong>
              <span>a partir de hoje</span>
            </div>
            <div className="card">
              <small>Recebido no mês</small>
              <strong>{moeda(resumo.recebidoMes)}</strong>
              <span>pagamentos lançados</span>
            </div>
          </div>

          <div className="filtros">
            <input
              className="busca"
              type="search"
              placeholder="Buscar cliente, contato, CNPJ ou nº da venda…"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
            <select value={filtro} onChange={(e) => setFiltro(e.target.value)}>
              <option value="aberta">Em aberto</option>
              <option value="atrasada">Atrasadas</option>
              <option value="paga">Pagas</option>
              <option value="cancelada">Canceladas</option>
              <option value="todas">Todas</option>
            </select>
            <select value={vendedor} onChange={(e) => setVendedor(e.target.value)}>
              <option value="">Todos os vendedores</option>
              <option value="meus">Meus clientes</option>
              {equipe
                .filter((p) => p.ativo)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome || 'sem nome'}
                  </option>
                ))}
            </select>
          </div>

          {lista.length === 0 ? (
            <div className="vazio">
              {contas.length
                ? 'Nenhuma conta neste filtro.'
                : 'Nenhuma venda a prazo ainda. Ela aparece aqui quando o Balcão vende "A prazo" ou "Boleto".'}
            </div>
          ) : (
            <div className="tabela-rolagem">
              <table className="tabela">
                <thead>
                  <tr>
                    <th>Venda</th>
                    <th>Cliente</th>
                    <th>Vencimento</th>
                    <th className="num">Valor</th>
                    <th className="num">Saldo</th>
                    <th>Situação</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {lista.map((item) => {
                    const situacaoConta = situacao(item, hoje)
                    return (
                      <tr key={item.id} className={item.status === 'cancelada' ? 'inativo' : ''}>
                        <td data-r="Venda" className="mono">
                          #{item.venda_id}
                          <small className="sub">{dataCurta(item.vendas?.criado_em)}</small>
                        </td>
                        <td data-r="Cliente" className="col-desc">
                          <strong>{item.clientes?.nome || 'cliente excluído'}</strong>
                          {item.clientes?.contato && <small className="sub">{item.clientes.contato}</small>}
                        </td>
                        <td data-r="Vencimento" className={situacaoConta.atrasada ? 'txt-erro' : ''}>
                          {dataCurta(item.vencimento)}
                        </td>
                        <td data-r="Valor" className="num">
                          {moeda(item.valor)}
                          {Number(item.valor_pago) > 0 && item.status !== 'paga' && (
                            <small className="sub">pago {moeda(item.valor_pago)}</small>
                          )}
                        </td>
                        <td data-r="Saldo" className="num">
                          <b>{item.status === 'aberta' ? moeda(saldo(item)) : '—'}</b>
                        </td>
                        <td data-r="Situação">
                          <span className={'tag ' + situacaoConta.classe}>{situacaoConta.texto}</span>
                        </td>
                        <td className="acoes">
                          {item.status === 'aberta' && (
                            <button className="btn mini primario" onClick={() => setRecebendo(item)}>
                              Receber
                            </button>
                          )}
                          {item.status === 'aberta' && item.clientes?.telefone && (
                            <button className="btn mini" onClick={() => cobrar(item)}>
                              Cobrar
                            </button>
                          )}
                          <button className="btn mini" onClick={() => setDetalhe(item)}>
                            Detalhes
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {recebendo && (
        <Receber
          conta={recebendo}
          toasts={toasts}
          aoFechar={() => setRecebendo(null)}
          aoSalvar={() => {
            setRecebendo(null)
            carregar()
          }}
        />
      )}
      {detalhe && (
        <Detalhe
          conta={(contas || []).find((c) => c.id === detalhe.id) || detalhe}
          admin={admin}
          toasts={toasts}
          hoje={hoje}
          aoFechar={() => setDetalhe(null)}
          recarregar={carregar}
          aoReceber={(c) => {
            setDetalhe(null)
            setRecebendo(c)
          }}
        />
      )}
    </section>
  )
}

// Lança um pagamento (total ou parcial)
function Receber({ conta, toasts, aoFechar, aoSalvar }) {
  const aberto = saldo(conta)
  const [valor, setValor] = useState(aberto.toFixed(2).replace('.', ','))
  const [forma, setForma] = useState('pix')
  const [data, setData] = useState(hojeISO())
  const [observacao, setObservacao] = useState('')
  const [salvando, setSalvando] = useState(false)
  const bancos = useBancos()
  const [bancoId, setBancoId] = useState('')
  useEffect(() => {
    if (!bancoId && bancos.length) setBancoId(String(bancos[0].id))
  }, [bancos, bancoId])

  async function salvar(evento) {
    evento.preventDefault()
    const valorNum = Math.round(lerNumero(valor) * 100) / 100
    if (!(valorNum > 0)) return toasts.erro('Informe o valor recebido.')
    if (valorNum > aberto + 0.001) return toasts.erro(`O valor é maior que o saldo (${moeda(aberto)}).`)
    if (forma === 'pix' && bancos.length && !bancoId) return toasts.erro('Escolha o banco que recebeu o Pix.')
    setSalvando(true)
    const { error } = await supabase.rpc('registrar_recebimento', {
      p_conta_id: conta.id,
      p_valor: valorNum,
      p_forma: forma,
      p_data: data,
      p_observacao: observacao.trim() || null,
      p_conta_bancaria_id: forma === 'pix' && bancoId ? Number(bancoId) : null,
    })
    setSalvando(false)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(
      valorNum >= aberto
        ? `Conta da venda #${conta.venda_id} quitada.`
        : `Recebido ${moeda(valorNum)} · falta ${moeda(aberto - valorNum)}.`,
    )
    aoSalvar()
  }

  return (
    <Modal titulo={`Receber — venda #${conta.venda_id}`} aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar}>
        <p className="dica">
          <b>{conta.clientes?.nome}</b> · saldo em aberto <b>{moeda(aberto)}</b> · vencimento{' '}
          {dataCurta(conta.vencimento)}
        </p>
        <div className="linha-form tres">
          <label>
            Valor recebido (R$)
            <input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} autoFocus />
          </label>
          <label>
            Forma
            <select value={forma} onChange={(e) => setForma(e.target.value)}>
              {Object.entries(FORMAS_RECEBIMENTO).map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            Data
            <input type="date" value={data} max={hojeISO()} onChange={(e) => setData(e.target.value)} />
          </label>
        </div>
        {forma === 'pix' && bancos.length > 0 && (
          <label className="estreito">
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
        <label>
          Observação
          <input
            value={observacao}
            onChange={(e) => setObservacao(e.target.value)}
            placeholder="opcional (ex.: comprovante Pix)"
          />
        </label>
        <p className="dica">Pode receber só uma parte: o restante continua em aberto.</p>
        <div className="acoes-form">
          <span className="espaco" />
          <button type="button" className="btn" onClick={aoFechar}>
            Cancelar
          </button>
          <button className="btn primario" disabled={salvando}>
            {salvando ? 'Salvando…' : 'Confirmar recebimento'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// Detalhes: pagamentos já lançados, desfazer (admin) e mudar vencimento (admin)
function Detalhe({ conta, admin, toasts, hoje, aoFechar, recarregar, aoReceber }) {
  const [novoVenc, setNovoVenc] = useState(conta.vencimento)
  const situacaoConta = situacao(conta, hoje)
  const recebimentos = [...(conta.recebimentos || [])].sort((a, b) => a.recebido_em.localeCompare(b.recebido_em))

  async function estornar(recebimento) {
    if (!confirm(`Desfazer o recebimento de ${moeda(recebimento.valor)} de ${dataCurta(recebimento.recebido_em)}?`))
      return
    const { error } = await supabase.rpc('estornar_recebimento', { p_recebimento_id: recebimento.id })
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Recebimento desfeito.')
    recarregar()
  }

  async function mudarVencimento() {
    const { error } = await supabase.rpc('alterar_vencimento', { p_conta_id: conta.id, p_vencimento: novoVenc })
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Vencimento alterado.')
    recarregar()
  }

  return (
    <Modal titulo={`Conta da venda #${conta.venda_id}`} aoFechar={aoFechar}>
      <div className="detalhe-cab">
        <div>
          <small>Cliente</small>
          <b>{conta.clientes?.nome || '—'}</b>
        </div>
        <div>
          <small>Valor</small>
          <b>{moeda(conta.valor)}</b>
        </div>
        <div>
          <small>Pago</small>
          <b>{moeda(conta.valor_pago)}</b>
        </div>
        <div>
          <small>Saldo</small>
          <b>{moeda(saldo(conta))}</b>
        </div>
        <div>
          <small>Vencimento</small>
          <b>{dataCurta(conta.vencimento)}</b>
        </div>
        <div>
          <span className={'tag ' + situacaoConta.classe}>{situacaoConta.texto}</span>
        </div>
      </div>

      <h3 className="titulo-secao">Pagamentos</h3>
      {recebimentos.length === 0 ? (
        <p className="dica">Nenhum pagamento lançado.</p>
      ) : (
        <table className="tabela">
          <thead>
            <tr>
              <th>Data</th>
              <th>Forma</th>
              <th className="num">Valor</th>
              <th>Quem lançou</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {recebimentos.map((recebimento) => (
              <tr key={recebimento.id}>
                <td data-r="Data">{dataCurta(recebimento.recebido_em)}</td>
                <td data-r="Forma">
                  {FORMAS_RECEBIMENTO[recebimento.forma] || recebimento.forma}
                  {recebimento.banco?.nome && ` · ${recebimento.banco.nome}`}
                  {recebimento.observacao && <small className="sub">{recebimento.observacao}</small>}
                </td>
                <td data-r="Valor" className="num">
                  {moeda(recebimento.valor)}
                </td>
                <td data-r="Quem lançou">{recebimento.usuario?.nome || '—'}</td>
                <td className="acoes">
                  {admin && conta.status !== 'cancelada' && (
                    <button className="btn mini perigo" onClick={() => estornar(recebimento)}>
                      Desfazer
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {conta.status === 'cancelada' && Number(conta.valor_pago) > 0 && (
        <p className="dica">
          A venda foi cancelada depois de {moeda(conta.valor_pago)} já pagos. Combine a devolução com o cliente.
        </p>
      )}

      {admin && conta.status === 'aberta' && (
        <div className="linha-form" style={{ alignItems: 'end', marginTop: 12 }}>
          <label>
            Mudar vencimento
            <input type="date" value={novoVenc} onChange={(e) => setNovoVenc(e.target.value)} />
          </label>
          <div>
            <button className="btn" disabled={!novoVenc || novoVenc === conta.vencimento} onClick={mudarVencimento}>
              Salvar novo vencimento
            </button>
          </div>
        </div>
      )}

      <div className="acoes-form">
        <span className="espaco" />
        <button type="button" className="btn" onClick={aoFechar}>
          Fechar
        </button>
        {conta.status === 'aberta' && (
          <button className="btn primario" onClick={() => aoReceber(conta)}>
            Receber
          </button>
        )}
      </div>
    </Modal>
  )
}
