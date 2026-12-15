/*
 * ResumoFinanceiro.jsx
 * ====================
 * Quadro escuro do topo do Painel (SÓ ADMINISTRADOR): vendas e lucro do mês até agora,
 * barra do ponto de equilíbrio, contas a pagar e a receber nos próximos 7 dias (e a diferença) e orçamentos em aberto.
 * - Ponto de equilíbrio = despesas do mês ÷ margem bruta (lucro bruto ÷ vendas).
 * - Para mudar a janela de "contas a vencer", troque somaDias(hoje, 7).
 * - "relatório da semana (PDF)": baixa na hora o PDF de segunda a domingo desta semana.
 */
import { useCallback, useEffect, useState } from 'react'
import { supabase, buscarTudo, mensagemErro } from '../lib/supabase.js'
import { moeda, hojeISO, diaMes } from '../lib/util.js'
import { baixarRelatorio } from './RelatorioPDF.jsx'
import { semanaDe } from '../lib/contas.js'
import { totalDespesa, pagarDespesaHoje } from '../lib/despesas.js'

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const somaDias = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10) }

// Quadro do Painel (só admin): como o mês está indo, contas a vencer e cotações em aberto.
export default function ResumoFinanceiro({ toasts, irPara, versaoMov }) {
  const [r, setR] = useState(null)
  const [gerando, setGerando] = useState(false)

  const carregar = useCallback(async () => {
    const agora = new Date()
    const ini = new Date(agora.getFullYear(), agora.getMonth(), 1)
    const hoje = hojeISO()
    const mesISO = hoje.slice(0, 7)
    try {
      const [vendas, despMes, contasDesp, cot, receber, boletos] = await Promise.all([
        buscarTudo(() => supabase.from('vendas').select('total, venda_itens(quantidade, custo_unitario)')
          .eq('status', 'concluida').gte('criado_em', ini.toISOString())),
        buscarTudo(() => supabase.from('despesas').select('*').gte('data', mesISO + '-01').lt('data', somaMesISO(mesISO) + '-01')),
        supabase.from('despesas').select('id, descricao, valor, data').eq('pago', false).lte('data', somaDias(hoje, 7)).order('data'),
        supabase.from('cotacoes').select('total').eq('status', 'aberta'),
        // contas a receber vencidas ou vencendo nos próximos 7 dias (v8); se não existir, fica vazio
        supabase.from('contas_receber').select('id, venda_id, valor, valor_pago, vencimento, clientes(nome)')
          .eq('status', 'aberta').lte('vencimento', somaDias(hoje, 7)).order('vencimento'),
        // boletos de fornecedor vencidos ou vencendo nos próximos 7 dias (v21); se não existir, fica vazio
        supabase.from('pedido_parcelas').select('id, numero, vencimento, valor, pedidos_compra(id, status, numero_nota, fornecedores(nome))')
          .is('pago_em', null).lte('vencimento', somaDias(hoje, 7)).order('vencimento'),
      ])
      if (contasDesp.error) throw contasDesp.error
      const contas = {
        data: [
          ...(contasDesp.data || []),
          ...(boletos.data || []).filter((b) => b.pedidos_compra && b.pedidos_compra.status !== 'cancelado').map((b) => ({
            id: 'b' + b.id, boleto: true, data: b.vencimento, valor: b.valor,
            descricao: `Boleto ${b.pedidos_compra.numero_nota ? `${b.pedidos_compra.numero_nota}/${b.numero}` : `#${b.pedidos_compra.id} parcela ${b.numero}`} · ${b.pedidos_compra.fornecedores?.nome || 'fornecedor'}`,
          })),
        ].sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0)),
      }
      const fat = vendas.reduce((s, v) => s + Number(v.total), 0)
      const cmv = vendas.reduce((s, v) => s + v.venda_itens.reduce((x, i) => x + Number(i.quantidade) * Number(i.custo_unitario), 0), 0)
      const despesas = despMes.reduce((s, d) => s + totalDespesa(d), 0)
      const margem = fat > 0 ? (fat - cmv) / fat : null
      const abertas = cot.data || []
      setR({
        mes: MESES[agora.getMonth()], fat, cmv, despesas, lucro: fat - cmv - despesas, margem,
        equilibrio: margem && margem > 0 ? despesas / margem : null,
        contas: contas.data || [], hoje,
        totalPagar: (contas.data || []).reduce((s, c) => s + Number(c.valor), 0),
        receber: (receber.data || []).map((c) => ({ ...c, falta: Number(c.valor) - Number(c.valor_pago) })),
        totalReceber: (receber.data || []).reduce((s, c) => s + Number(c.valor) - Number(c.valor_pago), 0),
        cotQtd: abertas.length, cotValor: abertas.reduce((s, c) => s + Number(c.total), 0),
      })
    } catch (e) {
      // se o financeiro (v5) ainda não foi instalado, o quadro simplesmente não aparece
      if (!/despesas|cotacoes|does not exist|schema cache/i.test(e.message || '')) toasts.erro(mensagemErro(e))
      setR(false)
    }
  }, [toasts])
  useEffect(() => { carregar() }, [carregar, versaoMov])

  // "Paguei": hoje, saindo do banco padrão (para escolher banco, data ou juros: Financeiro › Pagar…)
  async function pagar(c) {
    try {
      const banco = await pagarDespesaHoje(c)
      toasts.ok(`${c.descricao}: paga hoje${banco ? ` · saiu do ${banco}` : ''}.`)
      carregar()
    } catch (e) { toasts.erro(mensagemErro(e)) }
  }

  if (r === null || r === false) return null

  const progresso = r.equilibrio ? Math.min(1, r.fat / r.equilibrio) : r.despesas === 0 && r.fat > 0 ? 1 : 0
  const passou = r.equilibrio !== null && r.fat >= r.equilibrio

  return (
    <div className="resumo-fin">
      <header>
        <h2>{r.mes} até agora</h2>
        <div className="resumo-links">
          <button className="btn-link" disabled={gerando}
            onClick={async () => { setGerando(true); await baixarRelatorio(semanaDe(), toasts); setGerando(false) }}>
            {gerando ? 'gerando PDF…' : 'relatório da semana (PDF)'}</button>
          <button className="btn-link" onClick={() => irPara('financeiro')}>ver financeiro →</button>
        </div>
      </header>

      <div className="resumo-numeros">
        <div><small>Vendas</small><b>{moeda(r.fat)}</b></div>
        <div><small>Lucro líquido</small><b className={r.lucro < 0 ? 'txt-erro' : 'txt-ok'}>{r.lucro < 0 ? '− ' : ''}{moeda(Math.abs(r.lucro))}</b></div>
        <div><small>Margem líquida</small><b>{r.fat ? ((r.lucro / r.fat) * 100).toFixed(0) + '%' : '—'}</b></div>
        <div><small>Despesas do mês</small><b>{moeda(r.despesas)}</b></div>
      </div>

      <div className="equilibrio">
        <div className="equilibrio-topo">
          <span>Ponto de equilíbrio</span>
          <b>{r.equilibrio ? Math.round((r.fat / r.equilibrio) * 100) + '%' : r.despesas === 0 ? 'sem despesas lançadas' : 'sem vendas ainda'}</b>
        </div>
        <div className="equilibrio-trilho" role="progressbar" aria-valuenow={Math.round(progresso * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className={passou ? 'ok' : ''} style={{ width: `${progresso * 100}%` }} />
        </div>
        <small className="sub">
          {r.equilibrio
            ? passou
              ? `Despesas do mês pagas — daqui pra frente é lucro (já passou ${moeda(r.fat - r.equilibrio)}).`
              : `Faltam ${moeda(r.equilibrio - r.fat)} em vendas para cobrir as despesas do mês.`
            : r.despesas === 0
              ? 'Lance as despesas do mês no Financeiro para ver o ponto de equilíbrio.'
              : 'Assim que entrarem vendas, aparece quanto falta para cobrir as despesas.'}
        </small>
      </div>

      <div className="resumo-colunas tres">
        <div>
          <h3>Contas a pagar (7 dias) · {moeda(r.totalPagar)}</h3>
          {r.contas.length === 0 ? <p className="dica">Nada vencendo. 👍</p> : (
            <ul className="lista contas">
              {r.contas.slice(0, 6).map((c) => (
                <li key={c.id}>
                  <div>{c.descricao}<Vence data={c.data} hoje={r.hoje} /></div>
                  <b>{moeda(c.valor)}</b>
                  {c.boleto
                    ? <button className="btn mini" onClick={() => irPara('pedidos')} title="Pague o boleto no pedido de compra">Pedido</button>
                    : <button className="btn mini" onClick={() => pagar(c)}>Paguei</button>}
                </li>
              ))}
            </ul>
          )}
          {r.contas.length > 6 && <button className="btn-link" onClick={() => irPara('financeiro')}>+ {r.contas.length - 6} no Financeiro →</button>}
        </div>
        <div>
          <h3>Contas a receber (7 dias) · {moeda(r.totalReceber)}</h3>
          {r.receber.length === 0 ? <p className="dica">Nada para receber nesses dias.</p> : (
            <ul className="lista contas">
              {r.receber.slice(0, 6).map((c) => (
                <li key={c.id}>
                  <div>{c.clientes?.nome || `Venda #${c.venda_id}`}<Vence data={c.vencimento} hoje={r.hoje} /></div>
                  <b>{moeda(c.falta)}</b>
                  <button className="btn mini" onClick={() => irPara('receber')}>Receber</button>
                </li>
              ))}
            </ul>
          )}
          {r.receber.length > 6 && <button className="btn-link" onClick={() => irPara('receber')}>+ {r.receber.length - 6} em Contas a receber →</button>}
        </div>
        <div className="resumo-lado">
          <div className={'diferenca-7 ' + (r.totalReceber - r.totalPagar >= 0 ? 'positiva' : 'negativa')}>
            <small>Diferença nos 7 dias</small>
            <b>{r.totalReceber - r.totalPagar < 0 ? '− ' : ''}{moeda(Math.abs(r.totalReceber - r.totalPagar))}</b>
            <span>entra {moeda(r.totalReceber)} · sai {moeda(r.totalPagar)}</span>
          </div>
          <button className="cotacoes-abertas" onClick={() => irPara('cotacoes')}>
            <small>Orçamentos em aberto</small>
            <b>{r.cotQtd}</b>
            <span>{moeda(r.cotValor)} esperando resposta</span>
          </button>
        </div>
      </div>
    </div>
  )
}

// "ATRASADA · venceu 04/12", "vence hoje" ou "vence 10/12"
function Vence({ data, hoje }) {
  const atrasada = data < hoje
  return <small className={'sub' + (atrasada ? ' txt-erro' : '')}>{atrasada ? `ATRASADA · venceu ${diaMes(data)}` : data === hoje ? 'vence hoje' : `vence ${diaMes(data)}`}</small>
}

function somaMesISO(chave) {
  const [a, m] = chave.split('-').map(Number)
  const d = new Date(a, m, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
