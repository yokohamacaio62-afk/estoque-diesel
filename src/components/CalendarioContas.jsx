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
import { moeda, plural } from '../lib/formatos.js'
import { dataCurta, hojeISO, somarDias } from '../lib/datas.js'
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
  const [periodoEscolhido, setPeriodoEscolhido] = useState(ATALHOS[0][2])
  const [agenda, setAgenda] = useState(null)
  const [vencidas, setVencidas] = useState(false)
  const [aba, setAba] = useState('pagar')
  const [gerando, setGerando] = useState(false)

  const valido = periodoEscolhido.de && periodoEscolhido.ate && periodoEscolhido.de <= periodoEscolhido.ate
  useEffect(() => {
    if (!valido) return
    let vivo = true
    carregarAgenda(periodoEscolhido)
      .then((a) => {
        if (vivo) setAgenda(a)
      })
      .catch((e) => {
        if (vivo) {
          toasts.erro(mensagemErro(e))
          setAgenda(false)
        }
      })
    return () => {
      vivo = false
    }
  }, [periodoEscolhido, valido, toasts])

  const agendaDoPeriodo = useMemo(() => (agenda ? montarAgenda(agenda, vencidas) : null), [agenda, vencidas])
  const carregando = valido && (!agenda || agenda.de !== periodoEscolhido.de || agenda.ate !== periodoEscolhido.ate)

  async function pdf(partes) {
    setGerando(true)
    try {
      const { gerarCalendarioPDF } = await import('../lib/gerarCalendarioPDF.js')
      const nome = gerarCalendarioPDF(agenda, agendaDoPeriodo, { partes, vencidas })
      toasts.ok(`PDF baixado: ${nome}`)
    } catch (erro) {
      toasts.erro('Não foi possível gerar o PDF: ' + mensagemErro(erro))
    } finally {
      setGerando(false)
    }
  }

  const temVencidas = agenda && agenda.vencidasPagar.n + agenda.vencidasReceber.n > 0

  return (
    <Modal titulo="Calendário de contas" aoFechar={aoFechar} largo>
      <div className="abas">
        {ATALHOS.map(([chave, rotulo, periodo]) => (
          <button
            type="button"
            key={chave}
            className={'aba' + (atalho === chave ? ' ativa' : '')}
            onClick={() => {
              setAtalho(chave)
              setPeriodoEscolhido(periodo)
            }}
          >
            {rotulo}
          </button>
        ))}
      </div>
      <div className="linha-form form">
        <label>
          De
          <input
            type="date"
            value={periodoEscolhido.de}
            onChange={(e) => {
              setAtalho('')
              setPeriodoEscolhido({ ...periodoEscolhido, de: e.target.value })
            }}
          />
        </label>
        <label>
          Até
          <input
            type="date"
            value={periodoEscolhido.ate}
            onChange={(e) => {
              setAtalho('')
              setPeriodoEscolhido({ ...periodoEscolhido, ate: e.target.value })
            }}
          />
        </label>
      </div>
      {!valido && <p className="txt-erro">Confira as datas: o início tem que ser antes do fim.</p>}
      {valido && (carregando || !agendaDoPeriodo) && (
        <p className="dica">{agenda === false ? 'Não foi possível carregar.' : 'Carregando…'}</p>
      )}

      {valido && !carregando && agendaDoPeriodo && (
        <>
          <p className="sub-titulo calendario-periodo">
            {diaSemana(periodoEscolhido.de)}, {dataCurta(periodoEscolhido.de)} a {diaSemana(periodoEscolhido.ate)},{' '}
            {dataCurta(periodoEscolhido.ate)}
          </p>
          <div className="cards calendario-cards">
            <div className="card cartao-pagar">
              <small>A pagar</small>
              <strong>{moeda(agendaDoPeriodo.totalPagar)}</strong>
              <span>{plural(agendaDoPeriodo.nPagar, 'conta', 'contas')}</span>
            </div>
            <div className="card cartao-receber">
              <small>A receber</small>
              <strong>{moeda(agendaDoPeriodo.totalReceber)}</strong>
              <span>{plural(agendaDoPeriodo.nReceber, 'conta', 'contas')}</span>
            </div>
            <div className={'card ' + (agendaDoPeriodo.diferenca >= 0 ? 'alerta-ok' : 'alerta-ruim')}>
              <small>Diferença (receber − pagar)</small>
              <strong>
                {agendaDoPeriodo.diferenca < 0 ? '− ' : ''}
                {moeda(Math.abs(agendaDoPeriodo.diferenca))}
              </strong>
              <span>
                {agendaDoPeriodo.diferenca >= 0 ? 'o que entra cobre o que sai' : 'vai faltar dinheiro nesse período'}
              </span>
            </div>
          </div>
          {temVencidas && (
            <label className="check aviso-vencidas">
              <input type="checkbox" checked={vencidas} onChange={(e) => setVencidas(e.target.checked)} />
              <span>
                Incluir as contas vencidas antes de {dataCurta(periodoEscolhido.de)}:
                {agenda.vencidasPagar.n > 0 && (
                  <>
                    {' '}
                    a pagar <b className="txt-erro">{moeda(agenda.vencidasPagar.total)}</b> ({agenda.vencidasPagar.n})
                  </>
                )}
                {agenda.vencidasPagar.n > 0 && agenda.vencidasReceber.n > 0 && ' ·'}
                {agenda.vencidasReceber.n > 0 && (
                  <>
                    {' '}
                    a receber <b>{moeda(agenda.vencidasReceber.total)}</b> ({agenda.vencidasReceber.n})
                  </>
                )}
              </span>
            </label>
          )}

          <div className="abas">
            <button type="button" className={'aba' + (aba === 'pagar' ? ' ativa' : '')} onClick={() => setAba('pagar')}>
              Contas a pagar · {moeda(agendaDoPeriodo.totalPagar)}
            </button>
            <button
              type="button"
              className={'aba' + (aba === 'receber' ? ' ativa' : '')}
              onClick={() => setAba('receber')}
            >
              Contas a receber · {moeda(agendaDoPeriodo.totalReceber)}
            </button>
          </div>
          {aba === 'pagar' ? (
            <TabelaDias grupos={agendaDoPeriodo.pagar} tipo="pagar" vazio="Nada para pagar nesse período. 👍" />
          ) : (
            <TabelaDias grupos={agendaDoPeriodo.receber} tipo="receber" vazio="Nada para receber nesse período." />
          )}

          <div className="acoes-form quebra">
            <span className="dica">Imprimir em PDF:</span>
            <span className="espaco" />
            <button className="btn" disabled={gerando} onClick={() => pdf(['pagar'])}>
              PDF contas a pagar
            </button>
            <button className="btn" disabled={gerando} onClick={() => pdf(['receber'])}>
              PDF contas a receber
            </button>
            <button className="btn primario" disabled={gerando} onClick={() => pdf(['pagar', 'receber'])}>
              {gerando ? 'Gerando…' : 'PDF os dois'}
            </button>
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
        <thead>
          <tr>
            <th>Origem</th>
            <th>{receber ? 'Venda' : 'Categoria'}</th>
            <th>{receber ? 'Cliente' : 'Descrição'}</th>
            <th>{receber ? 'Obs.' : 'Número'}</th>
            <th className="num">{receber ? 'Entrada' : 'Saída'}</th>
          </tr>
        </thead>
        {grupos.map((grupo) => (
          <tbody key={grupo.chave}>
            <tr className={'dia-cab' + (grupo.vencidas ? ' vencidas' : '')}>
              <td colSpan={5}>
                {grupo.vencidas ? (
                  'Vencidas antes do período'
                ) : (
                  <>
                    {Maiuscula(diaSemana(grupo.data))}, <b>{dataCurta(grupo.data)}</b>
                  </>
                )}
              </td>
            </tr>
            {grupo.itens.map((item) => (
              <tr key={item.chave} className={item.tipo === 'fixa' ? 'prevista' : ''}>
                <td data-r="Origem">
                  {item.origem}
                  {grupo.vencidas && <small className="sub txt-erro">venceu {dataCurta(item.data)}</small>}
                </td>
                <td data-r={receber ? 'Venda' : 'Categoria'} className="txt-sub">
                  {item.categoria}
                </td>
                <td data-r={receber ? 'Cliente' : 'Descrição'}>{item.descricao}</td>
                <td data-r={receber ? 'Obs.' : 'Número'} className="mono">
                  {item.numero}
                </td>
                <td data-r="Valor" className={'num ' + (receber ? 'txt-azul' : 'txt-erro')}>
                  {moeda(item.valor)}
                </td>
              </tr>
            ))}
            <tr className="dia-total">
              <td colSpan={4}>
                Total do dia <span className="txt-sub">· acumulado {moeda(grupo.acumulado)}</span>
              </td>
              <td className="num">
                <b>{moeda(grupo.total)}</b>
              </td>
            </tr>
          </tbody>
        ))}
      </table>
    </div>
  )
}
