/*
 * BoletosPedido.jsx
 * =================
 * NOTA E BOLETOS do pedido de compra (v21). Aparece no detalhe do pedido enviado ou recebido.
 * - "Lançar boletos": nº da nota + quantos boletos, 1º vencimento e de quantos em quantos dias.
 *   O sistema divide o total (os centavos que sobram vão no último) e cada linha pode ser ajustada.
 *   Grava com a função do banco salvar_parcelas().
 * - Cada boleto tem "Pagar" (escolhe o banco; sai do saldo) e "Desfazer" (o valor volta ao banco).
 *   Quando o último boleto é pago, o pedido fica pago.
 * - Cada boleto aparece no CALENDÁRIO DE CONTAS (Financeiro) no dia do vencimento.
 */
import { useState } from 'react'
import { supabase, mensagemErro } from '../../lib/supabase.js'
import Modal from '../../components/Modal.jsx'
import { moeda, lerNumero } from '../../lib/formatos.js'
import { hojeISO, somarDias, dataCurta } from '../../lib/datas.js'
import { nomeBoleto, dividirBoletos } from './comum.js'
import PagarPedido from './PagarPedido.jsx'

export default function BoletosPedido({ pedido, valorSugerido, toasts, aoMudar }) {
  const [lancando, setLancando] = useState(false)
  const [pagando, setPagando] = useState(null)
  const boletos = [...(pedido.pedido_parcelas || [])].sort((a, b) => a.numero - b.numero)
  const algumPago = boletos.some((b) => b.pago_em)
  const hoje = hojeISO()

  if (pedido.status === 'aberto' || (pedido.status === 'cancelado' && !boletos.length)) return null
  if (!boletos.length && pedido.pago_em) return null // pago inteiro, sem boletos

  async function desfazer(boleto) {
    if (
      !confirm(
        `Desfazer o pagamento do boleto ${nomeBoleto(pedido.numero_nota, boleto.numero)} (${moeda(boleto.valor_pago)})? O valor volta para o saldo do ${boleto.banco?.nome || 'banco'}.`,
      )
    )
      return
    const { error } = await supabase.rpc('desfazer_pagamento_parcela', { p_parcela_id: boleto.id })
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Pagamento do boleto desfeito.')
    aoMudar(true)
  }

  const total = boletos.reduce((s, b) => s + Number(b.valor), 0)
  const falta = boletos.filter((b) => !b.pago_em).reduce((s, b) => s + Number(b.valor), 0)

  return (
    <section className="boletos-pedido">
      <div className="boletos-topo">
        <h3>Nota e boletos{pedido.numero_nota ? ` · NF ${pedido.numero_nota}` : ''}</h3>
        {boletos.length > 0 && (
          <span className="txt-sub">
            {boletos.length} {boletos.length === 1 ? 'boleto' : 'boletos'} · {moeda(total)}
            {falta > 0 ? (
              <>
                {' '}
                · falta pagar <b>{moeda(falta)}</b>
              </>
            ) : (
              <>
                {' '}
                · <b className="txt-ok-escuro">todos pagos</b>
              </>
            )}
          </span>
        )}
        <span className="espaco" />
        {pedido.status !== 'cancelado' && !algumPago && (
          <button className="btn mini" onClick={() => setLancando(true)}>
            {boletos.length ? 'Editar boletos' : 'Lançar boletos'}
          </button>
        )}
      </div>
      {!boletos.length ? (
        <p className="dica">
          Chegou a nota? Lance os boletos com o vencimento de cada um: eles aparecem no <b>calendário de contas</b> do
          Financeiro e você paga um por um. (Se for pagar tudo de uma vez, use <b>Pagar pedido</b>.)
        </p>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela compacta">
            <thead>
              <tr>
                <th>Boleto</th>
                <th>Vencimento</th>
                <th className="num">Valor</th>
                <th>Situação</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {boletos.map((boleto) => {
                const atrasado = !boleto.pago_em && boleto.vencimento < hoje
                return (
                  <tr key={boleto.id}>
                    <td data-r="Boleto" className="mono">
                      {nomeBoleto(pedido.numero_nota, boleto.numero)}
                    </td>
                    <td data-r="Vencimento" className={atrasado ? 'txt-erro' : ''}>
                      {dataCurta(boleto.vencimento)}
                      {atrasado && <small className="sub">atrasado</small>}
                    </td>
                    <td data-r="Valor" className="num">
                      <b>{moeda(boleto.valor)}</b>
                    </td>
                    <td data-r="Situação">
                      {boleto.pago_em ? (
                        <span className="txt-ok-escuro">
                          pago {dataCurta(boleto.pago_em)} · {moeda(boleto.valor_pago)}
                          {boleto.banco?.nome ? ` · ${boleto.banco.nome}` : ''}
                          {Number(boleto.valor_pago) > Number(boleto.valor) && (
                            <small className="sub txt-erro">
                              juros {moeda(Number(boleto.valor_pago) - Number(boleto.valor))}
                            </small>
                          )}
                          {Number(boleto.valor_pago) < Number(boleto.valor) && (
                            <small className="sub">
                              desconto {moeda(Number(boleto.valor) - Number(boleto.valor_pago))}
                            </small>
                          )}
                        </span>
                      ) : (
                        <span className="txt-erro">a pagar</span>
                      )}
                    </td>
                    <td className="acoes">
                      {boleto.pago_em ? (
                        <button className="btn mini perigo" onClick={() => desfazer(boleto)}>
                          Desfazer
                        </button>
                      ) : (
                        pedido.status !== 'cancelado' && (
                          <button className="btn mini primario" onClick={() => setPagando(boleto)}>
                            Pagar
                          </button>
                        )
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {lancando && (
        <LancarBoletos
          pedido={pedido}
          boletos={boletos}
          valorSugerido={valorSugerido}
          toasts={toasts}
          aoFechar={() => setLancando(false)}
          aoSalvar={() => {
            setLancando(false)
            aoMudar()
          }}
        />
      )}
      {pagando && (
        <PagarPedido
          pedido={pedido}
          boleto={pagando}
          valorSugerido={Number(pagando.valor)}
          toasts={toasts}
          aoFechar={() => setPagando(null)}
          aoSalvar={() => {
            setPagando(null)
            aoMudar(true)
          }}
        />
      )}
    </section>
  )
}

const virgula = (v) => (Number(v) > 0 ? Number(v).toFixed(2).replace('.', ',') : '')

function LancarBoletos({ pedido, boletos, valorSugerido, toasts, aoFechar, aoSalvar }) {
  const jaTem = boletos.length > 0
  const [nota, setNota] = useState(pedido.numero_nota || '')
  const [total, setTotal] = useState(virgula(jaTem ? boletos.reduce((s, b) => s + Number(b.valor), 0) : valorSugerido))
  const [qtd, setQtd] = useState(jaTem ? boletos.length : 1)
  const [primeiro, setPrimeiro] = useState(jaTem ? boletos[0].vencimento : somarDias(hojeISO(), 30))
  const [intervalo, setIntervalo] = useState('30')
  const [linhas, setLinhas] = useState(
    jaTem
      ? boletos.map((b) => ({ vencimento: b.vencimento, valor: virgula(b.valor) }))
      : dividirBoletos(lerNumero(total), 1, primeiro).map((b) => ({ ...b, valor: virgula(b.valor) })),
  )
  const [salvando, setSalvando] = useState(false)

  // mudou o total, a quantidade ou as datas: refaz as linhas (depois cada linha pode ser ajustada)
  function gerar(mudou) {
    const novo = { total, qtd, primeiro, intervalo, ...mudou }
    setTotal(novo.total)
    setQtd(novo.qtd)
    setPrimeiro(novo.primeiro)
    setIntervalo(novo.intervalo)
    setLinhas(
      dividirBoletos(lerNumero(novo.total), novo.qtd, novo.primeiro, Number(novo.intervalo) || 0).map((b) => ({
        ...b,
        valor: virgula(b.valor),
      })),
    )
  }

  const soma = linhas.reduce((s, l) => s + lerNumero(l.valor), 0)
  const difere = Math.abs(soma - lerNumero(total)) >= 0.005

  async function salvar(evento) {
    evento.preventDefault()
    const lista = linhas.map((l) => ({ vencimento: l.vencimento, valor: Math.round(lerNumero(l.valor) * 100) / 100 }))
    if (lista.some((l) => !l.vencimento)) return toasts.erro('Informe o vencimento de todos os boletos.')
    if (lista.some((l) => !(l.valor > 0))) return toasts.erro('Informe o valor de todos os boletos.')
    setSalvando(true)
    const { error } = await supabase.rpc('salvar_parcelas', {
      p_pedido_id: pedido.id,
      p_numero_nota: nota,
      p_parcelas: lista,
    })
    setSalvando(false)
    if (error)
      return toasts.erro(
        /salvar_parcelas|schema cache/i.test(error.message || '')
          ? 'O banco ainda não tem os boletos: falta aplicar a atualização v21 (npx supabase db push).'
          : mensagemErro(error),
      )
    toasts.ok(`${lista.length} ${lista.length === 1 ? 'boleto lançado' : 'boletos lançados'} no pedido #${pedido.id}.`)
    aoSalvar()
  }

  async function tirar() {
    if (!confirm('Tirar todos os boletos deste pedido? (O pedido volta a ser pago de uma vez só.)')) return
    setSalvando(true)
    const { error } = await supabase.rpc('salvar_parcelas', {
      p_pedido_id: pedido.id,
      p_numero_nota: nota,
      p_parcelas: [],
    })
    setSalvando(false)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Boletos retirados.')
    aoSalvar()
  }

  const mudarLinha = (k, campo, v) => setLinhas(linhas.map((l, i) => (i === k ? { ...l, [campo]: v } : l)))

  return (
    <Modal titulo={`Boletos do pedido #${pedido.id} · ${pedido.fornecedores?.nome || ''}`} aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar}>
        <div className="linha-form">
          <label>
            Nº da nota
            <input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="ex.: 46190" autoFocus />
          </label>
          <label>
            Total da nota (R$)
            <input inputMode="decimal" value={total} onChange={(e) => gerar({ total: e.target.value })} />
          </label>
        </div>
        <div className="linha-form tres">
          <label>
            Quantos boletos
            <select value={qtd} onChange={(e) => gerar({ qtd: Number(e.target.value) })}>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            1º vencimento
            <input type="date" value={primeiro} onChange={(e) => gerar({ primeiro: e.target.value })} />
          </label>
          <label>
            Depois, a cada (dias)
            <input inputMode="numeric" value={intervalo} onChange={(e) => gerar({ intervalo: e.target.value })} />
          </label>
        </div>
        <div className="tabela-rolagem">
          <table className="tabela compacta">
            <thead>
              <tr>
                <th>Boleto</th>
                <th>Vencimento</th>
                <th className="num">Valor (R$)</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((linha, indice) => (
                <tr key={indice}>
                  <td className="mono">{nomeBoleto(nota.trim(), indice + 1)}</td>
                  <td>
                    <input
                      type="date"
                      aria-label={`Vencimento do boleto ${indice + 1}`}
                      value={linha.vencimento}
                      onChange={(e) => mudarLinha(indice, 'vencimento', e.target.value)}
                    />
                  </td>
                  <td className="num">
                    <input
                      className="num-input"
                      inputMode="decimal"
                      aria-label={`Valor do boleto ${indice + 1}`}
                      value={linha.valor}
                      onChange={(e) => mudarLinha(indice, 'valor', e.target.value)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={'dica' + (difere ? ' txt-erro' : '')}>
          Soma dos boletos: <b>{moeda(soma)}</b>
          {difere && ` · diferente do total da nota (${moeda(lerNumero(total))})`}
        </p>
        <div className="acoes-form">
          {jaTem && (
            <button type="button" className="btn perigo" disabled={salvando} onClick={tirar}>
              Tirar boletos
            </button>
          )}
          <span className="espaco" />
          <button type="button" className="btn" onClick={aoFechar}>
            Cancelar
          </button>
          <button className="btn primario" disabled={salvando}>
            {salvando ? 'Salvando…' : 'Salvar boletos'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
