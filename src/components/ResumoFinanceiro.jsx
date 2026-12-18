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
import { moeda } from '../lib/formatos.js'
import { hojeISO, diaMes } from '../lib/datas.js'
import { baixarRelatorio } from './RelatorioPDF.jsx'
import { semanaDe } from '../lib/contas.js'
import { totalDespesa, pagarDespesaHoje } from '../lib/despesas.js'

const MESES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
]
const somaDias = (iso, n) => {
  const data = new Date(iso + 'T12:00:00')
  data.setDate(data.getDate() + n)
  return data.toISOString().slice(0, 10)
}

// Quadro do Painel (só admin): como o mês está indo, contas a vencer e cotações em aberto.
export default function ResumoFinanceiro({ toasts, irPara, versaoMov }) {
  const [resumo, setResumo] = useState(null)
  const [gerando, setGerando] = useState(false)

  const carregar = useCallback(async () => {
    const agora = new Date()
    const inicioDoMes = new Date(agora.getFullYear(), agora.getMonth(), 1)
    const hoje = hojeISO()
    const mesISO = hoje.slice(0, 7)
    try {
      const [vendas, despMes, contasDesp, orcamentos, receber, boletos] = await Promise.all([
        buscarTudo(() =>
          supabase
            .from('vendas')
            .select('total, venda_itens(quantidade, custo_unitario)')
            .eq('status', 'concluida')
            .gte('criado_em', inicioDoMes.toISOString()),
        ),
        buscarTudo(() =>
          supabase
            .from('despesas')
            .select('*')
            .gte('data', mesISO + '-01')
            .lt('data', somaMesISO(mesISO) + '-01'),
        ),
        supabase
          .from('despesas')
          .select('id, descricao, valor, data')
          .eq('pago', false)
          .lte('data', somaDias(hoje, 7))
          .order('data'),
        supabase.from('cotacoes').select('total').eq('status', 'aberta'),
        // contas a receber vencidas ou vencendo nos próximos 7 dias (v8); se não existir, fica vazio
        supabase
          .from('contas_receber')
          .select('id, venda_id, valor, valor_pago, vencimento, clientes(nome)')
          .eq('status', 'aberta')
          .lte('vencimento', somaDias(hoje, 7))
          .order('vencimento'),
        // boletos de fornecedor vencidos ou vencendo nos próximos 7 dias (v21); se não existir, fica vazio
        supabase
          .from('pedido_parcelas')
          .select('id, numero, vencimento, valor, pedidos_compra(id, status, numero_nota, fornecedores(nome))')
          .is('pago_em', null)
          .lte('vencimento', somaDias(hoje, 7))
          .order('vencimento'),
      ])
      if (contasDesp.error) throw contasDesp.error
      const contas = {
        data: [
          ...(contasDesp.data || []),
          ...(boletos.data || [])
            .filter((b) => b.pedidos_compra && b.pedidos_compra.status !== 'cancelado')
            .map((boleto) => ({
              id: 'b' + boleto.id,
              boleto: true,
              data: boleto.vencimento,
              valor: boleto.valor,
              descricao: `Boleto ${boleto.pedidos_compra.numero_nota ? `${boleto.pedidos_compra.numero_nota}/${boleto.numero}` : `#${boleto.pedidos_compra.id} parcela ${boleto.numero}`} · ${boleto.pedidos_compra.fornecedores?.nome || 'fornecedor'}`,
            })),
        ].sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0)),
      }
      const faturamento = vendas.reduce((s, v) => s + Number(v.total), 0)
      const cmv = vendas.reduce(
        (s, v) => s + v.venda_itens.reduce((x, i) => x + Number(i.quantidade) * Number(i.custo_unitario), 0),
        0,
      )
      const despesas = despMes.reduce((s, d) => s + totalDespesa(d), 0)
      const margem = faturamento > 0 ? (faturamento - cmv) / faturamento : null
      const abertas = orcamentos.data || []
      setResumo({
        mes: MESES[agora.getMonth()],
        fat: faturamento,
        cmv,
        despesas,
        lucro: faturamento - cmv - despesas,
        margem,
        equilibrio: margem && margem > 0 ? despesas / margem : null,
        contas: contas.data || [],
        hoje,
        totalPagar: (contas.data || []).reduce((s, c) => s + Number(c.valor), 0),
        receber: (receber.data || []).map((c) => ({ ...c, falta: Number(c.valor) - Number(c.valor_pago) })),
        totalReceber: (receber.data || []).reduce((s, c) => s + Number(c.valor) - Number(c.valor_pago), 0),
        cotQtd: abertas.length,
        cotValor: abertas.reduce((s, c) => s + Number(c.total), 0),
      })
    } catch (erro) {
      // se o financeiro (v5) ainda não foi instalado, o quadro simplesmente não aparece
      if (!/despesas|cotacoes|does not exist|schema cache/i.test(erro.message || '')) toasts.erro(mensagemErro(erro))
      setResumo(false)
    }
  }, [toasts])
  useEffect(() => {
    carregar()
  }, [carregar, versaoMov])

  // "Paguei": hoje, saindo do banco padrão (para escolher banco, data ou juros: Financeiro › Pagar…)
  async function pagar(conta) {
    try {
      const banco = await pagarDespesaHoje(conta)
      toasts.ok(`${conta.descricao}: paga hoje${banco ? ` · saiu do ${banco}` : ''}.`)
      carregar()
    } catch (erro) {
      toasts.erro(mensagemErro(erro))
    }
  }

  if (resumo === null || resumo === false) return null

  const progresso = resumo.equilibrio
    ? Math.min(1, resumo.fat / resumo.equilibrio)
    : resumo.despesas === 0 && resumo.fat > 0
      ? 1
      : 0
  const passou = resumo.equilibrio !== null && resumo.fat >= resumo.equilibrio

  return (
    <div className="resumo-fin">
      <header>
        <h2>{resumo.mes} até agora</h2>
        <div className="resumo-links">
          <button
            className="btn-link"
            disabled={gerando}
            onClick={async () => {
              setGerando(true)
              await baixarRelatorio(semanaDe(), toasts)
              setGerando(false)
            }}
          >
            {gerando ? 'gerando PDF…' : 'relatório da semana (PDF)'}
          </button>
          <button className="btn-link" onClick={() => irPara('financeiro')}>
            ver financeiro →
          </button>
        </div>
      </header>

      <div className="resumo-numeros">
        <div>
          <small>Vendas</small>
          <b>{moeda(resumo.fat)}</b>
        </div>
        <div>
          <small>Lucro líquido</small>
          <b className={resumo.lucro < 0 ? 'txt-erro' : 'txt-ok'}>
            {resumo.lucro < 0 ? '− ' : ''}
            {moeda(Math.abs(resumo.lucro))}
          </b>
        </div>
        <div>
          <small>Margem líquida</small>
          <b>{resumo.fat ? ((resumo.lucro / resumo.fat) * 100).toFixed(0) + '%' : '—'}</b>
        </div>
        <div>
          <small>Despesas do mês</small>
          <b>{moeda(resumo.despesas)}</b>
        </div>
      </div>

      <div className="equilibrio">
        <div className="equilibrio-topo">
          <span>Ponto de equilíbrio</span>
          <b>
            {resumo.equilibrio
              ? Math.round((resumo.fat / resumo.equilibrio) * 100) + '%'
              : resumo.despesas === 0
                ? 'sem despesas lançadas'
                : 'sem vendas ainda'}
          </b>
        </div>
        <div
          className="equilibrio-trilho"
          role="progressbar"
          aria-valuenow={Math.round(progresso * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className={passou ? 'ok' : ''} style={{ width: `${progresso * 100}%` }} />
        </div>
        <small className="sub">
          {resumo.equilibrio
            ? passou
              ? `Despesas do mês pagas — daqui pra frente é lucro (já passou ${moeda(resumo.fat - resumo.equilibrio)}).`
              : `Faltam ${moeda(resumo.equilibrio - resumo.fat)} em vendas para cobrir as despesas do mês.`
            : resumo.despesas === 0
              ? 'Lance as despesas do mês no Financeiro para ver o ponto de equilíbrio.'
              : 'Assim que entrarem vendas, aparece quanto falta para cobrir as despesas.'}
        </small>
      </div>

      <div className="resumo-colunas tres">
        <div>
          <h3>Contas a pagar (7 dias) · {moeda(resumo.totalPagar)}</h3>
          {resumo.contas.length === 0 ? (
            <p className="dica">Nada vencendo. 👍</p>
          ) : (
            <ul className="lista contas">
              {resumo.contas.slice(0, 6).map((conta) => (
                <li key={conta.id}>
                  <div>
                    {conta.descricao}
                    <Vence data={conta.data} hoje={resumo.hoje} />
                  </div>
                  <b>{moeda(conta.valor)}</b>
                  {conta.boleto ? (
                    <button
                      className="btn mini"
                      onClick={() => irPara('pedidos')}
                      title="Pague o boleto no pedido de compra"
                    >
                      Pedido
                    </button>
                  ) : (
                    <button className="btn mini" onClick={() => pagar(conta)}>
                      Paguei
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {resumo.contas.length > 6 && (
            <button className="btn-link" onClick={() => irPara('financeiro')}>
              + {resumo.contas.length - 6} no Financeiro →
            </button>
          )}
        </div>
        <div>
          <h3>Contas a receber (7 dias) · {moeda(resumo.totalReceber)}</h3>
          {resumo.receber.length === 0 ? (
            <p className="dica">Nada para receber nesses dias.</p>
          ) : (
            <ul className="lista contas">
              {resumo.receber.slice(0, 6).map((conta) => (
                <li key={conta.id}>
                  <div>
                    {conta.clientes?.nome || `Venda #${conta.venda_id}`}
                    <Vence data={conta.vencimento} hoje={resumo.hoje} />
                  </div>
                  <b>{moeda(conta.falta)}</b>
                  <button className="btn mini" onClick={() => irPara('receber')}>
                    Receber
                  </button>
                </li>
              ))}
            </ul>
          )}
          {resumo.receber.length > 6 && (
            <button className="btn-link" onClick={() => irPara('receber')}>
              + {resumo.receber.length - 6} em Contas a receber →
            </button>
          )}
        </div>
        <div className="resumo-lado">
          <div className={'diferenca-7 ' + (resumo.totalReceber - resumo.totalPagar >= 0 ? 'positiva' : 'negativa')}>
            <small>Diferença nos 7 dias</small>
            <b>
              {resumo.totalReceber - resumo.totalPagar < 0 ? '− ' : ''}
              {moeda(Math.abs(resumo.totalReceber - resumo.totalPagar))}
            </b>
            <span>
              entra {moeda(resumo.totalReceber)} · sai {moeda(resumo.totalPagar)}
            </span>
          </div>
          <button className="cotacoes-abertas" onClick={() => irPara('cotacoes')}>
            <small>Orçamentos em aberto</small>
            <b>{resumo.cotQtd}</b>
            <span>{moeda(resumo.cotValor)} esperando resposta</span>
          </button>
        </div>
      </div>
    </div>
  )
}

// "ATRASADA · venceu 04/12", "vence hoje" ou "vence 10/12"
function Vence({ data, hoje }) {
  const atrasada = data < hoje
  return (
    <small className={'sub' + (atrasada ? ' txt-erro' : '')}>
      {atrasada ? `ATRASADA · venceu ${diaMes(data)}` : data === hoje ? 'vence hoje' : `vence ${diaMes(data)}`}
    </small>
  )
}

function somaMesISO(chave) {
  const [ano, mes] = chave.split('-').map(Number)
  const data = new Date(ano, mes, 1)
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`
}
