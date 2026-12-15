/*
 * CalendarioContas.jsx
 * ====================
 * CALENDÁRIO DE CONTAS (Financeiro › "Calendário de contas"): o que vence em cada dia do período,
 * com CONTAS A PAGAR e CONTAS A RECEBER separadas (uma aba cada), total do dia e acumulado.
 * - Período: semana que vem (padrão, segunda a domingo), esta semana, próximos 30 dias ou datas livres.
 * - A pagar = despesas em aberto + boletos de fornecedor (pedidos de compra) + despesas fixas do mês
 *   que ainda não foram lançadas ("prevista"). A receber = contas a receber em aberto.
 * - Contas vencidas antes do período: aparecem num aviso e entram só se marcar a caixa.
 * - PDF: só a pagar, só a receber ou os dois (lib/gerarCalendarioPDF.js, carregado só no clique).
 * Os dados vêm de lib/contas.js (carregarAgenda / montarAgenda).
 */
import { useEffect, useMemo, useState } from 'react'
import Modal from './Modal.jsx'
import { mensagemErro } from '../lib/supabase.js'
import { moeda, plural, dataCurta, hojeISO, somarDias } from '../lib/util.js'
import { carregarAgenda, montarAgenda, semanaDe, semanaQueVem } from '../lib/contas.js'

export const diaSemana = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long' })
const Maiuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1)

export default function CalendarioContas({ toasts, aoFechar }) {
  const hoje = hojeISO()
  const ATALHOS = [
    ['proxima', 'Semana que vem', semanaQueVem(hoje)],
    ['esta', 'Esta semana', semanaDe(hoje)],
    ['30', 'Próximos 30 dias', { de: hoje, ate: somarDias(hoje, 29) }],
  ]
  const [atalho, setAtalho] = useState('proxima')
  const [per, setPer] = useState(ATALHOS[0][2])
  const [agenda, setAgenda] = useState(null)
  const [vencidas, setVencidas] = useState(false)
  const [aba, setAba] = useState('pagar')
  const [gerando, setGerando] = useState(false)

  const valido = per.de && per.ate && per.de <= per.ate
  useEffect(() => {
    if (!valido) return
    let vivo = true
    carregarAgenda(per)
      .then((a) => { if (vivo) setAgenda(a) })
      .catch((e) => { if (vivo) { toasts.erro(mensagemErro(e)); setAgenda(false) } })
    return () => { vivo = false }
  }, [per, valido, toasts])

  const m = useMemo(() => (agenda ? montarAgenda(agenda, vencidas) : null), [agenda, vencidas])
  const carregando = valido && (!agenda || agenda.de !== per.de || agenda.ate !== per.ate)

  async function pdf(partes) {
    setGerando(true)
    try {
      const { gerarCalendarioPDF } = await import('../lib/gerarCalendarioPDF.js')
      const nome = gerarCalendarioPDF(agenda, m, { partes, vencidas })
      toasts.ok(`PDF baixado: ${nome}`)
    } catch (e) {
      toasts.erro('Não foi possível gerar o PDF: ' + mensagemErro(e))
    } finally { setGerando(false) }
  }

  const venc = agenda && (agenda.vencidasPagar.n + agenda.vencidasReceber.n > 0)

  return (
    <Modal titulo="Calendário de contas" aoFechar={aoFechar} largo>
      <div className="abas">
        {ATALHOS.map(([k, rot, p]) => (
          <button type="button" key={k} className={'aba' + (atalho === k ? ' ativa' : '')} onClick={() => { setAtalho(k); setPer(p) }}>{rot}</button>
        ))}
      </div>
      <div className="linha-form form">
        <label>De<input type="date" value={per.de} onChange={(e) => { setAtalho(''); setPer({ ...per, de: e.target.value }) }} /></label>
        <label>Até<input type="date" value={per.ate} onChange={(e) => { setAtalho(''); setPer({ ...per, ate: e.target.value }) }} /></label>
      </div>
      {!valido && <p className="txt-erro">Confira as datas: o início tem que ser antes do fim.</p>}
      {valido && (carregando || !m) && <p className="dica">{agenda === false ? 'Não foi possível carregar.' : 'Carregando…'}</p>}

      {valido && !carregando && m && (
        <>
          <p className="sub-titulo calendario-periodo">{diaSemana(per.de)}, {dataCurta(per.de)} a {diaSemana(per.ate)}, {dataCurta(per.ate)}</p>
          <div className="cards calendario-cards">
            <div className="card cartao-pagar"><small>A pagar</small><strong>{moeda(m.totalPagar)}</strong><span>{plural(m.nPagar, 'conta', 'contas')}</span></div>
            <div className="card cartao-receber"><small>A receber</small><strong>{moeda(m.totalReceber)}</strong><span>{plural(m.nReceber, 'conta', 'contas')}</span></div>
            <div className={'card ' + (m.diferenca >= 0 ? 'alerta-ok' : 'alerta-ruim')}>
              <small>Diferença (receber − pagar)</small>
              <strong>{m.diferenca < 0 ? '− ' : ''}{moeda(Math.abs(m.diferenca))}</strong>
              <span>{m.diferenca >= 0 ? 'o que entra cobre o que sai' : 'vai faltar dinheiro nesse período'}</span>
            </div>
          </div>
          {venc && (
            <label className="check aviso-vencidas">
              <input type="checkbox" checked={vencidas} onChange={(e) => setVencidas(e.target.checked)} />
              <span>Incluir as contas vencidas antes de {dataCurta(per.de)}:
                {agenda.vencidasPagar.n > 0 && <> a pagar <b className="txt-erro">{moeda(agenda.vencidasPagar.total)}</b> ({agenda.vencidasPagar.n})</>}
                {agenda.vencidasPagar.n > 0 && agenda.vencidasReceber.n > 0 && ' ·'}
                {agenda.vencidasReceber.n > 0 && <> a receber <b>{moeda(agenda.vencidasReceber.total)}</b> ({agenda.vencidasReceber.n})</>}</span>
            </label>
          )}

          <div className="abas">
            <button type="button" className={'aba' + (aba === 'pagar' ? ' ativa' : '')} onClick={() => setAba('pagar')}>Contas a pagar · {moeda(m.totalPagar)}</button>
            <button type="button" className={'aba' + (aba === 'receber' ? ' ativa' : '')} onClick={() => setAba('receber')}>Contas a receber · {moeda(m.totalReceber)}</button>
          </div>
          {aba === 'pagar'
            ? <TabelaDias grupos={m.pagar} tipo="pagar" vazio="Nada para pagar nesse período. 👍" />
            : <TabelaDias grupos={m.receber} tipo="receber" vazio="Nada para receber nesse período." />}

          <div className="acoes-form quebra">
            <span className="dica">Imprimir em PDF:</span>
            <span className="espaco" />
            <button className="btn" disabled={gerando} onClick={() => pdf(['pagar'])}>PDF contas a pagar</button>
            <button className="btn" disabled={gerando} onClick={() => pdf(['receber'])}>PDF contas a receber</button>
            <button className="btn primario" disabled={gerando} onClick={() => pdf(['pagar', 'receber'])}>{gerando ? 'Gerando…' : 'PDF os dois'}</button>
          </div>
        </>
      )}
    </Modal>
  )
}

function TabelaDias({ grupos, tipo, vazio }) {
  if (!grupos.length) return <p className="dica">{vazio}</p>
  const receber = tipo === 'receber'
  return (
    <div className="tabela-rolagem">
      <table className="tabela compacta calendario-tabela">
        <thead><tr>
          <th>Origem</th><th>{receber ? 'Venda' : 'Categoria'}</th><th>{receber ? 'Cliente' : 'Descrição'}</th><th>{receber ? 'Obs.' : 'Número'}</th>
          <th className="num">{receber ? 'Entrada' : 'Saída'}</th>
        </tr></thead>
        {grupos.map((g) => (
          <tbody key={g.chave}>
            <tr className={'dia-cab' + (g.vencidas ? ' vencidas' : '')}>
              <td colSpan={5}>{g.vencidas ? 'Vencidas antes do período' : <>{Maiuscula(diaSemana(g.data))}, <b>{dataCurta(g.data)}</b></>}</td>
            </tr>
            {g.itens.map((it) => (
              <tr key={it.chave} className={it.tipo === 'fixa' ? 'prevista' : ''}>
                <td data-r="Origem">{it.origem}{g.vencidas && <small className="sub txt-erro">venceu {dataCurta(it.data)}</small>}</td>
                <td data-r={receber ? 'Venda' : 'Categoria'} className="txt-sub">{it.categoria}</td>
                <td data-r={receber ? 'Cliente' : 'Descrição'}>{it.descricao}</td>
                <td data-r={receber ? 'Obs.' : 'Número'} className="mono">{it.numero}</td>
                <td data-r="Valor" className={'num ' + (receber ? 'txt-azul' : 'txt-erro')}>{moeda(it.valor)}</td>
              </tr>
            ))}
            <tr className="dia-total">
              <td colSpan={4}>Total do dia <span className="txt-sub">· acumulado {moeda(g.acumulado)}</span></td>
              <td className="num"><b>{moeda(g.total)}</b></td>
            </tr>
          </tbody>
        ))}
      </table>
    </div>
  )
}
