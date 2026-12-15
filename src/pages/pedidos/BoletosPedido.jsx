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
import { moeda, lerNumero, hojeISO, somarDias, dataCurta } from '../../lib/util.js'
import { nomeBoleto, dividirBoletos } from './comum.js'
import PagarPedido from './PagarPedido.jsx'

export default function BoletosPedido({ pedido: p, valorSugerido, toasts, aoMudar }) {
  const [lancando, setLancando] = useState(false)
  const [pagando, setPagando] = useState(null)
  const boletos = [...(p.pedido_parcelas || [])].sort((a, b) => a.numero - b.numero)
  const algumPago = boletos.some((b) => b.pago_em)
  const hoje = hojeISO()

  if (p.status === 'aberto' || (p.status === 'cancelado' && !boletos.length)) return null
  if (!boletos.length && p.pago_em) return null // pago inteiro, sem boletos

  async function desfazer(b) {
    if (!confirm(`Desfazer o pagamento do boleto ${nomeBoleto(p.numero_nota, b.numero)} (${moeda(b.valor_pago)})? O valor volta para o saldo do ${b.banco?.nome || 'banco'}.`)) return
    const { error } = await supabase.rpc('desfazer_pagamento_parcela', { p_parcela_id: b.id })
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Pagamento do boleto desfeito.')
    aoMudar(true)
  }

  const total = boletos.reduce((s, b) => s + Number(b.valor), 0)
  const falta = boletos.filter((b) => !b.pago_em).reduce((s, b) => s + Number(b.valor), 0)

  return (
    <section className="boletos-pedido">
      <div className="boletos-topo">
        <h3>Nota e boletos{p.numero_nota ? ` · NF ${p.numero_nota}` : ''}</h3>
        {boletos.length > 0 && <span className="txt-sub">{boletos.length} {boletos.length === 1 ? 'boleto' : 'boletos'} · {moeda(total)}
          {falta > 0 ? <> · falta pagar <b>{moeda(falta)}</b></> : <> · <b className="txt-ok-escuro">todos pagos</b></>}</span>}
        <span className="espaco" />
        {p.status !== 'cancelado' && !algumPago && (
          <button className="btn mini" onClick={() => setLancando(true)}>{boletos.length ? 'Editar boletos' : 'Lançar boletos'}</button>
        )}
      </div>
      {!boletos.length ? (
        <p className="dica">Chegou a nota? Lance os boletos com o vencimento de cada um: eles aparecem no <b>calendário de contas</b> do Financeiro
          e você paga um por um. (Se for pagar tudo de uma vez, use <b>Pagar pedido</b>.)</p>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela compacta">
            <thead><tr><th>Boleto</th><th>Vencimento</th><th className="num">Valor</th><th>Situação</th><th></th></tr></thead>
            <tbody>
              {boletos.map((b) => {
                const atrasado = !b.pago_em && b.vencimento < hoje
                return (
                  <tr key={b.id}>
                    <td data-r="Boleto" className="mono">{nomeBoleto(p.numero_nota, b.numero)}</td>
                    <td data-r="Vencimento" className={atrasado ? 'txt-erro' : ''}>{dataCurta(b.vencimento)}{atrasado && <small className="sub">atrasado</small>}</td>
                    <td data-r="Valor" className="num"><b>{moeda(b.valor)}</b></td>
                    <td data-r="Situação">{b.pago_em
                      ? <span className="txt-ok-escuro">pago {dataCurta(b.pago_em)} · {moeda(b.valor_pago)}{b.banco?.nome ? ` · ${b.banco.nome}` : ''}
                        {Number(b.valor_pago) > Number(b.valor) && <small className="sub txt-erro">juros {moeda(Number(b.valor_pago) - Number(b.valor))}</small>}
                        {Number(b.valor_pago) < Number(b.valor) && <small className="sub">desconto {moeda(Number(b.valor) - Number(b.valor_pago))}</small>}</span>
                      : <span className="txt-erro">a pagar</span>}</td>
                    <td className="acoes">{b.pago_em
                      ? <button className="btn mini perigo" onClick={() => desfazer(b)}>Desfazer</button>
                      : p.status !== 'cancelado' && <button className="btn mini primario" onClick={() => setPagando(b)}>Pagar</button>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {lancando && <LancarBoletos pedido={p} boletos={boletos} valorSugerido={valorSugerido} toasts={toasts}
        aoFechar={() => setLancando(false)} aoSalvar={() => { setLancando(false); aoMudar() }} />}
      {pagando && <PagarPedido pedido={p} boleto={pagando} valorSugerido={Number(pagando.valor)} toasts={toasts}
        aoFechar={() => setPagando(null)} aoSalvar={() => { setPagando(null); aoMudar(true) }} />}
    </section>
  )
}

const virgula = (v) => (Number(v) > 0 ? Number(v).toFixed(2).replace('.', ',') : '')

function LancarBoletos({ pedido: p, boletos, valorSugerido, toasts, aoFechar, aoSalvar }) {
  const jaTem = boletos.length > 0
  const [nota, setNota] = useState(p.numero_nota || '')
  const [total, setTotal] = useState(virgula(jaTem ? boletos.reduce((s, b) => s + Number(b.valor), 0) : valorSugerido))
  const [qtd, setQtd] = useState(jaTem ? boletos.length : 1)
  const [primeiro, setPrimeiro] = useState(jaTem ? boletos[0].vencimento : somarDias(hojeISO(), 30))
  const [intervalo, setIntervalo] = useState('30')
  const [linhas, setLinhas] = useState(jaTem
    ? boletos.map((b) => ({ vencimento: b.vencimento, valor: virgula(b.valor) }))
    : dividirBoletos(lerNumero(total), 1, primeiro).map((b) => ({ ...b, valor: virgula(b.valor) })))
  const [salvando, setSalvando] = useState(false)

  // mudou o total, a quantidade ou as datas: refaz as linhas (depois cada linha pode ser ajustada)
  function gerar(mudou) {
    const n = { total, qtd, primeiro, intervalo, ...mudou }
    setTotal(n.total); setQtd(n.qtd); setPrimeiro(n.primeiro); setIntervalo(n.intervalo)
    setLinhas(dividirBoletos(lerNumero(n.total), n.qtd, n.primeiro, Number(n.intervalo) || 0).map((b) => ({ ...b, valor: virgula(b.valor) })))
  }

  const soma = linhas.reduce((s, l) => s + lerNumero(l.valor), 0)
  const difere = Math.abs(soma - lerNumero(total)) >= 0.005

  async function salvar(e) {
    e.preventDefault()
    const lista = linhas.map((l) => ({ vencimento: l.vencimento, valor: Math.round(lerNumero(l.valor) * 100) / 100 }))
    if (lista.some((l) => !l.vencimento)) return toasts.erro('Informe o vencimento de todos os boletos.')
    if (lista.some((l) => !(l.valor > 0))) return toasts.erro('Informe o valor de todos os boletos.')
    setSalvando(true)
    const { error } = await supabase.rpc('salvar_parcelas', { p_pedido_id: p.id, p_numero_nota: nota, p_parcelas: lista })
    setSalvando(false)
    if (error) return toasts.erro(/salvar_parcelas|schema cache/i.test(error.message || '')
      ? 'O banco ainda não tem os boletos: falta aplicar a atualização v21 (npx supabase db push).' : mensagemErro(error))
    toasts.ok(`${lista.length} ${lista.length === 1 ? 'boleto lançado' : 'boletos lançados'} no pedido #${p.id}.`)
    aoSalvar()
  }

  async function tirar() {
    if (!confirm('Tirar todos os boletos deste pedido? (O pedido volta a ser pago de uma vez só.)')) return
    setSalvando(true)
    const { error } = await supabase.rpc('salvar_parcelas', { p_pedido_id: p.id, p_numero_nota: nota, p_parcelas: [] })
    setSalvando(false)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Boletos retirados.')
    aoSalvar()
  }

  const mudarLinha = (k, campo, v) => setLinhas(linhas.map((l, i) => (i === k ? { ...l, [campo]: v } : l)))

  return (
    <Modal titulo={`Boletos do pedido #${p.id} · ${p.fornecedores?.nome || ''}`} aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar}>
        <div className="linha-form">
          <label>Nº da nota<input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="ex.: 46190" autoFocus /></label>
          <label>Total da nota (R$)<input inputMode="decimal" value={total} onChange={(e) => gerar({ total: e.target.value })} /></label>
        </div>
        <div className="linha-form tres">
          <label>Quantos boletos
            <select value={qtd} onChange={(e) => gerar({ qtd: Number(e.target.value) })}>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label>1º vencimento<input type="date" value={primeiro} onChange={(e) => gerar({ primeiro: e.target.value })} /></label>
          <label>Depois, a cada (dias)<input inputMode="numeric" value={intervalo} onChange={(e) => gerar({ intervalo: e.target.value })} /></label>
        </div>
        <div className="tabela-rolagem">
          <table className="tabela compacta">
            <thead><tr><th>Boleto</th><th>Vencimento</th><th className="num">Valor (R$)</th></tr></thead>
            <tbody>
              {linhas.map((l, k) => (
                <tr key={k}>
                  <td className="mono">{nomeBoleto(nota.trim(), k + 1)}</td>
                  <td><input type="date" aria-label={`Vencimento do boleto ${k + 1}`} value={l.vencimento} onChange={(e) => mudarLinha(k, 'vencimento', e.target.value)} /></td>
                  <td className="num"><input className="num-input" inputMode="decimal" aria-label={`Valor do boleto ${k + 1}`} value={l.valor} onChange={(e) => mudarLinha(k, 'valor', e.target.value)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={'dica' + (difere ? ' txt-erro' : '')}>Soma dos boletos: <b>{moeda(soma)}</b>{difere && ` · diferente do total da nota (${moeda(lerNumero(total))})`}</p>
        <div className="acoes-form">
          {jaTem && <button type="button" className="btn perigo" disabled={salvando} onClick={tirar}>Tirar boletos</button>}
          <span className="espaco" />
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar boletos'}</button>
        </div>
      </form>
    </Modal>
  )
}
